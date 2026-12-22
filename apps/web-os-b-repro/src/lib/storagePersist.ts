import { useEffect, useState } from "react";

/**
 * Storage persistence (Storage API).
 *
 * Everything Web OS keeps — settings, users, the virtual file system,
 * installed-app records, the offline shell cache — lives in the
 * origin's browser storage. By default that storage is "best-effort":
 * the browser may evict it under storage pressure even though the
 * user never asked to delete anything. `navigator.storage.persist()`
 * asks the browser to switch the origin to "persistent" mode, where
 * eviction only happens by explicit user action.
 *
 * Browsers grant persistence by their own rules (Chrome: installed
 * PWA / high engagement, silently; Firefox: may prompt). A denied
 * request is not an error — Web OS keeps working best-effort, and the
 * Settings app shows the current state plus a button to ask again
 * from a user gesture.
 *
 * The last known state is mirrored to `window.__webosStoragePersist`
 * so support / verification can read the measured values.
 */

export interface StoragePersistInfo {
  /** navigator.storage exists at all. */
  supported: boolean;
  /** null until the first check completes. */
  persisted: boolean | null;
  /** Bytes used by this origin (estimate), null when unknown. */
  usage: number | null;
  /** Bytes the origin may use (estimate), null when unknown. */
  quota: number | null;
  /** Result of the most recent explicit persist() call this session. */
  lastRequestResult: boolean | null;
}

let info: StoragePersistInfo = {
  supported: typeof navigator !== "undefined" && !!navigator.storage,
  persisted: null,
  usage: null,
  quota: null,
  lastRequestResult: null,
};

const listeners = new Set<() => void>();

function emit() {
  info = { ...info };
  (window as unknown as { __webosStoragePersist?: StoragePersistInfo }).__webosStoragePersist = info;
  listeners.forEach((fn) => fn());
}

function storage(): StorageManager | null {
  if (typeof navigator === "undefined" || !navigator.storage) return null;
  return navigator.storage;
}

/** Re-read persisted() + estimate() and publish the fresh values. */
export async function refreshStorageInfo(): Promise<StoragePersistInfo> {
  const s = storage();
  if (!s) {
    info.supported = false;
    emit();
    return info;
  }
  info.supported = true;
  try {
    if (typeof s.persisted === "function") info.persisted = await s.persisted();
  } catch {
    /* keep the previous value */
  }
  try {
    if (typeof s.estimate === "function") {
      const est = await s.estimate();
      info.usage = typeof est.usage === "number" ? est.usage : null;
      info.quota = typeof est.quota === "number" ? est.quota : null;
    }
  } catch {
    /* keep the previous values */
  }
  emit();
  return info;
}

/**
 * Ask the browser for persistent storage. No-op (returns true) when
 * already persisted; returns false when the browser declines, which
 * is a normal outcome — callers must not treat it as a failure.
 */
export async function requestStoragePersist(): Promise<boolean> {
  const s = storage();
  if (!s || typeof s.persist !== "function") return false;
  await refreshStorageInfo();
  if (info.persisted) return true;
  let granted = false;
  try {
    granted = await s.persist();
  } catch {
    granted = false;
  }
  info.lastRequestResult = granted;
  await refreshStorageInfo();
  return granted;
}

let initStarted = false;

/**
 * Boot-time entry (shell root, once): check the current state and,
 * when not yet persisted, ask once. Chrome usually denies a request
 * with no engagement history — the Settings button is the follow-up
 * path, so a denial here changes nothing about how the OS runs.
 */
export function initStoragePersistence(): void {
  if (initStarted) return;
  initStarted = true;
  void (async () => {
    await refreshStorageInfo();
    if (info.supported && info.persisted === false) {
      await requestStoragePersist();
    }
  })();
}

export function getStoragePersistInfo(): StoragePersistInfo {
  return info;
}

export function useStoragePersistInfo(): StoragePersistInfo {
  const [snapshot, setSnapshot] = useState<StoragePersistInfo>(info);
  useEffect(() => {
    const fn = () => setSnapshot(info);
    listeners.add(fn);
    fn();
    // The Settings screen may be the first place that looks; make
    // sure the numbers are fresh when it opens.
    void refreshStorageInfo();
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return snapshot;
}

/** Human-readable byte size (1024-based, one decimal past MB). */
export function formatBytes(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "不明";
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[u]}`;
}
