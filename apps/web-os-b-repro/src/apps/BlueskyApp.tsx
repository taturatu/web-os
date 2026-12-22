import { useCallback, useEffect, useState } from "react";
import { usePhoneLayout } from "../lib/phoneLayout";

/**
 * Bluesky — a REAL app (2026-11-26 policy change): built on the
 * public AT Protocol appview API (api.bsky.app/xrpc), unauthenticated.
 * No proxy, no API key, no OAuth.
 *
 * Scope: public feeds (popular feed generators), post / user search,
 * profiles and threads — reading only. Posting, liking and the
 * personal home timeline need a login and stay on bsky.app.
 */

const BASES = ["https://api.bsky.app/xrpc", "https://public.api.bsky.app/xrpc"];

interface BskyError extends Error {
  status?: number;
}

/** Fetch with a hard timeout: a stalled connection must fall through
 *  to the next base / the error state, never spin forever. */
async function fetchT(url: string, ms = 25000): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function xrpc<T>(method: string, params: Record<string, string>): Promise<T> {
  const qs = new URLSearchParams(params).toString();
  let lastErr: unknown = null;
  for (const base of BASES) {
    try {
      const res = await fetchT(`${base}/${method}?${qs}`);
      if (!res.ok) {
        const err: BskyError = new Error(`Bluesky API ${res.status}`);
        err.status = res.status;
        throw err;
      }
      return (await res.json()) as T;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Bluesky API に接続できませんでした");
}

/* ---------------- Types ---------------- */

interface Actor {
  did: string;
  handle: string;
  displayName?: string;
  avatar?: string;
  description?: string;
  followersCount?: number;
  followsCount?: number;
  postsCount?: number;
  banner?: string;
}

interface PostRecord {
  text?: string;
  createdAt?: string;
}

interface ImageEmbed {
  $type?: string;
  images?: { thumb: string; fullsize: string; alt: string }[];
  external?: { uri: string; title: string; description?: string; thumb?: string };
  record?: { record?: { author?: Actor; value?: PostRecord } };
  media?: ImageEmbed;
}

interface Post {
  uri: string;
  cid: string;
  author: Actor;
  record: PostRecord;
  embed?: ImageEmbed;
  replyCount?: number;
  repostCount?: number;
  likeCount?: number;
  indexedAt: string;
}

interface FeedItem {
  post: Post;
  reason?: { $type?: string; by?: Actor };
  reply?: { root?: Post; parent?: Post };
}

interface FeedGen {
  uri: string;
  displayName: string;
  description?: string;
  avatar?: string;
  likeCount?: number;
}

type View =
  | { kind: "home" }
  | { kind: "profile"; actor: string }
  | { kind: "thread"; uri: string };

/* ---------------- Helpers ---------------- */

function fmtNum(n?: number): string {
  if (n === undefined) return "0";
  if (n >= 10000) return `${(n / 10000).toFixed(1).replace(/\.0$/, "")}万`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

function fmtTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "たった今";
  if (min < 60) return `${min}分前`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}時間前`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}日前`;
  return new Date(iso).toLocaleDateString("ja-JP");
}

function linkify(text: string): (string | { url: string })[] {
  const parts: (string | { url: string })[] = [];
  const re = /(https?:\/\/[^\s]+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push({ url: m[1] });
    last = m.index + m[1].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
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

/* ---------------- Post card ---------------- */

function PostCard({ post, onAuthor, onThread }: { post: Post; onAuthor: (a: string) => void; onThread: (uri: string) => void }) {
  const images = post.embed?.images ?? post.embed?.media?.images;
  const quote = post.embed?.record?.record ?? post.embed?.media?.record?.record;
  return (
    <article className="rounded-lg border border-slate-700/80 bg-slate-800/60 px-3 py-2.5">
      <div className="flex items-start gap-2.5">
        <button className="shrink-0" onClick={() => onAuthor(post.author.did)} aria-label={post.author.handle}>
          {post.author.avatar ? (
            <img src={post.author.avatar} alt="" className="h-10 w-10 rounded-full" loading="lazy" />
          ) : (
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-700 text-sm">🦋</span>
          )}
        </button>
        <div className="min-w-0 flex-1">
          <button className="flex max-w-full items-baseline gap-1.5 text-left" onClick={() => onAuthor(post.author.did)}>
            <span className="truncate font-semibold text-slate-100">{post.author.displayName || post.author.handle}</span>
            <span className="truncate text-xs text-slate-400">@{post.author.handle}</span>
            <span className="shrink-0 text-xs text-slate-500">・{fmtTime(post.indexedAt)}</span>
          </button>
          <button className="mt-0.5 block w-full text-left" onClick={() => onThread(post.uri)}>
            <span className="whitespace-pre-wrap break-words text-[14px] leading-snug text-slate-200">
              {linkify(post.record.text ?? "").map((p, i) =>
                typeof p === "string" ? (
                  <span key={i}>{p}</span>
                ) : (
                  <span key={i} className="text-sky-400">
                    {p.url}
                  </span>
                ),
              )}
            </span>
          </button>
          {images && images.length > 0 && (
            <div className={`mt-2 grid gap-1.5 ${images.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
              {images.slice(0, 4).map((im, i) => (
                <img key={i} src={im.thumb} alt={im.alt ?? ""} className="max-h-56 w-full rounded-lg object-cover" loading="lazy" />
              ))}
            </div>
          )}
          {quote?.author && (
            <div className="mt-2 rounded-lg border border-slate-600/70 px-2.5 py-2 text-[13px] text-slate-300">
              <span className="font-semibold text-slate-200">{quote.author.displayName || quote.author.handle}</span>{" "}
              <span className="text-xs text-slate-500">@{quote.author.handle}</span>
              <span className="mt-0.5 line-clamp-3 block">{quote.value?.text ?? ""}</span>
            </div>
          )}
          <div className="mt-1.5 flex items-center gap-5 text-xs text-slate-400">
            <span>💬 {fmtNum(post.replyCount)}</span>
            <span>🔁 {fmtNum(post.repostCount)}</span>
            <span>❤️ {fmtNum(post.likeCount)}</span>
            <a
              className="ml-auto text-sky-400 hover:underline"
              href={`https://bsky.app/profile/${post.author.handle}/post/${post.uri.split("/").pop() ?? ""}`}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
            >
              bsky.appで開く ↗
            </a>
          </div>
        </div>
      </div>
    </article>
  );
}

function FeedList({
  items,
  onAuthor,
  onThread,
}: {
  items: FeedItem[];
  onAuthor: (a: string) => void;
  onThread: (uri: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {items.map((it, i) => (
        <div key={`${it.post.uri}-${i}`}>
          {it.reason?.by && (
            <p className="mb-1 ml-3 text-xs text-slate-500">🔁 {it.reason.by.displayName || it.reason.by.handle} さんがリポスト</p>
          )}
          <PostCard post={it.post} onAuthor={onAuthor} onThread={onThread} />
        </div>
      ))}
    </div>
  );
}

/* ---------------- Profile view ---------------- */

function ProfileView({ actor, onBack, onAuthor, onThread }: { actor: string; onBack: () => void; onAuthor: (a: string) => void; onThread: (u: string) => void }) {
  const [profile, setProfile] = useState<Actor | null>(null);
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [busyMore, setBusyMore] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [p, f] = await Promise.all([
        xrpc<Actor>("app.bsky.actor.getProfile", { actor }),
        xrpc<{ feed: FeedItem[]; cursor?: string }>("app.bsky.feed.getAuthorFeed", { actor, limit: "30", filter: "posts_no_replies" }),
      ]);
      setProfile(p);
      setItems(f.feed);
      setCursor(f.cursor);
    } catch (e) {
      setError(e);
    }
  }, [actor]);

  useEffect(() => {
    void load();
  }, [load]);

  const more = async () => {
    if (!cursor) return;
    setBusyMore(true);
    try {
      const f = await xrpc<{ feed: FeedItem[]; cursor?: string }>("app.bsky.feed.getAuthorFeed", { actor, limit: "30", filter: "posts_no_replies", cursor });
      setItems((prev) => [...(prev ?? []), ...f.feed]);
      setCursor(f.cursor);
    } catch {
      /* keep what we have */
    } finally {
      setBusyMore(false);
    }
  };

  if (error) return <ErrorBox error={error} onRetry={load} />;
  if (!profile || !items) return <Loading />;

  return (
    <div className="mx-auto w-full max-w-3xl px-3 py-3">
      <button className="mb-3 rounded bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700" onClick={onBack}>
        ← 戻る
      </button>
      {profile.banner && <img src={profile.banner} alt="" className="h-28 w-full rounded-lg object-cover" loading="lazy" />}
      <div className="mt-3 flex items-start gap-3">
        {profile.avatar ? (
          <img src={profile.avatar} alt="" className="h-16 w-16 rounded-full" />
        ) : (
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-700 text-2xl">🦋</span>
        )}
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold text-slate-100">{profile.displayName || profile.handle}</h1>
          <p className="text-sm text-slate-400">@{profile.handle}</p>
          <p className="mt-1 flex gap-3 text-xs text-slate-400">
            <span>フォロー {fmtNum(profile.followsCount)}</span>
            <span>フォロワー {fmtNum(profile.followersCount)}</span>
            <span>投稿 {fmtNum(profile.postsCount)}</span>
          </p>
        </div>
        <a className="ml-auto shrink-0 text-xs text-sky-400 hover:underline" href={`https://bsky.app/profile/${profile.handle}`} target="_blank" rel="noreferrer">
          bsky.appで開く ↗
        </a>
      </div>
      {profile.description && <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">{profile.description}</p>}
      <div className="mt-4">
        <FeedList items={items} onAuthor={onAuthor} onThread={onThread} />
        {cursor && (
          <button className="mt-3 w-full rounded-lg bg-slate-800 py-2.5 text-sm text-slate-200 hover:bg-slate-700" onClick={more} disabled={busyMore}>
            {busyMore ? "読み込み中…" : "もっと見る"}
          </button>
        )}
      </div>
    </div>
  );
}

/* ---------------- Thread view ---------------- */

interface ThreadNode {
  post: Post;
  replies?: ThreadNode[];
  parent?: ThreadNode;
}

function flattenThread(node: ThreadNode, out: Post[], depth: number): void {
  out.push(node.post);
  if (depth <= 0) return;
  for (const r of node.replies ?? []) flattenThread(r, out, depth - 1);
}

function ThreadView({ uri, onBack, onAuthor, onThread }: { uri: string; onBack: () => void; onAuthor: (a: string) => void; onThread: (u: string) => void }) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await xrpc<{ thread: ThreadNode }>("app.bsky.feed.getPostThread", { uri, depth: "4", parentHeight: "4" });
      const parents: Post[] = [];
      let p = data.thread.parent;
      while (p) {
        parents.unshift(p.post);
        p = p.parent;
      }
      const rest: Post[] = [];
      flattenThread(data.thread, rest, 4);
      setPosts([...parents, ...rest]);
    } catch (e) {
      setError(e);
    }
  }, [uri]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <ErrorBox error={error} onRetry={load} />;
  if (!posts) return <Loading />;

  return (
    <div className="mx-auto w-full max-w-3xl px-3 py-3">
      <button className="mb-3 rounded bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700" onClick={onBack}>
        ← 戻る
      </button>
      <div className="flex flex-col gap-2">
        {posts.map((p) => (
          <PostCard key={p.uri} post={p} onAuthor={onAuthor} onThread={onThread} />
        ))}
      </div>
    </div>
  );
}

/* ---------------- Root ---------------- */

export default function BlueskyApp() {
  const phone = usePhoneLayout();
  const [view, setView] = useState<View>({ kind: "home" });
  const [feeds, setFeeds] = useState<FeedGen[] | null>(null);
  const [feedUri, setFeedUri] = useState<string>("");
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [feedError, setFeedError] = useState<unknown>(null);
  const [busyMore, setBusyMore] = useState(false);

  const [query, setQuery] = useState("");
  const [searchTab, setSearchTab] = useState<"posts" | "actors">("posts");
  const [searchPosts, setSearchPosts] = useState<Post[] | null>(null);
  const [searchActors, setSearchActors] = useState<Actor[] | null>(null);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState<unknown>(null);
  const searching = searchPosts !== null || searchActors !== null;

  const loadFeed = useCallback(async (uri: string) => {
    setFeedError(null);
    setItems(null);
    try {
      const f = await xrpc<{ feed: FeedItem[]; cursor?: string }>("app.bsky.feed.getFeed", { feed: uri, limit: "30" });
      setItems(f.feed);
      setCursor(f.cursor);
    } catch (e) {
      setFeedError(e);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const data = await xrpc<{ feeds: FeedGen[] }>("app.bsky.unspecced.getPopularFeedGenerators", { limit: "12" });
        const list = data.feeds ?? [];
        setFeeds(list);
        if (list.length) {
          // Default to Discover when available: the popular list's
          // first entry is a personalized "For You" generator whose
          // feed answers anonymous requests with an "authentication
          // required" placeholder post (seen in production verify).
          // Discover serves real public posts without login.
          const initial =
            list.find((g) => /discover/i.test(g.displayName)) ?? list[0];
          setFeedUri(initial.uri);
          void loadFeed(initial.uri);
        }
      } catch (e) {
        setFeedError(e);
      }
    })();
  }, [loadFeed]);

  const moreFeed = async () => {
    if (!cursor || !feedUri) return;
    setBusyMore(true);
    try {
      const f = await xrpc<{ feed: FeedItem[]; cursor?: string }>("app.bsky.feed.getFeed", { feed: feedUri, limit: "30", cursor });
      setItems((prev) => [...(prev ?? []), ...f.feed]);
      setCursor(f.cursor);
    } catch {
      /* keep */
    } finally {
      setBusyMore(false);
    }
  };

  const [searchSort, setSearchSort] = useState<"top" | "latest">("top");
  const runSearch = async (sortOverride?: "top" | "latest") => {
    const q = query.trim();
    if (!q) return;
    setSearchBusy(true);
    setSearchError(null);
    try {
      if (searchTab === "posts") {
        const data = await xrpc<{ posts: Post[] }>("app.bsky.feed.searchPosts", {
          q,
          limit: "30",
          sort: sortOverride ?? searchSort,
        });
        setSearchPosts(data.posts);
        setSearchActors(null);
      } else {
        const data = await xrpc<{ actors: Actor[] }>("app.bsky.actor.searchActors", { q, limit: "30" });
        setSearchActors(data.actors);
        setSearchPosts(null);
      }
    } catch (e) {
      setSearchError(e);
    } finally {
      setSearchBusy(false);
    }
  };

  const openProfile = (actor: string) => setView({ kind: "profile", actor });
  const openThread = (uri: string) => setView({ kind: "thread", uri });

  return (
    <div className="h-full overflow-y-auto bg-slate-950 text-slate-100">
      {view.kind === "profile" ? (
        <ProfileView actor={view.actor} onBack={() => setView({ kind: "home" })} onAuthor={openProfile} onThread={openThread} />
      ) : view.kind === "thread" ? (
        <ThreadView uri={view.uri} onBack={() => setView({ kind: "home" })} onAuthor={openProfile} onThread={openThread} />
      ) : (
        <div className="mx-auto w-full max-w-3xl px-3 py-3">
          <div className={`flex gap-2 ${phone ? "flex-col" : "flex-row items-center"}`}>
            <div className="flex items-center gap-2">
              <span className="text-2xl">🦋</span>
              <h1 className="text-lg font-bold">Bluesky</h1>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">公式API・閲覧専用</span>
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
                placeholder={searchTab === "posts" ? "投稿を検索…" : "ユーザーを検索…"}
                className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm outline-none focus:border-sky-500"
              />
              <div className="flex shrink-0 overflow-hidden rounded-lg border border-slate-600 text-sm">
                {(["posts", "actors"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`px-2.5 py-2 ${searchTab === t ? "bg-sky-700 text-white" : "bg-slate-800 text-slate-300"}`}
                    onClick={() => setSearchTab(t)}
                  >
                    {t === "posts" ? "投稿" : "人"}
                  </button>
                ))}
              </div>
              <button type="submit" className="shrink-0 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500">
                検索
              </button>
            </form>
          </div>

          {searching || searchBusy || searchError ? (
            <div className="mt-4">
              <div className="mb-2 flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-300">検索結果</h2>
                {searchTab === "posts" && (
                  <select
                    value={searchSort}
                    onChange={(e) => {
                      const v = e.target.value as "top" | "latest";
                      setSearchSort(v);
                      void runSearch(v);
                    }}
                    className="ml-2 rounded-md border border-slate-600 bg-slate-900 px-2 py-1 text-xs text-slate-200"
                    title="投稿検索の並び替え"
                  >
                    <option value="top">人気順</option>
                    <option value="latest">新着順</option>
                  </select>
                )}
                <button
                  className="ml-auto text-xs text-sky-400 hover:underline"
                  onClick={() => {
                    setSearchPosts(null);
                    setSearchActors(null);
                    setQuery("");
                    setSearchError(null);
                  }}
                >
                  クリア
                </button>
              </div>
              {searchError ? (
                <ErrorBox error={searchError} onRetry={runSearch} />
              ) : searchBusy ? (
                <Loading />
              ) : searchPosts ? (
                searchPosts.length === 0 ? (
                  <p className="py-6 text-center text-sm text-slate-500">見つかりませんでした</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {searchPosts.map((p) => (
                      <PostCard key={p.uri} post={p} onAuthor={openProfile} onThread={openThread} />
                    ))}
                  </div>
                )
              ) : searchActors ? (
                searchActors.length === 0 ? (
                  <p className="py-6 text-center text-sm text-slate-500">見つかりませんでした</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {searchActors.map((a) => (
                      <button
                        key={a.did}
                        className="flex w-full items-center gap-3 rounded-lg border border-slate-700/80 bg-slate-800/60 px-3 py-2.5 text-left hover:border-sky-700 hover:bg-slate-800"
                        onClick={() => openProfile(a.did)}
                      >
                        {a.avatar ? (
                          <img src={a.avatar} alt="" className="h-10 w-10 rounded-full" loading="lazy" />
                        ) : (
                          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-700">🦋</span>
                        )}
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-slate-100">{a.displayName || a.handle}</span>
                          <span className="block truncate text-xs text-slate-400">
                            @{a.handle}
                            {a.followersCount !== undefined ? ` ・ フォロワー ${fmtNum(a.followersCount)}` : ""}
                          </span>
                          {a.description && <span className="line-clamp-1 block text-xs text-slate-500">{a.description}</span>}
                        </span>
                      </button>
                    ))}
                  </div>
                )
              ) : null}
            </div>
          ) : (
            <>
              <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(feeds ?? []).map((f) => (
                  <button
                    key={f.uri}
                    className={`shrink-0 rounded-full px-3 py-2 text-xs font-medium ${
                      feedUri === f.uri ? "bg-sky-600 text-white" : "bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                    onClick={() => {
                      setFeedUri(f.uri);
                      void loadFeed(f.uri);
                    }}
                  >
                    {f.displayName}
                  </button>
                ))}
                {feeds === null && <span className="text-xs text-slate-500">フィード一覧を読み込み中…</span>}
                {feedUri && (
                  <button
                    className="shrink-0 rounded-full bg-white/5 px-3 py-2 text-xs text-slate-300 hover:bg-white/10"
                    onClick={() => void loadFeed(feedUri)}
                    title="このフィードを再読み込み"
                  >
                    ↻ 再読み込み
                  </button>
                )}
              </div>
              {feedError ? (
                <ErrorBox error={feedError} onRetry={() => feedUri && loadFeed(feedUri)} />
              ) : !items ? (
                <Loading />
              ) : (
                <>
                  <FeedList items={items} onAuthor={openProfile} onThread={openThread} />
                  {cursor && (
                    <button className="mt-3 w-full rounded-lg bg-slate-800 py-2.5 text-sm text-slate-200 hover:bg-slate-700" onClick={moreFeed} disabled={busyMore}>
                      {busyMore ? "読み込み中…" : "もっと見る"}
                    </button>
                  )}
                </>
              )}
              <p className="mt-6 text-center text-xs text-slate-500">
                ログインなしで見られる公開情報だけを表示しています。投稿・いいね・自分のタイムラインは bsky.app で。
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
