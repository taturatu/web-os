import { useMemo, useState } from "react";
import { GENRES, GENRE_GROUPS, type Genre } from "../lib/genres";

import { t } from "../lib/i18n";
/**
 * Shared genre grid for the Instagram / TikTok preference pickers
 * (50 genres, grouped, with a filter box — the flat 12-chip grid
 * did not scale). Controlled: the host app owns the selection and
 * the surrounding scaffold (title, description, footer buttons),
 * which keeps each app's existing picker flow intact.
 *
 * variant "ig": neutral light/dark styling, gradient selected chip.
 * variant "tt": always-dark slate styling, rose selected chip.
 */
export function GenreGrid({
  value,
  onChange,
  variant,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  variant: "ig" | "tt";
}) {
  const [q, setQ] = useState("");
  const toggle = (name: string) =>
    onChange(
      value.includes(name)
        ? value.filter((c) => c !== name)
        : [...value, name],
    );

  const query = q.trim().toLowerCase();
  const matches = (g: Genre) =>
    !query ||
    g.name.toLowerCase().includes(query) ||
    t(g.name).toLowerCase().includes(query) ||
    g.ig.some((k) => k.toLowerCase().includes(query)) ||
    g.tt.some((k) => k.toLowerCase().includes(query));
  const visible = useMemo(() => GENRES.filter(matches), [query]); // eslint-disable-line react-hooks/exhaustive-deps
  const anyVisible = visible.length > 0;

  const inputCls =
    variant === "ig"
      ? "w-full rounded-lg border border-neutral-300 bg-transparent px-3 py-2 text-sm text-neutral-800 outline-none placeholder:text-neutral-500 focus:border-pink-500 dark:border-neutral-700 dark:text-neutral-100"
      : "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-rose-500";
  const groupCls =
    variant === "ig"
      ? "text-xs font-bold tracking-wide text-neutral-500 dark:text-neutral-400"
      : "text-xs font-bold tracking-wide text-slate-400";
  const chip = (on: boolean) =>
    variant === "ig"
      ? `rounded-full border px-4 py-2 text-sm font-medium transition ${
          on
            ? "border-transparent bg-gradient-to-tr from-amber-500 via-pink-600 to-purple-600 text-white"
            : "border-neutral-300 text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300"
        }`
      : `rounded-full px-3.5 py-2 text-sm font-semibold transition ${
          on
            ? "bg-rose-600 text-white"
            : "bg-slate-800 text-slate-300 hover:bg-slate-700"
        }`;
  const countCls =
    variant === "ig"
      ? "text-xs text-neutral-500 dark:text-neutral-400"
      : "text-xs text-slate-400";
  const emptyCls =
    variant === "ig"
      ? "py-4 text-sm text-neutral-500 dark:text-neutral-400"
      : "py-4 text-sm text-slate-400";

  return (
    <div className="w-full">
      <div className="flex items-center gap-3">
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            // 他のシェル検索入力（Taskbar 検索は Escape でクリア、
            // StartMenu / Spotlight は Escape で閉じる）と揃える:
            // この絞り込み欄だけキー操作が無く Escape が効かなかった
            // （2026-12-13）。埋め込み欄なので閉じずにクリアする。
            if (e.key === "Escape") setQ("");
          }}
          placeholder={t("ジャンルを絞り込む（例：ゲーム、猫、PC）")}
          aria-label={t("ジャンルを絞り込む")}
          className={inputCls}
        />
        <span className={`${countCls} shrink-0`} aria-live="polite">
          {value.length}{t("件選択中")}</span>
      </div>
      {!anyVisible && (
        <p className={emptyCls}>「{q}{t("」に合うジャンルがありません。")}</p>
      )}
      {GENRE_GROUPS.map((group) => {
        const items = visible.filter((g) => g.group === group);
        if (items.length === 0) return null;
        return (
          <div key={group} className="mt-5">
            <div className={groupCls}>{t(group)}</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {items.map((g) => {
                const on = value.includes(g.name);
                return (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(g.name)}
                    className={chip(on)}
                  >
                    {t(g.name)}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
