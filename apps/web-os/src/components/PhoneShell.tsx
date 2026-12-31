import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PhoneLayoutProvider } from "../lib/phoneLayout";
import { useIsMobile, useIsNarrowPhone } from "../lib/useIsMobile";
import { usePhoneAutoFullscreen } from "../lib/phoneFullscreen";
import { APPS, HIDDEN_APPS, appMatchesQuery, appTitle } from "../apps/registry";
import { useWindowManager } from "../wm/WindowManager";
import { useInstalledApps } from "../lib/installedApps";
import { useSupporterAppUnlocked } from "../lib/supporterRewards";
import { useInstallFlow } from "../lib/installFlow";
import AppIcon, { LucideGlyph } from "./AppIcon";
import DiscoverBar from "./DiscoverBar";
import BatteryIndicator from "./BatteryIndicator";
import { toggleThemedPanel, useShadePullGesture } from "./ThemedPanel";
import { useNotifications } from "../lib/notify";
import { useUserAppDefs } from "../lib/devProjects";
import { requestIconPicker } from "../lib/customIcons";
import { updateSettings, useOsSettings, wallpaperFxFilter, wallpaperOf } from "../lib/settings";
import LiveWallpaper from "./LiveWallpaper";
import { isLiveWallpaperId } from "../lib/liveWallpaper";
import { useClock } from "../lib/useClock";
import { useHomeDrag } from "../lib/homeDrag";
import { setPhoneShellActive, setPhoneShellInApp } from "../lib/phoneShellState";



import { t } from "../lib/i18n";
import { I18nText } from "./I18nText";
/* ------------------------------------------------------------------ */
/* Phone home folders (2026-11-26, user request): on the phone home   */
/* screen, apps can be grouped into folders. State persists in        */
/* localStorage; order entries are "app:<id>" / "folder:<id>".        */
/* Interaction is long-press based: long-press enters edit mode    */
/* and opens an action sheet for the pressed item; in edit mode     */
/* icons can also be drag-reordered (lib/homeDrag, 2026-12-13).     */
/* ------------------------------------------------------------------ */

type PhoneFolder = { id: string; name: string; appIds: string[] };
type PhoneHomeState = { folders: PhoneFolder[]; order: string[] };

const PHONE_HOME_KEY = "webos.phone.folders.v1";

function loadPhoneHome(): PhoneHomeState {
  try {
    const raw = localStorage.getItem(PHONE_HOME_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PhoneHomeState;
      if (Array.isArray(parsed.folders) && Array.isArray(parsed.order)) return parsed;
    }
  } catch {
    /* fall through to empty */
  }
  return { folders: [], order: [] };
}

function newFolderId(): string {
  return "f" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

type PhoneSheet =
  | { type: "folder"; folderId: string }
  | { type: "appMenu"; appId: string }
  | { type: "folderMenu"; folderId: string }
  | { type: "pickFolder"; appId: string }
  | { type: "createFolder"; appId?: string }
  | { type: "renameFolder"; folderId: string };

/** Shell skin: the original smartphone mode, or one of the mobile
 *  OS themes (iOS / Android), which reuse this shell wholesale and
 *  only restyle its chrome (status bar, dock / search pill, app
 *  drawer, home indicator / gesture bar). */
export type PhoneShellVariant = "generic" | "ios" | "android";

interface Props {
  /** Renders an app's content by id (shared with the desktop shell). */
  renderApp: (appId: string) => ReactNode;
  /** OS skin (default: the original smartphone mode). */
  variant?: PhoneShellVariant;
  /**
   * Switches back to the desktop shell. Provided by Desktop.tsx, which
   * decides whether that is a persisted mode change (wide screens) or a
   * session-only opt-out (phone-width screens auto-return here).
   * Falls back to persisting shellMode when not provided.
   */
  onExitToDesktop?: () => void;
}

/**
 * Smartphone mode shell:
 *  - Home screen: wallpaper + status bar + icon grid of installed apps,
 *    with a dock of pinned apps at the bottom.
 *  - Apps open full-screen (all windows stay mounted; only the topmost
 *    is visible, so app state survives home/app switches). There are no
 *    PC-style window controls: the app bar only carries a back chevron,
 *    and closing / putting away an app lives in the bottom nav bar.
 *  - A bottom nav bar (home / put away / close / desktop mode) is always
 *    present while an app is open, and the home screen's dock always
 *    carries a "デスクトップ" button back to the Windows 10 shell.
 */
export default function PhoneShell({ renderApp, onExitToDesktop, variant = "generic" }: Props) {
  const wm = useWindowManager();
  // Phone-width only: go full-screen from the start (first tap). The
  // shell can also be mounted on wide screens via the persisted phone
  // mode, where fullscreen must never engage.
  // Both hooks unconditionally (React #310/#300: short-circuiting the
  // second call changed the hook count at the 480px boundary).
  const mobileWidth = useIsMobile();
  const narrowPhone = useIsNarrowPhone();
  const isMobileWidth = mobileWidth || narrowPhone;
  usePhoneAutoFullscreen(isMobileWidth);
  const settings = useOsSettings();
  const wallpaper = wallpaperOf(settings);
  const { installed } = useInstalledApps();
  const { justInstalled } = useInstallFlow();
  // User-made apps (Dev Studio) join the home grid like any app.
  const userDefs = useUserAppDefs();
  const supporterUnlocked = useSupporterAppUnlocked();
  // Hidden apps (ad-gate reward) join only while unlocked here.
  // Developer mode counts as unlocked (lib/supporterRewards
  // bypass, 2026-12-15).
  const allApps = useMemo(
    () => [...APPS, ...(supporterUnlocked ? HIDDEN_APPS : []), ...userDefs],
    [userDefs, supporterUnlocked],
  );
  const [showHome, setShowHome] = useState(true);
  const bottomSwipeRef = useRef<{ x: number; y: number } | null>(null);
  /** App drawer (Android) / Spotlight (iOS) overlay state. */
  const [drawerOpen, setDrawerOpen] = useState(false);
  /** Android Recents (app switcher) overlay state. */
  const [recentsOpen, setRecentsOpen] = useState(false);
  const [drawerQuery, setDrawerQuery] = useState("");
  const now = useClock();

  /* phone folders state */
  const [homeState, setHomeState] = useState<PhoneHomeState>(() => loadPhoneHome());
  const [editMode, setEditMode] = useState(false);
  const [sheet, setSheet] = useState<PhoneSheet | null>(null);
  const [nameInput, setNameInput] = useState("");
  useEffect(() => {
    try {
      localStorage.setItem(PHONE_HOME_KEY, JSON.stringify(homeState));
    } catch {
      /* storage blocked — folders just won't persist */
    }
  }, [homeState]);

  // Long-press fires on RELEASE (not while still holding): opening
  // the sheet mid-press would put the backdrop under the finger and
  // the release click would instantly close it again. A press held
  // >= 550ms counts as a long-press; its trailing click is suppressed.
  const lpPressRef = useRef<{ at: number; fn: () => void } | null>(null);
  const lpFiredAtRef = useRef(0);
  const sheetOpenedAtRef = useRef(0);
  useEffect(() => {
    if (sheet) sheetOpenedAtRef.current = Date.now();
  }, [sheet]);
  const startLongPress = (fn: () => void) => {
    lpPressRef.current = { at: Date.now(), fn };
  };
  const endLongPress = () => {
    const press = lpPressRef.current;
    lpPressRef.current = null;
    if (press && Date.now() - press.at >= 550) {
      lpFiredAtRef.current = Date.now();
      press.fn();
    }
  };
  const cancelLongPress = () => {
    lpPressRef.current = null;
  };
  const wasLongPress = () => Date.now() - lpFiredAtRef.current < 600;

  const openApp = (app: (typeof APPS)[number]) => {
    const win = [...wm.windows]
      .filter((w) => w.appId === app.id)
      .sort((a, b) => b.z - a.z)[0];
    if (win) wm.focusWindow(win.id);
    else wm.openWindow(app.id, appTitle(app), app.icon);
    setShowHome(false);
  };

  /* Reconcile stored folders/order with the installed set. */
  const installedIds = new Set([...installed, ...userDefs.map((d) => d.id)]);
  const foldersNow: PhoneFolder[] = homeState.folders.map((f) => ({
    ...f,
    appIds: f.appIds.filter((id) => installedIds.has(id)),
  }));
  const folderById = new Map(foldersNow.map((f) => [f.id, f]));
  const inFolder = new Set(foldersNow.flatMap((f) => f.appIds));
  const orderNow: string[] = [];
  for (const entry of homeState.order) {
    if (entry.startsWith("folder:") && folderById.has(entry.slice(7))) orderNow.push(entry);
    else if (entry.startsWith("app:")) {
      const id = entry.slice(4);
      if (installedIds.has(id) && !inFolder.has(id)) orderNow.push(entry);
    }
  }
  for (const f of foldersNow) {
    const entry = `folder:${f.id}`;
    if (!orderNow.includes(entry)) orderNow.push(entry);
  }
  for (const a of allApps) {
    if (installedIds.has(a.id) && !inFolder.has(a.id) && !orderNow.includes(`app:${a.id}`)) {
      orderNow.push(`app:${a.id}`);
    }
  }
  const folderOfApp = (appId: string) => foldersNow.find((f) => f.appIds.includes(appId));

  const mutate = (fn: (s: PhoneHomeState) => PhoneHomeState) =>
    setHomeState((s) => fn(structuredClone(s) as PhoneHomeState));

  const moveAppToFolder = (appId: string, folderId: string) =>
    mutate((s) => {
      for (const f of s.folders) f.appIds = f.appIds.filter((id) => id !== appId);
      const target = s.folders.find((f) => f.id === folderId);
      if (target) target.appIds.push(appId);
      s.order = s.order.filter((e) => e !== `app:${appId}`);
      return s;
    });

  const removeAppFromFolder = (appId: string) =>
    mutate((s) => {
      for (const f of s.folders) f.appIds = f.appIds.filter((id) => id !== appId);
      if (!s.order.includes(`app:${appId}`)) s.order.push(`app:${appId}`);
      return s;
    });

  const createFolder = (name: string, appId?: string) => {
    const id = newFolderId();
    mutate((s) => {
      s.folders.push({ id, name: name || t("フォルダ"), appIds: [] });
      s.order.push(`folder:${id}`);
      if (appId) {
        for (const f of s.folders) f.appIds = f.appIds.filter((x) => x !== appId);
        s.folders[s.folders.length - 1].appIds.push(appId);
        s.order = s.order.filter((e) => e !== `app:${appId}`);
      }
      return s;
    });
    return id;
  };

  const renameFolder = (folderId: string, name: string) =>
    mutate((s) => {
      const f = s.folders.find((x) => x.id === folderId);
      if (f && name) f.name = name;
      return s;
    });

  const deleteFolder = (folderId: string) =>
    mutate((s) => {
      const f = s.folders.find((x) => x.id === folderId);
      if (f) {
        for (const appId of f.appIds) {
          if (!s.order.includes(`app:${appId}`)) s.order.push(`app:${appId}`);
        }
      }
      s.folders = s.folders.filter((x) => x.id !== folderId);
      s.order = s.order.filter((e) => e !== `folder:${folderId}`);
      return s;
    });

  // Drag-reorder in edit mode (2026-12-13, owner request — all
  // themes): the iOS/Android idiom. Long-press enters edit mode;
  // in edit mode an icon can be dragged and the rest slide over
  // live, and dropping an app on a folder files it in. The order
  // persists in the same homeState. Engaging a drag cancels the
  // long-press tracker so the two never fire together.
  const orderNowRef = useRef<string[]>([]);
  orderNowRef.current = orderNow;
  const homeDrag = useHomeDrag({
    enabled: editMode,
    order: () => orderNowRef.current,
    onReorder: (next) => setHomeState((s) => ({ ...s, order: next })),
    onDropOnFolder: (appId, folderId) => moveAppToFolder(appId, folderId),
    onDragStart: () => cancelLongPress(),
  });

  // Opening or focusing an app leaves the home screen.
  useEffect(() => {
    if (wm.activeId) setShowHome(false);
  }, [wm.activeId]);

  // (The home grid renders from orderNow — see the folders block
  // above — which reconciles folders/order against `installed`.)
  const dockApps = settings.pinnedApps
    .map((id) => allApps.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => a !== undefined && installed.includes(a.id))
    .slice(0, 4);

  /** App drawer (Android) / Spotlight (iOS): every installed app,
   *  query-filtered with the same matcher the launchers use. */
  const drawerApps = allApps
    .filter((a) => installedIds.has(a.id))
    .filter((a) => !drawerQuery.trim() || appMatchesQuery(a, drawerQuery));

  const openDrawer = () => {
    setDrawerQuery("");
    setDrawerOpen(true);
  };

  // Drawer dismissal must also clear the query and be reachable by
  // keyboard: the drawer input is auto-focused, and StartMenu /
  // Taskbar search both clear + close on Escape, but this input had
  // no key handler at all, so Escape did nothing and the stale query
  // survived closes via the ✕ button (only openDrawer reset it).
  const closeDrawer = () => {
    setDrawerQuery("");
    setDrawerOpen(false);
  };

  const topWin = [...wm.windows]
    .filter((w) => !w.minimized)
    .sort((a, b) => b.z - a.z)[0];
  const inApp = !showHome && !!topWin;
  // M-2 (2026-12-31 handson): publish that the phone shell is mounted
  // and whether a full-screen app is in front, so the desktop
  // wrapper's fixed corner widgets (QuickDock, the quick-rating card)
  // hide while an app is open — they used to cover the app's bottom
  // buttons at 390px.
  useEffect(() => {
    setPhoneShellActive(true);
    return () => {
      setPhoneShellActive(false);
      setPhoneShellInApp(false);
    };
  }, []);
  useEffect(() => {
    setPhoneShellInApp(inApp);
    return () => setPhoneShellInApp(false);
  }, [inApp]);

  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");

  // Themed panel entry (2026-12-02): on the iOS / Android skins the
  // status bar is the way into the notification shade / control
  // centre (components/ThemedPanel), like on the real OSes. The
  // generic skin keeps its plain status bar.
  const notifications = useNotifications();
  const unreadCount = notifications.filter((n) => !n.read).length;
  const panelTrigger = variant !== "generic";
  // Top-edge pull (2026-12-03): dragging down from the status bar
  // pulls the shade / control centre open with the finger, like
  // the real pad OSes; a plain tap on the bar still toggles it.
  const shadePull = useShadePullGesture(300);
  const onStatusBarClick = () => {
    if (!shadePull.shouldSuppressClick()) toggleThemedPanel();
  };

  const toDesktop = () => {
    if (onExitToDesktop) onExitToDesktop();
    else updateSettings({ shellMode: "desktop" });
  };

  // Android Recents card physics (2026-12-03): a card follows an
  // upward drag with edge resistance and dismisses on release
  // past the threshold (or on an upward flick), springing back
  // otherwise; the horizontal scroll parallaxes the off-centre
  // cards (scale / fade on the inner wrapper, so it never fights
  // the drag transform on the card itself). Direct DOM writes,
  // WAAPI for the settle — the shell's usual drag pattern.
  const recentsDragRef = useRef<{
    winId: string;
    startY: number;
    dy: number;
    engaged: boolean;
    lastY: number;
    lastT: number;
    vy: number;
  } | null>(null);
  const recentsSuppressUntil = useRef(0);
  const recentsScrollRef = useRef<HTMLDivElement | null>(null);
  const onRecentsScroll = () => {
    const c = recentsScrollRef.current;
    if (!c) return;
    const center = c.scrollLeft + c.clientWidth / 2;
    for (const child of Array.from(c.children) as HTMLElement[]) {
      const inner = child.querySelector<HTMLElement>("[data-recents-inner]");
      if (!inner) continue;
      const cc = child.offsetLeft + child.offsetWidth / 2;
      const d = Math.min(1, Math.abs(cc - center) / Math.max(1, child.offsetWidth));
      inner.style.transform = `scale(${1 - d * 0.07})`;
      inner.style.opacity = `${1 - d * 0.35}`;
    }
  };
  const onRecentCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    recentsDragRef.current = {
      winId: e.currentTarget.dataset.winId ?? "",
      startY: e.clientY,
      dy: 0,
      engaged: false,
      lastY: e.clientY,
      lastT: performance.now(),
      vy: 0,
    };
  };
  const onRecentCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = recentsDragRef.current;
    if (!s || s.winId !== e.currentTarget.dataset.winId) return;
    const el = e.currentTarget;
    const dy = e.clientY - s.startY;
    const nowMs = performance.now();
    if (nowMs > s.lastT) {
      s.vy = s.vy * 0.6 + ((e.clientY - s.lastY) / (nowMs - s.lastT)) * 0.4;
      s.lastY = e.clientY;
      s.lastT = nowMs;
    }
    if (!s.engaged) {
      if (dy < -8) {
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
    // Resistance past -180px: extra travel is damped, like the
    // real recents edge.
    const eff = dy > -180 ? dy : -180 + (dy + 180) * 0.35;
    el.style.transition = "none";
    el.style.transform = `translateY(${eff}px)`;
    el.style.opacity = `${1 - Math.min(0.45, Math.abs(eff) / 480)}`;
  };
  const onRecentCardPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = recentsDragRef.current;
    recentsDragRef.current = null;
    if (!s || !s.engaged || s.winId !== e.currentTarget.dataset.winId) return;
    const el = e.currentTarget;
    recentsSuppressUntil.current = Date.now() + 350;
    if (s.dy < -110 || s.vy < -0.5) {
      const winId = s.winId;
      const anim = el.animate(
        [
          { transform: el.style.transform || "translateY(0px)", opacity: el.style.opacity || "1" },
          { transform: "translateY(-112%)", opacity: "0" },
        ],
        { duration: 180, easing: "ease-in" },
      );
      anim.onfinish = () => wm.closeWindow(winId);
    } else {
      const anim = el.animate(
        [
          { transform: el.style.transform || "translateY(0px)", opacity: el.style.opacity || "1" },
          { transform: "translateY(0px)", opacity: "1" },
        ],
        { duration: 340, easing: "cubic-bezier(0.32, 1.25, 0.64, 1)" },
      );
      anim.onfinish = () => {
        el.style.transform = "";
        el.style.opacity = "";
        el.style.transition = "";
      };
    }
  };

  return (
    <div
      data-tour="desktop"
      data-phone-shell={variant}
      className="relative h-full w-full overflow-hidden"
      onTouchStart={(e) => {
        const tch = e.touches[0];
        // Swipe up from the bottom edge → back to home (2026-12-28).
        bottomSwipeRef.current =
          tch && window.innerHeight - tch.clientY < 36
            ? { x: tch.clientX, y: tch.clientY }
            : null;
      }}
      onTouchEnd={(e) => {
        const s = bottomSwipeRef.current;
        bottomSwipeRef.current = null;
        if (!s || !inApp) return;
        const tch = e.changedTouches[0];
        if (tch && Math.abs(tch.clientX - s.x) < 60 && s.y - tch.clientY > 50) {
          setShowHome(true);
        }
      }}
    >
      {/* Wave 12 wallpaper layer (same rule as the desktop): the
          blur / dim filter applies here only — home icons and
          full-screen apps above it stay sharp. Oversized by 32px
          so blurred edges never show. */}
      <div
        aria-hidden
        className={`pointer-events-none absolute ${wallpaper.className}`}
        style={{
          inset: -32,
          backgroundImage: settings.wallpaperImage ? `url(${settings.wallpaperImage})` : undefined,
          backgroundSize: "cover",
          backgroundPosition: "center",
          filter: wallpaperFxFilter(settings),
        }}
      >
        {/* Wave 8 live wallpaper layer (same rule as the desktop:
            a custom image wins over it). */}
        {!settings.wallpaperImage && isLiveWallpaperId(settings.wallpaperId) && (
          <LiveWallpaper wallpaperId={settings.wallpaperId} />
        )}
        <div className={`absolute -left-32 -top-32 h-96 w-96 rounded-full blur-3xl ${wallpaper.glowA}`} />
        <div className={`absolute -bottom-40 right-10 h-[28rem] w-[28rem] rounded-full blur-3xl ${wallpaper.glowB}`} />
      </div>


      {/* status bar (skinned per variant: iOS gets the Dynamic
          Island pill and a semibold clock, Android drops the
          centre label like a Pixel status bar) */}
      <div
        {...(panelTrigger ? shadePull.handlers : {})}
        className={`absolute inset-x-0 top-0 z-30 flex h-8 items-center justify-between px-4 text-xs font-medium text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.8)] ${panelTrigger ? "touch-none" : ""}`}
      >
        {panelTrigger ? (
          <button
            className={`relative after:absolute after:-inset-y-3 after:inset-x-0 after:content-[''] ${variant === "ios" ? "font-semibold tabular-nums" : "font-mono tabular-nums"}`}
            onClick={onStatusBarClick}
            title={t("通知とクイック設定")}
            aria-label={t("通知とクイック設定")}
          >
            {hh}:{mm}
          </button>
        ) : (
          <span className="font-mono tabular-nums">
            {hh}:{mm}
          </span>
        )}
        {variant === "generic" && <span className="text-white/80">Web OS</span>}
        {panelTrigger ? (
          <button
            className="relative flex items-center gap-1.5 rounded-full px-1 py-0.5 after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']"
            onClick={onStatusBarClick}
            title={t("通知とクイック設定")}
            aria-label={t("通知とクイック設定")}
          >
            <LucideGlyph name="signal" size={14} />
            {/* Real battery (the decorative 🔋 emoji that used to
                sit here was a fake gauge — removed). Renders
                nothing where the Battery API is unavailable. */}
            <BatteryIndicator variant="statusbar" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>
        ) : (
          <span className="flex items-center gap-1.5">
            <LucideGlyph name="signal" size={14} />
            <BatteryIndicator variant="statusbar" />
          </span>
        )}
      </div>
      {variant === "ios" && (
        <div
          className="pointer-events-none absolute left-1/2 top-1.5 z-30 h-[22px] w-24 -translate-x-1/2 rounded-full bg-black shadow ring-1 ring-white/10"
          aria-hidden
        />
      )}

      {/* full-screen app layer: every window stays mounted, only the
          topmost non-minimized one is visible */}
      {wm.windows.map((win) => {
        const visible = inApp && topWin?.id === win.id;
        return (
          <section
            key={win.id}
            className="absolute inset-x-0 bottom-14 top-8 flex-col bg-slate-900 text-slate-100"
            style={{ display: visible ? "flex" : "none" }}
            aria-hidden={!visible}
          >
            <header
              className={`flex h-12 shrink-0 items-center gap-1 pr-3 ${
                variant === "ios"
                  ? "bg-white/10 backdrop-blur-xl"
                  : variant === "android"
                    ? "bg-[#202124]"
                    : "bg-[#20262e]"
              }`}
            >
              <button
                className="flex h-12 w-11 shrink-0 items-center justify-center text-3xl leading-none text-slate-100 hover:bg-white/10 active:bg-white/15"
                onClick={() => setShowHome(true)}
                title={t("ホームに戻る")}
                aria-label={t("ホームに戻る")}
              >
                ‹
              </button>
              <AppIcon appId={win.appId} size={20} fallback={win.icon} />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{win.title}</span>
            </header>
            <div className="phone-app relative min-h-0 flex-1" data-app={win.appId}>
              <PhoneLayoutProvider>{renderApp(win.appId)}</PhoneLayoutProvider>
            </div>
          </section>
        );
      })}

      {/* home screen */}
      {(!inApp || showHome) && (
        <div className="absolute inset-x-0 bottom-14 top-8 z-20 flex flex-col">
          {editMode && (
            <div className="mx-auto flex w-full max-w-[30rem] items-center gap-2 px-3 pb-1 pt-2">
              <span className="flex-1 text-xs font-semibold text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]">
                {t("編集中：ドラッグで並べ替え、タップで操作メニューが開きます")}</span>
              <button
                className="rounded-full bg-white/20 px-3 py-1.5 text-xs font-bold text-white backdrop-blur hover:bg-white/30"
                onClick={() => {
                  setNameInput("");
                  setSheet({ type: "createFolder" });
                }}
              >
                {t("＋ フォルダ")}</button>
              <button
                className="rounded-full bg-sky-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-400"
                onClick={() => setEditMode(false)}
              >
                {t("完了")}</button>
            </div>
          )}
          {variant === "android" && (
            <div className="mx-auto w-full max-w-[30rem] px-4 pb-1 pt-3 text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.6)]">
              <p className="text-[15px] font-medium">
                {now.getMonth() + 1}月{now.getDate()}日（{["日", "月", "火", "水", "木", "金", "土"][now.getDay()]}）
              </p>
            </div>
          )}
          {/* Generic phone home has no search pill of its own (iOS /
              Android bring theirs above the dock): the compact theme-
              matched DiscoverBar sits here, below the status bar and
              clear of the dock / QuickDock (2026-12-30 owner UI pass). */}
          {variant === "generic" && (
            <div className="pt-2">
              <DiscoverBar inline />
            </div>
          )}
          <div className="mx-auto grid w-full max-w-[30rem] flex-1 grid-cols-4 content-start gap-1 overflow-y-auto px-2 pt-2">
            {orderNow.map((entry) => {
              if (entry.startsWith("folder:")) {
                const folder = folderById.get(entry.slice(7));
                if (!folder) return null;
                const members = folder.appIds
                  .map((id) => allApps.find((a) => a.id === id))
                  .filter((a): a is NonNullable<typeof a> => !!a);
                return (
                  <button
                    key={entry}
                    data-home-entry={entry}
                    className={`relative flex h-24 w-full flex-col items-center justify-start gap-1 rounded-2xl px-1 py-2 text-slate-100 hover:bg-white/10 active:bg-white/15 ${
                      editMode ? "touch-none" : ""
                    } ${homeDrag.drag?.entry === entry ? "opacity-40" : ""} ${
                      homeDrag.drag?.overFolder && homeDrag.drag?.overEntry === entry
                        ? "bg-sky-400/30 ring-2 ring-sky-300"
                        : ""
                    }`}
                    onPointerDown={(e) => {
                      startLongPress(() => {
                        setEditMode(true);
                        setSheet({ type: "folderMenu", folderId: folder.id });
                      });
                      homeDrag.start(entry)(e);
                    }}
                    onPointerUp={endLongPress}
                    onPointerLeave={cancelLongPress}
                    onPointerCancel={cancelLongPress}
                    onClick={() => {
                      if (wasLongPress() || homeDrag.wasDrag()) return;
                      if (editMode) setSheet({ type: "folderMenu", folderId: folder.id });
                      else setSheet({ type: "folder", folderId: folder.id });
                    }}
                  >
                    <span className="grid h-[52px] w-[52px] grid-cols-2 gap-0.5 rounded-[14px] bg-white/25 p-1 ring-1 ring-white/30 backdrop-blur">
                      {members.slice(0, 4).map((m) => (
                        <AppIcon key={m.id} appId={m.id} size={22} />
                      ))}
                      {members.length === 0 && (
                        <span className="col-span-2 flex items-center justify-center text-lg"><LucideGlyph name="folder-open" size={18} color="#fff" /></span>
                      )}
                    </span>
                    <span className="w-full truncate text-center text-[11px] font-medium leading-tight [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]">
                      {folder.name}
                    </span>
                    {editMode && (
                      <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-white/85 text-[10px] text-slate-700">
                        ⋯
                      </span>
                    )}
                  </button>
                );
              }
              const app = allApps.find((a) => a.id === entry.slice(4));
              if (!app) return null;
              const running = wm.windows.some((w) => w.appId === app.id);
              return (
                <button
                  key={entry}
                  data-home-entry={entry}
                  className={`relative flex h-24 w-full flex-col items-center justify-start gap-1 rounded-2xl px-1 py-2 text-slate-100 hover:bg-white/10 active:bg-white/15 ${
                    editMode ? "touch-none" : ""
                  } ${homeDrag.drag?.entry === entry ? "opacity-40" : ""}`}
                  onPointerDown={(e) => {
                    startLongPress(() => {
                      setEditMode(true);
                      setSheet({ type: "appMenu", appId: app.id });
                    });
                    homeDrag.start(entry)(e);
                  }}
                  onPointerUp={endLongPress}
                  onPointerLeave={cancelLongPress}
                  onPointerCancel={cancelLongPress}
                  onClick={() => {
                    if (wasLongPress() || homeDrag.wasDrag()) return;
                    if (editMode) {
                      setSheet({ type: "appMenu", appId: app.id });
                      return;
                    }
                    openApp(app);
                  }}
                >
                  <AppIcon
                    appId={app.id}
                    size={52}
                    className={justInstalled.has(app.id) ? "app-just-installed" : ""}
                  />
                  <span className="w-full truncate text-center text-[11px] font-medium leading-tight [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]">
                    {appTitle(app)}
                  </span>
                  {running && <span className="absolute bottom-1 h-1.5 w-1.5 rounded-full bg-white/90" />}
                  {editMode && (
                    <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-white/85 text-[10px] text-slate-700">
                      ⋯
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Floating clone following the finger during an
              edit-mode home drag (lib/homeDrag). */}
          {homeDrag.drag &&
            (() => {
              const d = homeDrag.drag;
              const folder = d.entry.startsWith("folder:")
                ? folderById.get(d.entry.slice(7))
                : undefined;
              const app = d.entry.startsWith("app:")
                ? allApps.find((a) => a.id === d.entry.slice(4))
                : undefined;
              if (!folder && !app) return null;
              const members = folder
                ? folder.appIds
                    .map((id) => allApps.find((a) => a.id === id))
                    .filter((a): a is NonNullable<typeof a> => !!a)
                : [];
              return (
                <div
                  className="pointer-events-none fixed z-[70] flex w-20 -translate-x-1/2 -translate-y-1/2 scale-110 flex-col items-center gap-1 opacity-95"
                  style={{ left: d.x, top: d.y }}
                >
                  {folder ? (
                    <span className="grid h-[52px] w-[52px] grid-cols-2 gap-0.5 rounded-[14px] bg-white/25 p-1 ring-1 ring-white/30 backdrop-blur">
                      {members.slice(0, 4).map((m) => (
                        <AppIcon key={m.id} appId={m.id} size={22} />
                      ))}
                      {members.length === 0 && (
                        <span className="col-span-2 flex items-center justify-center text-lg"><LucideGlyph name="folder-open" size={18} color="#fff" /></span>
                      )}
                    </span>
                  ) : (
                    app && <AppIcon appId={app.id} size={52} />
                  )}
                  <span className="w-full truncate text-center text-[11px] font-medium leading-tight text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]">
                    {folder ? folder.name : app ? appTitle(app) : ""}
                  </span>
                </div>
              );
            })()}

          {/* iOS: the small search pill iOS shows above the dock —
              opens the Spotlight-style overlay */}
          {variant === "ios" && (
            <div className="mb-1.5 flex justify-center">
              <button
                className="flex items-center gap-1 rounded-full bg-white/25 px-3 py-1 text-[11px] font-medium text-white backdrop-blur transition hover:bg-white/35"
                onClick={openDrawer}
              >
                <LucideGlyph name="search" size={14} /> {t("検索")}
              </button>
            </div>
          )}

          {/* dock: pinned apps + the always-present way back to desktop mode.
              Android drops the frosted tray (Pixel pins sit directly
              on the wallpaper) and gets its search pill below instead. */}
          <div data-tour="phone-dock" className="mx-auto mb-2 flex w-full max-w-[30rem] items-center justify-around gap-1 px-3">
            <div
              className={`flex flex-1 items-center justify-around px-2 ${
                variant === "android"
                  ? "py-1"
                  : `py-2 shadow-lg ring-1 ring-white/20 backdrop-blur bg-white/15 ${variant === "ios" ? "rounded-[1.75rem]" : "rounded-3xl"}`
              }`}
            >
              {dockApps.map((app) => (
                <button
                  key={app.id}
                  className="flex h-14 w-14 items-center justify-center rounded-2xl text-3xl hover:bg-white/15 active:bg-white/20"
                  onClick={() => {
                    const win = [...wm.windows]
                      .filter((w) => w.appId === app.id)
                      .sort((a, b) => b.z - a.z)[0];
                    if (win) wm.focusWindow(win.id);
                    else wm.openWindow(app.id, appTitle(app), app.icon);
                    setShowHome(false);
                  }}
                  title={appTitle(app)}
                  aria-label={appTitle(app)}
                >
                  <AppIcon appId={app.id} size={42} />
                </button>
              ))}
              <button
                className="flex h-14 w-14 flex-col items-center justify-center gap-0.5 rounded-2xl bg-sky-600/80 text-white hover:bg-sky-500 active:bg-sky-400"
                onClick={toDesktop}
                title={t("デスクトップモードに戻る")}
                aria-label={t("デスクトップモードに戻る")}
              >
                <LucideGlyph name="monitor" size={24} />
                <span className="text-[11px] font-medium leading-none">{t("デスクトップ")}</span>
              </button>
            </div>
          </div>

          {/* Android: the Google-style search pill under the pinned
              row — opens the app drawer */}
          {variant === "android" && (
            <div className="mx-auto mb-1 w-full max-w-[30rem] px-3">
              <button
                className="flex h-11 w-full items-center gap-3 rounded-full bg-white px-4 text-slate-600 shadow-lg transition hover:bg-slate-50"
                onClick={openDrawer}
                aria-label={t("アプリを検索")}
              >
                <span className="text-[17px] font-bold leading-none" aria-hidden>
                  <span className="text-[#4285f4]">G</span>
                </span>
                <span className="flex-1 text-left text-sm text-slate-500">{t("検索")}</span>
                <span aria-hidden><LucideGlyph name="mic" size={16} color="#5f6368" /></span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* app drawer (Android) / Spotlight (iOS): search + all apps */}
      {drawerOpen && variant !== "generic" && (
        <div
          className={`absolute inset-0 z-50 flex flex-col ${
            variant === "android" ? "bg-[#17181c]/[0.985]" : "bg-slate-950/85 backdrop-blur-2xl"
          }`}
        >
          <div className="mx-auto flex min-h-0 w-full max-w-[30rem] flex-1 flex-col px-3 pb-4 pt-12">
            <div
              className={`flex items-center gap-2 rounded-full px-4 py-2.5 ${
                variant === "android" ? "bg-white text-slate-700" : "bg-white/15 text-white ring-1 ring-white/25"
              }`}
            >
              <LucideGlyph name="search" size={14} />
              <input
                autoFocus
                value={drawerQuery}
                onChange={(e) => setDrawerQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") closeDrawer();
                }}
                placeholder={t("アプリを検索")}
                className={`w-full bg-transparent text-sm focus:outline-none ${
                  variant === "android" ? "placeholder:text-slate-400" : "placeholder:text-slate-300"
                }`}
                aria-label={t("アプリ検索")}
              />
              <button
                className="relative flex h-8 w-8 shrink-0 items-center justify-center text-sm opacity-70 transition after:absolute after:-inset-1 after:content-[''] hover:opacity-100"
                onClick={closeDrawer}
                aria-label={t("閉じる")}
              >
                <LucideGlyph name="x" size={14} />
              </button>
            </div>
            <div className="mt-3 grid min-h-0 flex-1 grid-cols-4 content-start gap-1 overflow-y-auto">
              {drawerApps.map((app) => (
                <button
                  key={app.id}
                  className="flex h-24 w-full flex-col items-center justify-start gap-1 rounded-2xl px-1 py-2 text-slate-100 transition hover:bg-white/10 active:bg-white/15"
                  onClick={() => {
                    closeDrawer();
                    openApp(app);
                  }}
                >
                  <AppIcon appId={app.id} size={52} />
                  <span className="w-full truncate text-center text-[11px] font-medium leading-tight">
                    {appTitle(app)}
                  </span>
                </button>
              ))}
              {drawerApps.length === 0 && (
                <p className="col-span-4 px-2 py-6 text-center text-sm text-slate-400">
                  「{drawerQuery}
                  {t("」に一致するアプリはありません")}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* folder / action sheets (phone folders) */}
      {sheet && (!inApp || showHome) && (
        <div className="absolute inset-0 z-40 flex flex-col justify-end">
          <button
            className="absolute inset-0 bg-black/55"
            aria-label={t("閉じる")}
            onClick={() => {
              // The release that opened this sheet (long-press) must
              // not fall through to the backdrop and close it again.
              if (Date.now() - sheetOpenedAtRef.current < 400) return;
              setSheet(null);
            }}
          />
          <div className="relative max-h-[72%] overflow-y-auto rounded-t-3xl bg-slate-900 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-slate-100 shadow-2xl ring-1 ring-white/15">
            {sheet.type === "folder" &&
              (() => {
                const folder = folderById.get(sheet.folderId);
                if (!folder) return null;
                const members = folder.appIds
                  .map((id) => allApps.find((a) => a.id === id))
                  .filter((a): a is NonNullable<typeof a> => !!a);
                return (
                  <>
                    <div className="mb-3 flex items-center gap-2">
                      <span className="flex flex-1 items-center gap-1.5 truncate text-sm font-bold"><LucideGlyph name="folder-open" size={15} /> {folder.name}</span>
                      <button
                        className="rounded-full bg-white/10 px-3 py-1 text-xs hover:bg-white/20"
                        onClick={() => setSheet(null)}
                      >
                        {t("閉じる")}</button>
                    </div>
                    {members.length === 0 ? (
                      <p className="py-4 text-center text-xs text-slate-400">
                        {t("このフォルダは空です。ホームでアイコンを長押しすると、ここに入れられます。")}</p>
                    ) : (
                      <div className="grid grid-cols-4 gap-1">
                        {members.map((app) => (
                          <button
                            key={app.id}
                            className="flex h-24 w-full flex-col items-center justify-start gap-1 rounded-2xl px-1 py-2 hover:bg-white/10 active:bg-white/15"
                            onPointerDown={() =>
                              startLongPress(() => {
                                setEditMode(true);
                                setSheet({ type: "appMenu", appId: app.id });
                              })
                            }
                            onPointerUp={endLongPress}
                            onPointerLeave={cancelLongPress}
                            onPointerCancel={cancelLongPress}
                            onClick={() => {
                              if (wasLongPress()) return;
                              if (editMode) {
                                setSheet({ type: "appMenu", appId: app.id });
                                return;
                              }
                              setSheet(null);
                              openApp(app);
                            }}
                          >
                            <AppIcon appId={app.id} size={52} />
                            <span className="w-full truncate text-center text-[11px] font-medium leading-tight">
                              {appTitle(app)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                );
              })()}

            {sheet.type === "appMenu" &&
              (() => {
                const app = allApps.find((a) => a.id === sheet.appId);
                if (!app) return null;
                const current = folderOfApp(app.id);
                return (
                  <>
                    <p className="mb-3 flex items-center gap-2 text-sm font-bold">
                      <AppIcon appId={app.id} size={24} /> {appTitle(app)}
                      {current && (
                        <span className="text-xs font-normal text-slate-400">
                          （<LucideGlyph name="folder-open" size={13} /> {current.name} {t("の中）")}</span>
                      )}
                    </p>
                    <div className="flex flex-col gap-2">
                      <button
                        className="rounded-xl bg-white/10 px-4 py-3 text-left text-sm hover:bg-white/15"
                        onClick={() => setSheet({ type: "pickFolder", appId: app.id })}
                      >
                        {<I18nText jp={"フォルダに入れる"} />}{current ? t("（移動）") : ""}
                      </button>
                      {current && (
                        <button
                          className="rounded-xl bg-white/10 px-4 py-3 text-left text-sm hover:bg-white/15"
                          onClick={() => {
                            removeAppFromFolder(app.id);
                            setSheet(null);
                          }}
                        >
                          {<I18nText jp={"フォルダから出す"} />}</button>
                      )}
                      <button
                        className="rounded-xl bg-white/10 px-4 py-3 text-left text-sm hover:bg-white/15"
                        onClick={() => {
                          requestIconPicker(app.id);
                          setSheet(null);
                        }}
                      >
                        {t("アイコンを変更")}</button>
                      <button
                        className="rounded-xl bg-white/5 px-4 py-3 text-left text-sm text-slate-300 hover:bg-white/10"
                        onClick={() => setSheet(null)}
                      >
                        {t("キャンセル")}</button>
                    </div>
                  </>
                );
              })()}

            {sheet.type === "pickFolder" && (
              <>
                <p className="mb-3 text-sm font-bold">{t("どのフォルダに入れますか？")}</p>
                <div className="flex flex-col gap-2">
                  {foldersNow.map((f) => (
                    <button
                      key={f.id}
                      className="rounded-xl bg-white/10 px-4 py-3 text-left text-sm hover:bg-white/15"
                      onClick={() => {
                        moveAppToFolder(sheet.appId, f.id);
                        setSheet(null);
                      }}
                    >
                      <span className="inline-flex items-center gap-1.5"><LucideGlyph name="folder-open" size={14} /> {f.name}</span>
                      <span className="ml-2 text-xs text-slate-400">{f.appIds.length} {t("個")}</span>
                    </button>
                  ))}
                  <button
                    className="rounded-xl bg-sky-600/80 px-4 py-3 text-left text-sm font-semibold hover:bg-sky-500"
                    onClick={() => {
                      setNameInput("");
                      setSheet({ type: "createFolder", appId: sheet.appId });
                    }}
                  >
                    {t("＋ 新しいフォルダを作る")}</button>
                  <button
                    className="rounded-xl bg-white/5 px-4 py-3 text-left text-sm text-slate-300 hover:bg-white/10"
                    onClick={() => setSheet({ type: "appMenu", appId: sheet.appId })}
                  >
                    {t("戻る")}</button>
                </div>
              </>
            )}

            {sheet.type === "folderMenu" &&
              (() => {
                const folder = folderById.get(sheet.folderId);
                if (!folder) return null;
                return (
                  <>
                    <p className="mb-3 flex items-center gap-1.5 text-sm font-bold"><LucideGlyph name="folder-open" size={15} /> {folder.name}</p>
                    <div className="flex flex-col gap-2">
                      <button
                        className="rounded-xl bg-white/10 px-4 py-3 text-left text-sm hover:bg-white/15"
                        onClick={() => setSheet({ type: "folder", folderId: folder.id })}
                      >
                        {t("開く")}</button>
                      <button
                        className="rounded-xl bg-white/10 px-4 py-3 text-left text-sm hover:bg-white/15"
                        onClick={() => {
                          setNameInput(folder.name);
                          setSheet({ type: "renameFolder", folderId: folder.id });
                        }}
                      >
                        {<I18nText jp={"名前を変更"} />}</button>
                      <button
                        className="rounded-xl bg-red-500/20 px-4 py-3 text-left text-sm text-red-200 hover:bg-red-500/30"
                        onClick={() => {
                          deleteFolder(folder.id);
                          setSheet(null);
                        }}
                      >
                        {<I18nText jp={"フォルダを削除（中身はホームに戻ります）"} />}</button>
                      <button
                        className="rounded-xl bg-white/5 px-4 py-3 text-left text-sm text-slate-300 hover:bg-white/10"
                        onClick={() => setSheet(null)}
                      >
                        {t("キャンセル")}</button>
                    </div>
                  </>
                );
              })()}

            {(sheet.type === "createFolder" || sheet.type === "renameFolder") && (
              <>
                <p className="mb-3 text-sm font-bold">
                  {sheet.type === "createFolder" ? t("新しいフォルダ") : t("フォルダ名を変更")}
                </p>
                <input
                  autoFocus
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && nameInput.trim()) {
                      if (sheet.type === "createFolder") createFolder(nameInput.trim(), sheet.appId);
                      else renameFolder(sheet.folderId, nameInput.trim());
                      setSheet(null);
                    }
                    if (e.key === "Escape") setSheet(null);
                  }}
                  placeholder={t("フォルダ名")}
                  maxLength={30}
                  className="w-full rounded-xl bg-white/10 px-4 py-3 text-sm text-white outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2"
                />
                <div className="mt-3 flex gap-2">
                  <button
                    className="flex-1 rounded-xl bg-sky-500 px-4 py-3 text-sm font-bold hover:bg-sky-400 disabled:opacity-40"
                    disabled={!nameInput.trim()}
                    onClick={() => {
                      if (sheet.type === "createFolder") createFolder(nameInput.trim(), sheet.appId);
                      else renameFolder(sheet.folderId, nameInput.trim());
                      setSheet(null);
                    }}
                  >
                    {sheet.type === "createFolder" ? t("作成する") : t("変更する")}
                  </button>
                  <button
                    className="rounded-xl bg-white/5 px-4 py-3 text-sm text-slate-300 hover:bg-white/10"
                    onClick={() => setSheet(null)}
                  >
                    {t("キャンセル")}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Android Recents (app switcher): every open window as a
          card — tap to switch, × to close, "全て閉じる" like the
          real Pixel recents (added 2026-12-03, theme fidelity). */}
      {variant === "android" && recentsOpen && (
        <div className="absolute inset-0 z-50 flex flex-col bg-[#17181c]/[0.985] text-slate-100 backdrop-blur">
          <div className="flex items-center justify-between px-5 pb-1 pt-12">
            <p className="text-base font-semibold">{t("最近使ったアプリ")}</p>
            <button
              className="relative flex h-9 w-9 items-center justify-center rounded-full text-lg after:absolute after:-inset-0.5 after:content-[''] hover:bg-white/10"
              onClick={() => setRecentsOpen(false)}
              aria-label={t("閉じる")}
            >
              <LucideGlyph name="x" size={16} />
            </button>
          </div>
          {wm.windows.length === 0 ? (
            <p className="px-5 pt-8 text-sm text-slate-400">{t("開いているアプリはありません")}</p>
          ) : (
            <>
              <div
                ref={recentsScrollRef}
                onScroll={onRecentsScroll}
                className="flex flex-1 snap-x snap-mandatory items-center gap-4 overflow-x-auto px-6 py-4"
              >
                {[...wm.windows]
                  .sort((a, b) => b.z - a.z)
                  .map((w) => {
                    const def = allApps.find((a) => a.id === w.appId);
                    const name = def ? appTitle(def) : w.title;
                    return (
                      <div
                        key={w.id}
                        data-win-id={w.id}
                        role="button"
                        tabIndex={0}
                        aria-label={name}
                        onPointerDown={onRecentCardPointerDown}
                        onPointerMove={onRecentCardPointerMove}
                        onPointerUp={onRecentCardPointerEnd}
                        onPointerCancel={onRecentCardPointerEnd}
                        className={`flex h-[62%] w-[78%] max-w-80 shrink-0 cursor-pointer touch-pan-x snap-center flex-col overflow-hidden rounded-[1.75rem] bg-[#26282e] ring-1 ring-white/12 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 active:scale-[0.98] ${
                          w.minimized ? "opacity-60" : ""
                        }`}
                        onClick={() => {
                          if (Date.now() < recentsSuppressUntil.current) return;
                          wm.focusWindow(w.id);
                          setShowHome(false);
                          setRecentsOpen(false);
                        }}
                        onKeyDown={(e) => {
                          // Only the card itself, not the inner
                          // close button (its own Enter/Space
                          // handling must not also open the card).
                          if (e.target !== e.currentTarget) return;
                          if (e.key !== "Enter" && e.key !== " ") return;
                          e.preventDefault();
                          if (Date.now() < recentsSuppressUntil.current) return;
                          wm.focusWindow(w.id);
                          setShowHome(false);
                          setRecentsOpen(false);
                        }}
                      >
                        <div data-recents-inner className="flex h-full flex-col">
                          <div className="flex items-center gap-2 px-4 py-3">
                            <AppIcon appId={w.appId} size={22} fallback={w.icon} />
                            <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
                            <button
                              className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-300 transition after:absolute after:-inset-1 after:content-[''] hover:bg-white/15 hover:text-white"
                              onClick={(e) => {
                                e.stopPropagation();
                                wm.closeWindow(w.id);
                              }}
                              title={t("アプリを閉じる")}
                              aria-label={t("アプリを閉じる")}
                            >
                              <LucideGlyph name="x" size={12} />
                            </button>
                          </div>
                          <div className="flex flex-1 flex-col items-center justify-center gap-3 pb-8">
                            <AppIcon appId={w.appId} size={64} fallback={w.icon} />
                            <span className="px-4 text-center text-sm text-slate-300">{name}</span>
                            {w.minimized && <span className="text-xs text-slate-500">{t("最小化中")}</span>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
              <div className="flex justify-center pb-20">
                <button
                  className="rounded-full bg-white/12 px-5 py-2.5 text-sm font-medium ring-1 ring-white/15 transition hover:bg-white/20"
                  onClick={() => {
                    for (const w of [...wm.windows]) wm.closeWindow(w.id);
                    setRecentsOpen(false);
                    setShowHome(true);
                  }}
                >
                  {t("全て閉じる")}</button>
              </div>
            </>
          )}
        </div>
      )}

      {/* bottom nav bar while an app is open: home is always one tap away */}
      {inApp && (
        <nav
          className={`absolute inset-x-0 bottom-0 z-30 flex h-14 items-stretch justify-around pb-[env(safe-area-inset-bottom)] text-slate-100 shadow-[0_-1px_0_rgba(255,255,255,0.12)] backdrop-blur ${
            variant === "ios" ? "bg-black/55 backdrop-blur-xl" : variant === "android" ? "bg-[#202124]/95" : "bg-[#101418]/95"
          }`}
        >
          <button
            className="flex flex-1 flex-col items-center justify-center gap-0.5 hover:bg-white/10"
            onClick={() => setShowHome(true)}
            aria-label={t("ホーム")}
          >
            <span className="text-xl leading-none">⌂</span>
            {variant === "generic" && <span className="text-[10px]">{t("ホーム")}</span>}
          </button>
          {variant === "android" && (
            <button
              className="flex flex-1 flex-col items-center justify-center gap-0.5 hover:bg-white/10"
              onClick={() => setRecentsOpen(true)}
              aria-label={t("最近使ったアプリ")}
            >
              <span className="block h-[17px] w-[17px] rounded-[4px] border-[2.5px] border-current" aria-hidden />
            </button>
          )}
          <button
            className="flex flex-1 flex-col items-center justify-center gap-0.5 hover:bg-white/10"
            onClick={() => {
              if (topWin) wm.minimizeWindow(topWin.id);
              setShowHome(true);
            }}
            aria-label={t("アプリをしまってホームへ")}
          >
            <span className="text-xl leading-none">▽</span>
            {variant === "generic" && <span className="text-[10px]">{t("しまう")}</span>}
          </button>
          <button
            className="flex flex-1 flex-col items-center justify-center gap-0.5 hover:bg-white/10"
            onClick={() => {
              if (topWin) wm.closeWindow(topWin.id);
              setShowHome(true);
            }}
            aria-label={t("アプリを閉じる")}
          >
            <span className="text-xl leading-none"><LucideGlyph name="x" size={19} /></span>
            {variant === "generic" && <span className="text-[10px]">{t("閉じる")}</span>}
          </button>
          <button
            className="flex flex-1 flex-col items-center justify-center gap-0.5 hover:bg-white/10"
            onClick={toDesktop}
            aria-label={t("デスクトップモードに戻る")}
          >
            <span className="text-xl leading-none"><LucideGlyph name="monitor" size={19} /></span>
            {variant === "generic" && <span className="text-[10px]">{t("デスクトップ")}</span>}
          </button>
        </nav>
      )}

      {/* home indicator (iOS) / gesture bar (Android), shown over
          the in-app nav as well as on the home screen */}
      {variant !== "generic" && (
        <div className="pointer-events-none absolute inset-x-0 bottom-1 z-40 flex justify-center">
          <span className={`rounded-full bg-white/80 ${variant === "ios" ? "h-[5px] w-36" : "h-[4px] w-28 bg-white/70"}`} />
        </div>
      )}

      {/* spacer bar under the home screen so the dock never collides
          with the edge; also the home screen's own bottom strip */}
      {!inApp && variant === "generic" && (
        <div className="absolute inset-x-0 bottom-0 z-10 flex h-14 items-center justify-center pb-[env(safe-area-inset-bottom)] text-[10px] text-white/50">
          {<I18nText jp={"スマホモード — [[icon:monitor]] デスクトップ でPC表示に戻れます"} />}</div>
      )}
      {!inApp && variant !== "generic" && <div className="absolute inset-x-0 bottom-0 z-10 h-14" />}

      {/* night light overlay, same as the desktop shell */}
      {settings.nightLight && (
        <div className="pointer-events-none absolute inset-0 z-[10001] bg-amber-500/15 mix-blend-multiply" />
      )}
    </div>
  );
}
