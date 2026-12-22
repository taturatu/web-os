/**
 * Pack: the "real" service apps (2026-11-26 policy change).
 *
 * These apps are API-based (no proxy) and are loaded through the
 * version-aware dynamic loader (lib/appUpdates.ts + components/
 * VersionedApp.tsx) instead of a build-time lazy() import, so an app
 * update can land inside a running tab without a page reload. The
 * build manifest (/app-manifest.json) maps this pack to its chunk
 * file per build; see apps/appVersions.ts (DYNAMIC_APPS).
 *
 * Self-improvement (2026-12-14): the research-style apps (Wikipedia /
 * GitHub / Bluesky) are wrapped with a floating "quick notes" panel
 * implemented entirely in this file. The wrapped apps themselves are
 * untouched — same components, same API / embedding behaviour — the
 * wrapper only adds a per-app note list persisted in localStorage:
 *   1. Notes can be added and are reused on the next open (per app).
 *   2. Notes can be filtered by keyword and sorted new/old.
 *   3. Each note can be copied or deleted, and the panel shows the
 *      note count (visible / total) as an aggregate.
 * The panel is an overlay (collapsed to a small floating button), so
 * the wrapped app keeps its full window area exactly as before.
 */
import { useMemo, useState, type ComponentType } from "react";
import { t } from "../../lib/i18n";
import GitHubAppImpl from "../GitHubApp";
import WikipediaAppImpl from "../WikipediaApp";
import BlueskyAppImpl from "../BlueskyApp";

export { default as TikTokApp } from "../TikTokApp";
export { default as InstagramApp } from "../InstagramApp";
export { default as YouTubeApp } from "../YouTubeApp";
export { default as SpotifyApp } from "../SpotifyApp";
export { default as TwitchApp } from "../TwitchApp";
export { default as MapsApp } from "../MapsApp";
export { default as NiconicoApp } from "../NiconicoApp";
export { default as YahooApp } from "../YahooApp";
export { default as AmazonApp } from "../AmazonApp";
export { default as XApp } from "../XApp";

/* ---------------- quick notes (wrapper-only feature) ---------------- */

const NOTES_KEY = "webos.realapps.notes.v1";

interface QuickNote {
  id: string;
  text: string;
  at: number;
}

type NotesByApp = Record<string, QuickNote[]>;

function loadAllNotes(): NotesByApp {
  try {
    const v = JSON.parse(localStorage.getItem(NOTES_KEY) ?? "{}") as NotesByApp;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: NotesByApp = {};
    for (const [k, list] of Object.entries(v)) {
      if (Array.isArray(list)) {
        out[k] = list.filter(
          (n): n is QuickNote => !!n && typeof n.text === "string" && typeof n.at === "number" && typeof n.id === "string",
        );
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveAppNotes(appKey: string, notes: QuickNote[]): void {
  try {
    const all = loadAllNotes();
    if (notes.length > 0) all[appKey] = notes;
    else delete all[appKey];
    localStorage.setItem(NOTES_KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable: notes simply do not persist */
  }
}

function withQuickNotes(appKey: string, Impl: ComponentType): ComponentType {
  return function QuickNotesWrappedApp() {
    const [open, setOpen] = useState(false);
    const [notes, setNotes] = useState<QuickNote[]>(() => loadAllNotes()[appKey] ?? []);
    const [draft, setDraft] = useState("");
    const [query, setQuery] = useState("");
    const [sortOldFirst, setSortOldFirst] = useState(false);
    const [copiedId, setCopiedId] = useState<string | null>(null);

    const visible = useMemo(() => {
      const q = query.trim().toLowerCase();
      const filtered = q ? notes.filter((n) => n.text.toLowerCase().includes(q)) : [...notes];
      filtered.sort((a, b) => (sortOldFirst ? a.at - b.at : b.at - a.at));
      return filtered;
    }, [notes, query, sortOldFirst]);

    const updateNotes = (next: QuickNote[]) => {
      setNotes(next);
      saveAppNotes(appKey, next);
    };

    const addNote = () => {
      const text = draft.trim();
      if (!text) return;
      updateNotes([
        { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, text, at: Date.now() },
        ...notes,
      ]);
      setDraft("");
    };

    const copyNote = async (note: QuickNote) => {
      try {
        await navigator.clipboard.writeText(note.text);
        setCopiedId(note.id);
        setTimeout(() => setCopiedId((cur) => (cur === note.id ? null : cur)), 1500);
      } catch {
        /* clipboard unavailable */
      }
    };

    return (
      <div className="relative h-full">
        <Impl />
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="absolute right-3 bottom-3 z-40 rounded-full bg-slate-800/90 px-3.5 py-2 text-xs font-medium text-slate-100 shadow-lg ring-1 ring-white/20 backdrop-blur hover:bg-slate-700/90"
          >
            {t("メモ")}
            {notes.length > 0 ? ` (${notes.length})` : ""}
          </button>
        )}
        {open && (
          <div className="absolute right-3 bottom-3 z-40 flex max-h-[72%] w-80 max-w-[calc(100%-24px)] flex-col rounded-xl bg-white shadow-2xl ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-700">
            <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-700">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t("メモ")}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {visible.length} / {notes.length} {t("件")}
              </span>
              <span className="flex-1" />
              <button
                type="button"
                onClick={() => setSortOldFirst((v) => !v)}
                className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {sortOldFirst ? t("古い順") : t("新しい順")}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {t("閉じる")}
              </button>
            </div>
            <div className="flex items-center gap-2 px-3 pt-2">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("検索")}
                className="min-w-0 flex-1 rounded border border-slate-300 bg-transparent px-2 py-1.5 text-sm text-slate-800 outline-none focus:border-slate-500 dark:border-slate-600 dark:text-slate-100"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="rounded bg-slate-100 px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {t("クリア")}
                </button>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
              {visible.map((note) => (
                <div
                  key={note.id}
                  className="mb-2 rounded-lg bg-slate-50 px-2.5 py-2 ring-1 ring-slate-200 last:mb-0 dark:bg-slate-800/60 dark:ring-slate-700"
                >
                  <p className="text-sm break-words whitespace-pre-wrap text-slate-800 dark:text-slate-100">{note.text}</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="text-[11px] text-slate-400">{new Date(note.at).toLocaleString()}</span>
                    <span className="flex-1" />
                    <button
                      type="button"
                      onClick={() => void copyNote(note)}
                      className="rounded bg-slate-200/70 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
                    >
                      {copiedId === note.id ? t("コピーしました") : t("コピー")}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateNotes(notes.filter((n) => n.id !== note.id))}
                      className="rounded bg-slate-200/70 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
                    >
                      {t("削除")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2 border-t border-slate-200 px-3 py-2 dark:border-slate-700">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addNote();
                }}
                placeholder={t("メモ")}
                className="min-w-0 flex-1 rounded border border-slate-300 bg-transparent px-2 py-1.5 text-sm text-slate-800 outline-none focus:border-slate-500 dark:border-slate-600 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={addNote}
                disabled={!draft.trim()}
                className="rounded bg-slate-800 px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
              >
                {t("追加")}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };
}

export const GitHubApp = withQuickNotes("github", GitHubAppImpl);
export const WikipediaApp = withQuickNotes("wikipedia", WikipediaAppImpl);
export const BlueskyApp = withQuickNotes("bluesky", BlueskyAppImpl);
