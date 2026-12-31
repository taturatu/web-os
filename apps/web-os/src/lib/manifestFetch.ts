/**
 * Manifest fetching with at-rest encryption (2026-12-01, owner
 * instruction; extended to every edition + the main edition's chunk
 * key the same day, "scope B").
 *
 * Every edition's /app-manifest.json is a public static file, and
 * the main edition's plaintext What's New notes + app/version map
 * were being harvested by a third party monitoring the site (the
 * notes were quoted back feature-by-feature). Every deploy now
 * encrypts those fields into a single `enc` blob (AES-256-GCM; see
 * scripts/encrypt-manifest.mjs in this app), each edition with its
 * OWN key. buildId / builtAt / files stay plaintext: the update +
 * offline machinery reads them without any key state, and the file
 * list is content-hashed asset paths only — no display names,
 * descriptions or notes.
 *
 * The decryption key never ships in the bundle. The relay hands it
 * out per edition (POST /manifest-key):
 *  - Entry-gated editions (main / Lite): only to requests
 *    presenting the entry-gate unlock token (the same bearer
 *    <redacted> the gate issuance routes check). The main
 *    edition's response also carries the app-chunk key (see
 *    below).
 *  - Ungated editions (CF / InstaBox-only / Lite Direct): there
 *    is no password to check, so the relay requires a small
 *    proof of work (POST /manifest-key/challenge, then redeem).
 *    That is obfuscation grade by design — anyone implementing
 *    the protocol can obtain the key — but a watcher that merely
 *    polls the manifest file gets only ciphertext.
 * The device stores the key next to the unlock token, so once a
 * device has fetched it once, manifest decryption works offline
 * exactly like before.
 *
 * Chunk key (every edition since 2026-12-03, encryption re-audit
 * fix A6): every deploy ships the non-shell JS chunks encrypted
 * (scripts/encrypt-chunks.mjs), each edition under its OWN chunk
 * key, and the service worker decrypts them as they pass through
 * (public/sw.js). The chunk key arrives together with the
 * manifest key on BOTH routes (gate token and proof of work);
 * this module stores it on the device and mirrors it into the
 * Cache API store the SW reads (plus a postMessage fast path),
 * so chunk decryption also works offline and across SW restarts.
 *
 * Per-build rotation (2026-12-13, Wave 7): the chunk key rotates
 * every build. The relay's answer now carries TWO generations —
 * chunkKey (current) and chunkKeyPrev (previous build's, or null
 * when none is bound server-side) — and each WOSENC03 chunk names
 * its generation by key fingerprint. This module stores both
 * generations and mirrors both into the SW's store; the SW picks
 * per chunk. The previous generation is dropped server-side at
 * the next rotation, exactly when its chunks age out.
 *
 * Failure semantics mirror a failed fetch: when the blob cannot
 * be decrypted yet (device still locked, relay unreachable, key
 * not yet fetched), fetchAppManifest resolves null and callers
 * skip the cycle — the same thing they do offline today. Once
 * the key lands, the next poll converges.
 */
import type { AppManifest } from "./appUpdates";
import { ENTRY_GATE_ENABLED, clearEntryUnlockToken, entryUnlockToken } from "./entryGate";
import { BOOT_BASE } from "./bootBase";
import { withBase } from "./base";
import { leadingZeroBits, sha256Bytes } from "./sha256js";

const KEY_STORAGE = "webos.sys.manifestkey.v1";
const CHUNK_KEY_STORAGE = "webos.sys.chunkkey.v1";
const CHUNK_KEY_PREV_STORAGE = "webos.sys.chunkkey.prev.v1";
/* Reached through the boot gateway (lib/bootBase) since
 * 2026-12-08: the gateway forwards to the relay only for callers
 * from the Web OS origins, so the relay's hostname no longer
 * appears in the shipped bundle. */
const MANIFEST_KEY_URL = `${BOOT_BASE}/manifest-key`;

/* The SW reads the chunk keys from this Cache API store (public/sw.js
 * keeps the names in sync). */
const CHUNK_KEY_CACHE = "webos-keys-v1";
const CHUNK_KEY_PATH = "/__webos_chunk_key";
const CHUNK_KEY_PREV_PATH = "/__webos_chunk_key_prev";

/** The encrypted wire shape: the public fields plus the blob. */
interface RawManifest extends Omit<AppManifest, "apps" | "packs" | "appSizes" | "whatsnew"> {
  enc?: string;
}

function rawGetItem(key: string): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function rawSetItem(key: string, value: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

function rawRemoveItem(key: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}

function b64ToBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function storedKeyBytes(): Uint8Array | null {
  const v = rawGetItem(KEY_STORAGE);
  if (!v) return null;
  const bytes = b64ToBytes(v);
  return bytes && bytes.length === 32 ? bytes : null;
}

/* ------------------------------------------------------------------ */
/* Chunk key (every edition)                                           */
/* ------------------------------------------------------------------ */

function storedChunkKey(): string | null {
  const v = rawGetItem(CHUNK_KEY_STORAGE);
  if (!v) return null;
  const bytes = b64ToBytes(v);
  return bytes && bytes.length === 32 ? v : null;
}

function storedPrevChunkKey(): string | null {
  const v = rawGetItem(CHUNK_KEY_PREV_STORAGE);
  if (!v) return null;
  const bytes = b64ToBytes(v);
  return bytes && bytes.length === 32 ? v : null;
}

function validKeyB64(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const bytes = b64ToBytes(v);
  return bytes && bytes.length === 32 ? v : null;
}

let chunkKeySynced = false;

/** Mirror the stored chunk keys (current + previous generation)
 *  into the SW's key store (Cache API) and warm the active SW
 *  over postMessage. Idempotent; runs at most once per page
 *  session unless a key changes. */
async function syncChunkKeyToSw(): Promise<void> {
  if (chunkKeySynced) return;
  const v = storedChunkKey();
  if (!v) return;
  const prev = storedPrevChunkKey();
  chunkKeySynced = true;
  try {
    if (typeof caches !== "undefined" && typeof location !== "undefined") {
      const cache = await caches.open(CHUNK_KEY_CACHE);
      await cache.put(
        new Request(location.origin + CHUNK_KEY_PATH),
        new Response(v, { headers: { "content-type": "text/plain" } }),
      );
      if (prev) {
        await cache.put(
          new Request(location.origin + CHUNK_KEY_PREV_PATH),
          new Response(prev, { headers: { "content-type": "text/plain" } }),
        );
      } else {
        await cache.delete(new Request(location.origin + CHUNK_KEY_PREV_PATH));
      }
    }
  } catch {
    /* SW falls back to the postMessage path / a later sync */
  }
  try {
    navigator.serviceWorker?.controller?.postMessage({
      type: "webos:chunk-key",
      key: v,
      prevKey: prev,
    });
  } catch {
    /* no controlling SW yet */
  }
}

/** Store the relay's chunk-key answer: the current generation,
 *  and — when the response carries the chunkKeyPrev field at
 *  all — the previous one (a valid string stores it, null clears
 *  a stale stored copy; an absent field means the relay predates
 *  rotation, and the stored previous key is left alone). */
function storeChunkKeys(data: Record<string, unknown>): void {
  const cur = validKeyB64(data.chunkKey);
  if (cur && rawGetItem(CHUNK_KEY_STORAGE) !== cur) {
    rawSetItem(CHUNK_KEY_STORAGE, cur);
    chunkKeySynced = false;
  }
  if ("chunkKeyPrev" in data) {
    const prev = validKeyB64(data.chunkKeyPrev);
    const stored = rawGetItem(CHUNK_KEY_PREV_STORAGE);
    if (prev && stored !== prev) {
      rawSetItem(CHUNK_KEY_PREV_STORAGE, prev);
      chunkKeySynced = false;
    } else if (!prev && stored !== null) {
      rawRemoveItem(CHUNK_KEY_PREV_STORAGE);
      chunkKeySynced = false;
    }
  }
  void syncChunkKeyToSw();
}

/* ------------------------------------------------------------------ */
/* Key fetch from the relay                                            */
/* ------------------------------------------------------------------ */

let keyFetchInFlight: Promise<Uint8Array | null> | null = null;

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

/** Gated editions: present the device-held gate unlock token. The
 *  response also carries the edition's chunk key. */
async function fetchKeyWithToken(token: string): Promise<Uint8Array | null> {
  const { status, data } = await fetchJsonWithTimeout(
    MANIFEST_KEY_URL,
    { method: "POST", headers: { "x-gate-unlock": token } },
    // 45 s (was 15 s): the relay route measured 6–38 s end to end
    // on a bad day (2026-12-01), and a timed-out key fetch on a
    // device that needs the chunk key leaves every encrypted app
    // chunk undecryptable for the whole session.
    45000,
  );
  if (status === 401) {
    // The relay rejected the unlock token (an expired dynamic
    // token or a revoked jti — see lib/entryGate): drop the stored
    // token so the next boot re-runs the entry gate and
    // /gate-verify issues a fresh one, instead of every poll
    // failing opaquely until the device is reset.
    clearEntryUnlockToken();
  }
  if (status !== 200 || data?.ok !== true || typeof data.key !== "string") return null;
  const bytes = b64ToBytes(data.key);
  if (!bytes || bytes.length !== 32) return null;
  rawSetItem(KEY_STORAGE, data.key);
  storeChunkKeys(data);
  return bytes;
}

/** Solve the relay's proof-of-work challenge: find a nonce whose
 *  SHA-256 over "<salt>.<nonce>" has at least `diff` leading zero
 *  bits. Runs in slices so the UI never stalls; gives up after
 *  ~30 s (the caller simply retries on a later poll). */
async function solvePow(salt: string, diff: number): Promise<number | null> {
  const deadline = Date.now() + 30000;
  let nonce = 0;
  while (nonce <= 100000000) {
    const end = Math.min(nonce + 8192, 100000001);
    for (; nonce < end; nonce++) {
      if (leadingZeroBits(sha256Bytes(`${salt}.${nonce}`)) >= diff) return nonce;
    }
    if (Date.now() > deadline) return null;
    await new Promise((r) => setTimeout(r, 0));
  }
  return null;
}

/** Ungated editions: challenge + proof of work. Obfuscation grade
 *  by design (see the module comment) — it exists so that merely
 *  polling the manifest file yields only ciphertext. */
async function fetchKeyWithPow(): Promise<Uint8Array | null> {
  const chal = await fetchJsonWithTimeout(
    MANIFEST_KEY_URL + "/challenge",
    { method: "POST" },
    15000,
  );
  if (
    chal.status !== 200 ||
    chal.data?.ok !== true ||
    typeof chal.data.c !== "string" ||
    typeof chal.data.salt !== "string" ||
    typeof chal.data.diff !== "number"
  ) {
    return null;
  }
  const nonce = await solvePow(chal.data.salt, chal.data.diff);
  if (nonce === null) return null;
  const { status, data } = await fetchJsonWithTimeout(
    MANIFEST_KEY_URL,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ c: chal.data.c, nonce }),
    },
    15000,
  );
  if (status !== 200 || data?.ok !== true || typeof data.key !== "string") return null;
  const bytes = b64ToBytes(data.key);
  if (!bytes || bytes.length !== 32) return null;
  rawSetItem(KEY_STORAGE, data.key);
  storeChunkKeys(data);
  return bytes;
}

/** Ask the relay for this edition's manifest key, using the
 *  edition-appropriate proof (gate unlock token on gated editions,
 *  proof of work on ungated ones). Stores the key on success.
 *  Null when the device has not unlocked, the relay refuses, the
 *  proof fails, or the network is down — callers just try again
 *  on a later cycle. */
function fetchKeyFromRelay(): Promise<Uint8Array | null> {
  if (keyFetchInFlight) return keyFetchInFlight;
  keyFetchInFlight = (async () => {
    try {
      if (ENTRY_GATE_ENABLED) {
        const token = entryUnlockToken();
        if (!token) return null;
        return await fetchKeyWithToken(token);
      }
      return await fetchKeyWithPow();
    } catch {
      return null;
    } finally {
      keyFetchInFlight = null;
    }
  })();
  return keyFetchInFlight;
}

async function keyBytes(): Promise<Uint8Array | null> {
  return storedKeyBytes() ?? (await fetchKeyFromRelay());
}

/** Make sure this device holds the manifest key (fetching it from
 *  the relay when it does not). Called right after a fresh gate
 *  unlock so the first manifest poll already decrypts; ungated
 *  editions fetch on first need via fetchAppManifest. Resolves
 *  false when no key is available (locked device / offline) — a
 *  later poll retries on its own. */
export async function ensureManifestKey(): Promise<boolean> {
  const ok = (await keyBytes()) !== null;
  if (ok) void syncChunkKeyToSw();
  return ok;
}

async function decryptEnc(enc: string): Promise<Partial<AppManifest> | null> {
  try {
    if (!enc.startsWith("v1:")) return null;
    const blob = b64ToBytes(enc.slice(3));
    if (!blob || blob.length <= 12 + 16) return null;
    const key = await keyBytes();
    if (!key) return null;
    const cryptoKey = await crypto.subtle.importKey("raw", key as BufferSource, "AES-GCM", false, [
      "decrypt",
    ]);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: blob.slice(0, 12) as BufferSource },
      cryptoKey,
      blob.slice(12) as BufferSource,
    );
    const parsed = JSON.parse(new TextDecoder().decode(plain)) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as Partial<AppManifest>;
  } catch {
    return null;
  }
}

let chunkKeyVerified = false;

/**
 * Fetch /app-manifest.json and, when it carries an encrypted
 * metadata blob, decrypt and merge it back into a full manifest.
 * Resolves null on any failure (network, HTTP, undecryptable) —
 * callers treat that exactly like a failed poll today.
 */
export async function fetchAppManifest(): Promise<AppManifest | null> {
  try {
    const res = await fetch(withBase("/app-manifest.json"), { cache: "no-store" });
    if (!res.ok) return null;
    const raw = (await res.json()) as RawManifest | null;
    if (!raw || typeof raw.buildId !== "string") return null;
    if (typeof raw.enc !== "string" || raw.enc.length === 0) {
      return raw as AppManifest;
    }
    const opened = await decryptEnc(raw.enc);
    if (!opened) return null;
    {
      // Keep the SW's chunk key in place, and keep it CORRECT —
      // every edition ships encrypted chunks since 2026-12-03
      // (fix A6), so this upkeep is no longer main-only:
      //  - No chunk key stored (devices from before chunk
      //    encryption reached their edition): backfill from the
      //    relay — both routes carry both keys. Retried on every
      //    poll until it lands (the relay can be slow; a single
      //    timed-out attempt must not strand the device).
      //  - A chunk key IS stored: still re-fetch it from the
      //    relay once per session and let the relay's answer
      //    overwrite the stored copy. A stored key is only
      //    length-checked, so a stale/wrong key would otherwise
      //    pass every "has key" check while the SW fails every
      //    encrypted chunk with a GCM error — permanently
      //    (measured 2026-12-01: an existing device unable to
      //    open almost any app, with no self-recovery). The key
      //    is a fixed relay secret, so on a healthy device this
      //    is a no-op overwrite with the same value.
      // fetchKeyFromRelay picks the edition's route itself and
      // resolves null without a gate token on gated editions, so
      // a locked device simply retries on a later poll.
      if (storedChunkKey()) {
        void syncChunkKeyToSw();
        if (!chunkKeyVerified) {
          chunkKeyVerified = true;
          void fetchKeyFromRelay();
        }
      } else {
        void fetchKeyFromRelay();
      }
    }
    const { enc: _enc, ...pub } = raw;
    return { ...pub, ...opened } as AppManifest;
  } catch {
    return null;
  }
}

/* The SW reports a chunk it could not decrypt with the mirrored
 * keys (public/sw.js): no stored generation matches the shipped
 * ciphertext. Drop the stored copies and fetch the current keys
 * from the relay right away; fetchKeyWithToken overwrites the
 * stored keys and storeChunkKeys re-mirrors them into the SW's
 * store, so the next chunk load converges. Registered once at
 * module load — this module is part of the shell's boot path. */
if (
  typeof navigator !== "undefined" &&
  typeof navigator.serviceWorker !== "undefined" &&
  navigator.serviceWorker
) {
  try {
    navigator.serviceWorker.addEventListener("message", (event) => {
      if (!event.data || event.data.type !== "webos:chunk-key-invalid") return;
      rawRemoveItem(CHUNK_KEY_STORAGE);
      rawRemoveItem(CHUNK_KEY_PREV_STORAGE);
      chunkKeySynced = false;
      chunkKeyVerified = true;
      void fetchKeyFromRelay();
    });
  } catch {
    /* no SW messaging — the per-session verification still heals */
  }
}
