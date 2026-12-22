/**
 * Auth lockout — device-local persistence for lib/lockoutCore.
 *
 * The state map ({ userId: { fails, lockedUntil } }) lives under
 * the raw localStorage key "webos.auth.lockout.v1". It MUST go
 * through the raw accessors from lib/users: plain localStorage is
 * namespaced per user by the storage patch, which would shard the
 * map by whoever happens to be active and hide other users'
 * lockouts. Raw access keeps one device-wide map keyed by user id,
 * readable before sign-in regardless of the active user.
 *
 * Device-local only by design (owner scope 2026-12-01): nothing is
 * sent to a server, and clearing site data clears the lockout —
 * the same trust level as the rest of Web OS's local auth.
 */
import { rawGetItem, rawSetItem } from "./users";
import {
  applyFailure,
  applySuccess,
  statusForEntry,
  type LockoutState,
  type LockoutStatus,
} from "./lockoutCore";

export {
  LOCKOUT_MAX_FAILS,
  LOCKOUT_DURATION_MS,
  type LockoutEntry,
  type LockoutState,
  type LockoutStatus,
} from "./lockoutCore";

export const LOCKOUT_STORAGE_KEY = "webos.auth.lockout.v1";

function loadState(): LockoutState {
  try {
    const raw = rawGetItem(LOCKOUT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const out: LockoutState = {};
    for (const [uid, v] of Object.entries(parsed as Record<string, unknown>)) {
      const e = v as { fails?: unknown; lockedUntil?: unknown };
      if (typeof e?.fails === "number" && typeof e?.lockedUntil === "number") {
        out[uid] = { fails: e.fails, lockedUntil: e.lockedUntil };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveState(state: LockoutState): void {
  rawSetItem(LOCKOUT_STORAGE_KEY, JSON.stringify(state));
}

/** Current lockout status for a user (read-only; never writes). */
export function getLockoutStatus(
  userId: string,
  now: number = Date.now(),
): LockoutStatus {
  return statusForEntry(loadState()[userId], now);
}

/**
 * Count one failed sign-in / unlock attempt for the user and
 * persist the result. Returns the status AFTER the failure — when
 * `locked` is true the caller should stop accepting input and, on
 * the lock screen, escalate to sign-out (see LockScreen).
 */
export function recordAuthFailure(
  userId: string,
  now: number = Date.now(),
): LockoutStatus {
  const { state, status } = applyFailure(loadState(), userId, now);
  saveState(state);
  return status;
}

/** A successful sign-in / unlock resets the user's counter. */
export function recordAuthSuccess(userId: string): void {
  const state = loadState();
  const next = applySuccess(state, userId);
  if (next !== state) saveState(next);
}
