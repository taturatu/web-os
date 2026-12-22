/**
 * Password-encrypted backup envelope (Wave 5, 2026-12-13).
 *
 * Standalone from lib/dataVault: the vault's DEK belongs to the OS
 * lock passphrase and is only available while the vault is unlocked,
 * whereas a backup file must be decryptable on any machine with just
 * the password the user typed at export time. The construction is
 * the same Web Crypto recipe as the vault — PBKDF2 (SHA-256,
 * 600,000 iterations, random 16-byte salt) deriving an AES-256-GCM
 * key, fresh random 12-byte IV per encryption — wrapped in a
 * self-describing JSON envelope:
 *
 *   { format: "webos-backup-encrypted", v: 1,
 *     kdf: { name: "PBKDF2", hash: "SHA-256", iterations, salt },
 *     iv, ct }            (salt / iv / ct are base64)
 *
 * AES-GCM authentication makes a wrong password (or a tampered file)
 * fail decryption outright; there is no separate checksum to forge.
 */

export const BACKUP_ENCRYPTED_FORMAT = "webos-backup-encrypted";
const PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export interface BackupEnvelope {
  format: typeof BACKUP_ENCRYPTED_FORMAT;
  v: 1;
  kdf: { name: "PBKDF2"; hash: "SHA-256"; iterations: number; salt: string };
  iv: string;
  ct: string;
}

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

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** True when `text` parses as an encrypted-backup envelope. */
export function isEncryptedBackup(text: string): boolean {
  try {
    const parsed = JSON.parse(text) as Partial<BackupEnvelope>;
    return (
      !!parsed &&
      typeof parsed === "object" &&
      parsed.format === BACKUP_ENCRYPTED_FORMAT &&
      typeof parsed.iv === "string" &&
      typeof parsed.ct === "string" &&
      !!parsed.kdf &&
      typeof parsed.kdf.salt === "string"
    );
  } catch {
    return false;
  }
}

/** Encrypt a backup payload string under `password`; returns the envelope JSON. */
export async function encryptBackupText(plain: string, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(password, salt, PBKDF2_ITERATIONS);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    new TextEncoder().encode(plain),
  );
  const envelope: BackupEnvelope = {
    format: BACKUP_ENCRYPTED_FORMAT,
    v: 1,
    kdf: { name: "PBKDF2", hash: "SHA-256", iterations: PBKDF2_ITERATIONS, salt: b64encode(salt) },
    iv: b64encode(iv),
    ct: b64encode(new Uint8Array(ct)),
  };
  return JSON.stringify(envelope, null, 2);
}

/**
 * Decrypt an envelope produced by encryptBackupText. Throws on a
 * wrong password or a corrupted / tampered envelope (AES-GCM auth).
 */
const MIN_PBKDF2_ITERATIONS = 100_000;
const MAX_PBKDF2_ITERATIONS = 1_000_000;
/** AES-GCM tag (16 bytes) plus at least one byte of plaintext. */
const MIN_CIPHERTEXT_BYTES = 17;

export async function decryptBackupText(envelopeJson: string, password: string): Promise<string> {
  const parsed = JSON.parse(envelopeJson) as BackupEnvelope;
  if (parsed.format !== BACKUP_ENCRYPTED_FORMAT || parsed.v !== 1) {
    throw new Error("backup: not an encrypted backup envelope");
  }
  // Validate every KDF / cipher parameter BEFORE deriving a key
  // (security fix, 2026-12-18): an untrusted envelope could otherwise
  // name an absurd iteration count and hang the tab in PBKDF2, or
  // smuggle malformed salt / IV lengths into WebCrypto.
  const kdf = parsed.kdf;
  if (!kdf || kdf.name !== "PBKDF2" || kdf.hash !== "SHA-256") {
    throw new Error("backup: unsupported kdf parameters");
  }
  if (
    !Number.isInteger(kdf.iterations) ||
    kdf.iterations < MIN_PBKDF2_ITERATIONS ||
    kdf.iterations > MAX_PBKDF2_ITERATIONS
  ) {
    throw new Error("backup: kdf iterations out of range");
  }
  const salt = b64decode(kdf.salt);
  if (salt.length !== SALT_BYTES) {
    throw new Error("backup: bad salt length");
  }
  const iv = b64decode(parsed.iv);
  if (iv.length !== IV_BYTES) {
    throw new Error("backup: bad iv length");
  }
  const ct = b64decode(parsed.ct);
  if (ct.length < MIN_CIPHERTEXT_BYTES) {
    throw new Error("backup: ciphertext too short");
  }
  const key = await deriveKey(password, salt, kdf.iterations);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    ct as BufferSource,
  );
  return new TextDecoder().decode(plain);
}
