import { newFileId, vfsPut } from "./vfs";
import { postNotification } from "./notify";
import { isGuestSession } from "./users";
import { t } from "./i18n";
import "./i18n/wave8";

/**
 * Desktop drag & drop (Wave 8): files dragged from the host OS
 * onto the Web OS desktop are saved into the VFS "デスクトップ"
 * folder (the VFS is per-user, so a guest session saves into the
 * guest namespace — which is wiped when the guest exits, exactly
 * like everything else a guest does).
 *
 * Storage shape matches the 仮想ファイル app's own importers:
 * text files are stored as text, everything else as a base64
 * payload with its MIME type. When the data vault is enabled and
 * locked, vfsPut refuses the write; that failure (and any other)
 * is reported through a notification and counted, never hidden.
 */

const TEXT_EXT = /\.(txt|md|markdown|json|csv|log|xml|html|css|js|ts|tsx|jsx|yml|yaml|toml|ini|sh|py)$/i;

export function isTextLikeFile(f: File): boolean {
  return f.type.startsWith("text/") || TEXT_EXT.test(f.name) || f.type === "application/json";
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

/** Save dropped host files into the VFS desktop folder.
 *  Returns how many landed; posts the summary notification. */
export async function saveDroppedFilesToDesktop(files: File[]): Promise<number> {
  const folder = t("デスクトップ");
  let saved = 0;
  let lastError: string | null = null;
  for (const f of files) {
    try {
      if (isTextLikeFile(f)) {
        await vfsPut({
          id: newFileId(),
          name: f.name || t("無題"),
          folder,
          content: await f.text(),
          updatedAt: Date.now(),
        });
      } else {
        const bytes = new Uint8Array(await f.arrayBuffer());
        await vfsPut({
          id: newFileId(),
          name: f.name || t("無題"),
          folder,
          content: bytesToBase64(bytes),
          encoding: "base64",
          mime: f.type || "application/octet-stream",
          updatedAt: Date.now(),
        });
      }
      saved++;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  if (saved > 0) {
    postNotification(
      "Web OS",
      t("{count}件をデスクトップに保存しました", { count: saved }),
      isGuestSession()
        ? t("ゲストとして利用中")
        : folder,
    );
  }
  if (lastError) {
    postNotification(
      "Web OS",
      t("デスクトップへの保存に失敗しました: {msg}", { msg: lastError }),
      "",
    );
  }
  return saved;
}

/** True while a drag from the host OS carries real files. */
export function dragHasHostFiles(e: { dataTransfer: DataTransfer | null }): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes("Files");
}
