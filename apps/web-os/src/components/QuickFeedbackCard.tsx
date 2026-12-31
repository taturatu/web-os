import { useCallback, useEffect, useState } from "react";
import { LucideGlyph } from "./AppIcon";
import { useWindowManager } from "../wm/WindowManager";
import { useOsSettings } from "../lib/settings";
import { isGuestSession, isUnlockedForSession } from "../lib/users";
import { needsOobe } from "../lib/oobe";
import { useIsMobile } from "../lib/useIsMobile";
import { usePhoneShellActive, usePhoneShellInApp } from "../lib/phoneShellState";
import { t } from "../lib/i18n";
import {
  QUICK_FEEDBACK_NOTE_MAX,
  QUICK_FEEDBACK_TAGS,
  markQuickFeedbackDismissed,
  quickFeedbackDue,
  registerQuickFeedbackLaunch,
  submitQuickFeedback,
} from "../lib/quickFeedback";

/**
 * QuickFeedbackCard (2026-12-31 owner request: 「みんなから評価とか
 * フィードバックを貰いたい」): a small, quiet corner card asking
 * 「使ってみてどう？」 with ★1〜5, optional tag chips and an optional
 * one-line note. Delivery + nag control live in lib/quickFeedback
 * (existing rating / feedback routes only).
 *
 * Placement: fixed bottom-right, ABOVE QuickDock — the same corner the
 * toast stack uses (bottom 6.75rem on the desktop, 11.25rem on the
 * phone shell where QuickDock is lifted above the dock row). It never
 * overlaps DiscoverBar (left-aligned below 2xl) or the Pro banner
 * (bottom-left), and it stays hidden while a desktop window is open
 * (M-4) or the phone shell shows a full-screen app (M-2), so it can
 * never cover app content.
 */
export default function QuickFeedbackCard() {
  const wm = useWindowManager();
  const settings = useOsSettings();
  const isMobile = useIsMobile();
  const phoneShellActive = usePhoneShellActive();
  const phoneInApp = usePhoneShellInApp();
  const [visible, setVisible] = useState(false);
  const [score, setScore] = useState<number | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasOpenWindow = wm.windows.some(
    (w) =>
      !w.minimized &&
      !w.minimizing &&
      (w.deskId ?? wm.desks[0]?.id) === wm.activeDeskId,
  );
  const canShow = phoneShellActive ? !phoneInApp : !hasOpenWindow;

  // Count this launch (first-reach time + launch count) once per load.
  useEffect(() => {
    if (isGuestSession()) return;
    registerQuickFeedbackLaunch();
  }, []);

  // Poll whether the card is due while the shell is up and the desktop
  // is free (no window / no phone app in front).
  useEffect(() => {
    if (visible || done || busy) return;
    if (settings.hidePopups || isGuestSession()) return;
    const tick = () => {
      if (!isUnlockedForSession() || needsOobe()) return;
      if (!canShow) return;
      if (!quickFeedbackDue()) return;
      setVisible(true);
    };
    tick();
    const timer = window.setInterval(tick, 5000);
    return () => window.clearInterval(timer);
  }, [visible, done, busy, settings.hidePopups, canShow]);

  const dismiss = useCallback(() => {
    // 「あとで」/✕: remember for QUICK_FEEDBACK_RETRY_MS (3 days).
    markQuickFeedbackDismissed();
    setVisible(false);
  }, []);

  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => setVisible(false), 1800);
    return () => window.clearTimeout(timer);
  }, [done]);

  if (!visible || !canShow || settings.hidePopups) return null;

  const toggleTag = (tg: string) =>
    setTags((prev) => (prev.includes(tg) ? prev.filter((x) => x !== tg) : [...prev, tg]));
  const canSubmit = !busy && (score != null || tags.length > 0 || note.trim().length > 0);
  const send = async () => {
    if (!canSubmit || busy) return;
    setBusy(true);
    setError(null);
    const res = await submitQuickFeedback({ score, tags, note });
    setBusy(false);
    if (res.ok) {
      setDone(true);
    } else {
      setError(t("送信できませんでした。時間をおいてもう一度お試しください。"));
    }
  };

  return (
    <div
      role="dialog"
      aria-label={t("ひとこと評価")}
      data-quick-feedback="1"
      className="pointer-events-auto fixed right-2 z-[8600] w-[min(92vw,300px)] rounded-2xl bg-white/95 p-3 text-slate-800 shadow-2xl ring-1 ring-black/10 backdrop-blur-xl dark:bg-slate-900/95 dark:text-slate-100 dark:ring-white/15"
      style={{
        bottom:
          phoneShellActive || isMobile
            ? "calc(11.25rem + env(safe-area-inset-bottom))"
            : "calc(6.75rem + env(safe-area-inset-bottom))",
      }}
    >
      {done ? (
        <p className="py-2 text-center text-sm font-bold">{t("ありがとうございます！")}</p>
      ) : (
        <>
          <div className="flex items-start gap-2">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-300">
              <LucideGlyph name="star" size={14} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold leading-snug">{t("使ってみてどう？")}</p>
              <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                {t("ひとことでOK。今後の改善に使います。")}
              </p>
            </div>
            <button
              type="button"
              onClick={dismiss}
              aria-label={t("あとで（閉じる）")}
              className="-mr-1 -mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 transition hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10"
            >
              <LucideGlyph name="x" size={13} />
            </button>
          </div>

          <div
            className="mt-2 flex items-center justify-center gap-1"
            role="radiogroup"
            aria-label={t("星1〜5の評価")}
          >
            {[1, 2, 3, 4, 5].map((n) => {
              const on = score != null && n <= score;
              return (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={score === n}
                  aria-label={t("{n}つ星", { n })}
                  onClick={() => setScore(score === n ? null : n)}
                  className={`grid h-9 w-9 place-items-center rounded-full transition ${
                    on ? "scale-105" : "opacity-45 hover:opacity-80"
                  }`}
                >
                  <LucideGlyph name="star" size={20} color={on ? "#f59e0b" : undefined} />
                </button>
              );
            })}
          </div>

          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {QUICK_FEEDBACK_TAGS.map((tg) => {
              const on = tags.includes(tg);
              return (
                <button
                  key={tg}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleTag(tg)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    on
                      ? "bg-sky-600 text-white"
                      : "bg-black/[0.05] text-slate-600 hover:bg-black/[0.08] dark:bg-white/10 dark:text-slate-200"
                  }`}
                >
                  {t(tg)}
                </button>
              );
            })}
          </div>

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={QUICK_FEEDBACK_NOTE_MAX}
            placeholder={t("ひとこと（任意）")}
            aria-label={t("ひとこと（任意）")}
            className="mt-2 w-full rounded-lg bg-black/[0.04] px-2.5 py-2 text-[13px] outline-none ring-1 ring-transparent focus:ring-sky-500 dark:bg-white/[0.06]"
          />
          {error && (
            <p role="alert" className="mt-1 text-[11px] text-red-600 dark:text-red-300">
              {error}
            </p>
          )}

          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => void send()}
              className="flex h-9 flex-1 items-center justify-center rounded-full bg-sky-600 text-[13px] font-bold text-white transition hover:bg-sky-500 disabled:opacity-40"
            >
              {busy ? t("送信中…") : t("送信")}
            </button>
            <button
              type="button"
              onClick={dismiss}
              className="h-9 rounded-full px-3 text-[12px] font-semibold text-slate-500 transition hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10"
            >
              {t("あとで")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
