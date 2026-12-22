/**
 * Safe-mode escape hatch (Wave 7, 2026-12-13): `?safe=1`.
 *
 * When the shell can no longer boot — a wedged Service Worker
 * serving a broken build, a corrupt Cache Storage entry — the
 * user (or support) opens the OS with `?safe=1` appended to the
 * URL. Before anything else in the boot path runs, this module:
 *
 *   1. unregisters EVERY Service Worker registration on this
 *      origin, and
 *   2. deletes EVERY Cache Storage cache on this origin,
 *
 * and only then lets the normal startup proceed (the `safe`
 * parameter is stripped from the URL via history.replaceState,
 * so a reload does not repeat the cleanup and shared links do
 * not carry it).
 *
 * User data is NOT touched: localStorage, IndexedDB (the VFS),
 * cookies and every other store are left exactly as they are.
 * Only the Service Worker registrations and the Cache Storage
 * caches — both purely delivery machinery for the OS code
 * itself — are cleared, so the next loads fetch the current
 * build straight from the network.
 *
 * A cleanup that hangs must never become a new way to be stuck:
 * the whole operation is raced against a timeout and startup
 * continues either way.
 */

const CLEANUP_TIMEOUT_MS = 8000;

export interface SafeModeCleanupResult {
  /** Number of SW registrations successfully unregistered. */
  unregistered: number;
  /** Number of Cache Storage caches successfully deleted. */
  cachesDeleted: number;
}

/** True when the current URL asks for the safe-mode cleanup. */
export function isSafeModeRequested(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).get("safe") === "1";
  } catch {
    return false;
  }
}

/** Unregister all SW registrations + delete all caches. Never throws. */
export async function clearServiceWorkersAndCaches(): Promise<SafeModeCleanupResult> {
  let unregistered = 0;
  let cachesDeleted = 0;
  if ("serviceWorker" in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      const results = await Promise.allSettled(regs.map((r) => r.unregister()));
      unregistered = results.filter(
        (r) => r.status === "fulfilled" && r.value === true,
      ).length;
    } catch {
      /* no registrations / API blocked — nothing to clear */
    }
  }
  if (typeof caches !== "undefined") {
    try {
      const keys = await caches.keys();
      const results = await Promise.allSettled(keys.map((k) => caches.delete(k)));
      cachesDeleted = results.filter(
        (r) => r.status === "fulfilled" && r.value === true,
      ).length;
    } catch {
      /* Cache Storage unavailable — nothing to clear */
    }
  }
  return { unregistered, cachesDeleted };
}

let ran = false;

/**
 * Boot-path entry (main.tsx, before any init that registers the
 * SW or reads caches): when `?safe=1` is present, run the cleanup
 * first and strip the parameter. Returns true when safe mode ran.
 * Without the parameter this is a no-op and normal startup is
 * completely unchanged.
 */
export async function runSafeModeCleanupIfRequested(): Promise<boolean> {
  if (ran || !isSafeModeRequested()) return false;
  ran = true;
  try {
    const result = await Promise.race([
      clearServiceWorkersAndCaches(),
      new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), CLEANUP_TIMEOUT_MS),
      ),
    ]);
    if (result) {
      console.info(
        `web-os safe mode: unregistered ${result.unregistered} service worker(s), deleted ${result.cachesDeleted} cache(s); user data untouched`,
      );
      (window as unknown as { __webosSafeMode?: SafeModeCleanupResult }).__webosSafeMode =
        result;
    } else {
      console.warn("web-os safe mode: cleanup timed out; continuing startup");
    }
  } catch {
    /* cleanup must never block startup */
  }
  // Strip ?safe (keep every other parameter and the hash) so a
  // reload is a plain normal boot.
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete("safe");
    window.history.replaceState(null, "", url.toString());
  } catch {
    /* ignore */
  }
  return true;
}
