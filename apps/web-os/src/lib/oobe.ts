import { isFirstRunEver, rawGetItem, rawSetItem } from "./users";

/**
 * First-run setup wizard (OOBE — out-of-box experience).
 *
 * The completion flag is a *global* (device-level) key under the
 * "webos.sys." prefix, so it is never namespaced per user: setup is
 * something a device does once, not something every user repeats.
 *
 * When the wizard shows (first run):
 *   - no current-version completion flag yet, AND
 *   - lib/users reports a genuine first run ever (the registry was
 *     created from nothing on this page load: no stored registry, no
 *     leftover per-user data, no legacy keys migrated), OR a
 *     completion record from an older wizard version exists (see
 *     CURRENT_OOBE_VERSION below).
 * A factory reset — which wipes everything, registry included —
 * makes the next boot a first run again, as it should.
 *
 * The Settings app can re-open the wizard at any time by dispatching
 * OOBE_REQUEST_EVENT (App.tsx listens); that path ignores the flag.
 */

const KEY = "webos.sys.oobe.v1";
export const OOBE_REQUEST_EVENT = "webos-oobe-request";

/**
 * The current setup-wizard version (2026-12-02, user request:
 * "初期設定を、すでにしてる人も始めるようにして"). Version 1 was
 * the original wizard; version 2 is the wizard that gained the
 * design (shell theme) step and the account step. A device whose
 * completion record predates the current version is treated as
 * not-done, so existing users walk the new wizard exactly once;
 * finishing it stamps the current version and it never shows again.
 * Devices with no record at all and no first run (they predate the
 * wizard itself) are untouched, as before.
 */
export const CURRENT_OOBE_VERSION = 2;

interface OobeRecord {
  done: boolean;
  at: number;
  version: number;
}

function readRecord(): OobeRecord | null {
  try {
    const raw = rawGetItem(KEY);
    if (!raw) return null;
    return JSON.parse(raw) as OobeRecord;
  } catch {
    return null;
  }
}

/** Done means: finished, at the current wizard version. An older
 *  version's completion no longer counts (one-time re-run). */
export function isOobeDone(): boolean {
  const rec = readRecord();
  if (!rec || rec.done !== true) return false;
  const v = typeof rec.version === "number" ? rec.version : 1;
  return v >= CURRENT_OOBE_VERSION;
}

/**
 * True when the wizard is showing as the one-time re-run for an
 * existing user (a completion record from an older version exists),
 * as opposed to a genuine first run. The wizard uses this to
 * present the user's existing settings as-is (nothing is reset).
 */
export function isOobeReRun(): boolean {
  const rec = readRecord();
  return !!rec && rec.done === true;
}

function hasOobeRecord(): boolean {
  try {
    return rawGetItem(KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * True when the wizard must run before the desktop: a genuine first
 * run that has not finished, INCLUDING a first run that was started
 * but abandoned mid-way (2026-12-02, user request — setup cannot be
 * skipped). The started-marker below is what makes a mid-wizard
 * reload land back in the wizard: on the second load the registry
 * already exists, so isFirstRunEver() alone would read false and
 * the unfinished setup would be bypassed. A device holding only an
 * older version's completion record (isOobeReRun) also lands here:
 * hasOobeRecord() keeps it in the wizard across mid-wizard reloads
 * until finish() stamps the current version.
 */
export function needsOobe(): boolean {
  return !isOobeDone() && (isFirstRunEver() || hasOobeRecord());
}

/** Record that the first-run wizard has been entered (but not
 *  finished). Called when the wizard mounts in "first" mode. A
 *  completed record is never downgraded. */
export function markOobeStarted(): void {
  if (isOobeDone() || hasOobeRecord()) return;
  const rec: OobeRecord = { done: false, at: Date.now(), version: CURRENT_OOBE_VERSION };
  rawSetItem(KEY, JSON.stringify(rec));
}

export function markOobeDone(): void {
  const rec: OobeRecord = { done: true, at: Date.now(), version: CURRENT_OOBE_VERSION };
  rawSetItem(KEY, JSON.stringify(rec));
}

/** Ask the shell to open the setup wizard again (Settings entry). */
export function requestOobe(): void {
  window.dispatchEvent(new CustomEvent(OOBE_REQUEST_EVENT));
}
