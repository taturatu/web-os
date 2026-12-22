import { gzipSync, gunzipSync, strFromU8, strToU8 } from "fflate";
import {
  loadProjects,
  newProjectId,
  saveProjects,
  type DevFile,
  type DevProject,
} from "./devProjects";
import { t } from "./i18n";
import "./i18n/wave8";

/**
 * Dev Studio app sharing (Wave 8): take a user-made app out of
 * the studio and bring it back in, without any server.
 *
 * Two carriers share ONE payload format so a file and a URL can
 * never drift apart:
 *
 *   { kind: "webos-devstudio-app", format: 1,
 *     name, icon, files: [{ name, content }], exportedAt }
 *
 * - `.wosapp` file: the payload as plain JSON, downloaded /
 *   re-imported through the file picker. This is a superset of
 *   the studio's older JSON export (kind
 *   "webos-devstudio-project"); the importer accepts both.
 * - Share URL: the payload gzipped (fflate) and base64url-coded
 *   into the URL hash as `#wosapp=<payload>`. The hash never
 *   reaches a server, so opening the link is fully local: the
 *   shell (Dev Studio) decodes it, asks for confirmation, and
 *   only then restores the project.
 *
 * Validation is strict — kind, format version, a string name and
 * a non-empty file list of {name, content} strings — and size
 * caps keep a hostile or accidental giant payload out of
 * localStorage: files up to MAX_APP_CHARS in total, URLs only up
 * to MAX_SHARE_URL_CHARS (bigger apps must travel as files, and
 * the studio says so instead of producing a broken link).
 */

export const WOSAPP_KIND = "webos-devstudio-app";
export const WOSAPP_FORMAT = 1;

/** Total decoded payload ceiling (JSON characters). */
export const MAX_APP_CHARS = 2_000_000;
/** A share URL longer than this is not offered; use the file. */
export const MAX_SHARE_URL_CHARS = 16_000;
const MAX_FILES = 64;
const SHARE_HASH_PREFIX = "wosapp=";

export interface WosAppPayload {
  kind: typeof WOSAPP_KIND;
  format: typeof WOSAPP_FORMAT;
  name: string;
  icon: string;
  files: DevFile[];
  exportedAt: number;
}

export function buildWosAppPayload(p: DevProject): WosAppPayload {
  return {
    kind: WOSAPP_KIND,
    format: WOSAPP_FORMAT,
    name: p.name,
    icon: p.icon || "",
    files: p.files.map((f) => ({ name: f.name, content: f.content })),
    exportedAt: Date.now(),
  };
}

export function serializeWosApp(p: DevProject): string {
  return JSON.stringify(buildWosAppPayload(p), null, 2);
}

function validFile(f: unknown): f is DevFile {
  return (
    !!f &&
    typeof f === "object" &&
    typeof (f as DevFile).name === "string" &&
    (f as DevFile).name.length > 0 &&
    (f as DevFile).name.length <= 128 &&
    typeof (f as DevFile).content === "string"
  );
}

/**
 * Parse + validate a payload (already JSON-parsed, or raw text
 * when `raw` is true). Returns null for anything that is not a
 * usable .wosapp payload — wrong kind, unknown format version,
 * bad fields, or over the size caps.
 */
export function parseWosApp(input: unknown, raw = false): WosAppPayload | null {
  let parsed: unknown = input;
  if (raw) {
    if (typeof input !== "string" || input.length > MAX_APP_CHARS) return null;
    try {
      parsed = JSON.parse(input);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object") return null;
  const p = parsed as Partial<WosAppPayload>;
  if (p.kind !== WOSAPP_KIND) return null;
  if (p.format !== WOSAPP_FORMAT) return null;
  if (typeof p.name !== "string" || !p.name.trim() || p.name.length > 200) return null;
  if (!Array.isArray(p.files) || p.files.length === 0 || p.files.length > MAX_FILES) return null;
  if (!p.files.every(validFile)) return null;
  const total = p.files.reduce((a, f) => a + f.content.length, 0);
  if (total > MAX_APP_CHARS) return null;
  return {
    kind: WOSAPP_KIND,
    format: WOSAPP_FORMAT,
    name: p.name,
    icon: typeof p.icon === "string" && p.icon ? p.icon.slice(0, 8) : "",
    files: p.files.map((f) => ({ name: f.name, content: f.content })),
    exportedAt: typeof p.exportedAt === "number" ? p.exportedAt : 0,
  };
}

/** Restore a validated payload as a NEW project (fresh id, not
 *  installed) in the active profile's Dev Studio store. */
export function importWosApp(payload: WosAppPayload): DevProject {
  const project: DevProject = {
    id: newProjectId(),
    name: payload.name,
    icon: payload.icon,
    files: payload.files.map((f) => ({ ...f })),
    installed: false,
    updatedAt: Date.now(),
  };
  saveProjects([project, ...loadProjects()]);
  return project;
}

/** Download a project as a `.wosapp` file. */
export function downloadWosApp(p: DevProject): void {
  const blob = new Blob([serializeWosApp(p)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${p.name.replace(/[\\/:*?"<>|]/g, "_") || "app"}.wosapp`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ---------- share URL (gzip + base64url in the hash) ---------- */

export function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export type ShareUrlResult =
  | { ok: true; url: string }
  | { ok: false; reason: "too-large" | "failed" };

/** Build a share URL for a project, or explain why it cannot
 *  have one (over the URL size cap → file export only). */
export function buildShareUrl(p: DevProject): ShareUrlResult {
  try {
    const json = JSON.stringify(buildWosAppPayload(p));
    if (json.length > MAX_APP_CHARS) return { ok: false, reason: "too-large" };
    const packed = bytesToBase64Url(gzipSync(strToU8(json)));
    const url = `${window.location.origin}${window.location.pathname}#${SHARE_HASH_PREFIX}${packed}`;
    if (url.length > MAX_SHARE_URL_CHARS) return { ok: false, reason: "too-large" };
    return { ok: true, url };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** Extract + decode a `#wosapp=` payload from a location hash.
 *  Returns null when the hash carries no (valid) shared app. */
export function payloadFromHash(hash: string): WosAppPayload | null {
  const h = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!h.startsWith(SHARE_HASH_PREFIX)) return null;
  const packed = h.slice(SHARE_HASH_PREFIX.length);
  if (!packed || packed.length > MAX_SHARE_URL_CHARS) return null;
  try {
    const json = strFromU8(gunzipSync(base64UrlToBytes(packed)));
    return parseWosApp(json, true);
  } catch {
    return null;
  }
}

/** True when the hash claims to carry a shared app (even an
 *  invalid one — the caller reports the format error then). */
export function hashHasSharePayload(hash: string): boolean {
  const h = hash.startsWith("#") ? hash.slice(1) : hash;
  return h.startsWith(SHARE_HASH_PREFIX) && h.length > SHARE_HASH_PREFIX.length;
}

/** Remove the share payload from the address bar so a reload
 *  never re-offers the import. */
export function clearShareHash(): void {
  try {
    const url = new URL(window.location.href);
    url.hash = "";
    window.history.replaceState(null, "", url.toString());
  } catch {
    /* ignore */
  }
}

export function wosAppErrorTooLarge(): string {
  return t("アプリファイルが大きすぎます");
}
