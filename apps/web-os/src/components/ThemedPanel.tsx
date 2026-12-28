import { useCallback, useEffect, useRef, useState } from "react";
import { appById, appTitle } from "../apps/registry";
import { LucideGlyph } from "./AppIcon";
import {
  clearNotifications,
  markAllNotificationsRead,
  useNotifications,
  type OsNotification,
} from "../lib/notify";
import {
  shellThemeOf,
  updateSettings,
  useOsSettings,
  WALLPAPERS,
  type ShellTheme,
} from "../lib/settings";
import { useIsMobile } from "../lib/useIsMobile";
import { updateCcPrefs, useCcPrefs } from "../lib/ccPrefs";
import { OS_SKINS, applyOsSkin, osSkinOf } from "../lib/osSkins";
import { setSfxEnabled, useSfxEnabled } from "../lib/sfx";
import { useBattery } from "./BatteryIndicator";
import { useWindowManager } from "../wm/WindowManager";
import { lockNow } from "../lib/users";
import { useModes } from "../lib/modes";
import { openModesPanel } from "./ModesPanel";
import { t } from "../lib/i18n";
import "../lib/i18n/wave5";

/**
 * Themed notification centre / quick-settings panel (2026-12-02,
 * user request — part of the shell-theme fidelity pass).
 *
 * One panel, eight skins: the layout, placement and controls follow
 * the active shell theme (win10 Action Center, win11 floating
 * panel, macOS Control Center, Ubuntu system menu, ChromeOS quick
 * settings bubble, iOS Control Center, Android Material You shade).
 * It reuses the existing plumbing only:
 *  - notifications come from lib/notify (useNotifications /
 *    clearNotifications / markAllNotificationsRead — the same store
 *    the toasts and the 通知センター app use);
 *  - toggles are wired ONLY to things that really exist in this OS:
 *    OsSettings.nightLight / clock24h / showSeconds / shellMode,
 *    the document fullscreen state and the Wake Lock API (the same
 *    real controls the quicksettings app exposes), plus real
 *    actions (cycle wallpaper, open the quicksettings / settings
 *    apps). Nothing is faked: connectivity and battery are shown
 *    from navigator.onLine / the Battery API and render nothing
 *    when unavailable.
 *
 * Open state lives in a tiny module store so the triggers
 * (Taskbar tray / clock, PhoneShell status bar) and the panel
 * instance (mounted once by ShellOverlays over both shells) never
 * need prop drilling through Desktop.tsx.
 */

let panelOpenState = false;
const panelListeners = new Set<() => void>();

function setPanelOpen(next: boolean) {
  if (panelOpenState === next) return;
  panelOpenState = next;
  panelListeners.forEach((fn) => fn());
}

/* Panel view (2026-12-08, iPadOS fidelity pass): on a real iPad
 * the top edge is TWO surfaces — swipe down from the top-right
 * for Control Center, from the top-left / centre for Notification
 * Center. The panel therefore carries a view: "cc" (controls) or
 * "nc" (notifications). Only the iPadOS skin renders them as
 * separate surfaces; every other theme keeps its combined shade
 * and ignores the view. */
export type PanelView = "cc" | "nc";
let panelViewState: PanelView = "cc";
const panelViewListeners = new Set<() => void>();

export function setPanelView(next: PanelView) {
  if (panelViewState === next) return;
  panelViewState = next;
  panelViewListeners.forEach((fn) => fn());
}

export function usePanelView(): PanelView {
  const [view, setView] = useState(panelViewState);
  useEffect(() => {
    const fn = () => setView(panelViewState);
    panelViewListeners.add(fn);
    return () => {
      panelViewListeners.delete(fn);
    };
  }, []);
  return view;
}

/** Which view an in-flight top-edge pull is previewing (the
 *  gesture source decides from where the pull started). When the
 *  pull settles open, the opened panel adopts this view. */
let shadeViewState: PanelView = "cc";
const shadeViewListeners = new Set<() => void>();

export function setShadeView(next: PanelView) {
  if (shadeViewState === next) return;
  shadeViewState = next;
  shadeViewListeners.forEach((fn) => fn());
}

export function useShadeView(): PanelView {
  const [view, setView] = useState(shadeViewState);
  useEffect(() => {
    const fn = () => setView(shadeViewState);
    shadeViewListeners.add(fn);
    return () => {
      shadeViewListeners.delete(fn);
    };
  }, []);
  return view;
}

export function openThemedPanel(view?: PanelView) {
  if (view) setPanelView(view);
  setPanelOpen(true);
}
export function closeThemedPanel() {
  setPanelOpen(false);
}
export function toggleThemedPanel() {
  setPanelOpen(!panelOpenState);
}
export function useThemedPanelOpen(): boolean {
  const [open, setOpen] = useState(panelOpenState);
  useEffect(() => {
    const fn = () => setOpen(panelOpenState);
    panelListeners.add(fn);
    return () => {
      panelListeners.delete(fn);
    };
  }, []);
  return open;
}

/* ------------------------------------------------------------------ */
/* Shade pull gesture (2026-12-03): the pad shells (Android /        */
/* iPadOS) open this panel by dragging down from the top edge, the   */
/* way the real OSes do — the shade follows the finger, and on       */
/* release it either settles open or springs back. The gesture       */
/* sources (PhoneShell status bar, iPadOS status bar in Taskbar)     */
/* feed a 0..1 progress here while the finger is down; the panel     */
/* renders itself at that progress. animateShadeDragTo() plays the   */
/* release settle from whichever component handled the pointer-up.   */
/* ------------------------------------------------------------------ */

let shadeDragState: number | null = null;
const shadeDragListeners = new Set<() => void>();
let shadeDragAnim: number | null = null;

function emitShadeDrag() {
  shadeDragListeners.forEach((fn) => fn());
}

function cancelShadeDragAnim() {
  if (shadeDragAnim !== null) {
    cancelAnimationFrame(shadeDragAnim);
    shadeDragAnim = null;
  }
}

/** Feed the pull progress (0 = fully hidden, 1 = fully open)
 *  while a top-edge drag is in flight; null ends the gesture. */
export function setShadeDrag(progress: number | null) {
  cancelShadeDragAnim();
  const next = progress === null ? null : Math.max(0, Math.min(1, progress));
  if (shadeDragState === next) return;
  shadeDragState = next;
  emitShadeDrag();
}

/** Settle the pull after release: glide the progress to the
 *  target; reaching 1 hands over to the normal open state,
 *  reaching 0 just unmounts the preview. */
export function animateShadeDragTo(target: 0 | 1) {
  cancelShadeDragAnim();
  const from = shadeDragState ?? 0;
  if (from === target) {
    if (target === 1) {
      panelOpenedByPull = true;
      setPanelView(shadeViewState);
      setPanelOpen(true);
      shadeDragState = null;
      emitShadeDrag();
    } else {
      shadeDragState = null;
      emitShadeDrag();
    }
    return;
  }
  const started = performance.now();
  const duration = 200;
  const step = (now: number) => {
    const t01 = Math.min(1, (now - started) / duration);
    const eased = 1 - Math.pow(1 - t01, 3);
    shadeDragState = from + (target - from) * eased;
    emitShadeDrag();
    if (t01 < 1) {
      shadeDragAnim = requestAnimationFrame(step);
      return;
    }
    shadeDragAnim = null;
    if (target === 1) {
      // The shade is already on screen at full progress — the
      // component must not replay its slide-in from hidden.
      panelOpenedByPull = true;
      setPanelView(shadeViewState);
      setPanelOpen(true);
    }
    shadeDragState = null;
    emitShadeDrag();
  };
  shadeDragAnim = requestAnimationFrame(step);
}

let panelOpenedByPull = false;

export function useShadeDrag(): number | null {
  const [drag, setDrag] = useState(shadeDragState);
  useEffect(() => {
    const fn = () => setDrag(shadeDragState);
    shadeDragListeners.add(fn);
    return () => {
      shadeDragListeners.delete(fn);
    };
  }, []);
  return drag;
}

/** Pointer handlers for a top-edge pull source (a status bar).
 *  Spread `handlers` onto the status-bar element and gate its
 *  click with `shouldSuppressClick()` — a real drag must not
 *  also fire the tap-to-open underneath it. A plain tap never
 *  engages the gesture, so taps keep working untouched. */
export function useShadePullGesture(
  fullDistance = 300,
  viewResolver?: (startX: number) => PanelView,
) {
  const stateRef = useRef<{
    startX: number;
    startY: number;
    lastY: number;
    lastT: number;
    vy: number;
    engaged: boolean;
  } | null>(null);
  const suppressUntilRef = useRef(0);

  const endGesture = () => {
    const s = stateRef.current;
    stateRef.current = null;
    if (!s || !s.engaged) return;
    suppressUntilRef.current = Date.now() + 400;
    const progress = shadeDragState ?? 0;
    animateShadeDragTo(progress > 0.35 || s.vy > 0.45 ? 1 : 0);
  };

  const handlers = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      stateRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        lastY: e.clientY,
        lastT: performance.now(),
        vy: 0,
        engaged: false,
      };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* capture is best-effort */
      }
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const s = stateRef.current;
      if (!s) return;
      const nowMs = performance.now();
      if (nowMs > s.lastT) {
        s.vy = s.vy * 0.6 + ((e.clientY - s.lastY) / (nowMs - s.lastT)) * 0.4;
        s.lastY = e.clientY;
        s.lastT = nowMs;
      }
      const dy = e.clientY - s.startY;
      if (!s.engaged) {
        if (dy > 6) {
          s.engaged = true;
          // iPadOS split (2026-12-08): the pull's starting zone
          // picks the surface — top-right previews Control
          // Center, anywhere else previews Notification Center.
          if (viewResolver) setShadeView(viewResolver(s.startX));
        } else return;
      }
      setShadeDrag(dy / fullDistance);
    },
    onPointerUp: endGesture,
    onPointerCancel: endGesture,
  };

  const shouldSuppressClick = () => Date.now() < suppressUntilRef.current;
  return { handlers, shouldSuppressClick };
}

/* ------------------------------------------------------------------ */
/* Wake Lock (same real API the quicksettings app uses)                */
/* ------------------------------------------------------------------ */

interface WakeLockSentinelLike {
  release: () => Promise<void>;
  addEventListener?: (type: string, fn: () => void) => void;
}
interface WakeLockNavigator {
  wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
}

/* ------------------------------------------------------------------ */
/* Quick-setting tiles                                                 */
/* ------------------------------------------------------------------ */

interface TileDef {
  id: string;
  icon: string;
  label: string;
  /** Current state text under the label (optional). */
  detail?: string;
  on: boolean;
  /** Toggles have an on/off state; plain actions just run. */
  kind: "toggle" | "action";
  run: () => void;
}

function useTiles(close: () => void): TileDef[] {
  const wm = useWindowManager();
  const modes = useModes();
  const settings = useOsSettings();
  const [online, setOnline] = useState(() => navigator.onLine);
  const [isFullscreen, setIsFullscreen] = useState(() => !!document.fullscreenElement);
  const [wakeOn, setWakeOn] = useState(false);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, []);

  const openApp = useCallback(
    (appId: string) => {
      const app = appById(appId);
      wm.openWindow(app.id, appTitle(app), app.icon);
      close();
    },
    [wm, close],
  );

  const toggleWake = useCallback(async () => {
    const nav = navigator as Navigator & WakeLockNavigator;
    if (sentinelRef.current) {
      const s = sentinelRef.current;
      sentinelRef.current = null;
      setWakeOn(false);
      try {
        await s.release();
      } catch {
        /* already released */
      }
      return;
    }
    if (!nav.wakeLock) return;
    try {
      const sentinel = await nav.wakeLock.request("screen");
      sentinelRef.current = sentinel;
      setWakeOn(true);
      sentinel.addEventListener?.("release", () => {
        if (sentinelRef.current === sentinel) {
          sentinelRef.current = null;
          setWakeOn(false);
        }
      });
    } catch {
      /* refused (background tab etc.) — stay off, never fake it */
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* browser refused — state stays as-is */
    }
  }, []);

  const cycleWallpaper = useCallback(() => {
    const idx = WALLPAPERS.findIndex((w) => w.id === settings.wallpaperId);
    const next = WALLPAPERS[(idx + 1 + WALLPAPERS.length) % WALLPAPERS.length];
    updateSettings({ wallpaperId: next.id });
  }, [settings.wallpaperId]);

  // Accent palette: the same seven colours the Settings app
  // offers (SettingsApp ACCENTS) — cycling applies the real
  // setting, so tile highlights and accents across the OS move.
  const battery = useBattery();
  const sfxOn = useSfxEnabled();
  const cycleSkin = useCallback(() => {
    const cur = settings.osSkin ?? OS_SKINS.find((s) => s.theme === shellThemeOf(settings))?.id;
    const idx = OS_SKINS.findIndex((s) => s.id === cur);
    const next = OS_SKINS[(idx + 1 + OS_SKINS.length) % OS_SKINS.length];
    applyOsSkin(next.id);
  }, [settings]);
  const cycleAccent = useCallback(() => {
    const palette = ["#0284c7", "#7c3aed", "#db2777", "#059669", "#d97706", "#dc2626", "#475569"];
    const idx = palette.indexOf(settings.accent);
    updateSettings({ accent: palette[(idx + 1 + palette.length) % palette.length] });
  }, [settings.accent]);
  const accentName = (hex: string): string =>
    ({
      "#0284c7": t("ブルー"),
      "#7c3aed": t("バイオレット"),
      "#db2777": t("ピンク"),
      "#059669": t("グリーン"),
      "#d97706": t("オレンジ"),
      "#dc2626": t("レッド"),
      "#475569": t("グレー"),
    })[hex] ?? hex;

  const wakeSupported =
    typeof navigator !== "undefined" && "wakeLock" in navigator && !!(navigator as Navigator & WakeLockNavigator).wakeLock;

  return [
    {
      id: "nightlight",
      icon: "moon",
      label: t("ナイトライト"),
      detail: settings.nightLight ? t("オン") : t("オフ"),
      on: settings.nightLight,
      kind: "toggle",
      run: () => updateSettings({ nightLight: !settings.nightLight }),
    },
    {
      id: "fullscreen",
      icon: "maximize",
      label: t("フルスクリーン"),
      detail: isFullscreen ? t("オン") : t("オフ"),
      on: isFullscreen,
      kind: "toggle",
      run: () => void toggleFullscreen(),
    },
    ...(wakeSupported
      ? [
          {
            id: "wakelock",
            icon: "coffee",
            label: t("画面スリープ防止"),
            detail: wakeOn ? t("オン") : t("オフ"),
            on: wakeOn,
            kind: "toggle" as const,
            run: () => void toggleWake(),
          },
        ]
      : []),
    {
      id: "clock24h",
      icon: "clock",
      label: t("24時間表示"),
      detail: settings.clock24h ? t("オン") : t("オフ"),
      on: settings.clock24h,
      kind: "toggle",
      run: () => updateSettings({ clock24h: !settings.clock24h }),
    },
    {
      id: "seconds",
      icon: "timer",
      label: t("秒を表示"),
      detail: settings.showSeconds ? t("オン") : t("オフ"),
      on: settings.showSeconds,
      kind: "toggle",
      run: () => updateSettings({ showSeconds: !settings.showSeconds }),
    },
    {
      id: "phonemode",
      icon: "smartphone",
      label: t("スマホモード"),
      detail: settings.shellMode === "phone" ? t("オン") : t("オフ"),
      on: settings.shellMode === "phone",
      kind: "toggle",
      run: () => updateSettings({ shellMode: settings.shellMode === "phone" ? "desktop" : "phone" }),
    },
    {
      id: "wallpaper",
      icon: "image",
      label: t("壁紙を切り替え"),
      on: false,
      kind: "action",
      run: cycleWallpaper,
    },
    {
      // Workspace modes (Wave 5): the tile reports the active
      // preset and opens the modes panel, where switching and
      // editing both live (lib/modes + components/ModesPanel).
      id: "modes",
      icon: "layers",
      label: t("モード"),
      detail:
        modes.presets.find((p) => p.id === modes.activeId)?.name ?? t("環境プリセット"),
      on: modes.activeId !== "",
      kind: "action",
      run: () => {
        close();
        openModesPanel();
      },
    },
    {
      id: "internet",
      icon: "globe",
      label: t("インターネット"),
      detail: online ? t("オンライン") : t("オフライン"),
      on: online,
      kind: "action",
      // Connectivity itself is not ours to toggle — the tile reports
      // the real state and routes to the full quick-settings app.
      run: () => openApp("quicksettings"),
    },
    {
      id: "quicksettings",
      icon: "sliders-horizontal",
      label: t("クイック設定"),
      detail: t("アプリで開く"),
      on: false,
      kind: "action",
      run: () => openApp("quicksettings"),
    },
    {
      id: "settings",
      icon: "settings",
      label: t("設定"),
      detail: t("アプリで開く"),
      on: false,
      kind: "action",
      run: () => openApp("settings"),
    },
    // ---- Added 2026-12-03 (theme fidelity pass 3): every entry
    // below drives a real control or a real app — no decorative
    // toggles. Candidates with no real control behind them
    // (airplane mode, brightness, DND, rotation lock) were
    // deliberately left out.
    {
      id: "accent",
      icon: "palette",
      label: t("アクセント"),
      detail: accentName(settings.accent),
      on: false,
      kind: "action",
      run: cycleAccent,
    },
    {
      id: "oskin",
      icon: "palette",
      label: t("OSスキン"),
      detail: settings.osSkin ? t(osSkinOf(settings.osSkin).name) : shellThemeOf(settings),
      on: false,
      kind: "action",
      run: cycleSkin,
    },
    {
      id: "sfx",
      icon: "volume-2",
      label: t("効果音"),
      detail: sfxOn ? t("オン") : t("オフ"),
      on: sfxOn,
      kind: "toggle",
      run: () => setSfxEnabled(!sfxOn),
    },
    ...(battery
      ? [
          {
            id: "battery",
            icon: "battery-full",
            label: t("バッテリー"),
            detail: `${Math.round(battery.level * 100)}%${battery.charging ? `（${t("充電中")}）` : ""}`,
            on: false,
            kind: "action" as const,
            run: () => openApp("battery"),
          },
        ]
      : []),
    {
      id: "flashlight",
      icon: "flashlight",
      label: t("懐中電灯"),
      detail: t("アプリで開く"),
      on: false,
      kind: "action",
      run: () => openApp("flashlight"),
    },
    {
      id: "qrscan",
      icon: "qr-code",
      label: t("QRスキャン"),
      detail: t("アプリで開く"),
      on: false,
      kind: "action",
      run: () => openApp("qrscan"),
    },
    {
      id: "screenrec",
      icon: "circle",
      label: t("画面録画"),
      detail: t("アプリで開く"),
      on: false,
      kind: "action",
      run: () => openApp("screenrec"),
    },
    {
      id: "lock",
      icon: "lock-keyhole",
      label: t("ロック"),
      on: false,
      kind: "action",
      run: () => {
        close();
        lockNow();
      },
    },
    {
      id: "restart",
      icon: "refresh-cw",
      label: t("再起動"),
      on: false,
      kind: "action",
      run: () => window.location.reload(),
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Notification list                                                   */
/* ------------------------------------------------------------------ */

const AVATAR_COLORS = [
  "bg-sky-600",
  "bg-emerald-600",
  "bg-rose-500",
  "bg-amber-500",
  "bg-violet-600",
  "bg-teal-600",
  "bg-indigo-600",
  "bg-pink-600",
];

function avatarColor(app: string): string {
  let h = 0;
  for (let i = 0; i < app.length; i++) h = (h * 31 + app.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

function timeLabel(at: number): string {
  const d = new Date(at);
  const today = new Date();
  const sameDay =
    d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return sameDay ? `${hh}:${mm}` : `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}

function NotificationList({
  theme,
  notifications,
}: {
  theme: ShellTheme;
  notifications: OsNotification[];
}) {
  if (notifications.length === 0) {
    return (
      <p
        className={`px-4 py-6 text-center text-sm ${
          theme === "android" || theme === "androidtab" ? "text-slate-500" : "text-slate-400"
        }`}
      >
        {t("通知はありません")}
      </p>
    );
  }
  if (theme === "android" || theme === "androidtab") {
    // Material You: the notifications live inside ONE large light
    // container card, stacked with hairline dividers (modelled on
    // the user's own phone screenshot — not separate floating cards).
    return (
      <div className="overflow-hidden rounded-[2rem] bg-white shadow-sm ring-1 ring-black/5">
        {notifications.map((n, i) => (
          <article
            key={n.id}
            className={`flex items-start gap-3 p-4 ${i > 0 ? "border-t border-black/[0.06]" : ""} ${
              n.read ? "opacity-70" : ""
            }`}
          >
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-base font-bold text-white ${avatarColor(n.app)}`}
              aria-hidden
            >
              {n.app.slice(0, 1)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline gap-2 text-[13px] text-slate-600">
                <span className="truncate font-medium">{n.app}</span>
                <span className="shrink-0 tabular-nums">{timeLabel(n.at)}</span>
              </p>
              <p className="mt-0.5 break-words text-[15px] font-semibold leading-snug text-slate-900">
                {n.title}
              </p>
              <p className="mt-0.5 break-words text-sm leading-relaxed text-slate-600">{n.body}</p>
            </div>
            {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-sky-600" aria-hidden />}
          </article>
        ))}
      </div>
    );
  }
  if (theme === "ios") {
    // iOS notification banners: frosted translucent rounded cards.
    return (
      <div className="flex flex-col gap-2">
        {notifications.map((n) => (
          <article
            key={n.id}
            className={`flex items-start gap-3 rounded-[1.4rem] bg-white/70 p-3.5 text-slate-900 shadow ring-1 ring-white/50 backdrop-blur-xl ${
              n.read ? "opacity-70" : ""
            }`}
          >
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-sm font-bold text-white ${avatarColor(n.app)}`}
              aria-hidden
            >
              {n.app.slice(0, 1)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline justify-between gap-2 text-xs text-slate-600">
                <span className="truncate font-medium uppercase tracking-wide">{n.app}</span>
                <span className="shrink-0 tabular-nums">{timeLabel(n.at)}</span>
              </p>
              <p className="mt-0.5 break-words text-sm font-semibold leading-snug">{n.title}</p>
              <p className="mt-0.5 break-words text-[13px] leading-relaxed text-slate-600">{n.body}</p>
            </div>
          </article>
        ))}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      {notifications.map((n) => (
        <article
          key={n.id}
          className={`flex items-start gap-3 rounded-xl bg-white/[0.06] p-3 ring-1 ring-white/10 ${
            n.read ? "opacity-65" : ""
          }`}
        >
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${avatarColor(n.app)}`}
            aria-hidden
          >
            {n.app.slice(0, 1)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-baseline justify-between gap-2 text-[11px] text-slate-400">
              <span className="truncate font-medium">{n.app}</span>
              <span className="shrink-0 tabular-nums">{timeLabel(n.at)}</span>
            </p>
            <p className="mt-0.5 break-words text-[13px] font-semibold leading-snug text-slate-100">
              {n.title}
            </p>
            <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-400">{n.body}</p>
          </div>
          {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-sky-400" aria-hidden />}
        </article>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Panel                                                               */
/* ------------------------------------------------------------------ */

/** Quick-settings tile glyphs (2026-12-08, owner instruction —
 *  first for the iPadOS Control Center, then extended to ALL
 *  themes): no real OS draws its quick settings with emoji; every
 *  tile renders as a monochrome Lucide glyph (external material,
 *  public/icons/lucide). Keyed by tile id; a tile without an
 *  entry falls back to its emoji so a future tile never renders
 *  blank. */
const TILE_GLYPHS: Record<string, string> = {
  nightlight: "eye",
  fullscreen: "maximize",
  wakelock: "coffee",
  clock24h: "clock",
  seconds: "timer",
  phonemode: "smartphone",
  wallpaper: "wallpaper",
  modes: "layers",
  internet: "wifi",
  quicksettings: "sliders-horizontal",
  settings: "settings",
  accent: "palette",
  battery: "battery-full",
  flashlight: "flashlight",
  qrscan: "scan-qr-code",
  screenrec: "circle-dot",
  lock: "lock-keyhole",
  restart: "refresh-cw",
};

/** One quick-settings tile's glyph, shared by every theme's
 *  panel skin. The screen-recording tile keeps the real OS's red
 *  dot; everything else inherits the tile's currentColor. */
export function TileGlyph({ tile, size = 22 }: { tile: TileDef; size?: number }) {
  if (tile.id === "screenrec") {
    return <LucideGlyph name="circle-dot" size={size} color="#ff453a" />;
  }
  const name = TILE_GLYPHS[tile.id];
  return name ? (
    <LucideGlyph name={name} size={size} />
  ) : (
    <LucideGlyph name={tile.icon} size={size - 4} />
  );
}

/** iPadOS brightness slider (2026-12-08): the tall pill from the
 *  real Control Center. It drives lib/ccPrefs.brightness, which
 *  the shell renders as a real dimming overlay — the control is
 *  honest, the whole UI really does get darker. */
function BrightnessSlider() {
  const prefs = useCcPrefs();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pct = ((prefs.brightness - 0.35) / 0.65) * 100;
  const applyFromY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const level = Math.min(1, Math.max(0, 1 - (clientY - r.top) / Math.max(1, r.height)));
    updateCcPrefs({ brightness: 0.35 + 0.65 * level });
  };
  return (
    <div
      ref={trackRef}
      role="slider"
      aria-label={t("明るさ")}
      aria-valuemin={35}
      aria-valuemax={100}
      aria-valuenow={Math.round(prefs.brightness * 100)}
      className="relative h-[7.6rem] w-[54px] shrink-0 touch-none overflow-hidden rounded-full bg-white/30 shadow-lg ring-1 ring-white/40 backdrop-blur-2xl"
      onPointerDown={(e) => {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* best effort */
        }
        applyFromY(e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.buttons > 0) applyFromY(e.clientY);
      }}
    >
      <div className="absolute inset-x-0 bottom-0 bg-white/90" style={{ height: `${pct}%` }} />
      <span className="absolute inset-x-0 bottom-2 flex justify-center text-slate-600">
        <LucideGlyph name="sun" size={20} />
      </span>
    </div>
  );
}

/** The dimming overlay BrightnessSlider drives. Mounted by
 *  ShellOverlays above the windows and below the panel itself,
 *  so Control Center stays at full brightness like the real one. */
export function BrightnessOverlay() {
  const prefs = useCcPrefs();
  if (prefs.brightness >= 1) return null;
  return (
    <div
      className="pointer-events-none fixed inset-0 z-[10002] bg-black"
      style={{ opacity: 1 - prefs.brightness }}
      aria-hidden
    />
  );
}

export default function ThemedPanel() {
  const open = useThemedPanelOpen();
  const drag = useShadeDrag();
  /** iPadOS surfaces: while a pull is in flight the previewed
   *  view wins; once open, the committed view does. */
  const panelView = usePanelView();
  const shadeView = useShadeView();
  const iosView: PanelView = drag !== null ? shadeView : panelView;
  const ccPrefs = useCcPrefs();
  const settings = useOsSettings();
  // The iPhone theme wears the iOS panel skins (Control Center /
  // Notification Center were built for the Apple mobile family).
  const theme = shellThemeOf(settings) === "iphone" ? "ios" : shellThemeOf(settings);
  const isMobile = useIsMobile();
  const notifications = useNotifications();
  const battery = useBattery();
  const close = useCallback(() => setPanelOpen(false), []);
  const tiles = useTiles(close);
  const [shown, setShown] = useState(false);
  const [now, setNow] = useState(() => new Date());
  /** ChromeOS footer power-menu flyout (lock / restart). */
  const wmPanel = useWindowManager();
  const [powerOpen, setPowerOpen] = useState(false);

  // Android shade drag-to-close (2026-12-03): with the shade open,
  // dragging it up from its resting scroll position follows the
  // finger; release past the threshold (or with an upward flick)
  // dismisses it, otherwise it springs back. Direct DOM writes
  // like every other drag in this shell.
  const iosSwipeRef = useRef<{ startY: number } | null>(null);
  const shadeRef = useRef<HTMLDivElement | null>(null);
  const shadePullRef = useRef<{
    startY: number;
    dy: number;
    engaged: boolean;
    lastY: number;
    lastT: number;
    vy: number;
  } | null>(null);
  const shadeSuppressClickUntil = useRef(0);
  const onShadePointerDown = (e: React.PointerEvent) => {
    if (!open || drag !== null) return;
    shadePullRef.current = {
      startY: e.clientY,
      dy: 0,
      engaged: false,
      lastY: e.clientY,
      lastT: performance.now(),
      vy: 0,
    };
  };
  const onShadePointerMove = (e: React.PointerEvent) => {
    const s = shadePullRef.current;
    const el = shadeRef.current;
    if (!s || !el) return;
    const dy = e.clientY - s.startY;
    const nowMs = performance.now();
    if (nowMs > s.lastT) {
      s.vy = s.vy * 0.6 + ((e.clientY - s.lastY) / (nowMs - s.lastT)) * 0.4;
      s.lastY = e.clientY;
      s.lastT = nowMs;
    }
    if (!s.engaged) {
      if (dy < -10 && el.scrollTop <= 0) {
        s.engaged = true;
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* capture is best-effort */
        }
      } else {
        return;
      }
    }
    s.dy = dy;
    el.style.transition = "none";
    el.style.transform = `translateY(${dy}px)`;
  };
  const onShadePointerEnd = () => {
    const s = shadePullRef.current;
    const el = shadeRef.current;
    shadePullRef.current = null;
    if (!s || !s.engaged || !el) return;
    shadeSuppressClickUntil.current = Date.now() + 350;
    if (s.dy < -90 || s.vy < -0.4) {
      const anim = el.animate(
        [{ transform: `translateY(${s.dy}px)` }, { transform: "translateY(-102%)" }],
        { duration: 170, easing: "ease-in" },
      );
      anim.onfinish = () => close();
    } else {
      const anim = el.animate(
        [{ transform: `translateY(${s.dy}px)` }, { transform: "translateY(0px)" }],
        { duration: 320, easing: "cubic-bezier(0.32, 1.25, 0.64, 1)" },
      );
      anim.onfinish = () => {
        el.style.transform = "";
        el.style.transition = "";
      };
    }
  };

  // Opening the panel marks everything read (same convention as
  // opening the 通知センター app surface) — the entries themselves
  // stay until the user clears them.
  useEffect(() => {
    if (!open) return;
    setNow(new Date());
    if (notifications.some((n) => !n.read)) markAllNotificationsRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open ]);

  // Slide/fade-in: mount hidden, flip to shown on the next frame.
  // A pull-opened shade is already at full progress on screen, so
  // it skips the replay and mounts straight at shown.
  useEffect(() => {
    if (!open) {
      setShown(false);
      setPowerOpen(false);
      return;
    }
    if (panelOpenedByPull) {
      panelOpenedByPull = false;
      setShown(true);
      return;
    }
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
    return () => cancelAnimationFrame(raf);
  }, [open ]);

  // Esc closes, per every host OS's convention.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!open && drag === null) return null;

  const unread = notifications.filter((n) => !n.read).length;
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const weekday = ["日", "月", "火", "水", "木", "金", "土"][now.getDay()];

  const headerActions = (
    <div className="flex shrink-0 items-center gap-1.5">
      {notifications.length > 0 && (
        <button
          onClick={() => clearNotifications()}
          className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
            theme === "android" || theme === "androidtab"
              ? "bg-black/[0.06] text-slate-700 hover:bg-black/10"
              : theme === "ios"
                ? "bg-white/60 text-slate-700 hover:bg-white/80"
                : "bg-white/10 text-slate-200 hover:bg-white/20"
          }`}
        >
          {t("すべて消去")}
        </button>
      )}
      <button
        onClick={close}
        aria-label={t("閉じる")}
        className={`flex h-8 w-8 items-center justify-center rounded-full text-sm transition ${
          theme === "android" || theme === "androidtab"
            ? "bg-black/[0.06] text-slate-700 hover:bg-black/10"
            : theme === "ios"
              ? "bg-white/60 text-slate-700 hover:bg-white/80"
              : "bg-white/10 text-slate-200 hover:bg-white/20"
        }`}
      >
        <LucideGlyph name="x" size={13} />
      </button>
    </div>
  );

  // ChromeOS footer data (2026-12-04): the real panel's footer
  // shows "46% - 残り 2:11" from the battery itself. Ours reads
  // the same Battery API numbers — percent always, the time only
  // when the browser actually estimates it (finite), never
  // invented. The gear opens the (CB) Settings app, the power
  // button opens a small menu with the two real power actions
  // this OS has: lock and restart.
  const batteryText = battery
    ? (() => {
        const pct = Math.round(battery.level * 100);
        const fmt = (sec: number) => {
          const mins = Math.max(1, Math.round(sec / 60));
          const h = Math.floor(mins / 60);
          const m = mins % 60;
          return h > 0 ? `${h}:${String(m).padStart(2, "0")}` : `${m}${t("分")}`;
        };
        if (battery.charging) {
          return Number.isFinite(battery.chargingTime) && battery.chargingTime > 0
            ? `${pct}% - ${t("満充電まで")} ${fmt(battery.chargingTime)}`
            : `${pct}% - ${t("充電中")}`;
        }
        return Number.isFinite(battery.dischargingTime)
          ? `${pct}% - ${t("残り")} ${fmt(battery.dischargingTime)}`
          : `${pct}%`;
      })()
    : null;
  const openSettingsApp = () => {
    const app = appById("settings");
    wmPanel.openWindow(app.id, appTitle(app), app.icon);
    close();
  };

  /* ---------------- Android: Material You shade ---------------- */
  if (theme === "android") {
    // Tile order follows the real Pixel shade (user's screenshot):
    // Internet leads the big 2×2 pills (with its panel chevron),
    // then the always-on display-ish toggles. The tile set itself is
    // unchanged — every tile still drives a real control.
    const byId = new Map(tiles.map((tile) => [tile.id, tile]));
    const androidOrder = [
      "internet",
      "nightlight",
      "fullscreen",
      "wakelock",
      "clock24h",
      "seconds",
      "phonemode",
      "wallpaper",
      "modes",
      "accent",
      "battery",
      "flashlight",
      "qrscan",
      "screenrec",
      "lock",
      "restart",
      "quicksettings",
      "settings",
    ];
    const orderedTiles = androidOrder
      .map((id) => byId.get(id))
      .filter((tile): tile is TileDef => tile !== undefined);
    const bigTiles = orderedTiles.slice(0, 4);
    const smallTiles = orderedTiles.slice(4);
    return (
      <div className="fixed inset-0 z-[10004]" role="dialog" aria-label={t("通知とクイック設定")}>
        <button
          className={`absolute inset-0 bg-black/45 ${drag !== null ? "" : "transition-opacity duration-200"} ${
            drag !== null ? "" : shown ? "opacity-100" : "opacity-0"
          }`}
          style={drag !== null ? { opacity: drag } : undefined}
          aria-label={t("閉じる")}
          onClick={close}
        />
        <div
          ref={shadeRef}
          onPointerDown={onShadePointerDown}
          onPointerMove={onShadePointerMove}
          onPointerUp={onShadePointerEnd}
          onPointerCancel={onShadePointerEnd}
          onClickCapture={(e) => {
            if (Date.now() < shadeSuppressClickUntil.current) {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
          className="absolute inset-x-0 top-0 max-h-full overflow-y-auto rounded-b-[2rem] bg-[#faf1e8] text-slate-900 shadow-2xl transition-transform duration-[380ms]"
          style={
            drag !== null
              ? { transform: `translateY(${-(1 - drag) * 102}%)`, transition: "none" }
              : {
                  transform: shown ? "translateY(0)" : "translateY(-102%)",
                  transitionTimingFunction: "cubic-bezier(0.32, 1.25, 0.64, 1)",
                }
          }
        >
          <div className="mx-auto w-full max-w-[640px] px-4 pb-5 pt-[max(0.9rem,env(safe-area-inset-top))]">
            {/* status row */}
            <div className="flex items-center gap-3 px-1 text-[13px] font-medium text-slate-700">
              <span className="font-mono text-base tabular-nums text-slate-900">
                {hh}:{mm}
              </span>
              <span>
                {now.getMonth() + 1}月{now.getDate()}日（{weekday}）
              </span>
              <span className="flex-1" />
              {battery && (
                <span className="flex items-center gap-1 tabular-nums">
                  <LucideGlyph name="battery-full" size={16} />
                  {Math.round(battery.level * 100)}%{battery.charging ? `（${t("充電中")}）` : ""}
                </span>
              )}
              <span className="ml-auto flex items-center gap-2">{headerActions}</span>
            </div>
            {/* big pill tiles (2×2) — ON = pale peach fill, OFF = dark grey */}
            <div className="mt-4 grid grid-cols-2 gap-3">
              {bigTiles.map((tile) => (
                <button
                  key={tile.id}
                  onClick={tile.run}
                  aria-pressed={tile.kind === "toggle" ? tile.on : undefined}
                  className={`flex min-h-[5.5rem] items-center gap-3 rounded-[1.75rem] p-4 text-left shadow-sm transition active:scale-[0.98] ${
                    tile.on ? "bg-[#ffd9b8] text-slate-900" : "bg-[#3c4043] text-slate-100"
                  }`}
                >
                  <span className="flex leading-none" aria-hidden>
                    <TileGlyph tile={tile} size={26} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]">{tile.label}</span>
                    {tile.detail && (
                      <span className={`block text-xs ${tile.on ? "text-slate-600" : "text-slate-300"}`}>
                        {tile.detail}
                      </span>
                    )}
                  </span>
                  {tile.id === "internet" && (
                    <span className="ml-auto shrink-0 text-2xl leading-none opacity-60" aria-hidden>
                      ›
                    </span>
                  )}
                </button>
              ))}
            </div>
            {/* small round tiles */}
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-3 px-1">
              {smallTiles.map((tile) => (
                <button
                  key={tile.id}
                  onClick={tile.run}
                  aria-pressed={tile.kind === "toggle" ? tile.on : undefined}
                  className="flex w-14 flex-col items-center gap-1.5"
                  title={tile.label}
                >
                  <span
                    className={`flex h-12 w-12 items-center justify-center rounded-full text-xl shadow-sm transition active:scale-95 ${
                      tile.on ? "bg-[#ffd9b8] text-slate-900" : "bg-[#e7ded4] text-slate-700"
                    }`}
                  >
                    <TileGlyph tile={tile} size={20} />
                  </span>
                  <span className="w-full text-center text-[11px] font-medium leading-tight text-slate-600 [overflow-wrap:anywhere]">
                    {tile.label}
                  </span>
                </button>
              ))}
            </div>
            {/* notifications */}
            <div className="mt-5">
              <NotificationList theme={theme} notifications={notifications} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ------------- Android Tablet: wide two-pane shade ------------- */
  if (theme === "androidtab") {
    // Tablet manners (Pixel Tablet / Galaxy Tab): the shade is a
    // wide floating panel hanging from the top edge, not a sheet
    // glued to the full width. Inside, the quick settings sit in
    // their own column beside the notifications when there is
    // room (stacked, QS first, on narrow widths). Same Material
    // You surface and the same real tiles as the phone shade.
    const byId = new Map(tiles.map((tile) => [tile.id, tile]));
    const androidOrder = [
      "internet",
      "nightlight",
      "fullscreen",
      "wakelock",
      "clock24h",
      "seconds",
      "phonemode",
      "wallpaper",
      "modes",
      "accent",
      "battery",
      "flashlight",
      "qrscan",
      "screenrec",
      "lock",
      "restart",
      "quicksettings",
      "settings",
    ];
    const orderedTiles = androidOrder
      .map((id) => byId.get(id))
      .filter((tile): tile is TileDef => tile !== undefined);
    const bigTiles = orderedTiles.slice(0, 4);
    const smallTiles = orderedTiles.slice(4);
    return (
      <div className="fixed inset-0 z-[10004]" role="dialog" aria-label={t("通知とクイック設定")}>
        <button
          className={`absolute inset-0 bg-black/45 ${drag !== null ? "" : "transition-opacity duration-200"} ${
            drag !== null ? "" : shown ? "opacity-100" : "opacity-0"
          }`}
          style={drag !== null ? { opacity: drag } : undefined}
          aria-label={t("閉じる")}
          onClick={close}
        />
        <div
          className="absolute inset-x-0 top-2 mx-auto max-h-[calc(100%-1rem)] w-[min(920px,calc(100vw-1.5rem))] overflow-y-auto rounded-[2rem] bg-[#faf1e8] text-slate-900 shadow-2xl transition-transform duration-300 ease-out"
          style={
            drag !== null
              ? { transform: `translateY(${-(1 - drag) * 104}%)`, transition: "none" }
              : { transform: shown ? "translateY(0)" : "translateY(-104%)" }
          }
        >
          <div className="px-5 pb-5 pt-4">
            {/* status row */}
            <div className="flex items-center gap-3 px-1 text-[13px] font-medium text-slate-700">
              <span className="font-mono text-base tabular-nums text-slate-900">
                {hh}:{mm}
              </span>
              <span>
                {now.getMonth() + 1}月{now.getDate()}日（{weekday}）
              </span>
              <span className="flex-1" />
              {battery && (
                <span className="flex items-center gap-1 tabular-nums">
                  <LucideGlyph name="battery-full" size={16} />
                  {Math.round(battery.level * 100)}%{battery.charging ? `（${t("充電中")}）` : ""}
                </span>
              )}
              <span className="ml-auto flex items-center gap-2">{headerActions}</span>
            </div>
            <div className="mt-4 flex flex-col gap-5 lg:flex-row">
              {/* quick settings column (right on wide screens) */}
              <div className="shrink-0 lg:order-2 lg:w-[330px]">
                <div className="grid grid-cols-2 gap-3">
                  {bigTiles.map((tile) => (
                    <button
                      key={tile.id}
                      onClick={tile.run}
                      aria-pressed={tile.kind === "toggle" ? tile.on : undefined}
                      className={`flex min-h-[5.5rem] items-center gap-3 rounded-[1.75rem] p-4 text-left shadow-sm transition active:scale-[0.98] ${
                        tile.on ? "bg-[#ffd9b8] text-slate-900" : "bg-[#3c4043] text-slate-100"
                      }`}
                    >
                      <span className="flex leading-none" aria-hidden>
                        <TileGlyph tile={tile} size={26} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]">{tile.label}</span>
                        {tile.detail && (
                          <span className={`block text-xs ${tile.on ? "text-slate-600" : "text-slate-300"}`}>
                            {tile.detail}
                          </span>
                        )}
                      </span>
                      {tile.id === "internet" && (
                        <span className="ml-auto shrink-0 text-2xl leading-none opacity-60" aria-hidden>
                          ›
                        </span>
                      )}
                    </button>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-3 px-1">
                  {smallTiles.map((tile) => (
                    <button
                      key={tile.id}
                      onClick={tile.run}
                      aria-pressed={tile.kind === "toggle" ? tile.on : undefined}
                      className="flex w-14 flex-col items-center gap-1.5"
                      title={tile.label}
                    >
                      <span
                        className={`flex h-12 w-12 items-center justify-center rounded-full text-xl shadow-sm transition active:scale-95 ${
                          tile.on ? "bg-[#ffd9b8] text-slate-900" : "bg-[#e7ded4] text-slate-700"
                        }`}
                      >
                        <TileGlyph tile={tile} size={20} />
                      </span>
                      <span className="w-full text-center text-[11px] font-medium leading-tight text-slate-600 [overflow-wrap:anywhere]">
                        {tile.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              {/* notifications (left on wide screens) */}
              <div className="min-w-0 flex-1 lg:order-1">
                <NotificationList theme={theme} notifications={notifications} />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ------------- iOS: Control Center / Notification Center ------------- */
  if (theme === "ios") {
    // iPadOS (2026-12-08 fidelity pass, owner reports): the two
    // top-edge surfaces are separate, like the real thing.
    //  - Control Center ("cc"): no title, no clear-all — a glass
    //    connectivity-style module, round GLYPH toggles (Lucide,
    //    never emoji), a Focus control that really mutes the
    //    notification toasts, and the tall brightness slider
    //    driving the real dimming overlay.
    //  - Notification Center ("nc"): the lock-screen-style sheet
    //    — date and a big clock over the blurred wallpaper, the
    //    real notifications stacked below; clear-all lives here.
    // Both follow the pull preview and dismiss on swipe-up, the
    // real iPadOS gestures; tap-outside closes via the backdrop.
    const byId = new Map(tiles.map((tile) => [tile.id, tile]));
    const glyphFor = (tile: TileDef, size = 24) => (
      <TileGlyph tile={tile} size={size} />
    );
    const sheetProps = {
      onPointerDown: (e: React.PointerEvent) => {
        if ((e.target as HTMLElement).closest("button, input, a")) return;
        iosSwipeRef.current = { startY: e.clientY };
      },
      onPointerUp: (e: React.PointerEvent) => {
        const s = iosSwipeRef.current;
        iosSwipeRef.current = null;
        if (s && e.clientY - s.startY < -70) close();
      },
      className: `absolute inset-x-0 top-0 max-h-full overflow-y-auto transition-all duration-300 ease-out ${
        drag !== null ? "" : shown ? "translate-y-0 opacity-100" : "-translate-y-6 opacity-0"
      }`,
      style:
        drag !== null
          ? {
              transform: `translateY(${-(1 - drag) * 100}%)`,
              opacity: 0.35 + drag * 0.65,
              transition: "none" as const,
            }
          : undefined,
    };
    const backdrop = (
      <button
        className={`absolute inset-0 ${
          iosView === "nc" ? "bg-slate-950/35 backdrop-blur-xl" : "bg-slate-950/45 backdrop-blur-md"
        } ${drag !== null ? "" : "transition-opacity duration-200"} ${
          drag !== null ? "" : shown ? "opacity-100" : "opacity-0"
        }`}
        style={drag !== null ? { opacity: drag } : undefined}
        aria-label={t("閉じる")}
        onClick={close}
      />
    );

    if (iosView === "nc") {
      const ncHour = settings.clock24h
        ? now.getHours()
        : ((now.getHours() + 11) % 12) + 1;
      return (
        <div className="fixed inset-0 z-[10004]" role="dialog" aria-label={t("通知センター")}>
          {backdrop}
          <div {...sheetProps}>
            <div className="mx-auto flex min-h-full w-full max-w-[640px] flex-col px-5 pb-8 pt-[max(2.75rem,env(safe-area-inset-top))]">
              <p className="text-center text-[17px] font-semibold text-white [text-shadow:0_1px_4px_rgba(0,0,0,0.5)]">
                {now.getMonth() + 1}月{now.getDate()}日（{weekday}）
              </p>
              <p className="text-center text-[76px] font-bold leading-[1.05] tracking-tight text-white [text-shadow:0_2px_12px_rgba(0,0,0,0.45)]">
                {ncHour}:{mm}
              </p>
              <div className="mt-9 flex-1">
                <NotificationList theme={theme} notifications={notifications} />
              </div>
              {notifications.length > 0 && (
                <div className="mt-6 flex justify-center">
                  <button
                    onClick={() => clearNotifications()}
                    className="rounded-full bg-white/25 px-4 py-2 text-[13px] font-semibold text-white ring-1 ring-white/35 backdrop-blur-xl transition hover:bg-white/35 active:scale-95"
                  >
                    {t("すべて消去")}
                  </button>
                </div>
              )}
              <div className="pointer-events-none mt-6 flex justify-center" aria-hidden>
                <div className="h-[5px] w-36 rounded-full bg-white/70" />
              </div>
            </div>
          </div>
        </div>
      );
    }

    // ---- Control Center ----
    const moduleButton = (tile: TileDef) => (
      <button
        key={tile.id}
        onClick={tile.run}
        aria-pressed={tile.kind === "toggle" ? tile.on : undefined}
        aria-label={tile.label}
        title={tile.label}
        className={`flex h-12 w-12 items-center justify-center rounded-full shadow ring-1 transition active:scale-95 ${
          tile.on
            ? "bg-[#0a84ff] text-white ring-white/40"
            : "bg-white/55 text-slate-700 ring-white/50"
        }`}
      >
        {glyphFor(tile, 22)}
      </button>
    );
    const dndButton = (
      <button
        key="dnd"
        onClick={() => updateCcPrefs({ doNotDisturb: !ccPrefs.doNotDisturb })}
        aria-pressed={ccPrefs.doNotDisturb}
        aria-label={t("集中モード")}
        title={t("集中モード")}
        className={`flex h-12 w-12 items-center justify-center rounded-full shadow ring-1 transition active:scale-95 ${
          ccPrefs.doNotDisturb
            ? "bg-[#5e5ce6] text-white ring-white/40"
            : "bg-white/55 text-slate-700 ring-white/50"
        }`}
      >
        <LucideGlyph name="moon" size={22} />
      </button>
    );
    const moduleCells = [
      byId.get("internet"),
      undefined, // Focus (Do Not Disturb) sits here, rendered below
      byId.get("fullscreen"),
      byId.get("wakelock") ?? byId.get("clock24h"),
    ];
    const gridTiles = tiles.filter(
      (tile) => !["internet", "fullscreen", "wakelock"].includes(tile.id),
    );
    return (
      <div className="fixed inset-0 z-[10004]" role="dialog" aria-label={t("コントロールセンター")}>
        {backdrop}
        <div {...sheetProps}>
          <div className="mx-auto w-full max-w-[700px] px-4 pb-6 pt-[max(1rem,env(safe-area-inset-top))]">
            {/* The real CC's only header furniture: add-controls
                (top-left) and the power button (top-right). Ours
                are real too — add opens the quick-settings app,
                power locks. */}
            <div className="mb-4 flex items-center justify-between px-1">
              <button
                onClick={() => {
                  const app = appById("quicksettings");
                  wmPanel.openWindow(app.id, appTitle(app), app.icon);
                  close();
                }}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/25 text-lg leading-none text-white ring-1 ring-white/30 backdrop-blur-xl transition hover:bg-white/35 active:scale-95"
                aria-label={t("コントロールを追加")}
                title={t("コントロールを追加")}
              >
                <LucideGlyph name="plus" size={18} />
              </button>
              <button
                onClick={() => {
                  close();
                  lockNow();
                }}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/25 text-white ring-1 ring-white/30 backdrop-blur-xl transition hover:bg-white/35 active:scale-95"
                aria-label={t("ロック")}
                title={t("ロック")}
              >
                <LucideGlyph name="power" size={17} />
              </button>
            </div>
            {/* Layout (2026-12-09 fix, owner's real-device
                screenshot): the cluster / grid / slider trio must
                never squeeze the tile grid. On phone widths the
                three sat side by side, leaving the 4-column grid
                ~120-150px, so the fixed 56px circles overflowed
                their ~30px columns and overlapped each other while
                the labels truncated to "…". Now, like the real
                iOS CC, the module row sits on top (cluster left,
                brightness slider right) and the toggle grid gets
                the full width below it; from 560px up (iPad /
                wide windows) the three sit side by side as
                before. Circles are sized by their cell (capped at
                56px) so they can never overlap, and labels wrap
                instead of truncating. */}
            <div className="flex flex-col gap-4 min-[560px]:flex-row min-[560px]:items-start min-[560px]:gap-3">
              <div className="flex items-start justify-between gap-3 min-[560px]:contents">
                <div className="grid shrink-0 grid-cols-2 gap-2.5 rounded-[1.7rem] bg-white/40 p-3 shadow-lg ring-1 ring-white/45 backdrop-blur-2xl">
                  {moduleCells.map((tile, i) =>
                    i === 1 ? dndButton : tile ? moduleButton(tile) : null,
                  )}
                </div>
                <div className="shrink-0 min-[560px]:order-3">
                  <BrightnessSlider />
                </div>
              </div>
              <div className="grid min-w-0 flex-1 grid-cols-4 gap-x-2 gap-y-4 min-[560px]:order-2">
                {gridTiles.map((tile) => (
                  <button
                    key={tile.id}
                    onClick={tile.run}
                    aria-pressed={tile.kind === "toggle" ? tile.on : undefined}
                    className="flex min-w-0 flex-col items-center gap-1.5"
                    title={tile.label}
                  >
                    <span
                      className={`flex aspect-square w-full max-w-14 items-center justify-center rounded-full shadow-lg ring-1 backdrop-blur-xl transition active:scale-95 ${
                        tile.on
                          ? "bg-[#0a84ff] text-white ring-white/40"
                          : "bg-white/45 text-slate-800 ring-white/45"
                      }`}
                    >
                      {glyphFor(tile, 25)}
                    </span>
                    <span className="w-full text-center text-[11px] font-medium leading-tight text-white [overflow-wrap:anywhere] [text-shadow:0_1px_3px_rgba(0,0,0,0.7)]">
                      {tile.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ---------------- per-theme shell (desktop themes) ---------------- */
  const shell: Record<string, { backdrop: string; panel: string; from: string }> = {
    // Win10 Action Center: slab sliding from the right edge,
    // square corners, quick actions at the bottom. It stops
    // ABOVE the taskbar (bottom offset applied at render): the
    // first version ran the full height of the screen, so its
    // lowest tiles lay across the taskbar (external review
    // round 3 #3).
    win10: {
      backdrop: "bg-black/30",
      panel:
        "absolute right-0 top-0 flex w-[min(94vw,370px)] flex-col bg-[#1b1b1b]/97 text-slate-100 shadow-2xl",
      from: "translateX(102%)",
    },
    // Win11: rounded floating panel above the bottom-right corner.
    win11: {
      backdrop: "bg-black/25",
      panel:
        "absolute bottom-14 right-3 flex max-h-[calc(100%-4.5rem)] w-[min(94vw,390px)] flex-col rounded-2xl bg-[#242424]/85 text-slate-100 shadow-2xl ring-1 ring-white/15 backdrop-blur-2xl",
      from: "translateY(12px)",
    },
    // macOS Control Center: drops from the menu bar, top right.
    macos: {
      backdrop: "bg-black/20",
      panel:
        "absolute right-2 top-9 flex max-h-[calc(100%-3rem)] w-[min(94vw,350px)] flex-col rounded-2xl bg-[#2b2b2e]/80 text-slate-100 shadow-2xl ring-1 ring-white/20 backdrop-blur-2xl",
      from: "translateY(-8px)",
    },
    // Ubuntu: system menu under the top bar, right side.
    ubuntu: {
      backdrop: "bg-black/25",
      panel:
        "absolute right-2 top-10 flex max-h-[calc(100%-3.5rem)] w-[min(94vw,350px)] flex-col rounded-xl bg-[#242424]/97 text-slate-100 shadow-2xl ring-1 ring-white/10",
      from: "translateY(-6px)",
    },
    // ChromeOS: rounded bubble above the shelf's tray pill
    // (~400px wide on the real OS).
    chromeos: {
      backdrop: "bg-black/25",
      panel:
        "absolute bottom-14 right-3 flex max-h-[calc(100%-4.5rem)] w-[min(94vw,400px)] flex-col rounded-[1.75rem] bg-[#26282c]/95 text-slate-100 shadow-2xl ring-1 ring-white/10 backdrop-blur",
      from: "translateY(12px)",
    },
  };
  const s = shell[theme] ?? shell.win10;
  const transform =
    theme === "win10"
      ? shown
        ? "translateX(0)"
        : s.from
      : shown
        ? "translate(0,0)"
        : s.from;

  const tileGrid =
    theme === "ubuntu" ? (
      // Ubuntu system menu: toggle rows with switches.
      <div className="flex flex-col">
        {tiles.map((tile) => (
          <button
            key={tile.id}
            onClick={tile.run}
            aria-pressed={tile.kind === "toggle" ? tile.on : undefined}
            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-white/10"
          >
            <span className="flex leading-none" aria-hidden>
              <TileGlyph tile={tile} size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{tile.label}</span>
              {tile.detail && <span className="block text-xs text-slate-400">{tile.detail}</span>}
            </span>
            {tile.kind === "toggle" && (
              <span
                className={`flex h-5 w-9 shrink-0 items-center rounded-full px-0.5 transition ${
                  tile.on ? "bg-[#e95420]" : "bg-white/25"
                }`}
                aria-hidden
              >
                <span
                  className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${
                    tile.on ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </span>
            )}
          </button>
        ))}
      </div>
    ) : theme === "macos" ? (
      // macOS Control Center: rounded toggle modules, 2 columns.
      <div className="grid grid-cols-2 gap-2">
        {tiles.map((tile) => (
          <button
            key={tile.id}
            onClick={tile.run}
            aria-pressed={tile.kind === "toggle" ? tile.on : undefined}
            className={`flex items-center gap-2.5 rounded-2xl p-3 text-left ring-1 transition active:scale-[0.98] ${
              tile.on ? "bg-sky-500/85 ring-sky-300/40" : "bg-white/10 ring-white/10 hover:bg-white/15"
            }`}
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base ${
                tile.on ? "bg-white/25" : "bg-white/15"
              }`}
              aria-hidden
            >
              <TileGlyph tile={tile} size={16} />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold leading-tight [overflow-wrap:anywhere]">{tile.label}</span>
              {tile.detail && <span className="block text-[11px] text-white/70">{tile.detail}</span>}
            </span>
          </button>
        ))}
      </div>
    ) : theme === "chromeos" ? (
      // ChromeOS quick settings (2026-12-04, modelled on the
      // owner's real Chromebook): two columns of WIDE tiles —
      // icon, label and the live status line under it — with
      // Internet leading, like the real panel. Lock / restart /
      // settings are NOT tiles here: on the real OS they live in
      // the footer (power menu / gear), and so do ours (see the
      // footer below). The volume / brightness sliders the real
      // panel has are deliberately absent — this OS has no global
      // volume or brightness control behind them to drive.
      <div className="grid grid-cols-2 gap-2">
        {(() => {
          const byId = new Map(tiles.map((tile) => [tile.id, tile]));
          const order = [
            "internet",
            "nightlight",
            "fullscreen",
            "wakelock",
            "clock24h",
            "seconds",
            "phonemode",
            "wallpaper",
            "accent",
            "battery",
            "flashlight",
            "qrscan",
            "screenrec",
          ];
          const ordered = order
            .map((id) => byId.get(id))
            .filter((tile): tile is TileDef => tile !== undefined);
          const rest = tiles.filter(
            (tile) => !order.includes(tile.id) && !["lock", "restart", "settings", "quicksettings"].includes(tile.id),
          );
          return [...ordered, ...rest].map((tile) => (
            <button
              key={tile.id}
              onClick={tile.run}
              aria-pressed={tile.kind === "toggle" ? tile.on : undefined}
              className={`flex min-h-[3.5rem] items-center gap-2.5 rounded-[1.25rem] px-3 py-2 text-left ring-1 transition active:scale-[0.98] ${
                tile.on
                  ? "text-white ring-transparent"
                  : "bg-white/[0.08] text-slate-200 ring-white/10 hover:bg-white/[0.14]"
              }`}
              style={tile.on ? { backgroundColor: settings.accent } : undefined}
            >
              <span className="flex shrink-0 leading-none" aria-hidden>
                <TileGlyph tile={tile} size={20} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-medium leading-tight [overflow-wrap:anywhere]">{tile.label}</span>
                {tile.detail && <span className="block text-[11px] opacity-75 [overflow-wrap:anywhere]">{tile.detail}</span>}
              </span>
            </button>
          ));
        })()}
      </div>
    ) : (
      // win10 / win11: tile grid (win10 = square tiles,
      // win11 = rounded tiles). Both are 3-up: the win10 grid
      // used to be 4-up, which left ~65px for each label, so
      // long names (画面スリープ防止, インターネット) wrapped
      // mid-word and read as cut off (external review #5,
      // round 3 #3). At 3-up every label fits on one line; the
      // anywhere-wrap stays as a safety net for longer
      // localisations.
      <div className={`qs-grid grid ${theme === "win10" ? "grid-cols-3 gap-1.5" : "grid-cols-3 gap-2"}`}>
        {tiles.map((tile) => (
          <button
            key={tile.id}
            onClick={tile.run}
            aria-pressed={tile.kind === "toggle" ? tile.on : undefined}
            className={`qs-tile flex flex-col items-start justify-between gap-1 p-2.5 text-left transition active:scale-[0.97] ${
              theme === "win10" ? "min-h-[4.25rem] rounded-none" : "min-h-[4.5rem] rounded-2xl"
            } ${
              tile.on
                ? "text-white"
                : "bg-white/[0.07] text-slate-200 ring-1 ring-white/10 hover:bg-white/[0.13]"
            }`}
            style={tile.on ? { backgroundColor: settings.accent } : undefined}
          >
            <span className="flex leading-none" aria-hidden>
              <TileGlyph tile={tile} size={18} />
            </span>
            <span className="w-full">
              <span className="block text-[11px] font-semibold leading-tight [overflow-wrap:anywhere]">{tile.label}</span>
              {tile.detail && <span className="qs-detail block text-[10px] opacity-75">{tile.detail}</span>}
            </span>
          </button>
        ))}
      </div>
    );

  return (
    <div className="fixed inset-0 z-[10004]" role="dialog" aria-label={t("通知とクイック設定")}>
      <button
        className={`absolute inset-0 transition-opacity duration-200 ${s.backdrop} ${shown ? "opacity-100" : "opacity-0"}`}
        aria-label={t("閉じる")}
        onClick={close}
      />
      <div
        className={`${s.panel} transition-all duration-300 ease-out ${shown ? "opacity-100" : "opacity-0"}`}
        style={{
          transform,
          // Win10 slab only: end at the taskbar's top edge
          // (h-12 + safe-area inset) instead of running under it.
          bottom:
            theme === "win10"
              ? "calc(3rem + env(safe-area-inset-bottom))"
              : undefined,
        }}
      >
        {theme === "chromeos" ? (
          // The real ChromeOS panel has no title bar — tiles start
          // right away. Only the clear-all action stays, and only
          // when there is something to clear.
          notifications.length > 0 ? (
            <div className="flex shrink-0 items-center justify-end px-4 pb-0.5 pt-3">
              <button
                onClick={() => clearNotifications()}
                className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/20"
              >
                {t("すべて消去")}
              </button>
            </div>
          ) : null
        ) : (
          <div className="flex items-center gap-2 px-4 pb-1 pt-4">
            <p className="min-w-0 flex-1 truncate text-sm font-bold">
              {theme === "macos"
                ? t("コントロールセンター")
                : theme === "win10"
                  ? t("アクションセンター")
                  : t("クイック設定と通知")}
              {unread > 0 && (
                <span className="ml-2 rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white">{unread}</span>
              )}
            </p>
            {headerActions}
          </div>
        )}
        {theme === "win10" ? (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
              <NotificationList theme={theme} notifications={notifications} />
            </div>
            {/* Tile area: natural height, so the last row (lock /
                restart) is never sliced by a scroll cap at the
                panel's bottom edge — the old max-h-[52vh] cap cut
                it mid-tile exactly where the panel met the
                taskbar (external review round 3 #3). Round 4: the
                remaining safety cap was still wrong — 13rem of
                reserve shrank the tile area below the grid's
                natural height (~500px) at any CSS viewport under
                ~710px tall (150% zoom, small laptops, DPR-2-class
                displays), so the last row started out cut inside
                this sub-scroller in the reviewer's environment
                too (measured on production: last row bottom
                641px vs panel bottom 584px at 1280x632). The
                reserve is now just the taskbar offset (3rem,
                already outside the panel) plus the header
                (~3.5rem); the notifications area above absorbs
                the difference via flex, and the qs-tile compact
                bands in index.css shrink the tiles themselves on
                short viewports so the grid's natural height fits
                before this cap ever engages. */}
            <div
              className="qs-tilearea shrink-0 overflow-y-auto border-t border-white/10 px-3 pb-5 pt-3"
              style={{ maxHeight: "calc(100dvh - 6.5rem)" }}
            >
              {tileGrid}
            </div>
          </>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-5 pt-2">
            {tileGrid}
            {theme === "win11" && (
              // Win11 quick settings carry a brightness slider under
              // the tiles (2026-12-17). It drives the same real
              // dimming layer as the iPadOS Control Center slider
              // (lib/ccPrefs.brightness -> BrightnessOverlay), so it
              // genuinely changes the screen brightness.
              <div className="mt-3 flex items-center gap-3 px-1.5">
                <LucideGlyph name="sun" size={18} />
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(((ccPrefs.brightness - 0.35) / 0.65) * 100)}
                  onChange={(e) =>
                    updateCcPrefs({ brightness: 0.35 + 0.65 * (Number(e.target.value) / 100) })
                  }
                  aria-label={t("画面の明るさ")}
                  className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-white/20 accent-sky-400"
                />
                <span className="w-9 shrink-0 text-right text-xs tabular-nums text-slate-300">
                  {Math.round(ccPrefs.brightness * 100)}%
                </span>
              </div>
            )}
            <div className="mt-3">
              <NotificationList theme={theme} notifications={notifications} />
            </div>
          </div>
        )}
        {theme === "chromeos" && (
          // Footer, modelled on the real panel: power button
          // (bottom-left, opens the lock/restart menu), the live
          // battery line, and the Settings gear (bottom-right).
          <div className="relative flex shrink-0 items-center gap-1.5 border-t border-white/10 px-3 py-2">
            <button
              className={`flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-white/12 ${powerOpen ? "bg-white/15" : ""}`}
              onClick={() => setPowerOpen((v) => !v)}
              aria-label={t("電源")}
              aria-expanded={powerOpen}
              title={t("電源")}
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M12 3v7" />
                <path d="M6.6 6.3a8 8 0 1 0 10.8 0" />
              </svg>
            </button>
            {powerOpen && (
              <div className="absolute bottom-full left-3 mb-1 w-44 overflow-hidden rounded-2xl bg-[#202124] py-1.5 shadow-2xl ring-1 ring-white/15">
                <button
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] text-slate-100 transition hover:bg-white/10"
                  onClick={() => {
                    close();
                    lockNow();
                  }}
                >
                  <LucideGlyph name="lock-keyhole" size={15} />
                  {t("ロック")}
                </button>
                <button
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] text-slate-100 transition hover:bg-white/10"
                  onClick={() => window.location.reload()}
                >
                  <LucideGlyph name="refresh-cw" size={15} />
                  {t("再起動")}
                </button>
              </div>
            )}
            <span className="min-w-0 flex-1" />
            {batteryText && (
              <span className="shrink-0 truncate text-xs tabular-nums text-slate-300">{batteryText}</span>
            )}
            <button
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition hover:bg-white/12"
              onClick={openSettingsApp}
              aria-label={t("設定")}
              title={t("設定")}
            >
              <LucideGlyph name="settings" size={19} />
            </button>
          </div>
        )}
        {isMobile && <div className="h-[env(safe-area-inset-bottom)] shrink-0" />}
      </div>
    </div>
  );
}
