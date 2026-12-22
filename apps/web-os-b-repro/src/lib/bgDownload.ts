import { useEffect, useState } from "react";
import type { AppManifest } from "./appUpdates";
import { postNotification } from "./notify";

/**
 * Background download of a whole build (2026-11-26).
 *
 * "Downloading a build" means warming the service worker's offline
 * cache (sw.js offline-cache1) with every file the build serves:
 * fetch the fresh index.html, then every entry of the manifest's
 * `files` list. The SW stores each 200 as it passes through, so
 * afterwards the build is fully usable offline — and, for a newer
 * build, the next natural reload lands on it instantly. Nothing is
 * applied or reloaded by this module: WHEN the downloaded build
 * takes over follows the existing silent-update rules, and app
 * updates follow the store's auto/manual rules.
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

export function downloadBuildInBackground(manifest: AppManifest): Promise<void> {
  if (inFlight) return inFlight;
  const files = manifest.files ?? [];
  state = { status: "downloading", buildId: manifest.buildId, done: 0, total: files.length + 1 };
  emit();
  inFlight = (async () => {
    let done = 0;
    const bump = () => {
      done += 1;
      state = { ...state, done };
      emit();
    };
    try {
      // Fresh index first; the SW writes it back into the offline
      // cache, so the downloaded build can boot with no network.
      const idx = await fetch("/index.html", { cache: "no-store" });
      if (!idx.ok) throw new Error(`index fetch: ${idx.status}`);
      await idx.text();
      bump();
      const queue = [...files];
      const worker = async (): Promise<void> => {
        let file: string | undefined;
        while ((file = queue.shift()) !== undefined) {
          try {
            const res = await fetch("/" + file);
            // Drain the body so the SW finishes storing the response.
            if (res.ok) await res.arrayBuffer();
          } catch {
            /* one bad file must not sink the batch — a later
               cache-check can offer to fill the gap again */
          }
          bump();
        }
      };
      await Promise.all(Array.from({ length: 4 }, () => worker()));
      try {
        localStorage.setItem(DOWNLOADED_KEY, manifest.buildId);
      } catch {
        /* ignore */
      }
      state = { ...state, status: "done" };
      emit();
      postNotification(
        "システム",
        "ダウンロードが完了しました",
        "新しいバージョンの準備ができました。次回起動した時に当たります。",
      );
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
