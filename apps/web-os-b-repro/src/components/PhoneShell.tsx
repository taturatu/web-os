import { useEffect, useState, type ReactNode } from "react";
import { PhoneLayoutProvider } from "../lib/phoneLayout";
import { useIsMobile } from "../lib/useIsMobile";
import { usePhoneAutoFullscreen } from "../lib/phoneFullscreen";
import { APPS } from "../apps/registry";
import { useWindowManager } from "../wm/WindowManager";
import { useInstalledApps } from "../lib/installedApps";
import { useInstallFlow } from "../lib/installFlow";
import AppIcon, { LucideGlyph } from "./AppIcon";
import { updateSettings, useOsSettings, wallpaperOf } from "../lib/settings";

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  return now;
}

interface Props {
  /** Renders an app's content by id (shared with the desktop shell). */
  renderApp: (appId: string) => ReactNode;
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
export default function PhoneShell({ renderApp, onExitToDesktop }: Props) {
  const wm = useWindowManager();
  // Phone-width only: go full-screen from the start (first tap). The
  // shell can also be mounted on wide screens via the persisted phone
  // mode, where fullscreen must never engage.
  const isMobileWidth = useIsMobile();
  usePhoneAutoFullscreen(isMobileWidth);
  const settings = useOsSettings();
  const wallpaper = wallpaperOf(settings);
  const { installed } = useInstalledApps();
  const { justInstalled } = useInstallFlow();
  const [showHome, setShowHome] = useState(true);
  const now = useClock();

  // Opening or focusing an app leaves the home screen.
  useEffect(() => {
    if (wm.activeId) setShowHome(false);
  }, [wm.activeId]);

  const visibleApps = APPS.filter((a) => installed.includes(a.id));
  const dockApps = settings.pinnedApps
    .map((id) => APPS.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => a !== undefined && installed.includes(a.id))
    .slice(0, 4);

  const topWin = [...wm.windows]
    .filter((w) => !w.minimized)
    .sort((a, b) => b.z - a.z)[0];
  const inApp = !showHome && !!topWin;

  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");

  const toDesktop = () => {
    if (onExitToDesktop) onExitToDesktop();
    else updateSettings({ shellMode: "desktop" });
  };

  return (
    <div
      className={`relative h-full w-full overflow-hidden ${wallpaper.className}`}
      style={
        settings.wallpaperImage
          ? {
              backgroundImage: `url(${settings.wallpaperImage})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }
          : undefined
      }
    >
      <div className={`pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full blur-3xl ${wallpaper.glowA}`} />
      <div className={`pointer-events-none absolute -bottom-40 right-10 h-[28rem] w-[28rem] rounded-full blur-3xl ${wallpaper.glowB}`} />

      {/* status bar */}
      <div className="absolute inset-x-0 top-0 z-30 flex h-8 items-center justify-between px-4 text-xs font-medium text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]">
        <span className="font-mono tabular-nums">
          {hh}:{mm}
        </span>
        <span className="text-white/80">Web OS</span>
        <span aria-hidden="true">📶 🔋</span>
      </div>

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
            <header className="flex h-12 shrink-0 items-center gap-1 bg-[#20262e] pr-3">
              <button
                className="flex h-12 w-11 shrink-0 items-center justify-center text-3xl leading-none text-slate-100 hover:bg-white/10 active:bg-white/15"
                onClick={() => setShowHome(true)}
                title="ホームに戻る"
                aria-label="ホームに戻る"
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
          <div className="mx-auto grid w-full max-w-[30rem] flex-1 grid-cols-4 content-start gap-1 overflow-y-auto px-2 pt-2">
            {visibleApps.map((app) => {
              const running = wm.windows.some((w) => w.appId === app.id);
              return (
                <button
                  key={app.id}
                  className="relative flex h-24 w-full flex-col items-center justify-start gap-1 rounded-2xl px-1 py-2 text-slate-100 hover:bg-white/10 active:bg-white/15"
                  onClick={() => {
                    const win = [...wm.windows]
                      .filter((w) => w.appId === app.id)
                      .sort((a, b) => b.z - a.z)[0];
                    if (win) {
                      wm.focusWindow(win.id);
                    } else {
                      wm.openWindow(app.id, app.title, app.icon);
                    }
                    setShowHome(false);
                  }}
                >
                  <AppIcon
                    appId={app.id}
                    size={52}
                    className={justInstalled.has(app.id) ? "app-just-installed" : ""}
                  />
                  <span className="w-full truncate text-center text-[11px] font-medium leading-tight [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]">
                    {app.title}
                  </span>
                  {running && <span className="absolute bottom-1 h-1.5 w-1.5 rounded-full bg-white/90" />}
                </button>
              );
            })}
          </div>

          {/* dock: pinned apps + the always-present way back to desktop mode */}
          <div className="mx-auto mb-2 flex w-full max-w-[30rem] items-center justify-around gap-1 px-3">
            <div className="flex flex-1 items-center justify-around rounded-3xl bg-white/15 px-2 py-2 shadow-lg ring-1 ring-white/20 backdrop-blur">
              {dockApps.map((app) => (
                <button
                  key={app.id}
                  className="flex h-14 w-14 items-center justify-center rounded-2xl text-3xl hover:bg-white/15 active:bg-white/20"
                  onClick={() => {
                    const win = [...wm.windows]
                      .filter((w) => w.appId === app.id)
                      .sort((a, b) => b.z - a.z)[0];
                    if (win) wm.focusWindow(win.id);
                    else wm.openWindow(app.id, app.title, app.icon);
                    setShowHome(false);
                  }}
                  title={app.title}
                  aria-label={app.title}
                >
                  <AppIcon appId={app.id} size={42} />
                </button>
              ))}
              <button
                className="flex h-14 w-14 flex-col items-center justify-center gap-0.5 rounded-2xl bg-sky-600/80 text-white hover:bg-sky-500 active:bg-sky-400"
                onClick={toDesktop}
                title="デスクトップモードに戻る"
                aria-label="デスクトップモードに戻る"
              >
                <LucideGlyph name="monitor" size={24} />
                <span className="text-[9px] font-medium leading-none">デスクトップ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* bottom nav bar while an app is open: home is always one tap away */}
      {inApp && (
        <nav className="absolute inset-x-0 bottom-0 z-30 flex h-14 items-stretch justify-around bg-[#101418]/95 pb-[env(safe-area-inset-bottom)] text-slate-100 shadow-[0_-1px_0_rgba(255,255,255,0.12)] backdrop-blur">
          <button
            className="flex flex-1 flex-col items-center justify-center gap-0.5 hover:bg-white/10"
            onClick={() => setShowHome(true)}
            aria-label="ホーム"
          >
            <span className="text-xl leading-none">⌂</span>
            <span className="text-[10px]">ホーム</span>
          </button>
          <button
            className="flex flex-1 flex-col items-center justify-center gap-0.5 hover:bg-white/10"
            onClick={() => {
              if (topWin) wm.minimizeWindow(topWin.id);
              setShowHome(true);
            }}
            aria-label="アプリをしまってホームへ"
          >
            <span className="text-xl leading-none">▽</span>
            <span className="text-[10px]">しまう</span>
          </button>
          <button
            className="flex flex-1 flex-col items-center justify-center gap-0.5 hover:bg-white/10"
            onClick={() => {
              if (topWin) wm.closeWindow(topWin.id);
              setShowHome(true);
            }}
            aria-label="アプリを閉じる"
          >
            <span className="text-xl leading-none">✕</span>
            <span className="text-[10px]">閉じる</span>
          </button>
          <button
            className="flex flex-1 flex-col items-center justify-center gap-0.5 hover:bg-white/10"
            onClick={toDesktop}
            aria-label="デスクトップモードに戻る"
          >
            <span className="text-xl leading-none">🖥️</span>
            <span className="text-[10px]">デスクトップ</span>
          </button>
        </nav>
      )}

      {/* spacer bar under the home screen so the dock never collides
          with the edge; also the home screen's own bottom strip */}
      {!inApp && (
        <div className="absolute inset-x-0 bottom-0 z-10 flex h-14 items-center justify-center pb-[env(safe-area-inset-bottom)] text-[10px] text-white/50">
          スマホモード — 🖥️ デスクトップ でPC表示に戻れます
        </div>
      )}

      {/* night light overlay, same as the desktop shell */}
      {settings.nightLight && (
        <div className="pointer-events-none absolute inset-0 z-[10001] bg-amber-500/15 mix-blend-multiply" />
      )}
    </div>
  );
}
