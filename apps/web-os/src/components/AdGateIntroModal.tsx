import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { LucideGlyph } from "./AppIcon";

import { t } from "../lib/i18n";
import type { AdGateTier } from "../lib/rx";
import { noteAdGateTier } from "../lib/supporterRewards";
import { trackAdGateIntro, trackAdGateOpen } from "../lib/activityAnalytics";
import { AdGateSteps } from "./AdGateSteps";

/**
 * AdGateIntroModal — the first-time interrupt shown before a
 * visitor's first ad-gate pass (2026-12-15, owner instruction:
 * the walkthrough must be a modal everyone passes through
 * before their first ad, not a note in the panel). Two screens:
 *
 *   1. intro — a short lead-in with 「広告を見る」 (advance) and
 *      「やめる」 (the only way out; deliberately placed on this
 *      first screen, per the owner's flow).
 *   2. steps — the AdGateSteps walkthrough plus the paid-trial
 *      warning, ending in 「進む」, which is the ONLY action that
 *      actually opens the tier's locker link.
 *
 * Shown once per device: completing step 2 sets a localStorage
 * flag (webos.adgate.introSeen.v1) and later gate opens go
 * straight to the locker via openAdGate(). The modal follows
 * the donation/push modal rules: full backdrop, no ✕, no
 * backdrop-click dismiss, no Esc dismiss; focus moves to the
 * primary action, Tab cycles inside the card, and focus is
 * restored on close.
 */

const INTRO_SEEN_KEY = "webos.adgate.introSeen.v1";

export function hasSeenAdGateIntro(): boolean {
  try {
    return localStorage.getItem(INTRO_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function markAdGateIntroSeen(): void {
  try {
    localStorage.setItem(INTRO_SEEN_KEY, "1");
  } catch {
    /* storage unavailable: the intro simply shows again */
  }
}

/** Open a tier's locker link, noting the tier for the draw boost. */
export function openAdGate(tier: AdGateTier): void {
  noteAdGateTier(tier.id);
  trackAdGateOpen(tier.id);
  window.open(tier.url, "_blank", "noreferrer");
}

export function AdGateIntroModal({
  tier,
  onClose,
}: {
  tier: AdGateTier;
  onClose: () => void;
}) {
  const [screen, setScreen] = useState<"intro" | "steps">("intro");
  const cardRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  // Focus the current screen's primary action on mount and on
  // screen change; restore the previous focus on unmount.
  useEffect(() => {
    prevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Ad-gate funnel (2026-12-30 analytics gaps): intro shown.
    trackAdGateIntro("show");
    return () => {
      prevFocusRef.current?.focus();
      prevFocusRef.current = null;
    };
  }, []);
  useEffect(() => {
    primaryRef.current?.focus();
  }, [screen]);

  // Minimal focus trap: keep Tab cycling inside the card.
  const trapTab = (e: ReactKeyboardEvent) => {
    if (e.key !== "Tab" || !cardRef.current) return;
    const focusables = cardRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const proceed = () => {
    markAdGateIntroSeen();
    trackAdGateIntro("proceed");
    openAdGate(tier);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[15000] flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t("広告ゲートのご案内")}
      onKeyDown={trapTab}
    >
      <div
        ref={cardRef}
        className="max-h-[calc(100dvh-2rem)] w-[min(94vw,420px)] overflow-y-auto rounded-2xl bg-white p-5 text-slate-800 shadow-2xl ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-100 dark:ring-slate-700"
      >
        {screen === "intro" ? (
          <>
            <p className="text-lg font-bold leading-snug">{t("広告で特典を受け取る")}</p>
            <p className="mt-2 text-base leading-relaxed text-slate-600 dark:text-slate-300">
              {t(
                "広告のページで簡単な手順を進めるだけ（無料・登録なし・すぐ戻る）。通過するとサポーターポイントや抽選チャンスがもらえ、広告ゲートの通過が記録されます。Pro の有効化には、これに加えて Scratch タスクの達成が必要です。初めての方には、次に手順をご案内します。",
              )}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                ref={primaryRef}
                type="button"
                onClick={() => setScreen("steps")}
                className="min-h-11 rounded-full bg-emerald-600 px-5 py-2.5 text-base font-bold text-white shadow transition hover:bg-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                {t("広告を見る")}
              </button>
              <button
                type="button"
                onClick={() => {
                  trackAdGateIntro("cancel");
                  onClose();
                }}
                className="min-h-11 rounded-full bg-black/[0.04] px-5 py-2.5 text-base font-medium text-slate-600 transition hover:bg-black/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15"
              >
                {t("やめる")}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-lg font-bold leading-snug">{t("広告ページでの手順")}</p>
            <AdGateSteps />
            <div className="mt-4 flex flex-col gap-2">
              <button
                ref={primaryRef}
                type="button"
                onClick={proceed}
                className="min-h-11 rounded-full bg-emerald-600 px-5 py-2.5 text-base font-bold text-white shadow transition hover:bg-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                <span className="inline-flex items-center gap-1">{t("進む")} <LucideGlyph name="arrow-up-right" size={16} /></span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default AdGateIntroModal;
