import { useEffect, useRef, useState } from "react";
import { APPS, HIDDEN_APPS, appById, appMatchesQuery, appTitle, appDescription, GENRES, genreOf } from "../apps/registry";
import { useWindowManager } from "../wm/WindowManager";
import { useInstalledApps } from "../lib/installedApps";
import { useSupporterAppUnlocked } from "../lib/supporterRewards";
import { useDevMode } from "../lib/devMode";
import { useIsMobile } from "../lib/useIsMobile";
import { shellThemeOf, useOsSettings } from "../lib/settings";
import { getWispUrl } from "../lib/wisp";
import { lockNow, sortUsersByRecent, switchUser, useUsers } from "../lib/users";
import { useUserAppDefs } from "../lib/devProjects";
import { useRecents } from "../lib/recents";
import {
  applyStartSort,
  startTileIconSize,
  useStartPrefs,
} from "../lib/startPrefs";
import { usePinnedApps } from "../lib/pinnedApps";
import { requestPinMenu } from "./PinMenu";
import { switchWorkspace, useWorkspaceState, workspaceCount, workspaceOf } from "../lib/workspaces";
import AppIcon, { LucideGlyph, NamedIcon } from "./AppIcon";

import { t } from "../lib/i18n";
import { I18nText } from "./I18nText";

/** The multicolour Google "G" (the real Chromebook launcher's
 *  search pill carries it at the left edge). */
function GoogleG({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 30.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/>
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-6.2 0-11.3-4.1-13.2-9.7l-6.5 5C8 39.4 15.4 44 24 44z"/>
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/>
    </svg>
  );
}

/** Google Lens mark (right edge of the real launcher's search pill). */
function GoogleLens({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
      <path d="M4 8V6.5A2.5 2.5 0 0 1 6.5 4H8"/>
      <path d="M16 4h1.5A2.5 2.5 0 0 1 20 6.5V8"/>
      <path d="M20 16v1.5a2.5 2.5 0 0 1-2.5 2.5H16"/>
      <path d="M8 20H6.5A2.5 2.5 0 0 1 4 17.5V16"/>
      <circle cx="12" cy="12" r="3.4"/>
      <circle cx="17.4" cy="6.6" r="1.2" fill="currentColor" stroke="none"/>
    </svg>
  );
}
/**
 * Windows 10 style Start menu:
 *  - left rail: user at the top; settings / power at the bottom
 *  - middle: alphabetical app list (installed apps)
 *  - right: live-tile style pinned area
 * Power opens a small flyout (lock — always available, with or without
 * a password — user switch, reload) — the Win10 placement for
 * account/power actions.
 */
export default function StartMenu() {
  const wm = useWindowManager();
  const settings = useOsSettings();
  const { installed } = useInstalledApps();
  const { users, active } = useUsers();
  const isMobile = useIsMobile();
  const userDefs = useUserAppDefs();
  const supporterUnlocked = useSupporterAppUnlocked();
  const devMode = useDevMode();
  const [powerOpen, setPowerOpen] = useState(false);
  /** Launcher search (Win11 / macOS / Ubuntu / ChromeOS panels). */
  const [menuQuery, setMenuQuery] = useState("");
  /** Recently used apps (the ChromeOS launcher's recents section). */
  const recents = useRecents();
  /** スタートの並べ方 (Wave 11 W11-6): sort order + tile size. */
  const startPrefs = useStartPrefs();
  /** Wave 10 A8: the per-user pin board (lib/pinnedApps). */
  const userPins = usePinnedApps();
  const [pinOnly, setPinOnly] = useState(false);
  const pressTimer = useRef<number | null>(null);
  /** Right-click / long-press on any app entry opens the pin menu. */
  const pinMenuHandlers = (appId: string) => ({
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      requestPinMenu(appId, e.clientX, e.clientY);
    },
    onPointerDown: (e: React.PointerEvent) => {
      const { clientX: x, clientY: y } = e;
      pressTimer.current = window.setTimeout(
        () => requestPinMenu(appId, x, y),
        550,
      );
    },
    onPointerUp: () => {
      if (pressTimer.current) window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    },
    onPointerLeave: () => {
      if (pressTimer.current) window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    },
  });
  /** ChromeOS launcher: the "continue" section's collapse state. */
  const [continueCollapsed, setContinueCollapsed] = useState(false);
  /** iPadOS App Library: the category box currently expanded
   *  into a full grid (null = the box overview). */
  const [expandedGenre, setExpandedGenre] = useState<string | null>(null);
  /** Win11 Start: the "すべてのアプリ" alphabetical list view
   *  (2026-12-17). The real Windows 11 Start switches between the
   *  pinned grid and this list; reset on close like the query. */
  const [allView, setAllView] = useState(false);
  const theme = shellThemeOf(settings);
  /** Ubuntu workspaces (lib/workspaces) for the Activities strip. */
  const wsState = useWorkspaceState();
  /** Full-screen overlays: swipe-up tracking (iPadOS App Library). */
  const overlaySwipeRef = useRef<{ startY: number } | null>(null);

  // Esc closes the menu in EVERY skin (2026-12-03 bug fix): the
  // search fields only handled Esc while focused, and on the
  // full-screen skins (iPadOS App Library above all) that left
  // the user with no way out at all — the backdrop click never
  // fired either, because the overlay's children cover the whole
  // surface so the root itself is never the click target.
  const startOpenNow = wm.startOpen;
  const setStartOpen = wm.setStartOpen;
  useEffect(() => {
    if (!startOpenNow) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setStartOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [startOpenNow, setStartOpen]);

  // The App Library always reopens on its box overview.
  // 2026-12-09: the launcher search query is reset on close too —
  // StartMenu stays mounted while closed (it only returns null), so
  // menuQuery survived a close/reopen and the menu reopened already
  // filtered by a stale query the user no longer remembered typing.
  useEffect(() => {
    if (!startOpenNow) { setExpandedGenre(null); setMenuQuery(""); setAllView(false); }
  }, [startOpenNow]);

  if (!wm.startOpen) return null;

  const allApps = [
    ...APPS.filter((a) => installed.includes(a.id)),
    // Hidden apps (ad-gate reward) join only while unlocked here.
    // Developer mode counts as unlocked and skips the install
    // requirement too (lib/supporterRewards bypass, 2026-12-15).
    ...(supporterUnlocked
      ? HIDDEN_APPS.filter((a) => devMode || installed.includes(a.id))
      : []),
    ...userDefs,
  ];
  // Wave 11 W11-6: the saved start sort applies to the browse
  // lists of every skin. Search results (menuQuery non-empty)
  // are computed from allApps directly and keep their order.
  const sortedApps = applyStartSort(allApps, startPrefs, recents);
  const tiles = settings.pinnedApps
    .map((id) => allApps.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => a !== undefined && (installed.includes(a.id) || (devMode && HIDDEN_APPS.some((h) => h.id === a.id))));
  const store = appById("appstore");
  const settingsApp = appById("settings");
  const usersApp = appById("users");

  const open = (id: string) => {
    // User-made apps are not in the registry — resolve from the
    // combined list first (appById would return a wrong fallback).
    const app = allApps.find((a) => a.id === id) ?? appById(id);
    wm.openWindow(app.id, appTitle(app), app.icon);
  };

  const doLock = () => {
    wm.setStartOpen(false);
    lockNow();
  };

  const appRow = (app: (typeof allApps)[number]) => (
    <li key={app.id}>
      <button
        className={`flex w-full items-center gap-3 rounded text-left hover:bg-white/10 ${
          isMobile ? "px-3 py-2.5" : "px-2.5 py-1.5"
        }`}
        onClick={() => open(app.id)}
        {...pinMenuHandlers(app.id)}
      >
        <AppIcon appId={app.id} size={isMobile ? 38 : 30} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{appTitle(app)}</span>
          <span className="block truncate text-xs text-slate-400">{appDescription(app)}</span>
        </span>
        {userPins.includes(app.id) && <span className="ml-auto shrink-0 text-xs" aria-hidden><LucideGlyph name="map-pin" size={12} /></span>}
      </button>
    </li>
  );
  const pinnedAppsList = userPins
    .map((id) => allApps.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => a !== undefined);
  const listApps = pinOnly
    ? sortedApps.filter((a) => userPins.includes(a.id))
    : sortedApps;
  const appList = (
    <div className="flex min-h-0 flex-1 flex-col">
      {!menuQuery.trim() && pinnedAppsList.length > 0 && (
        <div className="shrink-0 border-b border-white/10 px-2 pb-1 pt-2">
          <div className="flex items-center gap-2 px-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              {t("📌 よく使う")}
            </p>
            <button
              className={`ml-auto rounded-full px-2 py-0.5 text-[11px] ring-1 ring-white/15 ${pinOnly ? "bg-sky-600 text-white" : "bg-white/5 text-slate-300 hover:bg-white/10"}`}
              onClick={() => setPinOnly((v) => !v)}
            >
              {t("ピンだけ表示")}
            </button>
          </div>
          <ul className="gap-0.5">{pinnedAppsList.map(appRow)}</ul>
        </div>
      )}
      <ul className="min-h-0 flex-1 gap-0.5 overflow-y-auto p-2">
        {listApps.map(appRow)}
        {pinOnly && listApps.length === 0 && (
          <li className="px-2 py-3 text-sm text-slate-400">
            {t("ピン留めしたアプリがありません。アプリを右クリック（長押し）してピン留めできます。")}
          </li>
        )}
      </ul>
    </div>
  );

  const tileGrid = (
    <div className={`grid gap-1.5 ${isMobile ? "grid-cols-4" : "grid-cols-3"}`}>
      {tiles.map((app) => (
        <button
          key={app.id}
          className="flex aspect-square flex-col items-start justify-between p-2 text-left text-white transition hover:brightness-125"
          style={{ backgroundColor: settings.accent }}
          onClick={() => open(app.id)}
          title={appTitle(app)}
        >
          <AppIcon appId={app.id} size={isMobile ? 30 : 36} />
          <span className="w-full truncate text-[11px] font-medium leading-tight">{appTitle(app)}</span>
        </button>
      ))}
      <button
        className="flex aspect-square flex-col items-start justify-between bg-slate-700 p-2 text-left text-white transition hover:brightness-125"
        onClick={() => open(store.id)}
        title={appTitle(store)}
      >
        <AppIcon appId={store.id} size={isMobile ? 30 : 36} />
        <span className="w-full truncate text-[11px] font-medium leading-tight">App Store</span>
      </button>
    </div>
  );

  const shownApps = menuQuery.trim()
    ? allApps.filter((a) => appMatchesQuery(a, menuQuery))
    : sortedApps;

  const powerFlyoutPos =
    theme === "win11" || theme === "chromeos"
      ? "bottom-16 right-4"
      : theme === "macos" || theme === "ubuntu"
        ? "bottom-20 left-6"
        : "bottom-14 left-12";
  const powerFlyout = powerOpen && (
    <div className={`absolute z-10 w-52 overflow-hidden rounded-xl bg-[#242b34] py-1 shadow-2xl ring-1 ring-white/20 ${powerFlyoutPos}`}>
      <button className="block w-full px-4 py-2 text-left text-sm hover:bg-white/10" onClick={doLock}>
        {<I18nText jp={"ロック"} />}</button>
      {/* Wave 12: direct user switching — picking a person here
          goes straight to THAT user's sign-in: switchUser makes
          them active and reloads, so the shell comes back on
          their lock screen (their password / pattern /
          biometrics are still required there — nothing is
          skipped). Recent users first; user management stays
          one more click away below. */}
      {sortUsersByRecent(users)
        .filter((u) => u.id !== active.id)
        .map((u) => (
          <button
            key={u.id}
            className="block w-full px-4 py-2 text-left text-sm hover:bg-white/10"
            onClick={() => switchUser(u.id)}
            title={t("ユーザーを切り替え")}
          >
            <span className="inline-flex items-center gap-1.5"><LucideGlyph name="users" size={13} /> <NamedIcon name={u.icon} size={13} /> {u.name}</span>
          </button>
        ))}
      <button
        className="block w-full px-4 py-2 text-left text-sm hover:bg-white/10"
        onClick={() => open(usersApp.id)}
      >
        {t("👥 ユーザーを管理…")}</button>
      <button
        className="block w-full px-4 py-2 text-left text-sm hover:bg-white/10"
        onClick={() => window.location.reload()}
      >
        {<I18nText jp={"再読み込み"} />}</button>
    </div>
  );

  const rail = (
    <div className="flex w-12 shrink-0 flex-col items-center justify-between bg-black/25 py-2">
      <div className="flex flex-col items-center gap-1">
        <span
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20"
          title={active.name}
        >
          <NamedIcon name={active.icon} size={17} />
        </span>
        <span className="max-w-11 truncate px-0.5 text-[9px] text-slate-300">{active.name}</span>
      </div>
      <div className="relative flex flex-col items-center gap-1">
        <button
          className="flex h-10 w-10 items-center justify-center rounded hover:bg-white/10"
          onClick={() => open(settingsApp.id)}
          title={t("設定")}
          aria-label={t("設定")}
        >
          <LucideGlyph name="settings" size={17} />
        </button>
        <button
          className={`flex h-10 w-10 items-center justify-center rounded hover:bg-white/10 ${powerOpen ? "bg-white/15" : ""}`}
          onClick={() => setPowerOpen((v) => !v)}
          title={t("電源")}
          aria-label={t("電源")}
        >
          ⏻
        </button>
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <div className="absolute inset-x-0 bottom-12 z-[9999] flex max-h-[calc(100%-3.5rem)] flex-col overflow-hidden bg-[#171c22]/98 text-slate-100 shadow-2xl ring-1 ring-white/20 backdrop-blur">
        <div className="relative flex min-h-0 flex-1">
          {rail}
          <div className="flex min-w-0 flex-1 flex-col">
            {/* 2026-12-08: モバイル版にも検索欄を追加（従来はデスクトップ
                スキンにしか無く、全アプリを未フィルタでスクロールする
                しかなかった）。挙動は searchField と同じ（Enterで先頭を
                起動、✕でクリア、該当なし表示あり）。 */}
            <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
              <span className="shrink-0 text-sm text-slate-300"><LucideGlyph name="search" size={14} /></span>
              <input
                className="min-w-0 flex-1 bg-transparent text-sm text-slate-100 outline-none placeholder:text-slate-500"
                placeholder={t("アプリを検索")}
                value={menuQuery}
                onChange={(e) => setMenuQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && shownApps.length > 0) open(shownApps[0].id);
                  if (e.key === "Escape") wm.setStartOpen(false);
                }}
                aria-label={t("アプリ検索")}
              />
              {menuQuery && (
                <button className="shrink-0 text-xs text-slate-400 hover:text-slate-200" onClick={() => setMenuQuery("")} aria-label={t("検索をクリア")}>
                  <LucideGlyph name="x" size={11} />
                </button>
              )}
            </div>
            <div className="border-b border-white/10 px-3 py-2">
              <p className="text-sm font-semibold">{t("ピン留め")}</p>
            </div>
            <div className="max-h-44 overflow-y-auto p-2">{tileGrid}</div>
            <div className="border-y border-white/10 px-3 py-2">
              <p className="text-sm font-semibold">{t("すべてのアプリ")}</p>
            </div>
            {menuQuery.trim() ? (
              <ul className="min-h-0 flex-1 gap-0.5 overflow-y-auto p-2">
                {shownApps.map((app) => (
                  <li key={app.id}>
                    <button
                      className="flex w-full items-center gap-3 rounded px-3 py-2.5 text-left hover:bg-white/10"
                      onClick={() => open(app.id)}
                    >
                      <AppIcon appId={app.id} size={38} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{appTitle(app)}</span>
                        <span className="block truncate text-xs text-slate-400">{appDescription(app)}</span>
                      </span>
                    </button>
                  </li>
                ))}
                {shownApps.length === 0 && (
                  <li className="px-3 py-3 text-sm text-slate-400">「{menuQuery}{t("」に一致するアプリはありません")}</li>
                )}
              </ul>
            ) : appList}
          </div>
          {powerFlyout}
        </div>
        <div className="border-t border-white/10 px-4 py-1.5 text-[11px] text-slate-500">
          Wisp: {getWispUrl()}
        </div>
      </div>
    );
  }

  // ---- shell theme launchers (desktop widths) ---------------------
  // Win10 keeps the classic menu below. The other themes keep every
  // capability (search, all apps, pinned, user / settings / power)
  // in their own OS's launcher idiom.
  const searchField = (pillClass: string, inputClass: string) => (
    <div className={pillClass}>
      <span className="shrink-0 text-sm text-slate-300"><LucideGlyph name="search" size={14} /></span>
      <input
        className={inputClass}
        placeholder={t("アプリを検索")}
        value={menuQuery}
        onChange={(e) => setMenuQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && shownApps.length > 0) open(shownApps[0].id);
          if (e.key === "Escape") wm.setStartOpen(false);
        }}
        aria-label={t("アプリ検索")}
      />
      {menuQuery && (
        <button className="shrink-0 text-xs text-slate-400 hover:text-slate-200" onClick={() => setMenuQuery("")} aria-label={t("検索をクリア")}>
          <LucideGlyph name="x" size={11} />
        </button>
      )}
    </div>
  );

  const userFooter = () => (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20">
          <NamedIcon name={active.icon} size={15} />
        </span>
        <span className="truncate text-sm font-medium">{active.name}</span>
      </span>
      <span className="flex-1" />
      <button
        className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10"
        onClick={() => open(settingsApp.id)}
        title={t("設定")}
        aria-label={t("設定")}
      >
        <LucideGlyph name="settings" size={16} />
      </button>
      <button
        className={`flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10 ${powerOpen ? "bg-white/15" : ""}`}
        onClick={() => setPowerOpen((v) => !v)}
        title={t("電源")}
        aria-label={t("電源")}
      >
        ⏻
      </button>
    </>
  );

  if (theme === "win11") {
    // "Recommended" is the real Windows 11 section: the apps the user
    // actually opened most recently (lib/recents), newest first, with
    // a relative time — never a decorative slice of the catalog. The
    // section disappears entirely until something has been opened.
    const recommended = recents
      .map((e) => ({ entry: e, app: allApps.find((a) => a.id === e.appId) }))
      .filter((x): x is { entry: (typeof recents)[number]; app: NonNullable<typeof x.app> } => x.app !== undefined)
      .slice(0, 6);
    const relTime = (ts: number): string => {
      const mins = Math.max(1, Math.floor((Date.now() - ts) / 60000));
      if (mins < 60) return t("{min}分前", { min: mins });
      const hours = Math.floor(mins / 60);
      if (hours < 24) return t("{h}時間前", { h: hours });
      return t("{d}日前", { d: Math.floor(hours / 24) });
    };
    return (
      <div className="shell-panel-in absolute bottom-14 left-1/2 z-[9999] flex max-h-[calc(100%-5rem)] w-[37rem] max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-col overflow-hidden rounded-2xl bg-[#242424]/85 text-slate-100 shadow-[0_24px_70px_rgba(0,0,0,0.5)] ring-1 ring-white/15 backdrop-blur-2xl">
        {searchField(
          "mx-6 mt-5 flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 ring-1 ring-white/10 focus-within:ring-sky-400/60",
          "w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none",
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-2">
          <div className="mb-1 mt-4 flex items-center px-1">
            <p className="min-w-0 flex-1 text-[13px] font-semibold">
              {allView && !menuQuery.trim() ? t("すべてのアプリ") : t("ピン留め")}
            </p>
            {!menuQuery.trim() && (
              <button
                type="button"
                onClick={() => setAllView((v) => !v)}
                className="shrink-0 rounded-md bg-white/10 px-2.5 py-1 text-[11px] font-medium ring-1 ring-white/10 transition hover:bg-white/15"
              >
                {allView ? `‹ ${t("戻る")}` : `${t("すべてのアプリ")} ›`}
              </button>
            )}
          </div>
          {menuQuery.trim() ? (
            <div className="grid grid-cols-6 gap-1">
              {shownApps.map((app) => (
                <button
                  key={app.id}
                  className="flex flex-col items-center gap-1.5 rounded-lg px-1 py-3 transition hover:bg-white/10 active:scale-95"
                  onClick={() => open(app.id)}
                  title={appTitle(app)}
                  {...pinMenuHandlers(app.id)}
                >
                  <AppIcon appId={app.id} size={30} />
                  <span className="w-full truncate text-center text-[11px] leading-tight">{appTitle(app)}</span>
                </button>
              ))}
              {shownApps.length === 0 && (
                <p className="col-span-6 px-1 py-3 text-sm text-slate-400">「{menuQuery}{t("」に一致するアプリはありません")}</p>
              )}
            </div>
          ) : allView ? (
            // All-apps list: alphabetical rows grouped by their
            // first character, like the real Windows 11 list.
            <div className="pb-2">
              {(() => {
                const sorted = [...allApps].sort((a, b) =>
                  appTitle(a).localeCompare(appTitle(b), "ja"),
                );
                const groups = new Map<string, typeof sorted>();
                for (const app of sorted) {
                  const head = (appTitle(app).trim()[0] ?? "#").toUpperCase();
                  const key = /[a-z]/i.test(head) ? head : /[0-9]/.test(head) ? "#" : head;
                  const bucket = groups.get(key) ?? [];
                  bucket.push(app);
                  groups.set(key, bucket);
                }
                return [...groups.entries()].map(([head, apps]) => (
                  <div key={head}>
                    <p className="px-1 pb-0.5 pt-3 text-[11px] font-semibold text-slate-400">{head}</p>
                    {apps.map((app) => (
                      <button
                        key={app.id}
                        className="flex w-full items-center gap-3 rounded-lg px-2 py-[7px] text-left transition hover:bg-white/10"
                        onClick={() => open(app.id)}
                        title={appTitle(app)}
                        {...pinMenuHandlers(app.id)}
                      >
                        <AppIcon appId={app.id} size={24} />
                        <span className="min-w-0 flex-1 truncate text-[13px]">{appTitle(app)}</span>
                      </button>
                    ))}
                  </div>
                ));
              })()}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-6 gap-1">
                {tiles.map((app) => (
                  <button
                    key={app.id}
                    className="flex flex-col items-center gap-1.5 rounded-lg px-1 py-3 transition hover:bg-white/10 active:scale-95"
                    onClick={() => open(app.id)}
                    title={appTitle(app)}
                    {...pinMenuHandlers(app.id)}
                  >
                    <AppIcon appId={app.id} size={30} />
                    <span className="w-full truncate text-center text-[11px] leading-tight">{appTitle(app)}</span>
                  </button>
                ))}
              </div>
              {pinnedAppsList.length > 0 && (
                <>
                  <p className="mb-1 mt-4 px-1 text-[13px] font-semibold">{t("📌 よく使う")}</p>
                  <div className="grid grid-cols-6 gap-1">
                    {pinnedAppsList.map((app) => (
                      <button
                        key={app.id}
                        className="flex flex-col items-center gap-1.5 rounded-lg px-1 py-3 transition hover:bg-white/10 active:scale-95"
                        onClick={() => open(app.id)}
                        title={appTitle(app)}
                        {...pinMenuHandlers(app.id)}
                      >
                        <AppIcon appId={app.id} size={30} />
                        <span className="w-full truncate text-center text-[11px] leading-tight">{appTitle(app)}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              {recommended.length > 0 && (
                <>
                  <p className="mb-1 mt-4 px-1 text-[13px] font-semibold">{t("おすすめ")}</p>
                  <div className="grid grid-cols-2 gap-1 pb-2">
                    {recommended.map(({ entry, app }) => (
                      <button
                        key={app.id}
                        className="flex items-center gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-white/10"
                        onClick={() => open(app.id)}
                      >
                        <AppIcon appId={app.id} size={30} />
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium">{appTitle(app)}</span>
                          <span className="block truncate text-[11px] text-slate-400">{relTime(entry.last)}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </div>
        <div className="relative flex items-center gap-1 bg-black/30 px-6 py-3">
          {userFooter()}
        </div>
        {powerFlyout}
      </div>
    );
  }

  if (theme === "ios") {
    // iPadOS App Library (2026-12-08 fidelity pass): NOT a flat
    // Launchpad grid — the real library groups apps into frosted
    // category boxes. Each box shows up to three large icons plus
    // a mini-cluster of the rest; a large icon opens its app,
    // while the mini-cluster (or the box label) expands the
    // category into a full grid with a way back. A leading
    // Suggestions box carries the real recents when there are
    // any. Searching flattens to the plain result grid, like the
    // real library search. No user footer / power flyout here —
    // the real library has neither.
    const searching = menuQuery.trim().length > 0;
    const expanded = expandedGenre
      ? GENRES.find((g) => g.id === expandedGenre)
      : undefined;
    const expandedApps = expanded
      ? applyStartSort(
          allApps.filter((a) => genreOf(a.id) === expanded.id),
          startPrefs,
          recents,
        )
      : [];
    const suggested = recents
      .map((e) => allApps.find((a) => a.id === e.appId))
      .filter((a): a is NonNullable<typeof a> => a !== undefined)
      .slice(0, 7);
    const flatIcon = (app: (typeof allApps)[number]) => (
      <button
        key={app.id}
        className="flex flex-col items-center gap-1.5 transition hover:scale-105 active:scale-95"
        onClick={() => open(app.id)}
        title={appTitle(app)}
        {...pinMenuHandlers(app.id)}
      >
        <AppIcon appId={app.id} size={startTileIconSize(startPrefs.tile)} />
        <span className="w-full truncate text-center text-xs font-medium drop-shadow">{appTitle(app)}</span>
      </button>
    );
    const boxFor = (
      key: string,
      label: string,
      apps: typeof allApps,
      onExpand?: () => void,
    ) => {
      if (apps.length === 0) return null;
      const big = apps.slice(0, 3);
      const rest = apps.slice(3);
      return (
        <div key={key} className="flex flex-col items-center gap-2">
          <div className="grid w-full max-w-[190px] grid-cols-2 gap-2 rounded-[1.4rem] bg-white/20 p-2.5 shadow-lg ring-1 ring-white/25 backdrop-blur-2xl">
            {big.map((app) => (
              <button
                key={app.id}
                onClick={() => open(app.id)}
                title={appTitle(app)}
                className="flex items-center justify-center rounded-2xl transition hover:scale-105 active:scale-95"
              >
                <AppIcon appId={app.id} size={56} />
              </button>
            ))}
            {rest.length > 0 ? (
              <button
                onClick={onExpand}
                title={label}
                aria-label={label}
                className="grid grid-cols-2 content-center justify-items-center gap-1 rounded-2xl bg-white/10 p-1.5 transition hover:scale-105 active:scale-95"
              >
                {rest.slice(0, 4).map((app) => (
                  <AppIcon key={app.id} appId={app.id} size={24} />
                ))}
              </button>
            ) : (
              <span aria-hidden />
            )}
          </div>
          <button
            onClick={onExpand}
            className="max-w-full truncate text-[13px] font-medium text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.6)]"
          >
            {label}
          </button>
        </div>
      );
    };
    return (
      <div
        className="shell-overlay-in absolute inset-0 z-[9999] flex flex-col bg-slate-950/45 text-slate-100 backdrop-blur-2xl"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button, input, a, [data-keep-open]")) return;
          wm.setStartOpen(false);
        }}
        onPointerDown={(e) => {
          overlaySwipeRef.current = { startY: e.clientY };
        }}
        onPointerUp={(e) => {
          const s = overlaySwipeRef.current;
          overlaySwipeRef.current = null;
          // Swipe up dismisses the App Library, like the real one.
          if (s && e.clientY - s.startY < -70) wm.setStartOpen(false);
        }}
      >
        <div className="mx-auto mt-9 w-72 max-w-[calc(100vw-2rem)]" data-keep-open>
          {searchField(
            "flex items-center gap-2 rounded-lg bg-white/15 px-3 py-1.5 ring-1 ring-white/25 focus-within:ring-white/60",
            "w-full bg-transparent text-center text-sm text-white placeholder:text-slate-300 focus:outline-none",
          )}
        </div>
        {searching ? (
          <div className="grid min-h-0 flex-1 content-start grid-cols-6 gap-x-2 gap-y-8 overflow-y-auto px-10 py-10 sm:px-20">
            {shownApps.map(flatIcon)}
            {shownApps.length === 0 && (
              <p className="col-span-full text-center text-sm text-slate-300">「{menuQuery}{t("」に一致するアプリはありません")}</p>
            )}
          </div>
        ) : expanded ? (
          <>
            <div className="mx-auto mt-6 flex w-full max-w-3xl items-center gap-2 px-6">
              <button
                onClick={() => setExpandedGenre(null)}
                className="rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-semibold text-white ring-1 ring-white/25 transition hover:bg-white/25 active:scale-95"
              >
                ‹ {t("戻る")}
              </button>
              <p className="text-lg font-semibold">{expanded.label}</p>
            </div>
            <div className="grid min-h-0 flex-1 content-start grid-cols-6 gap-x-2 gap-y-8 overflow-y-auto px-10 py-8 sm:px-20">
              {expandedApps.map(flatIcon)}
            </div>
          </>
        ) : (
          <div className="grid min-h-0 flex-1 content-start grid-cols-3 gap-x-4 gap-y-8 overflow-y-auto px-8 py-10 sm:px-16 lg:grid-cols-4">
            {boxFor("pinned", t("📌 よく使う"), pinnedAppsList)}
            {boxFor("suggested", t("おすすめ"), suggested)}
            {GENRES.map((g) =>
              boxFor(g.id, g.label, allApps.filter((a) => genreOf(a.id) === g.id), () =>
                setExpandedGenre(g.id),
              ),
            )}
          </div>
        )}
        {/* iPadOS home indicator: the cue for swipe-up-to-dismiss. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-1.5 flex justify-center" aria-hidden>
          <div className="h-[5px] w-36 rounded-full bg-white/70" />
        </div>
      </div>
    );
  }

  if (theme === "macos") {
    // macOS Launchpad: a full-screen blurred icon grid with a
    // centered search pill. (iPadOS has its own App Library
    // branch above since 2026-12-08.)
    return (
      <div
        className="shell-overlay-in absolute inset-0 z-[9999] flex flex-col bg-slate-950/45 text-slate-100 backdrop-blur-2xl"
        onClick={(e) => {
          // Backdrop close (2026-12-03 fix): any click that did not
          // land on an interactive element closes — the old
          // target === currentTarget check could never fire here
          // because the children tile the whole surface.
          if ((e.target as HTMLElement).closest("button, input, a, [data-keep-open]")) return;
          wm.setStartOpen(false);
        }}
        onPointerDown={(e) => {
          overlaySwipeRef.current = { startY: e.clientY };
        }}
        onPointerUp={() => {
          overlaySwipeRef.current = null;
        }}
      >
        <div className="mx-auto mt-9 w-72 max-w-[calc(100vw-2rem)]" data-keep-open>
          {searchField(
            "flex items-center gap-2 rounded-lg bg-white/15 px-3 py-1.5 ring-1 ring-white/25 focus-within:ring-white/60",
            "w-full bg-transparent text-center text-sm text-white placeholder:text-slate-300 focus:outline-none",
          )}
        </div>
        <div className="grid min-h-0 flex-1 content-start grid-cols-5 gap-x-2 gap-y-7 overflow-y-auto px-8 py-8 sm:grid-cols-7 sm:px-14">
          {shownApps.map((app) => (
            <button
              key={app.id}
              className="flex flex-col items-center gap-1.5 transition hover:scale-105 active:scale-95"
              onClick={() => open(app.id)}
              title={appTitle(app)}
              {...pinMenuHandlers(app.id)}
            >
              <AppIcon appId={app.id} size={54} />
              <span className="w-full truncate text-center text-xs font-medium drop-shadow">{appTitle(app)}</span>
            </button>
          ))}
          {shownApps.length === 0 && (
            <p className="col-span-full text-center text-sm text-slate-300">「{menuQuery}{t("」に一致するアプリはありません")}</p>
          )}
        </div>
        <div className="relative flex items-center gap-1 px-6 pb-6">
          {userFooter()}
        </div>
        {powerFlyout}
      </div>
    );
  }

  if (theme === "ubuntu") {
    return (
      <div
        className="shell-overlay-in absolute inset-0 z-[9999] flex flex-col bg-[#1d1d1d]/92 text-slate-100 backdrop-blur-xl"
        onClick={(e) => {
          // Same backdrop-close fix as the Launchpad skin: clicks
          // off interactive elements close the overview.
          if ((e.target as HTMLElement).closest("button, input, a, [data-keep-open]")) return;
          wm.setStartOpen(false);
        }}
      >
        <div className="mx-auto mt-10 w-96 max-w-[calc(100vw-2rem)]" data-keep-open>
          {searchField(
            "flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 ring-1 ring-white/15 focus-within:ring-[#e95420]/70",
            "w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none",
          )}
        </div>
        {/* Activities shows the open windows above the app grid,
            like the real GNOME overview (audit 2026-12-03). With
            workspaces (pass 3) the strip shows the CURRENT
            workspace's windows; the rail on the right edge jumps
            between workspaces. */}
        {!menuQuery.trim() && wm.windows.some((w) => workspaceOf(w.id) === wsState.current) && (
          <div className="px-10 pt-7 sm:px-20">
            <p className="pb-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
              {t("開いているウィンドウ")}
            </p>
            <div className="flex flex-wrap gap-3">
              {[...wm.windows]
                .filter((w) => workspaceOf(w.id) === wsState.current)
                .sort((a, b) => b.z - a.z)
                .map((w) => {
                  const def = appById(w.appId);
                  const name = def ? appTitle(def) : w.title;
                  return (
                    <div
                      key={w.id}
                      className={`group flex cursor-pointer items-center gap-2.5 rounded-xl bg-white/10 py-2.5 pl-3 pr-2 ring-1 ring-white/10 transition hover:bg-white/15 ${
                        w.minimized ? "opacity-60" : ""
                      }`}
                      onClick={() => {
                        wm.focusWindow(w.id);
                        wm.setStartOpen(false);
                      }}
                      title={name}
                    >
                      <AppIcon appId={w.appId} size={26} fallback={w.icon} />
                      <span className="max-w-44 truncate text-[13px] font-medium">{name}</span>
                      <button
                        className="flex h-6 w-6 items-center justify-center rounded-full text-xs text-slate-300 transition hover:bg-[#e81123] hover:text-white"
                        onClick={(e) => {
                          e.stopPropagation();
                          wm.closeWindow(w.id);
                        }}
                        title={t("閉じる")}
                        aria-label={t("閉じる")}
                      >
                        <LucideGlyph name="x" size={11} />
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        )}
        <div className="grid min-h-0 flex-1 content-start grid-cols-4 gap-x-4 gap-y-8 overflow-y-auto px-10 py-9 sm:grid-cols-6 sm:px-20">
          {shownApps.map((app) => (
            <button
              key={app.id}
              className="flex flex-col items-center gap-2 rounded-2xl py-2 transition hover:bg-white/8 active:scale-95"
              onClick={() => open(app.id)}
              title={appTitle(app)}
            >
              <AppIcon appId={app.id} size={56} />
              <span className="w-full truncate text-center text-xs">{appTitle(app)}</span>
            </button>
          ))}
          {shownApps.length === 0 && (
            <p className="col-span-full text-center text-sm text-slate-400">「{menuQuery}{t("」に一致するアプリはありません")}</p>
          )}
        </div>
        <div className="relative flex items-center gap-1 px-6 pb-6">
          {userFooter()}
        </div>
        {powerFlyout}
        {/* Workspace rail: GNOME's Activities keeps workspace
            thumbnails on the right edge. Each thumb mirrors its
            windows' real positions; clicking one switches the
            desktop to it and closes the overview. */}
        {workspaceCount(wm.windows) > 1 && (
          <div className="absolute right-3 top-1/2 flex -translate-y-1/2 flex-col gap-2" data-keep-open>
            {Array.from({ length: workspaceCount(wm.windows) }, (_, i) => (
              <button
                key={i}
                className={`relative h-14 w-24 overflow-hidden rounded-lg bg-white/10 transition hover:bg-white/15 sm:w-28 ${
                  i === wsState.current ? "ring-2 ring-[#e95420]" : "ring-1 ring-white/15"
                }`}
                onClick={() => {
                  switchWorkspace(i);
                  wm.setStartOpen(false);
                }}
                title={`${t("ワークスペース")} ${i + 1}`}
                aria-label={`${t("ワークスペース")} ${i + 1}`}
              >
                {wm.windows
                  .filter((w) => workspaceOf(w.id) === i)
                  .map((w) => (
                    <span
                      key={w.id}
                      className="absolute rounded-[2px] bg-white/35 ring-1 ring-white/40"
                      style={{
                        left: `${(w.x / Math.max(1, window.innerWidth)) * 100}%`,
                        top: `${(w.y / Math.max(1, window.innerHeight)) * 100}%`,
                        width: `${Math.max(8, (w.width / Math.max(1, window.innerWidth)) * 100)}%`,
                        height: `${Math.max(8, (w.height / Math.max(1, window.innerHeight)) * 100)}%`,
                      }}
                      aria-hidden
                    />
                  ))}
                <span className="absolute bottom-0.5 right-1 text-[9px] font-semibold text-white/70">{i + 1}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (theme === "androidtab") {
    // Android Tablet app drawer (2026-12-03): a full-screen dark
    // drawer in the Pixel / Galaxy Tab idiom — the Google search
    // pill across the top, then a wide grid of round icons with
    // labels. No user footer (the real drawer has none); tapping
    // the backdrop or pressing Esc in the search field closes it.
    return (
      <div
        className="shell-overlay-in absolute inset-0 z-[9999] flex flex-col bg-[#17181c]/[0.985] text-slate-100"
        onClick={(e) => {
          // Backdrop close (2026-12-03, pad-shell bug sweep): the
          // target === currentTarget check could never fire — the
          // search pill and grid cover the surface. Clicks off
          // interactive elements close, like the other skins.
          if ((e.target as HTMLElement).closest("button, input, a, [data-keep-open]")) return;
          wm.setStartOpen(false);
        }}
      >
        <div className="mx-auto mt-8 flex w-[36rem] max-w-[calc(100vw-2rem)] items-center gap-3 rounded-full bg-white px-5 py-3 shadow-lg">
          <GoogleG className="h-5 w-5 shrink-0" />
          <input
            className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
            placeholder={t("アプリを検索")}
            value={menuQuery}
            onChange={(e) => setMenuQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && shownApps.length > 0) open(shownApps[0].id);
              if (e.key === "Escape") wm.setStartOpen(false);
            }}
            aria-label={t("アプリ検索")}
          />
          {menuQuery && (
            <button
              className="shrink-0 text-xs text-slate-500 hover:text-slate-700"
              onClick={() => setMenuQuery("")}
              aria-label={t("検索をクリア")}
            >
              <LucideGlyph name="x" size={11} />
            </button>
          )}
        </div>
        <div className="mx-auto grid min-h-0 w-full max-w-6xl flex-1 content-start grid-cols-6 gap-x-2 gap-y-8 overflow-y-auto px-8 py-9 sm:grid-cols-8 sm:px-12">
          {shownApps.map((app) => (
            <button
              key={app.id}
              className="flex flex-col items-center gap-2 rounded-3xl px-1 py-2 transition hover:bg-white/10 active:scale-95"
              onClick={() => open(app.id)}
              title={appTitle(app)}
            >
              <AppIcon appId={app.id} size={52} />
              <span className="w-full truncate text-center text-xs leading-tight">{appTitle(app)}</span>
            </button>
          ))}
          {shownApps.length === 0 && (
            <p className="col-span-full text-center text-sm text-slate-400">「{menuQuery}{t("」に一致するアプリはありません")}</p>
          )}
        </div>
      </div>
    );
  }

  if (theme === "chromeos") {
    // Modelled on the real Chromebook launcher (2026-12-03, owner's
    // own screenshots — the previous take was "too different from
    // the real thing"): a dark floating panel at the BOTTOM-LEFT
    // above the shelf; the Google search pill across the top (the
    // "G" mark on the left, the Lens mark on the right, the real
    // placeholder copy); a "continue" section under it listing what
    // was actually opened before — CB-profile recents with their
    // real last-opened dates, hidden entirely when there is no
    // history — then the circular-icon app grid. No footer row: the
    // real launcher has none (settings is a grid app, lock lives in
    // the quick-settings app off the tray).
    const searching = menuQuery.trim().length > 0;
    const continueEntries = searching
      ? []
      : recents
          .map((e) => ({ entry: e, app: allApps.find((a) => a.id === e.appId) }))
          .filter(
            (x): x is { entry: (typeof recents)[number]; app: NonNullable<typeof x.app> } =>
              x.app !== undefined,
          )
          .slice(0, 4);
    const dateOf = (ts: number): string => {
      const d = new Date(ts);
      try {
        return new Intl.DateTimeFormat(settings.lang, {
          month: "long",
          day: "numeric",
        }).format(d);
      } catch {
        return `${d.getMonth() + 1}月${d.getDate()}日`;
      }
    };
    return (
      <div className="shell-panel-in absolute bottom-14 left-2 z-[9999] flex max-h-[calc(100%-5rem)] w-[42rem] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-3xl bg-[#202124]/97 text-slate-100 shadow-2xl ring-1 ring-white/10 backdrop-blur-xl">
        <div className="mx-4 mt-4 flex items-center gap-3 rounded-full bg-[#3c4043] px-4 py-3 ring-1 ring-white/5 focus-within:ring-sky-400/50">
          <GoogleG className="h-5 w-5 shrink-0" />
          <input
            className="w-full bg-transparent text-sm text-slate-100 placeholder:text-[#9aa0a6] focus:outline-none"
            placeholder={t("画像、ファイル、アプリなどを検索...")}
            value={menuQuery}
            onChange={(e) => setMenuQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && shownApps.length > 0) open(shownApps[0].id);
              if (e.key === "Escape") wm.setStartOpen(false);
            }}
            aria-label={t("アプリ検索")}
          />
          {menuQuery ? (
            <button
              className="shrink-0 text-xs text-slate-300 hover:text-white"
              onClick={() => setMenuQuery("")}
              aria-label={t("検索をクリア")}
            >
              <LucideGlyph name="x" size={11} />
            </button>
          ) : (
            <GoogleLens className="h-5 w-5 shrink-0 text-[#9aa0a6]" />
          )}
        </div>
        {continueEntries.length > 0 && (
          <div className="px-5 pt-4">
            <div className="flex items-center justify-between pb-1">
              <p className="text-[13px] text-[#9aa0a6]">{t("前回開いていたページを開く")}</p>
              <button
                className="flex h-6 w-6 items-center justify-center rounded-full text-[#9aa0a6] transition hover:bg-white/10"
                onClick={() => setContinueCollapsed((v) => !v)}
                aria-label={t("前回開いていたページを開く")}
              >
                <svg
                  viewBox="0 0 24 24"
                  className={`h-4 w-4 transition-transform ${continueCollapsed ? "rotate-180" : ""}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M6 15l6-6 6 6" />
                </svg>
              </button>
            </div>
            {!continueCollapsed && (
              <div className="grid grid-cols-2 gap-x-2">
                {continueEntries.map(({ entry, app }) => (
                  <button
                    key={app.id}
                    className="flex items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-white/10"
                    onClick={() => open(app.id)}
                    title={appTitle(app)}
                  >
                    <AppIcon appId={app.id} size={38} />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium leading-snug">
                        {appTitle(app)}
                      </span>
                      <span className="block truncate text-[11px] text-[#9aa0a6]">
                        {t("最終閲覧")}・{dateOf(entry.last)}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {continueEntries.length > 0 && <div className="mx-5 mt-3 border-t border-white/10" />}
        <div className="grid min-h-0 flex-1 grid-cols-5 content-start gap-x-1 gap-y-1 overflow-y-auto px-5 py-4">
          {shownApps.map((app) => (
            <button
              key={app.id}
              className="flex flex-col items-center gap-2 rounded-3xl px-1 py-3 transition hover:bg-white/10 active:scale-95"
              onClick={() => open(app.id)}
              title={appTitle(app)}
            >
              <AppIcon appId={app.id} size={46} />
              <span className="w-full truncate text-center text-xs leading-tight">{appTitle(app)}</span>
            </button>
          ))}
          {shownApps.length === 0 && (
            <p className="col-span-5 px-2 py-3 text-sm text-slate-400">「{menuQuery}{t("」に一致するアプリはありません")}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="absolute bottom-12 left-0 z-[9999] flex max-h-[calc(100%-3.5rem)] w-[40rem] max-w-[calc(100vw-0.5rem)] flex-col overflow-hidden bg-[#171c22]/98 text-slate-100 shadow-2xl ring-1 ring-white/20 backdrop-blur">
      <div className="relative flex min-h-0" style={{ maxHeight: "34rem" }}>
        {rail}
        <div className="flex w-72 shrink-0 flex-col border-r border-white/10">
          <div className="px-3 pb-1 pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t("すべてのアプリ")}</p>
          </div>
          {appList}
        </div>
        <div className="min-w-0 flex-1 overflow-y-auto p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{t("ピン留め")}</p>
          {tileGrid}
          <button
            className="mt-3 w-full rounded bg-white/5 px-3 py-2 text-left text-xs text-sky-300 ring-1 ring-white/10 hover:bg-white/10"
            onClick={() => open(store.id)}
          >
            {<I18nText jp={"App Store でアプリを追加…"} />}</button>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            {t("ユーザー:")}<NamedIcon name={active.icon} size={11} /> {active.name}
            <br />
            Wisp: {getWispUrl()}
          </p>
        </div>
        {powerFlyout}
      </div>
    </div>
  );
}
