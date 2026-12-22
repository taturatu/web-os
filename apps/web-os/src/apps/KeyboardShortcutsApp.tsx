import { useMemo, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { t } from "../lib/i18n";
import { useChromebookMode } from "../lib/chromebookMode";
import { formatCombo, useHotkeys } from "../lib/hotkeys";
import { useRoutines } from "../lib/routines";
import { appById, appTitle } from "./registry";

/**
 * Keyboard shortcuts (Chromebook mode, 2026-12-02): a read-only
 * reference of the main ChromeOS keyboard shortcuts, grouped by
 * category with a text filter, category chips, a result count and
 * a per-row copy button. Display only — no state is stored.
 */

interface Shortcut {
  keys: string;
  action: string;
}

const GROUPS: { title: string; items: Shortcut[] }[] = [
  {
    title: "Web OS の操作",
    items: [
      { keys: "Ctrl + K / Alt + Space", action: "Spotlight（アプリ検索）を開く" },
      { keys: "Alt + V", action: "クリップボード履歴パネルを開く" },
      { keys: "Ctrl + Alt + L", action: "画面をすぐにロックする" },
      { keys: "Esc を3回（0.9秒以内）", action: "パニックロック（画面をロックする）" },
      { keys: "Ctrl + Alt + ← / →", action: "仮想デスクトップを切り替える（一部テーマを除く）" },
      { keys: "Ctrl + Shift + T", action: "ブラウザで閉じたタブを開き直す" },
    ],
  },
  {
    title: "よく使う操作",
    items: [
      { keys: "Ctrl + Shift + Q（2回）", action: "ログアウトする" },
      { keys: "Ctrl + D", action: "ページをブックマークする" },
      { keys: "Ctrl + F", action: "ページ内を検索する" },
      { keys: "Ctrl + P", action: "ページを印刷する" },
      { keys: "Ctrl + S", action: "ページを保存する" },
      { keys: "Ctrl + Z / Ctrl + Shift + Z", action: "元に戻す／やり直す" },
      { keys: "Ctrl + A", action: "すべて選択する" },
      { keys: "検索キー + L", action: "画面をロックする" },
    ],
  },
  {
    title: "ウィンドウとタブ",
    items: [
      { keys: "Ctrl + N", action: "新しいウィンドウを開く" },
      { keys: "Ctrl + T", action: "新しいタブを開く" },
      { keys: "Ctrl + W", action: "現在のタブを閉じる" },
      { keys: "Ctrl + Shift + T", action: "閉じたタブをもう一度開く" },
      { keys: "Ctrl + Tab / Ctrl + Shift + Tab", action: "次の／前のタブへ移動する" },
      { keys: "Alt + Tab", action: "開いているウィンドウを切り替える" },
      { keys: "Alt + [ / Alt + ]", action: "ウィンドウを左／右にドッキングする" },
      { keys: "Alt + =", action: "ウィンドウを最大化する" },
      { keys: "Alt + -", action: "ウィンドウを最小化する" },
      { keys: "検索キー + ↑ / ↓", action: "ページの先頭／末尾へスクロールする" },
    ],
  },
  {
    title: "スクリーンショットと表示",
    items: [
      { keys: "Ctrl + F5", action: "画面全体のスクリーンショットを撮る" },
      { keys: "Ctrl + Shift + F5", action: "範囲を選んでスクリーンショットを撮る" },
      { keys: "Ctrl + + / Ctrl + - / Ctrl + 0", action: "拡大／縮小／表示倍率をリセットする" },
      { keys: "Ctrl + Shift + 0", action: "画面の解像度をリセットする" },
      { keys: "Shift + Alt + M", action: "ファイルアプリを開く" },
    ],
  },
  {
    title: "システムとランチャー",
    items: [
      { keys: "検索キー", action: "ランチャーを開く（アプリやファイルを検索）" },
      { keys: "Shift + Esc", action: "タスクマネージャを開く" },
      { keys: "Alt + 1〜8", action: "シェルフのアプリを起動する" },
      { keys: "Alt + Shift + S", action: "ステータス領域（クイック設定）を開く" },
      { keys: "Alt + Shift + N", action: "通知を表示する" },
      { keys: "Ctrl + Shift + /", action: "キーボードショートカットの一覧を開く" },
    ],
  },
  {
    title: "テキスト編集",
    items: [
      { keys: "Ctrl + ← / →", action: "単語ごとにカーソルを移動する" },
      { keys: "Ctrl + Backspace", action: "前の単語を削除する" },
      { keys: "検索キー + Backspace", action: "Deleteキーとして使う（前方を削除）" },
      { keys: "Caps Lock", action: "検索キー + Alt で切り替える" },
      { keys: "Ctrl + Shift + V", action: "書式なしで貼り付ける" },
    ],
  },
];

export default function KeyboardShortcutsApp() {
  const cb = useChromebookMode();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // B-4: the user's own bindings (lib/hotkeys, edited in
  // Settings) lead the list as their own group.
  const bindings = useHotkeys();
  const routines = useRoutines();
  const allGroups = useMemo(() => {
    const custom: { title: string; items: Shortcut[] } = {
      title: "カスタム割り当て",
      items: bindings.map((b) => {
        const act = b.action;
        return {
          keys: formatCombo(b.combo),
          action:
            act.type === "app"
              ? appTitle(appById(act.appId))
              : (routines.find((r) => r.id === act.routineId)?.name ?? act.routineId),
        };
      }),
    };
    return custom.items.length > 0 ? [custom, ...GROUPS] : GROUPS;
  }, [bindings, routines]);
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = category ? allGroups.filter((g) => g.title === category) : allGroups;
    if (!q) return base;
    return base.map((g) => ({
      ...g,
      items: g.items.filter(
        (s) => s.keys.toLowerCase().includes(q) || s.action.includes(query.trim()),
      ),
    })).filter((g) => g.items.length > 0);
  }, [query, category, allGroups]);
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const allTotal = allGroups.reduce((n, g) => n + g.items.length, 0);

  const copyShortcut = async (s: Shortcut) => {
    const text = `${s.keys}: ${s.action}`;
    const id = s.keys + s.action;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch { /* ignore */ }
      document.body.removeChild(ta);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
  };

  return (
    <div className={cb ? "flex h-full flex-col bg-[#f8f9fa] text-[#202124]" : "flex h-full flex-col bg-slate-950 text-slate-800 dark:text-slate-100"}>
      <div className={cb ? "border-b border-[#dadce0] bg-white px-5 pb-4 pt-5" : "border-b border-white/10 px-4 pb-3 pt-4"}>
        <h1 className="flex items-center gap-2 text-lg font-semibold">
          <LucideGlyph name="keyboard" size={15} /> {t("キーボードショートカット")}
        </h1>
        <p className={cb ? "mt-1 text-xs text-[#5f6368]" : "mt-1 text-xs text-slate-500 dark:text-slate-400"}>
          {t("ChromeOS の主なキーボードショートカットの一覧です。検索キーは Chromebook の左端にある 🔍 のキーです。")}
        </p>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("ショートカットを検索…")}
          aria-label={t("ショートカットを検索")}
          className={cb ? "mt-3 w-full rounded-full bg-[#f0f4f9] px-4 py-2.5 text-sm text-[#202124] outline-none ring-1 ring-[#dadce0] placeholder:text-[#80868b] focus:bg-white focus:ring-2 focus:ring-[#1a73e8]" : "mt-3 w-full rounded-full bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2"}
        />
        <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label={t("カテゴリで絞り込む")}>
          <button
            type="button"
            onClick={() => setCategory(null)}
            aria-pressed={category === null}
            className={cb
              ? `rounded-full px-3 py-1 text-xs font-medium ring-1 transition ${category === null ? "bg-[#1a73e8] text-white ring-[#1a73e8]" : "bg-white text-[#202124] ring-[#dadce0] hover:bg-[#f0f4f9]"}`
              : `rounded-full px-3 py-1 text-xs font-medium ring-1 transition ${category === null ? "bg-sky-600 text-white ring-sky-600" : "bg-white/[0.06] text-slate-200 ring-white/10 hover:bg-white/10"}`}
          >
            {t("すべて")}
          </button>
          {allGroups.map((g) => (
            <button
              key={g.title}
              type="button"
              onClick={() => setCategory((cur) => (cur === g.title ? null : g.title))}
              aria-pressed={category === g.title}
              className={cb
                ? `rounded-full px-3 py-1 text-xs font-medium ring-1 transition ${category === g.title ? "bg-[#1a73e8] text-white ring-[#1a73e8]" : "bg-white text-[#202124] ring-[#dadce0] hover:bg-[#f0f4f9]"}`
                : `rounded-full px-3 py-1 text-xs font-medium ring-1 transition ${category === g.title ? "bg-sky-600 text-white ring-sky-600" : "bg-white/[0.06] text-slate-200 ring-white/10 hover:bg-white/10"}`}
            >
              {t(g.title)}
            </button>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <span className={cb ? "text-xs text-[#5f6368]" : "text-xs text-slate-500 dark:text-slate-400"} aria-live="polite">
            {total} / {allTotal} {t("件")}
          </span>
          {(query || category) && (
            <button
              type="button"
              onClick={() => { setQuery(""); setCategory(null); }}
              className={cb ? "text-xs font-medium text-[#1a73e8] hover:underline" : "text-xs font-medium text-sky-400 hover:underline"}
            >
              {t("絞り込みをクリア")}
            </button>
          )}
        </div>
      </div>
      <div className={cb ? "min-h-0 flex-1 overflow-y-auto px-5 py-4" : "min-h-0 flex-1 overflow-y-auto px-4 py-3"}>
        {groups.map((g) => (
          <section key={g.title} className="mb-5 last:mb-1">
            <h2 className={cb ? "mb-2 px-0.5 text-sm font-semibold text-[#1a73e8]" : "mb-2 px-0.5 text-sm font-semibold text-slate-700 dark:text-slate-200"}>{t(g.title)}</h2>
            <ul className="flex flex-col gap-1.5">
              {g.items.map((s) => (
                <li
                  key={s.keys + s.action}
                  className={cb ? "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-white px-3 py-2.5 shadow-sm ring-1 ring-[#dadce0]" : "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-white/[0.04] px-3 py-2 ring-1 ring-white/5"}
                >
                  <span className={cb ? "shrink-0 rounded-lg bg-[#f0f4f9] px-2.5 py-1 font-mono text-xs font-medium text-[#202124] ring-1 ring-[#dadce0]" : "shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 font-mono text-xs font-medium text-sky-200 ring-1 ring-white/10"}>
                    {s.keys}
                  </span>
                  <span className={cb ? "flex-1 text-sm text-[#202124]" : "flex-1 text-sm text-slate-700 dark:text-slate-200"}>{t(s.action)}</span>
                  <button
                    type="button"
                    onClick={() => void copyShortcut(s)}
                    aria-label={`${t("コピー")}: ${s.keys}`}
                    title={t("コピー")}
                    className={cb ? "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium text-[#1a73e8] ring-1 ring-[#dadce0] hover:bg-[#f0f4f9]" : "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium text-sky-300 ring-1 ring-white/10 hover:bg-white/10"}
                  >
                    {copiedId === s.keys + s.action ? t("コピー済み") : t("コピー")}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {total === 0 && (
          <p className={cb ? "px-4 py-8 text-center text-sm text-[#80868b]" : "px-4 py-8 text-center text-sm text-slate-500"}>
            {t("該当するショートカットがありません")}
          </p>
        )}
      </div>
    </div>
  );
}
