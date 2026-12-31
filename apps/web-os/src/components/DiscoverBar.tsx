import { LucideGlyph } from "./AppIcon";
import { requestSpotlight } from "./ShellHotkeys";
import { requestGuidedTour } from "../lib/guidedTour";
import { appById, appTitle } from "../apps/registry";
import { useWindowManager } from "../wm/WindowManager";
import { shellThemeOf, useOsSettings } from "../lib/settings";
import { useIsMobile, useIsNarrowPhone, useIsWide2xl } from "../lib/useIsMobile";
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
 *  - Feedback (opens the Feedback app window; since 2026-12-31 sending
 *    works in every flavor, including the InstaBox/home build);
 *  - the Games shelf (hubgame, 「ゲームの棚」) — a one-tap entry to
 *    the game list instead of hunting through folders.
 *
 * Share and 「広告で特典」 already live in components/QuickDock at the
 * bottom-right; this bar does not repeat them.
 *
 * 2026-12-30 owner UI pass (「全く画面に同化してない」「見切れて出ない」):
 *  - The bar is no longer a row of white pills. It is ONE glass strip
 *    drawn with the active theme's own shell tokens (var(--os-surface)
 *    / --os-text / --os-border / --os-accent — see `.os-discover` in
 *    index.css), the same colours the taskbar / dock uses, so it melts
 *    into every theme (win10/11, macOS, Ubuntu, ChromeOS, iPadOS,
 *    Android Tablet, Win95 bevels, Cyberpunk neon).
 *  - It never gets cut off: every width keeps the strip inside the
 *    viewport (max-w-[100vw] + min-w-0), phone widths switch to the
 *    compact layout (icon-only secondary entries + a short 「検索」
 *    label) and sit ABOVE the taskbar / below QuickDock with
 *    env(safe-area-inset-bottom).
 *  - Below 2xl the Pro banner shares the bottom-left corner, so the
 *    strip lifts above it (bottom 128px) — the earlier QA fix kept.
 *  - `phone` renders the same strip inline (not fixed) for the phone
 *    shell's home screen, see components/PhoneShell.
 */
interface DiscoverBarProps {
  /** Inline (phone home) mode: no fixed positioning — the phone home
   *  column places it above the app grid / dock. */
  inline?: boolean;
}

export default function DiscoverBar({ inline = false }: DiscoverBarProps) {
  const wm = useWindowManager();
  const settings = useOsSettings();
  const theme = shellThemeOf(settings);
  // Call both breakpoint hooks unconditionally: `useIsMobile() ||
  // useIsNarrowPhone()` skipped the second hook while the first was true,
  // so crossing the 480px boundary changed the hook count (React #310/#300).
  const mobileWidth = useIsMobile();
  const narrowPhone = useIsNarrowPhone();
  const phoneWidth = mobileWidth || narrowPhone;
  // Clear each theme's own bottom chrome (bar / dock / shelf).
  // iPadOS also draws its own 「検索」 pill just above the Dock
  // (bottom 104px, ~32px tall) — sit above that pill (2026-12-30).
  const bottomByTheme: Record<string, number> = {
    macos: 92,
    ios: 148,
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
  const desktopBottom = wide2xl ? themeBottom : Math.max(themeBottom, 128);
  // Ubuntu's dock owns the left edge; start the strip after it.
  const leftPad = theme === "ubuntu" ? 60 : 8;
  // M-4 (2026-12-31 handson): any open window on the active desk hides
  // the fixed strip (see the guard below the inline return).
  const hasOpenWindow = wm.windows.some(
    (w) =>
      !w.minimized &&
      !w.minimizing &&
      (w.deskId ?? wm.desks[0]?.id) === wm.activeDeskId,
  );

  const openApp = (appId: string) => {
    const app = appById(appId);
    if (!app) return;
    const existing = wm.windows.find((w) => w.appId === appId);
    if (existing) wm.taskbarActivate(existing.id);
    else wm.openWindow(app.id, appTitle(app), app.icon);
  };

  // 2026-12-31: every flavor (incl. the public InstaBox/home build)
  // can send feedback now — one title for all.
  const feedbackTitle = t("改善点・不具合を伝える（フィードバック）");

  // Phone widths get slightly taller tap targets (h-9 / w-9 = 36px);
  // desktop keeps the compact 32px row inside the 38px strip.
  const btn =
    "os-discover-btn flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold focus-visible:outline-none sm:h-8";
  const iconBtn = `${btn} w-9 px-0 sm:w-auto sm:px-2.5`;

  const bar = (
    <div
      className="os-discover pointer-events-auto flex w-fit max-w-full min-w-0 items-center gap-0.5 rounded-full p-0.5"
      data-tour="discover-bar"
    >
      <button
        type="button"
        onClick={() => requestSpotlight()}
        title={t("Spotlight検索を開く（Ctrl+K）")}
        aria-label={t("Spotlight検索を開く（Ctrl+K）")}
        className={`os-discover-btn flex h-9 min-w-0 shrink items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold focus-visible:outline-none sm:h-8 sm:px-2.5`}
      >
        <span className="os-discover-icon flex shrink-0">
          <LucideGlyph name="search" size={14} />
        </span>
        <span className="min-w-0 truncate whitespace-nowrap font-medium">
          {phoneWidth ? t("検索") : t("アプリや機能を検索…")}
        </span>
        {!phoneWidth && (
          <kbd className="os-discover-kbd hidden shrink-0 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-semibold lg:inline">
            Ctrl+K
          </kbd>
        )}
      </button>
      <span className="os-discover-sep h-4 w-px shrink-0" aria-hidden />
      <button
        type="button"
        onClick={() => requestGuidedTour()}
        title={t("30秒ガイドツアーを見る")}
        aria-label={t("30秒ガイドツアーを見る")}
        className={iconBtn}
      >
        <span className="os-discover-icon flex shrink-0">
          <LucideGlyph name="compass" size={14} />
        </span>
        <span className="hidden whitespace-nowrap lg:inline">{t("ツアー")}</span>
      </button>
      <button
        type="button"
        onClick={() => openApp("feedback")}
        title={feedbackTitle}
        aria-label={feedbackTitle}
        className={iconBtn}
      >
        <span className="os-discover-icon flex shrink-0">
          <LucideGlyph name="messages-square" size={14} />
        </span>
        <span className="hidden whitespace-nowrap lg:inline">{t("フィードバック")}</span>
      </button>
      <button
        type="button"
        onClick={() => openApp("hubgame")}
        title={t("ゲームの棚を開く（ゲーム一覧）")}
        aria-label={t("ゲームの棚を開く（ゲーム一覧）")}
        className={iconBtn}
      >
        <span className="os-discover-icon flex shrink-0">
          <LucideGlyph name="gamepad-2" size={14} />
        </span>
        <span className="hidden whitespace-nowrap lg:inline">{t("ゲーム")}</span>
      </button>
    </div>
  );

  if (inline) {
    // Phone home: rendered inside the home column (PhoneShell) — just
    // the strip, centred, sized by the column.
    return (
      <div className="pointer-events-none mx-auto mb-1.5 flex w-full max-w-[30rem] justify-center px-3">
        {bar}
      </div>
    );
  }

  // M-4 (2026-12-31 handson): while any non-minimized window is open on
  // the active desk the strip steps aside so it no longer covers window
  // bodies / sidebars (1366px). It returns once every window is closed
  // or minimized. The inline phone-home strip above is unaffected.
  if (hasOpenWindow) return null;

  if (phoneWidth) {
    // Phone-width windowed shell: compact layout, centred just above
    // the taskbar. QuickDock sits higher (bottom 132px on phone) and
    // the Pro banner is hidden there, so nothing overlaps; the safe
    // area inset keeps it clear of the home indicator.
    return (
      <div
        className="pointer-events-none fixed z-[8600] flex items-center justify-center"
        style={{
          bottom: "calc(3.5rem + env(safe-area-inset-bottom))",
          left: leftPad,
          right: 8,
        }}
      >
        {bar}
      </div>
    );
  }

  return (
    <div
      className={`pointer-events-none fixed z-[8600] flex items-center ${
        wide2xl ? "justify-center" : "justify-start"
      }`}
      style={{
        bottom: desktopBottom,
        left: wide2xl ? 0 : leftPad,
        right: wide2xl ? 0 : 8,
      }}
    >
      {bar}
    </div>
  );
}
