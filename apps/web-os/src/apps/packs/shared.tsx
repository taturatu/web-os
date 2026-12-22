import { useEffect, useRef, useState, type ReactNode } from "react";

import { t } from "../../lib/i18n";
import "../i18n/pack-shared";
/** localStorage-backed state shared by the small utility apps. */
export function useLocal<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void] {
  const [val, setVal] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      /* storage full/blocked */
    }
  }, [key, val]);
  return [val, setVal as (v: T | ((p: T) => T)) => void];
}

/* ------------------------------------------------------------------
 * Unified game score store (W8 batch11, 2026-11-27).
 *
 * Every game records into ONE localStorage key (webos.scores.v1) so
 * best scores / play counts / win-loss records share a single shape:
 *   { [appId]: { best?, lowerBetter?, plays, wins, losses, draws } }
 * `best` is a high score by default, or a low score (fewest moves /
 * fastest time) when recorded with { lowerBetter: true }.
 * Legacy per-game best keys (webos.snake.best etc.) are read once as
 * a seed when the unified entry has no best yet, so old records are
 * not lost.
 * ------------------------------------------------------------------ */
export interface GameStats {
  best?: number;
  lowerBetter?: boolean;
  plays: number;
  wins: number;
  losses: number;
  draws: number;
}

const SCORES_KEY = "webos.scores.v1";
const EMPTY_STATS: GameStats = { plays: 0, wins: 0, losses: 0, draws: 0 };

export function loadAllGameStats(): Record<string, GameStats> {
  try {
    return JSON.parse(localStorage.getItem(SCORES_KEY) || "{}") as Record<string, GameStats>;
  } catch {
    return {};
  }
}

function saveAllGameStats(all: Record<string, GameStats>) {
  try {
    localStorage.setItem(SCORES_KEY, JSON.stringify(all));
  } catch {
    /* storage full/blocked */
  }
}

/** One-time seed for games that kept win/play counters in legacy keys. */
export function seedGameStats(appId: string, seed: Partial<GameStats>) {
  const all = loadAllGameStats();
  if (all[appId]) return;
  all[appId] = { ...EMPTY_STATS, ...seed };
  saveAllGameStats(all);
}

export function useGameStats(appId: string, legacyBestKey?: string) {
  const [stats, setStats] = useState<GameStats>(() => {
    const cur = loadAllGameStats()[appId];
    if (cur) return { ...EMPTY_STATS, ...cur };
    if (legacyBestKey) {
      const legacy = Number(localStorage.getItem(legacyBestKey));
      if (Number.isFinite(legacy) && legacy > 0) return { ...EMPTY_STATS, best: legacy };
    }
    return { ...EMPTY_STATS };
  });
  const statsRef = useRef(stats);
  statsRef.current = stats;
  const commit = (next: GameStats) => {
    const all = loadAllGameStats();
    all[appId] = next;
    saveAllGameStats(all);
    setStats(next);
  };
  /** Record a finished run with a numeric score (once per game over). */
  const recordScore = (score: number, lowerBetter = false) => {
    const cur = statsRef.current;
    const next: GameStats = { ...cur, plays: cur.plays + 1, lowerBetter };
    if (cur.best === undefined || (lowerBetter ? score < cur.best : score > cur.best)) next.best = score;
    commit(next);
  };
  /** Record a win/lose/draw result (once per finished match). */
  const recordResult = (r: "win" | "lose" | "draw") => {
    const cur = statsRef.current;
    const next: GameStats = { ...cur, plays: cur.plays + 1 };
    if (r === "win") next.wins = cur.wins + 1;
    else if (r === "lose") next.losses = cur.losses + 1;
    else next.draws = cur.draws + 1;
    commit(next);
  };
  return { stats, recordScore, recordResult };
}

/** One-line stats display shared by all games: ベスト X／3勝 1敗／プレイ N回 */
export function StatsLine({ stats, bestLabel = t("ベスト"), showBest = true }: { stats: GameStats; bestLabel?: string; showBest?: boolean }) {
  const parts: string[] = [];
  if (showBest && stats.best !== undefined) parts.push(`${bestLabel} ${stats.best}`);
  if (stats.wins > 0 || stats.losses > 0 || stats.draws > 0) {
    parts.push(t("{stats.wins}勝 {stats.losses}敗{drawsText}", { "stats.wins": stats.wins, "stats.losses": stats.losses, drawsText: stats.draws > 0 ? t(" {stats.draws}分", { "stats.draws": stats.draws }) : "" }));
  }
  parts.push(t("プレイ {stats.plays}回", { "stats.plays": stats.plays }));
  return <div className="text-center text-sm text-slate-500 dark:text-slate-400">{parts.join("／")}</div>;
}

/* ==================================================================
 * WebUI kit (D00, 2026-12-03 — modern-design renovation baseline).
 *
 * Web-service styling per standard.md §2: light AND dark, following
 * the OS color scheme. Tailwind v4's `dark:` variant follows
 * prefers-color-scheme (the same signal BrowserApp / FeedbackApp
 * already use), so every token below pairs a light surface with its
 * dark counterpart instead of hard-coding slate-800 dark surfaces.
 *
 * Legacy export names keep their meaning mapped onto the new design
 * (IN / BTN / BTN2 / SEL / CHIP / LBL / ROOT / H) so existing apps do
 * not break; new pieces are added as extra exports (CARD, BTN_GHOST,
 * BTN_DANGER, AppHeader, Tabs, Switch, ROW, SECT, MUTED).
 * ================================================================== */

/** Text input / number input: 40px tall, 10px radius, focus ring. */
export const IN =
  "h-10 rounded-[var(--wos-radius)] bg-white px-3 text-sm text-slate-800 shadow-sm outline-none ring-1 ring-slate-300 transition placeholder:text-slate-400 focus:ring-2 focus:ring-sky-500 dark:bg-slate-900 dark:text-slate-100 dark:ring-slate-700 dark:placeholder:text-slate-500";
/** Primary button: 36px tall, 10px radius, visible focus ring. */
export const BTN =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-[var(--wos-radius)] bg-sky-600 px-3.5 text-sm font-medium text-white shadow-sm transition hover:bg-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 active:scale-[0.98] active:bg-sky-700 disabled:pointer-events-none disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none dark:disabled:bg-slate-700 dark:disabled:text-slate-400 dark:focus-visible:ring-offset-slate-900";
/** Secondary button: bordered surface button. */
export const BTN2 =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-[var(--wos-radius)] bg-white px-3.5 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-300 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-600 dark:hover:bg-slate-700 dark:focus-visible:ring-offset-slate-900";
/** Ghost button: no surface until hovered. */
export const BTN_GHOST =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-[var(--wos-radius)] px-3.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white";
/** Danger button. */
export const BTN_DANGER =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-[var(--wos-radius)] bg-rose-600 px-3.5 text-sm font-medium text-white shadow-sm transition hover:bg-rose-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 focus-visible:ring-offset-1 active:scale-[0.98] active:bg-rose-700 disabled:pointer-events-none disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none dark:disabled:bg-slate-700 dark:disabled:text-slate-400 dark:focus-visible:ring-offset-slate-900";
/** App root: light surface in light mode, deep slate in dark mode. */
export const ROOT =
  "flex h-full flex-col gap-4 overflow-auto bg-slate-50 p-4 text-slate-800 dark:bg-slate-900 dark:text-slate-100 sm:p-5";
/** Section heading (kept name; now a real sub-heading step). */
export const H = "text-base font-semibold text-slate-900 dark:text-white";
/** Field label: caption above the control. */
export const LBL =
  "flex flex-col gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400";
/** Status / meta chip. */
export const CHIP =
  "inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-200 transition dark:bg-white/10 dark:text-slate-200 dark:ring-white/10";
/** Select: same geometry as IN. */
export const SEL =
  "h-10 rounded-[var(--wos-radius)] bg-white px-2.5 text-sm text-slate-800 shadow-sm outline-none ring-1 ring-slate-300 transition focus:ring-2 focus:ring-sky-500 dark:bg-slate-900 dark:text-slate-100 dark:ring-slate-700";
/** Card: 16px radius, hairline border, minimal shadow (border-only in dark). */
export const CARD =
  "rounded-[var(--wos-radius-lg)] bg-white p-4 shadow-[var(--wos-shadow)] ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-700";
/** Section title inside a page (small heading step). */
export const SECT =
  "text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400";
/** Muted caption text. */
export const MUTED = "text-xs text-slate-500 dark:text-slate-400";
/** List row: hover wash, hairline divider, touchable height. */
export const ROW =
  "flex min-h-10 items-center gap-2 rounded-[var(--wos-radius)] px-2.5 py-1.5 text-sm transition hover:bg-slate-50 dark:hover:bg-white/5";

/**
 * Web-style app header: title (heading step) + optional caption +
 * optional right-side actions, separated from the body by a hairline.
 * No emoji icons — pass a small inline SVG via `icon` when needed.
 */
export function AppHeader({ title, sub, icon, actions }: { title: string; sub?: string; icon?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex items-center gap-3 border-b border-slate-200 pb-3 dark:border-slate-700/70">
      {icon}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-xl font-semibold leading-tight text-slate-900 dark:text-white">{title}</h1>
        {sub && <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{sub}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
    </header>
  );
}

/** Segmented control / tab bar (Web-style mode switching). */
export function Tabs<T extends string>({ items, value, onChange, ariaLabel }: { items: { value: T; label: string }[]; value: T; onChange: (v: T) => void; ariaLabel?: string }) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-xl bg-slate-100 p-1 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={`h-8 shrink-0 rounded-lg px-3 text-sm font-medium transition active:scale-[0.98] ${
            value === it.value
              ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:text-white dark:ring-slate-600"
              : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
          }`}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

/** Switch (Web-style toggle). */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-slate-900 disabled:cursor-not-allowed disabled:opacity-50 ${checked ? "bg-sky-600" : "bg-slate-300 dark:bg-slate-600"}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${checked ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

export function yen(n: number): string {
  return "¥" + Math.round(n).toLocaleString("ja-JP");
}

let audioCtx: AudioContext | null = null;
export function beep(freq = 880, dur = 0.12, type: OscillatorType = "sine", gain = 0.15, when = 0) {
  try {
    audioCtx = audioCtx ?? new AudioContext();
    const t = audioCtx.currentTime + when;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch {
    /* audio unavailable */
  }
}
export function getAudioCtx(): AudioContext {
  audioCtx = audioCtx ?? new AudioContext();
  return audioCtx;
}
