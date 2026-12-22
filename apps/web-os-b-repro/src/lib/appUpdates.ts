import { useEffect, useState, type ComponentType } from "react";
import {
  DYNAMIC_APPS,
  appVersion,
  compareVersions,
} from "../apps/appVersions";
import type { WhatsNew } from "../apps/whatsnew";
import {
  installedVersionOf,
  loadInstalledApps,
  setInstalledVersion,
} from "./installedApps";

/**
 * App updates + silent OS updates (2026-11-26).
 *
 * The build publishes /app-manifest.json (see vite.config.ts): the
 * build id, every app's version, the chunk file of each dynamic pack
 * per build, and the What's New notes. This module polls it on the
 * same cadence as lib/swUpdate (which keeps the service worker fresh
 * in the background). NOTHING here ever prompts a reload:
 *
 *  - OS build updates land silently; the next natural reload or app
 *    reopen picks the new build up. The old UpdateToast is gone.
 *  - App updates are per-app. Each app is "auto" (default) or
 *    "manual" (stored on-device). When a newer app version appears
 *    in the manifest:
 *      auto   → the recorded version is bumped immediately. Dynamic
 *               apps (DYNAMIC_APPS) load the NEW pack chunk the next
 *               time their window opens — an already-open window keeps
 *               running its current code untouched, so in-progress
 *               work is never yanked away. Non-dynamic apps ride the
 *               silent OS update (effective on the next natural
 *               reload).
 *      manual → the recorded version stays; the App Store shows the
 *               update until the user applies it there (same
 *               download/install flow as a fresh install). Dynamic
 *               apps keep loading their recorded version's chunk —
 *               old chunks stay available because every deployment
 *               retains previous builds' assets (see vite.config.ts).
 *
 * Manifest history (last few builds) is kept in localStorage so the
 * loader can resolve an older version's pack file for manual apps,
 * and so the store can show recent What's New notes.
 */

export interface AppManifest {
  buildId: string;
  builtAt: string;
  apps: Record<string, { version: string }>;
  packs: Record<string, { file: string; imports: string[] }>;
  /** Real measured per-app sizes in bytes (build-time, vite.config.ts).
   *  0 = the app ships inside the OS bundle itself. */
  appSizes?: Record<string, number>;
  /** Every file this build serves (minus decorative images) — the
   *  offline-cache / background-download target list. */
  files?: string[];
  whatsnew?: WhatsNew;
}

/** The build id of the code THIS page is running ("assets/index-*.js",
 *  the same value the build writes as manifest.buildId). */
export function runningBuildId(): string | null {
  if (typeof document === "undefined") return null;
  const el = document.querySelector('script[src*="/assets/index-"]');
  const src = el?.getAttribute("src") || "";
  const m = src.match(/(assets\/index-[^/"]+\.js)/);
  return m ? m[1] : null;
}

/** Measured size of an app in bytes, from the newest known manifest.
 *  undefined until the first manifest poll lands. */
export function appSizeBytes(appId: string): number | undefined {
  return latestManifest()?.appSizes?.[appId];
}

export type UpdateMode = "auto" | "manual";

const HISTORY_KEY = "webos.appManifests";
const MODES_KEY = "webos.appUpdateModes";
const WHATSNEW_DISMISSED_KEY = "webos.whatsnewDismissed";
const HISTORY_CAP = 6;

/* ---------------- persisted state ---------------- */

function readHistory(): AppManifest[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (m): m is AppManifest =>
            !!m && typeof m === "object" && typeof (m as AppManifest).buildId === "string",
        );
      }
    }
  } catch {
    /* ignore */
  }
  return [];
}

function readModes(): Record<string, UpdateMode> {
  try {
    const raw = localStorage.getItem(MODES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object") {
        const out: Record<string, UpdateMode> = {};
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (v === "auto" || v === "manual") out[k] = v;
        }
        return out;
      }
    }
  } catch {
    /* ignore */
  }
  return {};
}

function readDismissed(): string[] {
  try {
    const raw = localStorage.getItem(WHATSNEW_DISMISSED_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === "string");
    }
  } catch {
    /* ignore */
  }
  return [];
}

let history: AppManifest[] = readHistory();
let modes: Record<string, UpdateMode> = readModes();
let dismissed: string[] = readDismissed();

const listeners = new Set<() => void>();
function emit(): void {
  for (const fn of listeners) fn();
}

export function latestManifest(): AppManifest | null {
  return history[0] ?? null;
}

/** The newest known version of an app (polled manifest, else the
 *  version baked into the running build). */
export function latestVersionOf(appId: string): string {
  return latestManifest()?.apps[appId]?.version ?? appVersion(appId);
}

export function updateModeOf(appId: string): UpdateMode {
  return modes[appId] ?? "auto";
}

export function setUpdateMode(appId: string, mode: UpdateMode): void {
  modes = { ...modes, [appId]: mode };
  try {
    localStorage.setItem(MODES_KEY, JSON.stringify(modes));
  } catch {
    /* ignore */
  }
  emit();
  // Switching to auto with an update pending applies it right away.
  if (mode === "auto") applyAutoUpdates();
}

/* ---------------- dynamic app loading ---------------- */

const componentCache = new Map<string, Promise<ComponentType>>();

async function bakedPack(pack: string): Promise<Record<string, unknown>> {
  switch (pack) {
    case "realapps":
      return (await import("../apps/packs/realapps")) as Record<string, unknown>;
    case "money":
      return (await import("../apps/packs/money")) as Record<string, unknown>;
    default:
      throw new Error(`unknown dynamic pack: ${pack}`);
  }
}

function manifestForAppVersion(appId: string, version: string): AppManifest | null {
  for (const m of history) {
    if (m.apps[appId]?.version === version && m.packs[DYNAMIC_APPS[appId]?.pack]) return m;
  }
  return null;
}

/**
 * Load a dynamic app's component at a specific version. Resolution:
 * the manifest that shipped that version names the pack chunk file;
 * old chunk files stay available because deployments retain previous
 * builds' assets. Falls back to the running build's own pack when no
 * manifest covers the version (first run, pruned history).
 */
export function loadDynamicComponent(appId: string, version: string): Promise<ComponentType> {
  const key = `${appId}@${version}`;
  const cached = componentCache.get(key);
  if (cached) return cached;
  const dyn = DYNAMIC_APPS[appId];
  const promise = (async () => {
    if (!dyn) throw new Error(`not a dynamic app: ${appId}`);
    const manifest = manifestForAppVersion(appId, version);
    const packFile = manifest?.packs[dyn.pack]?.file;
    if (packFile) {
      const mod = (await import(/* @vite-ignore */ `/${packFile}`)) as Record<string, unknown>;
      const comp = mod[dyn.exportName] as ComponentType | undefined;
      if (comp) return comp;
      throw new Error(`export ${dyn.exportName} missing in ${packFile}`);
    }
    const mod = await bakedPack(dyn.pack);
    const comp = mod[dyn.exportName] as ComponentType | undefined;
    if (!comp) throw new Error(`export ${dyn.exportName} missing in baked pack ${dyn.pack}`);
    return comp;
  })();
  componentCache.set(key, promise);
  // Don't cache failures forever — a later retry may succeed once the
  // manifest arrives.
  promise.catch(() => {
    if (componentCache.get(key) === promise) componentCache.delete(key);
  });
  return promise;
}

/* ---------------- update application ---------------- */

function applyAutoUpdates(): void {
  const manifest = latestManifest();
  if (!manifest) return;
  for (const appId of loadInstalledApps()) {
    const latest = manifest.apps[appId]?.version;
    if (!latest) continue;
    if (updateModeOf(appId) !== "auto") continue;
    if (compareVersions(latest, installedVersionOf(appId)) > 0) {
      setInstalledVersion(appId, latest);
      // Warm the loader cache so the next open is instant and new.
      if (DYNAMIC_APPS[appId]) {
        void loadDynamicComponent(appId, latest).catch(() => {
          /* prefetch only — errors resurface on open */
        });
      }
    }
  }
}

async function checkOnce(): Promise<void> {
  try {
    const res = await fetch("/app-manifest.json", { cache: "no-store" });
    if (!res.ok) return;
    const manifest = (await res.json()) as AppManifest;
    if (!manifest || typeof manifest.buildId !== "string") return;
    if (history[0]?.buildId !== manifest.buildId) {
      history = [manifest, ...history.filter((m) => m.buildId !== manifest.buildId)].slice(0, HISTORY_CAP);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
      } catch {
        /* ignore */
      }
      emit();
    }
    applyAutoUpdates();
    checkLandedWhatsNew();
    scheduleLandedRetry();
  } catch {
    /* offline — next tick retries */
  }
}

let started = false;

export function initAppUpdates(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  window.setTimeout(() => void checkOnce(), 8000);
  window.setInterval(() => {
    if (document.visibilityState === "visible") void checkOnce();
  }, 180000);
  let lastVisCheck = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    const now = Date.now();
    if (now - lastVisCheck < 30000) return;
    lastVisCheck = now;
    void checkOnce();
  });
}

/* ---------------- What's New: landed-build auto-open ----------------
 *
 * The store section alone was easy to miss, so a build that LANDS
 * (the running build differs from the build that was live at the
 * previous startup) opens the What's New window once, full-size.
 * This is a post-update showcase, NOT a reload prompt: the update
 * has already applied silently by the time it opens. Closing the
 * window never reopens it for that build — the build is recorded
 * in webos.whatsnewAutoOpened the moment the window opens, however
 * it is closed afterwards. First-ever runs (no recorded previous
 * build) never auto-open: the setup wizard owns that moment.
 */

const LANDED_KEY = "webos.lastLandedBuild";
const AUTOOPENED_KEY = "webos.whatsnewAutoOpened";

const landedListeners = new Set<(buildId: string) => void>();
let landedChecked = false;
/** Set when the landed event fires. The first manifest check can
 *  complete before the desktop (and its subscriber) has mounted —
 *  the boot splash alone runs ~10 s — so late subscribers are
 *  handed the event immediately instead of losing it. */
let landedBuildId: string | null = null;

export function onWhatsNewLanded(fn: (buildId: string) => void): () => void {
  landedListeners.add(fn);
  if (landedBuildId) {
    const buildId = landedBuildId;
    queueMicrotask(() => {
      if (landedListeners.has(fn)) fn(buildId);
    });
  }
  return () => {
    landedListeners.delete(fn);
  };
}

function readAutoOpened(): string[] {
  try {
    const raw = localStorage.getItem(AUTOOPENED_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === "string");
    }
  } catch {
    /* ignore */
  }
  return [];
}

export function markWhatsNewAutoOpened(buildId: string): void {
  const list = readAutoOpened();
  if (list.includes(buildId)) return;
  try {
    localStorage.setItem(AUTOOPENED_KEY, JSON.stringify([...list, buildId].slice(-12)));
  } catch {
    /* ignore */
  }
}

function checkLandedWhatsNew(): void {
  if (landedChecked) return;
  const running = runningBuildId();
  if (!running) return; // bundle not identifiable yet — retry next tick
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(LANDED_KEY);
  } catch {
    /* ignore */
  }
  if (stored === running) {
    landedChecked = true;
    return;
  }
  // The decision needs the RUNNING build's own manifest in history
  // (its What's New entry). A stale manifest served by an
  // intermediary cache can leave history behind the running build
  // on the first poll — measured in production verification, where
  // the first fetch returned the previous build's manifest and the
  // check concluded "no entry" forever. In that case stay unchecked
  // and let a later poll retry (checkOnce schedules a few extras).
  if (!history.some((m) => m.buildId === running)) return;
  landedChecked = true;
  try {
    localStorage.setItem(LANDED_KEY, running);
  } catch {
    /* ignore */
  }
  if (!stored) return; // first run ever with this feature — stay silent
  const entry = pendingWhatsNew().find((e) => e.buildId === running);
  if (!entry) return;
  if (readAutoOpened().includes(running)) return;
  landedBuildId = running;
  for (const fn of landedListeners) fn(running);
}

let landedRetryScheduled = false;
let landedRetryCount = 0;

/** While the landed check is unresolved (see above), poll a few
 *  extra times on a short cadence instead of waiting for the
 *  regular 3-minute interval. */
function scheduleLandedRetry(): void {
  if (landedChecked || landedRetryScheduled || landedRetryCount >= 6) return;
  landedRetryScheduled = true;
  window.setTimeout(() => {
    landedRetryScheduled = false;
    landedRetryCount += 1;
    void checkOnce();
  }, 25000);
}

/* ---------------- What's New ---------------- */

export interface WhatsNewEntry extends WhatsNew {
  buildId: string;
}

export function pendingWhatsNew(): WhatsNewEntry[] {
  const out: WhatsNewEntry[] = [];
  for (const m of history) {
    if (!m.whatsnew || dismissed.includes(m.buildId)) continue;
    out.push({ buildId: m.buildId, ...m.whatsnew });
  }
  return out;
}

export function dismissWhatsNew(buildId: string): void {
  if (dismissed.includes(buildId)) return;
  dismissed = [...dismissed, buildId].slice(-12);
  try {
    localStorage.setItem(WHATSNEW_DISMISSED_KEY, JSON.stringify(dismissed));
  } catch {
    /* ignore */
  }
  emit();
}

/* ---------------- React hook ---------------- */

export interface AppUpdatesSnapshot {
  manifest: AppManifest | null;
  history: AppManifest[];
  modes: Record<string, UpdateMode>;
  whatsNew: WhatsNewEntry[];
  latestVersionOf: (appId: string) => string;
  modeOf: (appId: string) => UpdateMode;
  setMode: (appId: string, mode: UpdateMode) => void;
  dismissWhatsNew: (buildId: string) => void;
  appSizeOf: (appId: string) => number | undefined;
  runningBuildId: () => string | null;
}

export function useAppUpdates(): AppUpdatesSnapshot {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const fn = () => setVersion((v) => v + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return {
    manifest: latestManifest(),
    history,
    modes,
    whatsNew: pendingWhatsNew(),
    latestVersionOf,
    modeOf: updateModeOf,
    setMode: setUpdateMode,
    dismissWhatsNew,
    appSizeOf: appSizeBytes,
    runningBuildId,
  };
}
