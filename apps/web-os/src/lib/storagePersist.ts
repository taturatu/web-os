import { useEffect, useState } from "react";

import { t } from "./i18n";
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

/* ------------------------------------------------------------------ */
/* Low-storage warning + manual cache clearing (Wave 7, 2026-12-13)   */
/*                                                                    */
/* The SW prunes old caches on its own (Wave 1), but when the        */
/* origin's quota is nearly exhausted the user should hear about     */
/* it once and get a path to act: the shell shows a single, quiet    */
/* warning card per session, and Settings (StorageBody) offers a     */
/* one-click "delete all caches" button backed by                    */
/* clearAllCacheStorage() below. Only Cache Storage is cleared —     */
/* settings, users and the VFS (localStorage / IndexedDB) are        */
/* never touched.                                                    */
/* ------------------------------------------------------------------ */

/** Warn when usage passes this fraction of the quota … */
export const STORAGE_LOW_USAGE_RATIO = 0.9;
/** … or when the remaining space drops below this many bytes. */
export const STORAGE_LOW_REMAINING_BYTES = 100 * 1024 * 1024;

export function isStorageLow(info: StoragePersistInfo): boolean {
  if (info.usage === null || info.quota === null || info.quota <= 0) {
    return false;
  }
  if (info.usage / info.quota > STORAGE_LOW_USAGE_RATIO) return true;
  return info.quota - info.usage < STORAGE_LOW_REMAINING_BYTES;
}

const WARNED_SESSION_KEY = "webos.storageLow.warned.v1";

/** True once the low-storage card has been shown this session. */
export function storageLowWarnedThisSession(): boolean {
  try {
    return sessionStorage.getItem(WARNED_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function markStorageLowWarned(): void {
  try {
    sessionStorage.setItem(WARNED_SESSION_KEY, "1");
  } catch {
    /* session storage blocked — the in-memory card state still
       prevents repeats within the page lifetime */
  }
}

/**
 * Delete every Cache Storage cache on this origin (the offline
 * shell / app-chunk / media caches). Returns how many caches were
 * deleted, then refreshes the usage estimate — note the estimate
 * may lag the actual freeing, so callers should present the
 * deletion itself as the result, not a promised new number.
 * Service Worker registrations and all user data are untouched.
 */
/** Caches that must survive a user-facing "clear all caches":
 * webos-keys-v1 holds the synced chunk decryption keys — deleting
 * it while the in-memory chunkKeySynced flag stays set leaves the
 * shell unable to decrypt chunks (503 at boot) until a full resync
 * (review #7). webos-importmap-v1 is the SW's import-map repair
 * state, equally structural. The ?safe=1 escape hatch is the place
 * that wipes EVERYTHING on purpose; this settings action is not. */
const PROTECTED_CACHES: ReadonlySet<string> = new Set([
  "webos-keys-v1",
  "webos-importmap-v1",
]);

export async function clearAllCacheStorage(): Promise<number> {
  let deleted = 0;
  if (typeof caches !== "undefined") {
    try {
      const keys = (await caches.keys()).filter((k) => !PROTECTED_CACHES.has(k));
      const results = await Promise.allSettled(keys.map((k) => caches.delete(k)));
      deleted = results.filter(
        (r) => r.status === "fulfilled" && r.value === true,
      ).length;
    } catch {
      /* Cache Storage unavailable */
    }
  }
  await refreshStorageInfo();
  return deleted;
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
  if (n === null || !Number.isFinite(n)) return t("不明");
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
