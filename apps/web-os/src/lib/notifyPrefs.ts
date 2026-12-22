import { useEffect, useState } from "react";

/**
 * Notification categories (Wave 10 A3): the OS's notifications are
 * grouped into four independently switchable kinds —
 *
 *   system   … OS announcements (updates, new features, storage)
 *   schedule … calls from schedules and timers (calendar, timer,
 *              pomodoro, reminders)
 *   app      … everything apps post on their own behalf
 *   toast    … the transient on-screen toast display itself
 *              (turning it off silences the popups; the entries
 *              still land in the notification centre)
 *
 * Unset devices behave exactly as before (everything on). The
 * one-time "まとめて許可／まとめて止める" first-run choice flips
 * the first three together and marks itself asked; fine-tuning
 * lives in Settings. Web Push (lib/push) is independent of these
 * switches by design.
 *
 * Storage rides the per-user localStorage namespacing.
 */

export type NotifyCategory = "system" | "schedule" | "app" | "toast";

export interface NotifyPrefs {
  system: boolean;
  schedule: boolean;
  app: boolean;
  toast: boolean;
  /** The one-time all-on / all-off question has been answered. */
  askedOnce: boolean;
}

const KEY = "webos.notifyPrefs.v1";
const DEFAULTS: NotifyPrefs = {
  system: true,
  schedule: true,
  app: true,
  toast: true,
  askedOnce: false,
};
const listeners = new Set<() => void>();

export function loadNotifyPrefs(): NotifyPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<NotifyPrefs>;
      return { ...DEFAULTS, ...parsed };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULTS };
}

function save(prefs: NotifyPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn());
}

export function updateNotifyPrefs(patch: Partial<NotifyPrefs>): void {
  save({ ...loadNotifyPrefs(), ...patch });
}

/** The first-run bulk choice: all on, or all off (toast follows). */
export function answerNotifyFirstRun(allOn: boolean): void {
  save({
    system: allOn,
    schedule: allOn,
    app: allOn,
    toast: allOn,
    askedOnce: true,
  });
}

export function useNotifyPrefs(): NotifyPrefs {
  const [prefs, setPrefs] = useState<NotifyPrefs>(() => loadNotifyPrefs());
  useEffect(() => {
    const fn = () => setPrefs(loadNotifyPrefs());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return prefs;
}

const SYSTEM_WORDS = [
  "システム", "web os", "アップデート", "更新", "ストレージ", "バックアップ",
  "お知らせ", "os", "update", "storage", "backup", "実績",
];
const SCHEDULE_WORDS = [
  "カレンダー", "タイマー", "時計", "ポモドーロ", "予定", "リマインダー",
  "アラーム", "calendar", "timer", "clock", "pomodoro", "reminder", "alarm",
  "スケジュール", "起床", "就寝",
];

/** Classify a notification by its posting app's display name.
 *  Callers that know better can pass an explicit category to
 *  postNotification instead. */
export function classifyNotification(app: string): Exclude<NotifyCategory, "toast"> {
  const a = app.toLowerCase();
  if (SYSTEM_WORDS.some((w) => a.includes(w))) return "system";
  if (SCHEDULE_WORDS.some((w) => a.includes(w))) return "schedule";
  return "app";
}

/** Whether a notification of this category may be posted at all. */
export function notifyCategoryEnabled(
  category: Exclude<NotifyCategory, "toast">,
): boolean {
  return loadNotifyPrefs()[category];
}

/* ---------------- Per-app switches (feature batch B-1) ----------------
 *
 * A second, independent layer under the categories: each posting
 * source can be muted on its own. Sources are keyed by APP ID —
 * callers that know their id pass it to postNotification, and the
 * map is consulted with that id (never with display-name words;
 * the word-based classifyNotification above only picks the
 * category). Sources absent from the map are allowed, so unset
 * devices behave exactly as before. Stored under its own key;
 * webos.notifyPrefs.v1 keeps its shape.
 */

const APP_PREFS_KEY = "webos.notifyAppPrefs.v1";

export type NotifyAppPrefs = Record<string, boolean>;

export function loadNotifyAppPrefs(): NotifyAppPrefs {
  try {
    const raw = localStorage.getItem(APP_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const out: NotifyAppPrefs = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "boolean") out[k] = v;
      }
      return out;
    }
  } catch {
    /* ignore */
  }
  return {};
}

export function setNotifyAppEnabled(appId: string, enabled: boolean): void {
  const next = { ...loadNotifyAppPrefs(), [appId]: enabled };
  try {
    localStorage.setItem(APP_PREFS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn());
}

/** Whether this source may post. Absent from the map = allowed. */
export function notifyAppEnabled(appId: string): boolean {
  return loadNotifyAppPrefs()[appId] !== false;
}

export function useNotifyAppPrefs(): NotifyAppPrefs {
  const [prefs, setPrefs] = useState<NotifyAppPrefs>(() => loadNotifyAppPrefs());
  useEffect(() => {
    const fn = () => setPrefs(loadNotifyAppPrefs());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return prefs;
}

/** Whether the transient toast popup may be shown. */
export function notifyToastEnabled(): boolean {
  return loadNotifyPrefs().toast;
}
