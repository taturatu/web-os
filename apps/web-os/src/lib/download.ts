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
 * Only path: BareClient.fetch (talks to the Bare-Mux SharedWorker,
 * the same transport the UV service worker uses). Until the origin
 * isolation (2026-11-27) there was also a fallback — a normal fetch()
 * of the UV-prefixed URL answered by the shell origin's service
 * worker; the shell origin no longer serves proxied content, so the
 * fallback is gone.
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
import { getBareClient, initProxy, isProxiedUrl, unproxiedUrl } from "./proxy";
import {
  ensureDirWritePermission,
  fsAccessSupported,
  loadDownloadDirHandle,
  openDirWritable,
  removeDirEntry,
  writeBlobToDir,
} from "./fsHandles";
import { newFileId, vfsPut } from "./vfs";

import { t } from "./i18n";
export interface ProxiedDownload {
  blob: Blob;
  filename: string;
  finalUrl: string;
  status: number;
  via: "bare";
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
 * Validate a fetched body's head against the name it would be saved
 * under and complete the name's extension. Throws when the server
 * answered with an HTML page for a binary-file download (see the note
 * above). `head` only needs the first ~512 bytes.
 */
function finalizeFilename(filename: string, contentType: string, head: Uint8Array): string {
  const mime = (contentType || "").split(";")[0].trim().toLowerCase();
  const ext = filenameExtension(filename);
  const isHtml = mime === "text/html" || mime === "application/xhtml+xml" || headLooksLikeHtml(head);
  if (isHtml && !["html", "htm", "shtml", "txt"].includes(ext)) {
    throw new Error(
      t("サーバーからファイルではなく Web ページ（HTML）が返されました。") +
        t("リンク切れ・ログイン必須・サイト側のブロック（Bot 対策）の可能性があります。"),
    );
  }
  if (ext) return filename;
  const completed = MIME_EXTENSIONS[mime] ?? sniffExtension(head) ?? ".bin";
  return filename + completed;
}

async function finalizeDownload(blob: Blob, filename: string): Promise<string> {
  const head = new Uint8Array(await blob.slice(0, 512).arrayBuffer());
  return finalizeFilename(filename, blob.type || "", head);
}

/**
 * Normalise a user-supplied download target (dl-fix1, 2026-11-26).
 *
 * A proxied URL (our own origin + the UV /service/ prefix) fed into
 * the download pipeline used to hang forever: the BareClient fetch of
 * an already-proxied URL never completes (measured: 90 s, no bytes,
 * no VFS record). Decode it back to the real URL here, at the single
 * entry point, and refuse loudly when it cannot be decoded instead
 * of hanging.
 */
export function resolveDownloadTarget(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  if (isProxiedUrl(trimmed)) {
    const real = unproxiedUrl(trimmed);
    if (!real) {
      throw new Error(
        t("プロキシURLはダウンロードできません。元のリンクから開き直してください"),
      );
    }
    return real;
  }
  return trimmed;
}

export type DownloadProgress = (loaded: number, total: number | null) => void;

/** Head wait before the first byte arrives (matches the SW hang-guard). */
const DL_HEAD_TIMEOUT_MS = 45_000;
/** Longest silent gap tolerated mid-body before giving up. */
const DL_IDLE_TIMEOUT_MS = 30_000;

function timeoutError(ms: number): Error {
  return new Error(
    t("ダウンロードがタイムアウトしました（{sec}秒以上データが届きません）", { "sec": Math.round(ms / 1000) }),
  );
}

/**
 * Transport-death retry for BareClient fetches (bare-retry1,
 * 2026-12-21). When the bare-mux worker has lost its transport
 * (SharedWorker restart — see the matching note in public/sw.js),
 * a fetch throws "there are no bare clients" instantly, before any
 * byte moves. The proxy host re-applies the transport as soon as it
 * notices (SW nudge / refreshPort / health watch), so a few bounded
 * retries turn a hard download failure into a short stall. Only
 * the death signature at fetch START is retried — the call sites
 * below invoke this before any body is read.
 */
const TRANSPORT_DEATH_RE = /no bare clients|invalid MessagePort/i;
const TRANSPORT_DEATH_DELAYS_MS = [700, 1600, 3200];

async function fetchBareWithDeathRetry(
  target: string,
  cookie?: string,
): Promise<Awaited<ReturnType<ReturnType<typeof getBareClient>["fetch"]>>> {
  // Lazy shell transport (perf-client1, 2026-12-30): the Browser no
  // longer runs initProxy at launch (it duplicated the proxy host's
  // UV bundle + Bare-Mux worker + libcurl WASM on the shell origin).
  // The first proxied download — from the Browser or an attachment
  // navigation (lib/attachmentDownloads) — brings it up here. Cached:
  // repeat calls are a resolved promise.
  await initProxy();
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= TRANSPORT_DEATH_DELAYS_MS.length; attempt++) {
    try {
      return await withHeadTimeout(
        getBareClient().fetch(target, {
          redirect: "follow",
          ...(cookie ? { headers: { cookie } } : {}),
        }),
      );
    } catch (err) {
      lastError = err;
      const reason = err instanceof Error ? err.message : String(err);
      if (attempt >= TRANSPORT_DEATH_DELAYS_MS.length || !TRANSPORT_DEATH_RE.test(reason)) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, TRANSPORT_DEATH_DELAYS_MS[attempt]));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("bare client fetch failed");
}

/** Race a promise against the head timeout; the loser keeps running
 *  in the background but the caller moves on (the SW hang-guard
 *  eventually reaps a stuck transport request). */
function withHeadTimeout<T>(p: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(timeoutError(DL_HEAD_TIMEOUT_MS)), DL_HEAD_TIMEOUT_MS);
  });
  return Promise.race([p, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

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
    // Idle timeout (dl-fix1): a transport that stalls before the
    // first byte — or mid-body — used to leave the panel at "0 B"
    // forever. Give up after DL_IDLE_TIMEOUT_MS of silence.
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    const idle = new Promise<never>((_, reject) => {
      idleTimer = setTimeout(
        () => reject(timeoutError(DL_IDLE_TIMEOUT_MS)),
        DL_IDLE_TIMEOUT_MS,
      );
    });
    let step: Awaited<ReturnType<typeof reader.read>>;
    try {
      step = await Promise.race([reader.read(), idle]);
    } catch (err) {
      try {
        await reader.cancel();
      } catch {
        /* already closed */
      }
      throw err;
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
    }
    const { done, value } = step;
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
 * Note: the whole file is held in memory, so very large files (hundreds
 * of MB) can fail. New callers should prefer saveProxiedDownload
 * (dl-stream1), which streams into the user's folder without ever
 * holding the file in memory; this Blob form remains for the small
 * retry/fallback paths.
 */
export async function fetchProxiedBlob(
  target: string,
  onProgress?: DownloadProgress,
  cookie?: string,
): Promise<ProxiedDownload> {
  // BareClient (page -> Bare-Mux SharedWorker -> Epoxy/Wisp). This is
  // the only fetch path since the origin isolation (2026-11-27): the
  // old fallback — a plain fetch of the UV URL answered by the shell
  // origin's service worker — no longer exists, because the shell
  // origin does not serve proxied content anymore (that same-origin
  // serving was the isolation problem). The BareClient path runs
  // entirely in the shell page and talks to the transport directly,
  // so it is unaffected by the move.
  // dl-cookie1 (2026-12-15): a caller-supplied Cookie header (the
  // target site's cookies from the proxy's UV cookie jar, handed over
  // by the proxy host) rides along — this raw client has no access
  // to that jar, and cookie-gated downloads (gigafile's session
  // cookie is the measured case) otherwise get an HTML error page
  // instead of the file.
  const res = await fetchBareWithDeathRetry(target, cookie);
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
}

/* ------------------------------------------------------------------ *
 * Streaming download pipeline (dl-stream1, 2026-11-26).
 *
 * User requirement: "any size must download". The Blob pipeline above
 * holds the whole file in memory (plus a base64 VFS mirror at ~4/3
 * size), which breaks on hundreds-of-MB files. This pipeline instead:
 *
 *   1. Opens the proxied response as a chunk stream (BareClient first,
 *      SW fetch fallback — same transports and timeouts as dl-fix1),
 *      peeking only at the first ~512 bytes to run the HTML guard and
 *      complete the filename.
 *   2. When the user's save folder is configured and writable, pumps
 *      the chunks straight into a File System Access writable stream
 *      — the file never exists in memory, so there is no size limit
 *      beyond the disk itself.
 *   3. Mirrors into the VFS at any size (dl-mirror-all1, 2026-12-21 —
 *      restores the 2026-11-25 user decision recorded in the mirror
 *      section below: the mirror is always attempted, however large
 *      the file. The earlier dl-stream1 cap of 32 MB silently left
 *      big downloads — the measured case is a gigafile file — saved
 *      on the device but missing from the Web OS file app, which is
 *      exactly what the user reported. The tap therefore accumulates
 *      the payload in memory alongside the disk stream; a genuine
 *      write failure (quota included) surfaces as a failed outcome,
 *      never a silent skip.
 *   4. Without a usable folder it collects a Blob and reuses the
 *      existing saveToDevice decision (anchor download), exactly as
 *      before — that path keeps its memory-bound practical limit,
 *      and the outcome text says a folder save is the unlimited one.
 *
 * A mid-stream folder write failure removes the partial file; when
 * the total size is known to be Blob-safe (<= 50 MB) the whole
 * download is retried once through the Blob pipeline so small files
 * keep the old save guarantee.
 * ------------------------------------------------------------------ */

interface ChunkSource {
  total: number | null;
  contentType: string;
  read(): Promise<{ done: boolean; value?: Uint8Array }>;
  cancel(): Promise<void>;
}

function streamSource(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  total: number | null,
  contentType: string,
): ChunkSource {
  return {
    total,
    contentType,
    read: async () => {
      let idleTimer: ReturnType<typeof setTimeout> | undefined;
      const idle = new Promise<never>((_, reject) => {
        idleTimer = setTimeout(
          () => reject(timeoutError(DL_IDLE_TIMEOUT_MS)),
          DL_IDLE_TIMEOUT_MS,
        );
      });
      try {
        const step = await Promise.race([reader.read(), idle]);
        return step.done
          ? { done: true }
          : { done: false, value: step.value };
      } catch (err) {
        try {
          await reader.cancel();
        } catch {
          /* already closed */
        }
        throw err;
      } finally {
        if (idleTimer) clearTimeout(idleTimer);
      }
    },
    cancel: async () => {
      try {
        await reader.cancel();
      } catch {
        /* already closed */
      }
    },
  };
}

function blobSource(blob: Blob): ChunkSource {
  let sent = false;
  return {
    total: blob.size,
    contentType: blob.type,
    read: async () => {
      if (sent) return { done: true };
      sent = true;
      return {
        done: false,
        value: new Uint8Array(await blob.arrayBuffer()),
      };
    },
    cancel: async () => {},
  };
}

function concatBytes(chunks: Uint8Array[], totalLen: number): Uint8Array {
  const out = new Uint8Array(totalLen);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

interface OpenedDownload {
  source: ChunkSource;
  filename: string;
  finalUrl: string;
  status: number;
  via: "bare";
  /** Chunks consumed by the head peek; the pump replays them first. */
  headChunks: Uint8Array[];
  headDone: boolean;
}

async function openVia(target: string, cookie?: string): Promise<OpenedDownload> {
  // BareClient only (origin isolation, 2026-11-27): the service-
  // worker fetch variant went away with same-origin proxy serving —
  // see fetchProxiedBlob. dl-cookie1: see fetchProxiedBlob for the
  // caller-supplied Cookie header.
  const raw = await fetchBareWithDeathRetry(target, cookie);
  if (!raw.ok) throw new Error(`HTTP ${raw.status} ${raw.statusText}`.trim());
  const res = raw as unknown as Response;
  const cd =
    headerValue(raw.headers, "content-disposition") ??
    headerValue(raw.rawHeaders, "content-disposition");
  let ct =
    headerValue(raw.headers, "content-type") ??
    headerValue(raw.rawHeaders, "content-type") ??
    "";
  const cl =
    headerValue(raw.headers, "content-length") ??
    headerValue(raw.rawHeaders, "content-length");
  const total = cl ? Number.parseInt(cl, 10) || null : null;
  const finalUrl = raw.finalURL || target;
  const status = raw.status;

  const reader = res.body?.getReader?.();
  const source = reader
    ? streamSource(reader, total, ct)
    : blobSource(await res.blob());
  if (!ct) source.contentType = ct = source.contentType;

  // Head peek: the HTML guard + extension completion need ~512 bytes.
  const headChunks: Uint8Array[] = [];
  let headLen = 0;
  let headDone = false;
  while (headLen < 512) {
    const step = await source.read();
    if (step.done) {
      headDone = true;
      break;
    }
    if (step.value) {
      headChunks.push(step.value);
      headLen += step.value.byteLength;
    }
  }
  const head = concatBytes(headChunks, headLen).subarray(0, 512);
  let filename: string;
  try {
    filename = finalizeFilename(
      filenameFromContentDisposition(cd) ?? filenameFromUrl(finalUrl),
      ct,
      head,
    );
  } catch (err) {
    void source.cancel();
    throw err;
  }
  return { source, filename, finalUrl, status, via: "bare", headChunks, headDone };
}

async function openProxiedDownload(target: string, cookie?: string): Promise<OpenedDownload> {
  return openVia(target, cookie);
}

async function pumpDownload(
  dl: OpenedDownload,
  sinks: {
    write?: (chunk: Uint8Array) => Promise<void>;
    tap?: (chunk: Uint8Array) => void;
  },
  onProgress?: DownloadProgress,
): Promise<number> {
  let loaded = 0;
  const emit = async (chunk: Uint8Array) => {
    if (sinks.write) await sinks.write(chunk);
    sinks.tap?.(chunk);
    loaded += chunk.byteLength;
    onProgress?.(loaded, dl.source.total);
  };
  for (const c of dl.headChunks) await emit(c);
  if (!dl.headDone) {
    for (;;) {
      const step = await dl.source.read();
      if (step.done) break;
      if (step.value) await emit(step.value);
    }
  }
  return loaded;
}

export type ProxiedSaveResult = SaveOutcome & {
  filename: string;
  size: number;
  finalUrl: string;
  via: "bare";
};

/**
 * Download `target` through the proxy and save it — streaming into
 * the user's folder when one is configured (no size limit), Blob +
 * anchor otherwise. See the dl-stream1 note above.
 */
export async function saveProxiedDownload(
  target: string,
  opts: { requestPermission?: boolean; onProgress?: DownloadProgress; cookie?: string } = {},
): Promise<ProxiedSaveResult> {
  const dl = await openProxiedDownload(target, opts.cookie);
  const total = dl.source.total;

  let dir: FileSystemDirectoryHandle | null = null;
  if (fsAccessSupported) {
    dir = await loadDownloadDirHandle();
    if (
      dir &&
      !(await ensureDirWritePermission(dir, opts.requestPermission ?? false))
    ) {
      dir = null;
    }
  }

  if (dir) {
    // VFS mirror tap (dl-mirror-all1): accumulate at any size — see
    // point 3 of the pipeline note above.
    const mirrorChunks: Uint8Array[] = [];
    let mirrorBytes = 0;
    const tap = (chunk: Uint8Array) => {
      mirrorBytes += chunk.byteLength;
      mirrorChunks.push(chunk);
    };
    let writable: FileSystemWritableFileStream | null = null;
    try {
      writable = await openDirWritable(dir, dl.filename);
      const size = await pumpDownload(
        dl,
        { write: (c) => writable!.write(c as Uint8Array<ArrayBuffer>), tap },
        opts.onProgress,
      );
      await writable.close();
      writable = null;
      const vfs: VfsImportOutcome = await importDownloadBytesToVfs(
        concatBytes(mirrorChunks, mirrorBytes),
        dl.filename,
        dl.source.contentType || undefined,
      );
      return {
        method: "folder",
        dirName: dir.name,
        vfs,
        filename: dl.filename,
        size,
        finalUrl: dl.finalUrl,
        via: dl.via,
      };
    } catch (err) {
      if (writable) {
        try {
          await writable.abort();
        } catch {
          /* ignore */
        }
      }
      await removeDirEntry(dir, dl.filename);
      void dl.source.cancel();
      // Small files keep the old save guarantee: one full retry
      // through the Blob pipeline (its save falls back to anchor).
      if (total !== null && total <= 50 * 1024 * 1024) {
        const retry = await fetchProxiedBlob(target, opts.onProgress, opts.cookie);
        const outcome = await saveDownloadedBlob(retry.blob, retry.filename, {
          requestPermission: opts.requestPermission ?? false,
        });
        return {
          ...outcome,
          filename: retry.filename,
          size: retry.blob.size,
          finalUrl: retry.finalUrl,
          via: retry.via,
        };
      }
      throw err;
    }
  }

  // No usable folder: collect a Blob and reuse the existing device
  // decision (anchor download). Memory-bound, as before dl-stream1.
  const chunks: Uint8Array[] = [];
  const size = await pumpDownload(
    dl,
    { tap: (c) => chunks.push(c) },
    opts.onProgress,
  );
  const blob = new Blob(chunks as BlobPart[], { type: dl.source.contentType });
  const device = await saveToDevice(blob, dl.filename, {
    requestPermission: opts.requestPermission ?? false,
  });
  const vfs: VfsImportOutcome = await importDownloadToVfs(blob, dl.filename);
  return {
    ...device,
    vfs,
    filename: dl.filename,
    size,
    finalUrl: dl.finalUrl,
    via: dl.via,
  };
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
export const VFS_DOWNLOAD_FOLDER = t("ダウンロード");

export type VfsImportOutcome =
  | { imported: true; as: "text" | "binary" }
  | { imported: false; reason: "failed"; quota: boolean }
  | { imported: false; reason: "too-large"; quota: false };

/**
 * Historical VFS mirror cap for the streaming pipeline (dl-stream1,
 * 2026-11-26). Retired by dl-mirror-all1 (2026-12-21): the cap made
 * downloads over 32 MB land on the device but never appear in the
 * Web OS file app — the exact user report that prompted the change —
 * and it contradicted the standing 2026-11-25 decision (see the
 * mirror section header) that the mirror is always attempted. The
 * constant stays exported for compatibility; nothing gates on it
 * anymore, and the "too-large" outcome is no longer produced.
 */
export const VFS_MIRROR_MAX_BYTES = 32 * 1024 * 1024;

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
