import { useEffect, useState } from "react";
import { installApp, installedVersionOf } from "./installedApps";
import { appSizeBytes, latestManifest, loadDynamicComponent } from "./appUpdates";
import { DYNAMIC_APPS } from "../apps/appVersions";
import { APP_PACK } from "../apps/packMap";
import { checkCacheMissing } from "./bgDownload";
import { postNotification } from "./notify";

import { t } from "./i18n";
import { withBase } from "./base";
/**
 * App Store install theatre (2026-11-25): pressing 入手 no longer flips
 * straight to installed. A simulated download runs first (progress bar
 * + size counter, duration scaled by the app's size), then a short
 * "installing" phase, and only then is the app really installed via
 * installApp() — so the existing localStorage state stays the single
 * source of truth and uninstall/reinstall behave exactly as before.
 *
 * The size is REAL (2026-11-26): the build measures every app's chunk
 * bytes into /app-manifest.json (`appSizes`, see vite.config.ts), and
 * the counter shows those measured megabytes. The previous
 * fakeSizeMB() — a hash-derived invention between 4 and 64 MB — is
 * gone; real apps here are a few hundred KB at most, and apps that
 * ship inside the OS bundle report 0 ("OS同梱", progress % only).
 *
 * Installs are refused while offline (2026-11-26): the store disables
 * its buttons, and this guard is the backstop for any other caller —
 * the user gets a notification explaining why nothing happened.
 * Already-installed apps are unaffected and keep working offline.
 *
 * The download is REAL now (2026-12-01 fix): in parallel with the
 * progress theatre, warmAppCode() fetches the app's actual code into
 * the Service Worker offline cache, and the install only completes
 * once the code is provably on the device. Before this fix the
 * install was localStorage bookkeeping only — the code arrived
 * solely via the whole-build background download, so on devices
 * where that download had not finished (unreliable connections,
 * a newer build having replaced the chunk names) a store-installed
 * app failed to open offline with a load error, even though the
 * store had promised 「インストール済みのアプリはそのまま使えます」.
 * If the code cannot be fetched, the install fails honestly with a
 * notification instead of recording an app that cannot open.
 *
 * State lives at module level (not in the store component) so closing
 * and reopening the store window mid-install doesn't corrupt anything:
 * the flow keeps running and completes on its own. Cancelling clears
 * the pending timers and leaves the app uninstalled.
 *
 * `justInstalled` powers the "new app" pop animation on the desktop /
 * phone home screen for a few seconds after an install completes.
 */

export type InstallPhase =
  | { phase: "downloading"; progress: number; sizeMB: number }
  | { phase: "installing"; sizeMB: number };

const states = new Map<string, InstallPhase>();
const timers = new Map<string, number>();
const justInstalledAt = new Map<string, number>();
const listeners = new Set<() => void>();

function emit(): void {
  for (const fn of listeners) fn();
}

/** Real measured size of an app in MB, from the build manifest
 *  (lib/appUpdates). 0 for apps bundled into the OS itself, and 0
 *  until the first manifest poll lands (progress % still shows). */
export function realSizeMB(appId: string): number {
  const bytes = appSizeBytes(appId);
  return bytes === undefined ? 0 : bytes / (1024 * 1024);
}

/**
 * Fetch an app's real code into the offline (Service Worker) cache.
 *
 * - Dynamic apps (lib/appUpdates): run the exact loader the app
 *   window will use, for the version being installed — the resolved
 *   chunk lands in the cache as it is imported.
 * - Pack apps: fetch the pack's file closure (from the latest known
 *   manifest's `packs` record, which the build now emits for every
 *   pack) through the SW, then verify with the same completeness
 *   check the background download uses; one retry pass, then throw.
 * - Shell-bundled apps (no pack): the code ships with the OS shell
 *   itself, which lands atomically — nothing to fetch.
 *
 * If no manifest is known yet (the first poll has not landed), a
 * pack app resolves without fetching: the whole-build background
 * download covers every pack while the device is online. Throws
 * only when the code provably did not land in the cache.
 */
export async function warmAppCode(appId: string, targetVersion?: string): Promise<void> {
  if (DYNAMIC_APPS[appId]) {
    await loadDynamicComponent(appId, targetVersion ?? installedVersionOf(appId));
    return;
  }
  const pack = APP_PACK[appId];
  if (!pack) return;
  const rec = latestManifest()?.packs?.[pack];
  if (!rec) return;
  const files = [rec.file, ...rec.imports];
  const fetchFiles = async (list: string[]): Promise<number> => {
    let failures = 0;
    let idx = 0;
    const worker = async () => {
      while (idx < list.length) {
        const file = list[idx++];
        try {
          const res = await fetch(withBase("/" + file), { credentials: "same-origin" });
          if (!res.ok) {
            failures++;
            continue;
          }
          await res.blob();
        } catch {
          failures++;
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    return failures;
  };
  let failures = await fetchFiles(files);
  let missing = await checkCacheMissing(files).catch(() => null);
  if (missing && missing.length > 0) {
    failures = await fetchFiles(missing);
    missing = await checkCacheMissing(files).catch(() => null);
  }
  if (missing && missing.length > 0) {
    throw new Error(`offline warm incomplete for ${appId}: ${missing.length} file(s) missing`);
  }
  if (failures > 0 && !missing) {
    // Cache state unverifiable (no SW controller yet): if fetches
    // failed outright, do not promise an offline-ready app.
    throw new Error(`offline warm fetch failed for ${appId}`);
  }
}

/** Flag an app as just-installed so the desktop / phone home screen
 *  plays its "new app" pop. Used by the single-install completion
 *  below and by lib/bulkDownload, whose installs finish through the
 *  same installApp() call and should feel identical. */
export function markJustInstalled(appId: string): void {
  justInstalledAt.set(appId, Date.now());
  emit();
  window.setTimeout(() => {
    justInstalledAt.delete(appId);
    emit();
  }, 4500);
}

function clearTimer(appId: string): void {
  const t = timers.get(appId);
  if (t !== undefined) window.clearTimeout(t);
  timers.delete(appId);
}

export function startInstall(appId: string, targetVersion?: string): void {
  if (states.has(appId)) return; // already in flight — ignore extra taps
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    postNotification(
      "App Store",
      t("オフラインではインストールできません"),
      t("インターネットに接続してから、もう一度お試しください。"),
    );
    return;
  }
  const sizeMB = realSizeMB(appId);
  const duration = Math.min(5000, 1200 + sizeMB * 1200);
  const startedAt = performance.now();
  let last = 0;
  states.set(appId, { phase: "downloading", progress: 0, sizeMB });
  emit();

  // The real code download runs in parallel with the progress
  // theatre; the install completes only once both are done.
  let warmFailed = false;
  const warm = warmAppCode(appId, targetVersion).catch(() => {
    warmFailed = true;
  });

  const tick = () => {
    const frac = Math.min(1, (performance.now() - startedAt) / duration);
    // Ease-out with a hint of unevenness, monotonic so the bar never
    // jumps backwards.
    const eased = 1 - Math.pow(1 - frac, 2.1);
    const jitter = frac >= 1 ? 1 : Math.min(0.995, eased * (0.97 + Math.random() * 0.05));
    last = Math.max(last, jitter);
    if (frac >= 1) {
      void warm.then(() => {
        if (!states.has(appId)) return; // cancelled while warming
        if (warmFailed) {
          states.delete(appId);
          postNotification(
            "App Store",
            t("ダウンロードできませんでした"),
            t("通信環境のよいところで、もう一度お試しください。"),
          );
          emit();
          return;
        }
        states.set(appId, { phase: "installing", sizeMB });
        emit();
        timers.set(
          appId,
          window.setTimeout(() => {
            timers.delete(appId);
            states.delete(appId);
            installApp(appId, targetVersion);
            markJustInstalled(appId);
          }, 900),
        );
      });
      return;
    }
    states.set(appId, { phase: "downloading", progress: last, sizeMB });
    emit();
    timers.set(appId, window.setTimeout(tick, 55));
  };
  timers.set(appId, window.setTimeout(tick, 55));
}

export function cancelInstall(appId: string): void {
  clearTimer(appId);
  if (states.delete(appId)) emit();
}

export interface InstallFlowSnapshot {
  states: ReadonlyMap<string, InstallPhase>;
  justInstalled: ReadonlySet<string>;
}

function snapshot(): InstallFlowSnapshot {
  const now = Date.now();
  const fresh = new Set<string>();
  for (const [id, at] of justInstalledAt) {
    if (now - at < 4500) fresh.add(id);
  }
  return { states, justInstalled: fresh };
}

/** React hook: re-renders whenever any install state changes. */
export function useInstallFlow(): InstallFlowSnapshot {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const fn = () => setVersion((v) => v + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return snapshot();
}
