import { useEffect, useState } from "react";
import { installApp } from "./installedApps";
import { appSizeBytes } from "./appUpdates";
import { postNotification } from "./notify";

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
      "オフラインではインストールできません",
      "インターネットに接続してから、もう一度お試しください。",
    );
    return;
  }
  const sizeMB = realSizeMB(appId);
  const duration = Math.min(5000, 1200 + sizeMB * 1200);
  const startedAt = performance.now();
  let last = 0;
  states.set(appId, { phase: "downloading", progress: 0, sizeMB });
  emit();

  const tick = () => {
    const t = Math.min(1, (performance.now() - startedAt) / duration);
    // Ease-out with a hint of unevenness, monotonic so the bar never
    // jumps backwards.
    const eased = 1 - Math.pow(1 - t, 2.1);
    const jitter = t >= 1 ? 1 : Math.min(0.995, eased * (0.97 + Math.random() * 0.05));
    last = Math.max(last, jitter);
    if (t >= 1) {
      states.set(appId, { phase: "installing", sizeMB });
      emit();
      timers.set(
        appId,
        window.setTimeout(() => {
          timers.delete(appId);
          states.delete(appId);
          installApp(appId, targetVersion);
          justInstalledAt.set(appId, Date.now());
          emit();
          window.setTimeout(() => {
            justInstalledAt.delete(appId);
            emit();
          }, 4500);
        }, 900),
      );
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
