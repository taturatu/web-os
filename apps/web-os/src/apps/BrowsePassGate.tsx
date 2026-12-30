import { useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { t } from "../lib/i18n";
import { visibleAdGateTiers, type AdGateTier } from "../lib/rx";
import {
  AdGateIntroModal,
  hasSeenAdGateIntro,
  openAdGate,
} from "../components/AdGateIntroModal";

/**
 * BrowsePassGate — inline card shown inside the Browser's page area
 * when a 6th external site would exceed the free 5-site allowance and
 * no browsing pass is active (2026-12-30). It is NOT a full-screen
 * modal: it sits in the page region like the browser's own error card.
 *
 * The single primary action opens the existing ad-gate locker flow
 * (first-time visitors still get the shared AdGateIntroModal
 * walkthrough). Passing the locker lands back with ?rxpass=, lib/rx
 * verifies the ad-gate token and arms the browsing pass; this card
 * never mentions Pro (a browsing pass is not Pro).
 *
 * Wording rule (owner instruction「かかないでね」): no schedule such as
 * a shorter later pass duration is ever written on this card.
 */
export function BrowsePassGate({
  url,
  onDismiss,
}: {
  url: string;
  onDismiss: () => void;
}) {
  const [introTier, setIntroTier] = useState<AdGateTier | null>(null);
  const tier = visibleAdGateTiers()[0];
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    host = "";
  }

  return (
    <div
      className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-slate-100 px-4 py-6 dark:bg-[#202124]"
      role="region"
      aria-label={t("外部サイト閲覧パス")}
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-5 text-slate-800 shadow-lg ring-1 ring-slate-200 dark:bg-[#2a2b2e] dark:text-slate-100 dark:ring-white/10">
        <p className="text-base font-bold leading-snug">{t("外部サイト閲覧パス")}</p>
        {host ? (
          <p className="mt-1 truncate text-[11px] text-slate-400 dark:text-slate-500">{host}</p>
        ) : null}
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {t(
            "無料の閲覧枠（5サイト）を使い切りました。外部サイトを引き続き見るには、広告を1回見て外部サイト閲覧パスを開放してください。",
          )}
        </p>
        {tier ? (
          <>
            <button
              type="button"
              onClick={() => {
                if (hasSeenAdGateIntro()) {
                  openAdGate(tier);
                } else {
                  setIntroTier(tier);
                }
              }}
              className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-1 rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow transition hover:bg-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              {t("広告を見る")} <LucideGlyph name="external-link" size={14} />
            </button>
            <p className="mt-1.5 text-center text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              {t("無料・登録なし・すぐ戻る")}
            </p>
            <p className="mt-2 text-center text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
              {t("広告のページから戻ると、自動でパスが有効になります。")}
            </p>
          </>
        ) : null}
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-full px-4 py-2 text-xs text-slate-500 hover:bg-black/5 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200"
          >
            {t("前のページに戻る")}
          </button>
        </div>
      </div>
      {introTier && (
        <AdGateIntroModal tier={introTier} onClose={() => setIntroTier(null)} />
      )}
    </div>
  );
}

export default BrowsePassGate;
