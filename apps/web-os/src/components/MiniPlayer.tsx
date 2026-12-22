import { useNowPlaying, sendNowPlayingCommand } from "../lib/nowPlaying";
import { LucideGlyph } from "./AppIcon";
import { shellThemeOf, useOsSettings } from "../lib/settings";
import { useWindowManager } from "../wm/WindowManager";
import { t } from "../lib/i18n";

/**
 * Mini media player (review #9): while the Music app or the
 * Pomodoro timer is running, a compact control bar stays on
 * screen — a Dynamic-Island-style black pill at the top centre on
 * the Apple mobile themes, a floating pill above the taskbar /
 * dock everywhere else. Tapping the label focuses the owning app;
 * the buttons drive it through lib/nowPlaying commands.
 */
export default function MiniPlayer() {
  const np = useNowPlaying();
  const settings = useOsSettings();
  const wm = useWindowManager();
  if (!np) return null;
  const theme = shellThemeOf(settings);
  const island = theme === "iphone" || theme === "ios";
  const mm = np.remainingSec !== undefined ? Math.floor(np.remainingSec / 60) : 0;
  const ss = np.remainingSec !== undefined ? np.remainingSec % 60 : 0;
  return (
    <div
      className={
        island
          ? "fixed left-1/2 top-2 z-[10001] flex w-[min(92vw,340px)] -translate-x-1/2 items-center gap-2 rounded-full bg-black px-4 py-2 text-white shadow-2xl ring-1 ring-white/15"
          : "fixed bottom-[4.75rem] left-1/2 z-[10001] flex w-[min(92vw,360px)] -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900/95 px-4 py-2 text-slate-100 shadow-2xl ring-1 ring-white/15 backdrop-blur"
      }
      role="region"
      aria-label={t("再生中")}
    >
      <span className="text-base">{np.kind === "music" ? <LucideGlyph name="music" size={16} /> : <LucideGlyph name="timer" size={16} />}</span>
      <button
        className="min-w-0 flex-1 text-left transition active:scale-[0.97]"
        onClick={() => {
          const win = wm.windows.find((w) => w.appId === np.appId);
          if (win) wm.focusWindow(win.id);
        }}
        title={np.title}
      >
        <span className="block truncate text-xs font-semibold leading-tight">
          {np.kind === "timer"
            ? `${np.title} ${mm}:${String(ss).padStart(2, "0")}`
            : np.title}
        </span>
        {np.subtitle && (
          <span className="block truncate text-[11px] leading-tight text-slate-400">
            {np.subtitle}
          </span>
        )}
      </button>
      <button
        className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm transition after:absolute after:-inset-1 after:content-[''] hover:bg-white/20 active:bg-white/20"
        onClick={() => sendNowPlayingCommand(np.appId, "toggle")}
        aria-label={np.playing ? t("一時停止") : t("再生")}
      >
        {np.playing ? <LucideGlyph name="pause" size={14} /> : <LucideGlyph name="play" size={14} />}
      </button>
      <button
        className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs transition after:absolute after:-inset-1 after:content-[''] hover:bg-white/20 active:bg-white/20"
        onClick={() => sendNowPlayingCommand(np.appId, "stop")}
        aria-label={t("停止して閉じる")}
      >
        <LucideGlyph name="x" size={12} />
      </button>
    </div>
  );
}
