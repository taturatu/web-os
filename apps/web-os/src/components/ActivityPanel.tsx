import { useCallback, useEffect, useRef, useState } from "react";
import { LucideGlyph } from "./AppIcon";
import { useDevMode } from "../lib/devMode";
import {
  ensureRx,
  fetchActivityStats,
  getMemoActivityStats,
  isRxOwner,
  isStatsMemoFresh,
  type ActivityStats,
} from "../lib/rx";
import {
  activityLocalSummary,
  type ActivityType,
  type LocalActivitySummary,
} from "../lib/activityAnalytics";
import { SHELL_THEMES } from "../lib/settings";
import { t } from "../lib/i18n";
import { classifyRelayError, relayErrorHeadline, type RelayErrorInfo } from "../lib/relayError";
import { OwnerActivationCard, useOwnerCert } from "./OwnerActivation";

/** Theme id -> proper name (win10 -> Windows 10, cyber -> Cyberpunk, …). */
const THEME_NAMES: Record<string, string> = Object.fromEntries(
  SHELL_THEMES.map((th) => [th.id, th.name]),
);
function themeLabel(id: string): string {
  return THEME_NAMES[id] ? `${THEME_NAMES[id]} (${id})` : id;
}

/**
 * Dwell-time + action analytics panel (2026-12-29, owner request).
 *
 * Shown under Settings → 開発者 (main build only, same gating as
 * VisitStatsPanel: developer mode ON and an owner-verified device).
 * Reads the anonymous activity aggregate from the relay
 * (POST /activity/stats, rx owner token "o" — lib/rx fetchActivityStats).
 * If the relay has not been extended with the /activity routes yet
 * (404 / any error), the panel falls back to THIS device's local
 * aggregate (lib/activityAnalytics activityLocalSummary) so nothing
 * breaks while the worker is not updated.
 *
 * 「解析全部入り」extension (2026-12-29): drop-off / exit context ranking,
 * OOBE / EntryGate funnel, return-interval distribution, per-app dwell
 * ranking and the full action breakdown — from the relay aggregate or,
 * identically, from the local fallback.
 *
 * Privacy: the relay data holds only anonymous session ids, dwell
 * numbers, app ids, hostnames, phase keys and action counts — no IP,
 * no text, no file names.
 */

type PanelState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "notOwner" }
  | { kind: "error"; info?: RelayErrorInfo }
  | { kind: "loaded"; stats: ActivityStats };

const CARD =
  "rounded-2xl bg-white/75 shadow-sm ring-1 ring-black/[0.06] backdrop-blur-xl dark:bg-white/[0.045] dark:ring-white/10";
const BTN_GHOST =
  "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white/80 px-3 text-[12.5px] font-medium text-slate-700 ring-1 ring-black/10 transition hover:bg-white active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white/[0.06] dark:text-slate-100 dark:ring-white/15 dark:hover:bg-white/[0.12]";

const ACTION_LABELS: Record<string, string> = {
  app_open: "アプリを開く",
  url_open: "外部サイトを開く",
  app_download: "アプリを導入",
  video_view: "動画を見る",
  share_click: "共有を押す",
  app_close: "アプリを閉じる",
  app_minimize: "最小化",
  window_focus: "ウィンドウ切替",
  spotlight_search: "Spotlight検索",
  theme_change: "テーマ変更",
  skin_change: "スキン変更",
  wallpaper_change: "壁紙変更",
  settings_change: "設定変更",
  file_action: "ファイル操作",
  ai_prompt: "AIに依頼",
  game_play: "ゲーム開始",
  support_view: "応援ページ表示",
  ad_gate_open: "広告ゲートを開く",
  feedback_open: "フィードバックを開く",
  feedback_submit: "フィードバック送信",
  oobe_step: "初期設定ステップ",
  oobe_complete: "初期設定完了",
  tour_step: "ツアー進行",
  tour_complete: "ツアー完了",
  entry_gate: "入口ゲート",
  boot_result: "起動結果",
  gate_issue: "ゲート発行",
  proxy_ready: "プロキシ準備完了",
  web_search: "ブラウザ検索",
  share_done: "共有完了",
  ad_gate_intro: "広告ゲート案内",
  ad_gate_pass: "広告ゲート通過",
  pro_activate: "Pro有効化",
  app_load_retry: "アプリ再読込成功",
  app_load_fail: "アプリ読込失敗",
  error: "エラー（分類別）",
};

const ACTION_ORDER: ActivityType[] = [
  "app_open",
  "app_close",
  "app_minimize",
  "window_focus",
  "url_open",
  "spotlight_search",
  "app_download",
  "video_view",
  "share_click",
  "theme_change",
  "skin_change",
  "wallpaper_change",
  "settings_change",
  "file_action",
  "ai_prompt",
  "game_play",
  "support_view",
  "ad_gate_open",
  "feedback_open",
  "feedback_submit",
  "oobe_step",
  "oobe_complete",
  "tour_step",
  "tour_complete",
  "entry_gate",
  "boot_result",
  "gate_issue",
  "proxy_ready",
  "web_search",
  "share_done",
  "ad_gate_intro",
  "ad_gate_pass",
  "pro_activate",
  "app_load_retry",
  "app_load_fail",
  "error",
];

const OOBE_STEPS = [
  "言語",
  "ようこそ",
  "プロフィール",
  "見た目",
  "表示と時計",
  "ブラウザ",
  "アカウント",
  "パスワード",
  "保存先",
  "完了",
];

const RETURN_LABELS: Record<string, string> = {
  first: "初回訪問",
  lt1h: "1時間以内",
  same_day: "当日（24時間以内）",
  "1to3d": "1〜3日",
  "4to7d": "4〜7日",
  "8to30d": "8〜30日",
  "31d_plus": "31日以上",
};

const RETURN_ORDER = ["first", "lt1h", "same_day", "1to3d", "4to7d", "8to30d", "31d_plus"];

const VISIT_LABELS: Record<string, string> = {
  v1: "1回目",
  v2_3: "2〜3回",
  v4_10: "4〜10回",
  v11_30: "11〜30回",
  v31_100: "31〜100回",
  v100_plus: "100回以上",
};

const VISIT_ORDER = ["v1", "v2_3", "v4_10", "v11_30", "v31_100", "v100_plus"];

const OOBE_COMPLETE_LABELS: Record<string, string> = {
  complete: "通常完了",
  quick: "クイックスタート",
  complete_rerun: "再実行・完了",
  quick_rerun: "再実行・クイック",
};

const BOOT_BUCKET_LABELS: Record<string, string> = {
  under1s: "1秒未満",
  "1to3s": "1〜3秒",
  "3to10s": "3〜10秒",
  "10sPlus": "10秒以上",
};

function fmtNum(n: number): string {
  return Number.isFinite(n) ? Math.round(n).toLocaleString("ja-JP") : "0";
}

function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round((Number.isFinite(ms) ? ms : 0) / 1000));
  if (s < 60) return `${s}秒`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}分${s % 60 ? ` ${s % 60}秒` : ""}`;
  const h = Math.floor(m / 60);
  return `${h}時間${m % 60}分`;
}

function fmtShortDuration(ms: number): string {
  const s = Math.max(0, (Number.isFinite(ms) ? ms : 0) / 1000);
  if (s < 1) return `${Math.round(Math.max(0, ms))}ms`;
  if (s < 60) return `${s.toFixed(s < 10 ? 1 : 0)}秒`;
  return fmtDuration(ms);
}

function shortDate(key: string): string {
  const m = key.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[2]}/${m[3]}` : key;
}

function sortedEntries(rec: Record<string, number>): [string, number][] {
  return Object.entries(rec ?? {})
    .filter(([, v]) => typeof v === "number" && Number.isFinite(v) && v > 0)
    .sort((a, b) => b[1] - a[1]);
}

function fmtPhase(phase: string): string {
  if (phase === "entry_gate") return t("入口ゲート（パスワード画面）");
  if (phase === "boot_splash") return t("起動スプラッシュ");
  if (phase === "lock_screen") return t("ロック画面");
  if (phase === "desktop_idle") return t("デスクトップ（待機）");
  const m = /^oobe_step_(\d+)$/.exec(phase);
  if (m) {
    const i = Number(m[1]);
    return `${t("初期設定 ステップ")} ${i + 1}${OOBE_STEPS[i] ? `（${t(OOBE_STEPS[i])}）` : ""}`;
  }
  if (phase.startsWith("app:")) return `${t("アプリ")}: ${phase.slice(4)}`;
  return phase;
}

function Kpi({
  icon,
  label,
  value,
  sub,
}: {
  icon: string;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className={`${CARD} p-3`}>
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
        <LucideGlyph name={icon} size={12} />
        {label}
      </div>
      <div className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-white">{value}</div>
      {sub && <div className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">{sub}</div>}
    </div>
  );
}

function BarRows({ rows }: { rows: { label: string; value: number; sub?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="mt-2 space-y-1.5">
      {rows.map((r, idx) => (
        <li key={`${r.label}-${idx}`} className="text-[12px]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate font-medium text-slate-700 dark:text-slate-200">{r.label}</span>
            <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">
              {fmtNum(r.value)}
              {r.sub ? ` · ${r.sub}` : ""}
            </span>
          </div>
          <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 to-indigo-500"
              style={{ width: `${r.value > 0 ? Math.max(4, Math.min(100, (r.value / max) * 100)) : 0}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function MiniBars({ entries }: { entries: [string, number][] }) {
  return (
    <BarRows
      rows={entries.map(([k, v]) => ({ label: k, value: v }))}
    />
  );
}

function ActionCounts({ actions }: { actions: Partial<Record<string, number>> }) {
  return (
    <div className={`${CARD} p-4`}>
      <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("アクション別カウント")}</h3>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {ACTION_ORDER.map((k) => (
          <div key={k} className="rounded-xl bg-black/[0.04] px-2.5 py-2 text-[12px] dark:bg-white/5">
            <div className="text-slate-500 dark:text-slate-400">{t(ACTION_LABELS[k] ?? k)}</div>
            <div className="mt-0.5 text-base font-bold tabular-nums text-slate-900 dark:text-white">
              {fmtNum(actions[k] ?? 0)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------- drop-off / exit context ---------------------- */

interface ExitData {
  exitPhases: Record<string, number>;
  exitApps: Record<string, number>;
  exitBeforeBoot: number;
  exitAfterBoot: number;
  avgBootMs: number;
  bootMsBuckets: { under1s: number; "1to3s": number; "3to10s": number; "10sPlus": number };
}

function ExitSection({ data }: { data: ExitData }) {
  const phases = sortedEntries(data.exitPhases).slice(0, 12);
  const apps = sortedEntries(data.exitApps).slice(0, 10);
  const boots = Object.entries(BOOT_BUCKET_LABELS).map(([k, label]) => ({
    label,
    value: (data.bootMsBuckets as Record<string, number>)[k] ?? 0,
  }));
  const isEmpty = phases.length === 0;
  return (
    <div className={`${CARD} p-4`}>
      <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
        {t("離脱箇所（最後にいた画面・セッション終了時）")}
      </h3>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi icon="log-out" label={t("起動前の離脱")} value={`${fmtNum(data.exitBeforeBoot)}${t("人")}`} sub={t("操作可能になる前")} />
        <Kpi icon="door-open" label={t("起動後の離脱")} value={`${fmtNum(data.exitAfterBoot)}${t("人")}`} />
        <Kpi icon="rocket" label={t("平均起動時間")} value={fmtShortDuration(data.avgBootMs)} />
        <Kpi
          icon="map-pin"
          label={t("最多の離脱地点")}
          value={phases[0] ? fmtPhase(phases[0][0]) : "—"}
          sub={phases[0] ? `${fmtNum(phases[0][1])}${t("人")}` : undefined}
        />
      </div>
      {isEmpty ? (
        <p className="mt-3 text-[12px] text-slate-500 dark:text-slate-400">{t("まだ離脱の記録がありません。")}</p>
      ) : (
        <>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <div>
              <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{t("離脱箇所ランキング")}</h4>
              <BarRows rows={phases.map(([k, v]) => ({ label: fmtPhase(k), value: v, sub: t("人") }))} />
            </div>
            <div>
              <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{t("離脱時に開いていたアプリ")}</h4>
              {apps.length === 0 ? (
                <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">{t("記録なし")}</p>
              ) : (
                <BarRows rows={apps.map(([k, v]) => ({ label: k, value: v, sub: t("人") }))} />
              )}
              <h4 className="mt-3 text-[11px] font-bold text-slate-600 dark:text-slate-300">{t("起動完了までの時間帯")}</h4>
              <BarRows rows={boots} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------------------------- OOBE funnel ---------------------------- */

interface OobeData {
  oobeFunnel: Record<string, number>;
  tourFunnel: Record<string, number>;
  oobeComplete: Record<string, number>;
  entryGate: { show: number; pass: number };
}

function OobeSection({ data }: { data: OobeData }) {
  const stepKeys = new Set<string>();
  for (const k of Object.keys(data.oobeFunnel ?? {})) {
    if (/^step_\d+$/.test(k)) stepKeys.add(k);
  }
  for (let i = 0; i < OOBE_STEPS.length; i++) stepKeys.add(`step_${i}`);
  const stepRows = [...stepKeys]
    .sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)))
    .map((k) => {
      const i = Number(k.slice(5));
      return {
        label: `${i + 1}. ${OOBE_STEPS[i] ? t(OOBE_STEPS[i]) : k}`,
        value: data.oobeFunnel?.[k] ?? 0,
        sub: t("人"),
      };
    });
  const extraSteps = Object.entries(data.oobeFunnel ?? {})
    .filter(([k]) => !/^step_\d+$/.test(k))
    .sort((a, b) => b[1] - a[1]);
  const completeEntries = sortedEntries(data.oobeComplete ?? {});
  const tourRows = sortedEntries(data.tourFunnel ?? {}).map(([k, v]) => ({
    label: /^step_\d+$/.test(k) ? `${t("ツアー")} ${Number(k.slice(5)) + 1}` : k,
    value: v,
    sub: t("人"),
  }));
  const anyData =
    stepRows.some((r) => r.value > 0) ||
    extraSteps.length > 0 ||
    completeEntries.length > 0 ||
    (data.entryGate?.show ?? 0) > 0 ||
    (data.entryGate?.pass ?? 0) > 0 ||
    tourRows.some((r) => r.value > 0);

  return (
    <div className={`${CARD} p-4`}>
      <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
        {t("入口ゲート・初期設定（OOBE）・ガイドツアーのファネル")}
      </h3>
      {!anyData ? (
        <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">{t("まだ記録がありません。")}</p>
      ) : (
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div>
            <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{t("入口ゲート")}</h4>
            <BarRows
              rows={[
                { label: t("表示"), value: data.entryGate?.show ?? 0, sub: t("人") },
                { label: t("通過"), value: data.entryGate?.pass ?? 0, sub: t("人") },
              ]}
            />
            <h4 className="mt-3 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              {t("初期設定ステップ到達")}
            </h4>
            <BarRows rows={stepRows} />
            {extraSteps.length > 0 && (
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                {t("スキップ等")}: {extraSteps.map(([k, v]) => `${k}×${fmtNum(v)}`).join(" / ")}
              </p>
            )}
          </div>
          <div>
            <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{t("初期設定の完了")}</h4>
            {completeEntries.length === 0 ? (
              <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">{t("記録なし")}</p>
            ) : (
              <BarRows
                rows={completeEntries.map(([k, v]) => ({
                  label: OOBE_COMPLETE_LABELS[k] ? t(OOBE_COMPLETE_LABELS[k]) : k,
                  value: v,
                  sub: t("回"),
                }))}
              />
            )}
            <h4 className="mt-3 text-[11px] font-bold text-slate-600 dark:text-slate-300">{t("ガイドツアー")}</h4>
            {tourRows.length === 0 ? (
              <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">{t("記録なし")}</p>
            ) : (
              <BarRows rows={tourRows} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------- return interval -------------------------- */

interface ReturnData {
  returnIntervals: Record<string, number>;
  visitBuckets: Record<string, number>;
}

function ReturnSection({ data }: { data: ReturnData }) {
  const intervalRows = RETURN_ORDER.map((k) => ({
    label: RETURN_LABELS[k] ?? k,
    value: data.returnIntervals?.[k] ?? 0,
    sub: t("人"),
  }));
  const extraIntervals = Object.entries(data.returnIntervals ?? {}).filter(([k]) => !RETURN_ORDER.includes(k));
  for (const [k, v] of extraIntervals) intervalRows.push({ label: k, value: v, sub: t("人") });
  const visitRows = VISIT_ORDER.map((k) => ({
    label: VISIT_LABELS[k] ?? k,
    value: data.visitBuckets?.[k] ?? 0,
    sub: t("人"),
  }));
  const isEmpty =
    intervalRows.every((r) => r.value === 0) && visitRows.every((r) => r.value === 0);
  return (
    <div className={`${CARD} p-4`}>
      <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
        {t("再訪間隔・訪問回数（端末内の匿名タイムスタンプのみ）")}
      </h3>
      {isEmpty ? (
        <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">{t("まだ記録がありません。")}</p>
      ) : (
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div>
            <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{t("前回訪問からの間隔")}</h4>
            <BarRows rows={intervalRows.filter((r) => r.value > 0)} />
          </div>
          <div>
            <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{t("訪問回数バケット")}</h4>
            <BarRows rows={visitRows.filter((r) => r.value > 0)} />
          </div>
        </div>
      )}
    </div>
  );
}

/* --------------------------- app dwell time --------------------------- */

interface DwellData {
  appDwellMs: Record<string, number>;
  appDwellAvgMs: Record<string, number>;
  appDwellSessions: Record<string, number>;
}

function AppDwellSection({ data }: { data: DwellData }) {
  const entries = sortedEntries(data.appDwellMs).slice(0, 15);
  if (entries.length === 0) {
    return (
      <div className={`${CARD} p-4`}>
        <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("アプリ別滞在時間")}</h3>
        <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">{t("まだ記録がありません。")}</p>
      </div>
    );
  }
  const max = Math.max(1, ...entries.map(([, v]) => v));
  return (
    <div className={`${CARD} p-4`}>
      <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
        {t("アプリ別滞在時間ランキング（合計・1セッション平均）")}
      </h3>
      <ul className="mt-2 space-y-1.5">
        {entries.map(([app, ms]) => {
          const avg = data.appDwellAvgMs?.[app] ?? 0;
          const sessions = data.appDwellSessions?.[app] ?? 0;
          return (
            <li key={app} className="text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate font-medium text-slate-700 dark:text-slate-200">{app}</span>
                <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">
                  {fmtDuration(ms)}
                  <span className="ml-1.5 text-slate-400 dark:text-slate-500">
                    ({t("平均")} {fmtDuration(avg)} / {fmtNum(sessions)}
                    {t("セッション")})
                  </span>
                </span>
              </div>
              <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500"
                  style={{ width: `${Math.max(4, Math.min(100, (ms / max) * 100))}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* --------------------------- theme usage --------------------------- */

interface ThemeData {
  themes?: Record<string, number>;
  themeChange?: Record<string, number>;
}

function ThemeSection({ data }: { data: ThemeData }) {
  const rows = sortedEntries(data.themes ?? {});
  const changes = sortedEntries(data.themeChange ?? {});
  const total = rows.reduce((s, [, v]) => s + v, 0);
  const isEmpty = rows.length === 0 && changes.length === 0;
  return (
    <div className={`${CARD} p-4`}>
      <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
        {t("テーマ別の利用数（使用セッション数・テーマ変更回数）")}
      </h3>
      {isEmpty ? (
        <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">{t("まだテーマの記録がありません。")}</p>
      ) : (
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div>
            <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
              {t("使われたテーマ（セッション数）")}
              {total > 0 && (
                <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                  {t("合計")} {fmtNum(total)} {t("セッション")}
                </span>
              )}
            </h4>
            {rows.length === 0 ? (
              <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">{t("記録なし")}</p>
            ) : (
              <BarRows
                rows={rows.map(([k, v]) => ({ label: themeLabel(k), value: v, sub: t("セッション") }))}
              />
            )}
          </div>
          <div>
            <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{t("テーマ変更の回数")}</h4>
            {changes.length === 0 ? (
              <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">{t("記録なし")}</p>
            ) : (
              <BarRows
                rows={changes.map(([k, v]) => ({ label: themeLabel(k), value: v, sub: t("回") }))}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------- 2026-12-30: context / environment ------------------- */

interface ContextData {
  langs: Record<string, number>;
  devices: Record<string, number>;
  screens: Record<string, number>;
  browsers: Record<string, number>;
  oses: Record<string, number>;
  refs: Record<string, number>;
  proStates: Record<string, number>;
  browsePassSessions: number;
}

const DEVICE_LABELS: Record<string, string> = { desktop: "パソコン", mobile: "スマホ", tablet: "タブレット" };
const SCREEN_LABELS: Record<string, string> = {
  small: "小（〜767px）",
  medium: "中（768〜1279px）",
  large: "大（1280〜1919px）",
  xlarge: "特大（1920px〜）",
};
const PRO_LABELS: Record<string, string> = { pro: "Pro 有効", adgate: "広告ゲート通過のみ", free: "無料" };
const BOOT_STAGE_LABELS: Record<string, string> = {
  core: "core（描画）",
  settings: "settings（設定復元）",
  session: "session（ユーザー）",
  apps: "apps（アプリ・マニフェスト）",
  storage: "storage（ストレージ確認）",
  cache: "cache（オフラインキャッシュ）",
  network: "network（マニフェスト通信）",
  desktop: "desktop（デスクトップ）",
};
const PROXY_EP_LABELS: Record<string, string> = {
  primary: "本線（self-hosted）",
  fallback: "予備（Cloudflare）",
  same: "単一経路",
  none: "両方不通",
};
const PROXY_LEG_LABELS: Record<string, string> = {
  wisp: "Wisp 経由",
  browse: "/browse 経由",
  fetch: "/fetch 経由",
  hedge: "hedge（並走）勝利",
  other: "その他",
};
const ERROR_LABELS: Record<string, string> = {
  runtime: "実行時エラー",
  unhandledrejection: "未処理の Promise 拒否",
  react: "React 描画クラッシュ",
  resource: "スクリプト読込失敗",
  chunk_load: "チャンク読込失敗",
  proxy_ws: "プロキシ WS エラー",
  gate: "ゲートエラー",
  network: "ネットワークエラー",
  storage: "ストレージエラー",
  other: "その他",
};

function DimBlock({
  title,
  rec,
  labelFn,
}: {
  title: string;
  rec: Record<string, number> | undefined;
  labelFn?: (k: string) => string;
}) {
  const entries = sortedEntries(rec ?? {}).slice(0, 8);
  return (
    <div>
      <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{title}</h4>
      {entries.length === 0 ? (
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{t("記録なし")}</p>
      ) : (
        <BarRows rows={entries.map(([k, v]) => ({ label: labelFn ? labelFn(k) : k, value: v, sub: t("セッション") }))} />
      )}
    </div>
  );
}

function ContextSection({ data }: { data: ContextData }) {
  const total = sortedEntries(data.proStates).reduce((s, [, v]) => s + v, 0);
  return (
    <div className={`${CARD} p-4`}>
      <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
        {t("利用環境・言語・画面サイズ・入口・Pro状態（セッション数）")}
        {data.browsePassSessions > 0 && (
          <span className="ml-2 font-normal text-slate-500 dark:text-slate-400">
            {t("閲覧パス有効")} {fmtNum(data.browsePassSessions)} {t("セッション")}
          </span>
        )}
      </h3>
      {total === 0 && sortedEntries(data.langs).length === 0 ? (
        <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">{t("まだ記録がありません。")}</p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <DimBlock title={t("言語")} rec={data.langs} />
          <DimBlock title={t("端末種別")} rec={data.devices} labelFn={(k) => DEVICE_LABELS[k] ?? k} />
          <DimBlock title={t("画面サイズ")} rec={data.screens} labelFn={(k) => SCREEN_LABELS[k] ?? k} />
          <DimBlock title={t("ブラウザ")} rec={data.browsers} />
          <DimBlock title={t("OS")} rec={data.oses} />
          <DimBlock title={t("入口（参照元）")} rec={data.refs} />
          <DimBlock title={t("Pro状態")} rec={data.proStates} labelFn={(k) => PRO_LABELS[k] ?? k} />
        </div>
      )}
    </div>
  );
}

function BootSection({ data }: { data: ActivityStats["boot"] }) {
  const deferred = sortedEntries(data.deferred);
  const total = data.sessions;
  const rate = total > 0 ? Math.round((data.ok / total) * 100) : 0;
  return (
    <div className={`${CARD} p-4`}>
      <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
        {t("起動の成功率・失敗段階（ステップが間に合わず保留になったセッション）")}
      </h3>
      {total === 0 ? (
        <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">{t("まだ起動の記録がありません。")}</p>
      ) : (
        <>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi icon="rocket" label={t("起動成功")} value={`${fmtNum(data.ok)}${t("セッション")}`} sub={`${t("成功率")} ${rate}%`} />
            <Kpi icon="triangle-alert" label={t("一部失敗（保留あり）")} value={`${fmtNum(data.fail)}${t("セッション")}`} />
            <Kpi icon="timer" label={t("平均起動時間")} value={fmtShortDuration(data.avgMs)} />
            <Kpi icon="list" label={t("最初の失敗段階")} value={deferred[0] ? (BOOT_STAGE_LABELS[deferred[0][0]] ?? deferred[0][0]) : "—"} />
          </div>
          {deferred.length > 0 && (
            <div className="mt-3">
              <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{t("保留・タイムアウトした段階")}</h4>
              <BarRows
                rows={deferred.map(([k, v]) => ({ label: BOOT_STAGE_LABELS[k] ?? k, value: v, sub: t("セッション") }))}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ProxySection({ data }: { data: ActivityStats["proxy"] }) {
  const initTotal = data.initOk + data.initFail;
  const hostTotal = data.hostOk + data.hostFail;
  const legs = sortedEntries(data.legs);
  const isEmpty =
    initTotal === 0 &&
    hostTotal === 0 &&
    sortedEntries(data.endpoints).length === 0 &&
    sortedEntries(data.engines).length === 0 &&
    legs.length === 0;
  return (
    <div className={`${CARD} p-4`}>
      <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
        {t("プロキシ経路（どれで繋がったか・フォールバック・初期化時間）")}
      </h3>
      {isEmpty ? (
        <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">{t("まだプロキシの記録がありません。")}</p>
      ) : (
        <>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi icon="wifi" label={t("シェル初期化 成功/失敗")} value={`${fmtNum(data.initOk)} / ${fmtNum(data.initFail)}`} sub={`${t("平均")} ${fmtShortDuration(data.avgInitMs)}`} />
            <Kpi icon="monitor" label={t("ブラウザ側ホスト 成功/失敗")} value={`${fmtNum(data.hostOk)} / ${fmtNum(data.hostFail)}`} sub={`${t("平均")} ${fmtShortDuration(data.avgHostMs)}`} />
            <Kpi icon="repeat" label={t("再プローブ・再接続")} value={fmtNum(data.reselect)} sub={t("回")} />
            <Kpi icon="triangle-alert" label={t("経路の失敗")} value={fmtNum(data.fails)} sub={t("回")} />
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <DimBlock title={t("選ばれた経路（Wisp）")} rec={data.endpoints} labelFn={(k) => PROXY_EP_LABELS[k] ?? k} />
            <DimBlock title={t("転送エンジン")} rec={data.engines} />
            <DimBlock title={t("経路モード")} rec={data.modes} />
            <DimBlock title={t("実際の転送経路（回数）")} rec={data.legs} labelFn={(k) => PROXY_LEG_LABELS[k] ?? k} />
          </div>
        </>
      )}
    </div>
  );
}

function GateSection({ data }: { data: ActivityStats["gate"] }) {
  const failStages = sortedEntries(data.failStages);
  const isEmpty = data.ok === 0 && data.fail === 0 && data.retry === 0 && data.sessions === 0;
  return (
    <div className={`${CARD} p-4`}>
      <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
        {t("ゲート発行（PoW挑戦・トークン発行の成否と所要時間）")}
      </h3>
      {isEmpty ? (
        <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">{t("まだゲートの記録がありません。")}</p>
      ) : (
        <>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi icon="key" label={t("発行成功 / 失敗")} value={`${fmtNum(data.ok)} / ${fmtNum(data.fail)}`} />
            <Kpi icon="timer" label={t("平均所要時間")} value={fmtShortDuration(data.avgMs)} />
            <Kpi icon="refresh-cw" label={t("401 再発行")} value={fmtNum(data.retry)} sub={t("回")} />
            <Kpi icon="users" label={t("対象セッション")} value={fmtNum(data.sessions)} sub={`${t("成功")} ${fmtNum(data.okSessions)} / ${t("失敗")} ${fmtNum(data.failSessions)}`} />
          </div>
          {failStages.length > 0 && (
            <div className="mt-3">
              <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{t("失敗した段階")}</h4>
              <BarRows rows={failStages.map(([k, v]) => ({ label: k, value: v, sub: t("回") }))} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ErrorSection({ errors }: { errors: Record<string, number> }) {
  const entries = sortedEntries(errors);
  return (
    <div className={`${CARD} p-4`}>
      <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("エラー分類（自動送信されたエラーの分類別件数）")}</h3>
      {entries.length === 0 ? (
        <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">{t("まだエラーの記録がありません。")}</p>
      ) : (
        <BarRows rows={entries.map(([k, v]) => ({ label: ERROR_LABELS[k] ?? k, value: v, sub: t("件") }))} />
      )}
    </div>
  );
}

function FunnelSection({ funnels }: { funnels: ActivityStats["funnels"] }) {
  const ad = funnels.adGate;
  const sh = funnels.share;
  const se = funnels.search;
  const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");
  return (
    <div className={`${CARD} p-4`}>
      <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
        {t("共有・広告ゲート→Pro・検索のファネル")}
      </h3>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <div>
          <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{t("広告ゲート → Pro")}</h4>
          <BarRows
            rows={[
              { label: t("案内モーダル表示"), value: ad.intro, sub: t("回") },
              { label: t("ロッカーを開く"), value: ad.open, sub: `${t("回")} · ${pct(ad.open, ad.intro)}` },
              { label: t("通過（?rxpass= 受理）"), value: ad.pass, sub: `${t("回")} · ${pct(ad.pass, ad.open)}` },
              { label: t("Pro 有効化（claim）"), value: ad.claim, sub: `${t("回")} · ${pct(ad.claim, ad.pass)}` },
            ]}
          />
          {ad.invalid > 0 && (
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {t("無効な通過トークン")}: {fmtNum(ad.invalid)} {t("回")}
            </p>
          )}
        </div>
        <div>
          <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{t("共有")}</h4>
          <BarRows
            rows={[
              { label: t("共有ボタン押下"), value: sh.click, sub: t("回") },
              { label: t("共有完了"), value: sh.done, sub: `${t("回")} · ${pct(sh.done, sh.click)}` },
            ]}
          />
          <h4 className="mt-3 text-[11px] font-bold text-slate-600 dark:text-slate-300">{t("検索")}</h4>
          <BarRows
            rows={[
              { label: t("Spotlight（アプリ・機能検索）"), value: se.spotlight, sub: t("回") },
              { label: t("ブラウザ Web 検索"), value: se.web, sub: t("回") },
            ]}
          />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------- local ------------------------------- */

function LocalFallback({ local }: { local: LocalActivitySummary }) {
  const actionRows = ACTION_ORDER.map((k) => [k, local.actions[k] ?? 0] as [string, number]).filter(([, v]) => v > 0);
  const apps = sortedEntries(local.apps).slice(0, 10);
  const hosts = sortedEntries(local.hosts).slice(0, 10);
  const days = Object.entries(local.days).sort(([a], [b]) => a.localeCompare(b)).slice(-14);
  const isEmpty = local.totalActiveMs === 0 && actionRows.length === 0;
  return (
    <div className={`${CARD} p-4`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          {t("この端末のローカル集計")}
        </h3>
        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
          {t("リレー未対応のためローカルのみ")}
        </span>
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
        {t("リレーに /activity がまだ無いため、この端末・このユーザーの集計だけを表示しています。集計用のキー（イベント種別・アプリID・ホスト名・画面種別）と時間のみで、入力内容やURLのクエリは含みません。")}
      </p>
      {isEmpty ? (
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          {t("まだこの端末のアクティビティ記録はありません。")}
        </p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Kpi icon="timer" label={t("合計アクティブ時間")} value={fmtDuration(local.totalActiveMs)} />
            <Kpi
              icon="activity"
              label={t("アクション合計")}
              value={fmtNum(actionRows.reduce((s, [, v]) => s + v, 0))}
            />
            <Kpi icon="calendar-days" label={t("記録日数")} value={`${Object.keys(local.days).length}${t("日")}`} />
          </div>
          <div className="mt-3 space-y-3">
            <ExitSection data={local} />
            <OobeSection data={local} />
            <ReturnSection data={local} />
            <AppDwellSection data={local} />
            <ThemeSection data={{ themes: local.themes, themeChange: local.themeChanges }} />
            <ActionCounts actions={local.actions} />
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {apps.length > 0 && (
              <div>
                <h4 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("よく使うアプリ")}</h4>
                <MiniBars entries={apps} />
              </div>
            )}
            {hosts.length > 0 && (
              <div>
                <h4 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("よく開くサイト（ホスト名のみ）")}</h4>
                <MiniBars entries={hosts} />
              </div>
            )}
          </div>
          {days.length > 0 && (
            <div className="mt-3">
              <h4 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("日別（直近14日）")}</h4>
              <ul className="mt-1.5 space-y-1 text-[12px]">
                {days.map(([k, v]) => (
                  <li
                    key={k}
                    className="flex items-center justify-between gap-2 rounded-lg bg-black/[0.04] px-2.5 py-1 dark:bg-white/5"
                  >
                    <span className="tabular-nums text-slate-600 dark:text-slate-300">{shortDate(k)}</span>
                    <span className="tabular-nums text-slate-500 dark:text-slate-400">
                      {fmtDuration(v.activeMs)} / {fmtNum(v.actions)} {t("回")}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ------------------------------ dashboard ------------------------------ */

function Dashboard({ stats }: { stats: ActivityStats }) {
  const distributionRows: [string, number][] = [
    ["〜1分", stats.distribution.under1m],
    ["1〜3分", stats.distribution["1to3m"]],
    ["3〜10分", stats.distribution["3to10m"]],
    ["10〜30分", stats.distribution["10to30m"]],
    ["30分〜", stats.distribution.over30m],
  ];
  const days = Object.entries(stats.daily).sort(([a], [b]) => a.localeCompare(b)).slice(-14);
  const apps = sortedEntries(stats.byApp.app_open ?? {}).slice(0, 12);
  const videos = sortedEntries(stats.byApp.video_view ?? {}).slice(0, 8);
  const downloads = sortedEntries(stats.byApp.app_download ?? {}).slice(0, 8);
  const shares = sortedEntries(stats.byApp.share_click ?? {}).slice(0, 8);
  const hosts = sortedEntries(stats.byHost).slice(0, 12);
  const isEmpty = stats.sessions === 0 && stats.batches === 0;
  const actionTotal = ACTION_ORDER.reduce((s, k) => s + (stats.actions[k] ?? 0), 0);

  if (isEmpty) {
    return (
      <div className={`${CARD} p-4 text-xs text-slate-500 dark:text-slate-400`}>
        {t("まだアクティビティの集計データがありません。")}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon="users" label={t("セッション")} value={fmtNum(stats.sessions)} sub={`${fmtNum(stats.batches)} ${t("バッチ")}`} />
        <Kpi icon="timer" label={t("平均アクティブ時間")} value={fmtDuration(stats.avgActiveMs)} sub={`${t("中央値")} ${fmtDuration(stats.medianActiveMs)}`} />
        <Kpi icon="hourglass" label={t("合計アクティブ時間")} value={fmtDuration(stats.totalActiveMs)} sub={`${t("滞在合計")} ${fmtDuration(stats.totalWallMs)}`} />
        <Kpi icon="activity" label={t("アクション合計")} value={fmtNum(actionTotal)} />
      </div>

      <ExitSection data={stats} />
      <OobeSection data={stats} />
      <ReturnSection data={stats} />
      <AppDwellSection data={stats} />
      <ThemeSection data={{ themes: stats.themes, themeChange: stats.byApp?.theme_change }} />
      <ContextSection data={stats} />
      <BootSection data={stats.boot} />
      <ProxySection data={stats.proxy} />
      <GateSection data={stats.gate} />
      <FunnelSection funnels={stats.funnels} />
      <ErrorSection errors={stats.errors} />

      <div className={`${CARD} p-4`}>
        <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("滞在時間の分布（アクティブ時間・セッション単位）")}</h3>
        <ul className="mt-2 space-y-1.5">
          {distributionRows.map(([label, v]) => (
            <li key={label} className="flex items-center gap-2 text-[12px]">
              <span className="w-16 shrink-0 text-slate-600 dark:text-slate-300">{label}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-sky-500"
                  style={{ width: `${Math.max(v > 0 ? 4 : 0, Math.min(100, (v / Math.max(1, ...distributionRows.map(([, x]) => x))) * 100))}%` }}
                />
              </div>
              <span className="w-10 shrink-0 text-right tabular-nums text-slate-500 dark:text-slate-400">{fmtNum(v)}</span>
            </li>
          ))}
        </ul>
      </div>

      <ActionCounts actions={stats.actions} />

      <div className="grid gap-3 md:grid-cols-2">
        {apps.length > 0 && (
          <div className={`${CARD} p-4`}>
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("開かれたアプリ")}</h3>
            <MiniBars entries={apps} />
          </div>
        )}
        {hosts.length > 0 && (
          <div className={`${CARD} p-4`}>
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("開かれたサイト（ホスト名のみ）")}</h3>
            <MiniBars entries={hosts} />
          </div>
        )}
        {videos.length > 0 && (
          <div className={`${CARD} p-4`}>
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("動画の視聴本数")}</h3>
            <MiniBars entries={videos} />
          </div>
        )}
        {downloads.length > 0 && (
          <div className={`${CARD} p-4`}>
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("導入されたアプリ")}</h3>
            <MiniBars entries={downloads} />
          </div>
        )}
        {shares.length > 0 && (
          <div className={`${CARD} p-4`}>
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("共有の押された場所")}</h3>
            <MiniBars entries={shares} />
          </div>
        )}
      </div>

      {days.length > 0 && (
        <div className={`${CARD} p-4`}>
          <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("日別（直近14日・日本時間）")}</h3>
          <ul className="mt-2 space-y-1 text-[12px]">
            {days.map(([k, v]) => (
              <li key={k} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-black/[0.04] px-2.5 py-1 dark:bg-white/5">
                <span className="tabular-nums text-slate-600 dark:text-slate-300">{shortDate(k)}</span>
                <span className="tabular-nums text-slate-500 dark:text-slate-400">
                  {fmtNum(v.sessions)} {t("人")} / {fmtDuration(v.activeMs)} / {fmtNum(v.actions)} {t("回")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* 2026-12-30 speed-up: never wait on the relay aggregate forever. */
const STATS_TIMEOUT_MS = 25_000;

export default function ActivityPanel() {
  const dev = useDevMode();
  // Paint the last answer of this tab at once (in-memory memo in
  // lib/rx), then revalidate in the background when it is stale.
  const [state, setState] = useState<PanelState>(() => {
    const memo = getMemoActivityStats();
    return memo ? { kind: "loaded", stats: memo } : { kind: "idle" };
  });
  const [refreshing, setRefreshing] = useState(false);
  // 2026-12-30 speed-up: the local aggregate (localStorage parse + fold
  // over every day/counter) is only needed for the fallback and for
  // the collapsed "この端末のローカル集計" — compute it lazily on demand
  // instead of synchronously on every state change (it used to run on
  // idle → loading → loaded, blocking each render on the main thread).
  const [local, setLocal] = useState<LocalActivitySummary | null>(null);
  const [showLocal, setShowLocal] = useState(false);
  const ensureLocal = useCallback(() => {
    setLocal((prev) => prev ?? activityLocalSummary());
  }, []);
  const startedRef = useRef(false);

  const load = useCallback(async () => {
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
      const stats = await fetchActivityStats(ac.signal);
      setState({ kind: "loaded", stats });
    } catch (err) {
      // 2026-12-31: keep the reason (HTTP status / timeout / owner) so the
      // panel can say WHY the relay aggregate was not obtained.
      const info = classifyRelayError(err);
      setState((prev) => (prev.kind === "loaded" ? prev : { kind: "error", info }));
    } finally {
      window.clearTimeout(timer);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!dev || startedRef.current) return;
    startedRef.current = true;
    // A fresh memo (same tab, <45 s) is used as-is; otherwise refresh.
    if (state.kind === "idle" || !isStatsMemoFresh("activity")) void load();
  }, [dev, state.kind, load]);

  // 2026-12-31: the owner certificate was just issued — retry the read
  // that answered notOwner.
  const ownerCert = useOwnerCert();
  useEffect(() => {
    if (dev && ownerCert.owner && state.kind === "notOwner") void load();
  }, [dev, ownerCert.owner, state.kind, load]);

  // The local fallback is only formed when it is actually shown.
  useEffect(() => {
    if (state.kind === "error") ensureLocal();
  }, [state.kind, ensureLocal]);

  if (!dev) return null;

  return (
    <section className="mb-6">
      <div className="relative mb-3 overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-500/[0.12] via-teal-500/[0.05] to-transparent shadow-sm ring-1 ring-emerald-500/25 backdrop-blur-xl dark:from-emerald-400/[0.12] dark:ring-emerald-400/25">
        <div className="relative flex flex-wrap items-center gap-3 p-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-500/30">
            <LucideGlyph name="activity" size={21} color="#fff" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{t("解析全部入り：滞在時間・離脱・再訪・全アクション")}</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <LucideGlyph name="lock-keyhole" size={11} />
                {t("オーナー専用")}
              </span>
            </div>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {t("滞在時間・離脱箇所・再訪間隔・アプリ別滞在・全アクションを集計します。個人情報・入力内容・URLのクエリ・ファイル名は送りません。")}
            </p>
          </div>
          {state.kind === "loaded" && (
            <button type="button" className={BTN_GHOST} onClick={() => void load()} disabled={refreshing}>
              <LucideGlyph name="refresh-cw" size={13} className={refreshing ? "animate-spin" : ""} />
              {refreshing ? t("更新中…") : t("更新")}
            </button>
          )}
        </div>
      </div>

      {state.kind === "idle" || state.kind === "loading" ? (
        <div className={`${CARD} p-4`}>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <LucideGlyph name="refresh-cw" size={14} className="animate-spin" />
            {t("読み込んでいます…")}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-black/[0.05] dark:bg-white/[0.05]" />
            ))}
          </div>
        </div>
      ) : state.kind === "notOwner" ? (
        <div className={`${CARD} flex flex-col items-center p-4 text-center text-xs text-slate-500 dark:text-slate-400`}>
          <p>{t("オーナーとして有効化した端末でのみ表示できます。")}</p>
          <OwnerActivationCard variant="compact" onActivated={() => void load()} />
        </div>
      ) : state.kind === "error" ? (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-[12px] text-amber-700 ring-1 ring-amber-500/20 dark:text-amber-300">
            <LucideGlyph name="triangle-alert" size={14} />
            {t(
              `${relayErrorHeadline(state.info ?? { code: "unknown" })} この端末のローカル集計を表示しています。`,
            )}
            <button type="button" className={`${BTN_GHOST} ml-auto h-7 px-2`} onClick={() => void load()}>
              {t("再試行")}
            </button>
          </div>
          {local ? (
            <LocalFallback local={local} />
          ) : (
            <div className={`${CARD} p-4 text-xs text-slate-500 dark:text-slate-400`}>{t("読み込んでいます…")}</div>
          )}
        </>
      ) : (
        <>
          <Dashboard stats={state.stats} />
          <details
            className="mt-3"
            onToggle={(e) => {
              // Lazy: the local aggregate is built only when opened.
              if ((e.currentTarget as HTMLDetailsElement).open) {
                setShowLocal(true);
                ensureLocal();
              }
            }}
          >
            <summary className="cursor-pointer text-[11px] text-slate-500 dark:text-slate-400">
              {t("この端末のローカル集計も見る")}
            </summary>
            <div className="mt-2">{showLocal && local ? <LocalFallback local={local} /> : null}</div>
          </details>
        </>
      )}
    </section>
  );
}
