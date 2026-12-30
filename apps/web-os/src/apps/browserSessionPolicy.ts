/**
 * Browser tab-history / session-save helpers (perf-client5, 2026-12-30).
 *
 *  - TAB_HISTORY_LIMIT caps each tab's URL stack so the session JSON
 *    written to localStorage stays small.
 *  - createDebouncedSaver collapses bursts of tab changes (and no
 *    longer fires on address-bar keystrokes — the omnibox keeps a local
 *    draft and only commits on Enter / blur) into one localStorage write.
 *
 * Pure (no React / DOM), so tests bundle this file directly.
 */

/** Per-tab URL history cap (oldest entries dropped first). */
export const TAB_HISTORY_LIMIT = 300;

/** Delay between the last tab change and the session save. */
export const SESSION_SAVE_DEBOUNCE_MS = 600;

/** Append a URL to a history stack (dropping the forward stack) and
 *  keep at most TAB_HISTORY_LIMIT entries. */
export function pushHistoryEntry(
  history: string[],
  index: number,
  url: string,
): { history: string[]; index: number } {
  let next = [...history.slice(0, index + 1), url];
  if (next.length > TAB_HISTORY_LIMIT) {
    next = next.slice(next.length - TAB_HISTORY_LIMIT);
  }
  return { history: next, index: next.length - 1 };
}

/** Trim a (history, index) pair to the cap for persistence/restore. */
export function capHistoryPair(
  history: string[],
  index: number,
): { history: string[]; index: number } {
  if (history.length <= TAB_HISTORY_LIMIT) return { history, index };
  const start = history.length - TAB_HISTORY_LIMIT;
  return {
    history: history.slice(start),
    index: Math.min(Math.max(0, index - start), TAB_HISTORY_LIMIT - 1),
  };
}

export interface DebouncedSaver<T> {
  /** Record the latest value and (re)start the delay. */
  schedule(value: T): void;
  /** Save any pending value now (no-op when nothing is pending). */
  flush(): void;
  hasPending(): boolean;
}

export interface SaverTimers {
  set: (fn: () => void, ms: number) => number;
  clear: (id: number) => void;
}

const defaultTimers: SaverTimers = {
  set: (fn, ms) => setTimeout(fn, ms) as unknown as number,
  clear: (id) => clearTimeout(id as unknown as ReturnType<typeof setTimeout>),
};

/** Debounced latest-value saver: each schedule() replaces the pending
 *  value and restarts the timer; flush() writes the latest value now. */
export function createDebouncedSaver<T>(
  save: (value: T) => void,
  delayMs: number,
  timers: SaverTimers = defaultTimers,
): DebouncedSaver<T> {
  let timer = 0;
  let hasValue = false;
  let pending: T | undefined;
  const flush = () => {
    if (timer) {
      timers.clear(timer);
      timer = 0;
    }
    if (!hasValue) return;
    const value = pending as T;
    hasValue = false;
    pending = undefined;
    save(value);
  };
  return {
    schedule(value: T) {
      pending = value;
      hasValue = true;
      if (timer) timers.clear(timer);
      timer = timers.set(() => {
        timer = 0;
        flush();
      }, delayMs);
    },
    flush,
    hasPending() {
      return hasValue;
    },
  };
}
