import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { recordAppOpen } from "../lib/recents";
import {
  setActivityActiveApp,
  trackAppClose,
  trackAppMinimize,
  trackAppOpen,
  trackGamePlay,
  trackWindowFocus,
} from "../lib/activityAnalytics";
import { genreOf } from "../apps/registry";
import type { SavedWindow } from "../lib/sessionRestore";
import { getSettings, minimizeAnimOf, shellThemeOf } from "../lib/settings";
import { modeStorageKey } from "../lib/chromebookMode";
import { takePendingModeApps } from "../lib/modes";
import { publishWindowVisibility } from "../lib/power";
import { playSfx } from "../lib/sfx";
import { t } from "../lib/i18n";

export interface WindowState {
  id: string;
  appId: string;
  title: string;
  icon: string;
  x: number;
  y: number;
  width: number;
  height: number;
  z: number;
  minimized: boolean;
  maximized: boolean;
  /** macOS theme only: close animation in flight — the window stays
   *  mounted (playing its zoom-out) until the manager removes it. */
  closing?: boolean;
  /** Minimize animation in flight — the window is still visible,
   *  playing its theme's shrink animation (macOS: genie toward the
   *  Dock, ~300 ms; other themes: shrink toward the bar / dock,
   *  ~185 ms), and only becomes `minimized` when it lands. */
  minimizing?: boolean;
  prevRect: { x: number; y: number; width: number; height: number } | null;
  /** Rect to return to when a snapped (edge-tiled) window is
   *  dragged away or unmaximized — the snap equivalent of prevRect
   *  (2026-12-03, edge snapping for the Win / Ubuntu / ChromeOS
   *  themes). Null while the window is not snapped. */
  snapPrev: { x: number; y: number; width: number; height: number } | null;
  /** Virtual desk this window belongs to (2026-12-03; all modes
   *  since the Wave 3 generalization, 2026-12-12). Undefined for
   *  windows opened before desks existed, which count as the
   *  first desk's. */
  deskId?: string;
  /** Always-on-top pin (Wave 5): a pinned window's z lives in the
   *  PIN_Z_BASE band (see below), a separate layer above every
   *  normal window but still inside the window layer — shell
   *  overlays (Spotlight, panels, the lock screen) use fixed
   *  z-indexes far above the band, so a pinned window never covers
   *  a modal or the lock screen. */
  pinned?: boolean;
  /** Per-window opacity, 0.5–1 (Wave 5). Undefined = fully opaque. */
  opacity?: number;
}

/** First z of the always-on-top band. Normal windows count up
 *  from 10 and pinned windows from here; both stay far below the
 *  shell overlays' fixed z-indexes (Spotlight 9900, panels 10004,
 *  lock screen 19000). */
const PIN_Z_BASE = 4000;

/** The top z currently handed out inside one band (normal /
 *  pinned) of a window list, or the band's base when it is empty. */
function bandTopZ(ws: WindowState[], pinned: boolean): number {
  let top = pinned ? PIN_Z_BASE : 10;
  for (const w of ws) {
    if (!!w.pinned === pinned && w.z > top) top = w.z;
  }
  return top;
}

/** One virtual desk. */
export interface DeskState {
  id: string;
  name: string;
  /** Per-desk wallpaper preset id (Wave 12): a WALLPAPERS /
   *  exclusive-wallpaper id chosen for this desk alone. Absent
   *  means the desk follows the global wallpaper (preset or
   *  custom image) from OsSettings. */
  wallpaperId?: string;
}

const DESKS_KEY = "webos.desks.v1";
/** Real ChromeOS caps virtual desks at 8. */
export const MAX_DESKS = 8;

interface DeskStore {
  desks: DeskState[];
  activeDeskId: string;
}

function defaultDeskStore(): DeskStore {
  const first: DeskState = { id: "desk-1", name: t("デスク{n}", { n: 1 }) };
  return { desks: [first], activeDeskId: first.id };
}

function loadDeskStore(): DeskStore {
  try {
    const raw = localStorage.getItem(modeStorageKey(DESKS_KEY));
    if (raw) {
      const parsed = JSON.parse(raw) as DeskStore;
      if (
        parsed &&
        Array.isArray(parsed.desks) &&
        parsed.desks.length > 0 &&
        parsed.desks.every((d) => d && typeof d.id === "string" && typeof d.name === "string")
      ) {
        const active = parsed.desks.some((d) => d.id === parsed.activeDeskId)
          ? parsed.activeDeskId
          : parsed.desks[0].id;
        // Wave 12: keep a per-desk wallpaper only when it is a
        // string; anything else in the blob is dropped, so a
        // corrupt value reads as "follow the global wallpaper".
        const desks = parsed.desks.slice(0, MAX_DESKS).map((d) => ({
          id: d.id,
          name: d.name,
          ...(typeof d.wallpaperId === "string" && d.wallpaperId ? { wallpaperId: d.wallpaperId } : {}),
        }));
        return { desks, activeDeskId: active };
      }
    }
  } catch {
    /* fall through to the default single desk */
  }
  return defaultDeskStore();
}

/** The desk a window belongs to: its explicit desk, else the first. */
function deskOfWindow(w: WindowState, desks: DeskState[]): string | undefined {
  return w.deskId ?? desks[0]?.id;
}

interface WindowManagerApi {
  windows: WindowState[];
  activeId: string | null;
  startOpen: boolean;
  setStartOpen: (open: boolean) => void;
  openWindow: (appId: string, title: string, icon: string) => void;
  closeWindow: (id: string) => void;
  focusWindow: (id: string) => void;
  minimizeWindow: (id: string) => void;
  toggleMaximize: (id: string) => void;
  moveWindow: (id: string, x: number, y: number) => void;
  resizeWindow: (id: string, width: number, height: number, x?: number, y?: number) => void;
  snapWindow: (id: string, rect: { x: number; y: number; width: number; height: number }) => void;
  restoreSnap: (id: string, x: number, y: number) => void;
  /** Wave 12: return a snapped window to its pre-snap floating
   *  rect in place (keyboard snap's Alt+0). No-op when the window
   *  is not snapped. */
  restoreSnapRect: (id: string) => void;
  /** Wave 12: minimize every other window on the given window's
   *  desk (title-bar shake). One-way: there is no un-shake. */
  minimizeOthers: (id: string) => void;
  /** Always-on-top pin + per-window opacity (Wave 5). */
  setWindowPinned: (id: string, pinned: boolean) => void;
  setWindowOpacity: (id: string, opacity: number) => void;
  taskbarActivate: (id: string) => void;
  /** Workspace session restore (Wave 8, lib/sessionRestore):
   *  rebuild windows from a saved layout. No-op when any window
   *  is already open, so it can only ever seed an empty desktop. */
  restoreWindows: (saved: SavedWindow[]) => void;
  /** Virtual desks. */
  desks: DeskState[];
  activeDeskId: string;
  desksOpen: boolean;
  setDesksOpen: (open: boolean) => void;
  switchDesk: (id: string) => void;
  createDesk: () => void;
  closeDesk: (id: string) => void;
  moveWindowToDesk: (winId: string, deskId: string) => void;
  /** Wave 11: swap a desk with its neighbour (-1 = left, +1 = right). */
  moveDesk: (deskId: string, dir: -1 | 1) => void;
  /** Wave 12: set a desk's own wallpaper preset id, or clear it
   *  (null) so the desk follows the global wallpaper again. */
  setDeskWallpaper: (deskId: string, wallpaperId: string | null) => void;
}

const Ctx = createContext<WindowManagerApi | null>(null);

const DEFAULT_SIZES: Record<string, { width: number; height: number }> = {
  browser: { width: 980, height: 620 },
  linux: { width: 900, height: 640 },
  scratch: { width: 1040, height: 660 },
  about: { width: 460, height: 380 },
  terminal: { width: 720, height: 460 },
  // 760px was too narrow for the notepad's two toolbar rows
  // next to its note-list sidebar — the right-end buttons were
  // cut off at the default size (2026-12-16, review batch 2 #6).
  notepad: { width: 920, height: 560 },
  codeeditor: { width: 860, height: 560 },
  files: { width: 900, height: 560 },
  // M-3 (2026-12-31 handson): 560px left only 304px of content — the
  // developer tiles were cut off. 720x600 fits inside 1280/1366 screens
  // (openWindow still clamps to innerWidth-24 on narrow screens).
  settings: { width: 720, height: 600 },
  rxpanel: { width: 560, height: 660 },
  calculator: { width: 660, height: 520 },
  clock: { width: 520, height: 440 },
  calendar: { width: 560, height: 600 },
  weather: { width: 640, height: 520 },
  taskmanager: { width: 640, height: 500 },
  routines: { width: 680, height: 580 },
  music: { width: 480, height: 520 },
  photos: { width: 760, height: 540 },
  paint: { width: 860, height: 600 },
  camera: { width: 720, height: 540 },
  minesweeper: { width: 460, height: 560 },
  snake: { width: 480, height: 600 },
  game2048: { width: 480, height: 620 },
  memory: { width: 480, height: 560 },
  breakout: { width: 560, height: 500 },
  othello: { width: 480, height: 580 },
  appstore: { width: 680, height: 560 },
  whatsnew: { width: 820, height: 660 },
  todo: { width: 480, height: 560 },
  pomodoro: { width: 440, height: 620 },
  unitconverter: { width: 520, height: 560 },
  qrcode: { width: 440, height: 560 },
  dice: { width: 760, height: 560 },
  markdown: { width: 900, height: 560 },
  jsonformatter: { width: 900, height: 560 },
  devconsole: { width: 860, height: 540 },
  passwordgen: { width: 480, height: 560 },
  bmi: { width: 480, height: 600 },
  colortools: { width: 520, height: 600 },
  texttools: { width: 720, height: 520 },
  users: { width: 660, height: 580 },
  sysmonitor: { width: 680, height: 540 },
  storageinfo: { width: 640, height: 540 },
  deviceinfo: { width: 620, height: 580 },
  battery: { width: 520, height: 500 },
  network: { width: 640, height: 560 },
  vfiles: { width: 840, height: 560 },
  trash: { width: 640, height: 520 },
  ziptool: { width: 680, height: 560 },
  clipboardhist: { width: 560, height: 580 },
  notifcenter: { width: 560, height: 580 },
  recentapps: { width: 560, height: 540 },
  quicksettings: { width: 560, height: 580 },
  wallpapers: { width: 780, height: 580 },
  pdfview: { width: 840, height: 620 },
  imgview: { width: 840, height: 620 },
  screenrec: { width: 640, height: 540 },
  qrscan: { width: 560, height: 620 },
  stickynotes: { width: 580, height: 540 },
  eyedropper: { width: 480, height: 500 },
  speechmemo: { width: 560, height: 540 },
  backup: { width: 640, height: 560 },
  permissions: { width: 600, height: 580 },
  sensors: { width: 600, height: 580 },
  avcheck: { width: 680, height: 580 },
  videoplayer: { width: 840, height: 580 },
  audioplayer: { width: 640, height: 540 },
  contacts: { width: 680, height: 580 },
  vault: { width: 580, height: 580 },
  spreadsheet: { width: 880, height: 580 },
};

/**
 * Cascade counter for fresh window positions (2026-12-16,
 * review batch 2 #8). Module-level on purpose: as a provider
 * ref it reset whenever the provider remounted, so windows
 * kept landing on the exact same top-left spot and stacked
 * invisibly on top of each other.
 */
let cascadeCounter = 0;

export function WindowManagerProvider({ children }: { children: ReactNode }) {
  const [windows, setWindows] = useState<WindowState[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [startOpen, setStartOpen] = useState(false);
  const zCounter = useRef(10);
  /** Always-on-top band counter (Wave 5): pinned windows take
   *  their z from here, never from the normal counter. */
  const pinZCounter = useRef(PIN_Z_BASE);
  const idCounter = useRef(0);

  // Virtual desks. The store persists through modeStorageKey, so
  // it lives inside the CB profile namespace in Chromebook mode and
  // under the plain key otherwise. Desks began as a Chromebook-mode
  // feature (2026-12-03) and were generalized to every mode in
  // Wave 3 (2026-12-12): windows always receive a deskId now.
  const [deskStore, setDeskStore] = useState<DeskStore>(() => loadDeskStore());
  const [desksOpen, setDesksOpen] = useState(false);
  // Execution policy (2026-12-18, A-2): publish per-window
  // visibility to lib/power so opt-in apps can pause while their
  // window is minimized or on another desk. The manager owns the
  // truth (minimized flags + desk assignment); lib/power folds in
  // the tab visibility and the user's policy.
  useEffect(() => {
    publishWindowVisibility(
      windows.map((w) => ({
        id: w.id,
        appId: w.appId,
        state: w.minimized
          ? ("minimized" as const)
          : deskOfWindow(w, deskStore.desks) !== deskStore.activeDeskId
            ? ("otherdesk" as const)
            : ("visible" as const),
      })),
    );
  }, [windows, deskStore]);
  const deskStoreRef = useRef(deskStore);
  useEffect(() => {
    deskStoreRef.current = deskStore;
    try {
      localStorage.setItem(modeStorageKey(DESKS_KEY), JSON.stringify(deskStore));
    } catch {
      /* storage unavailable — desks stay session-only */
    }
  }, [deskStore]);

  const openWindow = useCallback((appId: string, title: string, icon: string) => {
    setStartOpen(false);
    recordAppOpen(appId);
    trackAppOpen(appId);
    try {
      if (genreOf(appId) === "game" && !appId.startsWith("hub") && appId !== "gamebox") {
        trackGamePlay(appId);
      }
    } catch {
      /* analytics never blocks opening */
    }
    playSfx("windowOpen");
    const size = DEFAULT_SIZES[appId] ?? { width: 720, height: 480 };
    // Cascade: each fresh window steps 36px down-right from the
    // last (cycle of 8), clamped so it never starts off-screen.
    const offset = (cascadeCounter++ % 8) * 36;
    const id = `win-${++idCounter.current}`;
    const width = Math.min(size.width, window.innerWidth - 24);
    const height = Math.min(size.height, window.innerHeight - 80);
    const cascadeX = Math.min(60 + offset, Math.max(8, window.innerWidth - width - 8));
    const cascadeY = Math.min(36 + offset, Math.max(8, window.innerHeight - height - 64));
    // The AI concierge is an assistant panel: its fresh-open
    // default docks to the bottom-right (owner request,
    // 2026-12-16), 16px off the right edge and 76px off the
    // bottom so it clears the taskbar / dock, clamped on small
    // screens. This is only the open-time default — restored
    // windows keep their saved geometry as before.
    const dockBottomRight = appId === "aiconcierge";
    const win: WindowState = {
      id,
      appId,
      title,
      icon,
      x: dockBottomRight ? Math.max(8, window.innerWidth - width - 16) : cascadeX,
      y: dockBottomRight ? Math.max(8, window.innerHeight - height - 76) : cascadeY,
      width,
      height,
      z: ++zCounter.current,
      minimized: false,
      maximized: false,
      prevRect: null,
      snapPrev: null,
      deskId: deskStoreRef.current.activeDeskId,
    };
    setWindows((ws) => [...ws, win]);
    setActiveId(id);
  }, []);

  // Mode presets (Wave 5, lib/modes): when applying a mode had to
  // reload the page for a shell-theme change, its app launches were
  // stashed in sessionStorage — open them now, staggered so the
  // cascade reads as one deliberate sweep.
  useEffect(() => {
    const pending = takePendingModeApps();
    if (pending.length === 0) return;
    const timers = pending.map((app, i) =>
      window.setTimeout(() => openWindow(app.appId, app.title, app.icon), 350 + i * 120),
    );
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [openWindow ]);

  // Mirror of the latest window list for the discrete actions that
  // need to read it outside a state updater (close focus hand-off).
  const windowsRef = useRef<WindowState[]>([]);
  useEffect(() => {
    windowsRef.current = windows;
  }, [windows]);

  // Activity analytics (2026-12-29): track the active app for per-app
  // dwell time and record app switches (window_focus).
  const activeAppId = useMemo(
    () => windows.find((w) => w.id === activeId)?.appId ?? null,
    [windows, activeId],
  );
  const lastFocusAppRef = useRef<string | null>(null);
  useEffect(() => {
    try {
      setActivityActiveApp(activeAppId);
      if (activeAppId && activeAppId !== lastFocusAppRef.current) {
        lastFocusAppRef.current = activeAppId;
        trackWindowFocus(activeAppId);
      } else if (!activeAppId) {
        lastFocusAppRef.current = null;
      }
    } catch {
      /* ignore */
    }
  }, [activeAppId]);

  const closeWindow = useCallback((id: string) => {
    // Focus hand-off (shell audit 2026-11-28): closing the active
    // window used to leave NO window active, so the taskbar lost its
    // highlight and the topmost remaining window looked dead until
    // clicked. Activate the topmost remaining non-minimized window.
    // The hand-off stays on the closed window's desk — focusing a
    // window on another desk would highlight an app the user
    // cannot see.
    const target = windowsRef.current.find((w) => w.id === id);
    const targetDesk = target ? deskOfWindow(target, deskStoreRef.current.desks) : undefined;
    const rest = windowsRef.current
      .filter(
        (w) =>
          w.id !== id &&
          !w.minimized &&
          deskOfWindow(w, deskStoreRef.current.desks) === targetDesk,
      )
      .sort((a, b) => b.z - a.z);
    if (!target || target.closing) return;
    trackAppClose(target.appId);
    playSfx("windowClose");
    setActiveId((cur) => (cur === id ? (rest[0]?.id ?? null) : cur));
    // macOS theme: play the close zoom-out before unmounting, like
    // a real Mac window shrinking away. Other themes keep the
    // instant removal they have always had.
    if (shellThemeOf(getSettings()) === "macos") {
      setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, closing: true } : w)));
      window.setTimeout(() => {
        setWindows((ws) => ws.filter((w) => w.id !== id));
      }, 190);
      return;
    }
    setWindows((ws) => ws.filter((w) => w.id !== id));
  }, []);

  const focusWindow = useCallback((id: string) => {
    setWindows((ws) => {
      const w = ws.find((x) => x.id === id);
      if (!w) return ws;
      // Band-aware raise (Wave 5): a window only competes for the
      // top of its OWN band — focusing a normal window must never
      // lift it over a pinned one, and a pinned window's raise
      // stays inside the pinned band.
      const topZ = bandTopZ(ws, !!w.pinned);
      // Already front and visible (shell audit 2026-11-28): every
      // pointerdown inside a window funnels here, so without this
      // guard a click inside the already-active app re-rendered the
      // ENTIRE shell (all windows, all app render functions) and
      // churned z on every click. Returning the same array lets
      // React bail out with no render at all.
      if (!w.minimized && !w.minimizing && w.z === topZ && w.z > (w.pinned ? PIN_Z_BASE : 10)) return ws;
      // Keep the band's counter ahead of the raised z so the other
      // paths (open / maximize / pin) never hand out a colliding
      // value.
      if (w.pinned) pinZCounter.current = Math.max(pinZCounter.current, topZ + 1);
      else zCounter.current = Math.max(zCounter.current, topZ + 1);
      // Raising a window also cancels any in-flight macOS minimize
      // animation, so its landing timer sees `minimizing` cleared
      // and does not hide the window the user just brought back.
      return ws.map((x) =>
        x.id === id ? { ...x, z: topZ + 1, minimized: false, minimizing: false } : x,
      );
    });
    setActiveId(id);
  }, []);

  /** Pin / unpin (Wave 5): pinning moves the window's z into the
   *  always-on-top band; unpinning hands it a fresh top z in the
   *  normal band, so it lands in front like a just-focused window
   *  instead of sinking under windows opened while it was pinned. */
  const setWindowPinned = useCallback((id: string, pinned: boolean) => {
    setWindows((ws) =>
      ws.map((w) => {
        if (w.id !== id || !!w.pinned === pinned) return w;
        const z = pinned
          ? (pinZCounter.current = Math.max(pinZCounter.current + 1, bandTopZ(ws, true) + 1))
          : (zCounter.current = Math.max(zCounter.current + 1, bandTopZ(ws, false) + 1));
        return { ...w, pinned, z };
      }),
    );
    setActiveId(id);
  }, []);

  /** Per-window opacity (Wave 5), clamped to the menu slider's
   *  50–100% range. */
  const setWindowOpacity = useCallback((id: string, opacity: number) => {
    const clamped = Math.min(1, Math.max(0.5, opacity));
    setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, opacity: clamped } : w)));
  }, []);

  /** How long the minimize animation gets before the window
   *  lands as minimized (Wave 12): the user's animation choice
   *  wins — "none" and reduce-motion land almost immediately, a
   *  picked animation gets its 240 ms, and the theme default
   *  keeps the historical timings (macOS genie 300 ms, the other
   *  themes' shrink toward the bar 185 ms). */
  const minimizeDuration = (): number => {
    const s = getSettings();
    const anim = minimizeAnimOf(s);
    if (s.reduceMotion || anim === "none") return 30;
    if (anim) return 240;
    return shellThemeOf(s) === "macos" ? 300 : 185;
  };

  const beginMinimize = (id: string) => {
    setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, minimizing: true } : w)));
    window.setTimeout(() => {
      setWindows((ws) =>
        ws.map((w) =>
          w.id === id && w.minimizing ? { ...w, minimized: true, minimizing: false } : w,
        ),
      );
    }, minimizeDuration());
  };

  const minimizeWindow = useCallback((id: string) => {
    // Minimize plays the theme's shrink animation first (macOS:
    // genie toward the Dock; other themes: shrink toward the
    // taskbar / dock — WindowFrame picks the visuals, including
    // the Wave 12 user-chosen animation); the window only becomes
    // hidden when the animation lands.
    const target = windowsRef.current.find((w) => w.id === id);
    if (!target || target.minimized || target.minimizing) return;
    trackAppMinimize(target.appId);
    beginMinimize(id);
    setActiveId((cur) => (cur === id ? null : cur));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Wave 12 (title-bar shake): minimize every other window on
   *  the shaken window's desk. One-way by design — the settings
   *  copy says so up front; windows come back from the taskbar. */
  const minimizeOthers = useCallback((id: string) => {
    const desks = deskStoreRef.current.desks;
    const self = windowsRef.current.find((w) => w.id === id);
    if (!self) return;
    const desk = deskOfWindow(self, desks);
    for (const w of windowsRef.current) {
      if (w.id === id || w.minimized || w.minimizing) continue;
      if (deskOfWindow(w, desks) !== desk) continue;
      beginMinimize(w.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Next z on top of a window's own band (Wave 5), keeping the
   *  band counter ahead of it. Used by the paths that raise a
   *  window as a side effect (maximize), where focusWindow's
   *  band-aware raise does not run. */
  const raiseInBand = (ws: WindowState[], w: WindowState): number => {
    const z = bandTopZ(ws, !!w.pinned) + 1;
    if (w.pinned) pinZCounter.current = Math.max(pinZCounter.current, z);
    else zCounter.current = Math.max(zCounter.current, z);
    return z;
  };

  const toggleMaximize = useCallback((id: string) => {
    setWindows((ws) =>
      ws.map((w) => {
        if (w.id !== id) return w;
        if (w.maximized && w.prevRect) {
          return { ...w, ...w.prevRect, maximized: false, prevRect: null, z: raiseInBand(ws, w) };
        }
        // Maximizing a snapped window returns to the pre-snap rect
        // afterwards, not to the half-screen tile.
        if (w.snapPrev) {
          return {
            ...w,
            prevRect: w.snapPrev,
            snapPrev: null,
            x: 0,
            y: 0,
            width: window.innerWidth,
            height: window.innerHeight - 48, // taskbar height
            maximized: true,
            z: raiseInBand(ws, w),
          };
        }
        return {
          ...w,
          prevRect: { x: w.x, y: w.y, width: w.width, height: w.height },
          x: 0,
          y: 0,
          width: window.innerWidth,
          height: window.innerHeight - 48, // taskbar height
          maximized: true,
          z: raiseInBand(ws, w),
        };
      }),
    );
    setActiveId(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Edge snap (Aero Snap / GNOME tiling / ChromeOS snap): move
   *  the window to the rect the shell computed for the drop zone,
   *  remembering the floating rect it came from. */
  const snapWindow = useCallback(
    (id: string, rect: { x: number; y: number; width: number; height: number }) => {
      setWindows((ws) =>
        ws.map((w) => {
          if (w.id !== id || w.maximized) return w;
          return {
            ...w,
            ...rect,
            snapPrev: w.snapPrev ?? { x: w.x, y: w.y, width: w.width, height: w.height },
          };
        }),
      );
      setActiveId(id);
    },
    [],
  );

  /** Dragging a snapped window's title bar un-tiles it back to its
   *  floating size, following the pointer (Aero behaviour). */
  const restoreSnap = useCallback((id: string, x: number, y: number) => {
    setWindows((ws) =>
      ws.map((w) => {
        if (w.id !== id || !w.snapPrev) return w;
        return {
          ...w,
          x,
          y,
          width: w.snapPrev.width,
          height: w.snapPrev.height,
          snapPrev: null,
        };
      }),
    );
  }, []);

  /** Wave 12: keyboard snap's way back (Alt+0) — restore the
   *  pre-snap floating rect in place, without pointer chasing. */
  const restoreSnapRect = useCallback((id: string) => {
    setWindows((ws) =>
      ws.map((w) => {
        if (w.id !== id || !w.snapPrev) return w;
        return { ...w, ...w.snapPrev, snapPrev: null };
      }),
    );
  }, []);

  const moveWindow = useCallback((id: string, x: number, y: number) => {
    setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, x, y } : w)));
  }, []);

  const resizeWindow = useCallback(
    (id: string, width: number, height: number, x?: number, y?: number) => {
      setWindows((ws) =>
        ws.map((w) =>
          w.id === id
            ? {
                ...w,
                width: Math.max(320, width),
                height: Math.max(200, height),
                x: x ?? w.x,
                y: y ?? w.y,
              }
            : w,
        ),
      );
    },
    [],
  );

  // Viewport changes (browser resize, rotation, zoom): a maximized
  // window's size is a snapshot of the viewport at maximize time,
  // so re-fit it to the new viewport (audit 2026-11-27 #11), and
  // clamp every other window back into the reachable area so its
  // title bar / controls can never end up off-screen after the
  // viewport shrinks (audit batch 1 #4).
  useEffect(() => {
    const onResize = () => {
      setWindows((ws) =>
        ws.map((w) => {
          if (w.maximized) {
            return {
              ...w,
              x: 0,
              y: 0,
              width: window.innerWidth,
              height: Math.max(200, window.innerHeight - 48),
            };
          }
          return {
            ...w,
            width: Math.min(w.width, window.innerWidth),
            height: Math.min(w.height, Math.max(200, window.innerHeight - 48)),
            x: Math.min(
              Math.max(w.x, -w.width + 120),
              Math.max(0, window.innerWidth - 80),
            ),
            y: Math.min(Math.max(w.y, 0), Math.max(0, window.innerHeight - 90)),
          };
        }),
      );
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  /* ------------------------- virtual desks ------------------------- */

  const switchDesk = useCallback((id: string) => {
    const s = deskStoreRef.current;
    if (!s.desks.some((d) => d.id === id)) return;
    const next = { ...s, activeDeskId: id };
    deskStoreRef.current = next;
    setDeskStore(next);
    // The newly shown desk activates its own topmost visible window.
    const top = windowsRef.current
      .filter((w) => deskOfWindow(w, s.desks) === id && !w.minimized)
      .sort((a, b) => b.z - a.z)[0];
    setActiveId(top?.id ?? null);
  }, []);

  const createDesk = useCallback(() => {
    const s = deskStoreRef.current;
    if (s.desks.length >= MAX_DESKS) return;
    const used = new Set(
      s.desks
        .map((d) => /^desk-(\d+)$/.exec(d.id)?.[1])
        .filter((n): n is string => n !== undefined)
        .map((n) => parseInt(n, 10)),
    );
    let n = 1;
    while (used.has(n)) n++;
    const desk: DeskState = { id: `desk-${n}`, name: t("デスク{n}", { n }) };
    const next = { desks: [...s.desks, desk], activeDeskId: desk.id };
    deskStoreRef.current = next;
    setDeskStore(next);
    setActiveId(null);
    setDesksOpen(false);
  }, []);

  const closeDesk = useCallback((id: string) => {
    const s = deskStoreRef.current;
    if (s.desks.length <= 1) return;
    const idx = s.desks.findIndex((d) => d.id === id);
    if (idx < 0) return;
    const remaining = s.desks.filter((d) => d.id !== id);
    // Windows of the closed desk move to the desk that takes its
    // place (the next one, or the previous when closing the last),
    // like real ChromeOS — closing a desk never closes its windows.
    const target = remaining[Math.min(idx, remaining.length - 1)];
    setWindows((ws) =>
      ws.map((w) => (deskOfWindow(w, s.desks) === id ? { ...w, deskId: target.id } : w)),
    );
    const next = {
      desks: remaining,
      activeDeskId: s.activeDeskId === id ? target.id : s.activeDeskId,
    };
    deskStoreRef.current = next;
    setDeskStore(next);
    if (s.activeDeskId === id) {
      const top = windowsRef.current
        .filter((w) => !w.minimized && (deskOfWindow(w, s.desks) === id || deskOfWindow(w, s.desks) === target.id))
        .sort((a, b) => b.z - a.z)[0];
      setActiveId(top?.id ?? null);
    }
  }, []);

  const moveWindowToDesk = useCallback((winId: string, deskId: string) => {
    setWindows((ws) => ws.map((w) => (w.id === winId ? { ...w, deskId } : w)));
  }, []);

  /** Wave 11: reorder desks. Only the array order changes — desk
   *  ids, names, window assignments and the active desk are all
   *  untouched, and the store's existing persistence carries the
   *  new order across restarts. */
  const moveDesk = useCallback((deskId: string, dir: -1 | 1) => {
    const s = deskStoreRef.current;
    const idx = s.desks.findIndex((d) => d.id === deskId);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= s.desks.length) return;
    const desks = [...s.desks];
    const [moved] = desks.splice(idx, 1);
    desks.splice(nextIdx, 0, moved);
    const next = { ...s, desks };
    deskStoreRef.current = next;
    setDeskStore(next);
  }, []);

  /** Wave 12: set (or clear, with null) a desk's own wallpaper.
   *  Only the desk record changes — the global wallpaper in
   *  OsSettings is never touched, so clearing restores exactly
   *  what the desk showed before it got its own. */
  const setDeskWallpaper = useCallback((deskId: string, wallpaperId: string | null) => {
    const s = deskStoreRef.current;
    if (!s.desks.some((d) => d.id === deskId)) return;
    const desks = s.desks.map((d) => {
      if (d.id !== deskId) return d;
      const { wallpaperId: _drop, ...rest } = d;
      return wallpaperId ? { ...rest, wallpaperId } : rest;
    });
    const next = { ...s, desks };
    deskStoreRef.current = next;
    setDeskStore(next);
  }, []);

  /** Session restore (Wave 8): rebuild the saved layout with
   *  fresh window ids. The z counters are advanced past every
   *  restored z so later opens / raises never collide, and the
   *  topmost visible window on the active desk becomes active.
   *  Windows saved on a desk that no longer exists land on the
   *  active desk. Guarded to an empty manager: a restore can
   *  never merge into, or duplicate, a live session. */
  const restoreWindows = useCallback((saved: SavedWindow[]) => {
    if (saved.length === 0 || windowsRef.current.length > 0) return;
    const desks = deskStoreRef.current.desks;
    const activeDesk = deskStoreRef.current.activeDeskId;
    const wins: WindowState[] = saved.map((s) => {
      if (s.pinned) pinZCounter.current = Math.max(pinZCounter.current, s.z);
      else zCounter.current = Math.max(zCounter.current, s.z);
      return {
        id: `win-${++idCounter.current}`,
        appId: s.appId,
        title: s.title,
        icon: s.icon,
        x: s.x,
        y: s.y,
        width: s.width,
        height: s.height,
        z: s.z,
        minimized: s.minimized,
        maximized: s.maximized,
        prevRect: s.prevRect,
        snapPrev: s.snapPrev,
        deskId: s.deskId && desks.some((d) => d.id === s.deskId) ? s.deskId : activeDesk,
        pinned: s.pinned,
        opacity: s.opacity,
      };
    });
    setWindows(wins);
    const top = wins
      .filter((w) => !w.minimized && deskOfWindow(w, desks) === activeDesk)
      .sort((a, b) => b.z - a.z)[0];
    setActiveId(top?.id ?? null);
  }, []);

  const taskbarActivate = useCallback(
    (id: string) => {
      const win = windows.find((w) => w.id === id);
      if (!win) return;
      // Activating a window that lives on another desk travels to
      // that desk first (real ChromeOS behaviour, now universal).
      const d = deskOfWindow(win, deskStoreRef.current.desks);
      if (d && d !== deskStoreRef.current.activeDeskId) {
        switchDesk(d);
        focusWindow(id);
        return;
      }
      if (win.minimized || activeId !== id) focusWindow(id);
      else minimizeWindow(id);
    },
    [windows, activeId, focusWindow, minimizeWindow, switchDesk],
  );

  const api = useMemo<WindowManagerApi>(
    () => ({
      windows,
      activeId,
      startOpen,
      setStartOpen,
      openWindow,
      closeWindow,
      focusWindow,
      minimizeWindow,
      toggleMaximize,
      moveWindow,
      resizeWindow,
      snapWindow,
      restoreSnap,
      restoreSnapRect,
      minimizeOthers,
      setWindowPinned,
      setWindowOpacity,
      taskbarActivate,
      restoreWindows,
      desks: deskStore.desks,
      activeDeskId: deskStore.activeDeskId,
      desksOpen,
      setDesksOpen,
      switchDesk,
      createDesk,
      closeDesk,
      moveWindowToDesk,
      moveDesk,
      setDeskWallpaper,
    }),
    [
      windows,
      activeId,
      startOpen,
      openWindow,
      closeWindow,
      focusWindow,
      minimizeWindow,
      toggleMaximize,
      moveWindow,
      resizeWindow,
      snapWindow,
      restoreSnap,
      restoreSnapRect,
      minimizeOthers,
      setWindowPinned,
      setWindowOpacity,
      taskbarActivate,
      restoreWindows,
      deskStore,
      desksOpen,
      switchDesk,
      createDesk,
      closeDesk,
      moveWindowToDesk,
      moveDesk,
      setDeskWallpaper,
    ],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useWindowManager(): WindowManagerApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useWindowManager must be used inside WindowManagerProvider");
  return ctx;
}
