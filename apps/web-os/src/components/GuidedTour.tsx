import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GUIDED_TOUR_EVENT, markGuidedTourDone, needsGuidedTour } from "../lib/guidedTour";
import { trackTourComplete, trackTourStep } from "../lib/activityAnalytics";
import { t } from "../lib/i18n";
import { LucideGlyph } from "./AppIcon";

/**
 * First-visit guided tour (2026-12-28): 3 highlight steps (~30 s),
 * skippable, re-openable from Settings. The spotlight is a fixed
 * ring with a huge box-shadow cutout around the target element; the
 * tooltip card sits below (or above) the target.
 *
 * Steps:
 *  1. Desktop / home area — app icons live here.
 *  2. Taskbar / dock — start, search, quick settings & sound toggle.
 *  3. Widgets / spot — live cards; mention Ctrl+K Spotlight.
 */

interface TourStep {
  /** CSS selector of the element to highlight. Empty = centered card. */
  selector: string;
  title: string;
  body: string;
}

const STEPS: TourStep[] = [
  {
    selector: '[data-tour="desktop"]',
    title: "ようこそ！ここがデスクトップ",
    body: "アプリのアイコンが並ぶ場所です。何もない場所を右クリック（スマホは長押し）すると、壁紙やアイコンの整列を変えられます。",
  },
  {
    selector: '[data-shell-bar], [data-tour="phone-dock"]',
    title: "タスクバー／ドック",
    body: "スタート・検索・クイック設定はここ。効果音のオン/オフもクイック設定から切り替えられます。",
  },
  {
    selector: '[data-tour="widgets"]',
    title: "ウィジェットと Spotlight",
    body: "時計・天気・メモなどのカードはここに置けます。Ctrl+K（スマホは検索）で、アプリ起動・計算・URLを開く・テーマ切替がひとつの検索窓からできます。",
  },
];

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function measure(selector: string): Rect | null {
  if (!selector) return null;
  try {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return null;
    // Clamp to the viewport so the tooltip stays reachable.
    const pad = 6;
    const x = Math.max(0, r.left - pad);
    const y = Math.max(0, r.top - pad);
    const w = Math.min(window.innerWidth - x, r.width + pad * 2);
    const h = Math.min(window.innerHeight - y, r.height + pad * 2);
    return { x, y, w, h };
  } catch {
    return null;
  }
}

export default function GuidedTour({ onClose }: { onClose: () => void }) {
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [vw, setVw] = useState(() => window.innerWidth);
  const [vh, setVh] = useState(() => window.innerHeight);
  const cardRef = useRef<HTMLDivElement>(null);
  const step = STEPS[stepIdx];
  const isLast = stepIdx === STEPS.length - 1;

  const refresh = useCallback(() => {
    setVw(window.innerWidth);
    setVh(window.innerHeight);
    setRect(measure(step.selector));
  }, [step.selector]);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 300);
    window.addEventListener("resize", refresh);
    window.addEventListener("scroll", refresh, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("resize", refresh);
      window.removeEventListener("scroll", refresh, true);
    };
  }, [refresh]);

  const finish = useCallback((kind: "done" | "skip" = "done") => {
    markGuidedTourDone();
    trackTourComplete(kind);
    onClose();
  }, [onClose]);

  // Activity analytics (2026-12-29): tour step reached.
  useEffect(() => {
    trackTourStep(stepIdx);
  }, [stepIdx]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        finish("skip");
      } else if (e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        if (isLast) finish("done");
        else setStepIdx((i) => Math.min(STEPS.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setStepIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finish, isLast]);

  useEffect(() => {
    cardRef.current?.focus();
  }, [stepIdx]);

  // Tooltip position: below the target when there is room, else above,
  // else centered (also used when the target is missing).
  const cardStyle = useMemo<React.CSSProperties>(() => {
    const cardW = Math.min(340, vw - 24);
    if (!rect) {
      return { left: (vw - cardW) / 2, top: Math.max(24, vh / 2 - 90), width: cardW };
    }
    const centerX = rect.x + rect.w / 2;
    let left = Math.min(Math.max(12, centerX - cardW / 2), vw - cardW - 12);
    let top = rect.y + rect.h + 14;
    if (top + 170 > vh) top = Math.max(12, rect.y - 178);
    return { left, top, width: cardW };
  }, [rect, vw, vh]);

  return (
    <div className="fixed inset-0 z-[20200]" role="dialog" aria-modal="true" aria-label={t("ガイドツアー")}>
      {/* Click catcher: clicking anywhere outside the card dismisses the tour. */}
      <button
        type="button"
        aria-label={t("ツアーを閉じる")}
        className="absolute inset-0 cursor-default"
        onClick={() => finish("skip")}
      />
      {rect ? (
        <div
          className="pointer-events-none absolute rounded-xl border-2 transition-all duration-300"
          style={{
            left: rect.x,
            top: rect.y,
            width: rect.w,
            height: rect.h,
            borderColor: "var(--os-accent, #38bdf8)",
            boxShadow: "0 0 0 9999px rgba(2,6,23,0.62), 0 0 24px rgba(56,189,248,0.55)",
          }}
        />
      ) : (
        <div
          className="pointer-events-none absolute inset-0"
          style={{ boxShadow: "inset 0 0 0 9999px rgba(2,6,23,0.62)" }}
        />
      )}
      <div
        ref={cardRef}
        tabIndex={-1}
        className="shell-panel-in absolute rounded-2xl bg-slate-900/95 p-4 text-slate-100 shadow-2xl ring-1 ring-white/20 backdrop-blur-xl focus:outline-none"
        style={cardStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-1 flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-500/25 text-sky-300">
            <LucideGlyph name="compass" size={13} />
          </span>
          <span className="text-[11px] font-semibold text-sky-300">
            {stepIdx + 1} / {STEPS.length}
          </span>
          <span className="ml-auto flex items-center gap-1">
            {STEPS.map((_, i) => (
              <span
                key={i}
                className={`h-1.5 rounded-full transition-all ${
                  i === stepIdx ? "w-4 bg-sky-400" : "w-1.5 bg-white/25"
                }`}
              />
            ))}
          </span>
        </div>
        <h3 className="text-sm font-bold">{t(step.title)}</h3>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{t(step.body)}</p>
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            className="rounded-lg px-2.5 py-1.5 text-xs text-slate-400 hover:bg-white/10 hover:text-white"
            onClick={() => finish("skip")}
          >
            {t("スキップ")}
          </button>
          <span className="ml-auto flex items-center gap-1.5">
            {stepIdx > 0 && (
              <button
                type="button"
                className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium hover:bg-white/20"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              >
                {t("戻る")}
              </button>
            )}
            <button
              type="button"
              className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
              onClick={() => (isLast ? finish("done") : setStepIdx((i) => i + 1))}
            >
              {isLast ? t("はじめる") : t("次へ")}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}

/** Mounted once at the shell root (Desktop.tsx): shows the tour on a
 *  first visit (small delay so the desktop / taskbar have rendered)
 *  and re-opens it whenever Settings dispatches GUIDED_TOUR_EVENT. */
export function GuidedTourHost() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let timer = 0;
    if (needsGuidedTour()) {
      timer = window.setTimeout(() => setOpen(true), 900);
    }
    const onReq = () => setOpen(true);
    window.addEventListener(GUIDED_TOUR_EVENT, onReq);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(GUIDED_TOUR_EVENT, onReq);
    };
  }, []);

  if (!open) return null;
  return <GuidedTour onClose={() => setOpen(false)} />;
}
