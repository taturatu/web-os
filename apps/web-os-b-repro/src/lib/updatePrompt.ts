import { useEffect, useState } from "react";
import { runningBuildId, type AppManifest } from "./appUpdates";
import {
  bgDownloadStatus,
  checkCacheMissing,
  downloadBuildInBackground,
  downloadedBuildId,
} from "./bgDownload";

/**
 * "Back online — download in the background?" prompt (2026-11-26).
 *
 * Fires ONLY on an offline → online transition, and ONLY when there
 * is something worth downloading:
 *   - a newer build than the one this page is running, or
 *   - the running build's offline cache has notable gaps
 *     (≥ CACHE_GAP_THRESHOLD files of the build never fetched).
 * A plain reconnect with nothing to fetch stays silent. Declining
 * is remembered per build for the rest of the session (sessionStorage)
 * so reconnect flapping cannot nag; the App Store always offers the
 * same download manually. Accepting starts lib/bgDownload — the
 * session is never interrupted, and when the downloaded build takes
 * over follows the silent-update rules as usual.
 */

export interface UpdatePrompt {
  buildId: string;
  kind: "new-build" | "cache-gap";
  manifest: AppManifest;
  accepted: boolean;
}

const DECLINED_PREFIX = "webos.bgPromptDeclined.";
const CACHE_GAP_THRESHOLD = 5;

let current: UpdatePrompt | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const fn of listeners) fn();
}

export function useUpdatePrompt(): UpdatePrompt | null {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const fn = () => setVersion((v) => v + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return current;
}

/** "はい" — start the background download; the prompt stays up as a
 *  progress card until the user closes it. Also serves as the retry
 *  path after a failed attempt. */
export function acceptUpdatePrompt(): void {
  if (!current) return;
  if (current.accepted && bgDownloadStatus() !== "error") return;
  current = { ...current, accepted: true };
  emit();
  void downloadBuildInBackground(current.manifest);
}

/** Close the prompt. Closing an un-accepted prompt counts as
 *  "いいえ" and silences it for this build for the session. */
export function closeUpdatePrompt(): void {
  if (!current) return;
  if (!current.accepted) {
    try {
      sessionStorage.setItem(DECLINED_PREFIX + current.buildId, "1");
    } catch {
      /* ignore */
    }
  }
  current = null;
  emit();
}

let started = false;
let wasOffline = false;
let evaluating = false;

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
}

async function evaluate(): Promise<void> {
  if (evaluating || current) return;
  evaluating = true;
  try {
    let manifest: AppManifest | null = null;
    try {
      // Cache-busting query: this is a one-shot decision fetch, and
      // an intermediary cache serving the previous build's manifest
      // would misclassify the prompt (measured in verification).
      // The regular poll in lib/appUpdates needs no bust — it
      // repeats every few minutes and self-corrects.
      const res = await fetch(`/app-manifest.json?dlcheck=${Date.now()}`, { cache: "no-store" });
      if (res.ok) manifest = (await res.json()) as AppManifest;
    } catch {
      return; // still effectively offline — stay silent
    }
    if (!manifest || typeof manifest.buildId !== "string") return;
    try {
      if (sessionStorage.getItem(DECLINED_PREFIX + manifest.buildId)) return;
    } catch {
      /* ignore */
    }
    if (downloadedBuildId() === manifest.buildId) return;

    const running = runningBuildId();
    if (running && manifest.buildId !== running) {
      current = { buildId: manifest.buildId, kind: "new-build", manifest, accepted: false };
      emit();
      return;
    }
    // Same build as the server: worth prompting only if the offline
    // cache has real gaps (files this device never fetched).
    const files = manifest.files ?? [];
    if (files.length > 0) {
      const missing = await checkCacheMissing(files);
      if (missing && missing.length >= CACHE_GAP_THRESHOLD) {
        current = { buildId: manifest.buildId, kind: "cache-gap", manifest, accepted: false };
        emit();
      }
    }
  } finally {
    evaluating = false;
  }
}
