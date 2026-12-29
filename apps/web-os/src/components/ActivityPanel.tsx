import { useCallback, useEffect, useMemo, useState } from "react";
import { LucideGlyph } from "./AppIcon";
import { useDevMode } from "../lib/devMode";
import {
  ensureRx,
  fetchActivityStats,
  isRxOwner,
  type ActivityStats,
} from "../lib/rx";
import {
  activityLocalSummary,
  type ActivityType,
  type LocalActivitySummary,
} from "../lib/activityAnalytics";
import { t } from "../lib/i18n";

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
 * Privacy: the relay data holds only anonymous session ids, dwell
 * numbers, app ids, hostnames and action counts — no IP, no text.
 */

type PanelState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "notOwner" }
  | { kind: "error" }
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
};

const ACTION_ORDER: ActivityType[] = [
  "app_open",
  "url_open",
  "app_download",
  "video_view",
  "share_click",
];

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

function shortDate(key: string): string {
  const m = key.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[2]}/${m[3]}` : key;
}

function sortedEntries(rec: Record<string, number>): [string, number][] {
  return Object.entries(rec)
    .filter(([, v]) => typeof v === "number" && Number.isFinite(v) && v > 0)
    .sort((a, b) => b[1] - a[1]);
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

function MiniBars({ entries }: { entries: [string, number][] }) {
  const max = Math.max(1, ...entries.map(([, v]) => v));
  return (
    <ul className="mt-2 space-y-1.5">
      {entries.map(([k, v]) => (
        <li key={k} className="text-[12px]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate font-medium text-slate-700 dark:text-slate-200">{k}</span>
            <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">{fmtNum(v)}</span>
          </div>
          <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 to-indigo-500"
              style={{ width: `${Math.max(4, Math.min(100, (v / max) * 100))}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function LocalFallback({ local }: { local: LocalActivitySummary }) {
  const actionRows = ACTION_ORDER.map((k) => [k, local.actions[k] ?? 0] as [string, number])
    .filter(([, v]) => v > 0);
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
        {t("リレーに /activity がまだ無いため、この端末・このユーザーの集計だけを表示しています。集計用のキー（イベント種別・アプリID・ホスト名）と時間のみで、入力内容やURLのクエリは含みません。")}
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
          {actionRows.length > 0 && (
            <div className="mt-3">
              <h4 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("アクション別")}</h4>
              <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {actionRows.map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-black/[0.04] px-2.5 py-1.5 text-[12px] dark:bg-white/5">
                    <span className="text-slate-500 dark:text-slate-400">{t(ACTION_LABELS[k] ?? k)}</span>
                    <span className="ml-2 font-bold tabular-nums text-slate-800 dark:text-slate-100">{fmtNum(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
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

function Dashboard({ stats }: { stats: ActivityStats }) {
  const distributionRows: [string, number][] = [
    ["〜1分", stats.distribution.under1m],
    ["1〜3分", stats.distribution["1to3m"]],
    ["3〜10分", stats.distribution["3to10m"]],
    ["10〜30分", stats.distribution["10to30m"]],
    ["30分〜", stats.distribution.over30m],
  ];
  const distMax = Math.max(1, ...distributionRows.map(([, v]) => v));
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

      <div className={`${CARD} p-4`}>
        <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("滞在時間の分布（アクティブ時間・セッション単位）")}</h3>
        <ul className="mt-2 space-y-1.5">
          {distributionRows.map(([label, v]) => (
            <li key={label} className="flex items-center gap-2 text-[12px]">
              <span className="w-16 shrink-0 text-slate-600 dark:text-slate-300">{label}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-sky-500"
                  style={{ width: `${Math.max(v > 0 ? 4 : 0, Math.min(100, (v / distMax) * 100))}%` }}
                />
              </div>
              <span className="w-10 shrink-0 text-right tabular-nums text-slate-500 dark:text-slate-400">{fmtNum(v)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className={`${CARD} p-4`}>
        <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("アクション別カウント")}</h3>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {ACTION_ORDER.map((k) => (
            <div key={k} className="rounded-xl bg-black/[0.04] px-2.5 py-2 text-[12px] dark:bg-white/5">
              <div className="text-slate-500 dark:text-slate-400">{t(ACTION_LABELS[k] ?? k)}</div>
              <div className="mt-0.5 text-base font-bold tabular-nums text-slate-900 dark:text-white">
                {fmtNum(stats.actions[k] ?? 0)}
              </div>
            </div>
          ))}
        </div>
      </div>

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

export default function ActivityPanel() {
  const dev = useDevMode();
  const [state, setState] = useState<PanelState>({ kind: "idle" });
  const [refreshing, setRefreshing] = useState(false);
  const local = useMemo(() => activityLocalSummary(), [state.kind]);

  const load = useCallback(async () => {
    setRefreshing(true);
    setState((prev) => (prev.kind === "loaded" ? prev : { kind: "loading" }));
    await ensureRx();
    if (!isRxOwner()) {
      setState({ kind: "notOwner" });
      setRefreshing(false);
      return;
    }
    try {
      const stats = await fetchActivityStats();
      setState({ kind: "loaded", stats });
    } catch {
      setState((prev) => (prev.kind === "loaded" ? prev : { kind: "error" }));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (dev && state.kind === "idle") void load();
  }, [dev, state.kind, load]);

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
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{t("滞在時間・アクション解析")}</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <LucideGlyph name="lock-keyhole" size={11} />
                {t("オーナー専用")}
              </span>
            </div>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {t("何分滞在したか（アクティブ時間）と、どんなアクションを起こしたかを集計します。個人情報・入力内容・URLのクエリは送りません。")}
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
        <div className={`${CARD} p-4 text-xs text-slate-500 dark:text-slate-400`}>{t("読み込んでいます…")}</div>
      ) : state.kind === "notOwner" ? (
        <div className={`${CARD} p-4 text-xs text-slate-500 dark:text-slate-400`}>
          {t("オーナーとして有効化した端末でのみ表示できます。")}
        </div>
      ) : state.kind === "error" ? (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-[12px] text-amber-700 ring-1 ring-amber-500/20 dark:text-amber-300">
            <LucideGlyph name="triangle-alert" size={14} />
            {t("リレーの集計を取得できませんでした（未対応の可能性）。この端末のローカル集計を表示しています。")}
            <button type="button" className={`${BTN_GHOST} ml-auto h-7 px-2`} onClick={() => void load()}>
              {t("再試行")}
            </button>
          </div>
          <LocalFallback local={local} />
        </>
      ) : (
        <>
          <Dashboard stats={state.stats} />
          <details className="mt-3">
            <summary className="cursor-pointer text-[11px] text-slate-500 dark:text-slate-400">
              {t("この端末のローカル集計も見る")}
            </summary>
            <div className="mt-2">
              <LocalFallback local={local} />
            </div>
          </details>
        </>
      )}
    </section>
  );
}

