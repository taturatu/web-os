import { trashClear, trashList, vfsMoveToTrash } from "./vfs";
import { vaultEnabled, vaultUnlocked } from "./dataVault";
import { postNotification } from "./notify";
import { playSfx } from "./sfx";
import { t } from "./i18n";
import "./i18n/wave9";

/**
 * Desktop trash-can operations (Wave 9).
 *
 * These are thin shell-facing wrappers over the ONE trash
 * implementation in lib/vfs — the same `trashList` /
 * `vfsMoveToTrash` / `trashClear` the ゴミ箱 app (TrashApp) uses —
 * so the desktop icon and the app can never drift apart. What
 * lives here is only the shell policy around them:
 *
 * - Data-vault lock: while the vault is enabled but locked, a
 *   move or an empty is REFUSED and reported through a
 *   notification. The records stay exactly where they are; the
 *   desktop never falls back to handling sealed content as if it
 *   were plaintext.
 * - Outcomes (moved count, emptied, failure reason) are reported
 *   through the notification centre, like the Wave 8 desktop
 *   drop-save does.
 */

/** True when trash mutations must be refused (vault on + locked). */
export function trashVaultLocked(): boolean {
  return vaultEnabled() && !vaultUnlocked();
}

function notifyLocked(): void {
  postNotification(
    "Web OS",
    t("データ暗号化がロックされているため、この操作はできません"),
    t("ゴミ箱"),
  );
}

/** Current trash item count (metadata only — readable while the
 *  vault is locked, so the icon can show empty / non-empty). */
export async function desktopTrashCount(): Promise<number> {
  return (await trashList()).length;
}

/**
 * Move VFS files to the trash (desktop icon drop, Delete key,
 * bulk selection). Returns how many actually moved; failures and
 * the vault-lock refusal are notified here, never silent.
 */
export async function moveFilesToTrash(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  if (trashVaultLocked()) {
    notifyLocked();
    return 0;
  }
  let moved = 0;
  let lastError: string | null = null;
  for (const id of ids) {
    try {
      await vfsMoveToTrash(id);
      moved++;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  if (moved > 0) {
    playSfx("trash");
    postNotification(
      "Web OS",
      t("{count}件をゴミ箱へ移動しました", { count: moved }),
      t("ゴミ箱"),
    );
  }
  if (lastError) {
    postNotification(
      "Web OS",
      t("ゴミ箱への移動に失敗しました: {msg}", { msg: lastError }),
      "",
    );
  }
  return moved;
}

/**
 * Permanently delete everything in the trash — the exact same
 * `trashClear()` the ゴミ箱 app's "empty" button calls. The
 * caller owns the confirmation UI; this owns the vault guard and
 * the reporting. Returns true when the trash was emptied.
 */
export async function emptyDesktopTrash(): Promise<boolean> {
  if (trashVaultLocked()) {
    notifyLocked();
    return false;
  }
  try {
    await trashClear();
    playSfx("trash");
    postNotification("Web OS", t("ゴミ箱を空にしました"), t("ゴミ箱"));
    return true;
  } catch (e) {
    postNotification(
      "Web OS",
      t("ゴミ箱を空にできませんでした: {msg}", {
        msg: e instanceof Error ? e.message : String(e),
      }),
      "",
    );
    return false;
  }
}
