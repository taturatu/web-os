import { useEffect, useState } from "react";

/**
 * GNOME-style workspaces for the Ubuntu theme (2026-12-03, theme
 * fidelity pass 3).
 *
 * Why this lives in the UI layer instead of the window manager:
 * the manager's own virtual-desk machinery belongs to Chromebook
 * mode (different profile namespace, persisted, desk semantics).
 * GNOME workspaces are a session concept — the real thing forgets
 * them at logout too — so assignments live in this module store,
 * keyed by window id, and are pruned as windows close. Desktop.tsx
 * keeps the store in sync with the live window list (new windows
 * land on the workspace that is current when they appear).
 *
 * Like the real GNOME, the workspace list is dynamic: there is
 * always at least one empty workspace at the end, and the strip
 * grows as the user moves further out (capped at 9 thumbs so the
 * overview stays readable).
 */

export const MAX_WORKSPACES = 9;

let currentWs = 0;
const assignMap = new Map<string, number>();
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((fn) => fn());
}

/** The workspace a window belongs to. Unassigned windows (just
 *  opened, sync effect has not run yet) count as current so they
 *  never flash hidden for a frame. */
export function workspaceOf(winId: string): number {
  return assignMap.get(winId) ?? currentWs;
}

export function getCurrentWorkspace(): number {
  return currentWs;
}

export function switchWorkspace(next: number): void {
  const clamped = Math.max(0, Math.min(MAX_WORKSPACES - 1, next));
  if (clamped === currentWs) return;
  currentWs = clamped;
  emit();
}

export function setWindowWorkspace(winId: string, ws: number): void {
  const clamped = Math.max(0, Math.min(MAX_WORKSPACES - 1, ws));
  if (assignMap.get(winId) === clamped) return;
  assignMap.set(winId, clamped);
  emit();
}

/** Dynamic workspace count for a window list: one past the
 *  furthest occupied (or current) workspace, plus the trailing
 *  empty one GNOME always keeps. */
export function workspaceCount(windows: { id: string }[]): number {
  let furthest = currentWs;
  for (const w of windows) {
    const ws = assignMap.get(w.id);
    if (ws !== undefined && ws > furthest) furthest = ws;
  }
  return Math.min(MAX_WORKSPACES, furthest + 2);
}

/** Keep the store in sync with the live window list: windows that
 *  just appeared join the current workspace; assignments of closed
 *  windows are dropped. Called from Desktop's effect (Ubuntu only). */
export function syncWorkspaces(windows: { id: string }[]): void {
  let changed = false;
  const alive = new Set(windows.map((w) => w.id));
  for (const id of [...assignMap.keys()]) {
    if (!alive.has(id)) {
      assignMap.delete(id);
      changed = true;
    }
  }
  for (const w of windows) {
    if (!assignMap.has(w.id)) {
      assignMap.set(w.id, currentWs);
      changed = true;
    }
  }
  if (changed) emit();
}

export function useWorkspaceState(): { current: number } {
  const [current, setCurrent] = useState(currentWs);
  // Assignment changes (a window moved to another workspace) must
  // re-render subscribers too — the current index alone does not
  // change then, and React would bail out on the identical value,
  // leaving the moved window visible until the next switch.
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => {
      setCurrent(currentWs);
      setTick((t) => t + 1);
    };
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return { current };
}

/** Re-render whenever any assignment changes (the overview strip
 *  and the top bar need this, not just the current index). */
export function useWorkspaceVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const fn = () => setVersion((v) => v + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return version;
}
