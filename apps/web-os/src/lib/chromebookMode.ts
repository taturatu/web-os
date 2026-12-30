import { useEffect, useState } from "react";
import { IS_CHROMEOS_FLAVOR } from "./flavor";

/**
 * Chromebook mode (2026-12-02, user request) — a dedicated mode that
 * sits OUTSIDE the seven shell themes (lib/settings ShellTheme).
 *
 * Storage model
 * -------------
 * - The ON/OFF flag lives in its own key, MODE_KEY ("webos.mode.v1"),
 *   outside the settings profile object: it is NOT a field of
 *   OsSettings, so cloud sync (lib/cloudSync, which ships OsSettings
 *   verbatim) never carries it, and flipping it never rewrites the
 *   settings blob. Like every non-"webos.sys." key it is per-user
 *   namespaced by lib/users (physically u/<userId>/webos.mode.v1).
 * - While the mode is ON, the profile stores — settings
 *   ("webos.settings.v1"), installed apps ("webos.installedApps" /
 *   "webos.installedVersions" / "webos.installedApps.defaultsSeen"),
 *   notifications ("webos.notifications"), Dev Studio projects
 *   ("webos.devstudio.projects.v1", the user-made apps), recents
 *   ("webos.recents") and the virtual-desk store ("webos.desks.v1",
 *   wm/WindowManager — desks exist only in this mode) — resolve
 *   their localStorage keys through modeStorageKey(), the ONE place
 *   that decides the active key: the base key gets the CB prefix
 *   ("webos.cb.") in front of it. The normal-mode keys are never
 *   read or written while the mode is on, so leaving the mode shows
 *   the normal profile exactly as it was left.
 * - Toggling the mode reloads the page (Settings does this), so every
 *   module-level cache re-initialises against the other profile.
 *   Nothing migrates or copies data between the two profiles.
 */

/** Dedicated mode flag key — outside the settings profile. */
export const MODE_KEY = "webos.mode.v1";

/* ChromeOS-dedicated flavor: pin the device-level shell-theme
 * mirror (lib/settings SHELL_THEME_MIRROR_KEY, "webos.sys.theme.v1")
 * to "chromeos" at module init. The mirror is normally written by
 * the settings load path only when a stored settings blob exists,
 * so a fresh profile — which is EVERY first boot of this edition —
 * would otherwise leave theme-branded surfaces (store name, browser
 * name) on the fallback branding of another theme. This module is
 * loaded before any branding consumer renders, so the pin lands in
 * time. (The same latent gap exists for a fresh CB profile in the
 * other editions; there it self-heals on the first settings write.) */
if (IS_CHROMEOS_FLAVOR) {
  try {
    localStorage.setItem("webos.sys.theme.v1", "chromeos");
  } catch {
    /* storage unavailable: branding falls back as before */
  }
}

/** Prefix prepended to profile-store keys while the mode is on. */
export const CB_KEY_PREFIX = "webos.cb.";

const EVENT = "webos-mode-changed";

export function isChromebookMode(): boolean {
  // ChromeOS-dedicated flavor (2026-12-09): the mode is the build's
  // identity, not a flag — always on, and setChromebookMode() /
  // setShellTheme()'s mode linkage can never leave it (their reload
  // lands back here). Every consumer of this function (profile key
  // resolution, the settings theme/shellMode invariant, the CB
  // default app set) therefore engages from first boot with no
  // toggle in between.
  if (IS_CHROMEOS_FLAVOR) return true;
  try {
    return localStorage.getItem(MODE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setChromebookMode(on: boolean): void {
  try {
    if (on) localStorage.setItem(MODE_KEY, "1");
    else localStorage.removeItem(MODE_KEY);
  } catch {
    /* storage unavailable — the caller's reload simply keeps the old mode */
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

/**
 * The one key-resolution point for the mode-separated profile stores
 * (settings / installedApps / notify). Pass a store's base key; in
 * Chromebook mode the CB-prefixed key comes back, otherwise the base
 * key itself. The mode flag key itself is never prefixed.
 */
export function modeStorageKey(baseKey: string): string {
  if (baseKey === MODE_KEY || baseKey.startsWith(CB_KEY_PREFIX)) return baseKey;
  return isChromebookMode() ? CB_KEY_PREFIX + baseKey : baseKey;
}

/** Both spellings of a base key (normal + CB), for "storage" event
 *  listeners that must react whichever profile is active. */
export function modeStorageKeys(baseKey: string): string[] {
  return [baseKey, CB_KEY_PREFIX + baseKey];
}

/**
 * Apps preinstalled (first run) in the Chromebook-mode profile:
 * the ChromeOS everyday set. Ids are existing registry ids, except
 * the two apps added together with this mode.
 * - Chrome            -> "browser" (the existing Browser app)
 * - 設定               -> "settings"
 * - ファイル           -> "files"
 * - ギャラリー          -> "photos"
 * - Text              -> "notepad" (treated as the Text equivalent)
 * - 電卓               -> "calculator"
 * - キーボードショートカット -> "keyboardshortcuts" (new)
 * - 使い方・ヒント      -> "explore" (new)
 * - カメラ             -> "camera"
 * - Play ストア        -> "appstore" (the store itself; also pinned
 *   unremovable by lib/installedApps PINNED_APPS)
 * Chrome Canvas ("paint") is deliberately NOT in this set — it stays
 * in the catalogue, installable from the store like any other app.
 * - ChatGPT           -> "chatgpt" (2026-12-08, user request: the
 *   everyday profile has shipped it as a default install since
 *   2026-11-27, but this curated set never included it, so
 *   Chromebook-mode profiles were never offered it. Added on the
 *   same never-offered basis: existing CB profiles receive it once
 *   via the defaultsSeen mechanism, and a later uninstall is
 *   respected like any other default.)
 */
export const CHROMEBOOK_DEFAULT_APP_IDS: string[] = [
  "browser",
  "appstore",
  "settings",
  "files",
  "photos",
  "notepad",
  "calculator",
  "keyboardshortcuts",
  "explore",
  "camera",
  "chatgpt",
  // 2026-12-20: Poki ships preinstalled in the everyday profile
  // (lib/installedApps); offered here too on the same basis.
  "poki",
];

/** Shelf / taskbar pins offered by the Chromebook-mode settings profile. */
export const CHROMEBOOK_PINNED_APP_IDS: string[] = [
  "browser",
  "files",
  "photos",
  "notepad",
  "settings",
  "appstore",
];

/** React hook: the current mode, kept in sync within the tab. */
export function useChromebookMode(): boolean {
  const [on, setOn] = useState<boolean>(() => isChromebookMode());
  useEffect(() => {
    const sync = () => setOn(isChromebookMode());
    const onStorage = (e: StorageEvent) => {
      if (typeof e.key !== "string" || e.key.endsWith(MODE_KEY)) sync();
    };
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return on;
}
