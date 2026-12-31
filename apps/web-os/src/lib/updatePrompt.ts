import { useEffect, useState } from "react";
import { runningBuildId, type AppManifest } from "./appUpdates";
import { withBase } from "./base";
import {
  bgDownloadStatus,
  checkCacheMissing,
  downloadBuildInBackground,
  downloadedBuildId,
} from "./bgDownload";

/**
 * Automatic background fetch of OS updates (2026-11-26, W2 —
 * replaces the "back online — download in the background?" prompt).
 *
 * The user's rule: updates are fetched automatically in the
 * background while online, applied automatically, and take effect
 * on restart ("再起動すると反映します"). There is no confirmation
 * step anymore. Evaluation runs:
 *   - once shortly after startup when the device is online, and
 *   - on every offline → online transition.
 * It starts lib/bgDownload when there is something worth fetching:
 *   - a newer build than the one this page is running, or
 *   - the running build's offline cache has gaps
 *     (≥ CACHE_GAP_THRESHOLD files never fetched).
 * A plain reconnect with nothing to fetch stays silent.
 *
 * Retry (2026-12-01, offline-completeness fix): a failed or
 * incomplete auto-fetch used to end there — on an unstable
 * connection the background download died partway and nothing
 * ever resumed it, so the offline cache stayed holey forever and
 * apps would not open in airplane mode even though the shell
 * did. Now a failed fetch is retried on a timer while the device
 * is online (and evaluation also re-runs when the page becomes
 * visible again), until the cache check proves the build is
 * complete. The Settings app shows the same state and offers the
 * same download as a manual action. Applying follows the
 * existing rules (silent OS update / store auto-manual app
 * updates); the downloaded build lands on the next restart or
 * natural reload.
 */

export interface AutoUpdateFetch {
  buildId: string;
  kind: "new-build" | "cache-gap";
}

/**
 * Automatic whole-build download is OPT-IN since 2026-12-18
 * (owner, fed up: "the first download takes forever" and "a
 * download runs every time I open an app"). The automatic sweep
 * fetched ~400 files / ~18 MB — including heavy bundled libs most
 * sessions never open — and any cache gap re-triggered it. Now:
 * the shell and each app fetch their own code on demand as they
 * are used (the SW caches everything that passes through), and
 * the whole-build sweep happens only when the user turns this on
 * here, or runs it manually from the Store / Settings (those
 * paths are unchanged). A new build still lands through normal
 * use: navigations are network-first and the index only lands
 * together with the assets it references.
 */
const AUTO_DL_KEY = "webos.autoFullDownload.v1";

export function autoFullDownloadEnabled(): boolean {
  try {
    return localStorage.getItem(AUTO_DL_KEY) === "on";
  } catch {
    return false;
  }
}

export function setAutoFullDownloadEnabled(on: boolean): void {
  try {
    if (on) localStorage.setItem(AUTO_DL_KEY, "on");
    else localStorage.removeItem(AUTO_DL_KEY);
  } catch {
    /* ignore */
  }
  // Turning it on should take effect without a reload.
  if (on) void evaluate();
}

const CACHE_GAP_THRESHOLD = 1;

let current: AutoUpdateFetch | null = null;
let dismissedBuildId: string | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const fn of listeners) fn();
}

/** The build currently being auto-fetched (or last auto-fetched),
 *  unless the user dismissed its indicator. */
export function useAutoUpdateFetch(): AutoUpdateFetch | null {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const fn = () => setVersion((v) => v + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  if (current && dismissedBuildId === current.buildId) return null;
  return current;
}

/** Hide the progress pill for this build (the download continues). */
export function dismissAutoUpdateFetch(): void {
  if (!current) return;
  dismissedBuildId = current.buildId;
  emit();
}

let started = false;
let wasOffline = false;
let evaluating = false;
/**
 * Builds this session already tried to auto-fetch. An entry is
 * removed again when its download ends in error, so the retry
 * timer can take another pass at it.
 *
 * SUPERSEDED in part (2026-12-18): the automatic whole-build
 * fetch is now opt-in (default OFF — see autoFullDownloadEnabled
 * below). Evaluation still runs on the same triggers, but with
 * the preference off it starts nothing; on-demand fetching as
 * apps are used covers normal operation.
 */
const attempted = new Set<string>();

let retryTimer: number | null = null;

/** Re-run evaluation shortly; used after any incomplete outcome. */
function scheduleRetry(): void {
  if (retryTimer !== null || typeof window === "undefined") return;
  retryTimer = window.setTimeout(() => {
    retryTimer = null;
    if (navigator.onLine) void evaluate();
  }, 60000);
}

export function initUpdatePrompt(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  wasOffline = !navigator.onLine;
  window.addEventListener("offline", () => {
    wasOffline = true;
  });
  window.addEventListener("online", () => {
    if (!wasOffline) return;
    wasOffline = false;
    void evaluate();
  });
  // Startup pass: online at boot means updates are fetched without
  // waiting for a reconnect. Delayed a few seconds so it never
  // competes with the boot itself (lib/appUpdates polls on its own
  // schedule too).
  if (navigator.onLine) {
    window.setTimeout(() => void evaluate(), 5000);
  }
  // Coming back to the OS (tab visible again) is another natural
  // moment to close any remaining cache gaps.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && navigator.onLine) {
      void evaluate();
    }
  });
  // The SW reports a (near-)empty shell cache on activate
  // (offline-boot fix §7-2): re-evaluate right away so the gap
  // check above can start the repair download.
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (e) => {
      if (e.data && e.data.type === "webos:cache-empty") void evaluate();
    });
  }
}

async function evaluate(): Promise<void> {
  if (evaluating) return;
  evaluating = true;
  try {
    let manifest: AppManifest | null = null;
    try {
      // Cache-busting query: this is a one-shot decision fetch, and
      // an intermediary cache serving the previous build's manifest
      // would misclassify the fetch (measured in verification). The
      // regular poll in lib/appUpdates needs no bust — it repeats
      // every few minutes and self-corrects.
      const res = await fetch(`${withBase("/app-manifest.json")}?dlcheck=${Date.now()}`, { cache: "no-store" });
      if (res.ok) manifest = (await res.json()) as AppManifest;
    } catch {
      // Still effectively offline — stay silent, but look again
      // later in case the connection settles.
      scheduleRetry();
      return;
    }
    if (!manifest || typeof manifest.buildId !== "string") return;

    // Cache-gap repair runs FIRST (offline-boot fix, 2026-11-27 —
    // see web-os-offline-diag-20261127.md §7-1). The downloaded
    // flag used to short-circuit here: once a build had been
    // fetched completely, evaluate() returned before ever looking
    // at the cache, so a cache later pruned / evicted by the
    // browser was never repaired and offline boot died for good.
    // A "complete" flag with a holey cache is not complete. The
    // check is scoped to builds that claim completeness — the
    // running build, or one whose download flag is set; a brand
    // new build keeps the plain new-build path below.
    const running = runningBuildId();
    const flagMatches = downloadedBuildId() === manifest.buildId;
    const files = manifest.files ?? [];
    // The gap check runs on the bulk set (no index.html): the
    // index is stored under "/" and the LKG key, never under its
    // own path, so including it reported a permanent 1-file gap
    // and re-ran the whole sweep every session (2026-12-18; the
    // SW cache-check now aliases it too — belt and braces).
    const bulkFiles = files.filter((f) => f !== "index.html");
    if (
      bulkFiles.length > 0 &&
      !attempted.has(manifest.buildId) &&
      (flagMatches || !running || manifest.buildId === running)
    ) {
      const missing = await checkCacheMissing(bulkFiles);
      if (missing && missing.length >= CACHE_GAP_THRESHOLD) {
        startAutoFetch(manifest, "cache-gap");
        return;
      }
      if (missing === null) {
        // The check itself was unavailable (typically: no
        // controlling service worker yet on a first visit). A
        // later pass can decide — the cache-empty SW message and
        // the retry timer both re-run evaluation.
        scheduleRetry();
      }
    }
    if (flagMatches) return;
    if (attempted.has(manifest.buildId)) return;

    if (running && manifest.buildId !== running) {
      startAutoFetch(manifest, "new-build");
      return;
    }
  } finally {
    evaluating = false;
  }
}

function startAutoFetch(manifest: AppManifest, kind: AutoUpdateFetch["kind"]): void {
  // Automatic whole-build downloads are opt-in (2026-12-18, see
  // autoFullDownloadEnabled). Manual downloads from the Store /
  // Settings call lib/bgDownload directly and never pass through
  // here, so they are unaffected.
  if (!autoFullDownloadEnabled()) return;
  attempted.add(manifest.buildId);
  current = { buildId: manifest.buildId, kind };
  dismissedBuildId = null;
  emit();
  void downloadBuildInBackground(manifest, { idle: true, notifyOnComplete: false }).then(() => {
    // An incomplete run (unstable connection, completeness gate
    // failed) is not the end: un-mark the build and let the retry
    // timer take another pass while the device stays online.
    if (bgDownloadStatus() === "error") {
      attempted.delete(manifest.buildId);
      scheduleRetry();
    }
  });
}
