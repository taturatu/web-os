import { useEffect, useState } from "react";
import { modeStorageKey, modeStorageKeys } from "./chromebookMode";

/**
 * Recently-used apps tracking. The window manager calls recordAppOpen()
 * on every openWindow(); data lives in localStorage (per-user namespaced
 * via lib/users.ts) under "webos.recents". The key resolves through
 * modeStorageKey() like the other profile stores, so Chromebook mode
 * keeps its own recents and the launcher's "continue" section only ever
 * shows what was opened inside the CB profile (2026-12-03).
 */
export interface RecentEntry {
  appId: string;
  count: number;
  last: number;
}

const KEY = "webos.recents";
const MAX = 60;
const listeners = new Set<() => void>();

export function loadRecents(): RecentEntry[] {
  try {
    const raw = localStorage.getItem(modeStorageKey(KEY));
    if (raw) {
      const parsed = JSON.parse(raw) as RecentEntry[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    /* ignore */
  }
  return [];
}

function save(entries: RecentEntry[]): void {
  try {
    localStorage.setItem(modeStorageKey(KEY), JSON.stringify(entries.slice(0, MAX)));
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn());
}

export function recordAppOpen(appId: string): void {
  const entries = loadRecents();
  const now = Date.now();
  const existing = entries.find((e) => e.appId === appId);
  if (existing) {
    existing.count += 1;
    existing.last = now;
  } else {
    entries.push({ appId, count: 1, last: now });
  }
  entries.sort((a, b) => b.last - a.last);
  save(entries);
}

export function clearRecents(): void {
  save([]);
}

export function useRecents(): RecentEntry[] {
  const [entries, setEntries] = useState<RecentEntry[]>(() => loadRecents());
  useEffect(() => {
    const fn = () => setEntries(loadRecents());
    listeners.add(fn);
    const onStorage = (e: StorageEvent) => {
      if (e.key && modeStorageKeys(KEY).some((k) => e.key!.endsWith(k))) fn();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(fn);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return entries;
}

/** When this OS session started (page load). */
export const SESSION_START = Date.now();
