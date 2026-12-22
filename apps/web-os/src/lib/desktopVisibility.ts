import { useEffect, useState } from "react";
import type { RecentEntry } from "./recents";

/**
 * デスクトップの片付け (Wave 11 W11-12): which apps are hidden
 * from the desktop / home surfaces.
 *
 * The desktop renders every installed app, so after a bulk
 * install the surface floods. This module is the volume knob:
 * a per-user list of app ids that stay installed (Start, Store
 * and search still find them) but do not take desktop space.
 *
 * Storage is ONLY this id list (`webos.desktop.hiddenApps.v1`,
 * inside the per-user localStorage namespace like every other
 * desktop pref). Free-position data, folder data and the
 * installed set are never touched, so un-hiding restores the
 * exact previous layout.
 */

const KEY = "webos.desktop.hiddenApps.v1";

const listeners = new Set<() => void>();
function notify(): void {
  listeners.forEach((fn) => fn());
}

export function loadHiddenDesktopApps(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === "string");
  } catch {
    return [];
  }
}

function save(ids: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...new Set(ids)]));
  } catch {
    /* storage unavailable: hiding becomes session-only via state */
  }
  notify();
}

export function useHiddenDesktopApps(): string[] {
  const [ids, setIds] = useState<string[]>(() => loadHiddenDesktopApps());
  useEffect(() => {
    const fn = () => setIds(loadHiddenDesktopApps());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return ids;
}

export function hideDesktopApps(ids: string[]): void {
  if (ids.length === 0) return;
  save([...loadHiddenDesktopApps(), ...ids]);
}

export function showAllDesktopApps(): void {
  save([]);
}

/** Apps that must never be swept away by the one-shot tidy:
 *  the surfaces you need to recover from a tidy (settings to
 *  change things back, the store to manage installs). */
const TIDY_KEEP = new Set(["settings", "appstore"]);

/**
 * Candidates for 「よく使うものだけ残す」: apps with no launch
 * record at all, not pinned, and not in the keep set. Anything
 * the user has ever opened, pinned, or needs for recovery stays
 * on the desktop.
 */
export function pickTidyCandidates(
  appIds: string[],
  recents: RecentEntry[],
  pinnedIds: string[],
  extraKeep: Iterable<string> = [],
): string[] {
  const used = new Set(recents.filter((e) => e.count > 0).map((e) => e.appId));
  const pinned = new Set(pinnedIds);
  const keep = new Set([...TIDY_KEEP, ...extraKeep]);
  return appIds.filter((id) => !used.has(id) && !pinned.has(id) && !keep.has(id));
}
