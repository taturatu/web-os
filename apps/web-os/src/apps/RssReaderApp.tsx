import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";

import { t } from "../lib/i18n";
import { relayFetch } from "../lib/relayFetch";
import "./i18n/RssReaderApp";
import { I18nText } from "../components/I18nText";

/**
 * RSS Reader (RSSリーダー) — Wave 4 (2026-12-13).
 *
 * Subscribe to RSS / Atom feeds, fetched through the Web OS relay
 * (lib/relayFetch) and parsed with DOMParser. Subscriptions, cached
 * articles and read state persist in localStorage under webos.rss.*.
 * OPML import / export is supported. Fetch failures surface the HTTP
 * status or the underlying error message — nothing is faked.
 */

const FEEDS_KEY = "webos.rss.feeds";
const ARTICLES_KEY = "webos.rss.articles";
const MAX_ARTICLES_PER_FEED = 100;

interface Feed {
  id: string;
  url: string;
  title: string;
  addedAt: number;
  lastFetched?: number;
  lastError?: string;
}

interface Article {
  id: string;
  feedId: string;
  title: string;
  link: string;
  date: string;
  excerpt: string;
  read: boolean;
  /** Optional so articles cached before favorites existed still load. */
  favorite?: boolean;
}

/** Real public feeds offered as one-tap suggestions (not auto-added). */
const SUGGESTED_FEEDS: { title: string; url: string }[] = [
  { title: "NHKニュース", url: "https://www.nhk.or.jp/rss/news/cat0.xml" },
  { title: "GitHub Blog", url: "https://github.blog/feed/" },
];

let seq = 0;
const nextId = () => `f${Date.now()}-${seq++}`;

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full / unavailable — the in-memory state still works */
  }
}

function stripHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return (doc.body.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
}

function textOf(parent: Element, tag: string): string {
  return parent.getElementsByTagName(tag)[0]?.textContent?.trim() ?? "";
}

/** Parse an RSS 2.0 or Atom document into a feed title + articles. */
function parseFeed(xml: string, feedId: string): { title: string; articles: Article[] } {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  if (doc.getElementsByTagName("parsererror").length) {
    throw new Error("parse");
  }
  const articles: Article[] = [];

  const items = Array.from(doc.getElementsByTagName("item"));
  if (items.length) {
    const title = textOf(doc.documentElement, "title");
    for (const item of items) {
      const link = textOf(item, "link");
      const guid = textOf(item, "guid");
      const date = textOf(item, "pubDate") || textOf(item, "date");
      articles.push({
        id: guid || link || `${textOf(item, "title")}|${date}`,
        feedId,
        title: textOf(item, "title") || link,
        link,
        date,
        excerpt: stripHtml(textOf(item, "description") || textOf(item, "encoded")),
        read: false,
      });
    }
    return { title, articles };
  }

  const entries = Array.from(doc.getElementsByTagName("entry"));
  if (entries.length || doc.documentElement.tagName === "feed") {
    const title = textOf(doc.documentElement, "title");
    for (const entry of entries) {
      let link = "";
      const links = Array.from(entry.getElementsByTagName("link"));
      const chosen =
        links.find((l) => (l.getAttribute("rel") ?? "alternate") === "alternate") ?? links[0];
      if (chosen) link = chosen.getAttribute("href") ?? "";
      const date = textOf(entry, "published") || textOf(entry, "updated");
      articles.push({
        id: textOf(entry, "id") || link || `${textOf(entry, "title")}|${date}`,
        feedId,
        title: textOf(entry, "title") || link,
        link,
        date,
        excerpt: stripHtml(textOf(entry, "summary") || textOf(entry, "content")),
        read: false,
      });
    }
    return { title, articles };
  }

  throw new Error("parse");
}

/** Fetch a feed through the relay, walking redirect chains manually. */
async function fetchFeedXml(url: string): Promise<string> {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    const res = await relayFetch(current, {
      headers: { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*" },
      timeoutMs: 30000,
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (loc) {
        current = new URL(loc, current).toString();
        continue;
      }
    }
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ""}`);
    }
    return res.bodyText;
  }
  throw new Error("HTTP redirect loop");
}

const btn =
  "rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50";
const smallBtn =
  "rounded-md bg-black/5 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-black/10 disabled:opacity-40 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15";

export default function RssReaderApp() {
  const [feeds, setFeeds] = useState<Feed[]>(() => load<Feed[]>(FEEDS_KEY, []));
  const [articles, setArticles] = useState<Article[]>(() => load<Article[]>(ARTICLES_KEY, []));
  const [urlInput, setUrlInput] = useState("");
  const [selectedFeedId, setSelectedFeedId] = useState<string | null>(null);
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [busyFeedId, setBusyFeedId] = useState<string | null>(null);
  const [busyAll, setBusyAll] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [query, setQuery] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sortOrder, setSortOrder] = useState<"new" | "old">("new");
  const opmlInput = useRef<HTMLInputElement>(null);

  useEffect(() => save(FEEDS_KEY, feeds), [feeds]);
  useEffect(() => save(ARTICLES_KEY, articles), [articles]);

  const unreadByFeed = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of articles) if (!a.read) map.set(a.feedId, (map.get(a.feedId) ?? 0) + 1);
    return map;
  }, [articles]);
  const totalUnread = useMemo(() => articles.filter((a) => !a.read).length, [articles]);

  const visibleArticles = useMemo(() => {
    const q = query.trim().toLowerCase();
    const feedTitle = (id: string) => feeds.find((f) => f.id === id)?.title ?? "";
    const list = articles.filter((a) => {
      if (selectedFeedId && a.feedId !== selectedFeedId) return false;
      if (unreadOnly && a.read) return false;
      if (favoritesOnly && !a.favorite) return false;
      if (
        q &&
        !a.title.toLowerCase().includes(q) &&
        !a.excerpt.toLowerCase().includes(q) &&
        !feedTitle(a.feedId).toLowerCase().includes(q)
      )
        return false;
      return true;
    });
    const dir = sortOrder === "new" ? -1 : 1;
    return [...list].sort((a, b) => dir * ((Date.parse(a.date) || 0) - (Date.parse(b.date) || 0)));
  }, [articles, selectedFeedId, query, unreadOnly, favoritesOnly, sortOrder, feeds]);

  const favoriteCount = useMemo(() => articles.filter((a) => a.favorite).length, [articles]);

  const selectedArticle = articles.find((a) => a.id === selectedArticleId && a.feedId === (selectedFeedId ?? a.feedId)) ??
    visibleArticles.find((a) => a.id === selectedArticleId) ?? null;

  async function refreshFeed(feed: Feed): Promise<void> {
    setBusyFeedId(feed.id);
    try {
      const xml = await fetchFeedXml(feed.url);
      let parsed: { title: string; articles: Article[] };
      try {
        parsed = parseFeed(xml, feed.id);
      } catch {
        throw new Error(t("フィードの解析に失敗しました。"));
      }
      setArticles((prev) => {
        const readIds = new Set(prev.filter((a) => a.read).map((a) => a.id));
        const favIds = new Set(prev.filter((a) => a.favorite).map((a) => a.id));
        const fresh = parsed.articles
          .slice(0, MAX_ARTICLES_PER_FEED)
          .map((a) => ({ ...a, read: readIds.has(a.id), favorite: favIds.has(a.id) }));
        const others = prev.filter((a) => a.feedId !== feed.id);
        return [...fresh, ...others];
      });
      setFeeds((prev) =>
        prev.map((f) =>
          f.id === feed.id
            ? { ...f, title: parsed.title || f.title, lastFetched: Date.now(), lastError: undefined }
            : f,
        ),
      );
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const text = message.startsWith("HTTP ")
        ? t("取得に失敗しました（{status}）", { status: message })
        : t("取得に失敗しました：{message}", { message });
      setFeeds((prev) => prev.map((f) => (f.id === feed.id ? { ...f, lastError: text } : f)));
      setNotice({ ok: false, text: `${feed.title || feed.url} — ${text}` });
    } finally {
      setBusyFeedId(null);
    }
  }

  async function addFeed(rawUrl: string) {
    const url = rawUrl.trim();
    if (!url) {
      setNotice({ ok: false, text: t("URLを入力してください。") });
      return;
    }
    if (feeds.some((f) => f.url === url)) {
      setNotice({ ok: false, text: t("すでに登録されているフィードです。") });
      return;
    }
    const feed: Feed = { id: nextId(), url, title: url, addedAt: Date.now() };
    setFeeds((prev) => [...prev, feed]);
    setUrlInput("");
    setNotice(null);
    await refreshFeed(feed);
  }

  async function refreshAll() {
    setBusyAll(true);
    setNotice(null);
    for (const feed of feeds) await refreshFeed(feed);
    setBusyAll(false);
  }

  function removeFeed(id: string) {
    setFeeds((prev) => prev.filter((f) => f.id !== id));
    setArticles((prev) => prev.filter((a) => a.feedId !== id));
    if (selectedFeedId === id) setSelectedFeedId(null);
  }

  function toggleFavorite(article: Article) {
    setArticles((prev) =>
      prev.map((x) =>
        x.id === article.id && x.feedId === article.feedId ? { ...x, favorite: !x.favorite } : x,
      ),
    );
  }

  function markAllRead() {
    setArticles((prev) =>
      prev.map((a) => (!selectedFeedId || a.feedId === selectedFeedId ? { ...a, read: true } : a)),
    );
  }

  function exportOpml() {
    const outlines = feeds
      .map(
        (f) =>
          `    <outline text="${escapeXml(f.title)}" title="${escapeXml(f.title)}" type="rss" xmlUrl="${escapeXml(f.url)}"/>`,
      )
      .join("\n");
    const opml = `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head><title>Web OS RSS</title></head>\n  <body>\n${outlines}\n  </body>\n</opml>\n`;
    const url = URL.createObjectURL(new Blob([opml], { type: "text/x-opml" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "webos-rss.opml";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function importOpml(file: File) {
    try {
      const text = await file.text();
      const doc = new DOMParser().parseFromString(text, "text/xml");
      if (doc.getElementsByTagName("parsererror").length) throw new Error("parse");
      const outlines = Array.from(doc.getElementsByTagName("outline"));
      const existing = new Set(feeds.map((f) => f.url));
      const added: Feed[] = [];
      for (const o of outlines) {
        const xmlUrl = o.getAttribute("xmlUrl");
        if (!xmlUrl || existing.has(xmlUrl)) continue;
        existing.add(xmlUrl);
        added.push({
          id: nextId(),
          url: xmlUrl,
          title: o.getAttribute("title") || o.getAttribute("text") || xmlUrl,
          addedAt: Date.now(),
        });
      }
      if (added.length) setFeeds((prev) => [...prev, ...added]);
      setNotice({ ok: true, text: t("OPMLから {count} 件のフィードを読み込みました。", { count: added.length }) });
    } catch {
      setNotice({ ok: false, text: t("OPMLの読み込みに失敗しました。") });
    }
  }

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-black/10 px-5 py-3 dark:border-white/10">
        <h1 className="text-lg font-bold">
          {<I18nText jp={"RSSリーダー"} />}
          {totalUnread > 0 && (
            <span className="ml-2 rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-medium text-white">
              {t("未読 {count} 件", { count: totalUnread })}
            </span>
          )}
        </h1>
        <div className="ms-auto flex gap-2">
          <button type="button" className={btn} disabled={busyAll || feeds.length === 0} onClick={() => void refreshAll()}>
            {busyAll ? t("更新中…") : t("すべて更新")}
          </button>
          <button type="button" className={smallBtn} disabled={feeds.length === 0} onClick={exportOpml}>
            {t("OPMLをエクスポート")}
          </button>
          <button type="button" className={smallBtn} onClick={() => opmlInput.current?.click()}>
            {t("OPMLをインポート")}
          </button>
          <input
            ref={opmlInput}
            type="file"
            accept=".opml,.xml,text/xml"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importOpml(f);
              e.target.value = "";
            }}
          />
        </div>
      </header>

      {notice && (
        <div
          className={`mx-5 mt-3 rounded-lg px-3 py-2 text-sm ${
            notice.ok
              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
              : "bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-300"
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside className="flex max-h-64 shrink-0 flex-col gap-2 overflow-y-auto border-b border-black/10 p-4 md:max-h-none md:w-72 md:border-b-0 md:border-e dark:border-white/10">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void addFeed(urlInput);
            }}
          >
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={t("フィードURL")}
              className="min-w-0 flex-1 rounded-lg border border-black/10 bg-white px-3 py-1.5 text-sm dark:border-white/15 dark:bg-white/5"
            />
            <button type="submit" className={btn}>{t("追加")}</button>
          </form>

          <h2 className="mt-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t("購読リスト")}
          </h2>
          <button
            type="button"
            onClick={() => setSelectedFeedId(null)}
            className={`flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${
              selectedFeedId === null ? "bg-emerald-600/10 font-medium" : "hover:bg-black/5 dark:hover:bg-white/5"
            }`}
          >
            <span>{t("すべてのフィード")}</span>
            {totalUnread > 0 && <span className="text-xs text-emerald-600 dark:text-emerald-400">{totalUnread}</span>}
          </button>
          {feeds.map((feed) => (
            <div
              key={feed.id}
              className={`rounded-lg px-3 py-2 ${
                selectedFeedId === feed.id ? "bg-emerald-600/10" : "hover:bg-black/5 dark:hover:bg-white/5"
              }`}
            >
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 text-left"
                onClick={() => setSelectedFeedId(feed.id)}
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{feed.title}</span>
                {(unreadByFeed.get(feed.id) ?? 0) > 0 && (
                  <span className="shrink-0 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[11px] font-medium text-white">
                    {unreadByFeed.get(feed.id)}
                  </span>
                )}
              </button>
              <p className="mt-0.5 truncate text-[11px] text-slate-400">{feed.url}</p>
              {feed.lastFetched && (
                <p className="text-[11px] text-slate-400">
                  {t("最終更新：{time}", { time: new Date(feed.lastFetched).toLocaleString() })}
                </p>
              )}
              {feed.lastError && <p className="text-[11px] text-red-500 dark:text-red-400">{feed.lastError}</p>}
              <div className="mt-1.5 flex gap-1.5">
                <button
                  type="button"
                  className={smallBtn}
                  disabled={busyFeedId === feed.id || busyAll}
                  onClick={() => void refreshFeed(feed)}
                >
                  {busyFeedId === feed.id ? t("更新中…") : t("更新")}
                </button>
                <button type="button" className={smallBtn} onClick={() => removeFeed(feed.id)}>
                  {t("購読を解除")}
                </button>
              </div>
            </div>
          ))}

          {feeds.length === 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {t("フィードを追加すると記事がここに表示されます。")}
              </p>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {t("おすすめフィード")}
              </h3>
              {SUGGESTED_FEEDS.map((s) => (
                <div key={s.url} className="flex items-center justify-between gap-2 rounded-lg bg-black/5 px-3 py-2 dark:bg-white/10">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{s.title}</span>
                    <span className="block truncate text-[11px] text-slate-400">{s.url}</span>
                  </span>
                  <button type="button" className={smallBtn} onClick={() => void addFeed(s.url)}>
                    {t("追加")}
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>

        <main className="flex min-w-0 flex-1 flex-col md:flex-row">
          <section className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 md:max-w-md">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {t("記事")}（{t("{count} 件の記事", { count: visibleArticles.length })}）
              </h2>
              <button type="button" className={smallBtn} onClick={markAllRead} disabled={visibleArticles.length === 0}>
                {t("すべて既読にする")}
              </button>
            </div>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("記事を検索")}
              className="mb-2 w-full rounded-lg border border-black/10 bg-white px-3 py-1.5 text-sm dark:border-white/15 dark:bg-white/5"
            />
            <div className="mb-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                className={unreadOnly ? btn : smallBtn}
                aria-pressed={unreadOnly}
                onClick={() => setUnreadOnly((v) => !v)}
              >
                {t("未読のみ")}
              </button>
              <button
                type="button"
                className={favoritesOnly ? btn : smallBtn}
                aria-pressed={favoritesOnly}
                onClick={() => setFavoritesOnly((v) => !v)}
              >
                {<I18nText jp={"お気に入りのみ"} />}（{favoriteCount}）
              </button>
              <button
                type="button"
                className={smallBtn}
                onClick={() => setSortOrder((v) => (v === "new" ? "old" : "new"))}
              >
                {t("並び替え：{order}", { order: sortOrder === "new" ? t("新しい順") : t("古い順") })}
              </button>
            </div>
            <ul className="flex flex-col gap-1.5">
              {visibleArticles.map((a) => (
                <li key={`${a.feedId}:${a.id}`} className="flex items-start gap-1">
                  <button
                    type="button"
                    className={`min-w-0 flex-1 rounded-lg px-3 py-2 text-left ${
                      selectedArticleId === a.id ? "bg-emerald-600/10" : "hover:bg-black/5 dark:hover:bg-white/5"
                    }`}
                    onClick={() => {
                      setSelectedArticleId(a.id);
                      setArticles((prev) => prev.map((x) => (x.id === a.id && x.feedId === a.feedId ? { ...x, read: true } : x)));
                    }}
                  >
                    <span className={`block truncate text-sm ${a.read ? "text-slate-500 dark:text-slate-400" : "font-medium"}`}>
                      {!a.read && <span className="me-1 inline-block h-2 w-2 rounded-full bg-emerald-500 align-middle" />}
                      {a.title}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-400">
                      {feeds.find((f) => f.id === a.feedId)?.title ?? ""}
                      {a.date ? ` · ${new Date(a.date).toLocaleString()}` : ""}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`${smallBtn} mt-1 shrink-0 ${a.favorite ? "text-amber-500 dark:text-amber-400" : ""}`}
                    aria-pressed={!!a.favorite}
                    aria-label={a.favorite ? t("お気に入りから外す") : t("お気に入りに追加")}
                    title={a.favorite ? t("お気に入りから外す") : t("お気に入りに追加")}
                    onClick={() => toggleFavorite(a)}
                  >
                    {<LucideGlyph name="star" size={16} color={a.favorite ? "#f59e0b" : "#94a3b8"} />}
                  </button>
                </li>
              ))}
            </ul>
            {visibleArticles.length === 0 && (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {articles.length > 0 ? t("条件に合う記事がありません。") : t("記事を選ぶと抜粋が表示されます。")}
              </p>
            )}
          </section>

          <section className="min-h-0 flex-1 overflow-y-auto border-t border-black/10 p-4 md:border-s md:border-t-0 dark:border-white/10">
            {selectedArticle ? (
              <article className="flex flex-col gap-3">
                <h2 className="text-base font-bold leading-snug">{selectedArticle.title}</h2>
                <p className="text-xs text-slate-400">
                  {feeds.find((f) => f.id === selectedArticle.feedId)?.title ?? ""}
                  {selectedArticle.date ? ` · ${new Date(selectedArticle.date).toLocaleString()}` : ""}
                </p>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {selectedArticle.excerpt}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={smallBtn}
                    aria-pressed={!!selectedArticle.favorite}
                    onClick={() => toggleFavorite(selectedArticle)}
                  >
                    {selectedArticle.favorite ? <I18nText jp={"お気に入り済み"} /> : <I18nText jp={"お気に入りに追加"} />}
                  </button>
                  <button
                    type="button"
                    className={smallBtn}
                    onClick={() =>
                      setArticles((prev) =>
                        prev.map((x) =>
                          x.id === selectedArticle.id && x.feedId === selectedArticle.feedId
                            ? { ...x, read: !x.read }
                            : x,
                        ),
                      )
                    }
                  >
                    {selectedArticle.read ? t("未読に戻す") : t("既読にする")}
                  </button>
                </div>
                {selectedArticle.link && (
                  <a
                    href={selectedArticle.link}
                    target="_blank"
                    rel="noreferrer"
                    className="self-start rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
                  >
                    {t("元の記事を開く")}
                  </a>
                )}
              </article>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {t("記事を選ぶと抜粋が表示されます。")}
              </p>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
