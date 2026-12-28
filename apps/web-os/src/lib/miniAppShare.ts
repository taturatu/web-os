import { gzipSync, gunzipSync, strFromU8, strToU8 } from "fflate";

/**
 * Mini-app share URLs (2026-12-28): a Mini App built in ミニアプリ工房
 * (apps/AppStudioApp.tsx) can be packed into the URL hash as
 * `#wosmini=<gzip+base64url>` — no server involved. Someone opening
 * that URL in their own Web OS gets the app imported and opened right
 * away (the Desktop stashes the payload and opens App Studio, which
 * consumes it once).
 *
 * Payload format (same as the JSON export):
 *   { kind: "webos-appstudio-miniapp", version: 1, app: MiniApp }
 *
 * Validation happens on both ends: the decoder only checks the
 * envelope + JSON/size limits here, and AppStudioApp runs its own
 * normalizeMiniApp() on the payload before importing anything.
 */

const HASH_PREFIX = "wosmini=";
const PENDING_KEY = "webos.appstudio.pendingShare.v1";
const MAX_MINI_CHARS = 200_000;
const MAX_MINI_URL_CHARS = 12_000;

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export type MiniShareResult =
  | { ok: true; url: string }
  | { ok: false; reason: "too-large" | "failed" };

/** Build a shareable URL for a Mini App (gzip + base64url in the hash). */
export function buildMiniAppShareUrl(app: unknown): MiniShareResult {
  try {
    const envelope = { kind: "webos-appstudio-miniapp", version: 1, app };
    const json = JSON.stringify(envelope);
    if (json.length > MAX_MINI_CHARS) return { ok: false, reason: "too-large" };
    const packed = bytesToBase64Url(gzipSync(strToU8(json)));
    const url = `${window.location.origin}${window.location.pathname}#${HASH_PREFIX}${packed}`;
    if (url.length > MAX_MINI_URL_CHARS) return { ok: false, reason: "too-large" };
    return { ok: true, url };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** True when the hash claims to carry a shared mini app. */
export function hashHasMiniAppPayload(hash: string): boolean {
  const h = hash.startsWith("#") ? hash.slice(1) : hash;
  return h.startsWith(HASH_PREFIX) && h.length > HASH_PREFIX.length;
}

/** Decode the `#wosmini=` payload into its parsed envelope (or null). */
export function miniAppPayloadFromHash(hash: string): unknown | null {
  const h = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!h.startsWith(HASH_PREFIX)) return null;
  const packed = h.slice(HASH_PREFIX.length);
  if (!packed || packed.length > MAX_MINI_URL_CHARS) return null;
  try {
    const json = strFromU8(gunzipSync(base64UrlToBytes(packed)));
    if (json.length > MAX_MINI_CHARS) return null;
    const parsed = JSON.parse(json) as { kind?: unknown; version?: unknown; app?: unknown };
    if (!parsed || parsed.kind !== "webos-appstudio-miniapp") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearMiniAppHash(): void {
  try {
    const url = new URL(window.location.href);
    url.hash = "";
    window.history.replaceState(null, "", url.toString());
  } catch {
    /* ignore */
  }
}

/** Stash a decoded payload so App Studio can consume it when it opens. */
export function stashPendingMiniApp(payload: unknown): void {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(payload));
  } catch {
    /* storage unavailable */
  }
}

export function takePendingMiniApp(): unknown | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_KEY);
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function hasPendingMiniApp(): boolean {
  try {
    return sessionStorage.getItem(PENDING_KEY) !== null;
  } catch {
    return false;
  }
}
