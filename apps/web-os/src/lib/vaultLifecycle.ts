/**
 * Data-vault lifecycle orchestration (2026-12-13): enabling /
 * disabling / wiping the vault spans several stores, so the flows
 * live here instead of in the Settings UI.
 *
 *   enable:  verify (or set) the user's lock password → create the
 *            vault → encrypt the VFS contents in place → move the
 *            Notepad documents into the vault KV store.
 *   disable: (vault must be unlocked) decrypt the VFS contents back
 *            → move the Notepad documents back to localStorage →
 *            remove the vault metadata.
 *   wipe:    the forgot-passphrase path. Deletes the VFS database
 *            and the vault KV slots and removes the metadata. The
 *            encrypted data is gone for good — the UI must say so
 *            before calling this.
 */
import {
  vaultEnabled,
  vaultKvGet,
  vaultKvRemove,
  vaultKvSet,
  vaultKvWipeAll,
  vaultRemoveMeta,
  vaultSetup,
  vaultUnlock,
  vaultUnlocked,
} from "./dataVault";
import {
  getActiveUserId,
  setUserPassword,
  userHasPassword,
  verifyUserPassword,
} from "./users";
import { vfsDecryptAll, vfsEncryptAll, vfsMigrateLegacyVaultEnvelopes, vfsWipeDb } from "./vfs";

const NOTEPAD_SLOTS: Array<{ key: string; slot: string }> = [
  { key: "webos.notes.v1", slot: "notes.v1" },
  { key: "webos.notes.trash.v1", slot: "notes.trash.v1" },
];

/**
 * The unlock every UI surface should use (2026-12-15, encryption
 * full audit): vaultUnlock itself migrates the vault meta and the
 * vault KV slots from v1 to v2 envelopes; this wrapper adds the
 * VFS half (IndexedDB file/trash contents) so no store keeps
 * reading through the legacy format. Migration is best-effort and
 * never changes the unlock result.
 */
export async function unlockVaultAndMigrate(
  passphrase: string,
  uid: string = getActiveUserId(),
): Promise<boolean> {
  const ok = await vaultUnlock(passphrase, uid);
  if (ok) {
    try {
      await vfsMigrateLegacyVaultEnvelopes();
    } catch {
      /* best effort — retried on the next unlock */
    }
  }
  return ok;
}

export type EnableResult = { ok: true } | { ok: false; error: "already_enabled" | "bad_password" | "failed" };

export async function enableDataEncryption(passphrase: string): Promise<EnableResult> {
  const uid = getActiveUserId();
  if (vaultEnabled(uid)) return { ok: false, error: "already_enabled" };
  try {
    if (userHasPassword(uid)) {
      if (!(await verifyUserPassword(uid, passphrase))) {
        return { ok: false, error: "bad_password" };
      }
    } else {
      // No lock credential yet: the passphrase becomes the lock
      // password too (one credential, one unlock UI).
      await setUserPassword(uid, passphrase);
    }
    await vaultSetup(passphrase, uid);
    await vfsEncryptAll();
    for (const { key, slot } of NOTEPAD_SLOTS) {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        await vaultKvSet(slot, raw, uid);
        localStorage.removeItem(key);
      }
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "failed" };
  }
}

export async function disableDataEncryption(): Promise<boolean> {
  const uid = getActiveUserId();
  if (!vaultEnabled(uid) || !vaultUnlocked()) return false;
  try {
    await vfsDecryptAll();
    for (const { key, slot } of NOTEPAD_SLOTS) {
      const plain = await vaultKvGet(slot, uid).catch(() => null);
      if (plain !== null) {
        localStorage.setItem(key, plain);
        vaultKvRemove(slot, uid);
      }
    }
    vaultRemoveMeta(uid);
    return true;
  } catch {
    return false;
  }
}

/** Forgot-passphrase reset: destroys the encrypted data and the vault itself. */
export async function wipeEncryptedData(): Promise<void> {
  const uid = getActiveUserId();
  await vfsWipeDb();
  vaultKvWipeAll(uid);
  vaultRemoveMeta(uid);
}
