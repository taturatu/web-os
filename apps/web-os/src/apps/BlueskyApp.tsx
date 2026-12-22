import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";

import { t as tr, getLang } from "../lib/i18n";
import { requestBrowserOpen } from "../lib/browserIntent";
import { isDevMode } from "../lib/devMode";
import "./i18n/BlueskyApp";
import { I18nText } from "../components/I18nText";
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

/**
 * Wave 3: external links open in the Web OS browser first
 * (lib/browserIntent) instead of escaping to a new host tab. Used
 * as an <a> onClick — the href stays on the element, so a
 * long-press / modified click keeps the real-browser route as a
 * secondary path.
 */
function openInOsBrowser(
  e: { preventDefault(): void; stopPropagation(): void },
  url: string,
): void {
  e.preventDefault();
  e.stopPropagation();
  requestBrowserOpen(url);
}

interface BskyError extends Error {
  status?: number;
}

/** Fetch with a hard timeout: a stalled connection must fall through
 *  to the next base / the error state, never spin forever.
 *  2.6: 15s per base (was 25s) — with two bases the worst case
 *  before an honest error is ~30s instead of ~50s of spinner
 *  (measured in the verify browser, whose route to the bsky
 *  hosts hangs until reset). Healthy routes answer in 1-5s. */
async function fetchT(url: string, ms = 15000): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { signal: ctl.signal });
  } catch (e) {
    // Surface a human timeout, not the raw abort DOMException
    // ("signal is aborted without reason").
    if (ctl.signal.aborted) throw new Error(tr("通信がタイムアウトしました"));
    throw e;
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
  throw lastErr instanceof Error ? lastErr : new Error(tr("Bluesky API に接続できませんでした"));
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

interface Facet {
  index: { byteStart: number; byteEnd: number };
  features: { $type?: string; uri?: string; did?: string; tag?: string }[];
}

interface PostRecord {
  text?: string;
  createdAt?: string;
  facets?: Facet[];
  /** BCP47 language tags the author declared (e.g. ["ja"]). */
  langs?: string[];
}

interface EmbedView {
  $type?: string;
  images?: { thumb: string; fullsize: string; alt: string }[];
  external?: { uri: string; title: string; description?: string; thumb?: string };
  record?: { record?: { author?: Actor; value?: PostRecord } };
  media?: EmbedView;
  /* app.bsky.embed.video#view */
  playlist?: string;
  thumbnail?: string;
  alt?: string;
  aspectRatio?: { width: number; height: number };
}

interface Post {
  uri: string;
  cid: string;
  author: Actor;
  record: PostRecord;
  embed?: EmbedView;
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

/** Rough text language from script + a Latin stopword vote (the
 *  same heuristic as the Instagram feed filter). Null when there
 *  is no usable text. */
function detectTextLang(text?: string): string | null {
  if (!text) return null;
  const s = text.replace(/https?:\/\/\S+/g, " ").replace(/@\S+/g, " ");
  const count = (re: RegExp) => (s.match(re) ?? []).length;
  if (count(/[\u3040-\u30ff]/g) > 0) return "ja";
  if (count(/[\uac00-\ud7a0]/g) > 0) return "ko";
  if (count(/[\u0600-\u06ff]/g) > 0) return "ar";
  if (count(/[\u0400-\u04ff]/g) > 0) return "ru";
  if (count(/[\u4e00-\u9fff]/g) > 0) return "zh";
  if (count(/[A-Za-z\u00c0-\u024f]/g) === 0) return null;
  const words = new Set(s.toLowerCase().match(/[a-z\u00c0-\u024f]+/g) ?? []);
  const hits = (list: string[]) => list.filter((w) => words.has(w)).length;
  const itScore = hits([
    "il", "lo", "la", "gli", "le", "di", "che", "non", "per", "con",
    "del", "della", "dei", "una", "uno", "sono", "più", "anche",
    "questo", "questa", "come", "molto", "grazie",
  ]);
  const enScore = hits([
    "the", "and", "is", "are", "was", "were", "of", "to", "for",
    "with", "on", "at", "by", "this", "that", "it", "its", "from",
    "or", "as", "has", "have", "new",
  ]);
  return itScore > enScore ? "it" : "en";
}

/** Language filter for the home feed (owner instruction,
 *  2026-11-29, same policy as Instagram): only posts in the
 *  user's language — the OS language setting (getLang already
 *  falls back to the browser locale). The post's own declared
 *  `langs` tags are authoritative when present; the text
 *  heuristic is the fallback, and undetectable posts stay out. */
function postMatchesLang(post: Post, target: string): boolean {
  const langs = post.record?.langs;
  if (Array.isArray(langs) && langs.length > 0) {
    return langs.some((l) => l.split("-")[0].toLowerCase() === target);
  }
  return detectTextLang(post.record?.text) === target;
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
  | { kind: "thread"; uri: string }
  | { kind: "saved" }
  | { kind: "follows" };

/* ---------------- Helpers ---------------- */

function fmtNum(n?: number): string {
  if (n === undefined) return "0";
  if (n >= 10000) return tr("{man}万", { "man": (n / 10000).toFixed(1).replace(/\.0$/, "") });
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

function fmtTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return tr("たった今");
  if (min < 60) return tr("{min}分前", { "min": min });
  const h = Math.floor(min / 60);
  if (h < 24) return tr("{h}時間前", { "h": h });
  const d = Math.floor(h / 24);
  if (d < 30) return tr("{d}日前", { "d": d });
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

/* Rich text with facets (2.6): mentions, hashtags and links the
 * author actually marked up become interactive — a mention opens
 * the profile, a hashtag runs a post search, a link opens the
 * URL. Facet offsets are UTF-8 BYTE ranges, so slicing happens
 * on the encoded bytes, not on JS string indices. Without facets
 * the plain URL linkify above is the fallback. */
type RichSeg =
  | { kind: "text"; text: string }
  | { kind: "link"; text: string; url: string }
  | { kind: "mention"; text: string; did: string }
  | { kind: "tag"; text: string; tag: string };

function richSegments(record: PostRecord): RichSeg[] {
  const text = record.text ?? "";
  const facets = (record.facets ?? []).filter(
    (f) => f && f.index && f.features?.length,
  );
  if (!facets.length) {
    return linkify(text).map((p) =>
      typeof p === "string" ? { kind: "text", text: p } : { kind: "link", text: p.url, url: p.url },
    );
  }
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const bytes = enc.encode(text);
  const sorted = [...facets].sort((a, b) => a.index.byteStart - b.index.byteStart);
  const segs: RichSeg[] = [];
  let pos = 0;
  for (const f of sorted) {
    const { byteStart, byteEnd } = f.index;
    if (byteStart < pos || byteEnd > bytes.length || byteEnd <= byteStart) continue;
    if (byteStart > pos) segs.push({ kind: "text", text: dec.decode(bytes.slice(pos, byteStart)) });
    const label = dec.decode(bytes.slice(byteStart, byteEnd));
    const feat = f.features[0];
    if (feat?.$type?.endsWith("#mention") && feat.did) segs.push({ kind: "mention", text: label, did: feat.did });
    else if (feat?.$type?.endsWith("#tag") && feat.tag) segs.push({ kind: "tag", text: label, tag: feat.tag });
    else if (feat?.$type?.endsWith("#link") && feat.uri) segs.push({ kind: "link", text: label, url: feat.uri });
    else segs.push({ kind: "text", text: label });
    pos = byteEnd;
  }
  if (pos < bytes.length) segs.push({ kind: "text", text: dec.decode(bytes.slice(pos)) });
  return segs;
}

function RichText({ record, onAuthor, onTag }: { record: PostRecord; onAuthor: (a: string) => void; onTag: (tag: string) => void }) {
  return (
    <>
      {richSegments(record).map((s, i) => {
        if (s.kind === "link")
          return (
            <a key={i} href={s.url} rel="noreferrer" className="text-sky-400 hover:underline" onClick={(e) => openInOsBrowser(e, s.url)}>
              {s.text}
            </a>
          );
        if (s.kind === "mention")
          return (
            <button key={i} className="text-sky-400 hover:underline" onClick={(e) => { e.stopPropagation(); onAuthor(s.did); }}>
              {s.text}
            </button>
          );
        if (s.kind === "tag")
          return (
            <button key={i} className="text-sky-400 hover:underline" onClick={(e) => { e.stopPropagation(); onTag(s.tag); }}>
              {s.text}
            </button>
          );
        return <span key={i}>{s.text}</span>;
      })}
    </>
  );
}

/* Video posts (2.6): the appview returns an HLS playlist plus a
 * thumbnail. Before 2.6 the embed was dropped entirely and a
 * video post showed as bare text. Now the thumbnail paints with
 * a play badge; tapping swaps in a <video> (HLS plays natively
 * on Safari/iOS; where the browser cannot, an honest note and
 * the bsky.app link take over instead of a dead player). */
function VideoEmbed({ embed, postUrl }: { embed: EmbedView; postUrl: string }) {
  const [play, setPlay] = useState(false);
  const [failed, setFailed] = useState(false);
  const ratio = embed.aspectRatio ? `${embed.aspectRatio.width} / ${embed.aspectRatio.height}` : "16 / 9";
  if (!embed.playlist) return null;
  if (!play) {
    return (
      <button className="relative mt-2 block w-full overflow-hidden rounded-lg" onClick={(e) => { e.stopPropagation(); setPlay(true); }} aria-label={tr("動画を再生")}>
        {embed.thumbnail ? (
          <img src={embed.thumbnail} alt={embed.alt ?? ""} className="w-full object-cover" style={{ aspectRatio: ratio }} loading="lazy" />
        ) : (
          <span className="block w-full bg-slate-100 dark:bg-slate-800" style={{ aspectRatio: ratio }} />
        )}
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-lg text-white"><LucideGlyph name="play" size={18} color="#ffffff" /></span>
        </span>
      </button>
    );
  }
  return (
    <div className="mt-2">
      <video
        src={embed.playlist}
        poster={embed.thumbnail}
        controls
        autoPlay
        playsInline
        className="w-full rounded-lg bg-black object-contain"
        style={{ aspectRatio: ratio }}
        onError={() => setFailed(true)}
      />
      {failed && (
        <p className="mt-1 text-xs text-slate-400">
          {tr("このブラウザでは動画を再生できませんでした。")}
          <a href={postUrl} rel="noreferrer" className="text-sky-400 hover:underline" onClick={(e) => openInOsBrowser(e, postUrl)}>
            {<I18nText jp={"bsky.appで開く"} />}</a>
        </p>
      )}
    </div>
  );
}

function ExternalCard({ embed }: { embed: EmbedView }) {
  const ext = embed.external;
  if (!ext?.uri) return null;
  let host = ext.uri;
  try { host = new URL(ext.uri).hostname; } catch { /* keep raw */ }
  return (
    <a href={ext.uri} rel="noreferrer" className="mt-2 flex gap-2.5 rounded-lg border border-slate-600/70 px-2.5 py-2 hover:border-sky-700" onClick={(e) => openInOsBrowser(e, ext.uri)}>
      {ext.thumb && <img src={ext.thumb} alt="" className="h-14 w-14 shrink-0 rounded object-cover" loading="lazy" />}
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-semibold text-slate-200">{ext.title || ext.uri}</span>
        {ext.description && <span className="line-clamp-2 block text-xs text-slate-400">{ext.description}</span>}
        <span className="flex items-center gap-1 text-[11px] text-slate-500"><LucideGlyph name="link" size={11} /> {host}</span>
      </span>
    </a>
  );
}

function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="mx-auto my-8 max-w-md rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-center text-sm text-red-200">
      {tr("読み込みに失敗しました")}{isDevMode() && error instanceof Error && error.message ? `（${error.message}）` : ""}
      {onRetry && (
        <div>
          <button className="mt-2 rounded bg-slate-700 px-3 py-1.5 text-slate-100 hover:bg-slate-600" onClick={onRetry}>
            {tr("再試行")}</button>
        </div>
      )}
    </div>
  );
}

function Loading() {
  return <div className="flex items-center justify-center py-16 text-sm text-slate-400">{tr("読み込み中…")}</div>;
}

/* ---------------- On-device local features (B11) ----------------
 * Bookmarks, local likes, a local follow list, mute words /
 * accounts, search history, feed pins and a post text size —
 * all stored on this device only; nothing is sent to Bluesky. */

const BK_KEY = "webos.bluesky.bookmarks.v1";
const LIKE_KEY = "webos.bluesky.likes.v1";
const FOLLOW_KEY = "webos.bluesky.follows.v1";
const MUTEW_KEY = "webos.bluesky.muteWords.v1";
const MUTED_KEY = "webos.bluesky.muteDids.v1";
const BSEARCH_KEY = "webos.bluesky.searches.v1";
const PIN_KEY = "webos.bluesky.pinnedFeeds.v1";
const TSIZE_KEY = "webos.bluesky.textSize.v1";

function loadJson<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
    return v ?? fallback;
  } catch {
    return fallback;
  }
}
function saveJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

interface BskyLocal {
  isBookmarked: (uri: string) => boolean;
  toggleBookmark: (post: Post) => void;
  isLiked: (uri: string) => boolean;
  toggleLike: (uri: string) => void;
  isFollowing: (did: string) => boolean;
  toggleFollow: (actor: Actor) => void;
  isMutedDid: (did: string) => boolean;
  toggleMuteDid: (actor: Actor) => void;
  textSize: number;
}
const BskyLocalCtx = createContext<BskyLocal>({
  isBookmarked: () => false,
  toggleBookmark: () => {},
  isLiked: () => false,
  toggleLike: () => {},
  isFollowing: () => false,
  toggleFollow: () => {},
  isMutedDid: () => false,
  toggleMuteDid: () => {},
  textSize: 14,
});

/* ---------------- Post card ---------------- */

function PostCard({ post, onAuthor, onThread, onTag }: { post: Post; onAuthor: (a: string) => void; onThread: (uri: string) => void; onTag: (tag: string) => void }) {
  const local = useContext(BskyLocalCtx);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const images = post.embed?.images ?? post.embed?.media?.images;
  const quote = post.embed?.record?.record ?? post.embed?.media?.record?.record;
  const videoEmbed =
    (post.embed?.$type?.includes("video") ? post.embed : undefined) ??
    (post.embed?.media?.$type?.includes("video") ? post.embed.media : undefined);
  const externalEmbed = post.embed?.external ? post.embed : post.embed?.media;
  const postUrl = `https://bsky.app/profile/${post.author.handle}/post/${post.uri.split("/").pop() ?? ""}`;
  return (
    <article className="rounded-lg border border-slate-700/80 bg-slate-100 dark:bg-slate-800/60 px-3 py-2.5">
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
            <span className="truncate font-semibold text-slate-800 dark:text-slate-100">{post.author.displayName || post.author.handle}</span>
            <span className="truncate text-xs text-slate-400">@{post.author.handle}</span>
            <span className="shrink-0 text-xs text-slate-500">{tr("・")}{fmtTime(post.indexedAt)}</span>
          </button>
          <button className="mt-0.5 block w-full text-left" onClick={() => onThread(post.uri)}>
            <span className="whitespace-pre-wrap break-words leading-snug text-slate-200" style={{ fontSize: `${local.textSize}px` }}>
              <RichText record={post.record} onAuthor={onAuthor} onTag={onTag} />
            </span>
          </button>
          {images && images.length > 0 && (
            <div className={`mt-2 grid gap-1.5 ${images.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
              {images.slice(0, 4).map((im, i) => (
                <button key={i} onClick={(e) => { e.stopPropagation(); setLightbox(im.fullsize); }} className="block">
                  <img src={im.thumb} alt={im.alt ?? ""} className="max-h-56 w-full rounded-lg object-cover" loading="lazy" />
                </button>
              ))}
            </div>
          )}
          {lightbox && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
              onClick={(e) => { e.stopPropagation(); setLightbox(null); }}
              role="dialog"
              aria-label={tr("画像プレビュー")}
            >
              <img src={lightbox} alt="" className="max-h-full max-w-full rounded-lg object-contain" />
            </div>
          )}
          {videoEmbed?.playlist && <VideoEmbed embed={videoEmbed} postUrl={postUrl} />}
          {externalEmbed?.external && <ExternalCard embed={externalEmbed} />}
          {quote?.author && (
            <div className="mt-2 rounded-lg border border-slate-600/70 px-2.5 py-2 text-[13px] text-slate-300">
              <span className="font-semibold text-slate-200">{quote.author.displayName || quote.author.handle}</span>{" "}
              <span className="text-xs text-slate-500">@{quote.author.handle}</span>
              <span className="mt-0.5 line-clamp-3 block">{quote.value?.text ?? ""}</span>
            </div>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1"><LucideGlyph name="messages-square" size={12} /> {fmtNum(post.replyCount)}</span>
            <span className="inline-flex items-center gap-1"><LucideGlyph name="repeat" size={12} /> {fmtNum(post.repostCount)}</span>
            <button
              onClick={(e) => { e.stopPropagation(); local.toggleLike(post.uri); }}
              className={local.isLiked(post.uri) ? "text-rose-400" : "hover:text-rose-300"}
              aria-label={tr("いいね（この端末のみ）")}
            >
              <LucideGlyph name="heart" size={13} color={local.isLiked(post.uri) ? "#e11d48" : "#94a3b8"} /> {fmtNum((post.likeCount ?? 0) + (local.isLiked(post.uri) ? 1 : 0))}
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); local.toggleBookmark(post); }}
              className={local.isBookmarked(post.uri) ? "text-amber-300" : "hover:text-amber-200"}
            >
              {local.isBookmarked(post.uri) ? <I18nText jp={"保存済み"} /> : <I18nText jp={"保存"} />}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                void navigator.clipboard
                  ?.writeText(post.record?.text ?? "")
                  .then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1500);
                  })
                  .catch(() => {});
              }}
              className="hover:text-slate-200"
            >
              {copied ? tr("コピーしました") : tr("本文をコピー")}
            </button>
            <a
              className="ml-auto text-sky-400 hover:underline"
              href={postUrl}
              rel="noreferrer"
              onClick={(e) => openInOsBrowser(e, postUrl)}
            >
              {<I18nText jp={"bsky.appで開く"} />}</a>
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
  onTag,
}: {
  items: FeedItem[];
  onAuthor: (a: string) => void;
  onThread: (uri: string) => void;
  onTag: (tag: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {items.map((it, i) => (
        <div key={`${it.post.uri}-${i}`}>
          {it.reason?.by && (
            <p className="mb-1 ml-3 flex items-center gap-1 text-xs text-slate-500"><LucideGlyph name="repeat" size={11} /> {it.reason.by.displayName || it.reason.by.handle} {tr("さんがリポスト")}</p>
          )}
          <PostCard post={it.post} onAuthor={onAuthor} onThread={onThread} onTag={onTag} />
        </div>
      ))}
    </div>
  );
}

/* ---------------- Profile view ---------------- */

function ProfileView({ actor, onBack, onAuthor, onThread, onTag }: { actor: string; onBack: () => void; onAuthor: (a: string) => void; onThread: (u: string) => void; onTag: (tag: string) => void }) {
  const local = useContext(BskyLocalCtx);
  const [profile, setProfile] = useState<Actor | null>(null);
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [feedError, setFeedError] = useState<unknown>(null);
  const [busyMore, setBusyMore] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    setFeedError(null);
    // 2.6: profile header and post list fail independently —
    // a flaky author feed must not blank a profile that loaded.
    try {
      const p = await xrpc<Actor>("app.bsky.actor.getProfile", { actor });
      setProfile(p);
    } catch (e) {
      setError(e);
      return;
    }
    try {
      const f = await xrpc<{ feed: FeedItem[]; cursor?: string }>("app.bsky.feed.getAuthorFeed", { actor, limit: "30", filter: "posts_no_replies" });
      setItems(f.feed);
      setCursor(f.cursor);
    } catch (e) {
      setFeedError(e);
      setItems([]);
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
      <button className="mb-3 rounded bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-700" onClick={onBack}>
        {tr("← 戻る")}</button>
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
            <span>{tr("フォロー")}{fmtNum(profile.followsCount)}</span>
            <span>{tr("フォロワー")}{fmtNum(profile.followersCount)}</span>
            <span>{tr("投稿")}{fmtNum(profile.postsCount)}</span>
          </p>
        </div>
        <a className="ml-auto shrink-0 text-xs text-sky-400 hover:underline" href={`https://bsky.app/profile/${profile.handle}`} rel="noreferrer" onClick={(e) => openInOsBrowser(e, `https://bsky.app/profile/${profile.handle}`)}>
          {<I18nText jp={"bsky.appで開く"} />}</a>
      </div>
      {profile.description && <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">{profile.description}</p>}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button
          onClick={() => local.toggleFollow(profile)}
          className={`rounded-full px-3 py-1.5 text-xs ${local.isFollowing(profile.did) ? "bg-sky-600 text-white hover:bg-sky-500" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-700"}`}
        >
          {local.isFollowing(profile.did) ? tr("フォロー中（この端末）") : tr("フォロー（この端末）")}
        </button>
        <button
          onClick={() => local.toggleMuteDid(profile)}
          className={`rounded-full px-3 py-1.5 text-xs ${local.isMutedDid(profile.did) ? "bg-red-900 text-red-100" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-700"}`}
        >
          {local.isMutedDid(profile.did) ? tr("ミュート中") : tr("このアカウントをミュート")}
        </button>
      </div>
      <div className="mt-4">
        {feedError ? (
          <ErrorBox error={feedError} onRetry={load} />
        ) : (
          <>
            <FeedList items={items} onAuthor={onAuthor} onThread={onThread} onTag={onTag} />
            {cursor && (
              <button className="mt-3 w-full rounded-lg bg-slate-100 dark:bg-slate-800 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-700" onClick={more} disabled={busyMore}>
                {busyMore ? tr("読み込み中…") : tr("もっと見る")}
              </button>
            )}
          </>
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

function ThreadView({ uri, onBack, onAuthor, onThread, onTag }: { uri: string; onBack: () => void; onAuthor: (a: string) => void; onThread: (u: string) => void; onTag: (tag: string) => void }) {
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
      <button className="mb-3 rounded bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-700" onClick={onBack}>
        {tr("← 戻る")}</button>
      <div className="flex flex-col gap-2">
        {posts.map((p) => (
          <PostCard key={p.uri} post={p} onAuthor={onAuthor} onThread={onThread} onTag={onTag} />
        ))}
      </div>
    </div>
  );
}

/* ---------------- Root ---------------- */

/** Discover ("What's Hot") — the default feed, hard-coded so
 *  the first posts can load in parallel with the generator
 *  list instead of waiting for it (2.6: the serial chain cost
 *  a full extra API round trip before first paint). */
const DISCOVER_URI =
  "at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot";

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

  const feedReqRef = useRef(0);
  const loadFeed = useCallback(async (uri: string) => {
    const req = ++feedReqRef.current;
    setFeedError(null);
    setItems(null);
    try {
      // Language filter: keep pulling pages until enough
      // in-language posts are collected (target 15), the feed
      // runs out, or 6 pages were tried — the filter must not
      // leave the feed skeletal.
      const target = getLang();
      const acc: FeedItem[] = [];
      const seen = new Set<string>();
      let cur: string | undefined;
      for (let page = 0; page < 6; page++) {
        if (feedReqRef.current !== req) return; // superseded by a newer feed load
        const params: Record<string, string> = { feed: uri, limit: "30" };
        if (cur) params.cursor = cur;
        const f = await xrpc<{ feed: FeedItem[]; cursor?: string }>("app.bsky.feed.getFeed", params);
        for (const it of f.feed) {
          if (seen.has(it.post.uri)) continue;
          if (!postMatchesLang(it.post, target)) continue;
          seen.add(it.post.uri);
          acc.push(it);
        }
        cur = f.cursor;
        if (acc.length >= 15 || !cur) break;
      }
      if (feedReqRef.current !== req) return; // a newer load owns the feed now
      setItems(acc);
      setCursor(cur);
    } catch (e) {
      if (feedReqRef.current === req) setFeedError(e);
    }
  }, []);

  useEffect(() => {
    // 2.6: paint Discover immediately; the generator list
    // loads alongside and only fills the chip row when it
    // lands. (The popular list's first entry is a personalized
    // "For You" generator whose feed answers anonymous
    // requests with an "authentication required" placeholder
    // post — Discover serves real public posts without login,
    // so it stays the default either way.)
    setFeedUri(DISCOVER_URI);
    void loadFeed(DISCOVER_URI);
    (async () => {
      try {
        const data = await xrpc<{ feeds: FeedGen[] }>("app.bsky.unspecced.getPopularFeedGenerators", { limit: "12" });
        setFeeds(data.feeds ?? []);
      } catch {
        setFeeds([]);
      }
    })();
  }, [loadFeed]);

  const moreFeed = async () => {
    if (!cursor || !feedUri) return;
    setBusyMore(true);
    try {
      // Same language filter as the initial load: walk pages
      // until ~10 more in-language posts arrive (max 5 pages).
      const target = getLang();
      let cur: string | undefined = cursor;
      const acc: FeedItem[] = [];
      for (let page = 0; page < 5 && cur; page++) {
        const params: Record<string, string> = { feed: feedUri, limit: "30", cursor: cur };
        const f: { feed: FeedItem[]; cursor?: string } = await xrpc("app.bsky.feed.getFeed", params);
        acc.push(...f.feed.filter((it: FeedItem) => postMatchesLang(it.post, target)));
        cur = f.cursor;
        if (acc.length >= 10) break;
      }
      setItems((prev) => {
        const seen = new Set((prev ?? []).map((it) => it.post.uri));
        return [...(prev ?? []), ...acc.filter((it) => !seen.has(it.post.uri))];
      });
      setCursor(cur);
    } catch {
      /* keep */
    } finally {
      setBusyMore(false);
    }
  };

  const [searchSort, setSearchSort] = useState<"top" | "latest">("top");
  /* B11 local features state. */
  const [bookmarks, setBookmarks] = useState<Post[]>(() => loadJson<Post[]>(BK_KEY, []));
  const [likes, setLikes] = useState<string[]>(() => loadJson<string[]>(LIKE_KEY, []));
  const [follows, setFollows] = useState<Actor[]>(() => loadJson<Actor[]>(FOLLOW_KEY, []));
  const [muteWords, setMuteWords] = useState<string[]>(() => loadJson<string[]>(MUTEW_KEY, []));
  const [muteDids, setMuteDids] = useState<string[]>(() => loadJson<string[]>(MUTED_KEY, []));
  const [bSearches, setBSearches] = useState<string[]>(() => loadJson<string[]>(BSEARCH_KEY, []));
  const [pinnedFeeds, setPinnedFeeds] = useState<string[]>(() => loadJson<string[]>(PIN_KEY, []));
  const [textSize, setTextSize] = useState<number>(() => {
    const v = loadJson<number>(TSIZE_KEY, 14);
    return v === 13 || v === 16 ? v : 14;
  });
  const [muteInput, setMuteInput] = useState("");

  const localValue: BskyLocal = useMemo(() => ({
    isBookmarked: (uri) => bookmarks.some((p) => p.uri === uri),
    toggleBookmark: (post) => {
      setBookmarks((prev) => {
        const has = prev.some((p) => p.uri === post.uri);
        const next = has ? prev.filter((p) => p.uri !== post.uri) : [post, ...prev].slice(0, 200);
        saveJson(BK_KEY, next);
        return next;
      });
    },
    isLiked: (uri) => likes.includes(uri),
    toggleLike: (uri) => {
      setLikes((prev) => {
        const next = prev.includes(uri) ? prev.filter((x) => x !== uri) : [uri, ...prev].slice(0, 500);
        saveJson(LIKE_KEY, next);
        return next;
      });
    },
    isFollowing: (did) => follows.some((a) => a.did === did),
    toggleFollow: (actor) => {
      setFollows((prev) => {
        const has = prev.some((a) => a.did === actor.did);
        const next = has ? prev.filter((a) => a.did !== actor.did) : [actor, ...prev];
        saveJson(FOLLOW_KEY, next);
        return next;
      });
    },
    isMutedDid: (did) => muteDids.includes(did),
    toggleMuteDid: (actor) => {
      setMuteDids((prev) => {
        const next = prev.includes(actor.did) ? prev.filter((x) => x !== actor.did) : [...prev, actor.did];
        saveJson(MUTED_KEY, next);
        return next;
      });
    },
    textSize,
  }), [bookmarks, likes, follows, muteDids, textSize]);

  const postVisible = useCallback(
    (p: Post): boolean => {
      if (muteDids.includes(p.author.did)) return false;
      const text = p.record?.text ?? "";
      return !muteWords.some((w) => w && text.includes(w));
    },
    [muteDids, muteWords],
  );
  const [searchCursor, setSearchCursor] = useState<string | undefined>(undefined);
  const [searchBusyMore, setSearchBusyMore] = useState(false);
  const runSearch = async (sortOverride?: "top" | "latest", qOverride?: string) => {
    const q = (qOverride ?? query).trim();
    if (!q) return;
    setBSearches((prev) => {
      const next = [q, ...prev.filter((x) => x !== q)].slice(0, 15);
      saveJson(BSEARCH_KEY, next);
      return next;
    });
    setSearchBusy(true);
    setSearchError(null);
    setSearchCursor(undefined);
    try {
      if (searchTab === "posts") {
        const data = await xrpc<{ posts: Post[]; cursor?: string }>("app.bsky.feed.searchPosts", {
          q,
          limit: "30",
          sort: sortOverride ?? searchSort,
        });
        setSearchPosts(data.posts);
        setSearchCursor(data.cursor);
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

  const moreSearch = async () => {
    const q = query.trim();
    if (!q || !searchCursor) return;
    setSearchBusyMore(true);
    try {
      const data = await xrpc<{ posts: Post[]; cursor?: string }>("app.bsky.feed.searchPosts", {
        q,
        limit: "30",
        sort: searchSort,
        cursor: searchCursor,
      });
      setSearchPosts((prev) => [...(prev ?? []), ...data.posts]);
      setSearchCursor(data.cursor);
    } catch {
      /* keep what we have */
    } finally {
      setSearchBusyMore(false);
    }
  };

  /** Hashtag tap: run a post search for the tag (2.6). */
  const searchTag = (tag: string) => {
    setView({ kind: "home" });
    setSearchTab("posts");
    setQuery(`#${tag}`);
    void runSearch(undefined, `#${tag}`);
  };

  const openProfile = (actor: string) => setView({ kind: "profile", actor });
  const openThread = (uri: string) => setView({ kind: "thread", uri });

  return (
    <BskyLocalCtx.Provider value={localValue}>
    <div className="h-full overflow-y-auto bg-slate-950 text-slate-100">
      {view.kind === "profile" ? (
        <ProfileView actor={view.actor} onBack={() => setView({ kind: "home" })} onAuthor={openProfile} onThread={openThread} onTag={searchTag} />
      ) : view.kind === "thread" ? (
        <ThreadView uri={view.uri} onBack={() => setView({ kind: "home" })} onAuthor={openProfile} onThread={openThread} onTag={searchTag} />
      ) : view.kind === "saved" ? (
        <div className="mx-auto w-full max-w-3xl px-3 py-3">
          <button className="mb-3 rounded bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-700" onClick={() => setView({ kind: "home" })}>
            {tr("← 戻る")}</button>
          <h2 className="mb-2 text-sm font-semibold text-slate-300">{tr("保存した投稿")}</h2>
          {bookmarks.length === 0 && <p className="py-6 text-center text-sm text-slate-500">{tr("保存した投稿はまだありません")}</p>}
          <div className="flex flex-col gap-2">
            {bookmarks.map((p) => (
              <PostCard key={p.uri} post={p} onAuthor={openProfile} onThread={openThread} onTag={searchTag} />
            ))}
          </div>
        </div>
      ) : view.kind === "follows" ? (
        <div className="mx-auto w-full max-w-3xl px-3 py-3">
          <button className="mb-3 rounded bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-700" onClick={() => setView({ kind: "home" })}>
            {tr("← 戻る")}</button>
          <h2 className="mb-2 text-sm font-semibold text-slate-300">{tr("フォロー中（この端末）")}</h2>
          <p className="mb-2 text-[11px] text-slate-500">{tr("この端末だけのリストです。Bluesky本体のフォローとは別です。")}</p>
          {follows.length === 0 && <p className="py-6 text-center text-sm text-slate-500">{tr("フォロー中の人はいません")}</p>}
          <div className="flex flex-col gap-2">
            {follows.map((a) => (
              <div key={a.did} className="flex w-full items-center gap-3 rounded-lg border border-slate-700/80 bg-slate-100 dark:bg-slate-800/60 px-3 py-2.5">
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => openProfile(a.did)}>
                  {a.avatar ? (
                    <img src={a.avatar} alt="" className="h-10 w-10 rounded-full" loading="lazy" />
                  ) : (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-700">🦋</span>
                  )}
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-slate-800 dark:text-slate-100">{a.displayName || a.handle}</span>
                    <span className="block truncate text-xs text-slate-400">@{a.handle}</span>
                  </span>
                </button>
                <button
                  className="shrink-0 rounded-full bg-slate-700 px-2.5 py-1 text-[11px] text-slate-100 hover:bg-slate-600"
                  onClick={() => localValue.toggleFollow(a)}
                >
                  {tr("解除")}
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="mx-auto w-full max-w-3xl px-3 py-3">
          <div className={`flex gap-2 ${phone ? "flex-col" : "flex-row items-center"}`}>
            <div className="flex items-center gap-2">
              <span className="text-2xl">🦋</span>
              <h1 className="text-lg font-bold">Bluesky</h1>
              <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-500 dark:text-slate-400">{tr("閲覧専用")}</span>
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
                placeholder={searchTab === "posts" ? tr("投稿を検索…") : tr("ユーザーを検索…")}
                className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-50 px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 dark:bg-slate-900 dark:text-slate-100"
              />
              <div className="flex shrink-0 overflow-hidden rounded-lg border border-slate-600 text-sm">
                {(["posts", "actors"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`px-2.5 py-2 ${searchTab === t ? "bg-sky-700 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
                    onClick={() => setSearchTab(t)}
                  >
                    {t === "posts" ? tr("投稿") : tr("人")}
                  </button>
                ))}
              </div>
              <button type="submit" className="shrink-0 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500">
                {tr("検索")}</button>
            </form>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <button
              onClick={() => setView({ kind: "saved" })}
              className="rounded-full bg-white/5 px-3 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-white/10"
            >
              {<I18nText jp={"保存した投稿"} />} ({bookmarks.length})
            </button>
            <button
              onClick={() => setView({ kind: "follows" })}
              className="rounded-full bg-white/5 px-3 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-white/10"
            >
              {tr("フォロー中")} ({follows.length})
            </button>
            <span className="ml-2 text-slate-500">{tr("文字サイズ")}</span>
            {[13, 14, 16].map((px) => (
              <button
                key={px}
                onClick={() => {
                  setTextSize(px);
                  saveJson(TSIZE_KEY, px);
                }}
                className={`rounded-full px-2.5 py-1 ${textSize === px ? "bg-sky-700 text-white" : "bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-white/10"}`}
              >
                {px === 13 ? tr("小") : px === 14 ? tr("標準") : tr("大")}
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <input
              value={muteInput}
              onChange={(e) => setMuteInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && muteInput.trim()) {
                  const next = [...new Set([...muteWords, muteInput.trim()])];
                  setMuteWords(next);
                  saveJson(MUTEW_KEY, next);
                  setMuteInput("");
                }
              }}
              placeholder={tr("ミュートワードを追加")}
              aria-label={tr("ミュートワードを追加")}
              className="w-44 rounded-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500"
            />
            {muteWords.map((w) => (
              <span key={w} className="inline-flex items-center gap-1 rounded-full bg-red-950 px-2.5 py-1 text-red-200">
                {w}
                <button
                  aria-label={tr("削除")}
                  onClick={() => {
                    const next = muteWords.filter((x) => x !== w);
                    setMuteWords(next);
                    saveJson(MUTEW_KEY, next);
                  }}
                >
                  ×
                </button>
              </span>
            ))}
            {muteDids.length > 0 && (
              <button
                className="rounded-full bg-white/5 px-2.5 py-1 text-slate-500 dark:text-slate-400 hover:bg-white/10"
                onClick={() => {
                  setMuteDids([]);
                  saveJson(MUTED_KEY, []);
                }}
              >
                {tr("アカウントのミュートを全解除")} ({muteDids.length})
              </button>
            )}
          </div>
          {bSearches.length > 0 && !searching && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500">{tr("検索履歴")}</span>
              {bSearches.slice(0, 6).map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    setSearchTab("posts");
                    setQuery(s);
                    void runSearch(undefined, s);
                  }}
                  className="rounded-full bg-white/5 px-2.5 py-1 text-slate-500 dark:text-slate-400 hover:bg-white/10"
                >
                  {s}
                </button>
              ))}
              <button
                className="text-slate-500 hover:text-slate-300"
                onClick={() => {
                  setBSearches([]);
                  saveJson(BSEARCH_KEY, []);
                }}
              >
                {tr("履歴を消す")}
              </button>
            </div>
          )}

          {searching || searchBusy || searchError ? (
            <div className="mt-4">
              <div className="mb-2 flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-300">{tr("検索結果")}</h2>
                {searchTab === "posts" && (
                  <select
                    value={searchSort}
                    onChange={(e) => {
                      const v = e.target.value as "top" | "latest";
                      setSearchSort(v);
                      void runSearch(v);
                    }}
                    className="ml-2 rounded-md border border-slate-600 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs text-slate-700 dark:text-slate-200"
                    title={tr("投稿検索の並び替え")}
                  >
                    <option value="top">{tr("人気順")}</option>
                    <option value="latest">{tr("新着順")}</option>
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
                  {tr("クリア")}</button>
              </div>
              {searchError ? (
                <ErrorBox error={searchError} onRetry={runSearch} />
              ) : searchBusy ? (
                <Loading />
              ) : searchPosts ? (
                searchPosts.length === 0 ? (
                  <p className="py-6 text-center text-sm text-slate-500">{tr("見つかりませんでした")}</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {searchPosts.filter(postVisible).map((p) => (
                      <PostCard key={p.uri} post={p} onAuthor={openProfile} onThread={openThread} onTag={searchTag} />
                    ))}
                    {searchCursor && (
                      <button className="mt-1 w-full rounded-lg bg-slate-100 dark:bg-slate-800 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-700" onClick={moreSearch} disabled={searchBusyMore}>
                        {searchBusyMore ? tr("読み込み中…") : tr("もっと見る")}
                      </button>
                    )}
                  </div>
                )
              ) : searchActors ? (
                searchActors.length === 0 ? (
                  <p className="py-6 text-center text-sm text-slate-500">{tr("見つかりませんでした")}</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {searchActors.map((a) => (
                      <button
                        key={a.did}
                        className="flex w-full items-center gap-3 rounded-lg border border-slate-700/80 bg-slate-100 dark:bg-slate-800/60 px-3 py-2.5 text-left hover:border-sky-700 hover:bg-slate-100 dark:bg-slate-800"
                        onClick={() => openProfile(a.did)}
                      >
                        {a.avatar ? (
                          <img src={a.avatar} alt="" className="h-10 w-10 rounded-full" loading="lazy" />
                        ) : (
                          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-700">🦋</span>
                        )}
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-slate-800 dark:text-slate-100">{a.displayName || a.handle}</span>
                          <span className="block truncate text-xs text-slate-400">
                            @{a.handle}
                            {a.followersCount !== undefined ? tr(" ・ フォロワー {followers}", { "followers": fmtNum(a.followersCount) }) : ""}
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
                {[...(feeds ?? [])]
                  .sort((a, b) => (pinnedFeeds.includes(a.uri) ? 0 : 1) - (pinnedFeeds.includes(b.uri) ? 0 : 1))
                  .map((f) => (
                  <span
                    key={f.uri}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full py-0 pr-1.5 text-xs font-medium ${
                      feedUri === f.uri ? "bg-sky-600 text-white" : "bg-white/5 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    <button
                      className="py-2 pl-3"
                      onClick={() => {
                        setFeedUri(f.uri);
                        void loadFeed(f.uri);
                      }}
                    >
                      {pinnedFeeds.includes(f.uri) ? <LucideGlyph name="map-pin" size={12} /> : null} {f.displayName}
                    </button>
                    <button
                      aria-label={pinnedFeeds.includes(f.uri) ? tr("ピン留めを外す") : tr("ピン留め")}
                      title={pinnedFeeds.includes(f.uri) ? tr("ピン留めを外す") : tr("ピン留め")}
                      className="rounded-full px-1 py-2 opacity-70 hover:opacity-100"
                      onClick={() => {
                        const next = pinnedFeeds.includes(f.uri)
                          ? pinnedFeeds.filter((x) => x !== f.uri)
                          : [...pinnedFeeds, f.uri];
                        setPinnedFeeds(next);
                        saveJson(PIN_KEY, next);
                      }}
                    >
                      <LucideGlyph name="map-pin" size={14} />
                    </button>
                  </span>
                ))}
                {feeds === null && <span className="text-xs text-slate-500">{tr("フィード一覧を読み込み中…")}</span>}
                {feedUri && (
                  <button
                    className="shrink-0 rounded-full bg-white/5 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 hover:bg-white/10"
                    onClick={() => void loadFeed(feedUri)}
                    title={tr("このフィードを再読み込み")}
                  >
                    {tr("↻ 再読み込み")}</button>
                )}
              </div>
              {feedError ? (
                <ErrorBox error={feedError} onRetry={() => feedUri && loadFeed(feedUri)} />
              ) : !items ? (
                <Loading />
              ) : (
                <>
                  <p className="mb-2 text-[11px] leading-relaxed text-slate-500">
                    {tr("お使いの言語の投稿だけを表示しています")}</p>
                  <FeedList items={items.filter((it) => postVisible(it.post))} onAuthor={openProfile} onThread={openThread} onTag={searchTag} />
                  {cursor && (
                    <button className="mt-3 w-full rounded-lg bg-slate-100 dark:bg-slate-800 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-700" onClick={moreFeed} disabled={busyMore}>
                      {busyMore ? tr("読み込み中…") : tr("もっと見る")}
                    </button>
                  )}
                </>
              )}
              <p className="mt-6 text-center text-xs text-slate-500">
                {tr("ログインなしで見られる公開情報だけを表示しています。投稿・いいね・自分のタイムラインは bsky.app で。")}</p>
            </>
          )}
        </div>
      )}
    </div>
    </BskyLocalCtx.Provider>
  );
}
