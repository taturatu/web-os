import { useEffect, useState } from "react";
import { getSettings } from "./settings";
import { getActiveUserId, isGuestSession } from "./users";

/**
 * Sign-in footprint (Wave 10 A2): a per-user record of successful
 * lock-screen unlocks, so the owner can spot a sign-in they do not
 * recognise. Only successes are recorded here — failed attempts
 * belong to the lockout ledger (lib/lockout) and are kept separate
 * on purpose.
 *
 * Each entry: when, by what means (password / PIN / pattern /
 * biometric / none) and in which shell form (mobile / desktop).
 * Capped at 60 entries, oldest dropped first. Guests leave no
 * footprint. Storage rides the per-user localStorage namespacing,
 * so one user's history is never visible to another.
 */

export type LoginMethod = "password" | "pin" | "pattern" | "biometric" | "none";

export interface LoginEntry {
  at: number;
  method: LoginMethod;
  form: "mobile" | "desktop";
}

const KEY = "webos.loginHistory.v1";
const MAX = 60;
const listeners = new Set<() => void>();

export function loadLoginHistory(): LoginEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LoginEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function save(entries: LoginEntry[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(entries.slice(0, MAX)));
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn());
}

function currentForm(): "mobile" | "desktop" {
  try {
    if (getSettings().shellMode === "phone") return "mobile";
  } catch {
    /* fall through to the width heuristic */
  }
  return typeof window !== "undefined" && window.innerWidth < 640
    ? "mobile"
    : "desktop";
}

/** Record one successful unlock. Called from the lock screen's
 *  success paths only. */
export function recordLoginSuccess(method: LoginMethod): void {
  if (isGuestSession()) return;
  if (!getActiveUserId()) return;
  const entry: LoginEntry = { at: Date.now(), method, form: currentForm() };
  save([entry, ...loadLoginHistory()]);
}

export function clearLoginHistory(): void {
  save([]);
}

export function useLoginHistory(): LoginEntry[] {
  const [entries, setEntries] = useState<LoginEntry[]>(() => loadLoginHistory());
  useEffect(() => {
    const fn = () => setEntries(loadLoginHistory());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return entries;
}

export function loginMethodLabel(method: LoginMethod): string {
  switch (method) {
    case "password":
      return "パスワード";
    case "pin":
      return "PIN";
    case "pattern":
      return "パターン";
    case "biometric":
      return "生体認証";
    default:
      return "ロックなし";
  }
}

/** "3時間ぶり" style gap label between two timestamps. */
export function gapLabel(from: number, to: number): string {
  const mins = Math.max(1, Math.round((to - from) / 60000));
  if (mins < 60) return `${mins}分ぶり`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}時間ぶり`;
  const days = Math.floor(hours / 24);
  return `${days}日ぶり`;
}
