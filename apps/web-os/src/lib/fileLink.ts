import { gzipSync, gunzipSync, strFromU8, strToU8 } from "fflate";
import { base64UrlToBytes, bytesToBase64Url } from "./devShare";
import { newFileId, vfsPut, type VFile } from "./vfs";

/**
 * 渡すリンク (Wave 11): hand a small text file to someone as a
 * single URL. The payload rides in the URL hash (gzip +
 * base64url, the same carrier as the Dev Studio share links), so
 * the file's content never touches a server — whoever opens the
 * link decodes it locally, sees a confirmation, and only then is
 * the file added to THEIR virtual file system.
 *
 * Line-drawing: text files only, content capped (both decoded
 * characters and final URL length); folders, base64 binaries and
 * vault-locked files cannot become links, and the UI says why.
 * Incoming payloads are validated (kind, format, field types,
 * caps) before anything is stored.
 */

export const WOSFILE_KIND = "webos-file-link";
export const WOSFILE_FORMAT = 1;
/** Decoded content ceiling (characters). */
export const MAX_FILE_LINK_CHARS = 120_000;
/** A share URL longer than this is not offered. */
export const MAX_FILE_LINK_URL_CHARS = 16_000;
const HASH_PREFIX = "wosfile=";

export interface WosFilePayload {
  kind: typeof WOSFILE_KIND;
  format: typeof WOSFILE_FORMAT;
  name: string;
  folder: string;
  content: string;
  exportedAt: number;
}

export type FileLinkResult =
  | { ok: true; url: string }
  | { ok: false; reason: "too-large" | "binary" | "locked" | "failed" };

/** Build a hand-off link for a VFS file, or explain why this
 *  file cannot travel as a link. */
export function buildFileLink(file: VFile): FileLinkResult {
  if (file.encoding === "base64") return { ok: false, reason: "binary" };
  if (file.locked) return { ok: false, reason: "locked" };
  try {
    const payload: WosFilePayload = {
      kind: WOSFILE_KIND,
      format: WOSFILE_FORMAT,
      name: file.name,
      folder: file.folder,
      content: file.content,
      exportedAt: Date.now(),
    };
    const json = JSON.stringify(payload);
    if (payload.content.length > MAX_FILE_LINK_CHARS) {
      return { ok: false, reason: "too-large" };
    }
    const packed = bytesToBase64Url(gzipSync(strToU8(json)));
    const url = `${window.location.origin}${window.location.pathname}#${HASH_PREFIX}${packed}`;
    if (url.length > MAX_FILE_LINK_URL_CHARS) {
      return { ok: false, reason: "too-large" };
    }
    return { ok: true, url };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** Validate a decoded payload. Returns null for anything that
 *  is not a usable hand-off payload. */
export function parseWosFile(input: unknown, raw = false): WosFilePayload | null {
  let parsed: unknown = input;
  if (raw) {
    if (typeof input !== "string" || input.length > MAX_FILE_LINK_CHARS * 2) return null;
    try {
      parsed = JSON.parse(input);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object") return null;
  const p = parsed as Partial<WosFilePayload>;
  if (p.kind !== WOSFILE_KIND) return null;
  if (p.format !== WOSFILE_FORMAT) return null;
  if (typeof p.name !== "string" || !p.name.trim() || p.name.length > 200) return null;
  if (typeof p.content !== "string" || p.content.length > MAX_FILE_LINK_CHARS) return null;
  return {
    kind: WOSFILE_KIND,
    format: WOSFILE_FORMAT,
    name: p.name,
    folder: typeof p.folder === "string" && p.folder.length <= 100 ? p.folder : "",
    content: p.content,
    exportedAt: typeof p.exportedAt === "number" ? p.exportedAt : 0,
  };
}

/** Decode a payload from a pasted link / hash fragment / bare
 *  payload string. Returns null when nothing valid is inside. */
export function payloadFromLinkText(text: string): WosFilePayload | null {
  const trimmed = text.trim();
  const idx = trimmed.indexOf(HASH_PREFIX);
  if (idx < 0) return null;
  const packed = trimmed.slice(idx + HASH_PREFIX.length).split(/[\s#&]/)[0];
  if (!packed || packed.length > MAX_FILE_LINK_URL_CHARS) return null;
  try {
    const json = strFromU8(gunzipSync(base64UrlToBytes(packed)));
    return parseWosFile(json, true);
  } catch {
    return null;
  }
}

export function payloadFromHash(hash: string): WosFilePayload | null {
  const h = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!h.startsWith(HASH_PREFIX)) return null;
  return payloadFromLinkText(h);
}

export function hashHasFilePayload(hash: string): boolean {
  const h = hash.startsWith("#") ? hash.slice(1) : hash;
  return h.startsWith(HASH_PREFIX) && h.length > HASH_PREFIX.length;
}

/** Remove the payload from the address bar so a reload never
 *  re-offers the import. */
export function clearFileHash(): void {
  try {
    const url = new URL(window.location.href);
    url.hash = "";
    window.history.replaceState(null, "", url.toString());
  } catch {
    /* ignore */
  }
}

/** Store a validated payload as a NEW file in the receiver's
 *  VFS (fresh id; an existing same-name file is never clobbered). */
export async function importWosFile(payload: WosFilePayload): Promise<VFile> {
  const file: VFile = {
    id: newFileId(),
    name: payload.name,
    folder: payload.folder || "受け取り",
    content: payload.content,
    updatedAt: Date.now(),
  };
  await vfsPut(file);
  return file;
}

/* ---------------- Wave 12: QR hand-off ---------------- */

/** Practical QR capacity for a URL payload: version 40 at error
 *  level M in byte mode holds 2,331 bytes. Hand-off links are
 *  usually longer than that, so QR is a small-files-only path —
 *  fileLinkQrInfo gives the UI the real numbers to explain why
 *  a given link cannot travel as a QR code (and what to do
 *  instead: copy the link). */
export const QR_LINK_MAX_BYTES = 2331;

export interface FileLinkQrInfo {
  /** UTF-8 byte length of the URL — what the QR would hold. */
  bytes: number;
  maxBytes: number;
  fits: boolean;
}

export function fileLinkQrInfo(url: string): FileLinkQrInfo {
  const bytes = new TextEncoder().encode(url).length;
  return { bytes, maxBytes: QR_LINK_MAX_BYTES, fits: bytes <= QR_LINK_MAX_BYTES };
}
