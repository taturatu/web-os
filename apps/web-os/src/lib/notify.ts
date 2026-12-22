import { useEffect, useState } from "react";
import { modeStorageKey } from "./chromebookMode";
import { playSfx } from "./sfx";
import {
  classifyNotification,
  notifyAppEnabled,
  notifyCategoryEnabled,
  type NotifyCategory,
} from "./notifyPrefs";
import { speakIfEnabled } from "./speech";

/**
 * In-OS notification centre plumbing. Any app can call postNotification();
 * entries persist in localStorage ("webos.notifications", per-user
 * namespaced) and the 通知センター app lists them. If the user granted the
 * browser Notification permission, a real browser notification is fired
 * as well.
 */
export interface OsNotification {
  id: string;
  app: string;
  title: string;
  body: string;
  at: number;
  read: boolean;
  /** Wave 10 A3: how many identical re-posts were folded into
   *  this entry inside the dedupe window (shown as a ＋N badge). */
  dupes?: number;
  /** B-1: the posting app's ID, when the caller knows it. The
   *  per-app mute map is keyed by this id (falling back to the
   *  display name only when no id was supplied). */
  appId?: string;
  /** B-1: snoozed entries stay stored but hidden from the centre
   *  and the toasts until this timestamp passes. */
  snoozedUntil?: number;
}

/** The identity the per-app switches key on: the app ID when the
 *  poster supplied one, otherwise its (stable) source label. */
export function notificationSourceId(n: OsNotification): string {
  return n.appId ?? n.app;
}

export function notificationSnoozed(n: OsNotification, now = Date.now()): boolean {
  return typeof n.snoozedUntil === "number" && n.snoozedUntil > now;
}

export const NOTIFICATIONS_KEY = "webos.notifications";
const KEY = NOTIFICATIONS_KEY;
const MAX = 100;
const listeners = new Set<() => void>();

/** Chromebook mode (lib/chromebookMode): KEY is the base key; the
 *  active key is the CB-prefixed spelling while the mode is on, so
 *  the two profiles keep separate notification histories. */
export function notificationsStorageKey(): string {
  return modeStorageKey(KEY);
}

export function loadNotifications(): OsNotification[] {
  try {
    const raw = localStorage.getItem(notificationsStorageKey());
    if (raw) {
      const parsed = JSON.parse(raw) as OsNotification[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    /* ignore */
  }
  return [];
}

function save(list: OsNotification[]): void {
  try {
    localStorage.setItem(notificationsStorageKey(), JSON.stringify(list.slice(0, MAX)));
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn());
  window.dispatchEvent(new CustomEvent("webos-notifications-changed"));
}

/** Identical (app, title, body) notifications inside this
 *  window collapse into one entry: the same message arriving
 *  twice in a row is noise, not information (field report
 *  2026-12-14: the update-download completion entry appeared
 *  twice side by side). Callers with a genuinely repeating
 *  event space their posts far beyond two minutes. */
const DEDUPE_WINDOW_MS = 120_000;

export function postNotification(
  app: string,
  title: string,
  body: string,
  category?: Exclude<NotifyCategory, "toast">,
  opts?: { appId?: string },
): void {
  // Wave 10 A3: the category switches gate posting itself. The
  // toast switch is separate — it only governs the popup display
  // (components/ShellOverlays), never the centre record.
  const cat = category ?? classifyNotification(app);
  if (!notifyCategoryEnabled(cat)) return;
  // B-1: the per-app switch gates posting too, keyed by app ID
  // (or the stable source label when the caller has no id).
  if (!notifyAppEnabled(opts?.appId ?? app)) return;
  const now = Date.now();
  const existing = loadNotifications();
  const dupe = existing.find(
    (n) =>
      n.app === app &&
      n.title === title &&
      n.body === body &&
      now - n.at < DEDUPE_WINDOW_MS,
  );
  if (dupe) {
    // Fold the repeat into the existing entry as a ＋N badge
    // instead of stacking a second identical card.
    save(
      existing.map((n) =>
        n.id === dupe.id ? { ...n, dupes: (n.dupes ?? 0) + 1 } : n,
      ),
    );
    return;
  }
  const entry: OsNotification = {
    id: `n-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    app,
    title,
    body,
    at: Date.now(),
    read: false,
    ...(opts?.appId ? { appId: opts.appId } : {}),
  };
  save([entry, ...loadNotifications()]);
  // Wave 6: system sound for the notification itself (lib/sfx
  // honours the OsSettings.sfxEnabled switch; silent when off).
  playSfx("notify");
  // Wave 11: optional spoken announcement — the single speech
  // hookup point. Only fresh entries are read; a folded dupe
  // (handled above) never re-reads the same message.
  speakIfEnabled(`${title}。${body}`);
  try {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, { body, tag: entry.id });
    }
  } catch {
    /* browser notifications unavailable */
  }
}

export function markAllNotificationsRead(): void {
  save(loadNotifications().map((n) => ({ ...n, read: true })));
}

/* ---------------- Per-entry operations (B-1) ---------------- */

export function markNotificationRead(id: string): void {
  save(loadNotifications().map((n) => (n.id === id ? { ...n, read: true } : n)));
}

/** Remove a single entry outright (the centre's local "hide"
 *  list is a separate, per-device view concern). */
export function dismissNotification(id: string): void {
  save(loadNotifications().filter((n) => n.id !== id));
}

/** Snooze: hide the entry from the centre and the toasts until
 *  `minutes` from now; it resurfaces on its own afterwards. */
export function snoozeNotification(id: string, minutes = 10): void {
  const until = Date.now() + minutes * 60_000;
  save(
    loadNotifications().map((n) =>
      n.id === id ? { ...n, snoozedUntil: until } : n,
    ),
  );
}

export function clearNotifications(): void {
  save([]);
}

export function useNotifications(): OsNotification[] {
  const [list, setList] = useState<OsNotification[]>(() => loadNotifications());
  useEffect(() => {
    const fn = () => setList(loadNotifications());
    listeners.add(fn);
    window.addEventListener("webos-notifications-changed", fn);
    return () => {
      listeners.delete(fn);
      window.removeEventListener("webos-notifications-changed", fn);
    };
  }, []);
  return list;
}
