import { useEffect, useState } from "react";
import { namespacedKey } from "./users";

// OS-wide settings shared between the Settings app, Desktop and Taskbar.
// Storage: localStorage. Propagation: a window CustomEvent plus the
// cross-tab "storage" event, consumed through useOsSettings().

export interface WallpaperPreset {
  id: string;
  name: string;
  /** Tailwind gradient classes (literal strings so Tailwind keeps them). */
  className: string;
  glowA: string;
  glowB: string;
}

export const WALLPAPERS: WallpaperPreset[] = [
  {
    id: "midnight",
    name: "Midnight (既定)",
    className: "bg-gradient-to-br from-indigo-950 via-slate-900 to-sky-900",
    glowA: "bg-sky-500/20",
    glowB: "bg-fuchsia-500/10",
  },
  {
    id: "sunset",
    name: "Sunset",
    className: "bg-gradient-to-br from-rose-950 via-orange-900 to-amber-700",
    glowA: "bg-orange-400/25",
    glowB: "bg-pink-500/15",
  },
  {
    id: "forest",
    name: "Forest",
    className: "bg-gradient-to-br from-emerald-950 via-teal-900 to-green-800",
    glowA: "bg-emerald-400/20",
    glowB: "bg-lime-500/10",
  },
  {
    id: "sakura",
    name: "Sakura",
    className: "bg-gradient-to-br from-pink-900 via-rose-800 to-fuchsia-900",
    glowA: "bg-pink-300/25",
    glowB: "bg-rose-400/15",
  },
  {
    id: "mono",
    name: "Monochrome",
    className: "bg-gradient-to-br from-neutral-900 via-zinc-800 to-neutral-950",
    glowA: "bg-white/10",
    glowB: "bg-white/5",
  },
  {
    id: "ocean",
    name: "Deep Ocean",
    className: "bg-gradient-to-br from-blue-950 via-cyan-900 to-teal-950",
    glowA: "bg-cyan-400/20",
    glowB: "bg-blue-500/15",
  },
];

export type ShellMode = "desktop" | "phone";

export interface OsSettings {
  wallpaperId: string;
  /** Custom wallpaper image (data URL) from the 壁紙スタジオ app; wins over wallpaperId. */
  wallpaperImage?: string;
  accent: string;
  clock24h: boolean;
  showSeconds: boolean;
  /** Warm night-light overlay across the whole OS. */
  nightLight: boolean;
  /**
   * Shell layout: "desktop" = Windows 10 style taskbar/Start/windows,
   * "phone" = smartphone style home grid + dock + full-screen apps.
   * Persisted like every other setting, so the choice survives reloads
   * (and is per-user via the namespaced settings key).
   */
  shellMode: ShellMode;
  /** App ids pinned to the taskbar and shown as Start-menu tiles (Win10 style). */
  pinnedApps: string[];
}

/** Default taskbar pins / Start tiles: the everyday basics. */
export const DEFAULT_PINNED_APPS: string[] = [
  "browser",
  "files",
  "terminal",
  "linux",
  "settings",
  "appstore",
];

export const DEFAULT_SETTINGS: OsSettings = {
  wallpaperId: "midnight",
  accent: "#0284c7",
  clock24h: true,
  showSeconds: true,
  nightLight: false,
  shellMode: "desktop",
  pinnedApps: DEFAULT_PINNED_APPS,
};

const KEY = "webos.settings.v1";
const EVENT = "webos-settings-changed";

function load(): OsSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<OsSettings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

let current: OsSettings = load();

export function getSettings(): OsSettings {
  return current;
}

export function updateSettings(patch: Partial<OsSettings>): void {
  current = { ...current, ...patch };
  // Choosing a preset wallpaper drops any custom wallpaper image.
  if (patch.wallpaperId !== undefined && patch.wallpaperImage === undefined) {
    delete current.wallpaperImage;
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage full/blocked: keep in-memory value */
  }
  window.dispatchEvent(new CustomEvent<OsSettings>(EVENT, { detail: current }));
}

export function wallpaperOf(s: OsSettings): WallpaperPreset {
  return WALLPAPERS.find((w) => w.id === s.wallpaperId) ?? WALLPAPERS[0];
}

export function useOsSettings(): OsSettings {
  const [settings, setSettings] = useState<OsSettings>(() => getSettings());
  useEffect(() => {
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<OsSettings>).detail;
      setSettings(detail ? { ...detail } : load());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === namespacedKey(KEY)) {
        current = load();
        setSettings({ ...current });
      }
    };
    window.addEventListener(EVENT, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EVENT, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return settings;
}

/** Small localStorage-backed state hook used by several apps. */
export function useLocalStorage<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw !== null ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = (next: T | ((prev: T) => T)) => {
    setValue((prev) => {
      const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      try {
        localStorage.setItem(key, JSON.stringify(resolved));
      } catch {
        /* ignore */
      }
      return resolved;
    });
  };
  return [value, set] as const;
}
