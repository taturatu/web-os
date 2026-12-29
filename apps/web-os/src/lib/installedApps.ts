import { useCallback, useEffect, useState } from "react";
import { namespacedKey } from "./users";
import { IS_LITE_FLAVOR } from "./flavor";
import {
  CHROMEBOOK_DEFAULT_APP_IDS,
  isChromebookMode,
  modeStorageKey,
  modeStorageKeys,
} from "./chromebookMode";
import { appVersion, DEFAULT_APP_VERSION } from "../apps/appVersions";
import { trackAppDownload } from "./activityAnalytics";

/**
 * App Store install state, persisted in localStorage.
 *
 * Apps ship inside the Web OS bundle, but — like a phone — they only show
 * up on the desktop / Start menu once "installed" from the App Store.
 * The store itself can never be uninstalled (there would be no way back).
 */

export const INSTALLED_KEY = "webos.installedApps";

/**
 * Per-app installed versions (app-store update model, 2026-11-26).
 * An app with no record predates versioning and counts as
 * DEFAULT_APP_VERSION ("1.0") — so when its registry version rises
 * (e.g. a wrapper graduated to a real app at "2.0"), existing users
 * are offered the update in the store.
 */
export const VERSIONS_KEY = "webos.installedVersions";

/**
 * Ids of preinstalled apps that have already been offered to this user.
 * Lets a later release ship a NEW default app to existing users (whose
 * stored install list would otherwise shadow the new defaults forever —
 * "the update only shows up after clearing browser data"), while never
 * resurrecting an app the user deliberately uninstalled: once an id has
 * been offered it is recorded here, and only never-offered ids are added.
 */
export const DEFAULTS_SEEN_KEY = "webos.installedApps.defaultsSeen";

/**
 * Chromebook mode (lib/chromebookMode): the three keys above are
 * BASE keys. Every read/write below resolves the active key through
 * modeStorageKey() — the CB-prefixed spelling while the mode is on —
 * so the CB profile keeps its own install list / versions /
 * defaults-seen set and the normal profile is never touched.
 */
export function installedStorageKey(): string {
  return modeStorageKey(INSTALLED_KEY);
}
export function versionsStorageKey(): string {
  return modeStorageKey(VERSIONS_KEY);
}
export function defaultsSeenStorageKey(): string {
  return modeStorageKey(DEFAULTS_SEEN_KEY);
}

/** The default-install set of the active profile: the Chromebook
 *  set in CB mode, the everyday set otherwise. */
function effectiveDefaults(): string[] {
  return isChromebookMode() ? CHROMEBOOK_DEFAULT_APP_IDS : DEFAULT_INSTALLED;
}

/** Preinstalled on first run: the everyday basics + the store itself. */
const DEFAULT_INSTALLED_ALL: string[] = [
  "browser",
  "appstore",
  "linux",
  "android",
  "files",
  "settings",
  "terminal",
  "notepad",
  "about",
  "feedback",
  // 2026-12-13 (Wave 2.6): the support page ships preinstalled next to
  // feedback so the voluntary support routes are discoverable. Same
  // never-offered basis as the other late defaults.
  "support",
  "ochako",
  "ocha",
  "translate",
  // Webサービス専用アプリの主要どころ（残りはアプリストアから追加）
  "youtube",
  "x",
  "instagram",
  "tiktok",
  // 2026-11-28 (SNS round): Bluesky is a full real app like its
  // SNS siblings above but was missing from the defaults — a
  // fresh desktop never showed it. Added on the same
  // never-offered basis as the other late defaults.
  "bluesky",
  "niconico",
  "wikipedia",
  "amazon",
  "yahoo",
  // 2026-11-27: the user's requested preinstalled game. New defaults
  // reach existing users too (never-offered ids are added once).
  "oonabe",
  // 2026-11-27: the user's requested creator tools — an app
  // development studio and a music creation studio.
  "devstudio",
  "musicstudio",
  // 2026-11-27: ChatGPT (user feedback request; proxy wrapper —
  // the user chose the homepage-through-proxy approach over an
  // API-key app).
  "chatgpt",
  // 2026-12-02 (user request): the wallpaper studio ships
  // preinstalled like the other everyday basics. The defaultsSeen
  // mechanism offers it to existing users exactly once, and an
  // uninstall afterwards is respected like any other default.
  "wallpapers",
  // 2026-12-18 (feature batch A-1): routines ship preinstalled —
  // an OS capability is only useful if people can find it. Same
  // never-offered basis as the other late defaults.
  "routines",
  // 2026-12-20 (user request): Poki (free browser games, proxy
  // wrapper) ships preinstalled. Same never-offered basis as the
  // other late defaults.
  "poki",
  // 2026-12-22 (user request): the dedicated Webプロキシ app
  // ships preinstalled — a proxy entry point only helps if people
  // can find it. Same never-offered basis as the other late
  // defaults.
  "webproxy",
];

/**
 * ChatGPT was not offered as a default install on the Cloudflare-only
 * flavor from 2026-11-27 to 2026-12-08, while the app itself was
 * excluded from that build (see apps/services.ts / apps/registry.ts).
 * The user reversed that call on 2026-12-08, so CF now gets the same
 * defaults as the main build.
 */
export const DEFAULT_INSTALLED: string[] = IS_LITE_FLAVOR
    ? // Lite flavor (2026-11-28): the catalogue-excluded heavy apps
      // (apps/registry.ts LITE_EXCLUDED_IDS) are not offered as
      // default installs either — they are not in the lite build.
      DEFAULT_INSTALLED_ALL.filter(
        (id) => id !== "linux" && id !== "android" && id !== "devstudio" && id !== "musicstudio",
      )
    : DEFAULT_INSTALLED_ALL;

/** Apps that cannot be removed. */
export const PINNED_APPS: string[] = ["appstore"];

const listeners = new Set<() => void>();

function readDefaultsSeen(): string[] {
  try {
    const raw = localStorage.getItem(defaultsSeenStorageKey());
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter((x): x is string => typeof x === "string");
      }
    }
  } catch {
    /* storage unavailable / corrupt — treat as never offered */
  }
  return [];
}

function readInstalled(): string[] {
  let ids: string[] | null = null;
  try {
    const raw = localStorage.getItem(installedStorageKey());
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        ids = parsed.filter((x): x is string => typeof x === "string");
      } else if (parsed && typeof parsed === "object") {
        // Legacy object format (HAR item 11, 2026-12-17): early
        // builds stored installs as a { [appId]: true } map. It
        // used to fall through to the defaults and silently drop
        // the user's installs; migrate it in place instead — the
        // next writeInstalled persists the array form.
        ids = Object.entries(parsed as Record<string, unknown>)
          .filter(([, v]) => Boolean(v))
          .map(([k]) => k);
      }
    }
  } catch {
    /* storage unavailable / corrupt — fall through to defaults */
  }
  if (!ids) ids = [...effectiveDefaults()];
  // The store must always be present, even if storage was hand-edited.
  for (const pinned of PINNED_APPS) {
    if (!ids.includes(pinned)) ids.unshift(pinned);
  }
  // Offer newly-shipped default apps to existing users (see
  // DEFAULTS_SEEN_KEY): append any current default that has never been
  // offered and is not installed, then record all current defaults as
  // offered so an uninstall afterwards is respected.
  const seen = new Set(readDefaultsSeen());
  let changed = false;
  for (const id of effectiveDefaults()) {
    if (!seen.has(id)) {
      seen.add(id);
      changed = true;
      if (!ids.includes(id)) {
        ids.push(id);
        // A newly offered default is a fresh install of the current
        // build — record its current version so it is not immediately
        // flagged as outdated.
        const versions = readInstalledVersions();
        if (!(id in versions)) {
          versions[id] = appVersion(id);
          try {
            localStorage.setItem(versionsStorageKey(), JSON.stringify(versions));
          } catch {
            /* storage unavailable */
          }
        }
      }
    }
  }
  if (changed) {
    try {
      localStorage.setItem(defaultsSeenStorageKey(), JSON.stringify([...seen]));
      localStorage.setItem(installedStorageKey(), JSON.stringify(ids));
    } catch {
      /* storage unavailable — in-memory list still applies */
    }
  }
  return ids;
}

function writeInstalled(ids: string[]): void {
  try {
    localStorage.setItem(installedStorageKey(), JSON.stringify(ids));
  } catch {
    /* storage unavailable */
  }
  for (const fn of listeners) fn();
}

export function readInstalledVersions(): Record<string, string> {
  try {
    const raw = localStorage.getItem(versionsStorageKey());
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (typeof v === "string") out[k] = v;
        }
        return out;
      }
    }
  } catch {
    /* storage unavailable / corrupt — treat as no records */
  }
  return {};
}

function writeInstalledVersions(versions: Record<string, string>): void {
  try {
    localStorage.setItem(versionsStorageKey(), JSON.stringify(versions));
  } catch {
    /* storage unavailable */
  }
  for (const fn of listeners) fn();
}

/** The version of an installed app; unrecorded installs count as the
 *  pre-versioning baseline (see VERSIONS_KEY). */
export function installedVersionOf(id: string): string {
  return readInstalledVersions()[id] ?? DEFAULT_APP_VERSION;
}

/** Record an app's version (used when an update is applied). */
export function setInstalledVersion(id: string, version: string): void {
  const versions = readInstalledVersions();
  if (versions[id] === version) return;
  versions[id] = version;
  writeInstalledVersions(versions);
}

export function loadInstalledApps(): string[] {
  return readInstalled();
}

export function installApp(id: string, version?: string): void {
  const ids = readInstalled();
  const fresh = !ids.includes(id);
  if (fresh) writeInstalled([...ids, id]);
  // Always (re)record the version: for a fresh install it is the
  // current registry version; for a store-applied update it is the
  // target version the caller asked for.
  setInstalledVersion(id, version ?? appVersion(id));
  // Anonymous activity analytics: count a fresh install (app_download).
  if (fresh) trackAppDownload(id);
}

export function uninstallApp(id: string): void {
  if (PINNED_APPS.includes(id)) return;
  writeInstalled(readInstalled().filter((x) => x !== id));
  const versions = readInstalledVersions();
  if (id in versions) {
    delete versions[id];
    writeInstalledVersions(versions);
  }
}

/** React hook: the current installed-id list, kept in sync across components. */
export function useInstalledApps(): {
  installed: string[];
  versions: Record<string, string>;
  isInstalled: (id: string) => boolean;
  installedVersion: (id: string) => string;
  install: (id: string) => void;
  uninstall: (id: string) => void;
} {
  const [installed, setInstalled] = useState<string[]>(() => readInstalled());
  const [versions, setVersions] = useState<Record<string, string>>(() => readInstalledVersions());

  useEffect(() => {
    const sync = () => {
      setInstalled(readInstalled());
      setVersions(readInstalledVersions());
    };
    listeners.add(sync);
    // Cross-tab / cross-window changes.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && [...modeStorageKeys(INSTALLED_KEY), ...modeStorageKeys(VERSIONS_KEY)].some((k) => namespacedKey(k) === e.key)) sync();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const install = useCallback((id: string) => installApp(id), []);
  const uninstall = useCallback((id: string) => uninstallApp(id), []);
  const isInstalled = useCallback((id: string) => installed.includes(id), [installed]);
  const installedVersion = useCallback(
    (id: string) => versions[id] ?? DEFAULT_APP_VERSION,
    [versions],
  );

  return { installed, versions, isInstalled, installedVersion, install, uninstall };
}
