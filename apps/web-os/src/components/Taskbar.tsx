import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { APPS, HIDDEN_APPS, appById, appMatchesQuery, appTitle, appDescription } from "../apps/registry";
import { useSupporterAppUnlocked } from "../lib/supporterRewards";
import { useDevMode } from "../lib/devMode";
import { setPendingStoreQuery } from "../lib/storeIntent";
import { useWindowManager } from "../wm/WindowManager";
import { useInstalledApps } from "../lib/installedApps";
import { useIsMobile } from "../lib/useIsMobile";
import { colorSchemeOf, shellThemeOf, useOsSettings } from "../lib/settings";
import AppIcon, { LucideGlyph } from "./AppIcon";
import BatteryIndicator from "./BatteryIndicator";
import { useChromebookMode } from "../lib/chromebookMode";
import { useOnlineStatus } from "../lib/useOnline";
import MacMenuBar from "./MacMenuBar";
import { requestSpotlight } from "./ShellHotkeys";
import { toggleWindowOverview, useWindowOverviewOpen } from "./WindowOverview";
import { closeThemedPanel, setPanelView, toggleThemedPanel, useThemedPanelOpen, useShadePullGesture } from "./ThemedPanel";
import { closeCbCalendar, toggleCbCalendar, useCbCalendarOpen } from "./CbCalendarPanel";
import { toggleWidgetsPanel, useCurrentWeather } from "./WidgetsPanel";
import { setWindowWorkspace, switchWorkspace, useWorkspaceState, workspaceCount, workspaceOf } from "../lib/workspaces";
import { useNotifications } from "../lib/notify";
import { useClock } from "../lib/useClock";



import { t } from "../lib/i18n";
/** Four-pane Windows-style logo mark (drawn, not an emoji, like Win10's). */
function WindowsLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <g fill="currentColor">
        <rect x="2.5" y="4" width="8.8" height="7.4" />
        <rect x="12.7" y="4" width="8.8" height="7.4" />
        <rect x="2.5" y="12.6" width="8.8" height="7.4" />
        <rect x="12.7" y="12.6" width="8.8" height="7.4" />
      </g>
    </svg>
  );
}

/** Nine-dot "show apps" grid mark (Ubuntu's dock launcher). */
function GridDots({ className }: { className?: string }) {
  return (
    <span className={`grid grid-cols-3 gap-[2.5px] ${className ?? ""}`} aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className="h-[3.5px] w-[3.5px] rounded-full bg-current" />
      ))}
    </span>
  );
}

/** ChromeOS-style launcher mark: a ring in the accent colour. */
function LauncherRing({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="2.6" />
      <circle cx="12" cy="12" r="3.2" fill="currentColor" />
    </svg>
  );
}

/** Wave 6 colour-token surface for the shell bars (index.css
 *  --os-surface / --os-text, per theme × light/dark). Applied as an
 *  inline style so it overrides the per-theme hard-coded bar
 *  backgrounds without touching their geometry. */
const OS_BAR_STYLE = {
  backgroundColor: "var(--os-surface)",
  color: "var(--os-text)",
} as const;

/** Task View / Mission Control trigger (Wave 6): the overview used
 *  to be reachable only from the Win10 bar; every theme's bar/dock
 *  now carries the same two-window glyph. */
function OverviewButton({ className }: { className?: string }) {
  const overviewOpen = useWindowOverviewOpen();
  return (
    <button
      className={`flex shrink-0 items-center justify-center transition hover:bg-white/10 active:scale-95 ${overviewOpen ? "bg-white/15" : ""} ${className ?? ""}`}
      onClick={toggleWindowOverview}
      title={t("タスクビュー")}
      aria-label={t("タスクビュー")}
      aria-pressed={overviewOpen}
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="7" y="5" width="14" height="14" rx="1" fill="rgba(255,255,255,0.18)" />
          <rect x="3" y="3" width="14" height="14" rx="1" />
        </g>
      </svg>
    </button>
  );
}

export default function Taskbar() {
  const wm = useWindowManager();
  const cbMode = useChromebookMode();
  const online = useOnlineStatus();
  const settings = useOsSettings();
  const theme = shellThemeOf(settings);
  const { installed } = useInstalledApps();
  // Hidden apps join taskbar search only while effectively
  // unlocked (ad-gate reward, or developer mode — 2026-12-15).
  const supporterUnlocked = useSupporterAppUnlocked();
  const devMode = useDevMode();
  const isMobile = useIsMobile();
  /** Win11 taskbar widgets chip: live weather, win11 theme only. */
  const wxChip = useCurrentWeather(theme === "win11" && !isMobile);
  const now = useClock();
  const [query, setQuery] = useState("");
  const [searchFocus, setSearchFocus] = useState(false);
  /** macOS dock magnification: index of the hovered dock item. */
  const [dockHover, setDockHover] = useState<number | null>(null);
  /** macOS Dock auto-hide: revealed while the pointer is over the
   *  dock or its bottom-edge sliver (settings.dockAutoHide). */
  const [dockRevealed, setDockRevealed] = useState(false);
  /** Ubuntu top bar: the active app's menu (GNOME app menu). */
  const [ubuntuMenuOpen, setUbuntuMenuOpen] = useState(false);
  /** Win10 Task View overview open state (module store). */
  const overviewOpen = useWindowOverviewOpen();
  const searchRef = useRef<HTMLDivElement>(null);

  const h24 = now.getHours();
  const hh = settings.clock24h
    ? String(h24).padStart(2, "0")
    : String(h24 % 12 === 0 ? 12 : h24 % 12).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  const ampm = settings.clock24h ? "" : h24 < 12 ? " AM" : " PM";
  const weekday = ["日", "月", "火", "水", "木", "金", "土"][now.getDay()];

  // --- taskbar items: pinned apps ∪ running apps (Win10 combines them) ---
  const runningByApp = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const w of wm.windows) {
      const list = map.get(w.appId) ?? [];
      list.push(w.id);
      map.set(w.appId, list);
    }
    return map;
  }, [wm.windows]);

  const items = useMemo(() => {
    const ids: string[] = [];
    for (const id of settings.pinnedApps) {
      if (installed.includes(id) && !ids.includes(id)) ids.push(id);
    }
    for (const w of wm.windows) {
      if (!ids.includes(w.appId)) ids.push(w.appId);
    }
    return ids
      .map((id) => APPS.find((a) => a.id === id) ?? HIDDEN_APPS.find((a) => a.id === id) ?? null)
      .filter((a): a is NonNullable<typeof a> => a !== null);
  }, [settings.pinnedApps, installed, wm.windows]);

  const activateApp = (appId: string, title: string, icon: string) => {
    const winIds = runningByApp.get(appId);
    if (winIds && winIds.length > 0) {
      // Prefer the topmost window of this app.
      const top = [...wm.windows]
        .filter((w) => w.appId === appId)
        .sort((a, b) => b.z - a.z)[0];
      wm.taskbarActivate(top.id);
    } else {
      wm.openWindow(appId, title, icon);
    }
  };

  // --- search (filters installed apps; Enter opens the first hit) ---
  const searchPool = useMemo(
    () => (supporterUnlocked ? [...APPS, ...HIDDEN_APPS] : APPS),
    [supporterUnlocked],
  );
  const launchable = (id: string): boolean =>
    installed.includes(id) ||
    (devMode && HIDDEN_APPS.some((h) => h.id === id));
  const results = useMemo(() => {
    if (!query.trim()) return [];
    return searchPool.filter((a) => launchable(a.id) && appMatchesQuery(a, query)).slice(0, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, installed, searchPool, devMode]);

  // Matches that exist in the catalog but are not installed yet —
  // the empty state must say so and route to the App Store instead
  // of claiming nothing exists (audit 2026-11-27).
  const storeOnlyMatches = useMemo(() => {
    if (!query.trim() || results.length > 0) return [];
    return searchPool.filter((a) => !launchable(a.id) && appMatchesQuery(a, query));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, installed, results, searchPool, devMode]);

  const searchInStore = () => {
    setPendingStoreQuery(query.trim());
    const store = appById("appstore");
    wm.openWindow(store.id, appTitle(store), store.icon);
    setQuery("");
    setSearchFocus(false);
  };

  useEffect(() => {
    if (!searchFocus) return;
    const onDown = (e: PointerEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchFocus(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [searchFocus]);

  const openResult = (appId: string) => {
    const app = appById(appId);
    wm.openWindow(app.id, appTitle(app), app.icon);
    setQuery("");
    setSearchFocus(false);
  };

  // Show-desktop is a toggle (2026-12-16, review batch 2 #4):
  // the first click minimizes everything and remembers which
  // windows it hid; a second click with nothing visible brings
  // exactly those back. Before, the second click did nothing.
  const shownDesktopIdsRef = useRef<string[]>([]);
  const showDesktop = () => {
    const visible = wm.windows.filter((w) => !w.minimized);
    if (visible.length > 0) {
      shownDesktopIdsRef.current = visible.map((w) => w.id);
      for (const w of visible) wm.minimizeWindow(w.id);
    } else if (shownDesktopIdsRef.current.length > 0) {
      for (const id of shownDesktopIdsRef.current) wm.focusWindow(id);
      shownDesktopIdsRef.current = [];
    }
  };

  // Taskbar-icon context menu (2026-12-16, review batch 2 #7):
  // right-clicking a taskbar button used to do nothing at all,
  // while the same icon on the desktop had a menu. The win10 /
  // win11 bars now open this small menu (open / minimize /
  // close), dismissed by an outside click or Escape like the
  // desktop menus.
  const [barMenu, setBarMenu] = useState<{ appId: string; x: number } | null>(null);
  useEffect(() => {
    if (!barMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBarMenu(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [barMenu]);
  const onBarCtx = (appId: string) => (e: ReactMouseEvent) => {
    e.preventDefault();
    setBarMenu({ appId, x: e.clientX });
  };
  const barMenuApp = barMenu
    ? (searchPool.find((a) => a.id === barMenu.appId) ?? appById(barMenu.appId))
    : null;
  const barMenuWinIds = barMenu ? (runningByApp.get(barMenu.appId) ?? []) : [];
  const barMenuEl = barMenu && barMenuApp ? (
    <div
      className="fixed inset-0 z-[10060]"
      onClick={() => setBarMenu(null)}
      onContextMenu={(e) => {
        e.preventDefault();
        setBarMenu(null);
      }}
    >
      <div
        className="absolute min-w-48 overflow-hidden rounded-xl bg-white/95 py-1 shadow-xl ring-1 ring-black/15 backdrop-blur-xl dark:bg-slate-800/95"
        style={{
          left: Math.max(4, Math.min(barMenu.x, window.innerWidth - 210)),
          bottom: 56,
        }}
        onClick={(e) => e.stopPropagation()}
        role="menu"
      >
        <button
          className="block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700"
          onClick={() => {
            activateApp(barMenuApp.id, appTitle(barMenuApp), barMenuApp.icon);
            setBarMenu(null);
          }}
          role="menuitem"
        >
          {t("開く")}
        </button>
        {barMenuWinIds.length > 0 && (
          <button
            className="block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700"
            onClick={() => {
              for (const id of barMenuWinIds) wm.minimizeWindow(id);
              setBarMenu(null);
            }}
            role="menuitem"
          >
            {t("最小化")}
          </button>
        )}
        {barMenuWinIds.length > 0 && (
          <button
            className="block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700"
            onClick={() => {
              for (const id of barMenuWinIds) wm.closeWindow(id);
              setBarMenu(null);
            }}
            role="menuitem"
          >
            {t("ウィンドウを閉じる")}
          </button>
        )}
      </div>
    </div>
  ) : null;

  // Quick-settings entry point (2026-12-02): the tray button and
  // the clock now open the themed notification / quick-settings
  // panel (components/ThemedPanel), skinned per shell theme. The
  // quicksettings APP itself still exists — the panel carries a
  // tile that opens it as a window, like before.
  const openQuickSettings = () => {
    closeCbCalendar();
    toggleThemedPanel();
  };
  // Chromebook tray segments (2026-12-04): the date segment opens
  // the tray calendar, the time/status segment opens quick
  // settings — the split the real shelf (and AnuraOS) has. The two
  // panels are mutually exclusive.
  const qsOpen = useThemedPanelOpen();
  const calOpen = useCbCalendarOpen();
  const openTrayCalendar = () => {
    closeThemedPanel();
    toggleCbCalendar();
  };
  // iPadOS top-edge pull (2026-12-03): dragging down from the
  // status bar pulls the shade open with the finger; the status
  // cluster's tap keeps toggling it (the gesture wrapper
  // suppresses the tap that trails a real drag).
  // iPadOS split (2026-12-08, owner report — Notification Center
  // never appeared): like the real iPad, a pull that starts in
  // the top-right zone opens Control Center and a pull from the
  // left / centre opens Notification Center. The resolver only
  // applies to the iPadOS skin; other pad shells keep the single
  // combined shade.
  const shadePull = useShadePullGesture(
    300,
    theme === "ios"
      ? (startX) => (startX >= window.innerWidth - 170 ? "cc" : "nc")
      : undefined,
  );
  const openQuickSettingsGuarded = () => {
    if (!shadePull.shouldSuppressClick()) openQuickSettings();
  };
  /** iPadOS tap equivalents of the two pulls (for pointer users
   *  who click rather than drag): the clock opens Notification
   *  Center, the status cluster opens Control Center. */
  const openIosPanelGuarded = (view: "cc" | "nc") => {
    if (shadePull.shouldSuppressClick()) return;
    setPanelView(view);
    toggleThemedPanel();
  };
  // Ubuntu workspaces (lib/workspaces): subscribed unconditionally
  // (hooks rule) and only consulted inside the ubuntu branch.
  const wsState = useWorkspaceState();
  const notifications = useNotifications();
  const unreadCount = notifications.filter((n) => !n.read).length;
  const qsBadge =
    unreadCount > 0 ? (
      <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-black/40">
        {unreadCount > 99 ? "99+" : unreadCount}
      </span>
    ) : null;

  // ---- shell themes (2026-12-02) ----------------------------------
  // Windows 10 keeps the classic bar below (the default return).
  // Every other theme reuses the same data (items / runningByApp /
  // activateApp / clock) and only changes placement and styling, so
  // no capability is lost: start/launcher, pinned + running apps,
  // quick settings, battery and clock exist in every theme.
  const focusedWin = wm.windows.find((w) => w.id === wm.activeId);
  const activeAppName = focusedWin
    ? (() => {
        const def = appById(focusedWin.appId);
        return def ? appTitle(def) : focusedWin.title;
      })()
    : "Web OS";
  const orphanWindows = wm.windows.filter((w) => !items.some((a) => a.id === w.appId));
  const toggleStart = () => wm.setStartOpen(!wm.startOpen);

  if (theme === "win11" && !isMobile) {
    return (
      <footer data-shell-bar style={OS_BAR_STYLE} className="absolute inset-x-0 bottom-0 z-[9000] flex h-12 items-center px-2 pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_0_rgba(255,255,255,0.09)] backdrop-blur-2xl">
        {/* Widgets chip at the far left, like the real Windows 11
            taskbar: current weather, opening the Widgets board.
            Absolutely placed so the centred cluster stays centred.
            Renders only once weather data has arrived. */}
        {wxChip && (
          <button
            type="button"
            onClick={toggleWidgetsPanel}
            className="absolute left-2 top-1/2 flex h-10 -translate-y-1/2 items-center gap-2 rounded-lg px-2 transition hover:bg-white/10 active:scale-95"
            title={t("ウィジェット")}
            aria-label={t("ウィジェット")}
          >
            <LucideGlyph name={wxChip.glyph} size={20} />
            <span className="hidden text-left leading-tight sm:block">
              <span className="block text-xs font-semibold">{wxChip.temp}°C</span>
              <span className="block max-w-24 truncate text-[10px] text-slate-300">{wxChip.label}</span>
            </span>
          </button>
        )}
        {/* Centered cluster: Start, search pill, pinned + running */}
        <div className="flex min-w-0 flex-1 items-center justify-center gap-1">
          <button
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition hover:bg-white/10 active:scale-95 ${wm.startOpen ? "bg-white/15" : ""}`}
            style={wm.startOpen ? { color: settings.accent } : undefined}
            onClick={toggleStart}
            title={t("スタート")}
            aria-label={t("スタート")}
          >
            <WindowsLogo className="h-5 w-5" />
          </button>
          <button
            className="hidden h-8 w-44 shrink-0 items-center gap-2 rounded-full bg-white/10 px-3 text-xs text-slate-300 ring-1 ring-white/10 transition hover:bg-white/15 md:flex"
            onClick={() => requestSpotlight()}
            title={t("Spotlight検索を開く（Ctrl+K）")}
            aria-label={t("Spotlight検索を開く（Ctrl+K）")}
          >
            <LucideGlyph name="search" size={13} />
            <span className="flex-1 truncate text-left">{t("アプリや機能を検索…")}</span>
            <kbd className="rounded bg-white/10 px-1 py-0.5 text-[10px] text-slate-300">Ctrl+K</kbd>
          </button>
          <OverviewButton className="h-10 w-10 rounded-lg" />
          <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
            {items.map((app) => {
              const winIds = runningByApp.get(app.id) ?? [];
              const running = winIds.length > 0;
              const active = running && wm.windows.some((w) => w.id === wm.activeId && w.appId === app.id);
              const anyMinimized = running && wm.windows.filter((w) => w.appId === app.id).every((w) => w.minimized);
              return (
                <button
                  key={app.id}
                  className={`relative flex h-10 w-11 shrink-0 items-center justify-center rounded-lg transition hover:bg-white/10 active:scale-95 ${active ? "bg-white/15" : ""}`}
                  onClick={() => activateApp(app.id, appTitle(app), app.icon)}
                  onContextMenu={onBarCtx(app.id)}
                  title={appTitle(app)}
                  aria-label={appTitle(app)}
                >
                  <span className={anyMinimized ? "opacity-50" : ""}>
                    <AppIcon appId={app.id} size={24} />
                  </span>
                  {running && (
                    <span
                      className="absolute bottom-0.5 left-1/2 h-[3px] w-4 -translate-x-1/2 rounded-full"
                      style={{ backgroundColor: active ? settings.accent : "rgba(255,255,255,0.5)" }}
                    />
                  )}
                </button>
              );
            })}
            {orphanWindows.map((w) => (
              <button
                key={w.id}
                className={`relative flex h-10 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-white/10 ${wm.activeId === w.id && !w.minimized ? "bg-white/15" : ""}`}
                onClick={() => wm.taskbarActivate(w.id)}
                onContextMenu={onBarCtx(w.appId)}
                title={w.title}
              >
                <AppIcon appId={w.appId} size={24} fallback={w.icon} />
                <span className="absolute bottom-0.5 left-1/2 h-[3px] w-4 -translate-x-1/2 rounded-full bg-white/50" />
              </button>
            ))}
          </div>
        </div>
        {/* Tray: quick settings, battery, clock, show-desktop */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            className="relative flex h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-base hover:bg-white/10"
            onClick={openQuickSettings}
            title={t("クイック設定")}
            aria-label={t("クイック設定")}
          >
            <LucideGlyph name="wifi" size={15} />
            <LucideGlyph name="volume-2" size={15} />
            {qsBadge}
          </button>
          <BatteryIndicator />
          <button
            className="rounded-lg px-1.5 text-right leading-tight hover:bg-white/10"
            onClick={openQuickSettings}
            title={t("通知とクイック設定")}
            aria-label={t("通知とクイック設定")}
          >
            <div className="font-mono text-xs tabular-nums">
              {hh}:{mm}
              {settings.showSeconds ? `:${ss}` : ""}
              {ampm}
            </div>
            <div className="text-[11px] text-slate-300">
              {now.getFullYear()}/{now.getMonth() + 1}/{now.getDate()}
            </div>
          </button>
          <button
            className="relative h-10 w-1.5 rounded-full hover:bg-white/25 after:absolute after:inset-y-0 after:-left-[18px] after:right-0 after:content-['']"
            onClick={showDesktop}
            title={t("デスクトップを表示")}
            aria-label={t("デスクトップを表示")}
          />
        </div>
        {barMenuEl}
      </footer>
    );
  }

  if (theme === "macos" && !isMobile) {
    return (
      <>
        {/* Menu bar (top, translucent) — every menu is real and
            actionable; see components/MacMenuBar. */}
        <MacMenuBar
          activeAppName={activeAppName}
          onQuickSettings={openQuickSettings}
          qsBadge={qsBadge}
          clockText={`${now.getMonth() + 1}月${now.getDate()}日（${weekday}） ${hh}:${mm}${settings.showSeconds ? `:${ss}` : ""}${ampm}`}
        />
        {/* Dock (bottom center, glass, magnification on hover).
            With auto-hide on (settings.dockAutoHide, 2026-12-17)
            it slides down to an 8px sliver and comes back when
            the pointer reaches it, like the real Dock. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-1.5 z-[9000] flex justify-center">
          <div
            data-shell-bar
            className="pointer-events-auto flex items-end gap-1.5 rounded-[1.35rem] border border-white/25 px-2 pb-1.5 pt-2 shadow-2xl backdrop-blur-2xl transition-transform duration-300 ease-out"
            style={{
              ...OS_BAR_STYLE,
              transform:
                settings.dockAutoHide === true && !dockRevealed
                  ? "translateY(calc(100% - 8px))"
                  : "translateY(0)",
            }}
            onMouseEnter={() => setDockRevealed(true)}
            onMouseLeave={() => { setDockHover(null); setDockRevealed(false); }}
          >
            {/* Launchpad lives in the Dock on a real Mac
                (2026-12-08 fidelity pass — it used to hide
                behind the menu-bar logo). The icon is the real
                one's motif: a grid of app squares. */}
            <button
              className="relative flex shrink-0 items-end justify-center transition-transform duration-150 ease-out hover:scale-110"
              onClick={toggleStart}
              title={t("Launchpad")}
              aria-label={t("Launchpad")}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-white/25 ring-1 ring-white/30 backdrop-blur">
                <span className="grid grid-cols-3 gap-[2.5px]" aria-hidden>
                  {["#ff9f0a", "#30d158", "#0a84ff", "#bf5af2", "#ff453a", "#64d2ff", "#ffd60a", "#ff6482", "#ac8e68"].map((c) => (
                    <span key={c} className="h-[7px] w-[7px] rounded-[2px]" style={{ backgroundColor: c }} />
                  ))}
                </span>
              </span>
            </button>
            {/* Mission Control (Wave 6): the all-windows overview,
                in the Dock like the real thing. */}
            <OverviewButton className="h-10 w-10 rounded-[10px]" />
            {items.map((app, i) => {
              const winIds = runningByApp.get(app.id) ?? [];
              const running = winIds.length > 0;
              const anyMinimized = running && wm.windows.filter((w) => w.appId === app.id).every((w) => w.minimized);
              const dist = dockHover === null ? 99 : Math.abs(i - dockHover);
              const scale = dist === 0 ? 1.38 : dist === 1 ? 1.18 : 1;
              return (
                <button
                  key={app.id}
                  data-dock-app={app.id}
                  className="relative flex shrink-0 items-end justify-center transition-transform duration-150 ease-out"
                  style={{ transform: `scale(${scale})`, transformOrigin: "bottom center" }}
                  onMouseEnter={() => setDockHover(i)}
                  onClick={() => activateApp(app.id, appTitle(app), app.icon)}
                  title={appTitle(app)}
                  aria-label={appTitle(app)}
                >
                  <span className={anyMinimized ? "opacity-50" : ""}>
                    <AppIcon appId={app.id} size={40} />
                  </span>
                  {running && (
                    <span className="absolute -bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-white/85" />
                  )}
                </button>
              );
            })}
            {orphanWindows.map((w) => (
              <button
                key={w.id}
                data-dock-win={w.id}
                className="relative flex shrink-0 items-end justify-center"
                onClick={() => wm.taskbarActivate(w.id)}
                title={w.title}
              >
                <AppIcon appId={w.appId} size={40} fallback={w.icon} />
                <span className="absolute -bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-white/85" />
              </button>
            ))}
            <span className="mx-0.5 w-px self-stretch bg-white/30" aria-hidden />
            <button
              className="flex shrink-0 items-center justify-center text-white/85 transition-transform duration-150 hover:scale-110"
              onClick={() => {
                const filesApp = appById("files");
                activateApp(filesApp.id, appTitle(filesApp), filesApp.icon);
              }}
              title={t("ゴミ箱")}
              aria-label={t("ゴミ箱")}
            >
              <LucideGlyph name="trash-2" size={30} />
            </button>
          </div>
        </div>
      </>
    );
  }

  if (theme === "ubuntu" && !isMobile) {
    // Workspace-aware activation (pass 3): the dock prefers a
    // window on the current workspace; an app that only lives on
    // another workspace takes you there, like GNOME's dash.
    const activateAppUbuntu = (appId: string, title: string, icon: string) => {
      const wins = wm.windows.filter((w) => w.appId === appId);
      if (wins.length === 0) {
        activateApp(appId, title, icon);
        return;
      }
      const here = wins.filter((w) => workspaceOf(w.id) === wsState.current);
      const top = [...(here.length > 0 ? here : wins)].sort((a, b) => b.z - a.z)[0];
      if (here.length === 0) switchWorkspace(workspaceOf(top.id));
      wm.taskbarActivate(top.id);
    };
    const activateWindowUbuntu = (winId: string) => {
      const ws = workspaceOf(winId);
      if (ws !== wsState.current) switchWorkspace(ws);
      wm.taskbarActivate(winId);
    };
    return (
      <>
        {/* Top bar */}
        <header data-shell-bar style={OS_BAR_STYLE} className="absolute inset-x-0 top-0 z-[9000] flex h-8 items-center px-2 text-[13px] shadow backdrop-blur">
          <button
            className={`rounded px-2.5 py-1 font-medium transition hover:bg-white/10 ${wm.startOpen ? "bg-white/15" : ""}`}
            onClick={toggleStart}
          >
            {t("アクティビティ")}</button>
          {focusedWin ? (
            <div className="relative hidden md:block">
              <button
                className={`max-w-52 truncate rounded px-2 py-1 font-medium transition hover:bg-white/10 ${ubuntuMenuOpen ? "bg-white/15" : ""}`}
                onClick={() => setUbuntuMenuOpen((v) => !v)}
                title={activeAppName}
                aria-label={activeAppName}
              >
                {activeAppName}
              </button>
              {ubuntuMenuOpen && (
                <>
                  <button
                    className="fixed inset-0 z-10 cursor-default"
                    aria-hidden
                    tabIndex={-1}
                    onClick={() => setUbuntuMenuOpen(false)}
                  />
                  <div className="absolute left-0 top-full z-20 mt-1 w-52 overflow-hidden rounded-xl bg-[#242424] py-1 shadow-2xl ring-1 ring-white/20">
                    <button
                      className="block w-full px-4 py-2 text-left text-[13px] hover:bg-white/10"
                      onClick={() => {
                        wm.focusWindow(focusedWin.id);
                        setUbuntuMenuOpen(false);
                      }}
                    >
                      {t("前面に表示")}</button>
                    <button
                      className="block w-full px-4 py-2 text-left text-[13px] hover:bg-white/10"
                      onClick={() => {
                        wm.minimizeWindow(focusedWin.id);
                        setUbuntuMenuOpen(false);
                      }}
                    >
                      {t("最小化")}</button>
                    {/* Move to another workspace (GNOME's top-bar
                        menu has exactly this). The dynamic count
                        always offers one empty slot beyond the
                        farthest used workspace. */}
                    {Array.from({ length: workspaceCount(wm.windows) }, (_, i) => i)
                      .filter((i) => i !== workspaceOf(focusedWin.id))
                      .map((i) => (
                        <button
                          key={i}
                          className="block w-full px-4 py-2 text-left text-[13px] hover:bg-white/10"
                          onClick={() => {
                            setWindowWorkspace(focusedWin.id, i);
                            setUbuntuMenuOpen(false);
                          }}
                        >
                          {t("ワークスペース")} {i + 1}
                          {t("へ移動")}
                        </button>
                      ))}
                    <button
                      className="block w-full px-4 py-2 text-left text-[13px] hover:bg-white/10"
                      onClick={() => {
                        wm.closeWindow(focusedWin.id);
                        setUbuntuMenuOpen(false);
                      }}
                    >
                      {t("閉じる")}</button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <span className="hidden max-w-52 truncate px-2 text-slate-300 md:block">{activeAppName}</span>
          )}
          <button
            className="absolute left-1/2 -translate-x-1/2 rounded px-2 py-0.5 font-medium tabular-nums transition hover:bg-white/10"
            onClick={openQuickSettings}
            title={t("通知とクイック設定")}
            aria-label={t("通知とクイック設定")}
          >
            {now.getMonth() + 1}/{now.getDate()} {hh}:{mm}
            {settings.showSeconds ? `:${ss}` : ""}
            {ampm}
          </button>
          <div className="flex-1" />
          <button
            className="relative flex items-center gap-1.5 rounded px-1.5 py-1 text-sm hover:bg-white/10"
            onClick={openQuickSettings}
            title={t("クイック設定")}
            aria-label={t("クイック設定")}
          >
            <LucideGlyph name="wifi" size={14} />
            <LucideGlyph name="volume-2" size={14} />
            {qsBadge}
          </button>
          <BatteryIndicator />
        </header>
        {/* Left dock */}
        <nav data-shell-bar style={OS_BAR_STYLE} className="absolute bottom-0 left-0 top-8 z-[9000] flex w-14 flex-col items-center gap-1.5 py-2 backdrop-blur">
          <div className="flex min-h-0 flex-1 flex-col items-center gap-1.5 overflow-y-auto">
            {items.map((app) => {
              const winIds = runningByApp.get(app.id) ?? [];
              const running = winIds.length > 0;
              const active = running && wm.windows.some((w) => w.id === wm.activeId && w.appId === app.id);
              const anyMinimized = running && wm.windows.filter((w) => w.appId === app.id).every((w) => w.minimized);
              return (
                <button
                  key={app.id}
                  className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition hover:bg-white/10 active:scale-95 ${active ? "bg-white/15" : ""}`}
                  onClick={() => activateAppUbuntu(app.id, appTitle(app), app.icon)}
                  title={appTitle(app)}
                  aria-label={appTitle(app)}
                >
                  <span className={anyMinimized ? "opacity-50" : ""}>
                    <AppIcon appId={app.id} size={30} />
                  </span>
                  {running && (
                    <span className="absolute left-[3px] top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-[#e95420]" />
                  )}
                </button>
              );
            })}
            {orphanWindows.map((w) => (
              <button
                key={w.id}
                className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-white/10 ${wm.activeId === w.id && !w.minimized ? "bg-white/15" : ""}`}
                onClick={() => activateWindowUbuntu(w.id)}
                title={w.title}
              >
                <AppIcon appId={w.appId} size={30} fallback={w.icon} />
                <span className="absolute left-[3px] top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-[#e95420]" />
              </button>
            ))}
          </div>
          <OverviewButton className="h-11 w-11 rounded-xl" />
          <button
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition hover:bg-white/10 active:scale-95 ${wm.startOpen ? "bg-white/15 text-[#e95420]" : ""}`}
            onClick={toggleStart}
            title={t("アプリを表示")}
            aria-label={t("アプリを表示")}
          >
            <GridDots className="text-slate-100" />
          </button>
        </nav>
      </>
    );
  }

  if (theme === "ios" && !isMobile) {
    // iPadOS (2026-12-02): a slim status bar (date + time on the
    // left like a real iPad, status cluster on the right that opens
    // the Control Center skin of the themed panel) and a floating
    // frosted Dock — larger radius than the macOS dock, no
    // magnification (iPadOS does not magnify), running apps marked
    // with a dot, plus an App Library button at the end.
    const weekday = ["日", "月", "火", "水", "木", "金", "土"][now.getDay()];
    return (
      <>
        <header
          {...shadePull.handlers}
          className="absolute inset-x-0 top-0 z-[9000] flex h-6 touch-none items-center px-4 text-[13px] font-medium text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.45)]"
        >
          <button
            className="rounded px-1.5 py-0.5 tabular-nums transition hover:bg-white/15"
            onClick={() => openIosPanelGuarded("nc")}
            title={t("通知センター")}
            aria-label={t("通知センター")}
          >
            {now.getMonth() + 1}月{now.getDate()}日（{weekday}） {hh}:{mm}
            {settings.showSeconds ? `:${ss}` : ""}
            {ampm}
          </button>
          <div className="flex-1" />
          <button
            className="relative flex items-center gap-1.5 rounded px-1.5 py-0.5 transition hover:bg-white/15"
            onClick={() => openIosPanelGuarded("cc")}
            title={t("コントロールセンター")}
            aria-label={t("コントロールセンター")}
          >
            <LucideGlyph name="wifi" size={15} />
            <BatteryIndicator />
            {qsBadge}
          </button>
        </header>
        <div className="pointer-events-none absolute inset-x-0 bottom-2 z-[9000] flex justify-center">
          <div data-shell-bar style={OS_BAR_STYLE} className="pointer-events-auto flex items-end gap-2 rounded-[1.6rem] border border-white/25 px-2.5 pb-2 pt-2.5 shadow-2xl backdrop-blur-2xl">
            {items.map((app) => {
              const winIds = runningByApp.get(app.id) ?? [];
              const running = winIds.length > 0;
              const anyMinimized =
                running &&
                wm.windows.filter((w) => w.appId === app.id).every((w) => w.minimized);
              return (
                <button
                  key={app.id}
                  className="relative flex shrink-0 items-end justify-center transition-transform duration-150 ease-out hover:-translate-y-0.5 active:scale-95"
                  onClick={() => activateApp(app.id, appTitle(app), app.icon)}
                  title={appTitle(app)}
                  aria-label={appTitle(app)}
                >
                  <span className={anyMinimized ? "opacity-50" : ""}>
                    <AppIcon appId={app.id} size={50} />
                  </span>
                  {running && (
                    <span className="absolute -bottom-1.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-white/85" />
                  )}
                </button>
              );
            })}
            {orphanWindows.map((w) => (
              <button
                key={w.id}
                className="relative flex shrink-0 items-end justify-center"
                onClick={() => wm.taskbarActivate(w.id)}
                title={w.title}
              >
                <AppIcon appId={w.appId} size={50} fallback={w.icon} />
                <span className="absolute -bottom-1.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-white/85" />
              </button>
            ))}
            <span className="mx-0.5 w-px self-stretch bg-white/30" aria-hidden />
            <button
              className="flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-[13px] bg-white/30 shadow-sm ring-1 ring-white/25 backdrop-blur transition hover:bg-white/40 active:scale-95"
              onClick={toggleStart}
              title={t("アプリライブラリ")}
              aria-label={t("アプリライブラリ")}
            >
              {/* The real App Library Dock icon: a frosted tile
                  holding a 2×2 of mini app glyphs (2026-12-08). */}
              <span className="grid grid-cols-2 gap-[3px]" aria-hidden>
                <span className="h-[15px] w-[15px] rounded-[4px] bg-[#ff9f0a]" />
                <span className="h-[15px] w-[15px] rounded-[4px] bg-[#30d158]" />
                <span className="h-[15px] w-[15px] rounded-[4px] bg-[#0a84ff]" />
                <span className="flex h-[15px] w-[15px] items-center justify-center rounded-[4px] bg-white/85">
                  <span className="grid grid-cols-2 gap-[1.5px]">
                    <span className="h-[4px] w-[4px] rounded-[1px] bg-[#bf5af2]" />
                    <span className="h-[4px] w-[4px] rounded-[1px] bg-[#ff453a]" />
                    <span className="h-[4px] w-[4px] rounded-[1px] bg-[#64d2ff]" />
                    <span className="h-[4px] w-[4px] rounded-[1px] bg-[#ffd60a]" />
                  </span>
                </span>
              </span>
            </button>
            {/* Task View (Wave 6): the all-windows overview,
                reachable from the iPad Dock too. */}
            <OverviewButton className="h-[50px] w-[50px] rounded-[13px]" />
          </div>
        </div>
      </>
    );
  }

  if (theme === "androidtab" && !isMobile) {
    // Android Tablet (2026-12-03): a slim status bar on top (time
    // on the left, status cluster on the right — tapping it, or
    // dragging down from it, opens the tablet shade) and the
    // tablet taskbar along the bottom: pinned + running apps as
    // round buttons flowing from the left, then the app-list
    // (drawer) button and the tray pill at the right edge. Unlike
    // the phone theme there is no dock or gesture bar — windows
    // stay windows.
    const weekday = ["日", "月", "火", "水", "木", "金", "土"][now.getDay()];
    // Shelf surface lightness mirrors the token layer (Desktop
    // publishes data-os-dark from the same inputs): the pastel
    // wallpaper keeps the shelf light unless dark is pinned, and
    // the battery glyphs must match that surface (report v2 #9).
    const lightShelf =
      !settings.wallpaperImage &&
      settings.wallpaperId === "pastel" &&
      colorSchemeOf(settings) !== "dark";
    return (
      <>
        <header
          className="absolute inset-x-0 top-0 z-[9000] flex h-7 items-center bg-gradient-to-b from-black/35 via-black/10 to-transparent px-4 text-[13px] font-medium text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.45)]"
          onPointerDown={(e) => {
            const startY = e.clientY;
            const onMove = (ev: PointerEvent) => {
              if (ev.clientY - startY > 28) {
                openQuickSettings();
                window.removeEventListener("pointermove", onMove);
              }
            };
            window.addEventListener("pointermove", onMove);
            window.addEventListener("pointerup", () => window.removeEventListener("pointermove", onMove), { once: true });
          }}
        >
          <span className="tabular-nums">
            {hh}:{mm}
            {settings.showSeconds ? `:${ss}` : ""}
            {ampm}
            <span className="ml-2 text-white/85">
              {now.getMonth() + 1}月{now.getDate()}日（{weekday}）
            </span>
          </span>
          <div className="flex-1" />
          <button
            className="relative flex items-center gap-1.5 rounded py-0.5 pl-1.5 pr-5 transition hover:bg-white/15"
            onClick={openQuickSettings}
            title={t("通知とクイック設定")}
            aria-label={t("通知とクイック設定")}
          >
            <span className={online ? "" : "opacity-40"}>
              <LucideGlyph name="wifi" size={15} />
            </span>
            <BatteryIndicator />
            {qsBadge}
          </button>
        </header>
        <footer data-shell-bar style={OS_BAR_STYLE} className="absolute inset-x-0 bottom-0 z-[9000] flex h-14 items-center px-3 pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_0_rgba(255,255,255,0.08)] backdrop-blur">
          {/* Pinned + running apps, flowing in from the left */}
          <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
            {items.map((app) => {
              const winIds = runningByApp.get(app.id) ?? [];
              const running = winIds.length > 0;
              const active = running && wm.windows.some((w) => w.id === wm.activeId && w.appId === app.id);
              const anyMinimized = running && wm.windows.filter((w) => w.appId === app.id).every((w) => w.minimized);
              return (
                <button
                  key={app.id}
                  className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition hover:bg-white/12 active:scale-95 ${active ? "bg-white/15" : ""}`}
                  onClick={() => activateApp(app.id, appTitle(app), app.icon)}
                  title={appTitle(app)}
                  aria-label={appTitle(app)}
                >
                  <span className={anyMinimized ? "opacity-50" : ""}>
                    <AppIcon appId={app.id} size={30} />
                  </span>
                  {running && <span className="absolute bottom-0 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-white/85" />}
                </button>
              );
            })}
            {orphanWindows.map((w) => (
              <button
                key={w.id}
                className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-white/12 ${wm.activeId === w.id && !w.minimized ? "bg-white/15" : ""}`}
                onClick={() => wm.taskbarActivate(w.id)}
                title={w.title}
              >
                <AppIcon appId={w.appId} size={30} fallback={w.icon} />
                <span className="absolute bottom-0 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-white/85" />
              </button>
            ))}
          </div>
          <div className="flex-1" />
          <OverviewButton className="h-11 w-11 rounded-full" />
          {/* App list (drawer) button — the Galaxy Tab taskbar
              keeps it at the right end of the bar. */}
          <button
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition hover:bg-white/12 active:scale-95 ${wm.startOpen ? "bg-white/15" : ""}`}
            onClick={toggleStart}
            title={t("アプリ一覧")}
            aria-label={t("アプリ一覧")}
          >
            <span className="grid grid-cols-3 gap-[3.5px]" aria-hidden>
              {Array.from({ length: 6 }).map((_, i) => (
                <span key={i} className="h-[5px] w-[5px] rounded-full bg-white/90" />
              ))}
            </span>
          </button>
          <span className="mx-2 h-7 w-px bg-white/15" aria-hidden />
          {/* Tray pill: status glyphs + clock, opens the shade. */}
          <button
            className="relative flex shrink-0 items-center gap-2 rounded-full bg-white/10 py-1.5 pl-3 pr-6 ring-1 ring-white/5 transition hover:bg-white/15"
            onClick={openQuickSettings}
            title={t("通知とクイック設定")}
            aria-label={t("通知とクイック設定")}
          >
            <span className={online ? "" : "opacity-40"} title={online ? t("オンライン") : t("オフライン")}>
              <LucideGlyph name="wifi" size={16} />
            </span>
            <BatteryIndicator tone={lightShelf ? "onLight" : "onDark"} />
            <span className="text-[13px] tabular-nums">
              {hh}:{mm}
              {settings.showSeconds ? `:${ss}` : ""}
              {ampm}
            </span>
            {qsBadge}
          </button>
        </footer>
      </>
    );
  }

  if (theme === "chromeos" && !isMobile) {
    return (
      // Modelled on a real Chromebook shelf (2026-12-02, user's own
      // screenshots): the round launcher button sits at the far left
      // and the pinned / running apps flow in from the left right
      // after it — the shelf is LEFT-aligned on the real OS, not
      // centred. The tray pills stay at the right edge.
      // Geometry re-measured pixel-by-pixel against the owner's
      // 2026-12-04 screenshots (1366x768): shelf 48px, surface
      // rgb(44,47,48); launcher a 38px always-visible circle (glyph
      // ~18px) centred at x=24; the desk pill (36px tall, surface
      // rgb(87,89,89), name only — no chevron) starts at x≈172,
      // i.e. a wide empty stretch follows the launcher; app glyphs
      // are Ø34 on a 56px pitch, first glyph at x≈267; the tray is
      // TWO separate 36px pills (date / time+status, surfaces
      // rgb(69,71,71)) with a ~6px gap.
      <footer data-shell-bar style={OS_BAR_STYLE} className="absolute inset-x-0 bottom-0 z-[9000] flex h-12 items-center px-1.5 pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_0_rgba(255,255,255,0.08)] backdrop-blur">
        {/* Launcher (round, far left, permanent circle like the real one) */}
        <button
          className={`flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/15 active:scale-95 ${wm.startOpen ? "bg-white/20 text-sky-300" : ""}`}
          onClick={toggleStart}
          title={t("ランチャー")}
          aria-label={t("ランチャー")}
        >
          <LauncherRing className="h-[18px] w-[18px]" />
        </button>
        <OverviewButton className="ml-1 h-[38px] w-[38px] rounded-full" />
        {/* Desk pill (Chromebook mode): the current desk's name.
            On the real shelf it does NOT hug the launcher — it
            starts ~126px after it (measured x≈172 at 1366 wide),
            is 36px tall and carries the name only, no chevron.
            Opens the desks overview. */}
        {cbMode && (
          <button
            className={`ml-[126px] flex h-9 shrink-0 items-center rounded-full px-3 text-sm text-slate-100 ring-1 ring-white/10 transition hover:bg-white/25 ${
              wm.desksOpen ? "bg-white/30" : "bg-white/20"
            }`}
            onClick={() => {
              wm.setStartOpen(false);
              wm.setDesksOpen(!wm.desksOpen);
            }}
            title={t("デスクを切り替え")}
            aria-label={t("デスクを切り替え")}
          >
            {wm.desks.find((d) => d.id === wm.activeDeskId)?.name ?? ""}
          </button>
        )}
        {/* Shelf: pinned + running, flowing in from the left.
            Buttons 48 wide + 8 gap = the real 56px pitch; the
            18px lead puts the first glyph ~24px after the desk
            pill, as measured. */}
        <div className="ml-[18px] flex min-w-0 flex-1 items-center justify-start gap-2 overflow-x-auto">
          {items.map((app) => {
            const winIds = runningByApp.get(app.id) ?? [];
            const running = winIds.length > 0;
            const active = running && wm.windows.some((w) => w.id === wm.activeId && w.appId === app.id);
            const anyMinimized = running && wm.windows.filter((w) => w.appId === app.id).every((w) => w.minimized);
            return (
              <button
                key={app.id}
                className={`relative flex h-11 w-12 shrink-0 items-center justify-center rounded-full transition hover:bg-white/12 active:scale-95 ${active ? "bg-white/15" : ""}`}
                onClick={() => activateApp(app.id, appTitle(app), app.icon)}
                title={appTitle(app)}
                aria-label={appTitle(app)}
              >
                <span className={anyMinimized ? "opacity-50" : ""}>
                  <AppIcon appId={app.id} size={36} />
                </span>
                {/* Real shelf indicators: the focused app gets a
                    short bar at the shelf's bottom edge, other
                    running apps a small dot. */}
                {running &&
                  (active ? (
                    <span className="absolute bottom-[3px] left-1/2 h-[3px] w-4 -translate-x-1/2 rounded-full bg-white/90" />
                  ) : (
                    <span className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-white/85" />
                  ))}
              </button>
            );
          })}
          {orphanWindows.map((w) => (
            <button
              key={w.id}
              className={`relative flex h-11 w-12 shrink-0 items-center justify-center rounded-full hover:bg-white/12 ${wm.activeId === w.id && !w.minimized ? "bg-white/15" : ""}`}
              onClick={() => wm.taskbarActivate(w.id)}
              title={w.title}
            >
              <AppIcon appId={w.appId} size={36} fallback={w.icon} />
              {wm.activeId === w.id && !w.minimized ? (
                <span className="absolute bottom-[3px] left-1/2 h-[3px] w-4 -translate-x-1/2 rounded-full bg-white/90" />
              ) : (
                <span className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-white/85" />
              )}
            </button>
          ))}
        </div>
        {/* Tray (right): TWO separate 36px pills, as measured on
            the real shelf (2026-12-04) — the date pill opens the
            tray calendar, the time + status pill opens quick
            settings. Contents follow the real order: time, then
            status glyphs, battery as an icon only (no % text —
            the percentage lives in the QS panel, like the real
            OS). The open pill is highlighted. */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            className={`flex h-9 items-center rounded-full bg-white/10 px-3 text-sm tabular-nums ring-1 ring-white/5 transition hover:bg-white/15 ${calOpen ? "bg-white/20" : ""}`}
            onClick={openTrayCalendar}
            title={t("カレンダー")}
            aria-label={t("カレンダー")}
            aria-pressed={calOpen}
          >
            {(() => {
              try {
                return new Intl.DateTimeFormat(settings.lang, {
                  month: "long",
                  day: "numeric",
                }).format(now);
              } catch {
                return `${now.getMonth() + 1}/${now.getDate()}`;
              }
            })()}
          </button>
          <button
            className={`relative flex h-9 items-center gap-2 rounded-full bg-white/10 px-3 ring-1 ring-white/5 transition hover:bg-white/15 ${qsOpen ? "bg-white/20" : ""}`}
            onClick={openQuickSettings}
            title={t("通知とクイック設定")}
            aria-label={t("通知とクイック設定")}
            aria-pressed={qsOpen}
          >
            <span className="text-sm tabular-nums">
              {hh}:{mm}
              {settings.showSeconds ? `:${ss}` : ""}
              {ampm}
            </span>
            <span className={online ? "" : "opacity-40"} title={online ? t("オンライン") : t("オフライン")}>
              <LucideGlyph name="wifi" size={16} />
            </span>
            <BatteryIndicator iconOnly />
            {qsBadge}
          </button>
        </div>
      </footer>
    );
  }

  return (
    <footer data-shell-bar style={OS_BAR_STYLE} className="absolute inset-x-0 bottom-0 z-[9000] flex h-12 items-stretch pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_0_rgba(255,255,255,0.12)] backdrop-blur">
      {/* Start button — flat, full height, Win10 style */}
      <button
        className={`flex shrink-0 items-center justify-center text-slate-100 transition-colors hover:bg-white/10 ${
          isMobile ? "w-12" : "w-14"
        } ${wm.startOpen ? "bg-white/15" : ""}`}
        style={wm.startOpen ? { color: settings.accent } : undefined}
        onClick={() => wm.setStartOpen(!wm.startOpen)}
        title={t("スタート")}
        aria-label={t("スタート")}
      >
        <WindowsLogo className="h-5 w-5" />
      </button>

      {/* Search box (desktop widths only — Win10 places it right of Start) */}
      {!isMobile && (
        <div ref={searchRef} className="relative flex shrink-0 items-center py-1.5">
          <div className="flex h-full w-11 items-center justify-center bg-white/10 px-0 ring-1 ring-white/15 focus-within:bg-white/15 focus-within:ring-white/30 lg:w-60 lg:justify-start lg:gap-2 lg:px-3">
            <LucideGlyph name="search" size={14} />
            <input
              className="hidden w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none lg:block"
              placeholder={t("検索")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setSearchFocus(true)}
              onKeyDown={(e) => {
                // Enter opens the top candidate (2026-12-16,
                // review batch 2 #3). Apps that match but are
                // not installed yet used to fall through and do
                // nothing at all — the calculator is not a
                // default install, so 「電卓」+ Enter looked
                // broken. They open the same way the Start menu
                // opens catalog apps.
                if (e.key === "Enter") {
                  if (results.length > 0) openResult(results[0].id);
                  else if (storeOnlyMatches.length > 0) openResult(storeOnlyMatches[0].id);
                }
                if (e.key === "Escape") {
                  setQuery("");
                  setSearchFocus(false);
                }
              }}
              aria-label={t("アプリ検索")}
            />
            {query && (
              <button
                className="hidden text-xs text-slate-400 hover:text-slate-200 lg:block"
                onClick={() => setQuery("")}
                aria-label={t("検索をクリア")}
              >
                <LucideGlyph name="x" size={12} />
              </button>
            )}
          </div>
          {searchFocus && query.trim() && (
            <div className="absolute bottom-full left-0 mb-1 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-md bg-[#1b2129]/98 shadow-2xl ring-1 ring-white/20 backdrop-blur">
              {results.length === 0 ? (
                storeOnlyMatches.length > 0 ? (
                  <div className="px-4 py-3">
                    <p className="text-sm text-slate-300">
                      「{query}{t("」はインストール済みアプリにはありません")}</p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {t("App Store には")}{storeOnlyMatches.length} {t("件あります（")}{storeOnlyMatches.slice(0, 3).map((a) => appTitle(a)).join("、")}
                      {storeOnlyMatches.length > 3 ? t(" ほか") : ""}）
                    </p>
                    <button
                      className="mt-2 rounded-full bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
                      onClick={searchInStore}
                    >
                      {t("App Store で探す")}</button>
                  </div>
                ) : (
                  <p className="px-4 py-3 text-sm text-slate-400">「{query}{t("」に一致するアプリはありません")}</p>
                )
              ) : (
                <ul className="max-h-80 overflow-y-auto py-1">
                  {results.map((app) => (
                    <li key={app.id}>
                      <button
                        className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-white/10"
                        onClick={() => openResult(app.id)}
                      >
                        <AppIcon appId={app.id} size={28} />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{appTitle(app)}</span>
                          <span className="block truncate text-xs text-slate-400">{appDescription(app)}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* Task View (Win10 places it right of the search box):
          opens the all-windows overview. */}
      {!isMobile && (
        <button
          className={`flex w-12 shrink-0 items-center justify-center transition-colors hover:bg-white/10 ${overviewOpen ? "bg-white/15" : ""}`}
          onClick={toggleWindowOverview}
          title={t("タスクビュー")}
          aria-label={t("タスクビュー")}
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
            <g fill="none" stroke="currentColor" strokeWidth="1.7">
              <rect x="7" y="5" width="14" height="14" rx="1" fill="rgba(255,255,255,0.18)" />
              <rect x="3" y="3" width="14" height="14" rx="1" />
            </g>
          </svg>
        </button>
      )}

      {/* Pinned + running apps */}
      <div className="flex min-w-0 flex-1 items-stretch gap-0.5 overflow-x-auto px-1">
        {items.map((app) => {
          const winIds = runningByApp.get(app.id) ?? [];
          const running = winIds.length > 0;
          const active = running && wm.windows.some((w) => w.id === wm.activeId && w.appId === app.id);
          const anyMinimized = running && wm.windows.filter((w) => w.appId === app.id).every((w) => w.minimized);
          return (
            <button
              key={app.id}
              className={`relative flex shrink-0 items-center justify-center transition-colors hover:bg-white/10 ${
                isMobile ? "w-11" : "w-12"
              } ${active ? "bg-white/15" : ""}`}
              onClick={() => activateApp(app.id, appTitle(app), app.icon)}
              onContextMenu={onBarCtx(app.id)}
              title={appTitle(app)}
              aria-label={appTitle(app)}
            >
              <span className={`leading-none ${anyMinimized ? "opacity-50" : ""}`}>
                <AppIcon appId={app.id} size={isMobile ? 30 : 26} />
              </span>
              {running && (
                <span
                  className="absolute inset-x-1.5 bottom-0 h-[3px] rounded-t"
                  style={{ backgroundColor: active ? settings.accent : "rgba(255,255,255,0.55)" }}
                />
              )}
            </button>
          );
        })}
        {/* Running windows that are not tied to a registry app (safety net) */}
        {wm.windows
          .filter((w) => !items.some((a) => a.id === w.appId))
          .map((w) => (
            <button
              key={w.id}
              className={`relative flex w-12 shrink-0 items-center justify-center hover:bg-white/10 ${
                wm.activeId === w.id && !w.minimized ? "bg-white/15" : ""
              }`}
              onClick={() => wm.taskbarActivate(w.id)}
              onContextMenu={onBarCtx(w.appId)}
              title={w.title}
            >
              <AppIcon appId={w.appId} size={26} fallback={w.icon} />
              <span
                className="absolute inset-x-1.5 bottom-0 h-[3px] rounded-t"
                style={{ backgroundColor: "rgba(255,255,255,0.55)" }}
              />
            </button>
          ))}
      </div>

      {/* System tray: quick settings, clock (time over date, Win10 style) */}
      <div className="flex shrink-0 items-stretch">
        <button
          className="relative flex w-12 items-center justify-center gap-1 text-base hover:bg-white/10"
          onClick={openQuickSettings}
          title={t("クイック設定")}
          aria-label={t("クイック設定")}
        >
          <LucideGlyph name="wifi" size={14} />
          <LucideGlyph name="volume-2" size={14} />
          {qsBadge}
        </button>
        {/* Real battery level (Battery Status API); renders
            nothing where the API is unavailable — no fake gauge. */}
        <BatteryIndicator />
        <button
          className="flex flex-col items-center justify-center px-2 leading-tight hover:bg-white/10"
          onClick={openTrayCalendar}
          title={t("カレンダー")}
          aria-label={t("カレンダー")}
          aria-expanded={calOpen}
        >
          <div className="font-mono text-[13px] tabular-nums">
            {hh}:{mm}
            {settings.showSeconds ? `:${ss}` : ""}
            {ampm}
          </div>
          <div className="text-[11px] text-slate-300">
            {now.getFullYear()}/{now.getMonth() + 1}/{now.getDate()}
          </div>
        </button>
        {/* Show-desktop sliver at the far right edge (Win10) */}
        <button
          className="relative w-2 border-l border-white/15 hover:bg-white/20 after:absolute after:inset-y-0 after:-left-4 after:right-0 after:content-['']"
          onClick={showDesktop}
          title={t("デスクトップを表示")}
          aria-label={t("デスクトップを表示")}
        />
      </div>
      {barMenuEl}
    </footer>
  );
}
