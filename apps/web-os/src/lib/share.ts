import { newFileId, vfsPut } from "./vfs";
import { vaultEnabled, vaultUnlocked } from "./dataVault";
import { postNotification } from "./notify";
import { requestOpenApp } from "./openWith";
import { t } from "./i18n";
import "./i18n/wave8";

/**
 * Web OS Share (Wave 8): one entry point — shareContent() data
 * plus a target list — behind the OS share sheet
 * (components/ShareSheet). Apps hand over {title, text, url?,
 * fileName?, imageBlob?} and the sheet offers ONLY targets that
 * can really receive that content:
 *
 * - Notepad (text only): the note is handed over through a
 *   sessionStorage stash + the open-app event, and the Notepad
 *   app itself creates the note through its own vault-aware
 *   store (see takeSharedNote in Notepad). Hidden while the data
 *   vault is enabled but locked — the Notepad would have nowhere
 *   durable to put it.
 * - Save as a VFS file: text becomes a text file; an image blob
 *   becomes a base64 binary file with its MIME type. vfsPut
 *   itself refuses while the vault is locked, and that error is
 *   surfaced to the user.
 * - Clipboard: text via navigator.clipboard, an image via
 *   ClipboardItem when the browser supports it (otherwise the
 *   target is not offered for images).
 * - Native share (navigator.share): only when the API exists
 *   and canShare accepts the payload (files included when an
 *   image is shared).
 *
 * Nothing is faked: a target that cannot take the content is
 * simply not listed.
 */

export interface ShareContent {
  title: string;
  text?: string;
  url?: string;
  /** Suggested VFS file name when saving as a file. */
  fileName?: string;
  /** Binary payload (e.g. the image viewer's current image). */
  imageBlob?: Blob;
}

export type ShareTargetId = "notepad" | "vfs" | "clipboard" | "native";

export interface ShareTarget {
  id: ShareTargetId;
  label: string;
  icon: string;
}

const NOTE_STASH_KEY = "webos.shareToNotepad.v1";
export const SHARE_NOTE_EVENT = "webos:share-note";

export interface SharedNote {
  title: string;
  body: string;
  at: number;
}

/** The plain-text rendering of a share payload (text + URL). */
export function sharePlainText(c: ShareContent): string {
  const parts = [c.text?.trim() ?? "", c.url?.trim() ?? ""].filter(Boolean);
  return parts.join("\n");
}

function hasText(c: ShareContent): boolean {
  return sharePlainText(c).length > 0;
}

function nativeShareData(c: ShareContent): ShareData | null {
  const data: ShareData = { title: c.title };
  const text = sharePlainText(c);
  if (text) data.text = text;
  if (c.url) data.url = c.url;
  if (c.imageBlob) {
    const file = new File([c.imageBlob], c.fileName || "image.png", {
      type: c.imageBlob.type || "image/png",
    });
    data.files = [file];
  }
  try {
    if (typeof navigator !== "undefined" && "share" in navigator) {
      if (!navigator.canShare || navigator.canShare(data)) return data;
      // Files unsupported: fall back to the text-only payload.
      if (data.files) {
        const textOnly: ShareData = { title: c.title };
        if (text) textOnly.text = text;
        if (c.url) textOnly.url = c.url;
        if (!navigator.canShare || navigator.canShare(textOnly)) return textOnly;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function clipboardImageSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    !!navigator.clipboard &&
    typeof (window as { ClipboardItem?: unknown }).ClipboardItem === "function" &&
    typeof navigator.clipboard.write === "function"
  );
}

/** The targets that can REALLY receive this content right now. */
export function shareTargets(c: ShareContent): ShareTarget[] {
  const out: ShareTarget[] = [];
  if (hasText(c) && !(vaultEnabled() && !vaultUnlocked())) {
    out.push({ id: "notepad", label: t("メモ帳に送る"), icon: "notebook-pen" });
  }
  out.push({ id: "vfs", label: t("ファイルとして保存"), icon: "folder-open" });
  if (hasText(c) && typeof navigator !== "undefined" && !!navigator.clipboard?.writeText) {
    out.push({ id: "clipboard", label: t("クリップボードにコピー"), icon: "clipboard-list" });
  } else if (c.imageBlob && clipboardImageSupported()) {
    out.push({ id: "clipboard", label: t("クリップボードにコピー"), icon: "clipboard-list" });
  }
  if (nativeShareData(c)) {
    out.push({ id: "native", label: t("他のアプリで共有"), icon: "share-2" });
  }
  return out;
}

/* ---------- target implementations ---------- */

/** Stash a note hand-off and ask the shell to open Notepad.
 *  Notepad consumes the stash via takeSharedNote(). */
export function shareToNotepad(c: ShareContent): void {
  const note: SharedNote = {
    title: c.title || t("無題"),
    body: sharePlainText(c),
    at: Date.now(),
  };
  try {
    sessionStorage.setItem(NOTE_STASH_KEY, JSON.stringify(note));
  } catch {
    /* storage unavailable: the live event below may still land */
  }
  window.dispatchEvent(new CustomEvent(SHARE_NOTE_EVENT, { detail: note }));
  requestOpenApp("notepad");
  postNotification("Web OS", t("メモ帳に送りました"), note.title);
}

/** Consume a pending shared note (Notepad calls this on mount
 *  and on the share-note event). Each stash is taken once. */
export function takeSharedNote(): SharedNote | null {
  try {
    const raw = sessionStorage.getItem(NOTE_STASH_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(NOTE_STASH_KEY);
    const p = JSON.parse(raw) as SharedNote;
    if (typeof p?.title !== "string" || typeof p?.body !== "string") return null;
    if (Date.now() - (p.at ?? 0) > 60_000) return null;
    return p;
  } catch {
    return null;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function defaultFileName(c: ShareContent): string {
  if (c.fileName) return c.fileName;
  const base = (c.title || t("無題")).replace(/[\\/:*?"<>|]/g, "_");
  return c.imageBlob ? `${base}.png` : `${base}.txt`;
}

/** Save the payload as a VFS file in the 共有 folder.
 *  Throws (e.g. vault locked) — the sheet reports it. */
export async function shareToVfs(c: ShareContent): Promise<void> {
  const name = defaultFileName(c);
  if (c.imageBlob) {
    const bytes = new Uint8Array(await c.imageBlob.arrayBuffer());
    await vfsPut({
      id: newFileId(),
      name,
      folder: t("共有"),
      content: bytesToBase64(bytes),
      encoding: "base64",
      mime: c.imageBlob.type || "application/octet-stream",
      updatedAt: Date.now(),
    });
  } else {
    await vfsPut({
      id: newFileId(),
      name,
      folder: t("共有"),
      content: sharePlainText(c),
      updatedAt: Date.now(),
    });
  }
  postNotification("Web OS", t("ファイルとして保存しました"), name);
}

export async function shareToClipboard(c: ShareContent): Promise<void> {
  const text = sharePlainText(c);
  if (text) {
    await navigator.clipboard.writeText(text);
  } else if (c.imageBlob && clipboardImageSupported()) {
    const ClipboardItemCtor = (window as unknown as {
      ClipboardItem: new (items: Record<string, Blob>) => ClipboardItem;
    }).ClipboardItem;
    await navigator.clipboard.write([
      new ClipboardItemCtor({ [c.imageBlob.type || "image/png"]: c.imageBlob }),
    ]);
  } else {
    throw new Error(t("コピーに失敗しました"));
  }
  postNotification("Web OS", t("コピーしました"), c.title);
}

export async function shareNative(c: ShareContent): Promise<void> {
  const data = nativeShareData(c);
  if (!data) throw new Error(t("共有先がありません"));
  await navigator.share(data);
}

/** Run one target. Returns true when the share landed. Errors
 *  are reported via notification by the caller (the sheet). */
export async function runShareTarget(id: ShareTargetId, c: ShareContent): Promise<void> {
  switch (id) {
    case "notepad":
      shareToNotepad(c);
      return;
    case "vfs":
      await shareToVfs(c);
      return;
    case "clipboard":
      await shareToClipboard(c);
      return;
    case "native":
      await shareNative(c);
      return;
  }
}
