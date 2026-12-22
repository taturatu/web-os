import { useEffect, useMemo, useRef, useState } from "react";
import { APPS, appById } from "../apps/registry";
import { useWindowManager } from "../wm/WindowManager";
import { useInstalledApps } from "../lib/installedApps";
import { useIsMobile } from "../lib/useIsMobile";
import { useOsSettings } from "../lib/settings";
import AppIcon from "./AppIcon";

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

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

export default function Taskbar() {
  const wm = useWindowManager();
  const settings = useOsSettings();
  const { installed } = useInstalledApps();
  const isMobile = useIsMobile();
  const now = useClock();
  const [query, setQuery] = useState("");
  const [searchFocus, setSearchFocus] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  const h24 = now.getHours();
  const hh = settings.clock24h
    ? String(h24).padStart(2, "0")
    : String(h24 % 12 === 0 ? 12 : h24 % 12).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  const ampm = settings.clock24h ? "" : h24 < 12 ? " AM" : " PM";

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
      .map((id) => APPS.find((a) => a.id === id) ?? null)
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
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return APPS.filter(
      (a) =>
        installed.includes(a.id) &&
        (a.title.toLowerCase().includes(q) || a.description.toLowerCase().includes(q)),
    ).slice(0, 8);
  }, [query, installed]);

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
    wm.openWindow(app.id, app.title, app.icon);
    setQuery("");
    setSearchFocus(false);
  };

  const showDesktop = () => {
    for (const w of wm.windows) {
      if (!w.minimized) wm.minimizeWindow(w.id);
    }
  };

  const openQuickSettings = () => {
    const app = appById("quicksettings");
    wm.openWindow(app.id, app.title, app.icon);
  };

  return (
    <footer className="absolute inset-x-0 bottom-0 z-[9000] flex h-12 items-stretch bg-[#101418]/95 pb-[env(safe-area-inset-bottom)] text-slate-100 shadow-[0_-1px_0_rgba(255,255,255,0.12)] backdrop-blur">
      {/* Start button — flat, full height, Win10 style */}
      <button
        className={`flex shrink-0 items-center justify-center text-slate-100 transition-colors hover:bg-white/10 ${
          isMobile ? "w-12" : "w-14"
        } ${wm.startOpen ? "bg-white/15" : ""}`}
        style={wm.startOpen ? { color: settings.accent } : undefined}
        onClick={() => wm.setStartOpen(!wm.startOpen)}
        title="スタート"
        aria-label="スタート"
      >
        <WindowsLogo className="h-5 w-5" />
      </button>

      {/* Search box (desktop widths only — Win10 places it right of Start) */}
      {!isMobile && (
        <div ref={searchRef} className="relative flex shrink-0 items-center py-1.5">
          <div className="flex h-full w-60 items-center gap-2 bg-white/10 px-3 ring-1 ring-white/15 focus-within:bg-white/15 focus-within:ring-white/30">
            <span className="text-sm text-slate-300">🔍</span>
            <input
              className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none"
              placeholder="検索"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setSearchFocus(true)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && results.length > 0) openResult(results[0].id);
                if (e.key === "Escape") {
                  setQuery("");
                  setSearchFocus(false);
                }
              }}
              aria-label="アプリ検索"
            />
            {query && (
              <button
                className="text-xs text-slate-400 hover:text-slate-200"
                onClick={() => setQuery("")}
                aria-label="検索をクリア"
              >
                ✕
              </button>
            )}
          </div>
          {searchFocus && query.trim() && (
            <div className="absolute bottom-full left-0 mb-1 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-md bg-[#1b2129]/98 shadow-2xl ring-1 ring-white/20 backdrop-blur">
              {results.length === 0 ? (
                <p className="px-4 py-3 text-sm text-slate-400">「{query}」に一致するアプリはありません</p>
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
                          <span className="block truncate text-sm font-medium">{app.title}</span>
                          <span className="block truncate text-xs text-slate-400">{app.description}</span>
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
              onClick={() => activateApp(app.id, app.title, app.icon)}
              title={app.title}
              aria-label={app.title}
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
          className="flex w-10 items-center justify-center text-base hover:bg-white/10"
          onClick={openQuickSettings}
          title="クイック設定"
          aria-label="クイック設定"
        >
          🎛️
        </button>
        <div className="flex flex-col items-center justify-center px-2 leading-tight">
          <div className="font-mono text-[13px] tabular-nums">
            {hh}:{mm}
            {settings.showSeconds ? `:${ss}` : ""}
            {ampm}
          </div>
          <div className="text-[11px] text-slate-300">
            {now.getFullYear()}/{now.getMonth() + 1}/{now.getDate()}
          </div>
        </div>
        {/* Show-desktop sliver at the far right edge (Win10) */}
        <button
          className="w-2 border-l border-white/15 hover:bg-white/20"
          onClick={showDesktop}
          title="デスクトップを表示"
          aria-label="デスクトップを表示"
        />
      </div>
    </footer>
  );
}
