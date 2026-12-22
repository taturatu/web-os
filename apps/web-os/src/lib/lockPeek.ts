import { useEffect, useState } from "react";
import { HINT_CARDS, type HintCard } from "./hints";

/**
 * ロック画面の小窓 (Wave 11): what the lock screen may show
 * before unlock — the weekday, today's hint, and the COUNT of
 * unfinished todos. Todo text itself is never read for display
 * here; only the number leaves this module. Each item can be
 * switched off in Settings (ScreenLockPanel), all-off included.
 */

export interface LockPeekPrefs {
  weekday: boolean;
  hint: boolean;
  todoCount: boolean;
}

const KEY = "webos.lockpeek.v1";
const DEFAULTS: LockPeekPrefs = { weekday: true, hint: true, todoCount: true };

const listeners = new Set<() => void>();
function notify(): void {
  listeners.forEach((fn) => fn());
}

export function loadLockPeekPrefs(): LockPeekPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<LockPeekPrefs>;
    return {
      weekday: typeof parsed.weekday === "boolean" ? parsed.weekday : DEFAULTS.weekday,
      hint: typeof parsed.hint === "boolean" ? parsed.hint : DEFAULTS.hint,
      todoCount: typeof parsed.todoCount === "boolean" ? parsed.todoCount : DEFAULTS.todoCount,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveLockPeekPrefs(prefs: LockPeekPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
  notify();
}

export function useLockPeekPrefs(): LockPeekPrefs {
  const [prefs, setPrefs] = useState<LockPeekPrefs>(() => loadLockPeekPrefs());
  useEffect(() => {
    const fn = () => setPrefs(loadLockPeekPrefs());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return prefs;
}

/** The hint card for today (stable within a calendar day). */
export function todaysHint(now = new Date()): HintCard {
  const start = new Date(now.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((now.getTime() - start.getTime()) / 86_400_000);
  return HINT_CARDS[dayOfYear % HINT_CARDS.length];
}

interface TodoShape {
  done?: boolean;
}

/** Number of unfinished todos — the only todo-derived value the
 *  lock screen is allowed to see. */
export function unfinishedTodoCount(): number {
  try {
    const raw = localStorage.getItem("webos.todo.items");
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as TodoShape[];
    if (!Array.isArray(parsed)) return 0;
    return parsed.filter((td) => td && !td.done).length;
  } catch {
    return 0;
  }
}
