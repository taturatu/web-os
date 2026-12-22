import { t } from "../lib/i18n";

/**
 * AdGateSteps — how to pass the ad-gate locker page, rendered
 * as the second screen of AdGateIntroModal (the first-time
 * interrupt before a visitor's first ad-gate pass). Steps
 * confirmed by the owner's own walkthrough of the live locker
 * (2026-12-15):
 * Get access → "Watch Ads" (the bottom option) → Skip Ad twice
 * → "You're ready". The paid-trial options on the continue
 * screen must NOT be picked (they can bill later), so that
 * warning sits directly under the steps. Every tier runs the
 * same two ads; tiers differ only in the thank-you draw boost.
 */
export function AdGateSteps() {
  const steps = [
    "リンク先で「Get access」を押します。",
    "「Choose how to continue」が出たら、いちばん下の「Watch Ads」を選びます。",
    "広告が流れ、ゲージが満ちたら右下の「Skip Ad」を押します。",
    "2本目の広告も同じように、ゲージが満ちたら「Skip Ad」を押します。",
    "「You're ready」が出たら、それを押して完了です。",
  ];
  return (
    <div className="mt-3">
      <ol className="flex list-none flex-col gap-1.5">
        {steps.map((step, i) => (
          <li key={step} className="flex items-start gap-2 text-xs leading-relaxed">
            <span
              aria-hidden
              className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white"
            >
              {i + 1}
            </span>
            <span>{t(step)}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-700 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30">
        {t(
          "「Watch Ads」より上の選択肢（2 Days Trial / 1 Month / 1 Year）は選ばないでください。無料トライアルは、後から課金される可能性があります。",
        )}
      </p>
      <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {t("どのティアでも広告は2本で、手順は同じです。ティアの違いは、お礼の抽選ブーストだけです。")}
      </p>
    </div>
  );
}

export default AdGateSteps;
