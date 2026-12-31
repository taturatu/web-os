import { useEffect, useState } from "react";
import type { AppManifest } from "./appUpdates";
import { withBase } from "./base";
import { ensureManifestKey } from "./manifestFetch";
import { postNotification } from "./notify";

import { t } from "./i18n";
/**
 * Background download of a whole build (2026-11-26).
 *
 * "Downloading a build" means warming the service worker's offline
 * cache (sw.js offline-cache1) with every file the build serves.
 * The SW stores each 200 as it passes through, so afterwards the
 * build is fully usable offline — and, for a newer build, the next
 * natural reload lands on it instantly. Nothing is applied or
 * reloaded by this module: WHEN the downloaded build takes over
 * follows the existing silent-update rules, and app updates follow
 * the store's auto/manual rules.
 *
 * ATOMIC LANDING (atomic-index1, 2026-11-26): the index is fetched
 * LAST, and only after a cache check proves every other file of the
 * build is present. The previous order (index first) poisoned the
 * shared shell cache: the SW writes a passing index straight back
 * into the cache, so closing/reopening the OS mid-download left a
 * cached NEW index pointing at a main bundle that was never
 * downloaded — offline the boot then 504'd on the bundle and the OS
 * could never open again (diagnosis:
 * web-os-download-corruption-20261126.md). With the index last, an
 * interrupted download leaves the OLD index in place and the old
 * build keeps booting. The completion flag (webos.bgDownloadedBuild)
 * is likewise only set once completeness is verified; an incomplete
 * run ends in status "error" so the prompt/store can offer a retry.
 *
 * Progress is module-level state (like lib/installFlow) so the
 * download keeps running and stays observable across windows.
 */

export interface BgDownloadState {
  status: "idle" | "downloading" | "done" | "error";
  buildId: string | null;
  done: number;
  total: number;
}

const DOWNLOADED_KEY = "webos.bgDownloadedBuild";
/** Build the completion notification was last posted for. The
 *  notification fires once per build, not once per download
 *  run: a cache-gap repair of an already-downloaded build used
 *  to re-post the identical "新しいバージョンの準備ができま
 *  した" entry, so the notification centre showed the same
 *  message twice (field report 2026-12-14). */
const NOTIFIED_KEY = "webos.bgDownloadNotifiedBuild";

let state: BgDownloadState = { status: "idle", buildId: null, done: 0, total: 0 };
const listeners = new Set<() => void>();
let inFlight: Promise<void> | null = null;

function emit(): void {
  for (const fn of listeners) fn();
}

/** The build whose files were last fully downloaded on this device. */
export function downloadedBuildId(): string | null {
  try {
    return localStorage.getItem(DOWNLOADED_KEY);
  } catch {
    return null;
  }
}

/**
 * Ask the service worker which of `files` are NOT yet in the offline
 * cache. Resolves null when the check is unavailable (no controlling
 * SW, timeout) — callers must treat null as "unknown", not "complete".
 */
export async function checkCacheMissing(files: string[]): Promise<string[] | null> {
  try {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
    const sw = navigator.serviceWorker.controller;
    if (!sw) return null;
    return await new Promise<string[] | null>((resolve) => {
      const channel = new MessageChannel();
      const timer = window.setTimeout(() => resolve(null), 10000);
      channel.port1.onmessage = (e: MessageEvent) => {
        window.clearTimeout(timer);
        const missing = (e.data as { missing?: unknown })?.missing;
        resolve(Array.isArray(missing) ? (missing as string[]) : null);
      };
      sw.postMessage({ type: "webos:cache-check", urls: files }, [channel.port2]);
    });
  } catch {
    return null;
  }
}

/**
 * Ask the service worker to drop `files` from the offline cache
 * (Wave 10 A5's manual "remove" for offline prep). Resolves true
 * when the SW acknowledged; false when unavailable — callers
 * should treat false as "not removed", never as removed.
 */
export async function evictCacheFiles(files: string[]): Promise<boolean> {
  try {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return false;
    const sw = navigator.serviceWorker.controller;
    if (!sw) return false;
    return await new Promise<boolean>((resolve) => {
      const channel = new MessageChannel();
      const timer = window.setTimeout(() => resolve(false), 10000);
      channel.port1.onmessage = () => {
        window.clearTimeout(timer);
        resolve(true);
      };
      sw.postMessage({ type: "webos:cache-evict", urls: files }, [channel.port2]);
    });
  } catch {
    return false;
  }
}

/**
 * Resolve when the main thread is idle (or the tab is hidden, in
 * which case the download cannot disturb anyone). Used to keep the
 * AUTOMATIC whole-build download out of the first interactive
 * seconds after boot (perf-idle1, 2026-12-17): the sweep fetches
 * ~400 files / ~18 MB and the SW decrypts every chunk as it passes
 * through, which competed with first app opens. Manual downloads
 * (store) skip the wait.
 */
function waitForIdle(maxMs = 15_000): Promise<void> {
  return new Promise((resolve) => {
    if (typeof document !== "undefined" && document.hidden) {
      resolve();
      return;
    }
    const ric = (
      window as unknown as {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      }
    ).requestIdleCallback;
    if (typeof ric === "function") {
      ric(() => resolve(), { timeout: maxMs });
    } else {
      setTimeout(resolve, 3000);
    }
  });
}

export function downloadBuildInBackground(
  manifest: AppManifest,
  opts?: { idle?: boolean; notifyOnComplete?: boolean },
): Promise<void> {
  if (inFlight) return inFlight;
  const files = manifest.files ?? [];
  // index.html is part of `files`, but it must land LAST (see the
  // module comment): it is excluded from the bulk pass and fetched
  // separately once everything else is verified present.
  const bulk = files.filter((f) => f !== "index.html");
  state = { status: "downloading", buildId: manifest.buildId, done: 0, total: bulk.length + 1 };
  emit();
  inFlight = (async () => {
    let done = 0;
    const bump = () => {
      done += 1;
      state = { ...state, done };
      emit();
    };
    const fetchFile = async (file: string): Promise<boolean> => {
      try {
        const res = await fetch(withBase("/" + file));
        // Drain the body so the SW finishes storing the response.
        if (res.ok) {
          await res.arrayBuffer();
          return true;
        }
      } catch {
        /* counted by the caller / caught by the completeness gate */
      }
      return false;
    };
    try {
      // Key first (2026-12-17, HAR item 1): never fetch encrypted
      // chunks before the chunk key has resolved and been mirrored
      // into the SW store. That ordering race produced the boot-time
      // 503s on the layout Main chunks (requested ~2s in, key landed
      // ~7s in) and stalled them until the retry path converged.
      await ensureManifestKey();
      // Fetch ONLY what the cache actually lacks (2026-12-18,
      // owner report: "a download runs every time I open an app").
      // The sweep used to re-fetch every file unconditionally, and
      // for the network-first classes (icons, /uv/, /v86/, epoxy…)
      // each of those fetches went back out to the network even
      // when the file was already stored — so any re-run (gap
      // repair, new session) re-downloaded megabytes of binaries
      // that were already on the device. Ask the SW first and
      // fetch just the gaps; when the check is unavailable, fall
      // back to the full sweep (the completeness gate below still
      // has the final say either way).
      const preMissing = await checkCacheMissing(bulk);
      const wanted = preMissing === null ? bulk : bulk.filter((f) => preMissing.includes(f));
      state = { ...state, total: wanted.length + 1 };
      emit();
      // Two phases (2026-12-17, HAR item 3): the SHELL CLOSURE
      // first — the main bundle (manifest.buildId IS its path), the
      // stylesheets, the layout Main chunks and the pg worker — at
      // low parallelism, so a first boot's initial seconds carry
      // only what the shell needs. Everything else (including the
      // heavy bundled libs libcurl / epoxy / v86, ~7.6MB, which are
      // only used when their app actually runs) follows afterwards:
      // on the automatic path only once the main thread is idle,
      // still at low parallelism.
      const isClosure = (f: string) =>
        f === manifest.buildId ||
        f.endsWith(".css") ||
        /(?:^|\/)(?:AndroidMain|BrowserMain|LinuxMain|OchaMain|ServiceMain|RxPanelHost)-[^/]+\.js$/.test(f) ||
        f.includes("pg-worker");
      const closure = wanted.filter(isClosure);
      const rest = wanted.filter((f) => !isClosure(f));
      let failures = 0;
      const runQueue = async (queue: string[], parallel: number): Promise<void> => {
        const worker = async (): Promise<void> => {
          let file: string | undefined;
          while ((file = queue.shift()) !== undefined) {
            if (!(await fetchFile(file))) failures += 1;
            bump();
          }
        };
        await Promise.all(Array.from({ length: Math.max(1, parallel) }, () => worker()));
      };
      await runQueue([...closure], 2);
      if (rest.length > 0) {
        if (opts?.idle) await waitForIdle(30_000);
        await runQueue([...rest], opts?.idle ? 2 : 3);
      }

      // Completeness gate: the new index may land only when the SW
      // cache provably holds every file of the build. One retry pass
      // over just the gaps, then give up WITHOUT the completion flag
      // (status "error" — the prompt/store offer the retry).
      // Check the BULK set only: index.html is deliberately not in
      // the cache yet (it lands last, below), so checking `files`
      // always reported it missing and burned a wasted retry pass
      // (review #7).
      let missing = await checkCacheMissing(bulk);
      if (missing === null) {
        throw new Error("cache completeness could not be verified");
      }
      if (missing.length > 0) {
        for (const file of missing) {
          if (file !== "index.html") await fetchFile(file);
        }
        missing = await checkCacheMissing(bulk);
        if (missing === null || missing.length > 0) {
          throw new Error(
            `build incomplete after retry: ${missing ? missing.length : "?"} file(s) missing` +
              (failures > 0 ? `, ${failures} fetch failure(s)` : ""),
          );
        }
      }

      // Index LAST: this fetch is what lands the new build in the
      // shell cache (the SW writes it back as it passes through).
      // Fetched as "/" — the canonical URL (HAR item 8, 2026-12-17):
      // "/index.html" costs a 308 redirect on Pages, and the SW
      // treats both paths as the index document identically.
      const idx = await fetch(withBase("/"), { cache: "no-store" });
      if (!idx.ok) throw new Error(`index fetch: ${idx.status}`);
      await idx.text();
      bump();
      try {
        localStorage.setItem(DOWNLOADED_KEY, manifest.buildId);
      } catch {
        /* ignore */
      }
      state = { ...state, status: "done" };
      emit();
      let alreadyNotified = false;
      try {
        alreadyNotified = localStorage.getItem(NOTIFIED_KEY) === manifest.buildId;
      } catch {
        /* ignore */
      }
      if (!alreadyNotified) {
        try {
          localStorage.setItem(NOTIFIED_KEY, manifest.buildId);
        } catch {
          /* ignore */
        }
        // Duplicate completion signals (2026-12-18, UX report):
        // the automatic path (lib/updatePrompt) already surfaces
        // the same completion in the AutoUpdatePill, and the two
        // appeared side by side in the toast stack saying nearly
        // the same thing. Auto-started downloads therefore skip
        // this toast (the pill is their completion signal); the
        // flag above is still recorded so a later manual pass
        // does not re-post it either.
        if (opts?.notifyOnComplete !== false) {
          postNotification(
            t("システム"),
            t("ダウンロードが完了しました"),
            t("新しいバージョンの準備ができました。再起動すると反映します。"),
          );
        }
      }
    } catch {
      state = { ...state, status: "error" };
      emit();
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** Non-hook read of the current state (for lib/updatePrompt). */
export function bgDownloadStatus(): BgDownloadState["status"] {
  return state.status;
}

export function useBgDownload(): BgDownloadState {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const fn = () => setVersion((v) => v + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return state;
}
