import { LucideGlyph } from "./AppIcon";
import { requestSpotlight } from "./ShellHotkeys";
import { requestGuidedTour } from "../lib/guidedTour";
import { appById, appTitle } from "../apps/registry";
import { useWindowManager } from "../wm/WindowManager";
import { shellThemeOf, useOsSettings } from "../lib/settings";
import { IS_INSTABOX_FLAVOR } from "../lib/flavor";
import { useIsWide2xl } from "../lib/useIsMobile";
import { t } from "../lib/i18n";
import "../lib/i18n/discover";

/**
 * DiscoverBar (2026-12-30, owner request — 「見つかっていない機能を
 * 目立たせて」): a small, always-visible strip above the bottom chrome
 * that surfaces the things people could not find:
 *
 *  - the Spotlight search pill (opens the existing Spotlight palette
 *    via components/ShellHotkeys' requestSpotlight — Ctrl+K / Alt+Space
 *    still work as before);
 *  - the 30-second guided tour (lib/guidedTour's requestGuidedTour,
 *    the same event Settings' 「もう一度見る」 fires);
 *  - Feedback (opens the Feedback app window; in the InstaBox flavour
 *    the tooltip says sending is unavailable there, matching the
 *    app's own notice — nothing is promised that the build can't do);
 *  - the Games shelf (hubgame, 「ゲームの棚」) — a one-tap entry to
 *    the game list instead of hunting through folders.
 *
 * Share and 「広告で特典」 already live in components/QuickDock at the
 * bottom-right; this bar does not repeat them.
 *
 * Deliberately small pills only — no full-screen modal, no auto-popup,
 * nothing that blocks the desktop. Windowed shell only (DesktopInner
 * renders it next to <Taskbar />), so the phone shell keeps its own
 * search pill / drawer. Positioned bottom-left on narrower windows and
 * bottom-centre on wide ones so it never runs into QuickDock at the
 * right; the bottom offset clears each theme's own bar / dock.
 */
export default function DiscoverBar() {
  const wm = useWindowManager();
  const settings = useOsSettings();
  const theme = shellThemeOf(settings);

  // Clear each theme's own bottom chrome (bar / dock / shelf).
  const bottomByTheme: Record<string, number> = {
    macos: 92,
    ios: 92,
    androidtab: 64,
    ubuntu: 14,
  };
  const themeBottom = bottomByTheme[theme] ?? 56;
  // Below 2xl (1536px) the strip is left-aligned in the same corner as
  // the fixed Pro banner (bottom 4rem, ~56px tall), which sits above
  // it (z-9000 > z-8600) and hid every pill from 1280px-wide laptops
  // down (2026-12-30 QA). Lift the strip above the banner there;
  // from 2xl up it is centred and the banner cannot reach it.
  const wide2xl = useIsWide2xl();
  const bottom = wide2xl ? themeBottom : Math.max(themeBottom, 124);
  // Ubuntu's dock owns the left edge; start the strip after it.
  const leftPad = theme === "ubuntu" ? 60 : 8;

  const openApp = (appId: string) => {
    const app = appById(appId);
    if (!app) return;
    const existing = wm.windows.find((w) => w.appId === appId);
    if (existing) wm.taskbarActivate(existing.id);
    else wm.openWindow(app.id, appTitle(app), app.icon);
  };

  const pill =
    "pointer-events-auto flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/90 px-3 text-[12px] font-semibold text-slate-800 shadow-md ring-1 ring-black/10 backdrop-blur-xl transition hover:bg-white active:scale-[0.97] dark:bg-slate-900/85 dark:text-slate-100 dark:ring-white/15 dark:hover:bg-slate-900";
  const feedbackTitle = IS_INSTABOX_FLAVOR
    ? t("フィードバック（この版では送信できません。下書きは端末に残せます）")
    : t("改善点・不具合を伝える（フィードバック）");

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-[8600] flex items-center justify-start 2xl:justify-center"
      style={{ bottom, left: leftPad, paddingRight: 8 }}
    >
      <div className="pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto">
        <button
          type="button"
          onClick={() => requestSpotlight()}
          title={t("Spotlight検索を開く（Ctrl+K）")}
          aria-label={t("Spotlight検索を開く（Ctrl+K）")}
          className={`${pill} ring-sky-500/30 dark:ring-sky-400/30`}
        >
          <span className="flex text-sky-600 dark:text-sky-300">
            <LucideGlyph name="search" size={14} />
          </span>
          <span className="whitespace-nowrap font-medium">{t("アプリや機能を検索…")}</span>
          <kbd className="hidden whitespace-nowrap rounded bg-black/[0.07] px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-300 lg:inline">
            Ctrl+K
          </kbd>
        </button>
        <button
          type="button"
          onClick={() => requestGuidedTour()}
          title={t("30秒ガイドツアーを見る")}
          aria-label={t("30秒ガイドツアーを見る")}
          className={pill}
        >
          <span className="flex text-sky-600 dark:text-sky-300">
            <LucideGlyph name="compass" size={14} />
          </span>
          <span className="hidden whitespace-nowrap lg:inline">{t("ツアー")}</span>
        </button>
        <button
          type="button"
          onClick={() => openApp("feedback")}
          title={feedbackTitle}
          aria-label={feedbackTitle}
          className={pill}
        >
          <span className="flex text-sky-600 dark:text-sky-300">
            <LucideGlyph name="messages-square" size={14} />
          </span>
          <span className="hidden whitespace-nowrap lg:inline">{t("フィードバック")}</span>
        </button>
        <button
          type="button"
          onClick={() => openApp("hubgame")}
          title={t("ゲームの棚を開く（ゲーム一覧）")}
          aria-label={t("ゲームの棚を開く（ゲーム一覧）")}
          className={pill}
        >
          <span className="flex text-sky-600 dark:text-sky-300">
            <LucideGlyph name="gamepad-2" size={14} />
          </span>
          <span className="hidden whitespace-nowrap lg:inline">{t("ゲーム")}</span>
        </button>
      </div>
    </div>
  );
}
