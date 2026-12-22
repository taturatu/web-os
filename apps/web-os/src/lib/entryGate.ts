/**
 * Entry password gate — home-route builds only (owner instruction
 * 2026-11-28, scope extended the same day). The builds whose
 * traffic passes through the home connection — main
 * (web-os-8z3.pages.dev) and the original Lite — ask for a password
 * before the OS boots; the builds that never touch the home route
 * (CF, Lite Direct, and the InstaBox-only build, whose Wisp is
 * pinned to self-hosted's direct-only port-3002 server) never see the
 * gate. The InstaBox-only build was removed from the gate on
 * 2026-11-29 (owner instruction): it is the public edition handed
 * to outside users and structurally cannot route through home, so
 * gating it was inconsistent with the old "home-route" label.
 * Grouping: lib/flavor IS_HOME_ROUTE_FLAVOR.
 *
 * Server-side verification (owner design change, 2026-11-28:
 * "don't embed the password in the site code"): neither the
 * password nor any password-derived hash ships in the bundle — a
 * shipped hash could be brute-forced offline. Instead the gate
 * POSTs the attempt to the relay Worker's /gate-verify route,
 * which compares it against a Worker secret and, on success,
 * returns an unguessable unlock token. Since 2026-12-08 the POST
 * goes through the boot gateway (lib/bootBase), which forwards
 * it to the relay only for callers from the Web OS origins, so
 * the relay's hostname itself no longer ships in the bundle. The token is stored at
 * device level (a raw webos.sys.* localStorage key, like the
 * language mirror in lib/i18n); a device holding a token is never
 * asked again, across browser restarts and user switches.
 *
 * Dynamic unlock tokens (2026-12-13, Wave 7): /gate-verify now
 * issues a short-lived HMAC-sealed token (exp + jti, individually
 * revocable on the relay) instead of the static secret it used to
 * hand out. The relay still accepts the legacy static token
 * during the migration, so devices unlocked before this shipped
 * keep working untouched; they move to the dynamic form the next
 * time they enter the password. This module reads the exp claim
 * out of a dynamic token (without verifying the signature — the
 * relay verifies) so an expired token re-locks the gate locally
 * at boot instead of failing every relay call opaquely.
 *
 * Notes:
 * - The InstaBox-only edition disables the relay's proxy routes,
 *   but this one endpoint is called directly (browser ->
 *   Cloudflare, never via Wisp), because server-side verification
 *   is impossible without it. The relay route's origin list
 *   includes the InstaBox origin for exactly this.
 * - The stored token is a device bearer flag: possession of the
 *   token value opens the gate on that device. The password check
 *   itself is online-only and rate-limited on the Worker, so
 *   there is nothing in the shipped code to attack offline.
 */
import { IS_HOME_ROUTE_FLAVOR } from "./flavor";
import { BOOT_BASE } from "./bootBase";

/** The gate exists only in the home-route builds (main / original
 *  Lite). CF, Lite Direct and the InstaBox-only build are never
 *  gated. */
export const ENTRY_GATE_ENABLED = IS_HOME_ROUTE_FLAVOR;

const UNLOCK_KEY = "webos.sys.entrygate.v1";
const GATE_VERIFY_URL = `${BOOT_BASE}/gate-verify`;

/** Issued tokens are long random strings; anything shorter (e.g.
 *  the flag stored by the short-lived client-side-hash build) is
 *  not a token and the gate asks again. */
const TOKEN_MIN_LENGTH = 32;

function rawGetItem(key: string): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function rawSetItem(key: string, value: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

function rawRemoveItem(key: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}

/**
 * Read the exp claim out of a dynamic unlock token (the sealed
 * v2 form the relay issues since 2026-12-13) WITHOUT verifying
 * its signature — verification is the relay's job; the client
 * only needs to know when to stop presenting the token and ask
 * for the password again. Returns null for the legacy static
 * token (no payload to read; the relay accepts it during the
 * migration, so it counts as usable here) and for anything that
 * does not parse as a v2 payload.
 */
function unlockTokenExp(token: string): number | null {
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  try {
    const b64 = token.slice(0, dot).replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    let json = "";
    for (let i = 0; i < bin.length; i++) json += String.fromCharCode(bin.charCodeAt(i));
    const payload = JSON.parse(json) as { v?: unknown; exp?: unknown } | null;
    if (!payload || payload.v !== 2 || typeof payload.exp !== "number") return null;
    return payload.exp;
  } catch {
    return null;
  }
}

/** The stored unlock token when it is still usable: long enough
 *  to be a token, and — for the dynamic form — not yet expired.
 *  An expired dynamic token is treated as no token, so the gate
 *  asks for the password again and /gate-verify issues a fresh
 *  one. (A revoked-but-unexpired token cannot be detected
 *  locally; the relay rejects it and lib/manifestFetch drops the
 *  stored copy on the resulting 401.) */
function storedUnlockToken(): string | null {
  const v = rawGetItem(UNLOCK_KEY);
  if (typeof v !== "string" || v.length < TOKEN_MIN_LENGTH) return null;
  const exp = unlockTokenExp(v);
  if (exp !== null && exp <= Date.now()) return null;
  return v;
}

/** True when this device already holds an unlock token (or the
 *  build has no gate at all). */
export function isEntryUnlocked(): boolean {
  if (!ENTRY_GATE_ENABLED) return true;
  return storedUnlockToken() !== null;
}

/** The device-held unlock token itself, or null when the device
 *  has not unlocked. Features keyed to gate passage (manifest key
 *  delivery, lib/manifestFetch) present it to the relay as the
 *  x-gate-unlock bearer <redacted> */
export function entryUnlockToken(): string | null {
  return storedUnlockToken();
}

/** Drop the stored unlock token — called when the relay rejects
 *  it (401 from /manifest-key: expired or revoked), so the next
 *  boot re-runs the entry gate instead of retrying a dead token
 *  forever. */
export function clearEntryUnlockToken(): void {
  rawRemoveItem(UNLOCK_KEY);
}

export type EntryVerifyResult = "ok" | "wrong" | "error";

/**
 * Ask the relay Worker to verify an entry attempt. On "ok" the
 * issued unlock token has already been stored on the device.
 * "wrong" is a definitive rejection (401); "error" covers network
 * failure, rate limiting (429) and server problems — the caller
 * shows a retry message instead of "wrong password".
 */
export async function verifyEntryPassword(password: string): Promise<EntryVerifyResult> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const res = await fetch(GATE_VERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
      signal: ctl.signal,
    });
    if (res.status === 401) return "wrong";
    if (!res.ok) return "error";
    const data = (await res.json().catch(() => null)) as
      | { ok?: unknown; token?: unknown }
      | null;
    const token = typeof data?.token === "string" ? data.token : "";
    if (data?.ok !== true || token.length < TOKEN_MIN_LENGTH) return "error";
    rawSetItem(UNLOCK_KEY, token);
    return "ok";
  } catch {
    return "error";
  } finally {
    clearTimeout(timer);
  }
}
