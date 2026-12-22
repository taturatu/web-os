import { useCallback, useEffect, useState } from "react";
import { namespacedKey } from "./users";
import { appVersion, DEFAULT_APP_VERSION } from "../apps/appVersions";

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

/** Preinstalled on first run: the everyday basics + the store itself. */
export const DEFAULT_INSTALLED: string[] = [
  "browser",
  "appstore",
  "linux",
  "files",
  "settings",
  "terminal",
  "notepad",
  "about",
  "ochako",
  "ocha",
  "translate",
  // Webサービス専用アプリの主要どころ（残りはアプリストアから追加）
  "youtube",
  "x",
  "instagram",
  "tiktok",
  "niconico",
  "wikipedia",
  "amazon",
  "yahoo",
];

/** Apps that cannot be removed. */
export const PINNED_APPS: string[] = ["appstore"];

const listeners = new Set<() => void>();

function readDefaultsSeen(): string[] {
  try {
    const raw = localStorage.getItem(DEFAULTS_SEEN_KEY);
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
    const raw = localStorage.getItem(INSTALLED_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        ids = parsed.filter((x): x is string => typeof x === "string");
      }
    }
  } catch {
    /* storage unavailable / corrupt — fall through to defaults */
  }
  if (!ids) ids = [...DEFAULT_INSTALLED];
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
  for (const id of DEFAULT_INSTALLED) {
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
            localStorage.setItem(VERSIONS_KEY, JSON.stringify(versions));
          } catch {
            /* storage unavailable */
          }
        }
      }
    }
  }
  if (changed) {
    try {
      localStorage.setItem(DEFAULTS_SEEN_KEY, JSON.stringify([...seen]));
      localStorage.setItem(INSTALLED_KEY, JSON.stringify(ids));
    } catch {
      /* storage unavailable — in-memory list still applies */
    }
  }
  return ids;
}

function writeInstalled(ids: string[]): void {
  try {
    localStorage.setItem(INSTALLED_KEY, JSON.stringify(ids));
  } catch {
    /* storage unavailable */
  }
  for (const fn of listeners) fn();
}

export function readInstalledVersions(): Record<string, string> {
  try {
    const raw = localStorage.getItem(VERSIONS_KEY);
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
    localStorage.setItem(VERSIONS_KEY, JSON.stringify(versions));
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
  if (!ids.includes(id)) writeInstalled([...ids, id]);
  // Always (re)record the version: for a fresh install it is the
  // current registry version; for a store-applied update it is the
  // target version the caller asked for.
  setInstalledVersion(id, version ?? appVersion(id));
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
      if (e.key === namespacedKey(INSTALLED_KEY) || e.key === namespacedKey(VERSIONS_KEY)) sync();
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
