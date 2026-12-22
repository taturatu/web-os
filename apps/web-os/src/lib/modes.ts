import { useEffect, useState } from "react";
import {
  getSettings,
  setShellTheme,
  shellThemeOf,
  updateSettings,
  WALLPAPERS,
  type ShellTheme,
} from "./settings";
import { isChromebookMode } from "./chromebookMode";
import { t } from "./i18n";
import "./i18n/wave5";

/**
 * Workspace modes (Wave 5): named ENVIRONMENT presets — a wallpaper,
 * an optional shell theme, an optional accent and a set of apps to
 * open — switched in one action from the quick-settings panel or
 * Spotlight.
 *
 * This is deliberately NOT the virtual-desk machinery in
 * wm/WindowManager (desks partition the open windows; a mode
 * reconfigures the environment itself) and NOT lib/workspaces
 * (GNOME's per-window assignment for the Ubuntu theme). Applying a
 * mode never closes windows and never touches desk assignments.
 *
 * Storage: localStorage `webos.modes.presets.v1` (the editable
 * preset list) and `webos.modes.active.v1` (the last applied
 * preset's id, "" when none). Plain keys per the task spec — the
 * presets are device-level environment choices, like the desks
 * store's base key before modeStorageKey wraps it.
 */

export interface ModePreset {
  id: string;
  name: string;
  /** Emoji shown on the preset's chip / card. */
  icon: string;
  /** WALLPAPERS id; "" keeps the current wallpaper. */
  wallpaperId: string;
  /** Shell theme to switch to; "" keeps the current theme. */
  shellTheme: ShellTheme | "";
  /** Accent hex; "" keeps the current accent. */
  accent: string;
  /** App ids opened (or focused) when the mode is applied. */
  appIds: string[];
}

export const MODES_PRESETS_KEY = "webos.modes.presets.v1";
export const MODES_ACTIVE_KEY = "webos.modes.active.v1";
/** sessionStorage hand-off used when applying a mode reloads the
 *  page (a shell-theme change that enters / leaves Chromebook mode
 *  reloads by design — see settings.setShellTheme). The window
 *  manager consumes it once on mount and opens the apps then. */
export const MODE_PENDING_APPS_KEY = "webos.modes.pendingApps.v1";

export interface ModeAppLaunch {
  appId: string;
  title: string;
  icon: string;
}

export function defaultModePresets(): ModePreset[] {
  return [
    {
      id: "study",
      name: t("勉強"),
      icon: "book-open",
      wallpaperId: "forest",
      shellTheme: "",
      accent: "#059669",
      appIds: ["notepad", "markdown", "pomodoro", "todo", "flashcards"],
    },
    {
      id: "dev",
      name: t("開発"),
      icon: "square-terminal",
      wallpaperId: "midnight",
      shellTheme: "",
      accent: "#7c3aed",
      appIds: ["codeeditor", "terminal", "devstudio", "jsonformatter", "github"],
    },
    {
      id: "fun",
      name: t("エンタメ"),
      icon: "gamepad-2",
      wallpaperId: "sunset",
      shellTheme: "",
      accent: "#db2777",
      appIds: ["music", "photos", "minesweeper", "game2048"],
    },
  ];
}

function isPreset(v: unknown): v is ModePreset {
  if (!v || typeof v !== "object") return false;
  const p = v as Partial<ModePreset>;
  return (
    typeof p.id === "string" &&
    typeof p.name === "string" &&
    typeof p.icon === "string" &&
    typeof p.wallpaperId === "string" &&
    typeof p.accent === "string" &&
    (p.shellTheme === "" || typeof p.shellTheme === "string") &&
    Array.isArray(p.appIds) &&
    p.appIds.every((a) => typeof a === "string")
  );
}

export interface ModesState {
  presets: ModePreset[];
  activeId: string;
}

function loadModesState(): ModesState {
  let presets = defaultModePresets();
  let activeId = "";
  try {
    const raw = localStorage.getItem(MODES_PRESETS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(isPreset);
        if (valid.length > 0) presets = valid;
      }
    }
    activeId = localStorage.getItem(MODES_ACTIVE_KEY) ?? "";
  } catch {
    /* storage unavailable: session-only defaults */
  }
  if (!presets.some((p) => p.id === activeId)) activeId = "";
  return { presets, activeId };
}

let state: ModesState = loadModesState();
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((fn) => fn());
}

function persist(): void {
  try {
    localStorage.setItem(MODES_PRESETS_KEY, JSON.stringify(state.presets));
    localStorage.setItem(MODES_ACTIVE_KEY, state.activeId);
  } catch {
    /* storage unavailable: keep the in-memory state */
  }
}

export function getModesState(): ModesState {
  return state;
}

export function useModes(): ModesState {
  const [snapshot, setSnapshot] = useState(state);
  useEffect(() => {
    const fn = () => setSnapshot(state);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return snapshot;
}

/** Replace one preset (or append it when its id is new). */
export function upsertModePreset(preset: ModePreset): void {
  const idx = state.presets.findIndex((p) => p.id === preset.id);
  const presets =
    idx >= 0
      ? state.presets.map((p) => (p.id === preset.id ? preset : p))
      : [...state.presets, preset];
  state = { ...state, presets };
  persist();
  emit();
}

export function deleteModePreset(id: string): void {
  if (state.presets.length <= 1) return;
  state = {
    presets: state.presets.filter((p) => p.id !== id),
    activeId: state.activeId === id ? "" : state.activeId,
  };
  persist();
  emit();
}

export function resetModePresets(): void {
  state = { presets: defaultModePresets(), activeId: "" };
  persist();
  emit();
}

export function newModeId(): string {
  return `mode-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/**
 * Apply a preset: wallpaper + accent through the normal settings
 * path, the shell theme through setShellTheme (so the Chromebook
 * mode linkage is honoured), then the apps through the caller's
 * launcher. When the theme change reloads the page, the app list
 * is stashed in sessionStorage and the window manager opens the
 * apps after the reload instead.
 */
export function applyMode(
  preset: ModePreset,
  launch: (app: ModeAppLaunch) => void,
  resolveApp: (appId: string) => ModeAppLaunch | null,
): void {
  state = { ...state, activeId: preset.id };
  persist();
  emit();

  const patch: { wallpaperId?: string; accent?: string } = {};
  if (preset.wallpaperId && WALLPAPERS.some((w) => w.id === preset.wallpaperId)) {
    patch.wallpaperId = preset.wallpaperId;
  }
  if (preset.accent) patch.accent = preset.accent;
  if (Object.keys(patch).length > 0) updateSettings(patch);

  const launches = preset.appIds
    .map((id) => resolveApp(id))
    .filter((a): a is ModeAppLaunch => a !== null);

  const targetTheme = preset.shellTheme;
  const themeChanges = !!targetTheme && targetTheme !== shellThemeOf(getSettings());
  if (themeChanges && targetTheme) {
    // setShellTheme reloads exactly when the pick enters or leaves
    // Chromebook mode; mirror that condition to decide whether the
    // launches survive in this page or ride the session hand-off.
    const cb = isChromebookMode();
    const reloads = (targetTheme === "chromeos" && !cb) || (targetTheme !== "chromeos" && cb);
    if (reloads) {
      try {
        sessionStorage.setItem(MODE_PENDING_APPS_KEY, JSON.stringify(launches));
      } catch {
        /* the apps just won't auto-open after the reload */
      }
      setShellTheme(targetTheme);
      return;
    }
    setShellTheme(targetTheme);
  }
  launches.forEach(launch);
}

/** Take (and clear) the post-reload app launches stashed by
 *  applyMode. Called once by the window manager on mount. */
export function takePendingModeApps(): ModeAppLaunch[] {
  try {
    const raw = sessionStorage.getItem(MODE_PENDING_APPS_KEY);
    if (!raw) return [];
    sessionStorage.removeItem(MODE_PENDING_APPS_KEY);
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (a): a is ModeAppLaunch =>
        !!a &&
        typeof a === "object" &&
        typeof (a as ModeAppLaunch).appId === "string" &&
        typeof (a as ModeAppLaunch).title === "string" &&
        typeof (a as ModeAppLaunch).icon === "string",
    );
  } catch {
    return [];
  }
}
