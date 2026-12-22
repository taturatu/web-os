import {
  applyThemePack,
  buildThemePack,
  encodeThemePackCode,
  type ThemePack,
} from "./themePack";

/**
 * Named theme presets (Wave 8): the user snapshots their current
 * appearance (wallpaper — preset, live or custom image — accent,
 * shell theme, sfx / night light / clock switches, i.e. exactly a
 * lib/themePack pack) under a name and switches between snapshots
 * from the 壁紙スタジオ app.
 *
 * Storage: one localStorage key. localStorage is namespaced per
 * user by lib/users' storage patch, so presets are automatically
 * per-user, like every other Web OS key. A custom wallpaper image
 * is only kept when it is small enough to duplicate safely
 * (≤ 400k chars); larger images stay referenced by their preset id
 * fallback instead of blowing the storage quota.
 */

export interface ThemePreset {
  id: string;
  name: string;
  at: number;
  pack: ThemePack;
}

const KEY = "webos.themePresets.v1";
const MAX_PRESETS = 24;
const MAX_STORED_IMAGE_CHARS = 400_000;
export const THEME_PRESETS_EVENT = "webos-theme-presets-changed";

export function loadThemePresets(): ThemePreset[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is ThemePreset =>
        !!p &&
        typeof p === "object" &&
        typeof (p as ThemePreset).id === "string" &&
        typeof (p as ThemePreset).name === "string" &&
        !!(p as ThemePreset).pack &&
        (p as ThemePreset).pack.kind === "webos-theme-pack",
    );
  } catch {
    return [];
  }
}

function save(list: ThemePreset[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full/blocked: the in-memory list still applies */
  }
  window.dispatchEvent(new CustomEvent(THEME_PRESETS_EVENT));
}

/** Snapshot the current appearance as a named preset. */
export function saveThemePreset(name: string): ThemePreset {
  const pack = buildThemePack();
  if (pack.wallpaperImage && pack.wallpaperImage.length > MAX_STORED_IMAGE_CHARS) {
    delete pack.wallpaperImage;
  }
  const preset: ThemePreset = {
    id: `tp-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    name: name.trim() || "Preset",
    at: Date.now(),
    pack,
  };
  save([preset, ...loadThemePresets()].slice(0, MAX_PRESETS));
  return preset;
}

export function deleteThemePreset(id: string): void {
  save(loadThemePresets().filter((p) => p.id !== id));
}

export function applyThemePreset(preset: ThemePreset): void {
  applyThemePack(preset.pack);
}

/** The short share code (Wave 8) for one preset's look. */
export function themePresetCode(preset: ThemePreset): string {
  return encodeThemePackCode(preset.pack);
}

import { useEffect, useState } from "react";

/** Reactive preset list for the wallpaper studio UI. */
export function useThemePresets(): ThemePreset[] {
  const [list, setList] = useState<ThemePreset[]>(() => loadThemePresets());
  useEffect(() => {
    const fn = () => setList(loadThemePresets());
    window.addEventListener(THEME_PRESETS_EVENT, fn);
    window.addEventListener("storage", fn);
    return () => {
      window.removeEventListener(THEME_PRESETS_EVENT, fn);
      window.removeEventListener("storage", fn);
    };
  }, []);
  return list;
}
