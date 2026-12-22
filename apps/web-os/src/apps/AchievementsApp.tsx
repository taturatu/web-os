import { useMemo, useState } from "react";
import { ACHIEVEMENTS, useAchievements } from "../lib/achievements";
import { useUsageStats } from "../lib/usageStats";
import { formatBytes } from "../lib/storagePersist";
import { t } from "../lib/i18n";
import { NamedIcon } from "../components/AppIcon";

type Filter = "all" | "unlocked" | "locked";
type Sort = "default" | "unlocked-first" | "recent";

/**
 * 実績 (achievements) app: the trophy collection unlocked by
 * exploring Web OS (lib/achievements). Unlocked trophies are lit;
 * locked ones show their condition as a hint. Deliberately simple
 * — the fun is in stumbling onto them, so nothing here nags.
 * The header shows the completion rate / remaining count / most
 * recent unlock, and the list can be filtered by unlock state and
 * re-sorted (unlocked first, or most recently unlocked first).
 */
/**
 * Usage record (2026-12-18, C-3): the habit layer next to the
 * trophies — consecutive-day streak, boot totals and how the
 * stored data grows day by day (lib/usageStats).
 */
function UsageRecord() {
  const stats = useUsageStats();
  const days = useMemo(
    () =>
      Object.entries(stats.days)
        .sort((a, b) => (a[0] < b[0] ? 1 : -1))
        .slice(0, 7),
    [stats.days],
  );
  const todayBytes = days[0]?.[1].bytes ?? 0;
  return (
    <section className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
      <h2 className="text-sm font-bold">{t("利用の記録")}</h2>
      <div className="mt-2 flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <p className="text-3xl font-semibold tabular-nums leading-none">
            {stats.currentStreak}
            <span className="ml-1 text-sm font-normal text-slate-500 dark:text-slate-400">{t("日連続")}</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{t("最長")} {stats.longestStreak} {t("日")}</p>
        </div>
        <div>
          <p className="text-xl font-semibold tabular-nums leading-none">{stats.totalBoots}</p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{t("累計の起動回数")}</p>
        </div>
        <div>
          <p className="text-xl font-semibold tabular-nums leading-none">{formatBytes(todayBytes)}</p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{t("保存データの量")}</p>
        </div>
      </div>
      {days.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-slate-500 dark:text-slate-400">
          {days.map(([date, d]) => (
            <li key={date} className="flex justify-between gap-3 tabular-nums">
              <span>{date}</span>
              <span>
                {t("起動")} {d.boots} {t("回")} ・ {formatBytes(d.bytes)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function AchievementsApp() {
  const state = useAchievements();
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("default");

  const unlockedCount = ACHIEVEMENTS.filter((a) => state.unlocked[a.id]).length;
  const lockedCount = ACHIEVEMENTS.length - unlockedCount;
  const percent = ACHIEVEMENTS.length
    ? Math.round((unlockedCount / ACHIEVEMENTS.length) * 100)
    : 0;

  const latest = useMemo(() => {
    let best: { id: string; at: number } | null = null;
    for (const [id, at] of Object.entries(state.unlocked)) {
      if (!best || at > best.at) best = { id, at };
    }
    if (!best) return null;
    const def = ACHIEVEMENTS.find((a) => a.id === best!.id);
    return def ? { def, at: best.at } : null;
  }, [state.unlocked]);

  const visible = useMemo(() => {
    const list = ACHIEVEMENTS.filter((a) => {
      const at = state.unlocked[a.id];
      if (filter === "unlocked") return !!at;
      if (filter === "locked") return !at;
      return true;
    });
    if (sort === "unlocked-first") {
      return [...list].sort(
        (x, y) =>
          Number(!!state.unlocked[y.id]) - Number(!!state.unlocked[x.id]),
      );
    }
    if (sort === "recent") {
      return [...list].sort(
        (x, y) => (state.unlocked[y.id] ?? 0) - (state.unlocked[x.id] ?? 0),
      );
    }
    return list;
  }, [filter, sort, state.unlocked]);

  const filterTabs: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: t("すべて"), count: ACHIEVEMENTS.length },
    { key: "unlocked", label: t("解除済み"), count: unlockedCount },
    { key: "locked", label: t("未解除"), count: lockedCount },
  ];

  return (
    <div className="flex h-full flex-col bg-slate-100 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <h1 className="text-base font-bold">{t("🏆 実績")}</h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {t("解除済み")} {unlockedCount} / {ACHIEVEMENTS.length}
          {" — "}
          {t("Web OS をいろいろ触っていると、知らないうちに集まっていきます。")}
        </p>
        <div className="mt-2 flex items-center gap-2">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-amber-400 transition-all"
              style={{ width: `${(unlockedCount / ACHIEVEMENTS.length) * 100}%` }}
            />
          </div>
          <span className="text-xs font-bold tabular-nums">{percent}%</span>
        </div>
        <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          {lockedCount > 0
            ? `${t("コンプリートまで")} ${t("あと")} ${lockedCount} ${t("個")}`
            : t("全実績コンプリート！")}
          {latest && (
            <>
              {" ・ "}
              {t("最近の解除")}: <NamedIcon name={latest.def.icon} size={12} /> {t(latest.def.title)}（
              {new Date(latest.at).toLocaleDateString()}）
            </>
          )}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded-full ring-1 ring-slate-300 dark:ring-slate-700">
            {filterTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                aria-pressed={filter === tab.key}
                className={`px-3 py-1 text-xs ${
                  filter === tab.key
                    ? "bg-amber-400 font-bold text-slate-900"
                    : "bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                {tab.label} {tab.count}
              </button>
            ))}
          </div>
          <label className="ml-auto flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
            {t("並び替え")}
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              className="rounded-md bg-white px-2 py-1 text-xs text-slate-700 ring-1 ring-slate-300 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700"
            >
              <option value="default">{t("標準")}</option>
              <option value="unlocked-first">{t("解除済みを先に")}</option>
              <option value="recent">{t("最近解除した順")}</option>
            </select>
          </label>
        </div>
      </header>
      <UsageRecord />
      {visible.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-slate-500 dark:text-slate-400">
          {filter === "unlocked"
            ? t("まだ解除済みの実績がありません。Web OS をいろいろ触ってみてください。")
            : t("未解除の実績はありません。全実績コンプリート！")}
        </div>
      ) : (
        <div className="grid flex-1 grid-cols-2 gap-3 overflow-y-auto p-4 sm:grid-cols-3">
          {visible.map((a) => {
            const at = state.unlocked[a.id];
            return (
              <div
                key={a.id}
                className={`flex flex-col items-center rounded-2xl p-4 text-center ring-1 ${
                  at
                    ? "bg-amber-50 ring-amber-300 dark:bg-amber-950/40 dark:ring-amber-500/40"
                    : "bg-white opacity-60 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"
                }`}
              >
                <NamedIcon name={a.icon} size={36} className={at ? "" : "grayscale"} />
                <p className="mt-2 text-sm font-bold">{t(a.title)}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {t(a.desc)}
                </p>
                <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">
                  {at
                    ? new Date(at).toLocaleDateString()
                    : t("未解除")}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
