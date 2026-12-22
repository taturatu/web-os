/**
 * Download files through the proxy.
 *
 * Links inside the Ultraviolet iframe can't save files on their own: the
 * service worker intercepts the navigation and streams the response back as
 * a page, so the browser never treats it as a download. Instead we fetch the
 * target through the same Bare-Mux/Epoxy(Wisp) transport from the page
 * itself, get a Blob, and save it with a plain <a download> click — which
 * the service worker does not intercept (blob: URL, non-proxied path).
 *
 * Primary path: BareClient.fetch (talks to the Bare-Mux SharedWorker, same
 * transport the UV service worker uses). Fallback: a normal fetch() of the
 * UV-prefixed URL, which the service worker answers.
 *
 * Where the file lands (see saveDownloadedBlob):
 *  1. The shared folder the user picked in the File Manager (its directory
 *     handle is persisted in IndexedDB and written to directly via the
 *     File System Access API) — the primary destination.
 *  2. If no folder is configured / permission can't be obtained / the API
 *     is unavailable, a plain <a download> save (Chrome's default Downloads
 *     folder). The UI says which one happened.
 * Either way the file is also mirrored into the user's virtual file
 * system (「ダウンロード」 folder — see importDownloadToVfs below).
 */
import { getBareClient, proxiedUrl } from "./proxy";
import {
  ensureDirWritePermission,
  fsAccessSupported,
  loadDownloadDirHandle,
  writeBlobToDir,
} from "./fsHandles";
import { newFileId, vfsPut } from "./vfs";

export interface ProxiedDownload {
  blob: Blob;
  filename: string;
  finalUrl: string;
  status: number;
  via: "bare" | "service-worker";
}

/** Extensions treated as "this link is a file, download it instead of navigating". */
export const FILE_EXTENSIONS = new Set([
  "zip", "pdf", "png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico",
  "mp4", "webm", "mov", "mp3", "wav", "ogg", "flac",
  "exe", "msi", "dmg", "iso", "img", "apk", "deb", "rpm",
  "tar", "gz", "tgz", "bz2", "xz", "7z", "rar",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "csv", "txt",
  "json", "xml", "epub", "torrent", "bin", "dmg",
]);

export function isFileUrl(url: string): boolean {
  try {
    const path = new URL(url).pathname;
    const seg = path.split("/").pop() ?? "";
    const dot = seg.lastIndexOf(".");
    if (dot <= 0) return false;
    return FILE_EXTENSIONS.has(seg.slice(dot + 1).toLowerCase());
  } catch {
    return false;
  }
}

function sanitizeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, "_").replace(/\s+/g, " ").trim() || "download.bin";
}

/** Parse `filename=` / `filename*=` out of a Content-Disposition header value. */
export function filenameFromContentDisposition(cd: string | null | undefined): string | null {
  if (!cd) return null;
  // RFC 5987: filename*=UTF-8''percent-encoded
  const star = /filename\*\s*=\s*(?:[^']*)''([^;]+)/i.exec(cd);
  if (star) {
    try {
      return sanitizeFilename(decodeURIComponent(star[1].replace(/^"|"$/g, "")));
    } catch { /* fall through */ }
  }
  const plain = /filename\s*=\s*("([^"]+)"|[^;]+)/i.exec(cd);
  if (plain) {
    const raw = (plain[2] ?? plain[1]).trim();
    try {
      return sanitizeFilename(decodeURIComponent(raw));
    } catch {
      return sanitizeFilename(raw);
    }
  }
  return null;
}

export function filenameFromUrl(url: string): string {
  try {
    const seg = new URL(url).pathname.split("/").filter(Boolean).pop();
    if (seg) {
      try {
        return sanitizeFilename(decodeURIComponent(seg));
      } catch {
        return sanitizeFilename(seg);
      }
    }
  } catch { /* not a URL */ }
  return "download.bin";
}

function headerValue(
  headers: { get(name: string): string | null } | Record<string, string | string[]> | undefined,
  name: string,
): string | null {
  if (!headers) return null;
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(name);
  }
  const rec = headers as Record<string, string | string[]>;
  const v = rec[name] ?? rec[name.toLowerCase()];
  return Array.isArray(v) ? v.join(", ") : (v ?? null);
}

/* ------------------------------------------------------------------ *
 * Filename extension completion + content sanity guard.
 *
 * Real-world download URLs very often carry no file extension at all
 * (…/image/abc123, …/download?id=…, CDN paths), and neither does every
 * Content-Disposition. The old code saved those names verbatim, so the
 * file landed on disk extensionless and nothing could open it. Complete
 * the extension from the response Content-Type first, then from the
 * body's magic bytes, and only as a last resort use ".bin".
 *
 * The guard is the other half: some "download" URLs answer 200 with an
 * HTML page instead of the file (bot walls, login redirects, expired
 * links, hotlink protection — and, if the service worker is stale, our
 * own SPA fallback page). Saving that under an image/archive name
 * produces exactly the "no extension, and a decode error even after
 * adding one" report. Refuse loudly instead of saving garbage.
 * ------------------------------------------------------------------ */

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
  "image/bmp": ".bmp",
  "image/x-icon": ".ico",
  "image/vnd.microsoft.icon": ".ico",
  "image/avif": ".avif",
  "image/heic": ".heic",
  "image/tiff": ".tif",
  "application/pdf": ".pdf",
  "application/zip": ".zip",
  "application/gzip": ".gz",
  "application/x-gzip": ".gz",
  "application/x-tar": ".tar",
  "application/x-bzip2": ".bz2",
  "application/x-xz": ".xz",
  "application/x-7z-compressed": ".7z",
  "application/x-rar-compressed": ".rar",
  "application/vnd.android.package-archive": ".apk",
  "application/epub+zip": ".epub",
  "application/json": ".json",
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
  "audio/mpeg": ".mp3",
  "audio/ogg": ".ogg",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/flac": ".flac",
  "text/plain": ".txt",
  "text/csv": ".csv",
  "application/x-msdownload": ".exe",
  "application/x-msdos-program": ".exe",
  "application/x-apple-diskimage": ".dmg",
  "application/x-iso9660-image": ".iso",
};

/** Extensions whose payload must be binary — an HTML body is never valid. */
const BINARY_EXTENSIONS = new Set([
  "zip", "pdf", "png", "jpg", "jpeg", "gif", "webp", "bmp", "ico",
  "mp4", "webm", "mov", "mp3", "wav", "ogg", "flac",
  "exe", "msi", "dmg", "iso", "img", "apk", "deb", "rpm",
  "tar", "gz", "tgz", "bz2", "xz", "7z", "rar",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "epub",
  "torrent", "bin",
]);

function filenameExtension(name: string): string {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(name);
  return m ? m[1].toLowerCase() : "";
}

/** Identify a file type from its leading bytes; null when unknown. */
function sniffExtension(head: Uint8Array): string | null {
  const at = (bytes: number[], offset = 0) =>
    bytes.every((b, i) => head[offset + i] === b);
  const ascii = (s: string, offset = 0) =>
    s.split("").every((c, i) => head[offset + i] === c.charCodeAt(0));
  if (at([0xff, 0xd8, 0xff])) return ".jpg";
  if (at([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return ".png";
  if (ascii("GIF8")) return ".gif";
  if (ascii("%PDF")) return ".pdf";
  if (ascii("PK\x03\x04") || ascii("PK\x05\x06") || ascii("PK\x07\x08")) return ".zip";
  if (ascii("RIFF") && ascii("WEBP", 8)) return ".webp";
  if (at([0x1f, 0x8b])) return ".gz";
  if (ascii("BZh")) return ".bz2";
  if (at([0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00])) return ".xz";
  if (at([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return ".7z";
  if (ascii("Rar!")) return ".rar";
  if (ascii("ftyp", 4)) return ".mp4";
  if (ascii("ID3") || at([0xff, 0xfb]) || at([0xff, 0xf3]) || at([0xff, 0xf2])) return ".mp3";
  if (ascii("OggS")) return ".ogg";
  if (ascii("fLaC")) return ".flac";
  if (ascii("MZ")) return ".exe";
  if (ascii("<?xml") || ascii("<svg")) return ".svg";
  return null;
}

function headLooksLikeHtml(head: Uint8Array): boolean {
  const text = new TextDecoder("utf-8", { fatal: false })
    .decode(head.subarray(0, 256))
    .replace(/^\uFEFF/, "")
    .trimStart()
    .toLowerCase();
  return (
    text.startsWith("<!doctype html") ||
    text.startsWith("<html") ||
    text.startsWith("<head") ||
    text.startsWith("<body")
  );
}

/**
 * Validate a fetched body against the name it would be saved under and
 * complete the name's extension. Throws when the server answered with
 * an HTML page for a binary-file download (see the note above).
 */
async function finalizeDownload(blob: Blob, filename: string): Promise<string> {
  const head = new Uint8Array(await blob.slice(0, 512).arrayBuffer());
  const mime = (blob.type || "").split(";")[0].trim().toLowerCase();
  const ext = filenameExtension(filename);
  const isHtml = mime === "text/html" || mime === "application/xhtml+xml" || headLooksLikeHtml(head);
  if (isHtml && !["html", "htm", "shtml", "txt"].includes(ext)) {
    throw new Error(
      "サーバーからファイルではなく Web ページ（HTML）が返されました。" +
        "リンク切れ・ログイン必須・サイト側のブロック（Bot 対策）の可能性があります。",
    );
  }
  if (ext) return filename;
  const completed = MIME_EXTENSIONS[mime] ?? sniffExtension(head) ?? ".bin";
  return filename + completed;
}

export type DownloadProgress = (loaded: number, total: number | null) => void;

/**
 * Read a fetch Response body as a Blob, streaming through a reader when
 * one is available so the caller can show progress. Falls back to
 * res.blob() when the body is not a readable stream (some transport
 * responses are already-buffered).
 */
async function readBodyWithProgress(
  res: Response,
  onProgress?: DownloadProgress,
): Promise<Blob> {
  const totalHeader = res.headers.get("content-length");
  const total = totalHeader ? Number.parseInt(totalHeader, 10) || null : null;
  const reader = res.body?.getReader?.();
  if (!reader) return res.blob();
  const chunks: BlobPart[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      onProgress?.(loaded, total);
    }
  }
  return new Blob(chunks, { type: res.headers.get("content-type") ?? "" });
}

/**
 * Fetch `target` through the proxy and return it as a Blob.
 * Note: the whole file is held in memory, so very large files (hundreds of
 * MB) can fail — that limit is surfaced in the UI.
 */
export async function fetchProxiedBlob(
  target: string,
  onProgress?: DownloadProgress,
): Promise<ProxiedDownload> {
  // Primary: BareClient (page -> Bare-Mux SharedWorker -> Epoxy/Wisp).
  try {
    const res = await getBareClient().fetch(target, { redirect: "follow" });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`.trim());
    const blob = await readBodyWithProgress(res as unknown as Response, onProgress);
    const cd =
      headerValue(res.headers, "content-disposition") ??
      headerValue(res.rawHeaders, "content-disposition");
    const filename = await finalizeDownload(
      blob,
      filenameFromContentDisposition(cd) ?? filenameFromUrl(res.finalURL || target),
    );
    return {
      blob,
      filename,
      finalUrl: res.finalURL || target,
      status: res.status,
      via: "bare",
    };
  } catch (bareErr) {
    // A content-guard rejection is a definitive answer about the body we
    // already received — re-fetching through the fallback would return
    // the same page, so don't mask the explanation with a second attempt.
    if (bareErr instanceof Error && bareErr.message.includes("Web ページ（HTML）")) {
      throw bareErr;
    }
    // Fallback: plain fetch of the UV URL — the service worker answers it.
    try {
      const res = await fetch(proxiedUrl(target));
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`.trim());
      const blob = await readBodyWithProgress(res, onProgress);
      const filename = await finalizeDownload(
        blob,
        filenameFromContentDisposition(res.headers.get("content-disposition")) ??
          filenameFromUrl(target),
      );
      return {
        blob,
        filename,
        finalUrl: target,
        status: res.status,
        via: "service-worker",
      };
    } catch (fallbackErr) {
      // Prefer the guard's explanation when the fallback hit it too.
      if (fallbackErr instanceof Error && fallbackErr.message.includes("Web ページ（HTML）")) {
        throw fallbackErr;
      }
      throw bareErr instanceof Error ? bareErr : new Error(String(bareErr));
    }
  }
}

/* ------------------------------------------------------------------ *
 * Mirror downloads into the Web OS virtual file system.
 *
 * On top of the device save (shared folder / anchor download), every
 * downloaded file is ALSO filed into the current user's VFS, in the
 * 「ダウンロード」 folder, so it shows up in the 仮想ファイル app and
 * can be re-exported, trashed and restored like any other VFS file.
 * The VFS is text-oriented, so payloads that decode cleanly as UTF-8
 * text (no NUL bytes — the same test the ZIP tool uses) are stored as
 * plain text and stay editable; anything else is stored base64 with
 * its MIME type (see lib/vfs `encoding`).
 *
 * No size cap (user decision, 2026-11-25): the mirror is always
 * attempted, however large the file. VFS content lives as a string in
 * IndexedDB, so a binary file costs ~4/3 of its size there and the
 * browser's real storage quota is the only limit. When a write
 * genuinely fails — quota included — the outcome says so (with a
 * `quota` flag for the storage-limit case) and the UI surfaces it
 * instead of silently dropping the mirror copy.
 * ------------------------------------------------------------------ */

/** VFS folder browser downloads are mirrored into. */
export const VFS_DOWNLOAD_FOLDER = "ダウンロード";

export type VfsImportOutcome =
  | { imported: true; as: "text" | "binary" }
  | { imported: false; reason: "failed"; quota: boolean };

/** True when an IndexedDB write died on the browser's storage quota. */
function isQuotaError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "QuotaExceededError";
}

function bytesToBase64(bytes: Uint8Array): string {
  let out = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(out);
}

/**
 * File already-read bytes into the current user's VFS （ダウンロード
 * folder). Never throws: a failed mirror must not jeopardise the
 * device save, so failures come back as an outcome instead.
 */
export async function importDownloadBytesToVfs(
  bytes: Uint8Array,
  filename: string,
  mime?: string,
): Promise<VfsImportOutcome> {
  try {
    let text: string | null = null;
    try {
      const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (!decoded.includes("\0")) text = decoded;
    } catch {
      /* not UTF-8 text — stored as base64 below */
    }
    if (text !== null) {
      await vfsPut({
        id: newFileId(),
        name: filename,
        folder: VFS_DOWNLOAD_FOLDER,
        content: text,
        updatedAt: Date.now(),
      });
      return { imported: true, as: "text" };
    }
    await vfsPut({
      id: newFileId(),
      name: filename,
      folder: VFS_DOWNLOAD_FOLDER,
      content: bytesToBase64(bytes),
      encoding: "base64",
      ...(mime ? { mime } : {}),
      updatedAt: Date.now(),
    });
    return { imported: true, as: "binary" };
  } catch (err) {
    return { imported: false, reason: "failed", quota: isQuotaError(err) };
  }
}

/**
 * File a downloaded Blob into the current user's VFS. Reads the blob
 * itself; callers that already hold the bytes (e.g. an iframe bridge
 * whose cross-realm blob cannot be read reliably from here) should
 * use importDownloadBytesToVfs instead.
 */
export async function importDownloadToVfs(
  blob: Blob,
  filename: string,
): Promise<VfsImportOutcome> {
  try {
    const buf = await blob.arrayBuffer();
    return await importDownloadBytesToVfs(
      new Uint8Array(buf),
      filename,
      blob.type || undefined,
    );
  } catch (err) {
    return { imported: false, reason: "failed", quota: isQuotaError(err) };
  }
}

export type SaveOutcome =
  | { method: "folder"; dirName: string; vfs: VfsImportOutcome }
  | {
      method: "anchor";
      reason: "unsupported" | "no-dir" | "no-permission" | "write-failed";
      vfs: VfsImportOutcome;
    };

type DeviceOutcome =
  | { method: "folder"; dirName: string }
  | {
      method: "anchor";
      reason: "unsupported" | "no-dir" | "no-permission" | "write-failed";
    };

/**
 * Save a downloaded Blob to the user's chosen folder when possible.
 *
 * Decision order:
 *  1. File System Access API unsupported → anchor save ("unsupported").
 *  2. No shared directory handle in IndexedDB → anchor save ("no-dir").
 *  3. Handle exists but write permission is not granted and (when
 *     `requestPermission` is set) the prompt doesn't grant it → anchor
 *     save ("no-permission"). Permission may only be requested from a
 *     user gesture; callers outside one should pass false and let the UI
 *     offer the folder picker / permission flow instead.
 *  4. Writing into the folder fails → anchor save ("write-failed").
 *  5. Otherwise the file is written into the shared folder ("folder").
 */
async function saveToDevice(
  blob: Blob,
  filename: string,
  opts: { requestPermission?: boolean },
): Promise<DeviceOutcome> {
  if (!fsAccessSupported) {
    saveBlob(blob, filename);
    return { method: "anchor", reason: "unsupported" };
  }
  const dir = await loadDownloadDirHandle();
  if (!dir) {
    saveBlob(blob, filename);
    return { method: "anchor", reason: "no-dir" };
  }
  if (!(await ensureDirWritePermission(dir, opts.requestPermission ?? false))) {
    saveBlob(blob, filename);
    return { method: "anchor", reason: "no-permission" };
  }
  try {
    await writeBlobToDir(dir, filename, blob);
    return { method: "folder", dirName: dir.name };
  } catch {
    saveBlob(blob, filename);
    return { method: "anchor", reason: "write-failed" };
  }
}

/**
 * Ask for write permission on the configured download folder NOW,
 * while the caller's user gesture is still fresh.
 *
 * A persisted handle comes back as "prompt" after a browser restart,
 * and requestPermission() only works under transient activation —
 * which expires seconds after the click. A download that spends
 * minutes fetching its file first would reach saveToDevice with the
 * gesture long gone, fail to re-request, and silently fall back to an
 * anchor save even though the user HAS configured a folder. Callers
 * that start a download from a click should call this first;
 * saveToDevice then observes the already-granted state through
 * queryPermission. Never throws and never blocks the download.
 */
export async function prepareDownloadDirPermission(): Promise<void> {
  try {
    if (!fsAccessSupported) return;
    const dir = await loadDownloadDirHandle();
    if (dir) await ensureDirWritePermission(dir, true);
  } catch {
    /* ignore — saveToDevice reports the actual outcome */
  }
}

/**
 * Save a downloaded Blob to the device (shared folder when configured,
 * anchor download otherwise) AND mirror it into the user's VFS
 * 「ダウンロード」 folder. The VFS outcome rides along on the result
 * so the UI can say where every copy landed.
 */
export async function saveDownloadedBlob(
  blob: Blob,
  filename: string,
  opts: { requestPermission?: boolean } = {},
): Promise<SaveOutcome> {
  const device = await saveToDevice(blob, filename, opts);
  const vfs = await importDownloadToVfs(blob, filename);
  return { ...device, vfs };
}

/** Trigger the browser's normal "save file" for a Blob. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser a moment to start the download before revoking.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}
