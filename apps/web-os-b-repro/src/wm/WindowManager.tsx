import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { recordAppOpen } from "../lib/recents";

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
  prevRect: { x: number; y: number; width: number; height: number } | null;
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
  taskbarActivate: (id: string) => void;
}

const Ctx = createContext<WindowManagerApi | null>(null);

const DEFAULT_SIZES: Record<string, { width: number; height: number }> = {
  browser: { width: 980, height: 620 },
  linux: { width: 900, height: 640 },
  scratch: { width: 1040, height: 660 },
  about: { width: 460, height: 380 },
  terminal: { width: 720, height: 460 },
  notepad: { width: 760, height: 500 },
  codeeditor: { width: 860, height: 560 },
  files: { width: 900, height: 560 },
  settings: { width: 560, height: 560 },
  calculator: { width: 340, height: 480 },
  clock: { width: 520, height: 440 },
  calendar: { width: 560, height: 600 },
  weather: { width: 640, height: 520 },
  taskmanager: { width: 640, height: 500 },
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

export function WindowManagerProvider({ children }: { children: ReactNode }) {
  const [windows, setWindows] = useState<WindowState[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [startOpen, setStartOpen] = useState(false);
  const zCounter = useRef(10);
  const idCounter = useRef(0);
  const cascade = useRef(0);

  const openWindow = useCallback((appId: string, title: string, icon: string) => {
    setStartOpen(false);
    recordAppOpen(appId);
    const size = DEFAULT_SIZES[appId] ?? { width: 720, height: 480 };
    const offset = (cascade.current++ % 6) * 28;
    const id = `win-${++idCounter.current}`;
    const win: WindowState = {
      id,
      appId,
      title,
      icon,
      x: 60 + offset,
      y: 36 + offset,
      width: Math.min(size.width, window.innerWidth - 24),
      height: Math.min(size.height, window.innerHeight - 80),
      z: ++zCounter.current,
      minimized: false,
      maximized: false,
      prevRect: null,
    };
    setWindows((ws) => [...ws, win]);
    setActiveId(id);
  }, []);

  const closeWindow = useCallback((id: string) => {
    setWindows((ws) => ws.filter((w) => w.id !== id));
    setActiveId((cur) => (cur === id ? null : cur));
  }, []);

  const focusWindow = useCallback((id: string) => {
    setWindows((ws) =>
      ws.map((w) => (w.id === id ? { ...w, z: ++zCounter.current, minimized: false } : w)),
    );
    setActiveId(id);
  }, []);

  const minimizeWindow = useCallback((id: string) => {
    setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, minimized: true } : w)));
    setActiveId((cur) => (cur === id ? null : cur));
  }, []);

  const toggleMaximize = useCallback((id: string) => {
    setWindows((ws) =>
      ws.map((w) => {
        if (w.id !== id) return w;
        if (w.maximized && w.prevRect) {
          return { ...w, ...w.prevRect, maximized: false, prevRect: null, z: ++zCounter.current };
        }
        return {
          ...w,
          prevRect: { x: w.x, y: w.y, width: w.width, height: w.height },
          x: 0,
          y: 0,
          width: window.innerWidth,
          height: window.innerHeight - 48, // taskbar height
          maximized: true,
          z: ++zCounter.current,
        };
      }),
    );
    setActiveId(id);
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

  const taskbarActivate = useCallback(
    (id: string) => {
      const win = windows.find((w) => w.id === id);
      if (!win) return;
      if (win.minimized || activeId !== id) focusWindow(id);
      else minimizeWindow(id);
    },
    [windows, activeId, focusWindow, minimizeWindow],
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
      taskbarActivate,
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
      taskbarActivate,
    ],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useWindowManager(): WindowManagerApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useWindowManager must be used inside WindowManagerProvider");
  return ctx;
}
