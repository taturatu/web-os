import { useEffect, useState } from "react";
import { gateFetch, relayEndpoint } from "./proxyGate";
import {
  getActiveUser,
  rawGetItem,
  rawRemoveItem,
  rawSetItem,
  renameUser,
} from "./users";
import { getSettings, updateSettings, type OsSettings } from "./settings";
import { getLang, setLang } from "./i18n";

/**
 * Cloud account + sync (2026-11-30).
 *
 * An OPTIONAL account (account ID + password) that shares the user
 * profile (name / icon) and the OS settings (language, accent,
 * wallpaper, shell mode, clock options, pinned apps) across devices
 * through the relay Worker's /account routes (storage: KV). Without
 * an account everything keeps working exactly as before, purely on
 * this device.
 *
 * What NEVER syncs (stays on this device by design):
 * - app-internal data (notes, scores, files, …) — v1 scope is the
 *   profile + OS settings only;
 * - the entry-gate unlock token, developer-mode state;
 * - WebAuthn registrations and lock credentials (the local user
 *   password hash, the pattern hash) — those authenticate THIS
 *   device and are meaningless (and unsafe) to move.
 *
 * Password handling: the password itself is never sent or stored.
 * The client derives a PBKDF2-SHA256 verifier (random salt, 100k
 * iterations — the same parameters as lib/users.ts) and sends only
 * the verifier; the relay stores a hash of the verifier and issues
 * a random session token (30 days), kept here under a raw
 * "webos.sys." key (device-level, not per local user).
 *
 * Sync encryption (2026-12-15, encryption full audit): the sync
 * blob is encrypted on the device before it is uploaded (AES-256-
 * GCM under a key derived from the account password with PBKDF2
 * over a SECOND, independent salt — the syncSalt, registered on
 * the account record; the relay stores only the salt and the
 * ciphertext). The verifier is never used as an encryption key:
 * it is sent to the relay, so anything derived from it alone
 * would be readable by the relay. The derived sync key is kept
 * in the session record next to the session token — the same
 * device-local trust domain (the blob's content is this device's
 * own profile + settings, which live on the device in plaintext
 * anyway); the E2EE boundary is the relay / KV, which now holds
 * ciphertext only. Consequence, stated in the Settings UI: an
 * account password that is forgotten makes the synced data
 * unrecoverable — the relay cannot reset it.
 *
 * Migration: accounts and blobs predate the encryption. The blob
 * form is self-describing ({ enc: "e2ee-v1", iv, ct } vs the
 * legacy { profile, settings }); a plaintext blob pulled by an
 * E2EE-ready client is applied as before and immediately
 * re-pushed in encrypted form, and a legacy account gains its
 * syncSalt at its next login (first writer wins on the relay, so
 * every device converges on the same salt and key). Sessions
 * saved before E2EE carry no sync key: they keep syncing in the
 * legacy form until the next login derives one.
 *
 * Conflicts: last-write-wins on a millisecond timestamp. Login
 * pulls the server's latest blob and applies it; changes made while
 * signed in are pushed (debounced); a stale push is refused by the
 * relay and the client converges onto the server's blob.
 */

export interface CloudSession {
  accountId: string;
  token: string;
  expiresAt: number;
  /** updatedAt of the newest sync blob this device has converged on. */
  lastSyncAt: number;
  /** Sync-E2EE salt (base64) registered on the account. Absent on
   *  sessions saved before E2EE existed. */
  syncSalt?: string;
  /** Derived sync encryption key (base64 raw AES-256 bytes), kept
   *  with the session token — see the header note. Absent when the
   *  session predates E2EE; sync then stays in the legacy form
   *  until the next login. */
  syncKey?: string;
}

export interface SyncBlob {
  profile: { name: string; icon: string };
  settings: OsSettings;
  updatedAt: number;
}

/** The wire/storage form of a sync blob: either the legacy
 *  plaintext shape or the encrypted envelope. updatedAt always
 *  stays outside the ciphertext (the relay's conflict rule and
 *  the client's freshness check both read it). */
export type StoredSyncBlob =
  | SyncBlob
  | { enc: "e2ee-v1"; iv: string; ct: string; updatedAt: number };

export function isEncryptedBlob(data: unknown): data is Extract<StoredSyncBlob, { enc: "e2ee-v1" }> {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { enc?: unknown }).enc === "e2ee-v1" &&
    typeof (data as { iv?: unknown }).iv === "string" &&
    typeof (data as { ct?: unknown }).ct === "string"
  );
}

const SESSION_KEY = "webos.sys.cloud.v1";
const EVENT = "webos-cloud-changed";
const PBKDF2_ITER = 600_000; // unified with the data vault KEK (review #7). Stored records keep their own iter and verify with it, so existing passwords are unaffected.
export const ACCOUNT_ID_RE = /^[A-Za-z0-9_.-]{3,32}$/;

/* ---------------- session storage ---------------- */

export function getCloudSession(): CloudSession | null {
  try {
    const raw = rawGetItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as CloudSession;
    if (!s.accountId || !s.token || typeof s.expiresAt !== "number") return null;
    if (s.expiresAt <= Date.now()) {
      rawRemoveItem(SESSION_KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

function saveSession(s: CloudSession | null): void {
  if (s) rawSetItem(SESSION_KEY, JSON.stringify(s));
  else rawRemoveItem(SESSION_KEY);
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function useCloudSession(): CloudSession | null {
  const [session, setSession] = useState<CloudSession | null>(() => getCloudSession());
  useEffect(() => {
    const fn = () => setSession(getCloudSession());
    window.addEventListener(EVENT, fn);
    return () => window.removeEventListener(EVENT, fn);
  }, []);
  return session;
}

/* ---------------- password derivation (mirrors lib/users.ts) ---------------- */

function b64encode(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
}
function b64decode(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveVerifier(password: string, salt: Uint8Array, iter: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: iter, hash: "SHA-256" },
    key,
    256,
  );
  return b64encode(new Uint8Array(bits));
}

/* ---------------- sync encryption (E2EE) ---------------- */

/**
 * Derive the sync encryption key from the account password and
 * the account's syncSalt. Domain-separated from the verifier
 * derivation twice over: a different salt (the syncSalt) AND a
 * context prefix mixed into that salt, so no input combination
 * can make the two derivations coincide.
 */
async function deriveSyncKey(password: string, syncSalt: Uint8Array): Promise<string> {
  const prefix = new TextEncoder().encode("webos-sync-e2ee-v1:");
  const salt = new Uint8Array(prefix.length + syncSalt.length);
  salt.set(prefix, 0);
  salt.set(syncSalt, prefix.length);
  return deriveVerifier(password, salt, PBKDF2_ITER);
}

async function importSyncKey(syncKeyB64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", b64decode(syncKeyB64) as BufferSource, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}

/** Chunked base64 for ciphertexts that can run to megabytes (the
 *  naive per-byte encoder above is only used on short values). */
function b64encodeLarge(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

async function encryptSyncData(
  syncKeyB64: string,
  data: { profile: { name: string; icon: string }; settings: OsSettings },
  updatedAt: number,
): Promise<StoredSyncBlob> {
  const key = await importSyncKey(syncKeyB64);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    new TextEncoder().encode(JSON.stringify(data)),
  );
  return { enc: "e2ee-v1", iv: b64encodeLarge(iv), ct: b64encodeLarge(new Uint8Array(ct)), updatedAt };
}

async function decryptSyncData(syncKeyB64: string, blob: Extract<StoredSyncBlob, { enc: "e2ee-v1" }>): Promise<SyncBlob> {
  const key = await importSyncKey(syncKeyB64);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64decode(blob.iv) as BufferSource },
    key,
    b64decode(blob.ct) as BufferSource,
  );
  const data = JSON.parse(new TextDecoder().decode(plain)) as {
    profile: { name: string; icon: string };
    settings: OsSettings;
  };
  return { profile: data.profile, settings: data.settings, updatedAt: blob.updatedAt };
}

/* ---------------- relay calls ---------------- */

export class CloudError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

async function apiPost(
  path: string,
  body: Record<string, unknown>,
  sessionToken?: string,
): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await gateFetch(relayEndpoint(path), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(sessionToken ? { "x-account-token": sessionToken } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new CloudError("network");
  }
  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    /* non-JSON error body */
  }
  if (!res.ok) {
    throw new CloudError(typeof json.error === "string" ? json.error : `http_${res.status}`);
  }
  return json;
}

/* ---------------- sync data ---------------- */

function collectSyncData(): { profile: { name: string; icon: string }; settings: OsSettings } {
  const active = getActiveUser();
  const settings = { ...getSettings() };
  // A custom wallpaper image is a data URL that can run to several
  // MB; if the whole blob would get unwieldy, sync everything else
  // and leave the image on this device.
  const probe = JSON.stringify({ profile: { name: active.name, icon: active.icon }, settings });
  if (probe.length > 6 * 1024 * 1024 && settings.wallpaperImage) {
    delete settings.wallpaperImage;
  }
  return { profile: { name: active.name, icon: active.icon }, settings };
}

let suppressPushUntil = 0;

function applySyncData(blob: SyncBlob): void {
  suppressPushUntil = Date.now() + 5000;
  const active = getActiveUser();
  if (blob.profile) {
    const name = typeof blob.profile.name === "string" ? blob.profile.name : active.name;
    const icon = typeof blob.profile.icon === "string" ? blob.profile.icon : active.icon;
    if (name !== active.name || icon !== active.icon) {
      renameUser(active.id, name, icon);
    }
  }
  if (blob.settings && typeof blob.settings === "object") {
    const { lang, ...rest } = blob.settings as OsSettings;
    updateSettings(rest);
    if (lang && lang !== getLang()) setLang(lang);
  }
}

/* ---------------- push / pull ---------------- */

let pushTimer: ReturnType<typeof setTimeout> | null = null;
let pushing = false;

export async function pushSync(): Promise<void> {
  const session = getCloudSession();
  if (!session || pushing) return;
  pushing = true;
  try {
    if (!session.syncKey) {
      // Pre-E2EE session: never overwrite an encrypted server
      // blob with a plaintext push (see lastPullBlockedByE2EE).
      // One read before the write keeps the downgrade impossible
      // on the automatic push path too.
      const cur = await apiPost("/account/sync-get", {}, session.token).catch(() => null);
      if (cur && isEncryptedBlob(cur.data)) {
        lastPullBlockedByE2EE = true;
        return;
      }
    }
    const data = collectSyncData();
    const updatedAt = Date.now();
    // E2EE sessions upload the encrypted form; a session without
    // a sync key (saved before E2EE) keeps the legacy form until
    // its next login.
    const wire: StoredSyncBlob = session.syncKey
      ? await encryptSyncData(session.syncKey, data, updatedAt)
      : { ...data, updatedAt };
    const res = await apiPost(
      "/account/sync-put",
      { data: wire, updatedAt },
      session.token,
    ).catch(async (err: unknown) => {
      // Stale push: the relay kept a newer blob. Converge onto it
      // (last-write-wins) instead of retrying ours.
      if (err instanceof CloudError && err.code === "conflict") {
        await pullSync(true);
        return null;
      }
      throw err;
    });
    if (res) {
      saveSession({ ...session, lastSyncAt: updatedAt });
    }
  } catch {
    /* offline / relay down: the next change or manual sync retries */
  } finally {
    pushing = false;
  }
}

function schedulePush(): void {
  if (!getCloudSession()) return;
  if (Date.now() < suppressPushUntil) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void pushSync();
  }, 1500);
}

/** Set when the last pull found an encrypted blob this session
 *  cannot read (no sync key): syncNow must not "helpfully" push
 *  over it in plaintext — that would silently downgrade the
 *  server copy and clobber the newer device state inside it. */
let lastPullBlockedByE2EE = false;

export async function pullSync(force = false): Promise<boolean> {
  const session = getCloudSession();
  if (!session) return false;
  const res = await apiPost("/account/sync-get", {}, session.token);
  const stored = (res.data ?? null) as StoredSyncBlob | null;
  lastPullBlockedByE2EE = false;
  if (!stored) {
    // Nothing on the server yet: seed it with this device's state.
    await pushSync();
    return true;
  }
  let data: SyncBlob;
  let wasPlaintext = false;
  if (isEncryptedBlob(stored)) {
    // Without the sync key (a pre-E2EE session) the blob is
    // unreadable here: leave lastSyncAt untouched so a later
    // login — which derives the key — still converges onto it.
    if (!session.syncKey) {
      lastPullBlockedByE2EE = true;
      return false;
    }
    try {
      data = await decryptSyncData(session.syncKey, stored);
    } catch {
      // Wrong key / corrupt ciphertext: never apply, never crash.
      return false;
    }
  } else {
    data = stored;
    wasPlaintext = true;
  }
  if (force || data.updatedAt > session.lastSyncAt) {
    applySyncData(data);
    saveSession({ ...getCloudSession()!, lastSyncAt: data.updatedAt });
    // Migration: a plaintext blob this E2EE-ready client just
    // converged on is re-pushed in encrypted form, so the relay
    // stops holding the plaintext copy at the next sync.
    if (wasPlaintext && session.syncKey) {
      await pushSync();
    }
    return true;
  }
  return false;
}

/** Manual "sync now": pull if the server is newer, otherwise push. */
export async function syncNow(): Promise<void> {
  const session = getCloudSession();
  if (!session) return;
  const applied = await pullSync(false);
  if (!applied && !lastPullBlockedByE2EE) await pushSync();
}

/* ---------------- account lifecycle ---------------- */

export async function createCloudAccount(accountId: string, password: string): Promise<void> {
  if (!ACCOUNT_ID_RE.test(accountId)) throw new CloudError("bad_account_id");
  if (!password) throw new CloudError("bad_password");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const verifier = await deriveVerifier(password, salt, PBKDF2_ITER);
  // New accounts are E2EE from birth: register the sync salt with
  // the create; the login below reads it back and derives the key.
  const syncSalt = b64encode(crypto.getRandomValues(new Uint8Array(16)));
  await apiPost("/account/create", {
    accountId,
    salt: b64encode(salt),
    verifier,
    iter: PBKDF2_ITER,
    syncSalt,
  });
  await loginCloudAccount(accountId, password);
}

export async function loginCloudAccount(accountId: string, password: string): Promise<void> {
  if (!ACCOUNT_ID_RE.test(accountId)) throw new CloudError("bad_account_id");
  const saltRes = await apiPost("/account/salt", { accountId }).catch((err: unknown) => {
    if (err instanceof CloudError && err.code === "no_such_account") {
      throw new CloudError("bad_credentials");
    }
    throw err;
  });
  const salt = b64decode(String(saltRes.salt ?? ""));
  const iter = typeof saltRes.iter === "number" ? saltRes.iter : PBKDF2_ITER;
  const verifier = await deriveVerifier(password, salt, iter);
  const res = await apiPost("/account/login", { accountId, verifier });
  const token = String(res.token);
  let syncSalt = typeof saltRes.syncSalt === "string" && saltRes.syncSalt ? saltRes.syncSalt : null;
  let syncKey: string | undefined;
  if (syncSalt) {
    syncKey = await deriveSyncKey(password, b64decode(syncSalt));
  }
  saveSession({
    accountId,
    token,
    expiresAt: Number(res.expiresAt),
    lastSyncAt: 0,
    ...(syncSalt ? { syncSalt } : {}),
    ...(syncKey ? { syncKey } : {}),
  });
  if (!syncSalt) {
    // Legacy account migration: register a fresh sync salt now
    // that a session exists. First writer wins on the relay — if
    // another device registered one first, adopt the returned
    // salt and re-derive, so every device shares one key.
    try {
      const candidate = b64encode(crypto.getRandomValues(new Uint8Array(16)));
      const setup = await apiPost("/account/sync-key-setup", { syncSalt: candidate }, token);
      const effective = typeof setup.syncSalt === "string" && setup.syncSalt ? setup.syncSalt : candidate;
      syncSalt = effective;
      syncKey = await deriveSyncKey(password, b64decode(effective));
      const cur = getCloudSession();
      if (cur) saveSession({ ...cur, syncSalt, syncKey });
    } catch {
      /* offline / relay without the route: sync stays legacy
         until the next login retries the migration */
    }
  }
  // Login converges this device onto the account's latest state
  // (or seeds the account with this device's state on first login).
  await pullSync(true);
}

export async function logoutCloudAccount(): Promise<void> {
  const session = getCloudSession();
  if (session) {
    try {
      await apiPost("/account/logout", {}, session.token);
    } catch {
      /* best effort: the local session is dropped either way */
    }
  }
  saveSession(null);
}

/* ---------------- wiring ---------------- */

let inited = false;
/** Boot wiring (main.tsx): while signed in, profile / settings
 *  changes are pushed automatically (debounced). */
export function initCloudSync(): void {
  if (inited) return;
  inited = true;
  window.addEventListener("webos-settings-changed", schedulePush);
  window.addEventListener("webos-users-changed", schedulePush);
}
