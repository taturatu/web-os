import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";
import { relayFetch } from "../lib/relayFetch";
import { t } from "../lib/i18n";
import "./i18n/YahooApp";
import { I18nText } from "../components/I18nText";

/**
 * Yahoo! JAPAN（ニュース） — real app (2026-11-28, graduated from
 * the proxy wrapper in the service real-app round).
 *
 * What is possible WITHOUT any registration (measured 2026-11-28):
 * Yahoo! News publishes official keyless RSS topic feeds
 * (news.yahoo.co.jp/rss/topics/*.xml) and the article pages are
 * plain HTML whose <article> body can be extracted. Neither sends
 * CORS headers, so both ride the Web OS relay (host on the relay
 * allowlist). Headlines, categories and in-app article reading all
 * work without any account.
 *
 * Scope honesty: this is the news part of Yahoo! JAPAN. Services
 * that need a Yahoo! JAPAN ID (メール, オークションの入札, 個別の
 * おすすめ等) are not available; the old full-site wrapper stays
 * reachable through the Browser app.
 *
 * B11 renovation (2026-12-01): tabbed layout (news / saved /
 * history) with on-device article bookmarks, a reading history,
 * headline keyword filtering, watch keywords that highlight
 * matching headlines, read marks, an auto-refresh toggle, article
 * font size + dark reading mode, article text / link copy and a
 * pinned favourite category. The RSS fetch and article extraction
 * above are unchanged.
 */

interface Headline {
  title: string;
  link: string;
  articleUrl: string;
  pubDate: string;
}

interface Article {
  title: string;
  dateText: string;
  source: string;
  paragraphs: string[];
  imageUrl: string;
  url: string;
}

interface SavedArticle {
  title: string;
  articleUrl: string;
  pubDate: string;
  at: number;
}

const CATEGORIES: { id: string; label: string }[] = [
  { id: "top-picks", label: "主要" },
  { id: "domestic", label: "国内" },
  { id: "world", label: "国際" },
  { id: "business", label: "経済" },
  { id: "entertainment", label: "エンタメ" },
  { id: "sports", label: "スポーツ" },
  { id: "it", label: "IT" },
  { id: "science", label: "科学" },
  { id: "local", label: "地域" },
];

const SAVED_KEY = "webos.yahoo.saved.v1";
const HIST_KEY = "webos.yahoo.history.v1";
const READ_KEY = "webos.yahoo.read.v1";
const WATCH_KEY = "webos.yahoo.watchwords.v1";
const FONT_KEY = "webos.yahoo.fontSize.v1";
const DARK_KEY = "webos.yahoo.darkRead.v1";
const PIN_KEY = "webos.yahoo.pinCategory.v1";
const AUTO_KEY = "webos.yahoo.autoRefresh.v1";

async function fetchHeadlines(cat: string): Promise<Headline[]> {
  const res = await relayFetch(`https://news.yahoo.co.jp/rss/topics/${cat}.xml`, { timeoutMs: 30000 });
  if (res.status !== 200) throw new Error(`rss ${res.status}`);
  const doc = new DOMParser().parseFromString(res.bodyText, "text/xml");
  const out: Headline[] = [];
  doc.querySelectorAll("item").forEach((item) => {
    const title = item.querySelector("title")?.textContent?.trim() ?? "";
    const link = item.querySelector("link")?.textContent?.trim() ?? "";
    const comments = item.querySelector("comments")?.textContent?.trim() ?? "";
    const pubDate = item.querySelector("pubDate")?.textContent?.trim() ?? "";
    const articleUrl = comments.replace(/\/comments$/, "") || link;
    if (title && link) out.push({ title, link, articleUrl, pubDate });
  });
  return out;
}

async function fetchArticle(url: string): Promise<Article> {
  const res = await relayFetch(url, { timeoutMs: 30000 });
  if (res.status !== 200) throw new Error(`article ${res.status}`);
  const doc = new DOMParser().parseFromString(res.bodyText, "text/html");
  const title =
    doc.querySelector("article h1")?.textContent?.trim() ||
    doc.querySelector('meta[property="og:title"]')?.getAttribute("content")?.trim() ||
    doc.title.replace(/\s*-\s*Yahoo!ニュース.*$/, "");
  const articleEl = doc.querySelector("article");
  const paragraphs: string[] = [];
  if (articleEl) {
    articleEl.querySelectorAll("p").forEach((p) => {
      const text = p.textContent?.replace(/\s+/g, " ").trim() ?? "";
      if (text.length >= 8 && !paragraphs.includes(text)) paragraphs.push(text);
    });
  }
  const imageUrl =
    doc.querySelector('meta[property="og:image"]')?.getAttribute("content")?.trim() ?? "";
  const dateText = doc.querySelector("article time")?.textContent?.trim() ?? "";
  const source =
    doc.querySelector('meta[property="og:site_name"]')?.getAttribute("content")?.trim() ?? "";
  return { title, dateText, source, paragraphs, imageUrl, url };
}

function fmtDate(rfc: string): string {
  const d = new Date(rfc);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const v = JSON.parse(raw) as T;
    return v ?? fallback;
  } catch {
    return fallback;
  }
}
function saveJson(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* ignore */
  }
}

type Tab = "news" | "saved" | "history";
type FontSize = "small" | "medium" | "large";

export default function YahooApp() {
  const phone = usePhoneLayout();
  const [tab, setTab] = useState<Tab>("news");
  const [cat, setCat] = useState("top-picks");
  const [items, setItems] = useState<Headline[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [article, setArticle] = useState<Article | null>(null);
  const [articleLoading, setArticleLoading] = useState(false);
  const [articleError, setArticleError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [saved, setSaved] = useState<SavedArticle[]>(() => {
    const v = loadJson<SavedArticle[]>(SAVED_KEY, []);
    return Array.isArray(v) ? v.filter((x) => x && x.articleUrl) : [];
  });
  const [hist, setHist] = useState<SavedArticle[]>(() => {
    const v = loadJson<SavedArticle[]>(HIST_KEY, []);
    return Array.isArray(v) ? v.filter((x) => x && x.articleUrl) : [];
  });
  const [readSet, setReadSet] = useState<string[]>(() => {
    const v = loadJson<string[]>(READ_KEY, []);
    return Array.isArray(v) ? v : [];
  });
  const [watchWords, setWatchWords] = useState<string[]>(() => {
    const v = loadJson<string[]>(WATCH_KEY, []);
    return Array.isArray(v) ? v : [];
  });
  const [watchInput, setWatchInput] = useState("");
  const [fontSize, setFontSize] = useState<FontSize>(() => {
    const v = loadJson<string>(FONT_KEY, "medium");
    return v === "small" || v === "large" ? v : "medium";
  });
  const [darkRead, setDarkRead] = useState<boolean>(() => loadJson<boolean>(DARK_KEY, false));
  const [pinCat, setPinCat] = useState<string>(() => loadJson<string>(PIN_KEY, ""));
  const [autoRefresh, setAutoRefresh] = useState<boolean>(() => loadJson<boolean>(AUTO_KEY, false));
  const [copied, setCopied] = useState("");
  const [lastUpdated, setLastUpdated] = useState<number>(0);
  const reqRef = useRef(0);

  const load = useCallback(async (c: string) => {
    const req = ++reqRef.current;
    setLoading(true);
    setError(null);
    try {
      const r = await fetchHeadlines(c);
      if (reqRef.current !== req) return;
      setItems(r);
      setLastUpdated(Date.now());
    } catch {
      if (reqRef.current !== req) return;
      setItems([]);
      setError(t("ニュースを取得できませんでした。時間をおいて再試行してください。"));
    } finally {
      if (reqRef.current === req) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load("top-picks");
  }, [load]);

  // Auto-refresh: quietly re-fetch the current category every 5 min.
  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => void load(cat), 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [autoRefresh, cat, load]);

  const openArticle = useCallback(
    async (h: Headline | SavedArticle) => {
      setArticleLoading(true);
      setArticleError(null);
      setArticle(null);
      setReadSet((prev) => {
        if (prev.includes(h.articleUrl)) return prev;
        const next = [h.articleUrl, ...prev].slice(0, 300);
        saveJson(READ_KEY, next);
        return next;
      });
      setHist((prev) => {
        const entry: SavedArticle = {
          title: h.title,
          articleUrl: h.articleUrl,
          pubDate: h.pubDate,
          at: Date.now(),
        };
        const next = [entry, ...prev.filter((x) => x.articleUrl !== h.articleUrl)].slice(0, 50);
        saveJson(HIST_KEY, next);
        return next;
      });
      try {
        const a = await fetchArticle(h.articleUrl);
        setArticle(a);
      } catch {
        setArticleError(t("記事本文を取得できませんでした。"));
      } finally {
        setArticleLoading(false);
      }
    },
    [],
  );

  const toggleSaved = useCallback((h: Headline | SavedArticle) => {
    setSaved((prev) => {
      const has = prev.some((x) => x.articleUrl === h.articleUrl);
      const next = has
        ? prev.filter((x) => x.articleUrl !== h.articleUrl)
        : [
            { title: h.title, articleUrl: h.articleUrl, pubDate: h.pubDate, at: Date.now() },
            ...prev,
          ];
      saveJson(SAVED_KEY, next);
      return next;
    });
  }, []);
  const isSaved = useCallback(
    (url: string) => saved.some((x) => x.articleUrl === url),
    [saved],
  );

  const copyText = useCallback((text: string, mark: string) => {
    void navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopied(mark);
        window.setTimeout(() => setCopied(""), 1500);
      })
      .catch(() => {});
  }, []);

  const shownItems = useMemo(() => {
    const f = filter.trim();
    const base = f ? items.filter((h) => h.title.includes(f)) : items;
    const watched = (h: Headline) => watchWords.some((w) => w && h.title.includes(w));
    return [...base].sort((a, b) => Number(watched(b)) - Number(watched(a)));
  }, [filter, items, watchWords]);
  const watchHitCount = useMemo(
    () => items.filter((h) => watchWords.some((w) => w && h.title.includes(w))).length,
    [items, watchWords],
  );

  const orderedCats = useMemo(() => {
    if (!pinCat) return CATEGORIES;
    return [...CATEGORIES].sort((a, b) => Number(b.id === pinCat) - Number(a.id === pinCat));
  }, [pinCat]);

  const inArticle = article !== null || articleLoading || articleError !== null;
  const fontClass = fontSize === "small" ? "text-[13px]" : fontSize === "large" ? "text-base" : "text-sm";
  const tabs: { id: Tab; label: string }[] = [
    { id: "news", label: t("ニュース") },
    { id: "saved", label: t("保存した記事") },
    { id: "history", label: t("読んだ記事") },
  ];

  const savedRow = (s: SavedArticle, removable: boolean) => (
    <li key={s.articleUrl} className="flex items-center gap-2 py-2.5">
      <button onClick={() => void openArticle(s)} className="min-w-0 flex-1 text-left">
        <span className="block truncate text-sm leading-snug">{s.title}</span>
        <span className="block text-[11px] text-neutral-400">{fmtDate(s.pubDate)}</span>
      </button>
      {removable && (
        <button
          onClick={() => toggleSaved(s)}
          className="shrink-0 rounded-full bg-neutral-100 px-2 py-1 text-[11px] text-neutral-600 hover:bg-neutral-200"
        >
          {t("削除")}
        </button>
      )}
    </li>
  );

  return (
    <div className="flex h-full flex-col bg-white text-neutral-900">
      <div className="border-b border-neutral-200 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-base">📰</span>
          <span className="text-sm font-semibold">Yahoo! JAPAN</span>
          <span className="rounded-full bg-red-700 px-2 py-0.5 text-[11px] text-white">
            {t("ニュース公式フィード")}
          </span>
          <span className="flex-1" />
          <div className="flex gap-1">
            {tabs.map((x) => (
              <button
                key={x.id}
                onClick={() => setTab(x.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] ${
                  tab === x.id ? "bg-red-700 text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
                }`}
              >
                {x.label}
              </button>
            ))}
          </div>
        </div>
        {tab === "news" && !inArticle && (
          <>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {orderedCats.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    setCat(c.id);
                    void load(c.id);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    const next = pinCat === c.id ? "" : c.id;
                    setPinCat(next);
                    saveJson(PIN_KEY, next);
                  }}
                  className={`rounded-full px-3 py-1 text-xs ${
                    cat === c.id
                      ? "bg-red-700 text-white"
                      : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
                  }`}
                  title={t("右クリックで先頭に固定")}
                >
                  {pinCat === c.id ? <LucideGlyph name="map-pin" size={11} /> : null} 
                  {t(c.label)}
                </button>
              ))}
              <button
                onClick={() => void load(cat)}
                className="rounded-full bg-neutral-100 px-3 py-1 text-xs text-neutral-700 hover:bg-neutral-200"
              >
                {t("更新")}
              </button>
              <button
                onClick={() => {
                  const v = !autoRefresh;
                  setAutoRefresh(v);
                  saveJson(AUTO_KEY, v);
                }}
                className={`rounded-full px-3 py-1 text-xs ${
                  autoRefresh ? "bg-red-700 text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
                }`}
              >
                {t("自動更新")}
              </button>
              {lastUpdated > 0 && (
                <span className="text-[11px] text-neutral-400">
                  {new Date(lastUpdated).toLocaleTimeString()} {t("更新")}
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={t("見出しを絞り込む")}
                aria-label={t("見出しを絞り込む")}
                className="min-w-0 flex-1 rounded-full bg-neutral-100 px-3 py-1.5 text-xs outline-none ring-red-600 focus:ring-2"
              />
              <input
                value={watchInput}
                onChange={(e) => setWatchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && watchInput.trim()) {
                    const next = [...watchWords, watchInput.trim()];
                    setWatchWords(next);
                    saveJson(WATCH_KEY, next);
                    setWatchInput("");
                  }
                }}
                placeholder={t("注目キーワードを追加")}
                aria-label={t("注目キーワードを追加")}
                className="min-w-0 flex-1 rounded-full bg-neutral-100 px-3 py-1.5 text-xs outline-none ring-red-600 focus:ring-2"
              />
            </div>
            {watchWords.length > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-neutral-500">
                  {t("注目：")} {t("{count}件ヒット", { count: watchHitCount })}
                </span>
                {watchWords.map((w) => (
                  <button
                    key={w}
                    onClick={() => {
                      const next = watchWords.filter((x) => x !== w);
                      setWatchWords(next);
                      saveJson(WATCH_KEY, next);
                    }}
                    className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800 hover:bg-amber-200"
                    title={t("削除")}
                  >
                    {w} <LucideGlyph name="x" size={12} />
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {tab === "saved" && (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
          {saved.length === 0 && (
            <p className="py-2 text-sm text-neutral-500">{t("保存した記事はまだありません。")}</p>
          )}
          <ul className="divide-y divide-neutral-100">{saved.map((s) => savedRow(s, true))}</ul>
        </div>
      )}
      {tab === "history" && (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
          {hist.length > 0 && (
            <button
              onClick={() => {
                setHist([]);
                saveJson(HIST_KEY, []);
              }}
              className="mb-1 rounded-full bg-neutral-100 px-3 py-1 text-xs text-neutral-700 hover:bg-neutral-200"
            >
              {t("履歴をすべて消す")}
            </button>
          )}
          {hist.length === 0 && (
            <p className="py-2 text-sm text-neutral-500">{t("読んだ記事はまだありません。")}</p>
          )}
          <ul className="divide-y divide-neutral-100">{hist.map((s) => savedRow(s, false))}</ul>
        </div>
      )}

      {tab === "news" &&
        (inArticle ? (
          <div
            className={`min-h-0 flex-1 overflow-y-auto px-4 py-3 ${darkRead ? "bg-neutral-900 text-neutral-100" : ""}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => {
                  setArticle(null);
                  setArticleError(null);
                }}
                className={`rounded-full px-3 py-1.5 text-xs ${
                  darkRead
                    ? "bg-neutral-800 text-neutral-200 hover:bg-neutral-700"
                    : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
                }`}
              >
                {t("見出し一覧に戻る")}
              </button>
              {article && (
                <>
                  <button
                    onClick={() =>
                      toggleSaved({
                        title: article.title,
                        articleUrl: article.url,
                        pubDate: "",
                        at: Date.now(),
                      })
                    }
                    className={`rounded-full px-3 py-1.5 text-xs ${
                      darkRead
                        ? "bg-neutral-800 text-neutral-200 hover:bg-neutral-700"
                        : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
                    }`}
                  >
                    {isSaved(article.url) ? <I18nText jp={"保存済み"} icon="star" /> : <I18nText jp={"保存する"} />}
                  </button>
                  <button
                    onClick={() => copyText(`${article.title}\n${article.url}`, "link")}
                    className={`rounded-full px-3 py-1.5 text-xs ${
                      darkRead
                        ? "bg-neutral-800 text-neutral-200 hover:bg-neutral-700"
                        : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
                    }`}
                  >
                    {copied === "link" ? t("コピーしました") : t("リンクをコピー")}
                  </button>
                  <button
                    onClick={() =>
                      copyText(article.paragraphs.join("\n"), "body")
                    }
                    className={`rounded-full px-3 py-1.5 text-xs ${
                      darkRead
                        ? "bg-neutral-800 text-neutral-200 hover:bg-neutral-700"
                        : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
                    }`}
                  >
                    {copied === "body" ? t("コピーしました") : t("本文をコピー")}
                  </button>
                </>
              )}
              <span className="flex-1" />
              <div className="flex overflow-hidden rounded-full bg-neutral-100 text-xs">
                {(["small", "medium", "large"] as FontSize[]).map((s) => (
                  <button
                    key={s}
                    onClick={() => {
                      setFontSize(s);
                      saveJson(FONT_KEY, s);
                    }}
                    className={`px-2.5 py-1.5 ${
                      fontSize === s
                        ? "bg-red-700 text-white"
                        : darkRead
                          ? "bg-neutral-800 text-neutral-300"
                          : "text-neutral-600"
                    }`}
                  >
                    {s === "small" ? t("小") : s === "medium" ? t("中") : t("大")}
                  </button>
                ))}
              </div>
              <button
                onClick={() => {
                  const v = !darkRead;
                  setDarkRead(v);
                  saveJson(DARK_KEY, v);
                }}
                className={`rounded-full px-3 py-1.5 text-xs ${
                  darkRead
                    ? "bg-neutral-800 text-neutral-200 hover:bg-neutral-700"
                    : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
                }`}
              >
                {darkRead ? t("明るい表示") : t("暗い表示")}
              </button>
            </div>
            {articleLoading && (
              <p className={`mt-3 text-sm ${darkRead ? "text-neutral-400" : "text-neutral-500"}`}>
                {t("記事を読み込んでいます…")}
              </p>
            )}
            {articleError && <p className="mt-3 text-sm text-red-600">{articleError}</p>}
            {article && (
              <article className={`mx-auto mt-3 ${phone ? "" : "max-w-2xl"}`}>
                <h1 className="text-lg font-bold leading-snug">{article.title}</h1>
                <p className={`mt-1 text-xs ${darkRead ? "text-neutral-400" : "text-neutral-500"}`}>
                  {article.dateText}
                  {article.source ? ` ／ ${article.source}` : ""}
                </p>
                {article.imageUrl && (
                  <img src={article.imageUrl} alt="" className="mt-3 w-full rounded-2xl object-cover" />
                )}
                <div className="mt-3 space-y-3">
                  {article.paragraphs.map((p, i) => (
                    <p
                      key={i}
                      className={`leading-relaxed ${fontClass} ${darkRead ? "text-neutral-200" : "text-neutral-800"}`}
                    >
                      {p}
                    </p>
                  ))}
                </div>
                {article.paragraphs.length === 0 && (
                  <p className={`mt-3 text-sm ${darkRead ? "text-neutral-400" : "text-neutral-500"}`}>
                    {t("この記事は本文をアプリ内で表示できませんでした。下のリンクから開いてください。")}
                  </p>
                )}
                <div className="mt-4 text-right">
                  <a
                    href={article.url}
                    target="_blank"
                    rel="noreferrer"
                    className={`text-[11px] underline ${darkRead ? "text-neutral-400 hover:text-neutral-200" : "text-neutral-500 hover:text-neutral-700"}`}
                  >
                    {t("Yahoo!ニュースで開く")}
                  </a>
                </div>
              </article>
            )}
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
            {loading && <p className="py-2 text-sm text-neutral-500">{t("読み込んでいます…")}</p>}
            {error && (
              <div className="py-2">
                <p className="text-sm text-red-600">{error}</p>
                <button
                  onClick={() => void load(cat)}
                  className="mt-2 rounded-full bg-neutral-100 px-3 py-1.5 text-xs text-neutral-700 hover:bg-neutral-200"
                >
                  {t("再試行")}
                </button>
              </div>
            )}
            {!loading && !error && shownItems.length === 0 && (
              <p className="py-2 text-sm text-neutral-500">{t("見出しがありません。")}</p>
            )}
            <ul className="divide-y divide-neutral-100">
              {shownItems.map((h) => {
                const watched = watchWords.some((w) => w && h.title.includes(w));
                const read = readSet.includes(h.articleUrl);
                return (
                  <li key={h.link} className="flex items-center gap-1">
                    <button
                      onClick={() => void openArticle(h)}
                      className={`flex min-w-0 flex-1 items-baseline gap-2 py-2.5 text-left hover:bg-neutral-50 ${read ? "opacity-55" : ""}`}
                    >
                      <span className="shrink-0 text-[11px] text-neutral-400">{fmtDate(h.pubDate)}</span>
                      <span className="text-sm leading-snug">
                        {watched && <span className="mr-1 rounded bg-amber-200 px-1 text-[10px] text-amber-900">{t("注目")}</span>}
                        {h.title}
                      </span>
                    </button>
                    <button
                      onClick={() => toggleSaved(h)}
                      className="shrink-0 rounded-full px-2 py-1 text-xs text-neutral-500 hover:bg-neutral-100"
                      title={t("保存する")}
                    >
                      {<LucideGlyph name="star" size={16} color={isSaved(h.articleUrl) ? "#f59e0b" : "#94a3b8"} />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
    </div>
  );
}
