import { useEffect, useState, type ComponentType } from "react";
import {
  DYNAMIC_APPS,
  appVersion,
  compareVersions,
} from "../apps/appVersions";
import { conciseWhatsNew, simplifyWhatsNew, type WhatsNew } from "../apps/whatsnew";
import { IS_MAIN_FLAVOR } from "./flavor";
import {
  installedVersionOf,
  loadInstalledApps,
  setInstalledVersion,
} from "./installedApps";
import { retryLoad } from "./loadRetry";
import { fetchAppManifest } from "./manifestFetch";
import { withBase } from "./base";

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

/**
 * What's New suppression (2026-12-02, owner decisions): a
 * manifest's notes are rewritten before they can reach any
 * surface, on every flavor. Applied both to history read back
 * from localStorage — which can hold detailed notes delivered by
 * builds from before the suppression — and to every freshly
 * polled manifest.
 *
 *  - Public flavors: simplifyWhatsNew replaces the notes with
 *    the generic line, whatever the release.
 *  - Main edition: the CURRENT release keeps its full (already
 *    concise) text, but PAST releases are rewritten from the
 *    WHATS_NEW_PAST table via conciseWhatsNew — the owner's
 *    follow-up instruction was to simplify all past notes too,
 *    and the main edition has no other sanitisation, so without
 *    this its stored history would show pre-rule detailed text
 *    until the entries aged out of the history cap. Because the
 *    in-memory history is what checkOnce persists back, the
 *    stored localStorage copy converges to concise text at the
 *    next new-build intake as well.
 */
function sanitizeWhatsNew(m: AppManifest): AppManifest {
  if (!m.whatsnew) return m;
  if (IS_MAIN_FLAVOR) return { ...m, whatsnew: conciseWhatsNew(m.whatsnew) };
  return { ...m, whatsnew: simplifyWhatsNew(m.whatsnew) };
}

function readHistory(): AppManifest[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed
          .filter(
            (m): m is AppManifest =>
              !!m && typeof m === "object" && typeof (m as AppManifest).buildId === "string",
          )
          .map(sanitizeWhatsNew);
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
 *
 * Dead-pin fallback (2026-12-07): the retention window is finite, and
 * old pack files DO disappear (aged out of the retained builds, or
 * removed with a leaked build). A device whose recorded version —
 * or whose frozen manifest history — resolves to such a deleted file
 * used to fail the open forever: the in-window retry re-imported the
 * same dead URL, and lib/chunkRecovery's one-time reload landed on
 * the same resolution state (measured: TikTok pinned to an old
 * version errored permanently, banner and all). So when the resolved
 * file fails to load, fall back to the newest manifest's pack file,
 * then to the running build's baked pack, and record the version
 * that actually loaded: a pin at a deleted file can never be honored
 * again, and leaving it in place would re-run the dead resolution on
 * every open. A pin whose file still loads is untouched — the
 * fallback only fires on failure.
 */
/* Cache-busted pack imports (app-load-retry2, 2026-12-28).
 *
 * The browser's ES module map remembers a failed dynamic import
 * URL for the life of the document: once `import("/assets/pack-x.js")`
 * rejects (404, transient network error, a bad body parsed once, a
 * 503 while the chunk key was missing), every later import of that
 * SAME URL rejects instantly without touching the network — so both
 * retryLoad's re-attempts and closing/reopening the app could never
 * heal it. After a pack file has failed once, every later import of
 * it appends a unique `?retry=<n>` query: a URL the module map has
 * never seen, which reaches the network (or the SW cache — its
 * shell-cache match uses ignoreSearch, so a copy cached under the
 * plain URL still answers, and a copy cached under a retry query is
 * found by the plain request too).
 *
 * The first attempt of a healthy file stays the plain URL, so the
 * happy path is unchanged (same request, same cache entry). */
const failedPackFiles = new Set<string>();
let packImportSeq = 0;

function packImportUrl(file: string, attempt: number): string {
  const base = withBase(`/${file}`);
  if (attempt <= 1 && !failedPackFiles.has(base)) return base;
  const sep = base.includes("?") ? "&" : "?";
  packImportSeq += 1;
  return `${base}${sep}retry=${packImportSeq}`;
}

export function loadDynamicComponent(appId: string, version: string): Promise<ComponentType> {
  const key = `${appId}@${version}`;
  const cached = componentCache.get(key);
  if (cached) return cached;
  const dyn = DYNAMIC_APPS[appId];
  // load-retry1: the pack import rides the same managed retry as the
  // build-time lazy packs (lib/loadRetry) — a transient chunk failure
  // (uncached chunk + network flap) retries in place with backoff
  // instead of failing the open outright. The inner body already
  // throws on a missing export, so any resolution is a success.
  const promise = retryLoad(async (attempt) => {
    if (!dyn) throw new Error(`not a dynamic app: ${appId}`);
    const candidates: { file: string; version: string }[] = [];
    const manifest = manifestForAppVersion(appId, version);
    const packFile = manifest?.packs[dyn.pack]?.file;
    if (packFile) candidates.push({ file: packFile, version });
    const latest = latestManifest();
    const latestFile = latest?.packs[dyn.pack]?.file;
    const latestVer = latest?.apps[appId]?.version;
    if (latestFile && latestVer && latestFile !== packFile) {
      candidates.push({ file: latestFile, version: latestVer });
    }
    let lastErr: unknown = null;
    for (const cand of candidates) {
      const base = withBase(`/${cand.file}`);
      const url = packImportUrl(cand.file, attempt);
      try {
        const mod = (await import(/* @vite-ignore */ url)) as Record<string, unknown>;
        const comp = mod[dyn.exportName] as ComponentType | undefined;
        if (comp) {
          if (cand.version !== version) {
            try {
              setInstalledVersion(appId, cand.version);
            } catch {
              /* bookkeeping only — the load itself already healed */
            }
          }
          return comp;
        }
        lastErr = new Error(`export ${dyn.exportName} missing in ${cand.file}`);
      } catch (err) {
        // This URL's failure is now cached in the module map: all
        // later attempts in this session go through a fresh
        // cache-busted URL (packImportUrl above).
        failedPackFiles.add(base);
        lastErr = err;
      }
    }
    const mod = await bakedPack(dyn.pack);
    const comp = mod[dyn.exportName] as ComponentType | undefined;
    if (!comp) {
      throw lastErr ?? new Error(`export ${dyn.exportName} missing in baked pack ${dyn.pack}`);
    }
    const bakedVer = appVersion(appId);
    if (bakedVer !== version) {
      try {
        setInstalledVersion(appId, bakedVer);
      } catch {
        /* bookkeeping only */
      }
    }
    return comp;
  }, () => true, appId);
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
    // Via lib/manifestFetch: on the main edition the manifest's
    // metadata fields ship encrypted and are opened with the
    // device-held key; an undecryptable manifest resolves null
    // and this cycle is skipped like a failed poll.
    const fetched = await fetchAppManifest();
    if (!fetched) return;
    const manifest = sanitizeWhatsNew(fetched);
    if (history[0]?.buildId !== manifest.buildId) {
      history = [manifest, ...history.filter((m) => m.buildId !== manifest.buildId)].slice(0, HISTORY_CAP);
      try {
        // Persist slimmed (shell audit 2026-11-28): a full manifest
        // is ~27 KB in localStorage, almost all of it the `files`
        // list (271 entries). Only the LATEST manifest's files are
        // ever consumed (bgDownload / updatePrompt work from the
        // newest build, and updatePrompt re-fetches its own copy);
        // older entries are kept for pack resolution and What's New,
        // which need apps/packs/whatsnew only. The in-memory history
        // keeps the full objects for this session.
        const slim = history.map((m, i) => (i === 0 ? m : { ...m, files: undefined }));
        localStorage.setItem(HISTORY_KEY, JSON.stringify(slim));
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

/**
 * One manifest check NOW, for the boot sequence (lib/boot): the
 * regular poll's first run is scheduled a few seconds after startup
 * so it never competes with the first paint, but the boot screen
 * wants the real network/update state as one of its steps. Safe to
 * call any time — checkOnce is the same idempotent poll body.
 */
export function bootManifestCheck(): Promise<void> {
  return checkOnce();
}

let started = false;

export function initAppUpdates(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  window.setTimeout(() => void checkOnce(), 8000);
  // Poll thinned 3 min → 30 min (HAR item 6, 2026-12-17); skipped
  // while hidden or offline (checkOnce itself no-ops offline via
  // its failed fetch, but don't even wake it up).
  window.setInterval(() => {
    if (document.visibilityState === "visible" && navigator.onLine) void checkOnce();
  }, 1800000);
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
  /** Every build merged into this entry (same release label). */
  buildIds?: string[];
}

/**
 * Merge entries that carry the same release label into one,
 * union-ing their notes without repeats (audit 2026-11-27: several
 * same-day builds each restated the whole day's notes, so the same
 * update appeared two or three times in a row). Newest first; the
 * merged entry keeps the newest buildId and remembers all of them
 * in buildIds so dismissal closes the whole group at once.
 */
export function mergeWhatsNewByRelease<T extends { buildId: string; release: string; notes: string[] }>(
  entries: T[],
): T[] {
  const out: T[] = [];
  const byRelease = new Map<string, T>();
  for (const e of entries) {
    const prev = byRelease.get(e.release);
    if (!prev) {
      const copy = { ...e, notes: [...e.notes], buildIds: [e.buildId] };
      byRelease.set(e.release, copy as T);
      out.push(copy as T);
      continue;
    }
    const merged = prev as T & { buildIds: string[] };
    for (const n of e.notes) {
      if (!merged.notes.includes(n)) merged.notes.push(n);
    }
    merged.buildIds.push(e.buildId);
  }
  return out;
}

export function pendingWhatsNew(): WhatsNewEntry[] {
  const out: WhatsNewEntry[] = [];
  for (const m of history) {
    if (!m.whatsnew || dismissed.includes(m.buildId)) continue;
    out.push({ buildId: m.buildId, ...m.whatsnew });
  }
  // Listing rule (2026-12-03): a release whose notes are empty
  // shipped no new OS feature and must not surface as an
  // announcement at all — the store would otherwise render a
  // card with an empty note list for it.
  return mergeWhatsNewByRelease(out).filter((wn) => wn.notes.length > 0);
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
