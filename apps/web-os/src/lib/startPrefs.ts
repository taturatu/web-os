import { useEffect, useState } from "react";
import type { AppDef } from "../apps/registry";
import { appTitle } from "../apps/registry";
import type { RecentEntry } from "./recents";

/**
 * スタートの並べ方 (Wave 11): how the Start surfaces order their
 * apps and how large the grid tiles are. Stored as a small
 * per-user preference; the default ("default" / "normal")
 * reproduces the pre-Wave-11 look exactly. Sorting is applied at
 * the shared list builders in StartMenu so every skin follows
 * the same choice; search results are never re-sorted (their
 * order is relevance).
 */

export type StartSort = "default" | "name" | "recent" | "frequent";
export type StartTileSize = "small" | "normal" | "large";

export interface StartPrefs {
  sort: StartSort;
  tile: StartTileSize;
}

const KEY = "webos.startprefs.v1";
const DEFAULTS: StartPrefs = { sort: "default", tile: "normal" };

const listeners = new Set<() => void>();
function notify(): void {
  listeners.forEach((fn) => fn());
}

export function loadStartPrefs(): StartPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<StartPrefs>;
    return {
      sort:
        parsed.sort === "name" || parsed.sort === "recent" || parsed.sort === "frequent"
          ? parsed.sort
          : "default",
      tile:
        parsed.tile === "small" || parsed.tile === "large" ? parsed.tile : "normal",
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveStartPrefs(prefs: StartPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
  notify();
}

export function useStartPrefs(): StartPrefs {
  const [prefs, setPrefs] = useState<StartPrefs>(() => loadStartPrefs());
  useEffect(() => {
    const fn = () => setPrefs(loadStartPrefs());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return prefs;
}

/** Order a start-surface app list per the saved preference.
 *  Apps without usage records sink to the end (name order among
 *  themselves) in the recent/frequent modes. */
export function applyStartSort(
  apps: AppDef[],
  prefs: StartPrefs,
  recents: RecentEntry[],
): AppDef[] {
  if (prefs.sort === "default") return apps;
  const byName = (a: AppDef, b: AppDef) =>
    appTitle(a).localeCompare(appTitle(b), "ja");
  if (prefs.sort === "name") return [...apps].sort(byName);
  const rec = new Map(recents.map((e) => [e.appId, e]));
  const keyOf = (a: AppDef): number => {
    const e = rec.get(a.id);
    if (!e) return 0;
    return prefs.sort === "recent" ? e.last : e.count;
  };
  return [...apps].sort((a, b) => {
    const diff = keyOf(b) - keyOf(a);
    return diff !== 0 ? diff : byName(a, b);
  });
}

/** Icon size (px) for grid tiles under each tile-size choice. */
export function startTileIconSize(tile: StartTileSize): number {
  return tile === "small" ? 44 : tile === "large" ? 76 : 60;
}
