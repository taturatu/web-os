import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { LucideGlyph } from "./AppIcon";
import { useDevMode } from "../lib/devMode";
import {
  ensureRx,
  fetchVisitStats,
  getMemoVisitStats,
  isRxOwner,
  isStatsMemoFresh,
  type VisitStats,
  type VisitStatsIp,
  type VisitStatsSession,
} from "../lib/rx";
import { t } from "../lib/i18n";
import { classifyRelayError, relayErrorHeadline, type RelayErrorInfo } from "../lib/relayError";
import ActivityPanel from "./ActivityPanel";
import { OwnerActivationCard, useOwnerCert } from "./OwnerActivation";

/**
 * Visit analytics panel shown under Settings → 開発者 (main build only).
 *
 * 2026-12-29 redesign: the old flat text dump became a glass dashboard
 * with KPI summary cards, SVG bar charts (daily / hourly / new-vs-repeat),
 * a visit-frequency distribution, progress-bar ranking cards for the
 * breakdowns, and collapsible IP / recent-session tables.
 *
 * Gating is unchanged on purpose:
 *  - renders nothing unless developer mode is on (useDevMode);
 *  - the data is read only after ensureRx() → isRxOwner(), and the
 *    relay checks the rx owner token (kind "o") for POST /visit/stats;
 *  - IP addresses (both the top-IP table and per-session rows) are
 *    rendered only inside the loaded owner view, so they never appear
 *    outside the owner panel.
 */

type PanelState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "notOwner" }
  | { kind: "error" }
  | { kind: "loaded"; stats: VisitStats };

const CARD =
  "rounded-2xl bg-white/75 shadow-sm ring-1 ring-black/[0.06] backdrop-blur-xl dark:bg-white/[0.045] dark:ring-white/10";
const BTN_GHOST =
  "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white/80 px-3 text-[12.5px] font-medium text-slate-700 ring-1 ring-black/10 transition hover:bg-white active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white/[0.06] dark:text-slate-100 dark:ring-white/15 dark:hover:bg-white/[0.12]";

function fmtNum(n: number): string {
  return Number.isFinite(n) ? n.toLocaleString("ja-JP") : "0";
}

function pct(part: number, total: number): number {
  return total > 0 ? (part / total) * 100 : 0;
}

function sortedEntries(rec: Record<string, number>): [string, number][] {
  return Object.entries(rec)
    .filter(([, v]) => typeof v === "number" && Number.isFinite(v) && v > 0)
    .sort((a, b) => b[1] - a[1]);
}

function recentDays(rec: Record<string, number>, days: number): [string, number][] {
  return Object.entries(rec)
    .filter(([, v]) => typeof v === "number" && Number.isFinite(v))
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-days);
}

function shortDate(key: string): string {
  const m = key.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[2]}/${m[3]}`;
  return key;
}

function fmtTs(ts: string | number | undefined): string {
  if (ts === undefined || ts === null || ts === "") return "—";
  if (typeof ts === "number") {
    const d = new Date(ts < 1e12 ? ts * 1000 : ts);
    if (!Number.isNaN(d.getTime())) return d.toLocaleString("ja-JP");
  }
  return String(ts);
}

/* ------------------------------ atoms ------------------------------ */

function StateCard({
  icon,
  title,
  children,
}: {
  icon: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className={`flex flex-col items-center gap-2 px-4 py-8 text-center text-sm ${CARD}`}>
      <span className="grid h-11 w-11 place-items-center rounded-2xl bg-black/[0.05] text-slate-500 dark:bg-white/[0.07] dark:text-slate-300">
        <LucideGlyph name={icon} size={20} />
      </span>
      <p className="font-medium text-slate-700 dark:text-slate-200">{title}</p>
      {children}
    </div>
  );
}

function EmptyNote() {
  return (
    <p className="grid h-32 place-items-center text-center text-xs text-slate-400 dark:text-slate-500">
      {t("データがありません")}
    </p>
  );
}

function LoadingSkeleton() {
  return (
    <div aria-busy="true" aria-label={t("読み込み中")} className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-[96px] animate-pulse rounded-2xl bg-black/[0.05] dark:bg-white/[0.05]"
            style={{ animationDelay: `${i * 90}ms` }}
          />
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="h-[240px] animate-pulse rounded-2xl bg-black/[0.05] dark:bg-white/[0.05]"
            style={{ animationDelay: `${i * 120}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
  sub,
  tint,
  children,
}: {
  icon: string;
  label: string;
  value: string;
  sub?: string;
  tint: string;
  children?: ReactNode;
}) {
  return (
    <div className={`${CARD} p-4`}>
      <div className="flex items-start gap-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${tint}`}>
          <LucideGlyph name={icon} size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium tracking-wide text-slate-500 dark:text-slate-400">
            {label}
          </p>
          <p className="mt-0.5 text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
            {value}
          </p>
          {sub && (
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              {sub}
            </p>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

function ChartCard({
  icon,
  title,
  sub,
  badge,
  children,
}: {
  icon: string;
  title: string;
  sub?: string;
  badge?: string;
  children: ReactNode;
}) {
  return (
    <div className={`${CARD} p-4`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-indigo-500/12 text-indigo-600 dark:text-indigo-300">
          <LucideGlyph name={icon} size={14} />
        </span>
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
        {sub && <span className="text-[11px] text-slate-400 dark:text-slate-500">{sub}</span>}
        {badge && (
          <span className="ml-auto rounded-full bg-black/[0.05] px-2 py-0.5 text-[11px] tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300">
            {badge}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

function SectionHeading({
  icon,
  title,
  sub,
}: {
  icon: string;
  title: string;
  sub?: string;
}) {
  return (
    <div className="mb-2 mt-5 flex items-center gap-2">
      <span className="grid h-6 w-6 place-items-center rounded-lg bg-black/[0.05] text-slate-500 dark:bg-white/[0.08] dark:text-slate-300">
        <LucideGlyph name={icon} size={13} />
      </span>
      <h3 className="text-[13px] font-semibold text-slate-700 dark:text-slate-200">{title}</h3>
      {sub && <span className="text-[11px] text-slate-400 dark:text-slate-500">{sub}</span>}
    </div>
  );
}

/* ------------------------------ charts ------------------------------ */

interface BarDatum {
  label: string;
  title?: string;
  value: number;
}

function BarChart({
  data,
  gradientId,
  from = "#38bdf8",
  to = "#4f46e5",
  highlightPeak = false,
  ariaLabel,
}: {
  data: BarDatum[];
  gradientId: string;
  from?: string;
  to?: string;
  highlightPeak?: boolean;
  ariaLabel: string;
}) {
  if (data.length === 0) return <EmptyNote />;
  const W = 600;
  const H = 200;
  const PAD_L = 34;
  const PAD_R = 10;
  const PAD_T = 18;
  const PAD_B = 24;
  const max = Math.max(1, ...data.map((d) => d.value));
  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;
  const slot = innerW / Math.max(1, data.length);
  const bw = Math.max(3, Math.min(26, slot * 0.62));
  const labelStep = data.length <= 14 ? 1 : 3;
  const ticks = [0, Math.ceil(max / 2), max];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-auto w-full text-slate-400 dark:text-slate-500"
      role="img"
      aria-label={ariaLabel}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={from} />
          <stop offset="100%" stopColor={to} />
        </linearGradient>
      </defs>
      {ticks.map((tv, i) => {
        const y = PAD_T + innerH - (tv / max) * innerH;
        return (
          <g key={i}>
            <line
              x1={PAD_L}
              y1={y}
              x2={W - PAD_R}
              y2={y}
              stroke="currentColor"
              strokeOpacity={0.15}
              strokeDasharray={i === 0 ? undefined : "3 3"}
            />
            <text
              x={PAD_L - 6}
              y={y + 3}
              textAnchor="end"
              fontSize={9}
              fill="currentColor"
              fillOpacity={0.7}
            >
              {fmtNum(tv)}
            </text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const x = PAD_L + slot * i + (slot - bw) / 2;
        const h = d.value > 0 ? Math.max(2, (d.value / max) * innerH) : 0;
        const y = PAD_T + innerH - h;
        const isPeak = highlightPeak && d.value === max && max > 1;
        return (
          <g key={`${d.label}-${i}`}>
            {h > 0 && (
              <rect
                x={x}
                y={y}
                width={bw}
                height={h}
                rx={Math.min(4, bw / 2)}
                fill={isPeak ? "#f59e0b" : `url(#${gradientId})`}
              >
                <title>{`${d.title ?? d.label}: ${fmtNum(d.value)}`}</title>
              </rect>
            )}
            {d.value > 0 && data.length <= 14 && (
              <text
                x={x + bw / 2}
                y={y - 4}
                textAnchor="middle"
                fontSize={9}
                fill="currentColor"
                fillOpacity={0.8}
              >
                {fmtNum(d.value)}
              </text>
            )}
            {i % labelStep === 0 && (
              <text
                x={PAD_L + slot * i + slot / 2}
                y={H - 8}
                textAnchor="middle"
                fontSize={9}
                fill="currentColor"
                fillOpacity={0.75}
              >
                {d.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

interface NewRepeatDatum {
  label: string;
  title: string;
  newV: number;
  repeatV: number;
}

function NewRepeatBars({ data }: { data: NewRepeatDatum[] }) {
  if (data.length === 0) return <EmptyNote />;
  const W = 600;
  const H = 200;
  const PAD_L = 34;
  const PAD_R = 10;
  const PAD_T = 18;
  const PAD_B = 24;
  const max = Math.max(1, ...data.map((d) => d.newV + d.repeatV));
  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;
  const slot = innerW / Math.max(1, data.length);
  const bw = Math.max(3, Math.min(26, slot * 0.62));
  const ticks = [0, Math.ceil(max / 2), max];

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
          {t("新規")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" />
          {t("再訪")}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full text-slate-400 dark:text-slate-500"
        role="img"
        aria-label={t("新規／リピートの日別グラフ")}
      >
        <defs>
          <linearGradient id="vsNewBar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#059669" />
          </linearGradient>
          <linearGradient id="vsRepeatBar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#0284c7" />
          </linearGradient>
        </defs>
        {ticks.map((tv, i) => {
          const y = PAD_T + innerH - (tv / max) * innerH;
          return (
            <g key={i}>
              <line
                x1={PAD_L}
                y1={y}
                x2={W - PAD_R}
                y2={y}
                stroke="currentColor"
                strokeOpacity={0.15}
                strokeDasharray={i === 0 ? undefined : "3 3"}
              />
              <text
                x={PAD_L - 6}
                y={y + 3}
                textAnchor="end"
                fontSize={9}
                fill="currentColor"
                fillOpacity={0.7}
              >
                {fmtNum(tv)}
              </text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const x = PAD_L + slot * i + (slot - bw) / 2;
          const totalH = ((d.newV + d.repeatV) / max) * innerH;
          const newH = (d.newV / max) * innerH;
          const repH = (d.repeatV / max) * innerH;
          const baseY = PAD_T + innerH;
          return (
            <g key={`${d.label}-${i}`}>
              {repH > 0 && (
                <rect
                  x={x}
                  y={baseY - totalH}
                  width={bw}
                  height={repH}
                  rx={Math.min(3, bw / 2)}
                  fill="url(#vsRepeatBar)"
                >
                  <title>{`${d.title} ${t("再訪")}: ${fmtNum(d.repeatV)}`}</title>
                </rect>
              )}
              {newH > 0 && (
                <rect
                  x={x}
                  y={baseY - newH}
                  width={bw}
                  height={newH}
                  rx={Math.min(3, bw / 2)}
                  fill="url(#vsNewBar)"
                >
                  <title>{`${d.title} ${t("新規")}: ${fmtNum(d.newV)}`}</title>
                </rect>
              )}
              {i % (data.length <= 14 ? 1 : 3) === 0 && (
                <text
                  x={PAD_L + slot * i + slot / 2}
                  y={H - 8}
                  textAnchor="middle"
                  fontSize={9}
                  fill="currentColor"
                  fillOpacity={0.75}
                >
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function DistributionBars({ distribution }: { distribution: Record<string, number> }) {
  const ORDER = ["1", "2", "3-5", "6-10", "11+"];
  const LABELS: Record<string, string> = {
    "1": "1回",
    "2": "2回",
    "3-5": "3〜5回",
    "6-10": "6〜10回",
    "11+": "11回以上",
  };
  const keys = [
    ...ORDER.filter((k) => k in distribution),
    ...Object.keys(distribution).filter((k) => !ORDER.includes(k)),
  ];
  const total = keys.reduce((s, k) => s + (distribution[k] ?? 0), 0);
  if (total <= 0) return <EmptyNote />;
  const max = Math.max(1, ...keys.map((k) => distribution[k] ?? 0));

  return (
    <ul className="space-y-2.5">
      {keys.map((k) => {
        const v = distribution[k] ?? 0;
        return (
          <li key={k} className="flex items-center gap-3">
            <span className="w-16 shrink-0 text-[12px] font-medium text-slate-700 dark:text-slate-200">
              {t(LABELS[k] ?? k)}
            </span>
            <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-400 to-indigo-500"
                style={{ width: `${v > 0 ? Math.max(2, (v / max) * 100) : 0}%` }}
              />
            </div>
            <span className="w-10 shrink-0 text-right text-[12px] font-semibold tabular-nums text-slate-700 dark:text-slate-200">
              {fmtNum(v)}
            </span>
            <span className="w-12 shrink-0 text-right text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
              {pct(v, total).toFixed(1)}%
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------ rankings ------------------------------ */

function RankCard({
  icon,
  title,
  entries,
  chipClass,
  barClass,
}: {
  icon: string;
  title: string;
  entries: [string, number][];
  chipClass: string;
  barClass: string;
}) {
  if (entries.length === 0) return null;
  const total = entries.reduce((s, [, v]) => s + v, 0);
  const max = entries[0][1] || 1;
  const rows = entries.slice(0, 10);

  return (
    <div className={`${CARD} p-4`}>
      <div className="mb-3 flex items-center gap-2">
        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${chipClass}`}>
          <LucideGlyph name={icon} size={14} />
        </span>
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
        <span className="ml-auto text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
          {entries.length}
          {t("種")}
        </span>
      </div>
      <ul className="space-y-2">
        {rows.map(([key, value], i) => (
          <li key={key}>
            <div className="mb-1 flex items-baseline gap-2 text-[12px]">
              <span className="w-4 shrink-0 text-right text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
                {i + 1}
              </span>
              <span
                className="min-w-0 flex-1 truncate font-medium text-slate-700 dark:text-slate-200"
                title={key}
              >
                {key || "—"}
              </span>
              <span className="shrink-0 tabular-nums text-slate-600 dark:text-slate-300">
                {fmtNum(value)}
              </span>
              <span className="w-11 shrink-0 text-right text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                {pct(value, total).toFixed(1)}%
              </span>
            </div>
            <div className="ml-6 h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
              <div
                className={`h-full rounded-full bg-gradient-to-r ${barClass}`}
                style={{ width: `${Math.max(2, (value / max) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------ sessions (owner only) ------------------------------ */

function IpTable({ ips }: { ips: VisitStatsIp[] }) {
  const [expanded, setExpanded] = useState(false);
  const INITIAL = 5;
  const shown = expanded ? ips : ips.slice(0, INITIAL);

  return (
    <div className={`${CARD} p-4`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-violet-500/12 text-violet-600 dark:text-violet-300">
          <LucideGlyph name="hash" size={14} />
        </span>
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          {t("IP別（上位）")}
        </h3>
        <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2 py-0.5 text-[10px] font-medium text-violet-700 dark:text-violet-300">
          <LucideGlyph name="lock-keyhole" size={10} />
          {t("オーナー端末のみ")}
        </span>
        <span className="ml-auto text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
          {ips.length}
          {t("件")}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[320px] border-collapse text-[12px]">
          <thead>
            <tr className="text-left text-[11px] text-slate-400 dark:text-slate-500">
              <th className="w-8 pb-1.5 font-medium">#</th>
              <th className="pb-1.5 font-medium">{t("IP")}</th>
              <th className="w-16 pb-1.5 text-right font-medium">{t("回数")}</th>
              <th className="w-14 pb-1.5 text-right font-medium">{t("人数")}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row, i) => (
              <tr
                key={`${row.ip}-${i}`}
                className="border-t border-black/[0.05] dark:border-white/[0.07]"
              >
                <td className="py-1.5 text-right text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
                  {i + 1}
                </td>
                <td className="py-1.5 pr-2">
                  <span className="inline-block rounded-md bg-black/[0.05] px-1.5 py-0.5 font-mono text-[11px] text-slate-700 dark:bg-white/[0.08] dark:text-slate-200">
                    {row.ip}
                  </span>
                </td>
                <td className="py-1.5 text-right font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                  {fmtNum(row.n)}
                </td>
                <td className="py-1.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                  {fmtNum(row.u)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ips.length > INITIAL && (
        <button
          type="button"
          className={`${BTN_GHOST} mt-3 h-8 w-full`}
          onClick={() => setExpanded((v) => !v)}
        >
          <LucideGlyph name={expanded ? "chevron-up" : "chevron-down"} size={13} />
          {expanded ? t("折りたたむ") : `${t("すべて表示")}（${ips.length}${t("件")}）`}
        </button>
      )}
    </div>
  );
}

function RecentSessions({ recent }: { recent: VisitStatsSession[] }) {
  const [expanded, setExpanded] = useState(false);
  const INITIAL = 8;
  const shown = expanded ? recent : recent.slice(0, INITIAL);

  return (
    <div className={`${CARD} p-4`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-sky-500/12 text-sky-600 dark:text-sky-300">
          <LucideGlyph name="list" size={14} />
        </span>
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          {t("最近のセッション")}
        </h3>
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-700 dark:text-sky-300">
          <LucideGlyph name="lock-keyhole" size={10} />
          {t("オーナー端末のみ")}
        </span>
        <span className="ml-auto text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
          {recent.length}
          {t("件")}
        </span>
      </div>
      <ul className="space-y-2">
        {shown.map((s, i) => {
          const loc = [s.country, s.region, s.city].filter(Boolean).join(" ");
          const device = [s.browser, s.os].filter(Boolean).join(" / ");
          return (
            <li
              key={`${s.ts ?? i}-${i}`}
              className="rounded-xl bg-white/65 p-3 ring-1 ring-black/[0.05] dark:bg-white/[0.03] dark:ring-white/[0.07]"
            >
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="rounded-md bg-slate-500/10 px-1.5 py-0.5 font-mono tabular-nums text-slate-600 dark:bg-white/[0.08] dark:text-slate-300">
                  {fmtTs(s.ts)}
                </span>
                <span className="inline-flex items-center gap-1 rounded-md bg-indigo-500/10 px-1.5 py-0.5 font-mono text-[11px] text-indigo-700 dark:text-indigo-300">
                  <LucideGlyph name="globe" size={10} />
                  {s.ip || "—"}
                </span>
                {loc && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-black/[0.05] px-1.5 py-0.5 text-slate-600 dark:bg-white/[0.08] dark:text-slate-300">
                    <LucideGlyph name="map-pin" size={10} />
                    {loc}
                  </span>
                )}
                {typeof s.c === "number" && (
                  <span className="rounded-full bg-amber-500/12 px-2 py-0.5 font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                    {s.c}
                    {t("回目")}
                  </span>
                )}
                {device && (
                  <span className="ml-auto text-[11px] text-slate-500 dark:text-slate-400">
                    {device}
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                {s.org && (
                  <span className="inline-flex min-w-0 items-center gap-1">
                    <LucideGlyph name="wifi" size={11} />
                    <span className="truncate" title={s.org}>
                      {s.org}
                    </span>
                  </span>
                )}
                {s.fl && (
                  <span className="inline-flex items-center gap-1">
                    <LucideGlyph name="layers" size={11} />
                    {s.fl}
                  </span>
                )}
                {s.ref && (
                  <span className="inline-flex min-w-0 items-center gap-1">
                    <LucideGlyph name="link" size={11} />
                    <span className="truncate" title={s.ref}>
                      {t("参照元")} {s.ref}
                    </span>
                  </span>
                )}
              </div>
              {s.ua && (
                <p
                  className="mt-1 truncate text-[10px] text-slate-400 dark:text-slate-500"
                  title={s.ua}
                >
                  {s.ua}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {recent.length > INITIAL && (
        <button
          type="button"
          className={`${BTN_GHOST} mt-3 h-8 w-full`}
          onClick={() => setExpanded((v) => !v)}
        >
          <LucideGlyph name={expanded ? "chevron-up" : "chevron-down"} size={13} />
          {expanded ? t("折りたたむ") : `${t("すべて表示")}（${recent.length}${t("件")}）`}
        </button>
      )}
    </div>
  );
}

/* ------------------------------- dashboard ------------------------------- */

function VisitDashboard({
  stats,
  loadError,
  loadErrorText,
  onReload,
}: {
  stats: VisitStats;
  loadError: boolean;
  loadErrorText?: string;
  onReload: () => void;
}) {
  const dailyEntries = recentDays(stats.daily, 14);
  const dailyData: BarDatum[] = dailyEntries.map(([k, v]) => ({
    label: shortDate(k),
    title: k,
    value: v,
  }));
  const dailyTotal = dailyEntries.reduce((s, [, v]) => s + v, 0);

  const hourlyData: BarDatum[] = Array.from({ length: 24 }, (_, h) => ({
    label: `${h}時`,
    title: `${h}時台`,
    value: stats.hourly[String(h)] ?? 0,
  }));
  const hourlyTotal = hourlyData.reduce((s, d) => s + d.value, 0);
  const hourPeak = hourlyData.reduce((best, d) => (d.value > best.value ? d : best), hourlyData[0]);

  const nrEntries = Object.entries(stats.newRepeat)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14);
  const nrData: NewRepeatDatum[] = nrEntries.map(([k, v]) => ({
    label: shortDate(k),
    title: k,
    newV: v.new,
    repeatV: v.repeat,
  }));
  const nrTotals = nrEntries.reduce(
    (acc, [, v]) => ({ new: acc.new + v.new, repeat: acc.repeat + v.repeat }),
    { new: 0, repeat: 0 },
  );

  const repeatPctVal = pct(stats.repeatVisitors, stats.uniqueVisitors);
  const newPctVal = pct(Math.max(0, stats.uniqueVisitors - stats.repeatVisitors), stats.uniqueVisitors);
  const avgSessions =
    stats.uniqueVisitors > 0 ? stats.totalSessions / stats.uniqueVisitors : 0;

  const rankings: {
    icon: string;
    title: string;
    entries: [string, number][];
    chipClass: string;
    barClass: string;
  }[] = [
    {
      icon: "globe",
      title: t("国別"),
      entries: sortedEntries(stats.countries),
      chipClass: "bg-sky-500/12 text-sky-600 dark:text-sky-300",
      barClass: "from-sky-400 to-blue-600",
    },
    {
      icon: "map-pin",
      title: t("地域別"),
      entries: sortedEntries(stats.regions),
      chipClass: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300",
      barClass: "from-emerald-400 to-teal-600",
    },
    {
      icon: "link",
      title: t("参照元別"),
      entries: sortedEntries(stats.refs),
      chipClass: "bg-violet-500/12 text-violet-600 dark:text-violet-300",
      barClass: "from-violet-400 to-purple-600",
    },
    {
      icon: "monitor",
      title: t("ブラウザ別"),
      entries: sortedEntries(stats.browsers),
      chipClass: "bg-amber-500/12 text-amber-600 dark:text-amber-300",
      barClass: "from-amber-400 to-orange-600",
    },
    {
      icon: "smartphone",
      title: t("OS別"),
      entries: sortedEntries(stats.oses),
      chipClass: "bg-rose-500/12 text-rose-600 dark:text-rose-300",
      barClass: "from-rose-400 to-pink-600",
    },
    {
      icon: "languages",
      title: t("言語別"),
      entries: sortedEntries(stats.langs),
      chipClass: "bg-cyan-500/12 text-cyan-600 dark:text-cyan-300",
      barClass: "from-cyan-400 to-sky-600",
    },
    {
      icon: "scaling",
      title: t("画面サイズ別"),
      entries: sortedEntries(stats.screens),
      chipClass: "bg-indigo-500/12 text-indigo-600 dark:text-indigo-300",
      barClass: "from-indigo-400 to-indigo-600",
    },
    {
      icon: "wifi",
      title: t("回線別"),
      entries: sortedEntries(stats.orgs),
      chipClass: "bg-teal-500/12 text-teal-600 dark:text-teal-300",
      barClass: "from-teal-400 to-emerald-600",
    },
    {
      icon: "layers",
      title: t("ビルド別"),
      entries: sortedEntries(stats.flavors),
      chipClass: "bg-orange-500/12 text-orange-600 dark:text-orange-300",
      barClass: "from-orange-400 to-amber-600",
    },
  ];
  const visibleRankings = rankings.filter((r) => r.entries.length > 0);

  const isEmpty =
    stats.uniqueVisitors === 0 &&
    stats.totalSessions === 0 &&
    stats.recent.length === 0 &&
    dailyEntries.length === 0;

  return (
    <div>
      {loadError && (
        <div
          role="alert"
          className="mb-3 flex items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-[12px] text-amber-700 ring-1 ring-amber-500/20 dark:text-amber-300"
        >
          <LucideGlyph name="triangle-alert" size={14} />
          {loadErrorText
            ? `${loadErrorText} 前回のデータを表示しています。`
            : t("更新に失敗しました。前回のデータを表示しています。")}
          <button type="button" className={`${BTN_GHOST} ml-auto h-7 px-2`} onClick={onReload}>
            {t("再試行")}
          </button>
        </div>
      )}

      {isEmpty ? (
        <StateCard icon="chart-bar" title={t("まだ訪問データがありません")}>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t("訪問が記録されると、ここにグラフとカードが表示されます。")}
          </p>
        </StateCard>
      ) : (
        <>
          {/* KPI summary */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard
              icon="users"
              label={t("ユニーク訪問者")}
              value={fmtNum(stats.uniqueVisitors)}
              sub={t("重複を除いた訪問人数")}
              tint="bg-sky-500/12 text-sky-600 dark:text-sky-300"
            />
            <KpiCard
              icon="repeat"
              label={t("リピート")}
              value={fmtNum(stats.repeatVisitors)}
              sub={t("2回以上訪れた人")}
              tint="bg-emerald-500/12 text-emerald-600 dark:text-emerald-300"
            />
            <KpiCard
              icon="activity"
              label={t("セッション")}
              value={fmtNum(stats.totalSessions)}
              sub={`${t("1人あたり平均")} ${avgSessions.toFixed(1)} ${t("回")}`}
              tint="bg-violet-500/12 text-violet-600 dark:text-violet-300"
            />
            <KpiCard
              icon="percent"
              label={t("リピート率")}
              value={`${repeatPctVal.toFixed(1)}%`}
              sub={t("新規と再訪の割合")}
              tint="bg-amber-500/12 text-amber-600 dark:text-amber-300"
            >
              <div className="mt-2">
                <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{ width: `${Math.min(100, newPctVal)}%` }}
                  />
                  <div
                    className="h-full rounded-full bg-sky-500"
                    style={{ width: `${Math.min(100, repeatPctVal)}%` }}
                  />
                </div>
                <div className="mt-1 flex justify-between text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                  <span>
                    {t("新規")} {newPctVal.toFixed(0)}%
                  </span>
                  <span>
                    {t("再訪")} {repeatPctVal.toFixed(0)}%
                  </span>
                </div>
              </div>
            </KpiCard>
          </div>

          {/* charts */}
          <SectionHeading icon="chart-bar" title={t("推移と分布")} />
          <div className="grid gap-3 lg:grid-cols-2">
            <ChartCard
              icon="calendar-days"
              title={t("日別の訪問数")}
              sub={t("直近14日")}
              badge={`${t("合計")} ${fmtNum(dailyTotal)}`}
            >
              <BarChart
                data={dailyData}
                gradientId="vsDailyBar"
                from="#38bdf8"
                to="#4f46e5"
                ariaLabel={t("日別の訪問数の棒グラフ")}
              />
            </ChartCard>

            <ChartCard
              icon="clock"
              title={t("時間帯別の訪問数")}
              sub={t("直近7日・0〜23時")}
              badge={
                hourlyTotal > 0
                  ? `${t("ピーク")} ${hourPeak.label}台`
                  : undefined
              }
            >
              <BarChart
                data={hourlyData}
                gradientId="vsHourlyBar"
                from="#818cf8"
                to="#7c3aed"
                highlightPeak
                ariaLabel={t("時間帯別の訪問数の棒グラフ")}
              />
            </ChartCard>

            <ChartCard
              icon="repeat"
              title={t("新規／リピート")}
              sub={t("日別・直近14日")}
              badge={
                nrEntries.length > 0
                  ? `${t("新規")} ${fmtNum(nrTotals.new)} ／ ${t("再訪")} ${fmtNum(nrTotals.repeat)}`
                  : undefined
              }
            >
              <NewRepeatBars data={nrData} />
            </ChartCard>

            <ChartCard
              icon="chart-bar"
              title={t("訪問回数の分布")}
              sub={t("何回訪れた人が何人か")}
            >
              <DistributionBars distribution={stats.distribution} />
            </ChartCard>
          </div>

          {/* rankings */}
          {visibleRankings.length > 0 && (
            <>
              <SectionHeading icon="layers" title={t("属性の内訳")} sub={t("上位10件・割合つき")} />
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {visibleRankings.map((r) => (
                  <RankCard
                    key={r.title}
                    icon={r.icon}
                    title={r.title}
                    entries={r.entries}
                    chipClass={r.chipClass}
                    barClass={r.barClass}
                  />
                ))}
              </div>
            </>
          )}

          {/* owner-only session detail */}
          {(stats.ips.length > 0 || stats.recent.length > 0) && (
            <>
              <SectionHeading
                icon="lock-keyhole"
                title={t("セッションの詳細")}
                sub={t("オーナー端末のみ・IP実値を含みます")}
              />
              <div className="space-y-3">
                {stats.ips.length > 0 && <IpTable ips={stats.ips} />}
                {stats.recent.length > 0 && <RecentSessions recent={stats.recent} />}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

/* ------------------------------- panel ------------------------------- */

/* 2026-12-30 speed-up: never wait on the relay aggregate forever. */
const STATS_TIMEOUT_MS = 25_000;

export default function VisitStatsPanel() {
  const dev = useDevMode();
  // Paint the last answer of this tab at once (in-memory memo in
  // lib/rx), then revalidate in the background when it is stale.
  const [state, setState] = useState<PanelState>(() => {
    const memo = getMemoVisitStats();
    return memo ? { kind: "loaded", stats: memo } : { kind: "idle" };
  });
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [errInfo, setErrInfo] = useState<RelayErrorInfo | null>(null);
  const startedRef = useRef(false);

  // Same read path as before: ensureRx() → isRxOwner() → fetchVisitStats().
  const load = useCallback(async () => {
    setLoadError(false);
    setErrInfo(null);
    setRefreshing(true);
    setState((prev) => (prev.kind === "loaded" ? prev : { kind: "loading" }));
    await ensureRx();
    if (!isRxOwner()) {
      setState({ kind: "notOwner" });
      setRefreshing(false);
      return;
    }
    // Ceiling on the wait: past this the request is aborted and the
    // panel shows (or keeps) what it already has.
    const ac = new AbortController();
    const timer = window.setTimeout(() => ac.abort(), STATS_TIMEOUT_MS);
    try {
      const stats = await fetchVisitStats(ac.signal);
      setState({ kind: "loaded", stats });
    } catch (err) {
      // 2026-12-31: keep WHY the read failed (HTTP status / timeout / owner)
      // instead of a single generic message.
      setErrInfo(classifyRelayError(err));
      setLoadError(true);
      setState((prev) => (prev.kind === "loaded" ? prev : { kind: "error" }));
    } finally {
      window.clearTimeout(timer);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!dev || startedRef.current) return;
    startedRef.current = true;
    // A fresh memo (same tab, <45 s) is used as-is; otherwise refresh.
    if (state.kind === "idle" || !isStatsMemoFresh("visit")) void load();
  }, [dev, state.kind, load]);

  // 2026-12-31: the owner certificate was just issued (ここで有効化 in
  // the developer panel above, or from this card) — retry the read
  // that answered notOwner.
  const ownerCert = useOwnerCert();
  useEffect(() => {
    if (dev && ownerCert.owner && state.kind === "notOwner") void load();
  }, [dev, ownerCert.owner, state.kind, load]);

  if (!dev) return null;

  return (
    <>
    <section className="mb-6">
      {/* header */}
      <div className="relative mb-3 overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-500/[0.12] via-sky-500/[0.05] to-transparent shadow-sm ring-1 ring-indigo-500/25 backdrop-blur-xl dark:from-indigo-400/[0.12] dark:ring-indigo-400/25">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 h-40 w-40 rounded-full bg-indigo-400/20 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center gap-3 p-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-sky-600 text-white shadow-md shadow-indigo-500/30">
            <LucideGlyph name="chart-bar" size={21} color="#fff" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t("訪問集計")}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/12 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                <LucideGlyph name="lock-keyhole" size={11} />
                {t("オーナー専用")}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {t("（日付は日本時間）")}
              </span>
            </div>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {t("サイトへの訪問状況をグラフとカードで表示します。")}
            </p>
          </div>
          {state.kind === "loaded" && (
            <button
              type="button"
              className={BTN_GHOST}
              onClick={() => void load()}
              disabled={refreshing}
            >
              <LucideGlyph
                name="refresh-cw"
                size={13}
                className={refreshing ? "animate-spin" : ""}
              />
              {refreshing ? t("更新中…") : t("更新")}
            </button>
          )}
        </div>
      </div>

      {state.kind === "idle" || state.kind === "loading" ? (
        <LoadingSkeleton />
      ) : state.kind === "notOwner" ? (
        <StateCard icon="lock-keyhole" title={t("オーナーとして有効化した端末でのみ表示できます")}>
          <p className="max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {t("訪問集計にはIPアドレスが含まれるため、オーナー端末以外には表示しません。")}
          </p>
          <OwnerActivationCard variant="compact" onActivated={() => void load()} />
        </StateCard>
      ) : state.kind === "error" ? (
        <StateCard icon="triangle-alert" title={t(relayErrorHeadline(errInfo ?? { code: "unknown" }, "visit"))}>
          <button type="button" className={BTN_GHOST} onClick={() => void load()}>
            <LucideGlyph name="refresh-cw" size={13} />
            {t("読み込む")}
          </button>
        </StateCard>
      ) : (
        <VisitDashboard
          stats={state.stats}
          loadError={loadError}
          loadErrorText={errInfo ? relayErrorHeadline(errInfo, "visit") : undefined}
          onReload={() => void load()}
        />
      )}
    </section>
    <ActivityPanel />
    </>
  );
}
