/**
 * Auth lockout — pure state transitions (no storage, no DOM).
 *
 * Split from lib/lockout.ts so the transition rules can be unit
 * checked in plain Node without dragging in the users module
 * (which patches Storage.prototype at import time).
 *
 * Rules (wariraOS-style, owner request 2026-12-01):
 * - Failures are counted per user, consecutively.
 * - The 5th consecutive failure locks that user for 60 seconds.
 * - While locked, further failures are NOT applied: the lock is
 *   never extended by hammering, and the counter does not grow.
 * - Once the lock has expired, the counter is back at zero — the
 *   next failure counts as the first of a fresh run.
 * - A success clears the user's entry entirely.
 * All times are Date.now() milliseconds, supplied by the caller.
 */

export const LOCKOUT_MAX_FAILS = 5;
export const LOCKOUT_DURATION_MS = 60_000;

export interface LockoutEntry {
  /** Consecutive failures in the current run. */
  fails: number;
  /** Epoch ms until which sign-in is locked; 0 when not locked. */
  lockedUntil: number;
}

export type LockoutState = Record<string, LockoutEntry>;

export interface LockoutStatus {
  /** Consecutive failures counting toward the next lock (0 while
   *  locked or after the lock has expired). */
  fails: number;
  locked: boolean;
  /** Whole seconds left on the lock, rounded up; 0 when unlocked. */
  remainingSeconds: number;
  lockedUntil: number;
}

const UNLOCKED: LockoutStatus = {
  fails: 0,
  locked: false,
  remainingSeconds: 0,
  lockedUntil: 0,
};

/** Status of one user's entry at `now`. An expired lock reads as a
 *  clean slate (fails reset), whether or not the stale entry has
 *  been rewritten in storage yet. */
export function statusForEntry(
  entry: LockoutEntry | undefined,
  now: number,
): LockoutStatus {
  if (!entry) return UNLOCKED;
  if (entry.lockedUntil > now) {
    return {
      fails: entry.fails,
      locked: true,
      remainingSeconds: Math.ceil((entry.lockedUntil - now) / 1000),
      lockedUntil: entry.lockedUntil,
    };
  }
  if (entry.lockedUntil > 0) return UNLOCKED; // lock expired
  return {
    fails: entry.fails,
    locked: false,
    remainingSeconds: 0,
    lockedUntil: 0,
  };
}

/**
 * Record one failed attempt for `userId`. Returns the next state
 * and the resulting status. Pure: the input state is not mutated.
 * No-op (same state back) while the user is already locked.
 */
export function applyFailure(
  state: LockoutState,
  userId: string,
  now: number,
): { state: LockoutState; status: LockoutStatus } {
  const current = statusForEntry(state[userId], now);
  if (current.locked) return { state, status: current };
  const fails = current.fails + 1;
  const entry: LockoutEntry =
    fails >= LOCKOUT_MAX_FAILS
      ? { fails, lockedUntil: now + LOCKOUT_DURATION_MS }
      : { fails, lockedUntil: 0 };
  const next = { ...state, [userId]: entry };
  return { state: next, status: statusForEntry(entry, now) };
}

/** Record a success for `userId`: the entry is removed entirely. */
export function applySuccess(
  state: LockoutState,
  userId: string,
): LockoutState {
  if (!(userId in state)) return state;
  const next = { ...state };
  delete next[userId];
  return next;
}
