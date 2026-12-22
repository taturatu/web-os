import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";
import { isDevMode } from "../lib/devMode";

import { t } from "../lib/i18n";
import "./i18n/WikipediaApp";
import { I18nText } from "../components/I18nText";
/**
 * Wikipedia — a REAL app (2026-11-26 policy change): built on the
 * MediaWiki action API (ja.wikipedia.org, `origin=*` CORS, no key)
 * plus the Wikimedia featured feed for the home page. No proxy.
 *
 * Scope: article search + reading (extract HTML rendered in-app,
 * in-article /wiki/ links stay inside the app), today's featured
 * article and most-read list. Editing / login stay on wikipedia.org.
 */

type WikiLang = "ja" | "en" | "zh" | "ko" | "de" | "fr";
const WIKI_LANGS: WikiLang[] = ["ja", "en", "zh", "ko", "de", "fr"];
const apiBase = (lang: WikiLang) => `https://${lang}.wikipedia.org/w/api.php`;
const feedBase = (lang: WikiLang) => `https://api.wikimedia.org/feed/v1/wikipedia/${lang}/featured`;
const LANG_KEY = "webos.wikipedia.lang";
const FONT_KEY = "webos.wikipedia.fontSize";
const BOOKMARK_KEY = "webos.wikipedia.bookmarks.v1";
const SEARCHES_KEY = "webos.wikipedia.searches.v1";
const SERIF_KEY = "webos.wikipedia.serif.v1";
const COMFY_KEY = "webos.wikipedia.comfy.v1";
type FontSize = "sm" | "md" | "lg";
const FONT_PX: Record<FontSize, string> = { sm: "text-[14px]", md: "text-[15px]", lg: "text-[17px]" };

interface BookmarkEntry {
  title: string;
  lang: WikiLang;
  at: number;
}
interface SearchEntry {
  q: string;
  lang: WikiLang;
  at: number;
}
interface HistoryEntry {
  title: string;
  at: number;
}
function loadBookmarks(): BookmarkEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(BOOKMARK_KEY) ?? "[]") as BookmarkEntry[];
    return Array.isArray(v) ? v.filter((x) => x && x.title) : [];
  } catch {
    return [];
  }
}
function loadSearches(): SearchEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(SEARCHES_KEY) ?? "[]") as SearchEntry[];
    return Array.isArray(v) ? v.filter((x) => x && x.q) : [];
  } catch {
    return [];
  }
}

interface WikiPage {
  pageid: number;
  title: string;
  index?: number;
  extract?: string;
  description?: string;
  thumbnail?: { source: string; width: number; height: number };
  original?: { source: string };
  pageimage?: string;
}

interface FeedArticle {
  title: string;
  displaytitle?: string;
  extract?: string;
  thumbnail?: { source: string };
  views?: number;
}

interface FeaturedFeed {
  tfa?: FeedArticle;
  mostread?: { articles?: FeedArticle[] };
}

type View = { kind: "home" } | { kind: "article"; title: string };

/** Fetch with a hard timeout: a stalled connection must become the
 *  error + retry state, never an infinite spinner. */
async function fetchT(url: string, ms = 25000): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function api<T>(lang: WikiLang, params: Record<string, string>): Promise<T> {
  // formatversion=2 matters: it makes query.pages an ARRAY. Without it
  // pages is an object keyed by pageid and .slice/.map blow up (the
  // 2.0 search bug found in production verification, fixed in 2.1).
  const qs = new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params });
  const res = await fetchT(`${apiBase(lang)}?${qs.toString()}`);
  if (!res.ok) throw new Error(`Wikipedia API ${res.status}`);
  return (await res.json()) as T;
}

/** opensearch suggestions: [query, titles[], descriptions[], urls[]]. */
async function opensearch(lang: WikiLang, q: string): Promise<{ title: string; desc: string }[]> {
  const qs = new URLSearchParams({
    action: "opensearch",
    search: q,
    limit: "10",
    namespace: "0",
    format: "json",
    origin: "*",
  });
  const res = await fetchT(`${apiBase(lang)}?${qs.toString()}`);
  if (!res.ok) throw new Error(`Wikipedia API ${res.status}`);
  const data = (await res.json()) as [string, string[], string[], string[]];
  const titles = data[1] ?? [];
  const descs = data[2] ?? [];
  return titles.map((title, i) => ({ title, desc: descs[i] ?? "" }));
}

function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="mx-auto my-8 max-w-md rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-center text-sm text-red-200">
      {t("読み込みに失敗しました")}{isDevMode() && error instanceof Error && error.message ? `（${error.message}）` : ""}
      {onRetry && (
        <div>
          <button className="mt-2 rounded bg-slate-700 px-3 py-1.5 text-slate-800 dark:text-slate-100 hover:bg-slate-600" onClick={onRetry}>
            {t("再試行")}</button>
        </div>
      )}
    </div>
  );
}

function Loading() {
  return <div className="flex items-center justify-center py-16 text-sm text-slate-500 dark:text-slate-400">{t("読み込み中…")}</div>;
}

function ArticleCard({ page, onOpen }: { page: WikiPage | FeedArticle; onOpen: (title: string) => void }) {
  const thumb = page.thumbnail?.source;
  const extract = (page as WikiPage).extract;
  return (
    <button
      className="flex w-full gap-3 rounded-lg border border-slate-700/80 bg-slate-100 dark:bg-slate-800/60 px-3 py-2.5 text-left hover:border-sky-700 hover:bg-slate-100 dark:bg-slate-800"
      onClick={() => onOpen(page.title)}
    >
      {thumb && <img src={thumb} alt="" className="h-14 w-14 shrink-0 rounded object-cover" loading="lazy" />}
      <span className="min-w-0">
        <span className="block truncate font-semibold text-sky-300">{page.title}</span>
        {extract && <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-slate-600 dark:text-slate-300">{extract}</span>}
      </span>
    </button>
  );
}

/* ---------------- Article view ---------------- */

interface TocEntry {
  level: number;
  text: string;
  id: string;
}

function ArticleView({
  title,
  lang,
  onBack,
  onOpen,
  isBookmarked,
  onToggleBookmark,
  canBack,
  canForward,
  onNavBack,
  onNavForward,
}: {
  title: string;
  lang: WikiLang;
  onBack: () => void;
  onOpen: (t: string) => void;
  isBookmarked: boolean;
  onToggleBookmark: () => void;
  canBack: boolean;
  canForward: boolean;
  onNavBack: () => void;
  onNavForward: () => void;
}) {
  const [page, setPage] = useState<WikiPage | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(true);
  const bodyRef = useRef<HTMLDivElement>(null);
  // W3 (2.3): TOC, font size, image lightbox, related articles.
  const [toc, setToc] = useState<TocEntry[]>([]);
  const [tocOpen, setTocOpen] = useState(false);
  const [fontSize, setFontSize] = useState<FontSize>(() => {
    try {
      const v = localStorage.getItem(FONT_KEY);
      return v === "sm" || v === "lg" ? v : "md";
    } catch {
      return "md";
    }
  });
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [related, setRelated] = useState<WikiPage[]>([]);
  /* B11: in-article find, serif/comfy reading options, link copy. */
  const [findQuery, setFindQuery] = useState("");
  const [findCount, setFindCount] = useState<number | null>(null);
  const [serif, setSerif] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SERIF_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [comfy, setComfy] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COMFY_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [linkCopied, setLinkCopied] = useState(false);
  /* Cycle3: reading progress, back-to-top, reading-time estimate. */
  const articleRootRef = useRef<HTMLDivElement>(null);
  const scrollBoxRef = useRef<HTMLElement | null>(null);
  const [readProgress, setReadProgress] = useState(0);
  const [showTopBtn, setShowTopBtn] = useState(false);
  const [readStats, setReadStats] = useState<{ chars: number; minutes: number } | null>(null);

  const findIdxRef = useRef(-1);
  const runFind = useCallback(
    (next: boolean) => {
      const q = findQuery.trim();
      const root = bodyRef.current;
      if (!q || !root) return;
      const text = root.textContent ?? "";
      const count = text.split(q).length - 1;
      setFindCount(count);
      if (count === 0) return;
      // Collect matching text nodes and jump to the next/previous one.
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) =>
          n.textContent && n.textContent.includes(q)
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_REJECT,
      });
      const nodes: Text[] = [];
      let cur: Node | null;
      while ((cur = walker.nextNode())) nodes.push(cur as Text);
      if (nodes.length === 0) return;
      findIdxRef.current = next
        ? (findIdxRef.current + 1) % nodes.length
        : (findIdxRef.current - 1 + nodes.length) % nodes.length;
      const node = nodes[findIdxRef.current];
      const start = node.textContent?.indexOf(q) ?? 0;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + q.length);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      (node.parentElement as HTMLElement | null)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    },
    [findQuery],
  );

  const copyArticleLink = useCallback(() => {
    const url = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
    void navigator.clipboard
      ?.writeText(url)
      .then(() => {
        setLinkCopied(true);
        window.setTimeout(() => setLinkCopied(false), 1500);
      })
      .catch(() => {});
  }, [lang, title]);

  const exportArticleText = useCallback(() => {
    const root = bodyRef.current;
    if (!root) return;
    const text = `${title}\n\n${(root.innerText ?? "").trim()}`;
    const blob = new Blob([text], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${title}.txt`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, [title]);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ query?: { pages?: WikiPage[] } }>(lang, {
        action: "query",
        prop: "extracts|pageimages|description",
        titles: title,
        piprop: "original",
        redirects: "1",
      });
      const pages = data.query?.pages ?? [];
      if (!pages.length || (pages[0] as unknown as { missing?: boolean }).missing) {
        throw new Error(t("記事が見つかりませんでした"));
      }
      setPage(pages[0]);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }, [title, lang]);

  useEffect(() => {
    void load();
  }, [load]);

  // Track scrolling of the app's scroll container (the parent
  // overflow-y-auto box) to drive the progress bar / top button.
  useEffect(() => {
    const box = articleRootRef.current?.parentElement ?? null;
    scrollBoxRef.current = box;
    if (!box) return;
    const onScroll = () => {
      const max = box.scrollHeight - box.clientHeight;
      setReadProgress(max > 0 ? Math.min(100, Math.round((box.scrollTop / max) * 100)) : 0);
      setShowTopBtn(box.scrollTop > 600);
    };
    onScroll();
    box.addEventListener("scroll", onScroll, { passive: true });
    return () => box.removeEventListener("scroll", onScroll);
  }, [page]);

  const scrollToTop = useCallback(() => {
    scrollBoxRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // Build the table of contents from the rendered headings (no extra
  // API call). Runs after the extract HTML is in the DOM.
  useEffect(() => {
    if (!page || !bodyRef.current) {
      setToc([]);
      setReadStats(null);
      return;
    }
    const raf = requestAnimationFrame(() => {
      const root = bodyRef.current;
      if (!root) return;
      const chars = (root.textContent ?? "").replace(/\s+/g, "").length;
      setReadStats(chars > 0 ? { chars, minutes: Math.max(1, Math.ceil(chars / 500)) } : null);
      const entries: TocEntry[] = [];
      root.querySelectorAll("h2, h3").forEach((h, i) => {
        if (!h.id) h.id = `wiki-sec-${i}`;
        const text = (h.textContent ?? "").replace(/\[編集\]/g, "").replace(/\[edit\]/gi, "").trim();
        if (text) entries.push({ level: h.tagName === "H2" ? 2 : 3, text, id: h.id });
      });
      setToc(entries);
    });
    return () => cancelAnimationFrame(raf);
  }, [page]);

  // Related articles via MediaWiki's morelike search (best effort —
  // the section simply stays hidden when it fails).
  useEffect(() => {
    let cancelled = false;
    setRelated([]);
    (async () => {
      try {
        const data = await api<{ query?: { pages?: WikiPage[] } }>(lang, {
          action: "query",
          generator: "search",
          gsrsearch: `morelike:${title}`,
          gsrnamespace: "0",
          gsrlimit: "6",
          prop: "pageimages|description",
          pithumbsize: "200",
        });
        if (cancelled) return;
        const pages = (data.query?.pages ?? [])
          .slice()
          .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
          .filter((p) => p.title !== title);
        setRelated(pages);
      } catch {
        /* related is optional */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [title, lang]);

  const changeFontSize = (v: FontSize) => {
    setFontSize(v);
    try {
      localStorage.setItem(FONT_KEY, v);
    } catch { /* ignore */ }
  };

  // Keep in-article navigation inside the app: /wiki/<title> links
  // open the target article here instead of leaving the OS. Images
  // open the lightbox; footnote anchors (#cite…) go nowhere.
  const onBodyClick = (e: ReactMouseEvent) => {
    const img = (e.target as HTMLElement).closest("img");
    if (img) {
      e.preventDefault();
      const src = img.getAttribute("src") ?? "";
      // Thumb URL -> original: drop the trailing size segment.
      const original = src.includes("/thumb/")
        ? src.replace(/\/[^/]+$/, "")
        : src;
      setLightbox(original || src);
      return;
    }
    const a = (e.target as HTMLElement).closest("a");
    if (!a) return;
    const href = a.getAttribute("href") ?? "";
    if (href.startsWith("#")) {
      e.preventDefault();
      return;
    }
    const m = href.match(/\/wiki\/([^#?]+)/) || a.href.match(/(?:ja|en|zh|ko|de|fr)\.wikipedia\.org\/wiki\/([^#?]+)/);
    if (m) {
      e.preventDefault();
      onOpen(decodeURIComponent(m[1]).replace(/_/g, " "));
    }
  };

  if (busy) return <Loading />;
  if (error || !page) return <ErrorBox error={error ?? new Error(t("記事が見つかりません"))} onRetry={load} />;

  return (
    <div ref={articleRootRef} className={`mx-auto w-full px-3 py-3 ${comfy ? "max-w-2xl" : "max-w-3xl"}`}>
      <div className="sticky top-0 z-30 -mx-3 mb-2 h-1 bg-slate-700/30" aria-hidden="true">
        <div className="h-full bg-sky-500 transition-[width] duration-150" style={{ width: `${readProgress}%` }} />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button className="rounded bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-700" onClick={onBack}>
          {t("← 戻る")}</button>
        <button
          className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-700 disabled:opacity-40"
          onClick={onNavBack}
          disabled={!canBack}
          title={t("前の記事へ")}
        >
          ◀
        </button>
        <button
          className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-700 disabled:opacity-40"
          onClick={onNavForward}
          disabled={!canForward}
          title={t("次の記事へ")}
        >
          <LucideGlyph name="play" size={13} />
        </button>
        <button
          className={`rounded px-3 py-1.5 text-sm ${isBookmarked ? "bg-amber-500 text-white hover:bg-amber-400" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-700"}`}
          onClick={onToggleBookmark}
        >
          {isBookmarked ? <I18nText jp={"ブックマーク済み"} /> : <I18nText jp={"ブックマーク"} />}</button>
        <button
          className="rounded bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-700"
          onClick={copyArticleLink}
        >
          {linkCopied ? t("コピーしました") : t("リンクをコピー")}</button>
        <button
          className="rounded bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-700"
          onClick={exportArticleText}
        >
          {t("テキストで保存")}</button>
        <div className="ml-auto flex items-center gap-1" role="group" aria-label={t("文字サイズ")}>
          {(["sm", "md", "lg"] as FontSize[]).map((v) => (
            <button
              key={v}
              onClick={() => changeFontSize(v)}
              className={`rounded px-2 py-1 text-xs ${
                fontSize === v ? "bg-sky-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-700"
              }`}
            >
              {v === "sm" ? t("小") : v === "md" ? t("標準") : t("大")}
            </button>
          ))}
        </div>
        <button
          className={`rounded px-2 py-1 text-xs ${serif ? "bg-sky-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-700"}`}
          onClick={() => {
            const v = !serif;
            setSerif(v);
            try {
              localStorage.setItem(SERIF_KEY, v ? "1" : "0");
            } catch { /* ignore */ }
          }}
        >
          {t("明朝体")}</button>
        <button
          className={`rounded px-2 py-1 text-xs ${comfy ? "bg-sky-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-700"}`}
          onClick={() => {
            const v = !comfy;
            setComfy(v);
            try {
              localStorage.setItem(COMFY_KEY, v ? "1" : "0");
            } catch { /* ignore */ }
          }}
        >
          {t("読みやすい幅")}</button>
        <a
          className="text-xs text-sky-400 hover:underline"
          href={`https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`}
          target="_blank"
          rel="noreferrer"
        >
          {<I18nText jp={"Wikipediaで開く"} />}</a>
      </div>
      <div className="mb-3 flex items-center gap-2">
        <input
          value={findQuery}
          onChange={(e) => {
            setFindQuery(e.target.value);
            setFindCount(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") runFind(true);
          }}
          placeholder={t("記事内を検索")}
          aria-label={t("記事内を検索")}
          className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-sm outline-none focus:border-sky-500"
        />
        <button
          className="rounded bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-700"
          onClick={() => runFind(true)}
        >
          {t("次を検索")}</button>
        {findCount !== null && (
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {findCount} {t("件")}
          </span>
        )}
      </div>
      <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">{page.title}</h1>
      {page.description && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{page.description}</p>}
      {readStats && (
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {t("約")}{readStats.minutes}{t("分で読めます")} ・ {readStats.chars.toLocaleString()}{t("文字")} ・ {readProgress}%
        </p>
      )}
      {toc.length > 0 && (
        <div className="mt-3 rounded-lg border border-slate-700/80 bg-slate-800/50">
          <button
            className="flex w-full items-center px-3 py-2 text-left text-sm font-semibold text-slate-700 dark:text-slate-200"
            onClick={() => setTocOpen((v) => !v)}
          >
            {t("目次")}<span className="ml-auto text-xs text-slate-500 dark:text-slate-400">{tocOpen ? "▲" : "▼"}</span>
          </button>
          {tocOpen && (
            <ul className="border-t border-slate-700/60 px-3 py-2">
              {toc.map((entry) => (
                <li key={entry.id} className={entry.level === 3 ? "pl-4" : ""}>
                  <button
                    className="py-0.5 text-left text-[13px] text-sky-300 hover:underline"
                    onClick={() => {
                      document.getElementById(entry.id)?.scrollIntoView({ behavior: "smooth" });
                    }}
                  >
                    {entry.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {page.original?.source && (
        <img
          src={page.original.source}
          alt=""
          className="mt-3 max-h-72 w-full cursor-zoom-in rounded-lg object-cover"
          loading="lazy"
          onClick={() => setLightbox(page.original?.source ?? null)}
        />
      )}
      <div
        ref={bodyRef}
        onClick={onBodyClick}
        style={serif ? { fontFamily: "'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif JP', serif" } : undefined}
        className={`wiki-body mt-3 ${FONT_PX[fontSize]} ${comfy ? "leading-loose" : "leading-relaxed"} text-slate-700 dark:text-slate-200 [&_.references]:text-xs [&_a]:text-sky-400 [&_h2]:mb-1 [&_h2]:mt-5 [&_h2]:text-lg [&_h2]:font-bold [&_h3]:mb-1 [&_h3]:mt-4 [&_h3]:font-bold [&_img]:h-auto [&_img]:max-w-full [&_p]:my-2 [&_table]:my-3 [&_table]:block [&_table]:overflow-x-auto [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5`}
        dangerouslySetInnerHTML={{ __html: page.extract ?? "" }}
      />
      {related.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("関連記事")}</h2>
          <div className="flex flex-col gap-2">
            {related.map((p) => (
              <ArticleCard key={p.pageid} page={p} onOpen={onOpen} />
            ))}
          </div>
        </div>
      )}
      {showTopBtn && (
        <button
          className="fixed bottom-6 right-6 z-40 rounded-full bg-sky-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-lg hover:bg-sky-500"
          onClick={scrollToTop}
          title={t("先頭へ戻る")}
        >
          <span className="inline-flex items-center gap-1"><LucideGlyph name="chevron-up" size={12} /> {t("トップ")}</span></button>
      )}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setLightbox(null)}
        >
          <img src={lightbox} alt="" className="max-h-full max-w-full rounded-lg object-contain" />
          <button
            className="absolute right-4 top-4 rounded-full bg-white/15 px-3 py-1.5 text-sm text-white hover:bg-white/25"
            onClick={() => setLightbox(null)}
          >
            {<I18nText jp={"閉じる"} />}</button>
        </div>
      )}
    </div>
  );
}

/* ---------------- Root ---------------- */

export default function WikipediaApp() {
  const phone = usePhoneLayout();
  const [view, setView] = useState<View>({ kind: "home" });
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<WikiPage[] | null>(null);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState<unknown>(null);
  const [feed, setFeed] = useState<FeaturedFeed | null>(null);
  const [feedError, setFeedError] = useState<unknown>(null);
  // W3 (2.3): Japanese / English Wikipedia switch.
  // B11: extended to six languages (ja/en/zh/ko/de/fr).
  const [lang, setLang] = useState<WikiLang>(() => {
    try {
      const v = localStorage.getItem(LANG_KEY) as WikiLang | null;
      return v && WIKI_LANGS.includes(v) ? v : "ja";
    } catch {
      return "ja";
    }
  });
  // W3 (2.3): live search suggestions (opensearch API).
  const [suggestions, setSuggestions] = useState<{ title: string; desc: string }[]>([]);
  const suggestTimer = useRef<number | null>(null);
  const recentKey = `webos.wikipedia.recent.${lang}`;

  const loadFeed = useCallback(async () => {
    setFeedError(null);
    try {
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, "0");
      const d = String(now.getDate()).padStart(2, "0");
      const res = await fetchT(`${feedBase(lang)}/${y}/${m}/${d}`);
      if (!res.ok) throw new Error(`Feed API ${res.status}`);
      setFeed((await res.json()) as FeaturedFeed);
    } catch (e) {
      setFeedError(e);
    }
  }, [lang]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const onQueryChange = (v: string) => {
    setQuery(v);
    if (suggestTimer.current) window.clearTimeout(suggestTimer.current);
    const q = v.trim();
    if (!q) {
      setSuggestions([]);
      return;
    }
    suggestTimer.current = window.setTimeout(() => {
      void (async () => {
        try {
          setSuggestions(await opensearch(lang, q));
        } catch {
          setSuggestions([]);
        }
      })();
    }, 300);
  };

  const changeLang = (v: WikiLang) => {
    setLang(v);
    setResults(null);
    setSuggestions([]);
    setFeed(null);
    try {
      localStorage.setItem(LANG_KEY, v);
    } catch { /* ignore */ }
  };

  const runSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setSuggestions([]);
    setSearchBusy(true);
    setSearchError(null);
    setSearches((prev) => {
      const next = [
        { q, lang, at: Date.now() },
        ...prev.filter((s) => !(s.q === q && s.lang === lang)),
      ].slice(0, 30);
      try {
        localStorage.setItem(SEARCHES_KEY, JSON.stringify(next));
      } catch { /* ignore */ }
      return next;
    });
    try {
      const data = await api<{ query?: { pages?: WikiPage[] } }>(lang, {
        action: "query",
        generator: "search",
        gsrsearch: q,
        gsrnamespace: "0",
        gsrlimit: "20",
        prop: "extracts|pageimages",
        exintro: "1",
        explaintext: "1",
        pithumbsize: "200",
      });
      // Keep the API's relevance order (generator=search ranks via `index`).
      const pages = (data.query?.pages ?? []).slice().sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      setResults(pages);
    } catch (e) {
      setSearchError(e);
    } finally {
      setSearchBusy(false);
    }
  };

  /* B11: bookmarks / search history / home tabs / nav stack. */
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>(loadBookmarks);
  const [searches, setSearches] = useState<SearchEntry[]>(loadSearches);
  const [homeTab, setHomeTab] = useState<"home" | "bookmarks" | "history">("home");
  /* Cycle3: bookmark title filter. */
  const [bookmarkFilter, setBookmarkFilter] = useState("");
  const [navStack, setNavStack] = useState<string[]>([]);
  const [navIdx, setNavIdx] = useState(-1);

  const toggleBookmark = useCallback(
    (title: string) => {
      setBookmarks((prev) => {
        const has = prev.some((b) => b.title === title && b.lang === lang);
        const next = has
          ? prev.filter((b) => !(b.title === title && b.lang === lang))
          : [{ title, lang, at: Date.now() }, ...prev];
        try {
          localStorage.setItem(BOOKMARK_KEY, JSON.stringify(next));
        } catch { /* ignore */ }
        return next;
      });
    },
    [lang],
  );

  const [recent, setRecent] = useState<HistoryEntry[]>([]);
  // Recently-opened is kept per language (ja keeps the legacy key so
  // existing history survives). B11: entries carry a timestamp;
  // legacy string entries are upgraded on read.
  useEffect(() => {
    try {
      const key = lang === "ja" ? "webos.wikipedia.recent" : recentKey;
      const raw = localStorage.getItem(key);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      const entries: HistoryEntry[] = Array.isArray(parsed)
        ? parsed
            .map((e) =>
              typeof e === "string"
                ? { title: e, at: 0 }
                : e && typeof e === "object" && typeof (e as HistoryEntry).title === "string"
                  ? { title: (e as HistoryEntry).title, at: (e as HistoryEntry).at || 0 }
                  : null,
            )
            .filter((e): e is HistoryEntry => e !== null)
        : [];
      setRecent(entries);
    } catch {
      setRecent([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);
  const openArticle = (title: string) => {
    setRecent((prev) => {
      const next = [{ title, at: Date.now() }, ...prev.filter((e) => e.title !== title)].slice(0, 30);
      try {
        const key = lang === "ja" ? "webos.wikipedia.recent" : recentKey;
        localStorage.setItem(key, JSON.stringify(next));
      } catch { /* ignore */ }
      return next;
    });
    setNavStack((prev) => {
      const base = prev.slice(0, navIdx + 1);
      const next = [...base, title];
      setNavIdx(next.length - 1);
      return next;
    });
    setView({ kind: "article", title });
  };
  const navBack = () => {
    if (navIdx <= 0) return;
    const next = navIdx - 1;
    setNavIdx(next);
    setView({ kind: "article", title: navStack[next] });
  };
  const navForward = () => {
    if (navIdx >= navStack.length - 1) return;
    const next = navIdx + 1;
    setNavIdx(next);
    setView({ kind: "article", title: navStack[next] });
  };

  const [randomBusy, setRandomBusy] = useState(false);
  const openRandom = async () => {
    setRandomBusy(true);
    setSearchError(null);
    try {
      const data = await api<{ query?: { random?: { title: string }[] } }>(lang, {
        action: "query",
        list: "random",
        rnnamespace: "0",
        rnlimit: "1",
      });
      const title = data.query?.random?.[0]?.title;
      if (!title) throw new Error(t("ランダム記事を取得できませんでした"));
      openArticle(title);
    } catch (e) {
      setSearchError(e);
    } finally {
      setRandomBusy(false);
    }
  };

  if (view.kind === "article") {
    return (
      <div className="h-full overflow-y-auto bg-slate-950 text-slate-800 dark:text-slate-100">
        <ArticleView
          title={view.title}
          lang={lang}
          onBack={() => setView({ kind: "home" })}
          onOpen={openArticle}
          isBookmarked={bookmarks.some((b) => b.title === view.title && b.lang === lang)}
          onToggleBookmark={() => toggleBookmark(view.title)}
          canBack={navIdx > 0}
          canForward={navIdx < navStack.length - 1}
          onNavBack={navBack}
          onNavForward={navForward}
        />
      </div>
    );
  }

  const mostRead = (feed?.mostread?.articles ?? []).slice(0, 10);

  return (
    <div className="h-full overflow-y-auto bg-slate-950 text-slate-800 dark:text-slate-100">
      <div className="mx-auto w-full max-w-3xl px-3 py-3">
        <div className={`flex gap-2 ${phone ? "flex-col" : "flex-row items-center"}`}>
          <div className="flex items-center gap-2">
            <LucideGlyph name="book-open" size={24} />
            <h1 className="text-lg font-bold">Wikipedia</h1>
            <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-500 dark:text-slate-400">{t("実アプリ")}</span>
            <button
              onClick={() => void openRandom()}
              disabled={randomBusy}
              className="shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-700 disabled:opacity-50"
              title={t("ランダムな記事を開く")}
            >
              {<I18nText jp={"ランダム"} />}</button>
            <select
              value={lang}
              onChange={(e) => changeLang(e.target.value as WikiLang)}
              className="shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200 ring-1 ring-slate-600 outline-none"
              aria-label={t("言語")}
            >
              <option value="ja">{t("日本語")}</option>
              <option value="en">English</option>
              <option value="zh">中文</option>
              <option value="ko">한국어</option>
              <option value="de">Deutsch</option>
              <option value="fr">Français</option>
            </select>
          </div>
          <form
            className="relative flex min-w-0 flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch();
            }}
          >
            <input
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder={t("記事を検索…")}
              className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm outline-none focus:border-sky-500"
            />
            <button type="submit" className="shrink-0 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500">
              {t("検索")}</button>
            {suggestions.length > 0 && results === null && (
              <ul className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-slate-600 bg-slate-50 dark:bg-slate-900 shadow-2xl">
                {suggestions.map((s) => (
                  <li key={s.title}>
                    <button
                      type="button"
                      className="block w-full px-3 py-2 text-left hover:bg-slate-100 dark:bg-slate-800"
                      onClick={() => {
                        setSuggestions([]);
                        openArticle(s.title);
                      }}
                    >
                      <span className="block truncate text-sm text-slate-800 dark:text-slate-100">{s.title}</span>
                      {s.desc && <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{s.desc}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>
        </div>

        {results === null && !searchBusy && !searchError && (
          <div className="mt-3 flex gap-1.5">
            {(
              [
                ["home", t("ホーム")],
                ["bookmarks", t("ブックマーク")],
                ["history", t("履歴")],
              ] as ["home" | "bookmarks" | "history", string][]
            ).map(([v, label]) => (
              <button
                key={v}
                onClick={() => setHomeTab(v)}
                className={`rounded-full px-3 py-1.5 text-xs ${
                  homeTab === v ? "bg-sky-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-700"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {searchError ? (
          <ErrorBox error={searchError} onRetry={runSearch} />
        ) : searchBusy ? (
          <Loading />
        ) : results !== null ? (
          <div className="mt-4">
            <div className="mb-2 flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-600 dark:text-slate-300">「{query}{t("」の検索結果（")}{results.length}{t("件）")}</h2>
              <button
                className="ml-auto text-xs text-sky-400 hover:underline"
                onClick={() => {
                  setResults(null);
                  setQuery("");
                }}
              >
                {t("クリア")}</button>
            </div>
            {results.length === 0 && <p className="py-6 text-center text-sm text-slate-500">{t("見つかりませんでした")}</p>}
            <div className="flex flex-col gap-2">
              {results.map((p) => (
                <ArticleCard key={p.pageid} page={p} onOpen={openArticle} />
              ))}
            </div>
          </div>
        ) : homeTab === "bookmarks" ? (
          <div className="mt-4">
            {bookmarks.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-500">{t("ブックマークはまだありません。")}</p>
            )}
            {bookmarks.length > 0 && (
              <div className="mb-2 flex items-center gap-2">
                <input
                  value={bookmarkFilter}
                  onChange={(e) => setBookmarkFilter(e.target.value)}
                  placeholder={t("ブックマークを絞り込み…")}
                  aria-label={t("ブックマークを絞り込み…")}
                  className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-sm outline-none focus:border-sky-500"
                />
                <span className="shrink-0 text-xs text-slate-500">
                  {bookmarks.filter((b) => b.title.toLowerCase().includes(bookmarkFilter.trim().toLowerCase())).length}
                  {" / "}
                  {bookmarks.length}
                  {t("件")}
                </span>
                <button
                  className="shrink-0 text-xs text-sky-400 hover:underline"
                  onClick={() => {
                    setBookmarks([]);
                    setBookmarkFilter("");
                    try {
                      localStorage.setItem(BOOKMARK_KEY, "[]");
                    } catch { /* ignore */ }
                  }}
                >
                  {t("ブックマークをすべて消す")}</button>
              </div>
            )}
            {bookmarks.length > 0 &&
              bookmarks.filter((b) => b.title.toLowerCase().includes(bookmarkFilter.trim().toLowerCase())).length === 0 && (
                <p className="py-6 text-center text-sm text-slate-500">{t("該当するブックマークがありません")}</p>
              )}
            <div className="flex flex-col gap-2">
              {bookmarks
                .filter((b) => b.title.toLowerCase().includes(bookmarkFilter.trim().toLowerCase()))
                .map((b) => (
                <div
                  key={`${b.lang}:${b.title}`}
                  className="flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-100 dark:bg-slate-800/60 px-3 py-2.5"
                >
                  <button
                    className="min-w-0 flex-1 text-left"
                    onClick={() => {
                      if (b.lang !== lang) changeLang(b.lang);
                      openArticle(b.title);
                    }}
                  >
                    <span className="block truncate font-semibold text-sky-300">{b.title}</span>
                    <span className="block text-[11px] text-slate-500">
                      {b.lang}
                      {b.at > 0 && ` ・ ${new Date(b.at).toLocaleDateString()}`}
                    </span>
                  </button>
                  <button
                    className="shrink-0 rounded bg-slate-700 px-2 py-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-600"
                    onClick={() => {
                      setBookmarks((prev) => {
                        const next = prev.filter((x) => !(x.title === b.title && x.lang === b.lang));
                        try {
                          localStorage.setItem(BOOKMARK_KEY, JSON.stringify(next));
                        } catch { /* ignore */ }
                        return next;
                      });
                    }}
                    title={t("削除")}
                  >
                    <LucideGlyph name="x" size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : homeTab === "history" ? (
          <div className="mt-4 space-y-5">
            <div>
              <div className="mb-2 flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-600 dark:text-slate-300">{t("読んだ記事")}</h2>
                {recent.length > 0 && (
                  <button
                    className="ml-auto text-xs text-sky-400 hover:underline"
                    onClick={() => {
                      setRecent([]);
                      try {
                        const key = lang === "ja" ? "webos.wikipedia.recent" : recentKey;
                        localStorage.setItem(key, "[]");
                      } catch { /* ignore */ }
                    }}
                  >
                    {t("履歴をすべて消す")}</button>
                )}
              </div>
              {recent.length === 0 && (
                <p className="py-3 text-sm text-slate-500">{t("履歴はまだありません。")}</p>
              )}
              <div className="flex flex-col gap-1.5">
                {recent.map((e) => (
                  <div
                    key={e.title}
                    className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-800/60 px-3 py-2"
                  >
                    <button className="min-w-0 flex-1 truncate text-left text-sm text-slate-700 dark:text-slate-200" onClick={() => openArticle(e.title)}>
                      {e.title}
                    </button>
                    {e.at > 0 && (
                      <span className="shrink-0 text-[11px] text-slate-500">
                        {new Date(e.at).toLocaleDateString()}
                      </span>
                    )}
                    <button
                      className="shrink-0 rounded bg-slate-700 px-2 py-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-600"
                      onClick={() => {
                        const next = recent.filter((x) => x.title !== e.title);
                        setRecent(next);
                        try {
                          const key = lang === "ja" ? "webos.wikipedia.recent" : recentKey;
                          localStorage.setItem(key, JSON.stringify(next));
                        } catch { /* ignore */ }
                      }}
                      title={t("削除")}
                    >
                      <LucideGlyph name="x" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-2 flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-600 dark:text-slate-300">{t("検索履歴")}</h2>
                {searches.length > 0 && (
                  <button
                    className="ml-auto text-xs text-sky-400 hover:underline"
                    onClick={() => {
                      setSearches([]);
                      try {
                        localStorage.setItem(SEARCHES_KEY, "[]");
                      } catch { /* ignore */ }
                    }}
                  >
                    {t("検索履歴をすべて消す")}</button>
                )}
              </div>
              {searches.length === 0 && (
                <p className="py-3 text-sm text-slate-500">{t("検索履歴はまだありません。")}</p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {searches.map((s, i) => (
                  <span
                    key={`${s.q}-${i}`}
                    className="inline-flex items-center gap-1 rounded-full bg-white/5 py-1 pl-3 pr-1.5 text-xs text-slate-700 dark:text-slate-200"
                  >
                    <button
                      onClick={() => {
                        if (s.lang !== lang) changeLang(s.lang);
                        setQuery(s.q);
                      }}
                    >
                      {s.q}
                      <span className="ml-1 text-slate-500">{s.lang}</span>
                    </button>
                    <button
                      className="rounded-full px-1 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:text-slate-200"
                      onClick={() => {
                        const next = searches.filter((_, j) => j !== i);
                        setSearches(next);
                        try {
                          localStorage.setItem(SEARCHES_KEY, JSON.stringify(next));
                        } catch { /* ignore */ }
                      }}
                      title={t("削除")}
                    >
                      <LucideGlyph name="x" size={14} />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            {recent.length > 0 && (
              <div className="mt-4">
                <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{<I18nText jp={"最近開いた記事"} />}</h2>
                <div className="flex flex-wrap gap-1.5">
                  {recent.slice(0, 8).map((e) => (
                    <button
                      key={e.title}
                      className="rounded-full bg-white/5 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-white/10"
                      onClick={() => openArticle(e.title)}
                    >
                      {e.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {feedError && <ErrorBox error={feedError} onRetry={loadFeed} />}
            {!feed && !feedError && <Loading />}
            {feed?.tfa && (
              <div className="mt-4">
                <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{<I18nText jp={"今日の選定記事"} />}</h2>
                <ArticleCard page={feed.tfa} onOpen={openArticle} />
              </div>
            )}
            {mostRead.length > 0 && (
              <div className="mt-5">
                <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{<I18nText jp={"よく読まれている記事"} />}</h2>
                <div className="flex flex-col gap-2">
                  {mostRead.map((a) => (
                    <ArticleCard key={a.title} page={a} onOpen={openArticle} />
                  ))}
                </div>
              </div>
            )}
            <p className="mt-6 text-center text-xs text-slate-500">
              {t("記事の編集・ログインは Wikipedia 本体で。内容は CC BY-SA ライセンスで提供されています。")}</p>
          </>
        )}
      </div>
    </div>
  );
}
