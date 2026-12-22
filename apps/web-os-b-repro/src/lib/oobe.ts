import { isFirstRunEver, rawGetItem, rawSetItem } from "./users";

/**
 * First-run setup wizard (OOBE — out-of-box experience).
 *
 * The completion flag is a *global* (device-level) key under the
 * "webos.sys." prefix, so it is never namespaced per user: setup is
 * something a device does once, not something every user repeats.
 *
 * When the wizard shows (first run):
 *   - no completion flag yet, AND
 *   - lib/users reports a genuine first run ever (the registry was
 *     created from nothing on this page load: no stored registry, no
 *     leftover per-user data, no legacy keys migrated).
 * Existing users therefore never see it, and a factory reset — which
 * wipes everything, registry included — makes the next boot a first
 * run again, as it should.
 *
 * The Settings app can re-open the wizard at any time by dispatching
 * OOBE_REQUEST_EVENT (App.tsx listens); that path ignores the flag.
 */

const KEY = "webos.sys.oobe.v1";
export const OOBE_REQUEST_EVENT = "webos-oobe-request";

interface OobeRecord {
  done: boolean;
  at: number;
  version: number;
}

export function isOobeDone(): boolean {
  try {
    const raw = rawGetItem(KEY);
    if (!raw) return false;
    return (JSON.parse(raw) as OobeRecord).done === true;
  } catch {
    return false;
  }
}

export function needsOobe(): boolean {
  return !isOobeDone() && isFirstRunEver();
}

export function markOobeDone(): void {
  const rec: OobeRecord = { done: true, at: Date.now(), version: 1 };
  rawSetItem(KEY, JSON.stringify(rec));
}

/** Ask the shell to open the setup wizard again (Settings entry). */
export function requestOobe(): void {
  window.dispatchEvent(new CustomEvent(OOBE_REQUEST_EVENT));
}
