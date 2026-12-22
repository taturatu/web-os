import "./i18n/wave9";

/**
 * Startup apps (Wave 9): apps that open automatically when the
 * desktop appears (after OOBE / lock unlock). The list is edited
 * in Settings ("スタートアップ" panel) and consumed once by the
 * Desktop on mount.
 *
 * Storage: localStorage key "webos.startupApps.v1" through the
 * users-patched localStorage, i.e. namespaced per user like every
 * other app store. Guest sessions neither save nor launch — the
 * callers (Settings panel and Desktop) gate on lib/users
 * isGuestSession(), the same rule lib/sessionRestore follows.
 *
 * Priority at boot (Desktop): deep link ?app= first, then the
 * workspace session restore, then startup apps — and a startup
 * app that is already open (restored, deep-linked, or opened by
 * the user in the meantime) is never opened twice.
 */

export const STARTUP_APPS_KEY = "webos.startupApps.v1";
const MAX_STARTUP_APPS = 20;
const APP_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** First startup app opens after this delay; each next one is
 *  staggered by STARTUP_STAGGER_MS so the boot does not open
 *  everything at once. */
export const STARTUP_DELAY_MS = 1500;
export const STARTUP_STAGGER_MS = 700;

/** Load and validate the saved list. Never throws; a missing or
 *  broken save reads as an empty list. */
export function loadStartupApps(): string[] {
  try {
    const raw = localStorage.getItem(STARTUP_APPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    for (const v of parsed) {
      if (typeof v === "string" && APP_ID_RE.test(v) && !out.includes(v)) {
        out.push(v);
      }
    }
    return out.slice(0, MAX_STARTUP_APPS);
  } catch {
    return [];
  }
}

/** Persist the list (validated + deduped). An empty list erases
 *  the key, so "nothing at startup" is the plain default state. */
export function saveStartupApps(ids: string[]): void {
  try {
    const clean: string[] = [];
    for (const v of ids) {
      if (typeof v === "string" && APP_ID_RE.test(v) && !clean.includes(v)) {
        clean.push(v);
      }
    }
    if (clean.length === 0) {
      localStorage.removeItem(STARTUP_APPS_KEY);
    } else {
      localStorage.setItem(
        STARTUP_APPS_KEY,
        JSON.stringify(clean.slice(0, MAX_STARTUP_APPS)),
      );
    }
  } catch {
    /* storage full/blocked: startup simply stays unset */
  }
}
