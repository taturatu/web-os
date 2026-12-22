import { useEffect, useState } from "react";

/**
 * Pinned apps (Wave 10 A8): a lightweight "favourites" set kept
 * apart from desktop placement and folders. The Start menu shows
 * the pinned apps in their own top section (with a "pinned only"
 * toggle); pinning is toggled from each app's right-click /
 * long-press menu in the Start menu and on the desktop.
 *
 * Stored per user as a plain list of app ids; it never touches
 * the existing ordering or folder data.
 */

const KEY = "webos.pinnedApps.v1";
const listeners = new Set<() => void>();

export function loadPinnedApps(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as string[];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function save(ids: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn());
}

export function togglePinnedApp(appId: string): void {
  const cur = loadPinnedApps();
  save(cur.includes(appId) ? cur.filter((x) => x !== appId) : [...cur, appId]);
}

export function isPinnedApp(appId: string): boolean {
  return loadPinnedApps().includes(appId);
}

export function usePinnedApps(): string[] {
  const [ids, setIds] = useState<string[]>(() => loadPinnedApps());
  useEffect(() => {
    const fn = () => setIds(loadPinnedApps());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return ids;
}
