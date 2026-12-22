import { useEffect, useState } from "react";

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
}

const KEY = "webos.notifications";
const MAX = 100;
const listeners = new Set<() => void>();

export function loadNotifications(): OsNotification[] {
  try {
    const raw = localStorage.getItem(KEY);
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
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn());
  window.dispatchEvent(new CustomEvent("webos-notifications-changed"));
}

export function postNotification(app: string, title: string, body: string): void {
  const entry: OsNotification = {
    id: `n-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    app,
    title,
    body,
    at: Date.now(),
    read: false,
  };
  save([entry, ...loadNotifications()]);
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
