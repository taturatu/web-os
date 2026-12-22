/**
 * Data vault — opt-in encryption of the user's saved content at rest
 * (2026-12-13, owner's "do both" decision; design record in the
 * full-implementation queue's encryption section).
 *
 * Cryptography is Web Crypto only, no hand-rolled primitives:
 *   - Values are encrypted with AES-256-GCM under a random data key
 *     (DEK). Every encryption generates a fresh 12-byte IV with
 *     crypto.getRandomValues; IVs are never reused. A stored value
 *     is an envelope JSON { v: 1, iv, ct } (base64).
 *   - The DEK is wrapped (encrypted) by a key-encryption key (KEK)
 *     derived from the user's passphrase with PBKDF2 (SHA-256,
 *     600,000 iterations) over a random 16-byte salt. Wrapping the
 *     DEK — instead of encrypting data with the derived key
 *     directly — means a passphrase change only re-wraps the DEK
 *     and never re-encrypts the data.
 *   - Neither key is ever persisted in usable form: storage holds
 *     only { salt, wrappedDek, check } in the global key
 *     `webos.sys.vault.<userId>.v1`. The DEK lives in this module's
 *     memory only (as a non-extractable CryptoKey) and is dropped
 *     on lock (users.lockNow → "webos-lock-request") and on unload.
 *   - "check" is a known string encrypted under the DEK; a derived
 *     KEK that unwraps a DEK failing the check means the passphrase
 *     was wrong.
 *
 * The passphrase is the user's existing lock password: the lock
 * screen derives the KEK from the same password on a successful
 * unlock, so there is no second authentication UI. Pattern /
 * biometric unlocks cannot derive a key; in that case encrypted
 * content stays locked until the user enters the passphrase in the
 * Files / Notepad unlock affordance.
 */
import {
  GUEST_USER_ID,
  getActiveUserId,
  rawGetItem,
  rawKeys,
  rawRemoveItem,
  rawSetItem,
} from "./users";

const PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const CHECK_PLAIN = "webos-vault-check-v1";
export const VAULT_CHANGED_EVENT = "webos-vault-changed";

interface VaultMeta {
  salt: string; // base64 — PBKDF2 salt for the KEK
  dek: string; // envelope JSON (under the KEK) of the base64 raw DEK
  check: string; // envelope JSON (under the DEK) of CHECK_PLAIN
}

let memDek: CryptoKey | null = null;
let memUid: string | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((fn) => fn());
  try {
    window.dispatchEvent(new CustomEvent(VAULT_CHANGED_EVENT));
  } catch {
    /* non-browser context */
  }
}

export function subscribeVault(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function metaKey(uid: string): string {
  return `webos.sys.vault.${uid}.v1`;
}

export function vaultEnabled(uid: string = getActiveUserId()): boolean {
  // Guest sessions (Wave 7) never have a vault: the guest id has no
  // meta by construction, and this guard makes the isolation
  // explicit — a guest can neither read a normal user's vault meta
  // nor create one of its own.
  if (uid === GUEST_USER_ID) return false;
  return rawGetItem(metaKey(uid)) !== null;
}

export function vaultUnlocked(): boolean {
  return memDek !== null && memUid === getActiveUserId();
}

function loadMeta(uid: string): VaultMeta | null {
  try {
    const raw = rawGetItem(metaKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VaultMeta;
    if (
      typeof parsed.salt !== "string" ||
      typeof parsed.dek !== "string" ||
      typeof parsed.check !== "string"
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/* ---------- base64 helpers ---------- */
function b64encode(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}
function b64decode(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/* ---------- key derivation / DEK handling ---------- */
async function deriveKek(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function importDek(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw as BufferSource, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}

/* ---------- envelope encryption ---------- */
export interface VaultEnvelope {
  v: 1 | 2;
  iv: string;
  ct: string;
}

export function isVaultEnvelope(value: string): boolean {
  if (!value.startsWith('{"v":')) return false;
  try {
    const parsed = JSON.parse(value) as VaultEnvelope;
    return (parsed.v === 1 || parsed.v === 2) && typeof parsed.iv === "string" && typeof parsed.ct === "string";
  } catch {
    return false;
  }
}

/**
 * AAD context (review #7): v2 envelopes bind the ciphertext to
 * "webos-vault/v2/<userId>/<slot>" as AES-GCM additional data, so an
 * envelope copied into another user's store — or another slot of
 * the same user — fails decryption instead of silently succeeding.
 * v1 envelopes (written before AAD existed) carry no AAD. They are
 * migrated to v2 at unlock time (see vaultUnlock); outside the
 * migration paths the data read path refuses them. Everything
 * newly written is v2.
 */
function aadFor(uid: string, slot: string): string {
  return `webos-vault/v2/${uid}/${slot}`;
}

async function encryptWithKey(key: CryptoKey, plain: string, aad?: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ct = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: iv as BufferSource,
      ...(aad ? { additionalData: new TextEncoder().encode(aad) as BufferSource } : {}),
    },
    key,
    new TextEncoder().encode(plain),
  );
  const envelope: VaultEnvelope = {
    v: aad ? 2 : 1,
    iv: b64encode(iv),
    ct: b64encode(new Uint8Array(ct)),
  };
  return JSON.stringify(envelope);
}

/**
 * Decrypt an envelope. v1 (no-AAD) envelopes are LEGACY: they are
 * only accepted with `legacyV1: true`, which callers may pass
 * solely on the migration paths (the vaultUnlock meta unwrap and
 * the v1→v2 migration routines). The normal data read path
 * (vaultDecrypt / vaultKvGet / the VFS unseal) refuses v1, so a
 * v1 envelope that somehow escaped migration surfaces as
 * "locked" instead of being silently read through the unbound
 * legacy format (2026-12-15, encryption full audit).
 */
async function decryptWithKey(
  key: CryptoKey,
  envelopeJson: string,
  aad?: string,
  opts?: { legacyV1?: boolean },
): Promise<string> {
  const parsed = JSON.parse(envelopeJson) as VaultEnvelope;
  if (parsed.v !== 1 && parsed.v !== 2) throw new Error("vault: bad envelope version");
  if (parsed.v === 1 && !opts?.legacyV1) {
    throw new Error("vault: legacy v1 envelope — migration required");
  }
  if (parsed.v === 2 && !aad) throw new Error("vault: AAD required for v2 envelope");
  const plain = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: b64decode(parsed.iv) as BufferSource,
      ...(parsed.v === 2 ? { additionalData: new TextEncoder().encode(aad as string) as BufferSource } : {}),
    },
    key,
    b64decode(parsed.ct) as BufferSource,
  );
  return new TextDecoder().decode(plain);
}

/** True when the value is a v1 (pre-AAD) vault envelope. */
export function isLegacyV1Envelope(value: string): boolean {
  if (!isVaultEnvelope(value)) return false;
  try {
    return (JSON.parse(value) as VaultEnvelope).v === 1;
  } catch {
    return false;
  }
}

function requireDek(): CryptoKey {
  if (!memDek || memUid !== getActiveUserId()) throw new Error("vault: locked");
  return memDek;
}

/** Encrypt a string under the DEK, bound to a slot (default "data"). Throws when locked. */
export async function vaultEncrypt(plain: string, slot = "data"): Promise<string> {
  return encryptWithKey(requireDek(), plain, aadFor(getActiveUserId(), slot));
}

/** Decrypt an envelope string under the DEK. Throws when locked or on a wrong key. */
export async function vaultDecrypt(envelopeJson: string, slot = "data"): Promise<string> {
  return decryptWithKey(requireDek(), envelopeJson, aadFor(getActiveUserId(), slot));
}

/**
 * Migration-only decrypt: the ONE data-path reader allowed to open
 * a legacy v1 envelope. Used by the v1→v2 migration routines
 * (vaultKv below, lib/vfs) right after an unlock, which re-encrypt
 * whatever they read as v2. Never call this from a normal read
 * path — that is exactly the fallback the audit ordered removed.
 */
export async function vaultDecryptForMigration(envelopeJson: string, slot = "data"): Promise<string> {
  return decryptWithKey(requireDek(), envelopeJson, aadFor(getActiveUserId(), slot), { legacyV1: true });
}

/* ---------- lifecycle ---------- */
/**
 * Enable the vault for a user: fresh salt + fresh random DEK,
 * wrapped under the passphrase-derived KEK. The DEK stays in
 * memory, so the vault is unlocked right after setup. Data
 * migration is the caller's job (it differs per store).
 */
/** Minimum passphrase length when encryption is involved (review #7). */
export const VAULT_MIN_PASSPHRASE = 8;

export async function vaultSetup(passphrase: string, uid: string = getActiveUserId()): Promise<void> {
  if (uid === GUEST_USER_ID) {
    throw new Error("vault: guest sessions cannot enable the data vault");
  }
  if (passphrase.length < VAULT_MIN_PASSPHRASE) {
    throw new Error(`vault: passphrase must be at least ${VAULT_MIN_PASSPHRASE} characters`);
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const kek = await deriveKek(passphrase, salt);
  const dekKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
  const dekRaw = new Uint8Array(await crypto.subtle.exportKey("raw", dekKey));
  try {
    const wrappedDek = await encryptWithKey(kek, b64encode(dekRaw), aadFor(uid, "meta-dek"));
    const check = await encryptWithKey(dekKey, CHECK_PLAIN, aadFor(uid, "meta-check"));
    const meta: VaultMeta = { salt: b64encode(salt), dek: wrappedDek, check };
    rawSetItem(metaKey(uid), JSON.stringify(meta));
    memDek = await importDek(dekRaw);
  } finally {
    dekRaw.fill(0); // raw DEK bytes never linger (review #7)
  }
  memUid = uid;
  emit();
}

/**
 * Derive the KEK from the passphrase, unwrap the DEK and verify it
 * against the stored check value. On success the DEK is held in
 * memory. Returns false for a wrong passphrase (nothing changes).
 */
export async function vaultUnlock(passphrase: string, uid: string = getActiveUserId()): Promise<boolean> {
  const meta = loadMeta(uid);
  if (!meta) return false;
  let dekRaw: Uint8Array | null = null;
  try {
    const kek = await deriveKek(passphrase, b64decode(meta.salt));
    // The meta unwrap is a migration entry point: a vault created
    // before AAD existed still has v1 meta envelopes, so legacy
    // reading is allowed HERE (and in vaultChangePassphrase) —
    // migrateLegacyEnvelopes below immediately rewrites them as v2.
    dekRaw = b64decode(await decryptWithKey(kek, meta.dek, aadFor(uid, "meta-dek"), { legacyV1: true }));
    const dek = await importDek(dekRaw);
    const plain = await decryptWithKey(dek, meta.check, aadFor(uid, "meta-check"), { legacyV1: true });
    if (plain !== CHECK_PLAIN) return false;
    memDek = dek;
    memUid = uid;
    await migrateLegacyEnvelopes(uid, meta, kek, dek, dekRaw);
    emit();
    return true;
  } catch {
    return false;
  } finally {
    dekRaw?.fill(0); // raw DEK bytes never linger (review #7)
  }
}

/**
 * v1→v2 migration, run inside vaultUnlock while the KEK and DEK
 * are both at hand (2026-12-15, encryption full audit):
 *  - the vault meta (wrapped DEK + check) is re-wrapped as v2
 *    envelopes when either half is still v1;
 *  - every vault KV slot still holding a v1 envelope is decrypted
 *    through the migration path and re-encrypted as v2.
 * The VFS stores live in IndexedDB and are migrated by
 * lib/vaultLifecycle's wrapper around this unlock (it owns the
 * cross-store flows). Best-effort throughout: a slot that fails to
 * migrate stays v1 (and unreadable to the normal read path, which
 * surfaces it as locked) rather than failing the unlock itself.
 */
async function migrateLegacyEnvelopes(
  uid: string,
  meta: VaultMeta,
  kek: CryptoKey,
  dek: CryptoKey,
  dekRaw: Uint8Array,
): Promise<void> {
  try {
    if (isLegacyV1Envelope(meta.dek) || isLegacyV1Envelope(meta.check)) {
      const wrappedDek = await encryptWithKey(kek, b64encode(dekRaw), aadFor(uid, "meta-dek"));
      const check = await encryptWithKey(dek, CHECK_PLAIN, aadFor(uid, "meta-check"));
      rawSetItem(metaKey(uid), JSON.stringify({ salt: meta.salt, dek: wrappedDek, check } satisfies VaultMeta));
    }
  } catch {
    /* best effort — retried on the next unlock */
  }
  const prefix = `u/${uid}/webos.vaultkv.`;
  for (const key of rawKeys()) {
    if (!key.startsWith(prefix)) continue;
    try {
      const raw = rawGetItem(key);
      if (raw === null || !isLegacyV1Envelope(raw)) continue;
      const name = key.slice(prefix.length);
      const plain = await decryptWithKey(dek, raw, aadFor(uid, `kv:${name}`), { legacyV1: true });
      rawSetItem(key, await encryptWithKey(dek, plain, aadFor(uid, `kv:${name}`)));
    } catch {
      /* best effort per slot */
    }
  }
}

/**
 * Change the passphrase: verify the current one, then re-wrap the
 * same DEK under a KEK derived from the new passphrase with a fresh
 * salt. Encrypted data is untouched. Returns false when the current
 * passphrase is wrong.
 */
export async function vaultChangePassphrase(
  currentPassphrase: string,
  newPassphrase: string,
  uid: string = getActiveUserId(),
): Promise<boolean> {
  const meta = loadMeta(uid);
  if (!meta) return false;
  if (newPassphrase.length < VAULT_MIN_PASSPHRASE) return false;
  try {
    const oldKek = await deriveKek(currentPassphrase, b64decode(meta.salt));
    // Migration entry point like vaultUnlock: pre-AAD vaults still
    // unwrap here, and the rewrite below stores v2 envelopes.
    const dekRawB64 = await decryptWithKey(oldKek, meta.dek, aadFor(uid, "meta-dek"), { legacyV1: true });
    const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
    const newKek = await deriveKek(newPassphrase, salt);
    const wrappedDek = await encryptWithKey(newKek, dekRawB64, aadFor(uid, "meta-dek"));
    let check = meta.check;
    if (isLegacyV1Envelope(check)) {
      // The DEK is at hand: verify the v1 check value and re-issue
      // it as a v2 envelope so no v1 meta survives the rewrite.
      try {
        const dek = await importDek(b64decode(dekRawB64));
        const plain = await decryptWithKey(dek, check, aadFor(uid, "meta-check"), { legacyV1: true });
        if (plain === CHECK_PLAIN) {
          check = await encryptWithKey(dek, CHECK_PLAIN, aadFor(uid, "meta-check"));
        }
      } catch {
        /* keep the v1 check — vaultUnlock's migration retries it */
      }
    }
    const next: VaultMeta = { salt: b64encode(salt), dek: wrappedDek, check };
    rawSetItem(metaKey(uid), JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

/** Drop the in-memory DEK. Stored data is untouched (and unreadable until the next unlock). */
export function vaultLock(): void {
  if (memDek === null) return;
  memDek = null;
  memUid = null;
  emit();
}

/**
 * Remove the vault metadata and lock. The caller must have migrated
 * the data back to plaintext first (or be wiping it): after this,
 * envelopes can never be decrypted again.
 */
export function vaultRemoveMeta(uid: string = getActiveUserId()): void {
  rawRemoveItem(metaKey(uid));
  if (memUid === uid) {
    memDek = null;
    memUid = null;
  }
  emit();
}

/* ---------- vault-backed key/value store (per user) ---------- */
/**
 * Named string slots whose values are stored as envelopes under the
 * active user's namespace. Used by stores that migrate their whole
 * payload into the vault (e.g. the Notepad documents).
 */
function kvRawKey(name: string, uid: string): string {
  return `u/${uid}/webos.vaultkv.${name}`;
}

export async function vaultKvSet(name: string, plain: string, uid: string = getActiveUserId()): Promise<void> {
  rawSetItem(kvRawKey(name, uid), await vaultEncrypt(plain, `kv:${name}`));
}

export async function vaultKvGet(name: string, uid: string = getActiveUserId()): Promise<string | null> {
  const raw = rawGetItem(kvRawKey(name, uid));
  if (raw === null) return null;
  return vaultDecrypt(raw, `kv:${name}`);
}

export function vaultKvRemove(name: string, uid: string = getActiveUserId()): void {
  rawRemoveItem(kvRawKey(name, uid));
}

/** Remove every vault KV slot of a user (the forgot-passphrase wipe path). */
export function vaultKvWipeAll(uid: string = getActiveUserId()): void {
  const prefix = `u/${uid}/webos.vaultkv.`;
  for (const key of rawKeys()) {
    if (key.startsWith(prefix)) rawRemoveItem(key);
  }
}

/* Locking the OS locks the vault: users.lockNow() dispatches this
 * event, and the key must not outlive the unlock it came from. */
if (typeof window !== "undefined") {
  window.addEventListener("webos-lock-request", () => vaultLock());
}
