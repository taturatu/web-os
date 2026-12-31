import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "./AppIcon";
import FriendShareCard from "./FriendShareCard";
import { appById, appTitle } from "../apps/registry";
import { useWindowManager } from "../wm/WindowManager";
import { useIsMobile, useIsNarrowPhone } from "../lib/useIsMobile";
import { usePhoneShellActive, usePhoneShellInApp } from "../lib/phoneShellState";
import { requestSupportSection } from "../lib/supportIntent";
import { supporterBalance, useSupporterState } from "../lib/supporterRewards";
import { isGuestSession } from "../lib/users";
import { t } from "../lib/i18n";
import "../lib/i18n/quickDock";

/**
 * QuickDock (2026-12-30, owner request):
 *   - 「友だちに送る」を前面に — a clearly visible one-tap entry that
 *     opens the compact FriendShareCard (copy / LINE / X / native
 *     share) right on the desktop, above the taskbar;
 *   - 「🎁 広告で特典」 — the always-on ad-perks chip. It shows this
 *     device's real numbers (supporter points and the every-3rd-pass
 *     upper-reward progress from lib/supporterRewards) and opens the
 *     Support app's ad-gate section in one tap.
 *
 * Deliberately small, anchored bottom-right above the taskbar and
 * above windows (z-8600 < taskbar z-9000) — no full-screen modal, no
 * auto-popups, nothing during the first-run setup (the wizard covers
 * the whole screen anyway) and nothing for guest sessions.
 *
 * Wording rule (owner decision 2026-12-30): the ad gate alone gives
 * points / draws / wallpapers — never Pro. The chips say 「広告で特典」
 * and never promise Pro.
 *
 * 2026-12-31 owner requests:
 *   - 「感想・要望」 pill next to 「友だちに送る」 opens the existing
 *     Feedback app (no new backend);
 *   - M-2/M-4 handson fixes: the dock hides while an app window is
 *     open on the desktop, and while the smartphone shell shows a
 *     full-screen app (it used to float over the app's bottom buttons
 *     at 390px and over window bodies/sidebars at 1366px). The phone
 *     home screen keeps it elevated above the dock row.
 */
export default function QuickDock() {
  const wm = useWindowManager();
  // Phone shell (≤480, or the narrow-window auto phone shell ≤640):
  // the dock row sits at the bottom (above the 56px hint bar), so the
  // pills are lifted above it instead of covering the dock (2026-12-30 QA).
  // Both hooks unconditionally (React #310/#300: short-circuiting the
  // second call changed the hook count at the 480px boundary).
  const mobileWidth = useIsMobile();
  const narrowPhone = useIsNarrowPhone();
  const isMobile = mobileWidth || narrowPhone;
  const phoneShellActive = usePhoneShellActive();
  const phoneInApp = usePhoneShellInApp();
  // M-4: any non-minimized window on the active desk covers the dock
  // corner — the desktop keeps its widgets out of the window's way.
  const hasOpenWindow = wm.windows.some(
    (w) =>
      !w.minimized &&
      !w.minimizing &&
      (w.deskId ?? wm.desks[0]?.id) === wm.activeDeskId,
  );
  const hidden = phoneInApp || (!phoneShellActive && hasOpenWindow);
  const supporter = useSupporterState();
  const [shareOpen, setShareOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (hidden) setShareOpen(false);
  }, [hidden]);

  useEffect(() => {
    if (!shareOpen) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setShareOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShareOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [shareOpen]);

  if (isGuestSession() || hidden) return null;

  const balance = supporterBalance(supporter);
  const progress = supporter.passes % 3;
  const remaining = 3 - progress;
  const rewardTitle = t("広告ゲート通過 {n} 回 ・ あと{r}回で上位賞確定（進行 {p}/3）", {
    n: supporter.passes,
    r: remaining,
    p: progress,
  });

  const openSupport = () => {
    setShareOpen(false);
    const app = appById("support");
    // Land on the 広告でおトクに解放 section (the chip is 「広告で特典」).
    requestSupportSection("adgate");
    wm.openWindow(app.id, appTitle(app), app.icon);
  };

  // 「感想・要望」 (2026-12-31 owner request): opens the existing
  // Feedback app window — the same destination DiscoverBar uses.
  const openFeedback = () => {
    setShareOpen(false);
    const app = appById("feedback");
    if (!app) return;
    const existing = wm.windows.find((w) => w.appId === "feedback");
    if (existing) wm.taskbarActivate(existing.id);
    else wm.openWindow(app.id, appTitle(app), app.icon);
  };

  return (
    <div
      ref={rootRef}
      className="pointer-events-none fixed right-2 z-[8600] flex flex-col items-end gap-1.5"
      style={{ bottom: isMobile ? 132 : 56 }}
    >
      {shareOpen && (
        <div
          role="dialog"
          aria-label={t("友だちに送る")}
          className="pointer-events-auto w-[310px] max-w-[calc(100vw-1rem)] rounded-2xl bg-white/95 p-3 shadow-2xl ring-1 ring-black/10 backdrop-blur-xl dark:bg-slate-900/95 dark:ring-white/15"
        >
          <div className="mb-2 flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 text-white">
              <LucideGlyph name="share-2" size={13} color="#fff" />
            </span>
            <span className="text-sm font-bold text-slate-900 dark:text-white">
              {t("友だちに送る")}
            </span>
            <button
              type="button"
              onClick={() => setShareOpen(false)}
              aria-label={t("閉じる")}
              className="ml-auto flex h-7 w-7 items-center justify-center rounded-full text-slate-500 transition hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10"
            >
              <LucideGlyph name="x" size={14} />
            </button>
          </div>
          <FriendShareCard onDone={() => setShareOpen(false)} />
        </div>
      )}
      <div className={`pointer-events-auto flex items-center ${isMobile ? "gap-1" : "gap-1.5"}`}>
        <button
          type="button"
          onClick={openSupport}
          title={rewardTitle}
          aria-label={`${t("広告で特典")} — ${rewardTitle}`}
          className={`flex h-9 items-center gap-1.5 rounded-full bg-white/90 text-slate-800 shadow-md ring-1 ring-black/10 backdrop-blur-xl transition hover:bg-white active:scale-[0.97] dark:bg-slate-900/85 dark:text-slate-100 dark:ring-white/15 dark:hover:bg-slate-900 ${isMobile ? "px-2.5 text-[11.5px] font-semibold" : "px-3 text-[12px] font-semibold"}`}
        >
          <span aria-hidden="true" className="text-[14px] leading-none">🎁</span>
          <span className="whitespace-nowrap">{t("広告で特典")}</span>
          <span className="whitespace-nowrap rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {balance.toLocaleString()}pt
          </span>
          {!isMobile && (
            <span className="hidden whitespace-nowrap text-[10px] font-medium text-slate-500 dark:text-slate-400 lg:inline">
              {t("あと{n}回で上位賞確定", { n: remaining })}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={openFeedback}
          title={t("感想・要望を送る（フィードバック）")}
          aria-label={t("感想・要望を送る（フィードバック）")}
          className={`flex h-9 items-center gap-1.5 rounded-full bg-white/90 shadow-md ring-1 ring-black/10 backdrop-blur-xl transition hover:bg-white active:scale-[0.97] dark:bg-slate-900/85 dark:text-slate-100 dark:ring-white/15 dark:hover:bg-slate-900 ${isMobile ? "px-2.5 text-[11.5px] font-semibold text-slate-800" : "px-3 text-[12px] font-semibold text-slate-800"}`}
        >
          <LucideGlyph name="messages-square" size={14} />
          <span className="whitespace-nowrap">{t("感想・要望")}</span>
        </button>
        <button
          type="button"
          onClick={() => setShareOpen((v) => !v)}
          aria-expanded={shareOpen}
          aria-haspopup="dialog"
          className={`flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-r from-sky-500 to-indigo-600 font-bold text-white shadow-md shadow-sky-500/30 transition hover:brightness-110 active:scale-[0.97] ${isMobile ? "px-3 text-[12px]" : "px-3.5 text-[12.5px]"}`}
        >
          <LucideGlyph name="share-2" size={14} color="#fff" />
          <span className="whitespace-nowrap">{t("友だちに送る")}</span>
        </button>
      </div>
    </div>
  );
}
