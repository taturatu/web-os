import { useMemo, useRef, useState, type ReactNode } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { mergeWhatsNewByRelease, useAppUpdates, type WhatsNewEntry } from "../lib/appUpdates";
import { useWindowManager } from "../wm/WindowManager";
import type { WhatsNew } from "./whatsnew";

import { t } from "../lib/i18n";
import { I18nText } from "../components/I18nText";
type WindowManagerApi = ReturnType<typeof useWindowManager>;

/**
 * What's New — the post-update showcase window (2026-11-26).
 *
 * Replaces "easy to miss" as the primary surface for release notes:
 * when a silently-applied build lands, the shell auto-opens this
 * window once per build (lib/appUpdates checkLandedWhatsNew). It is
 * a showcase of an update that has ALREADY applied — never a reload
 * prompt. The App Store keeps its compact 「新機能」 section and can
 * reopen this window any time via the 大きく開く button.
 *
 * Content comes from the manifest history kept on the device (the
 * last few builds), newest first. Undismissed entries carry a NEW
 * badge; the 閉じる button dismisses them (the store section then
 * folds them away too) and closes the window.
 *
 * B10 redesign: a light/dark adaptive layout with a sticky toolbar
 * (search / filters / sort / text size), summary stat cards,
 * collapsible release cards, per-note bookmarks and copy, per-release
 * dismiss, and a plain-text export of everything shown.
 * Bookmarks live under a NEW key (webos.whatsnew.bookmarks.v1) so the
 * existing dismissal bookkeeping in lib/appUpdates is untouched.
 */

export function openWhatsNewWindow(wm: WindowManagerApi): void {
  const existing = [...wm.windows].reverse().find((w) => w.appId === "whatsnew");
  if (existing) {
    wm.focusWindow(existing.id);
    return;
  }
  wm.openWindow("whatsnew", t("新機能紹介"), "sparkles");
}

const BOOKMARKS_KEY = "webos.whatsnew.bookmarks.v1";
const PREFS_KEY = "webos.whatsnew.prefs.v1";

function noteKey(release: string, note: string): string {
  return `${release}\n${note}`;
}

function loadBookmarks(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(BOOKMARKS_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

interface WnPrefs {
  largeText?: boolean;
  oldestFirst?: boolean;
}

/** Wrap case-insensitive matches of `q` in the displayed text with <mark>. */
function highlight(text: string, q: string): ReactNode {
  const needle = q.trim().toLowerCase();
  if (!needle) return text;
  const lower = text.toLowerCase();
  const parts: ReactNode[] = [];
  let from = 0;
  let hit = lower.indexOf(needle, from);
  if (hit < 0) return text;
  let k = 0;
  while (hit >= 0) {
    if (hit > from) parts.push(text.slice(from, hit));
    parts.push(
      <mark key={k++} className="rounded bg-amber-300 px-0.5 text-inherit dark:bg-amber-500/60">
        {text.slice(hit, hit + needle.length)}
      </mark>,
    );
    from = hit + needle.length;
    hit = lower.indexOf(needle, from);
  }
  if (from < text.length) parts.push(text.slice(from));
  return parts;
}

function loadPrefs(): WnPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as unknown;
    return raw && typeof raw === "object" ? (raw as WnPrefs) : {};
  } catch {
    return {};
  }
}

export default function WhatsNewApp() {
  const wm = useWindowManager();
  const updates = useAppUpdates();

  const [query, setQuery] = useState("");
  const [onlyNew, setOnlyNew] = useState(false);
  const [onlyBookmarks, setOnlyBookmarks] = useState(false);
  const [bookmarks, setBookmarks] = useState<string[]>(() => loadBookmarks());
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [prefs, setPrefs] = useState<WnPrefs>(() => loadPrefs());
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const rawEntries: WhatsNewEntry[] = [];
  for (const m of updates.history) {
    if (m.whatsnew) rawEntries.push({ buildId: m.buildId, ...(m.whatsnew as WhatsNew) });
  }
  // Same-day builds share a release label and largely repeat each
  // other's notes — merge them so one update never shows twice.
  const merged = mergeWhatsNewByRelease(rawEntries);
  const pendingIds = new Set(
    updates.whatsNew.flatMap((w) => w.buildIds ?? [w.buildId]),
  );
  const isNew = (wn: WhatsNewEntry) =>
    (wn.buildIds ?? [wn.buildId]).some((id) => pendingIds.has(id));

  const totalNotes = merged.reduce((a, w) => a + w.notes.length, 0);
  const newCount = merged.filter(isNew).length;
  const bookmarkSet = useMemo(() => new Set(bookmarks), [bookmarks]);

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = merged.map((wn) => ({
      ...wn,
      notes: wn.notes.filter((note) => {
        if (q && !note.toLowerCase().includes(q) && !wn.release.toLowerCase().includes(q)) return false;
        if (onlyBookmarks && !bookmarkSet.has(noteKey(wn.release, note))) return false;
        return true;
      }),
    }));
    list = list.filter((wn) => wn.notes.length > 0);
    if (onlyNew) list = list.filter(isNew);
    if (prefs.oldestFirst) list = [...list].reverse();
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merged, query, onlyNew, onlyBookmarks, bookmarkSet, prefs.oldestFirst, updates.whatsNew]);

  const savePrefs = (next: WnPrefs) => {
    setPrefs(next);
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch { /* ignore */ }
  };

  const toggleBookmark = (release: string, note: string) => {
    const key = noteKey(release, note);
    const next = bookmarkSet.has(key)
      ? bookmarks.filter((b) => b !== key)
      : [...bookmarks, key];
    setBookmarks(next);
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
    } catch { /* ignore */ }
  };

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2500);
  };

  const copyText = async (text: string, key?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      if (key) {
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey(null), 1500);
      }
      flash(t("コピーしました"));
    } catch {
      flash(t("コピーに失敗しました"));
    }
  };

  const exportText = () => {
    const lines: string[] = [];
    for (const wn of entries) {
      lines.push(`== ${wn.release} ==`);
      for (const note of wn.notes) lines.push(`- ${note}`);
      lines.push("");
    }
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "whatsnew.txt";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    flash(t("テキストで書き出しました"));
  };

  const dismissRelease = (wn: WhatsNewEntry) => {
    for (const id of wn.buildIds ?? [wn.buildId]) updates.dismissWhatsNew(id);
    flash(t("このリリースを既読にしました"));
  };

  const close = () => {
    for (const wn of updates.whatsNew) {
      for (const id of wn.buildIds ?? [wn.buildId]) updates.dismissWhatsNew(id);
    }
    const mine = [...wm.windows].reverse().find((w) => w.appId === "whatsnew");
    if (mine) wm.closeWindow(mine.id);
  };

  const shownNotes = entries.reduce((a, w) => a + w.notes.length, 0);
  const isFiltering = query.trim() !== "" || onlyNew || onlyBookmarks;
  const allCollapsed = entries.length > 0 && entries.every((wn) => collapsed[wn.release]);
  const toggleCollapseAll = () => {
    const next: Record<string, boolean> = { ...collapsed };
    for (const wn of entries) next[wn.release] = !allCollapsed;
    setCollapsed(next);
  };

  const noteTextCls = prefs.largeText
    ? "text-lg leading-relaxed sm:text-xl sm:leading-relaxed"
    : "text-base leading-relaxed sm:text-lg sm:leading-relaxed";

  const chip = (active: boolean) =>
    `rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition ${
      active
        ? "bg-sky-600 text-white ring-sky-600"
        : "bg-white text-slate-600 ring-slate-300 hover:bg-slate-100 dark:bg-white/5 dark:text-slate-300 dark:ring-white/15 dark:hover:bg-white/10"
    }`;

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* hero + stats */}
      <div className="shrink-0 border-b border-slate-200 bg-white/70 px-4 pb-3 pt-4 dark:border-white/10 dark:bg-white/[0.03] sm:px-6">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-500/15 text-2xl ring-1 ring-sky-400/30">
            <LucideGlyph name="sparkles" size={24} />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-bold leading-tight sm:text-2xl">
              {t("新機能が届きました")}</h1>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {t("Web OS が新しくなりました。追加・改善された内容を紹介します。 このウィンドウは更新が当たった時に一度だけ開きます。")}</p>
          </div>
        </div>
        <div className="mx-auto mt-3 grid w-full max-w-3xl grid-cols-3 gap-2">
          {[
            { label: t("リリース数"), value: merged.length },
            { label: t("お知らせ件数"), value: totalNotes },
            { label: t("未読のリリース"), value: newCount },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl bg-slate-100 px-3 py-2 text-center ring-1 ring-slate-200 dark:bg-white/[0.04] dark:ring-white/10">
              <div className="text-lg font-extrabold tabular-nums">{s.value}</div>
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">{s.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* toolbar */}
      <div className="shrink-0 border-b border-slate-200 px-4 py-2 dark:border-white/10 sm:px-6">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-2">
          <span className="relative min-w-32 flex-1">
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && query) {
                  setQuery("");
                  e.currentTarget.blur();
                }
              }}
              placeholder={t("お知らせを検索")}
              className="w-full rounded-full bg-white px-3 py-1.5 pr-8 text-sm ring-1 ring-slate-300 outline-none focus:ring-sky-500 dark:bg-white/5 dark:ring-white/15"
              aria-label={t("お知らせを検索")}
            />
            {query && (
              <button
                type="button"
                aria-label={t("検索をクリア")}
                title={t("検索をクリア")}
                className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-300 dark:bg-white/15 dark:text-slate-200 dark:hover:bg-white/25"
                onClick={() => { setQuery(""); searchRef.current?.focus(); }}
              >
                ×
              </button>
            )}
          </span>
          <button type="button" className={chip(onlyNew)} onClick={() => setOnlyNew(!onlyNew)} aria-pressed={onlyNew}>
            {t("未読だけ")}</button>
          <button type="button" className={chip(onlyBookmarks)} onClick={() => setOnlyBookmarks(!onlyBookmarks)} aria-pressed={onlyBookmarks}>
            {t("ブックマークだけ")}</button>
          <button
            type="button"
            className={chip(!!prefs.oldestFirst)}
            onClick={() => savePrefs({ ...prefs, oldestFirst: !prefs.oldestFirst })}
            aria-pressed={!!prefs.oldestFirst}
          >
            {prefs.oldestFirst ? t("古い順") : t("新しい順")}</button>
          <button
            type="button"
            className={chip(!!prefs.largeText)}
            onClick={() => savePrefs({ ...prefs, largeText: !prefs.largeText })}
            aria-pressed={!!prefs.largeText}
          >
            {t("大きな文字")}</button>
          <button type="button" className={chip(false)} onClick={exportText}>
            {t("テキスト書き出し")}</button>
          {entries.length > 0 && (
            <button type="button" className={chip(false)} onClick={toggleCollapseAll} aria-pressed={allCollapsed}>
              {allCollapsed ? t("すべて展開") : t("すべて折りたたむ")}</button>
          )}
          {isFiltering && (
            <span className="text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400" aria-live="polite">
              {t("表示中 {shown}件 / 全{total}件", { shown: shownNotes, total: totalNotes })}</span>
          )}
          {notice && <span className="text-xs font-bold text-emerald-600 dark:text-emerald-300">{notice}</span>}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-4 pb-6 pt-4 sm:px-6">
          {merged.length === 0 && (
            <p className="mt-10 text-center text-sm text-slate-500">
              {t("まだ新機能紹介はありません。アップデートがあると、ここに表示されます。")}</p>
          )}
          {merged.length > 0 && entries.length === 0 && (
            <div className="mt-10 text-center">
              <p className="text-sm text-slate-500">{t("条件に合うお知らせがありません")}</p>
              <button
                type="button"
                className="mt-3 rounded-full bg-sky-600 px-4 py-2 text-sm font-bold text-white hover:bg-sky-500"
                onClick={() => { setQuery(""); setOnlyNew(false); setOnlyBookmarks(false); }}
              >
                {t("条件をクリア")}</button>
            </div>
          )}

          {entries.map((wn) => {
            const isCollapsed = !!collapsed[wn.release];
            return (
              <section
                key={wn.buildId}
                className="mt-4 rounded-3xl bg-white p-5 ring-1 ring-slate-200 dark:bg-white/[0.04] dark:ring-white/10 sm:p-6"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="text-left text-xl font-bold text-sky-700 dark:text-sky-200 sm:text-2xl"
                    onClick={() => setCollapsed({ ...collapsed, [wn.release]: !isCollapsed })}
                    aria-expanded={!isCollapsed}
                  >
                    {isCollapsed ? "▸ " : "▾ "}{t("アップデート")}{wn.release}
                  </button>
                  {isNew(wn) && (
                    <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-[11px] font-bold text-slate-950">
                      NEW
                    </span>
                  )}
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-500 dark:bg-white/10 dark:text-slate-300">
                    {t("{count}件", { count: wn.notes.length })}</span>
                  <span className="ml-auto flex gap-1">
                    <button
                      type="button"
                      className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20"
                      onClick={() => void copyText(wn.notes.map((n) => `- ${n}`).join("\n"), `rel:${wn.release}`)}
                    >
                      {copiedKey === `rel:${wn.release}` ? t("コピー済み") : t("まとめてコピー")}</button>
                    {isNew(wn) && (
                      <button
                        type="button"
                        className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20"
                        onClick={() => dismissRelease(wn)}
                      >
                        {t("既読にする")}</button>
                    )}
                  </span>
                </div>
                {!isCollapsed && (
                  <ul className="mt-4 space-y-3">
                    {wn.notes.map((note, i) => {
                      const key = noteKey(wn.release, note);
                      const marked = bookmarkSet.has(key);
                      return (
                        <li key={i} className="group flex gap-2 rounded-2xl bg-slate-50 px-3 py-2 ring-1 ring-slate-100 dark:bg-white/[0.03] dark:ring-white/5">
                          <span aria-hidden="true" className="mt-0.5 shrink-0 text-lg leading-snug">
                            <LucideGlyph name="sparkles" size={18} />
                          </span>
                          <span className={`min-w-0 flex-1 text-slate-700 dark:text-slate-200 ${noteTextCls}`}>
                            {highlight(t(note), query)}
                          </span>
                          <span className="flex shrink-0 flex-col gap-1">
                            <button
                              type="button"
                              aria-pressed={marked}
                              title={t("ブックマーク")}
                              className={`rounded-full px-2 py-0.5 text-xs ${marked ? "bg-amber-400 text-slate-900" : "bg-slate-200/70 text-slate-500 dark:bg-white/10 dark:text-slate-300"}`}
                              onClick={() => toggleBookmark(wn.release, note)}
                            >
                              <LucideGlyph name="star" size={12} color="#f59e0b" />
                            </button>
                            <button
                              type="button"
                              title={t("このお知らせをコピー")}
                              className="rounded-full bg-slate-200/70 px-2 py-0.5 text-xs text-slate-500 dark:bg-white/10 dark:text-slate-300"
                              onClick={() => void copyText(note, key)}
                            >
                              {copiedKey === key ? <LucideGlyph name="check" size={12} /> : <LucideGlyph name="copy" size={12} />}
                            </button>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}

          <p className="mt-8 text-center text-xs leading-relaxed text-slate-500">
            {<I18nText jp={"過去の紹介は App Store の「[[icon:sparkles]] 新機能」からいつでも見られます。"} />}</p>
        </div>
      </div>

      <div className="shrink-0 border-t border-slate-200 px-5 py-4 dark:border-white/10">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-center">
          <button
            onClick={close}
            className="w-full rounded-full bg-sky-600 px-8 py-3.5 text-base font-semibold text-white hover:bg-sky-500 sm:w-auto sm:min-w-56"
          >
            {t("閉じる")}</button>
        </div>
      </div>
    </div>
  );
}
