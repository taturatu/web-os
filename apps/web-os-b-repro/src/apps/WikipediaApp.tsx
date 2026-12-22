import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { usePhoneLayout } from "../lib/phoneLayout";

/**
 * Wikipedia — a REAL app (2026-11-26 policy change): built on the
 * MediaWiki action API (ja.wikipedia.org, `origin=*` CORS, no key)
 * plus the Wikimedia featured feed for the home page. No proxy.
 *
 * Scope: article search + reading (extract HTML rendered in-app,
 * in-article /wiki/ links stay inside the app), today's featured
 * article and most-read list. Editing / login stay on wikipedia.org.
 */

const API = "https://ja.wikipedia.org/w/api.php";
const FEED = "https://api.wikimedia.org/feed/v1/wikipedia/ja/featured";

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

async function api<T>(params: Record<string, string>): Promise<T> {
  // formatversion=2 matters: it makes query.pages an ARRAY. Without it
  // pages is an object keyed by pageid and .slice/.map blow up (the
  // 2.0 search bug found in production verification, fixed in 2.1).
  const qs = new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params });
  const res = await fetchT(`${API}?${qs.toString()}`);
  if (!res.ok) throw new Error(`Wikipedia API ${res.status}`);
  return (await res.json()) as T;
}

function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="mx-auto my-8 max-w-md rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-center text-sm text-red-200">
      読み込みに失敗しました
      {error instanceof Error && error.message ? `（${error.message}）` : ""}
      {onRetry && (
        <div>
          <button className="mt-2 rounded bg-slate-700 px-3 py-1.5 text-slate-100 hover:bg-slate-600" onClick={onRetry}>
            再試行
          </button>
        </div>
      )}
    </div>
  );
}

function Loading() {
  return <div className="flex items-center justify-center py-16 text-sm text-slate-400">読み込み中…</div>;
}

function ArticleCard({ page, onOpen }: { page: WikiPage | FeedArticle; onOpen: (title: string) => void }) {
  const thumb = page.thumbnail?.source;
  const extract = (page as WikiPage).extract;
  return (
    <button
      className="flex w-full gap-3 rounded-lg border border-slate-700/80 bg-slate-800/60 px-3 py-2.5 text-left hover:border-sky-700 hover:bg-slate-800"
      onClick={() => onOpen(page.title)}
    >
      {thumb && <img src={thumb} alt="" className="h-14 w-14 shrink-0 rounded object-cover" loading="lazy" />}
      <span className="min-w-0">
        <span className="block truncate font-semibold text-sky-300">{page.title}</span>
        {extract && <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-slate-300">{extract}</span>}
      </span>
    </button>
  );
}

/* ---------------- Article view ---------------- */

function ArticleView({ title, onBack, onOpen }: { title: string; onBack: () => void; onOpen: (t: string) => void }) {
  const [page, setPage] = useState<WikiPage | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(true);
  const bodyRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ query?: { pages?: WikiPage[] } }>({
        action: "query",
        prop: "extracts|pageimages|description",
        titles: title,
        piprop: "original",
        redirects: "1",
      });
      const pages = data.query?.pages ?? [];
      if (!pages.length || (pages[0] as unknown as { missing?: boolean }).missing) {
        throw new Error("記事が見つかりませんでした");
      }
      setPage(pages[0]);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }, [title]);

  useEffect(() => {
    void load();
  }, [load]);

  // Keep in-article navigation inside the app: /wiki/<title> links
  // open the target article here instead of leaving the OS.
  const onBodyClick = (e: ReactMouseEvent) => {
    const a = (e.target as HTMLElement).closest("a");
    if (!a) return;
    const href = a.getAttribute("href") ?? "";
    const m = href.match(/\/wiki\/([^#?]+)/) || a.href.match(/ja\.wikipedia\.org\/wiki\/([^#?]+)/);
    if (m) {
      e.preventDefault();
      onOpen(decodeURIComponent(m[1]).replace(/_/g, " "));
    }
  };

  if (busy) return <Loading />;
  if (error || !page) return <ErrorBox error={error ?? new Error("記事が見つかりません")} onRetry={load} />;

  return (
    <div className="mx-auto w-full max-w-3xl px-3 py-3">
      <div className="mb-3 flex items-center gap-2">
        <button className="rounded bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700" onClick={onBack}>
          ← 戻る
        </button>
        <a
          className="ml-auto text-xs text-sky-400 hover:underline"
          href={`https://ja.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`}
          target="_blank"
          rel="noreferrer"
        >
          Wikipediaで開く ↗
        </a>
      </div>
      <h1 className="text-xl font-bold text-slate-100">{page.title}</h1>
      {page.description && <p className="mt-0.5 text-sm text-slate-400">{page.description}</p>}
      {page.original?.source && (
        <img src={page.original.source} alt="" className="mt-3 max-h-72 w-full rounded-lg object-cover" loading="lazy" />
      )}
      <div
        ref={bodyRef}
        onClick={onBodyClick}
        className="wiki-body mt-3 text-[15px] leading-relaxed text-slate-200 [&_a]:text-sky-400 [&_h2]:mb-1 [&_h2]:mt-5 [&_h2]:text-lg [&_h2]:font-bold [&_h3]:mb-1 [&_h3]:mt-4 [&_h3]:font-bold [&_img]:h-auto [&_img]:max-w-full [&_p]:my-2 [&_table]:my-3 [&_table]:block [&_table]:overflow-x-auto [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5"
        dangerouslySetInnerHTML={{ __html: page.extract ?? "" }}
      />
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

  const loadFeed = useCallback(async () => {
    setFeedError(null);
    try {
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, "0");
      const d = String(now.getDate()).padStart(2, "0");
      const res = await fetchT(`${FEED}/${y}/${m}/${d}`);
      if (!res.ok) throw new Error(`Feed API ${res.status}`);
      setFeed((await res.json()) as FeaturedFeed);
    } catch (e) {
      setFeedError(e);
    }
  }, []);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const runSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setSearchBusy(true);
    setSearchError(null);
    try {
      const data = await api<{ query?: { pages?: WikiPage[] } }>({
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

  const [recent, setRecent] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("webos.wikipedia.recent");
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === "string") : [];
    } catch {
      return [];
    }
  });
  const openArticle = (title: string) => {
    setRecent((prev) => {
      const next = [title, ...prev.filter((t) => t !== title)].slice(0, 8);
      try {
        localStorage.setItem("webos.wikipedia.recent", JSON.stringify(next));
      } catch { /* ignore */ }
      return next;
    });
    setView({ kind: "article", title });
  };

  const [randomBusy, setRandomBusy] = useState(false);
  const openRandom = async () => {
    setRandomBusy(true);
    setSearchError(null);
    try {
      const data = await api<{ query?: { random?: { title: string }[] } }>({
        action: "query",
        list: "random",
        rnnamespace: "0",
        rnlimit: "1",
      });
      const title = data.query?.random?.[0]?.title;
      if (!title) throw new Error("ランダム記事を取得できませんでした");
      openArticle(title);
    } catch (e) {
      setSearchError(e);
    } finally {
      setRandomBusy(false);
    }
  };

  if (view.kind === "article") {
    return (
      <div className="h-full overflow-y-auto bg-slate-950 text-slate-100">
        <ArticleView title={view.title} onBack={() => setView({ kind: "home" })} onOpen={openArticle} />
      </div>
    );
  }

  const mostRead = (feed?.mostread?.articles ?? []).slice(0, 10);

  return (
    <div className="h-full overflow-y-auto bg-slate-950 text-slate-100">
      <div className="mx-auto w-full max-w-3xl px-3 py-3">
        <div className={`flex gap-2 ${phone ? "flex-col" : "flex-row items-center"}`}>
          <div className="flex items-center gap-2">
            <span className="text-2xl">📖</span>
            <h1 className="text-lg font-bold">Wikipedia</h1>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">公式API・実アプリ</span>
            <button
              onClick={() => void openRandom()}
              disabled={randomBusy}
              className="shrink-0 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-50"
              title="ランダムな記事を開く"
            >
              🎲 ランダム
            </button>
          </div>
          <form
            className="flex min-w-0 flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch();
            }}
          >
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="記事を検索…"
              className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm outline-none focus:border-sky-500"
            />
            <button type="submit" className="shrink-0 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500">
              検索
            </button>
          </form>
        </div>

        {searchError ? (
          <ErrorBox error={searchError} onRetry={runSearch} />
        ) : searchBusy ? (
          <Loading />
        ) : results !== null ? (
          <div className="mt-4">
            <div className="mb-2 flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-300">「{query}」の検索結果（{results.length}件）</h2>
              <button
                className="ml-auto text-xs text-sky-400 hover:underline"
                onClick={() => {
                  setResults(null);
                  setQuery("");
                }}
              >
                クリア
              </button>
            </div>
            {results.length === 0 && <p className="py-6 text-center text-sm text-slate-500">見つかりませんでした</p>}
            <div className="flex flex-col gap-2">
              {results.map((p) => (
                <ArticleCard key={p.pageid} page={p} onOpen={openArticle} />
              ))}
            </div>
          </div>
        ) : (
          <>
            {recent.length > 0 && (
              <div className="mt-4">
                <h2 className="mb-2 text-sm font-semibold text-slate-300">🕘 最近開いた記事</h2>
                <div className="flex flex-wrap gap-1.5">
                  {recent.map((t) => (
                    <button
                      key={t}
                      className="rounded-full bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                      onClick={() => openArticle(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {feedError && <ErrorBox error={feedError} onRetry={loadFeed} />}
            {!feed && !feedError && <Loading />}
            {feed?.tfa && (
              <div className="mt-4">
                <h2 className="mb-2 text-sm font-semibold text-slate-300">⭐ 今日の選定記事</h2>
                <ArticleCard page={feed.tfa} onOpen={openArticle} />
              </div>
            )}
            {mostRead.length > 0 && (
              <div className="mt-5">
                <h2 className="mb-2 text-sm font-semibold text-slate-300">🔥 よく読まれている記事</h2>
                <div className="flex flex-col gap-2">
                  {mostRead.map((a) => (
                    <ArticleCard key={a.title} page={a} onOpen={openArticle} />
                  ))}
                </div>
              </div>
            )}
            <p className="mt-6 text-center text-xs text-slate-500">
              記事の編集・ログインは Wikipedia 本体で。内容は CC BY-SA ライセンスで提供されています。
            </p>
          </>
        )}
      </div>
    </div>
  );
}
