import { useEffect, useState } from "react";

/**
 * Settings safety net (Wave 10 A5).
 *
 * Two small insurances that live together in Settings:
 *
 * 1. Import snapshot: right before a settings import is applied,
 *    the current settings JSON is stashed under a dedicated key
 *    (latest one only). The settings screen shows a "取り込む前に
 *    戻す" banner right after an import, and the safety section
 *    can restore it later too. The snapshot covers ONLY what the
 *    settings import itself can change (the OsSettings object) —
 *    never app data or files.
 *
 * 2. Offline-prep manual overrides: per-app "prepare / remove"
 *    choices for the offline cache. A manual choice wins over the
 *    automatic determination in the safety panel (marked as such),
 *    so an app the user removed by hand is not silently treated
 *    as prepared again by the automatic check.
 *
 * Both stores ride the per-user localStorage namespacing.
 */

const SNAPSHOT_KEY = "webos.settings.snapshot.v1";
const JUST_IMPORTED_KEY = "webos.settings.justImported.v1";
const OFFLINE_MANUAL_KEY = "webos.offlineManual.v1";

export interface SettingsSnapshot {
  at: number;
  json: string;
}

const listeners = new Set<() => void>();
function notify(): void {
  listeners.forEach((fn) => fn());
}

export function saveSettingsSnapshot(json: string): void {
  try {
    localStorage.setItem(
      SNAPSHOT_KEY,
      JSON.stringify({ at: Date.now(), json } satisfies SettingsSnapshot),
    );
  } catch {
    /* ignore */
  }
  notify();
}

export function loadSettingsSnapshot(): SettingsSnapshot | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SettingsSnapshot;
    return typeof parsed?.json === "string" ? parsed : null;
  } catch {
    return null;
  }
}

export function clearSettingsSnapshot(): void {
  try {
    localStorage.removeItem(SNAPSHOT_KEY);
  } catch {
    /* ignore */
  }
  notify();
}

export function useSettingsSnapshot(): SettingsSnapshot | null {
  const [snap, setSnap] = useState<SettingsSnapshot | null>(() =>
    loadSettingsSnapshot(),
  );
  useEffect(() => {
    const fn = () => setSnap(loadSettingsSnapshot());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return snap;
}

/** Session flag: an import just completed (drives the banner at
 *  the top of the Settings screen until dismissed). */
export function markJustImported(): void {
  try {
    sessionStorage.setItem(JUST_IMPORTED_KEY, "1");
  } catch {
    /* ignore */
  }
  notify();
}
export function justImported(): boolean {
  try {
    return sessionStorage.getItem(JUST_IMPORTED_KEY) === "1";
  } catch {
    return false;
  }
}
export function clearJustImported(): void {
  try {
    sessionStorage.removeItem(JUST_IMPORTED_KEY);
  } catch {
    /* ignore */
  }
  notify();
}
export function useJustImported(): boolean {
  const [v, setV] = useState<boolean>(() => justImported());
  useEffect(() => {
    const fn = () => setV(justImported());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return v;
}

/* ---------------- offline-prep manual overrides ---------------- */

export type OfflineManual = Record<string, "on" | "off">;

export function loadOfflineManual(): OfflineManual {
  try {
    const raw = localStorage.getItem(OFFLINE_MANUAL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as OfflineManual;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function setOfflineManual(appId: string, value: "on" | "off" | null): void {
  const cur = loadOfflineManual();
  if (value === null) delete cur[appId];
  else cur[appId] = value;
  try {
    localStorage.setItem(OFFLINE_MANUAL_KEY, JSON.stringify(cur));
  } catch {
    /* ignore */
  }
  notify();
}

export function useOfflineManual(): OfflineManual {
  const [map, setMap] = useState<OfflineManual>(() => loadOfflineManual());
  useEffect(() => {
    const fn = () => setMap(loadOfflineManual());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return map;
}
