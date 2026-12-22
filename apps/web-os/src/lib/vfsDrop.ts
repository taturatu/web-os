import { useRef, useState, type DragEvent as ReactDragEvent } from "react";
import { vfsGet, type VFile } from "./vfs";
import { postNotification } from "./notify";
import { t } from "./i18n";
import "./i18n/wave5";

/**
 * VFS drag & drop (Wave 5): dragging a file out of the 仮想ファイル
 * app (the VFS file manager) onto another app's window opens the
 * file in that app.
 *
 * The drag payload is deliberately tiny — just the VFS file id and
 * name under a Web OS MIME type — and the receiver resolves the
 * full record through lib/vfs (vfsGet), so vault sealing / locking
 * is honoured exactly as if the app had listed the file itself: a
 * locked file never leaks content, it surfaces a notification
 * instead of opening.
 *
 * Receiving apps use the useVfsDrop hook on their root element;
 * it classifies the file (text / markdown / image) and only calls
 * the app's handler for kinds the app declared it accepts.
 */

export const VFS_FILE_MIME = "application/x-webos-vfs-file";

export type VfsFileKind = "text" | "markdown" | "image" | "other";

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i;
const MD_EXT = /\.(md|markdown)$/i;
const TEXT_EXT = /\.(txt|md|markdown|json|csv|log|xml|html|css|js|ts|tsx|jsx|yml|yaml|toml|ini|sh|py)$/i;

/** Classify a VFS record for routing: image payloads (base64 with
 *  an image MIME, or an image extension) first, then Markdown by
 *  extension, then any non-binary text. */
export function vfsFileKind(file: VFile): VfsFileKind {
  if (file.mime?.startsWith("image/") || IMAGE_EXT.test(file.name)) return "image";
  if (MD_EXT.test(file.name)) return "markdown";
  if (file.encoding !== "base64" && (TEXT_EXT.test(file.name) || !file.mime)) return "text";
  return "other";
}

/** The built-in app a kind opens in by default (documentation /
 *  future routing helper — receivers opt in individually). */
export function appIdForVfsKind(kind: VfsFileKind): string | null {
  switch (kind) {
    case "image":
      return "imgview";
    case "markdown":
      return "markdown";
    case "text":
      return "notepad";
    default:
      return null;
  }
}

/** Drag source side: stamp the drag with the file's id + name. */
export function setVfsDragData(e: ReactDragEvent, file: Pick<VFile, "id" | "name">): void {
  try {
    e.dataTransfer.setData(VFS_FILE_MIME, JSON.stringify({ id: file.id, name: file.name }));
    // Plain-text fallback so the drag still carries something
    // meaningful over surfaces that only read text.
    e.dataTransfer.setData("text/plain", file.name);
    e.dataTransfer.effectAllowed = "copy";
  } catch {
    /* dataTransfer unavailable (synthetic events) — drag is a no-op */
  }
}

/** True while a drag carrying a VFS file is over the element.
 *  (During dragover the payload itself is unreadable by design —
 *  only the type list is visible — so classification waits for
 *  the drop.) */
export function hasVfsDrag(e: ReactDragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes(VFS_FILE_MIME);
}

function readDragFileId(e: ReactDragEvent): string | null {
  try {
    const raw = e.dataTransfer.getData(VFS_FILE_MIME);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { id?: unknown };
    return typeof parsed.id === "string" ? parsed.id : null;
  } catch {
    return null;
  }
}

/**
 * Resolve a drop event to its VFS record (null when the drag is
 * not a VFS drag, the file is gone, or it is vault-locked — the
 * locked case posts a notification so the user learns why nothing
 * opened). Exported for receivers that already own their drop
 * handler (e.g. the image viewer, which also accepts real files);
 * most apps should use useVfsDrop instead.
 */
export async function resolveVfsDropFile(e: ReactDragEvent): Promise<VFile | null> {
  const id = readDragFileId(e);
  if (!id) return null;
  try {
    const file = await vfsGet(id);
    if (!file) return null;
    if (file.locked) {
      postNotification(
        "Web OS",
        t("暗号化がロックされているためファイルを開けません"),
        file.name,
      );
      return null;
    }
    return file;
  } catch {
    return null;
  }
}

export interface VfsDropHandlers {
  onDragOver: (e: ReactDragEvent) => void;
  onDragLeave: (e: ReactDragEvent) => void;
  onDrop: (e: ReactDragEvent) => void;
}

/**
 * Receiver hook. Spread `handlers` onto the app's root element and
 * use `dragOver` for the highlight. `accept` lists the kinds this
 * app can open (e.g. ["text", "markdown"] for the notepad); other
 * kinds are ignored so a stray drop never opens garbage. The
 * handler receives the fully resolved (and, when needed,
 * decrypted) VFile.
 */
export function useVfsDrop(
  accept: VfsFileKind[],
  onFile: (file: VFile, kind: VfsFileKind) => void,
): { dragOver: boolean; handlers: VfsDropHandlers } {
  const [dragOver, setDragOver] = useState(false);
  const acceptRef = useRef(accept);
  acceptRef.current = accept;
  const onFileRef = useRef(onFile);
  onFileRef.current = onFile;

  const handlers: VfsDropHandlers = {
    onDragOver: (e) => {
      if (!hasVfsDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      setDragOver(true);
    },
    onDragLeave: () => setDragOver(false),
    onDrop: (e) => {
      setDragOver(false);
      if (!hasVfsDrag(e)) return;
      e.preventDefault();
      e.stopPropagation();
      void resolveVfsDropFile(e).then((file) => {
        if (!file) return;
        const kind = vfsFileKind(file);
        if (!acceptRef.current.includes(kind)) return;
        onFileRef.current(file, kind);
      });
    },
  };
  return { dragOver, handlers };
}
