/**
 * Instagram — real app (W6, 2026-11-26), graduated from the proxy
 * wrapper. No login: public posts/reels are read through three
 * measured layers, all via the native-TLS relay (lib/relayFetch.ts):
 *
 *   1. Crawler-UA og fetch of the post page (metadata: author,
 *      likes, caption head, cover image). Old posts (2020-21) often
 *      have no og tags — surfaced honestly in the UI.
 *   2. Crawler-UA /embed fetch (carousel images, reel mp4) — the
 *      media fallback when og only carries a cover.
 *   3. Cobalt public instance (media resolver) — attempted first for
 *      detail media, but the instance rate-limits the relay's shared
 *      egress IPs (measured 429 on 2026-11-26), so failures fall back
 *      to layers 1-2 silently.
 *
 * Discovery (recommend / search) uses Yahoo! JAPAN search through
 * the relay: image search `site:instagram.com <word>` returns real
 * post URLs (measured 14-15 for Japanese words), web search returns
 * public accounts (profile summary only — a profile's post grid is
 * NOT obtainable without login, stated in the UI).
 *
 * Relay egress was measured end-to-end before shipping (2026-11-26):
 * og 200, embed 200 (carousel jpgs + reel mp4), Yahoo 200. Cobalt
 * via relay = 429 (see above).
 *
 * 2.1 (2026-11-27): design overhaul to mirror the real Instagram
 * app — wordmark top bar, vertical post-card feed (author header,
 * action row, likes, caption), bottom tab bar (home / search /
 * reels / profile), carousel dots + swipe in detail, profile stats
 * row. Data layers and behavior are unchanged from 2.0.
 *
 * 2.2 (2026-11-27, user requests): local likes that actually work —
 * the heart toggles, the count moves, and the choice persists on
 * device (nothing is sent to Instagram; there is no account). The
 * author-name gap is fixed at the parse layer: og:description only
 * carries "N likes, M comments - user on …" for some posts
 * (measured 1 of 4 sampled); the rest carry just the caption, so
 * the name now also comes from og:title ("Name on Instagram: …",
 * present in 4 of 4). Likes feed a local taste profile (authors /
 * hashtags / source keywords) that re-ranks the feed, and a
 * first-launch interest picker seeds the feed keywords; both live
 * only in localStorage and can be changed from the profile tab.
 *
 * 2.4 (2026-11-27, user: "Instagram不安定すぎる" + genre parity):
 * the metadata layer is multi-source now. Measured over 4 probe
 * rounds through the production relay: Yahoo discovery and the
 * embed endpoints answered 200 in every round, while the OG page
 * flapped 429<->200 within minutes and the single Cobalt instance
 * sat at 429 from the relay's shared egress. The old design made
 * EVERY feed card depend on OG, so an OG burst limit emptied the
 * whole feed. Now:
 *   1. captioned embed is the primary metadata source — one fetch
 *      carries author, full caption, like count, all carousel
 *      images and the reel mp4 (measured on posts and reels).
 *   2. OG is an enrichment/fallback source (comments, dates).
 *   3. Cobalt rotates over two community instances (xenon.zone
 *      measured 200 through the relay; liubquanti kept second —
 *      it answers direct but 429s the relay egress in bursts).
 *   4. Discovery falls back to Yahoo web-search codes when image
 *      search returns too few posts.
 * ddinstagram was evaluated as a third source and rejected:
 * HTTP 530 through the relay (unreachable from that egress).
 * The interest picker now offers the shared 50 genres
 * (lib/genres.ts, same list as TikTok — ゲーム and IT・PC
 * included); saved picks are genre names, unchanged in format.
 *
 * 2.5 (2026-11-27, user: "読み込みが長いのは耐えられない"):
 * speed pass. Every relay fetch now times out at 7s (was 25s),
 * Cobalt at 6s per instance; the feed/search/reels grids paint
 * progressively — each card renders the moment its metadata
 * lands instead of after the whole batch settles — inside a
 * hard 12s budget for the initial feed; bulk metadata fetches
 * skip the per-card OG fallback (embed only), concurrency is
 * 5 (was 3). Targets: first cards within ~5s on a healthy
 * upstream, and never more than ~12s of blank loading before
 * content or an error with retry.
 *
 * 2.11 (2026-12-01): a "site" tab opens the official Instagram
 * site itself through ProxyFrame (origin-isolated proxy — the
 * wariraOS form), so a login performed there can go through.
 * The frame mounts on the first visit and then stays mounted
 * (hidden) so the proxied session survives tab switches. The
 * other tabs remain the no-login public viewer, unchanged.
 *
 * 2.14 (2026-12-02): behavioural signals (lib/feedAlgo) join the
 * local recommender. Opening a post's detail view records an
 * "open" signal, saving records "save" (likes stay with the
 * existing taste profile — no double counting), and a video in
 * the detail view (where reels actually play; the reels tab is
 * a thumbnail grid) records complete/long/some/skip from the
 * <video> element's real playback ratio on exit, falling back
 * to dwell time when no duration is available. scoreCard adds
 * feedSignalScore(loadFeedSignals("instagram"), author, topics)
 * — topics are the caption's hashtags plus the genres detected
 * in the caption / the keyword that surfaced the card — so the
 * feed, reels and search grids re-rank by what the user
 * actually watches, on top of likes and picked genres (which
 * stay a soft reference, never a hard filter). The official-
 * site ProxyFrame tab records nothing.
 *
 * 2.16 (2026-12-08): load-failure fix, found via an external
 * review ("Instagramは読み込めなかった") and in-app measurement.
 * The default genre-name constants (REC_GENRE_NAMES /
 * REEL_GENRE_NAMES) were built with t(), so in every
 * non-Japanese UI locale the translated names missed the
 * canonical BY_NAME keys in lib/genres, the discovery keyword
 * pool resolved empty, and the feed and reels failed instantly
 * with ZERO network traffic — a fresh en profile showed the
 * "no posts in your language" box within seconds without a
 * single relay call. The constants now hold canonical names,
 * and both loaders fall back to the defaults if name
 * resolution ever returns an empty pool again. The upstreams
 * themselves measured healthy the same day (Yahoo image search
 * 200 with post codes, captioned embed 200 with full
 * metadata), so no route changes were needed.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { relayFetch, type RelayResponse } from "../lib/relayFetch";
import { usePhoneLayout } from "../lib/phoneLayout";
import {
  GENRES,
  genreByName,
  igKeywordsFor,
  migrateGenreNames,
} from "../lib/genres";
import {
  feedSignalScore,
  hasFeedSignals,
  loadFeedSignals,
  recordFeedSignal,
  type FeedSignalKind,
  type FeedSignals,
} from "../lib/feedAlgo";
import { GenreGrid } from "../components/GenrePicker";
import ProxyFrame, {
  type ProxyPhase,
  type ProxyProbe,
} from "../components/ProxyFrame";
import ProxyProgressBar from "../components/ProxyProgress";
import { useDevMode } from "../lib/devMode";

import { t, getLang } from "../lib/i18n";
import "./i18n/InstagramApp";
import { I18nText } from "../components/I18nText";
const BOT_UA =
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
/** Cobalt instances, tried in order for detail media (2.4: the
 *  single-instance design sat behind one rate limit — xenon.zone
 *  measured 200 through the production relay, liubquanti answers
 *  direct but 429s the relay's shared egress in bursts, so it is
 *  kept as the second chance rather than the only one). */
const COBALT_INSTANCES = [
  "https://rue-cobalt.xenon.zone/",
  "https://api.cobalt.liubquanti.click/",
];
/** Default feed genres when the user picked none (names from the
 *  shared 50-genre list; the pool is built from their IG words).
 *  2.16: these are CANONICAL genre names (the lib/genres BY_NAME
 *  keys) used purely as lookup keys — they must NOT go through
 *  t(). Until 2.15 they were t()-wrapped, so in every non-Japanese
 *  UI locale the translated names missed every BY_NAME entry, the
 *  discovery keyword pool came back empty, and the feed and reels
 *  died instantly with zero network traffic (measured 2026-12-08:
 *  fresh en profile -> the "no posts in your language" box within
 *  seconds, not one relay call). Display code translates at render
 *  time (GenreGrid), never here. */
const REC_GENRE_NAMES = ["旅行", "グルメ", "カフェ", "写真", "風景", "ファッション"];
/** Reel-tab genres; one IG word per genre, as before. */
const REEL_GENRE_NAMES = ["ダンス", "ペット", "グルメ", "旅行"];
const SEARCHES_KEY = "webos.instagram.searches";
const LIKES_KEY = "webos.instagram.likes.v1";
const SAVED_KEY = "webos.instagram.saved.v1";
const PREFS_KEY = "webos.instagram.prefs.v1";
/** v2.7 feed/reels paint cache (SWR): the last good grid paints
 *  instantly on open and the live pipeline refreshes behind it.
 *  TikTok has had this since 3.5; Instagram re-ran the whole
 *  discovery pipeline on every open (measured 6.1s warm on the
 *  VM egress, 13.3s cold) with nothing on screen meanwhile. */
const FEED_CACHE_KEY = "webos.instagram.feedcache.v1";
const REELS_CACHE_KEY = "webos.instagram.reelscache.v1";

function readCardCache(key: string, sig: string): PostCard[] | null {
  try {
    const j = JSON.parse(localStorage.getItem(key) ?? "null") as {
      sig?: string;
      cards?: PostCard[];
    } | null;
    if (!j || j.sig !== sig || !Array.isArray(j.cards)) return null;
    const cards = dedupeCards(
      j.cards.filter(
        (c) => c && typeof c.code === "string" && typeof c.url === "string",
      ),
    );
    return cards.length > 0 ? cards : null;
  } catch {
    return null;
  }
}

/** The identity of a card's main photo (CDN filename — unique per
 *  uploaded media, shared by every size variant of that photo). */
function cardImageKey(c: PostCard): string | null {
  if (!c.image) return null;
  return c.image.split("/").pop()?.split("?")[0] ?? null;
}

/** Drop duplicate posts: the same post can arrive twice when two
 *  discovery routes surface it, when an older cache (written
 *  before a merge fix) is painted back, or when the same media is
 *  indexed under both its /p/ and /reel/ forms. Identity is the
 *  shortcode first, then the main photo's filename as a backstop.
 *  Applied at every merge point and at the cache boundary. */
function dedupeCards(cards: PostCard[]): PostCard[] {
  const byCode = new Set<string>();
  const byImage = new Set<string>();
  const out: PostCard[] = [];
  for (const c of cards) {
    if (byCode.has(c.code)) continue;
    const ik = cardImageKey(c);
    if (ik && byImage.has(ik)) continue;
    byCode.add(c.code);
    if (ik) byImage.add(ik);
    out.push(c);
  }
  return out;
}

/** Rough caption language from its script and (for Latin text) a
 *  stopword vote. Kana is decisive for Japanese; Han without kana
 *  reads as Chinese. Returns null when there is no usable text —
 *  undetectable posts are kept OUT of the language-filtered feed
 *  (owner instruction, 2026-11-29). */
type CaptionLang = "ja" | "zh" | "ko" | "ar" | "ru" | "en" | "it";
function detectCaptionLang(text?: string): CaptionLang | null {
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

function writeCardCache(key: string, sig: string, cards: PostCard[]): void {
  try {
    localStorage.setItem(
      key,
      JSON.stringify({ sig, at: Date.now(), cards: dedupeCards(cards).slice(0, 24) }),
    );
  } catch {
    /* quota / private mode: cache is best-effort */
  }
}

/** Interest categories are the shared 50 genres in lib/genres.ts
 *  (same list as TikTok). Picks persist as genre NAMES — the same
 *  storage format as the 12-genre era — and each genre maps to the
 *  IG search words the feed pool is built from. */

interface IgPrefs {
  categories: string[];
  done: boolean;
}

/** One liked post, kept with the signals the local recommender
 *  learns from (author / hashtags / the keyword that surfaced it). */
interface LikeRec {
  code: string;
  author?: string;
  tags: string[];
  keyword?: string;
  at: number;
}

interface PostCard {
  code: string;
  kind: "p" | "reel";
  url: string;
  image?: string;
  /** Account handle (@user) when the description parse yields it. */
  author?: string;
  /** Display name from og:title — present even when the handle is
   *  not (the crawler page carries no handle for most posts). */
  authorName?: string;
  caption?: string;
  likes?: string;
  comments?: string;
  /** The search keyword that surfaced this card (feed/search). */
  keyword?: string;
}

interface PostDetail extends PostCard {
  images: string[];
  video?: string;
  date?: string;
}

function decodeEntities(s: string): string {
  const ta = document.createElement("textarea");
  ta.innerHTML = s;
  return ta.value;
}

/** relayFetch does not follow redirects; walk them manually. */
async function relayGet(
  url: string,
  ua: string,
  // v2.5: the default timeout drops 25s -> 7s. First paint must
  // never wait on one hanging fetch; callers that need a
  // different budget pass it explicitly.
  timeoutMs = 7000,
): Promise<RelayResponse> {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    const res = await relayFetch(current, {
      headers: { "user-agent": ua },
      timeoutMs,
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (loc) {
        current = new URL(loc, current).toString();
        continue;
      }
    }
    return res;
  }
  throw new Error("redirect loop");
}

function parseOg(html: string): { image?: string; description?: string; title?: string } {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const get = (prop: string) =>
    doc.querySelector(`meta[property="${prop}"]`)?.getAttribute("content") ??
    doc.querySelector(`meta[name="${prop}"]`)?.getAttribute("content") ??
    undefined;
  const image = get("og:image");
  const description = get("og:description");
  const title = get("og:title");
  return {
    image: image ? decodeEntities(image) : undefined,
    description: description ? decodeEntities(description) : undefined,
    title: title ? decodeEntities(title) : undefined,
  };
}

/** "229K likes, 894 comments - nasa on January 8, 2026: "caption…"" */
function parseDescription(desc?: string): {
  author?: string;
  caption?: string;
  likes?: string;
  comments?: string;
  date?: string;
} {
  if (!desc) return {};
  // The closing quote is often missing: og:description is truncated
  // upstream, so the caption group must not require it.
  const m = desc.match(
    /^([\d.,KM]+) likes?, ([\d.,KM]+) comments? - (.+?) on ([^:]+): "([\s\S]*?)"?$/,
  );
  if (m) {
    return { likes: m[1], comments: m[2], author: m[3], date: m[4], caption: m[5] };
  }
  return { caption: desc };
}

/**
 * Author name from og:title. Post pages carry "{name} on
 * Instagram: "{caption}"" even when og:description has no author
 * (measured 4/4 sampled posts vs 1/4 for the description format).
 * The name is the account's display name — for many accounts it
 * equals the handle, for others it is a human name (くるみ etc.).
 * A trailing "(@handle)" is split out when present.
 */
function parseTitleAuthor(title?: string): { author?: string; authorName?: string } {
  if (!title) return {};
  const m = title.match(/^(.+?)\s+on Instagram(?::|\s*-)/);
  if (!m) return {};
  const raw = m[1].trim();
  const hm = raw.match(/^(.*?)\s*\(@([A-Za-z0-9_.]+)\)\s*$/);
  if (hm) return { author: hm[2], authorName: hm[1].trim() || hm[2] };
  // A handle-shaped single token doubles as its own display name.
  if (/^[A-Za-z0-9_.]+$/.test(raw)) return { author: raw, authorName: raw };
  return { authorName: raw };
}

function extractTags(text?: string): string[] {
  if (!text) return [];
  const tags: string[] = [];
  for (const m of text.matchAll(/#([^\s#＃]+)/g)) {
    const t = m[1].replace(/[#＃]$/, "").trim();
    if (t && !tags.includes(t)) tags.push(t);
    if (tags.length >= 12) break;
  }
  return tags;
}

/** "159" / "12,345" / "229K" / "1.2M" -> number (approximate for K/M). */
function parseCount(s?: string): number | null {
  if (!s) return null;
  const t = s.replace(/,/g, "").trim();
  const m = t.match(/^([\d.]+)([KM])?$/i);
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return null;
  if (m[2]?.toUpperCase() === "K") return Math.round(n * 1e3);
  if (m[2]?.toUpperCase() === "M") return Math.round(n * 1e6);
  return Math.round(n);
}

function formatCount(n: number, abbreviated: boolean): string {
  if (!abbreviated) return n.toLocaleString("en-US");
  if (n >= 1e6) return `${trimNum(n / 1e6)}M`;
  if (n >= 1e3) return `${trimNum(n / 1e3)}K`;
  return String(n);
}

function trimNum(v: number): string {
  const s = v >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
  return s.endsWith(".0") ? s.slice(0, -2) : s;
}

/** The like count as displayed: the source count, +1 while the
 *  local like is on. Unparseable counts pass through unchanged. */
function bumpCount(s: string | undefined, likedNow: boolean): string | undefined {
  if (!likedNow || !s) return s;
  const n = parseCount(s);
  if (n === null) return s;
  return formatCount(n + 1, /[KM]/i.test(s));
}

function loadLikes(): LikeRec[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LIKES_KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (x): x is LikeRec =>
        !!x && typeof x === "object" && typeof (x as LikeRec).code === "string",
    );
  } catch {
    return [];
  }
}

function loadSaved(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function loadPrefs(): IgPrefs | null {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw) as IgPrefs;
    if (!j || !Array.isArray(j.categories)) return null;
    // Genre-list migration (50-genre era): unknown names drop
    // out. All 12-era names still exist, so saved picks pass
    // through unchanged in practice.
    return {
      categories: migrateGenreNames(j.categories.filter((c) => typeof c === "string")),
      done: true,
    };
  } catch {
    return null;
  }
}

function storeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode — state still works for the session */
  }
}

/* ---- local taste profile: what the likes say the user enjoys ---- */

interface Taste {
  authors: Map<string, number>;
  tags: Map<string, number>;
  keywords: Map<string, number>;
}

function buildTaste(likes: LikeRec[]): Taste {
  const authors = new Map<string, number>();
  const tags = new Map<string, number>();
  const keywords = new Map<string, number>();
  const bump = (m: Map<string, number>, k?: string) => {
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  };
  for (const r of likes) {
    bump(authors, r.author);
    for (const t of r.tags) bump(tags, t);
    bump(keywords, r.keyword);
  }
  return { authors, tags, keywords };
}

/** Behavioural-signal keys for one card (2.14, lib/feedAlgo).
 *  The author key is the handle, lowercased so the same account
 *  matches however a source capitalised it; topics are the
 *  caption's hashtags plus every shared genre whose IG/TT words
 *  appear in the caption, plus the genre(s) behind the search
 *  keyword that surfaced the card. Record and score both go
 *  through these helpers, so the two sides always agree. */
function authorKey(c: { author?: string }): string | undefined {
  return c.author ? c.author.toLowerCase() : undefined;
}

function cardTopics(c: PostCard): string[] {
  const topics = new Set<string>(extractTags(c.caption));
  const text = (c.caption ?? "").toLowerCase();
  if (text) {
    for (const g of GENRES) {
      if ([...g.ig, ...g.tt].some((k) => text.includes(k.toLowerCase()))) {
        topics.add(g.name);
      }
    }
  }
  if (c.keyword) {
    for (const g of GENRES) if (g.ig.includes(c.keyword)) topics.add(g.name);
    topics.add(c.keyword);
  }
  return [...topics].slice(0, 16);
}

/** One reel/video viewing session in the detail view (2.14).
 *  The reels tab itself is a thumbnail grid — playback happens
 *  in the detail <video>, whose currentTime/duration gives the
 *  real watched ratio. maxRatio only grows, so seeking back
 *  cannot erase progress already made. */
interface WatchSession {
  code: string;
  maxRatio: number;
  startedAt: number;
  recorded: boolean;
}

/** Fold a finished viewing session into the signal store.
 *  Ratio bands map to the feedAlgo kinds; when no ratio was
 *  ever reported (duration unavailable), dwell time stands in:
 *  >=10s reads as "long", >=4s as "some", anything shorter as
 *  an immediate "skip". Idempotent per session. */
function recordWatchOutcome(card: PostCard, session: WatchSession): void {
  if (session.recorded || session.code !== card.code) return;
  session.recorded = true;
  const ratio = session.maxRatio;
  const elapsedSec = (Date.now() - session.startedAt) / 1000;
  let kind: FeedSignalKind;
  if (ratio >= 0.9) kind = "complete";
  else if (ratio >= 0.5) kind = "long";
  else if (ratio >= 0.2) kind = "some";
  else if (ratio > 0) kind = "skip";
  else if (elapsedSec >= 10) kind = "long";
  else if (elapsedSec >= 4) kind = "some";
  else kind = "skip";
  recordFeedSignal("instagram", {
    kind,
    author: authorKey(card),
    topics: cardTopics(card),
  });
}

/** Higher = earlier in the feed. Liked authors dominate, then
 *  shared hashtags, then the keyword / chosen category it came
 *  from — plus, since 2.14, the behavioural signal score (what
 *  the user actually opened / watched / saved). Purely local:
 *  nothing leaves the device. */
function scoreCard(
  c: PostCard,
  taste: Taste,
  prefs: IgPrefs | null,
  sig?: FeedSignals,
): number {
  let s = 0;
  if (c.author && taste.authors.has(c.author)) s += 6 * Math.min(3, taste.authors.get(c.author)!);
  const tags = extractTags(c.caption);
  for (const t of tags) if (taste.tags.has(t)) s += 3;
  if (c.keyword) {
    if (taste.keywords.has(c.keyword)) s += 2;
    // Picks are genre names; the card's keyword is an IG search
    // word — match it against the picked genres' word sets.
    if (prefs && igKeywordsFor(prefs.categories).includes(c.keyword)) s += 2;
  }
  s += feedSignalScore(sig ?? loadFeedSignals("instagram"), authorKey(c), cardTopics(c));
  return s;
}

function rankCards(cards: PostCard[], taste: Taste, prefs: IgPrefs | null): PostCard[] {
  // Final safety net at the render boundary: no duplicate post
  // reaches the screen whatever path filled the list.
  cards = dedupeCards(cards);
  const sig = loadFeedSignals("instagram");
  if (
    taste.authors.size === 0 &&
    taste.tags.size === 0 &&
    !(prefs && prefs.categories.length) &&
    !hasFeedSignals(sig)
  ) {
    return cards;
  }
  return cards
    .map((c, i) => ({ c, i, s: scoreCard(c, taste, prefs, sig) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.c);
}

/** The name a card shows: handle first, then the og:title display
 *  name, then an honest "couldn't get it" — never a fake name. */
function displayName(c: { author?: string; authorName?: string }): string {
  return c.author ?? c.authorName ?? t("名前を取得できませんでした");
}

/** Profile og:description often starts "12K Followers, 34 Following, 56 Posts - …" */
function parseProfileStats(desc?: string): {
  followers?: string;
  following?: string;
  posts?: string;
  bio?: string;
} {
  if (!desc) return {};
  const m = desc.match(
    /^([\d.,KMkm]+)\s*Followers?,\s*([\d.,KMkm]+)\s*Following,\s*([\d.,KMkm]+)\s*Posts?\s*-\s*([\s\S]*)$/,
  );
  if (m) return { followers: m[1], following: m[2], posts: m[3], bio: m[4] };
  return { bio: desc };
}

/** Profile stats fallback (2.7): the profile page itself now
 *  302-redirects to the login wall from the relay egress
 *  (measured 2026-11-28: /nasa/ → /accounts/login/ → 429), so
 *  the OG route yields nothing at all and the profile showed
 *  "—" forever. Yahoo's web results carry the same public
 *  counts in the profile result's snippet ("104M followers ·
 *  95 following · 5030 posts · @nasa: "bio…""). Best-effort:
 *  the match only counts when the username appears just before
 *  it, so another account's snippet cannot leak in. */
async function fetchProfileStatsViaSearch(user: string): Promise<{
  followers?: string;
  following?: string;
  posts?: string;
  bio?: string;
} | null> {
  try {
    const res = await relayGet(
      `https://search.yahoo.co.jp/search?p=${encodeURIComponent(
        `instagram.com/${user}`,
      )}`,
      BROWSER_UA,
    );
    if (res.status !== 200) return null;
    const text = decodeEntities(res.bodyText.replace(/<[^>]+>/g, " ")).replace(
      /\s+/g,
      " ",
    );
    const m = text.match(
      /([\d.,]+[KMB]?)\s*followers\s*·\s*([\d.,]+[KMB]?)\s*following\s*·\s*([\d.,]+)\s*posts/i,
    );
    if (!m || m.index === undefined) return null;
    const before = text.slice(Math.max(0, m.index - 200), m.index).toLowerCase();
    if (!before.includes(user.toLowerCase()) && !before.includes("instagram.com")) {
      return null;
    }
    const out: { followers?: string; following?: string; posts?: string; bio?: string } = {
      followers: m[1],
      following: m[2],
      posts: m[3],
    };
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 300);
    const bioM = after.match(/:\s*[“"]([^”"]{4,200})[”"]/);
    if (bioM) out.bio = bioM[1].trim();
    return out;
  } catch {
    return null;
  }
}

function unescapeEmbed(html: string): string {
  // Embed pages nest JSON inside JS strings, so URLs arrive with
  // multi-level escaping ("https:\\\\/\\\\/host\\\\/path.mp4" measured
  // in the wild). Collapse every backslash run before a slash.
  return html
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\+\//g, "/")
    .replace(/&amp;/g, "&");
}

/** Display-worthiness score for one CDN variant of a photo. The
 *  embed page ships every size of every photo (150px thumbs up to
 *  the original); the card/detail views want the largest plain
 *  variant — the original (an "e35" URL with no size segment)
 *  first, then the biggest explicit size, with square-cropped
 *  variants ranked below plain ones of similar size. */
function imageVariantScore(u: string): number {
  const stp = u.match(/[?&]stp=([^&]+)/)?.[1] ?? "";
  const size = stp.match(/(?:^|_)(?:s|p)(\d+)x(\d+)/);
  const area = size ? Number(size[1]) * Number(size[2]) : 16_000_000;
  const cropped = /(?:^|_)c\d+\.\d+\.\d+\.\d+a(?:_|$)/.test(stp);
  return cropped ? area * 0.85 : area;
}

function embedMedia(html: string): { images: string[]; video?: string } {
  const text = unescapeEmbed(html);
  const video = text.match(/https:\/\/[^"'\s]+?\.mp4[^"'\s]*/)?.[0];
  // Profile pictures ride the t51.*-19 media type (the numeric
  // prefix changed over time — 2885-19, now 82787-19 — so match
  // the type generically). The author's avatar sits FIRST in the
  // page, and the old exact-string skip stopped matching, so cards
  // ended up showing the 150px avatar blown up full-width (the
  // black "hub" image the owner reported, 2026-11-29).
  const best = new Map<string, { url: string; score: number }>();
  const order: string[] = [];
  for (const m of text.matchAll(/https:\/\/[^"'\s]+?\.jpg[^"'\s]*/g)) {
    const u = m[0];
    if (/\/t51\.\d+-19\//.test(u)) continue; // profile pictures
    const key = u.split("/").pop()?.split("?")[0] ?? u;
    const score = imageVariantScore(u);
    const cur = best.get(key);
    if (!cur) {
      best.set(key, { url: u, score });
      order.push(key);
    } else if (score > cur.score) {
      best.set(key, { url: u, score });
    }
  }
  return { images: order.map((k) => best.get(k)!.url), video };
}

async function fetchCobaltFrom(
  instance: string,
  postUrl: string,
): Promise<{ images: string[]; video?: string } | null> {
  try {
    const res = await relayFetch(instance, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ url: postUrl }),
      timeoutMs: 6000,
    });
    if (res.status !== 200) return null;
    const j = JSON.parse(res.bodyText) as {
      status?: string;
      url?: string;
      picker?: { url: string; type?: string }[];
    };
    if (j.status === "picker" && j.picker) {
      const images = j.picker.filter((p) => p.type !== "video").map((p) => p.url);
      const video = j.picker.find((p) => p.type === "video")?.url;
      return { images, video };
    }
    if (j.status === "redirect" && j.url) return { images: [], video: j.url };
    return null;
  } catch {
    return null;
  }
}

/** Detail media via Cobalt, rotating over the instance pool so a
 *  single instance's rate limit cannot block the viewer (2.4). */
async function fetchCobaltMedia(
  postUrl: string,
): Promise<{ images: string[]; video?: string } | null> {
  for (const instance of COBALT_INSTANCES) {
    const r = await fetchCobaltFrom(instance, postUrl);
    if (r && (r.images.length > 0 || r.video)) return r;
  }
  return null;
}

/**
 * Parse the captioned embed page. Unlike the plain embed (whose
 * visible text carries no caption), /embed/captioned/ ships the
 * author (CaptionUsername), the full caption text (Caption div),
 * the like count (SocialProof) and every media URL — a complete
 * card in a single fetch, on the endpoint family that measured
 * the most stable through the relay (200 in every probe round
 * while the OG page flapped). Measured 2026-11-27 on a carousel
 * post and a reel.
 */
function parseEmbedPost(html: string): {
  author?: string;
  caption?: string;
  likes?: string;
  images: string[];
  video?: string;
} {
  const media = embedMedia(html);
  let author: string | undefined;
  const cu = html.match(/CaptionUsername[^>]*>([^<]+)</);
  if (cu?.[1]) author = decodeEntities(cu[1]).trim() || undefined;
  if (!author) {
    const hu = html.match(/class="[^"]*Username[^"]*"[^>]*>([^<]+)</);
    if (hu?.[1]) author = decodeEntities(hu[1]).trim() || undefined;
  }
  let caption: string | undefined;
  const capM = html.match(/class="Caption"[^>]*>([\s\S]*?)<\/div>/);
  if (capM) {
    const inner = capM[1]
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "");
    let text = decodeEntities(inner)
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    // The caption block opens with the author's own name (the
    // CaptionUsername anchor's text survives tag stripping).
    if (author && text.startsWith(author)) {
      text = text.slice(author.length).trim();
    }
    if (text) caption = text;
  }
  const likesM =
    html.match(/SocialProof[\s\S]{0,400}?([\d,]+)\s*likes?/) ??
    html.match(/([\d,]+)\s*likes?</);
  return {
    author,
    caption,
    likes: likesM?.[1],
    images: media.images,
    video: media.video,
  };
}

/** OG-page metadata (the pre-2.4 primary path). Rich when it
 *  answers (comments count, title author), but the page rate-
 *  limits in bursts from shared egress IPs — hence fallback /
 *  enrichment duty only since 2.4. */
async function fetchOgCard(url: string): Promise<PostCard | null> {
  const m = url.match(/instagram\.com\/(p|reel)\/([A-Za-z0-9_-]+)/);
  if (!m) return null;
  const kind = m[1] as "p" | "reel";
  const code = m[2];
  try {
    const res = await relayGet(url, BOT_UA);
    if (res.status !== 200) return null;
    const og = parseOg(res.bodyText);
    if (!og.image) return null;
    const d = parseDescription(og.description);
    const t = parseTitleAuthor(og.title);
    return {
      code,
      kind,
      url: `https://www.instagram.com/${kind}/${code}/`,
      image: og.image,
      author: d.author ?? t.author,
      authorName: t.authorName,
      caption: d.caption,
      likes: d.likes,
      comments: d.comments,
    };
  } catch {
    return null;
  }
}

/**
 * Card metadata, multi-source (2.4): the captioned embed first —
 * it answered 200 in every measurement round and carries author /
 * caption / likes / media in one fetch — and the OG page as the
 * fallback for the posts the embed cannot describe. Before 2.4
 * every card depended on OG alone, so one burst limit (429)
 * emptied the entire feed; that dependency is gone.
 */
async function fetchPostMeta(
  url: string,
  // Bulk callers (feed/search/reels) skip the OG fallback: the
  // embed is the stable source, OG is the flaky one, and a
  // per-card second fetch doubled the tail latency of a whole
  // grid. Single-post callers (profile grid) keep the fallback.
  ogFallback = true,
): Promise<PostCard | null> {
  const m = url.match(/instagram\.com\/(p|reel)\/([A-Za-z0-9_-]+)/);
  if (!m) return null;
  const kind = m[1] as "p" | "reel";
  const code = m[2];
  try {
    const res = await relayGet(
      `https://www.instagram.com/${kind}/${code}/embed/captioned/`,
      BOT_UA,
    );
    if (res.status === 200) {
      const em = parseEmbedPost(res.bodyText);
      if (em.images.length > 0 || em.video) {
        return {
          code,
          kind,
          url: `https://www.instagram.com/${kind}/${code}/`,
          image: em.images[0],
          author: em.author,
          caption: em.caption,
          likes: em.likes,
        };
      }
    }
  } catch {
    /* fall through to OG */
  }
  return ogFallback ? fetchOgCard(url) : null;
}

async function fetchPostDetail(card: PostCard): Promise<PostDetail> {
  const base: PostDetail = { ...card, images: card.image ? [card.image] : [] };
  // 1) Cobalt rotation (best media: full carousel + direct video).
  const cobalt = await fetchCobaltMedia(card.url);
  if (cobalt) {
    if (cobalt.images.length) base.images = cobalt.images;
    if (cobalt.video) base.video = cobalt.video;
  }
  // 2) Captioned embed: media top-up plus author/caption/likes.
  let captionedOk = false;
  try {
    const res = await relayGet(
      `https://www.instagram.com/${card.kind}/${card.code}/embed/captioned/`,
      BOT_UA,
    );
    if (res.status === 200) {
      captionedOk = true;
      const em = parseEmbedPost(res.bodyText);
      if (em.images.length > base.images.length) base.images = em.images;
      if (em.video && !base.video) base.video = em.video;
      base.author = base.author ?? em.author;
      base.caption = base.caption ?? em.caption;
      base.likes = base.likes ?? em.likes;
    }
  } catch {
    /* keep what we have */
  }
  // 3) Plain embed, only when the captioned variant failed
  // outright and media is still thin.
  if (
    !captionedOk &&
    (!base.video || (card.kind === "p" && base.images.length <= 1))
  ) {
    try {
      const res = await relayGet(
        `https://www.instagram.com/${card.kind}/${card.code}/embed`,
        BOT_UA,
      );
      if (res.status === 200) {
        const em = embedMedia(res.bodyText);
        if (em.images.length > base.images.length) base.images = em.images;
        if (em.video && !base.video) base.video = em.video;
      }
    } catch {
      /* keep what we have */
    }
  }
  // 4) OG enrichment (best effort): comments count and anything
  // still missing. A throttled OG must not fail the detail view —
  // the sources above already filled the essentials.
  if (!base.comments || !base.caption) {
    const meta = await fetchOgCard(card.url);
    if (meta) {
      base.author = base.author ?? meta.author;
      base.authorName = base.authorName ?? meta.authorName;
      base.caption = base.caption ?? meta.caption;
      base.likes = base.likes ?? meta.likes;
      base.comments = base.comments ?? meta.comments;
      if (!base.image && meta.image) {
        base.image = meta.image;
        if (base.images.length === 0) base.images = [meta.image];
      }
    }
  }
  return base;
}

async function yahooImageSearch(
  keyword: string,
  // v2.5 progressive delivery: each card is handed to the caller
  // the moment its metadata lands, so grids paint card-by-card
  // instead of after the slowest fetch of the whole batch.
  onCard?: (card: PostCard) => void,
  // Optional hard budget: once past the deadline (and at least
  // one card delivered) workers stop launching new fetches.
  deadline = 0,
): Promise<PostCard[]> {
  const res = await relayGet(
    `https://search.yahoo.co.jp/image/search?p=${encodeURIComponent(
      `site:instagram.com ${keyword}`,
    )}`,
    BROWSER_UA,
  );
  if (res.status !== 200) throw new Error(`yahoo ${res.status}`);
  const found: { code: string; kind: "p" | "reel" }[] = [];
  const seen = new Set<string>();
  for (const m of res.bodyText.matchAll(/instagram\.com\/(p|reel)\/([A-Za-z0-9_-]+)/g)) {
    if (seen.has(m[2])) continue;
    seen.add(m[2]);
    found.push({ kind: m[1] as "p" | "reel", code: m[2] });
    if (found.length >= 14) break;
  }
  // Discovery fallback (2.4): when image search comes back thin,
  // the web-search result page also links post URLs — harvest
  // codes from there too before giving the keyword up as empty.
  if (found.length < 6) {
    try {
      const wres = await relayGet(
        `https://search.yahoo.co.jp/search?p=${encodeURIComponent(
          `site:instagram.com ${keyword}`,
        )}`,
        BROWSER_UA,
      );
      if (wres.status === 200) {
        for (const m of wres.bodyText.matchAll(/instagram\.com\/(p|reel)\/([A-Za-z0-9_-]+)/g)) {
          if (seen.has(m[2])) continue;
          seen.add(m[2]);
          found.push({ kind: m[1] as "p" | "reel", code: m[2] });
          if (found.length >= 14) break;
        }
      }
    } catch {
      /* best effort — the image results still stand */
    }
  }
  // Metadata with a concurrency cap of 5 (v2.5, was 3); drop
  // posts no source could describe. Bulk path: embed only, no
  // per-card OG fallback (see fetchPostMeta).
  const out: PostCard[] = [];
  let idx = 0;
  const workers = Array.from({ length: 5 }, async () => {
    while (idx < found.length) {
      if (deadline && Date.now() > deadline && out.length > 0) return;
      const f = found[idx++];
      const meta = await fetchPostMeta(
        `https://www.instagram.com/${f.kind}/${f.code}/`,
        false,
      );
      if (meta) {
        const card = { ...meta, keyword };
        out.push(card);
        onCard?.(card);
      }
    }
  });
  await Promise.all(workers);
  return out;
}

async function yahooWebSearch(keyword: string): Promise<string[]> {
  try {
    const res = await relayGet(
      `https://search.yahoo.co.jp/search?p=${encodeURIComponent(
        `site:instagram.com ${keyword}`,
      )}`,
      BROWSER_UA,
    );
    if (res.status !== 200) return [];
    const users: string[] = [];
    const seen = new Set<string>();
    for (const m of res.bodyText.matchAll(/instagram\.com\/([A-Za-z0-9_.]+)\//g)) {
      const u = m[1];
      if (["p", "reel", "explore", "accounts", "about"].includes(u)) continue;
      if (seen.has(u)) continue;
      seen.add(u);
      users.push(u);
      if (users.length >= 8) break;
    }
    return users;
  } catch {
    return [];
  }
}

function loadSearches(): string[] {
  try {
    return JSON.parse(localStorage.getItem(SEARCHES_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

/* ---------------- icons (Instagram-style outline set) ---------------- */

type IconProps = { className?: string; filled?: boolean };

function Svg({
  className,
  filled,
  children,
  viewBox = "0 0 24 24",
}: IconProps & { children: React.ReactNode; viewBox?: string }) {
  return (
    <svg
      viewBox={viewBox}
      className={className}
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const IconHome = ({ className, filled }: IconProps) =>
  filled ? (
    <Svg className={className} filled>
      <path d="M12 2.7 2.6 11v10.1c0 .5.4.9.9.9h6.1c.5 0 .9-.4.9-.9v-6.6h3v6.6c0 .5.4.9.9.9h6.1c.5 0 .9-.4.9-.9V11L12 2.7z" />
    </Svg>
  ) : (
    <Svg className={className}>
      <path d="M3.5 11 12 3.8 20.5 11" />
      <path d="M5.8 9.3V20a.8.8 0 0 0 .8.8h4.2a.8.8 0 0 0 .8-.8v-5.6h.8V20a.8.8 0 0 0 .8.8h4.2a.8.8 0 0 0 .8-.8V9.3" />
    </Svg>
  );

const IconSearch = ({ className, filled }: IconProps) => (
  <Svg className={className}>
    <circle cx="11" cy="11" r="6.5" strokeWidth={filled ? 2.6 : 1.8} />
    <path d="M16 16 21 21" strokeWidth={filled ? 2.6 : 1.8} />
  </Svg>
);

const IconReels = ({ className, filled }: IconProps) => (
  <Svg className={className} filled={filled}>
    <rect x="3" y="3.5" width="18" height="17" rx="3.5" fill="none" stroke="currentColor" strokeWidth={filled ? 0 : 1.8} />
    {filled ? (
      <path d="M3.6 7.2 8.5 3.9a2 2 0 0 1 1.1-.4h2.5L9 7.5h11.9a3.5 3.5 0 0 1 .6 2v8a3.5 3.5 0 0 1-3.5 3.5H6A3.5 3.5 0 0 1 2.5 17.5v-8c0-.9.4-1.7 1.1-2.3zM14.6 10.6l-4.4 2.6a.6.6 0 0 0 0 1l4.4 2.6a.6.6 0 0 0 .9-.5v-5.2a.6.6 0 0 0-.9-.5z" transform="translate(0.5 0.5) scale(0.96)" />
    ) : (
      <>
        <path d="M3 9h18M8 3.8 11 9M14.5 3.8 17.5 9" />
        <path d="M10.2 12.4v4.1l3.9-2.05z" fill="currentColor" stroke="none" />
      </>
    )}
  </Svg>
);

const IconProfile = ({ className, filled }: IconProps) => (
  <Svg className={className} filled={filled}>
    <circle cx="12" cy="8" r="3.6" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={filled ? 0 : 1.8} />
    <path
      d="M4.8 20.2c1.3-3.4 4-5 7.2-5s5.9 1.6 7.2 5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
    />
  </Svg>
);

const IconHeart = ({ className, filled }: IconProps) => (
  <Svg className={className} filled={filled}>
    <path d="M12 20.6C6.2 16.6 3 13.4 3 9.7 3 7 5 5 7.5 5c1.8 0 3.5 1 4.5 2.5C13 6 14.7 5 16.5 5 19 5 21 7 21 9.7c0 3.7-3.2 6.9-9 10.9z" />
  </Svg>
);

const IconComment = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M12 4.2c4.9 0 8.8 3.5 8.8 7.8s-3.9 7.8-8.8 7.8c-1.1 0-2.2-.2-3.2-.5L4 20.6l1.1-3.2C3.9 15.9 3.2 14 3.2 12c0-4.3 3.9-7.8 8.8-7.8z" />
  </Svg>
);

const IconShare = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M21 3.2 10.6 13.6" />
    <path d="M21 3.2 14.4 20.8l-3.8-7.2-7.2-3.8z" />
  </Svg>
);

const IconBookmark = ({ className, filled }: IconProps) => (
  <Svg className={className} filled={filled}>
    <path d="M6.2 3.5h11.6V21L12 16.4 6.2 21z" />
  </Svg>
);

const IconPlusSquare = ({ className }: IconProps) => (
  <Svg className={className}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
    <path d="M12 8.2v7.6M8.2 12h7.6" />
  </Svg>
);

const IconRefresh = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M20.4 12a8.4 8.4 0 1 1-2.5-6.1" />
    <path d="M20.7 3.6v4.3h-4.3" />
  </Svg>
);

const IconBack = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M20 12H4.5M10 6l-6 6 6 6" />
  </Svg>
);

const IconDots = ({ className }: IconProps) => (
  <Svg className={className} filled>
    <circle cx="5" cy="12" r="1.7" />
    <circle cx="12" cy="12" r="1.7" />
    <circle cx="19" cy="12" r="1.7" />
  </Svg>
);

const IconPlay = ({ className }: IconProps) => (
  <Svg className={className} filled>
    <path d="M8 5.3v13.4c0 .8.9 1.3 1.6.9l10-6.7a1.05 1.05 0 0 0 0-1.8l-10-6.7A1.05 1.05 0 0 0 8 5.3z" />
  </Svg>
);

const IconGrid = ({ className }: IconProps) => (
  <Svg className={className}>
    <rect x="3.5" y="3.5" width="7" height="7" rx="1" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="1" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="1" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="1" />
  </Svg>
);

const IconClock = ({ className }: IconProps) => (
  <Svg className={className}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Svg>
);

/** Globe for the "official site" tab (2.11): a meridian/latitude
 *  outline in the same stroke style as the rest of the set. The
 *  filled (active) form keeps the outline — a solid globe would
 *  read as a filled circle at tab-bar size. */
const IconGlobe = ({ className }: IconProps) => (
  <Svg className={className}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17" />
    <path d="M12 3.5c2.3 2.3 3.5 5.1 3.5 8.5s-1.2 6.2-3.5 8.5c-2.3-2.3-3.5-5.1-3.5-8.5S9.7 5.8 12 3.5z" />
  </Svg>
);

/* ---------------- small building blocks ---------------- */

/** Gradient-ring avatar with the author's initial (no avatar URLs are
 *  available from og data, so this mirrors IG's story ring look). */
/** Feed card photo with an honest fallback: if the image itself
 *  cannot be loaded, show the placeholder instead of a black or
 *  broken frame. */
function CardImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className="flex aspect-square w-full items-center justify-center bg-neutral-900 text-4xl text-white">
        <LucideGlyph name="camera" size={36} color="#ffffff" />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      className="aspect-square w-full object-cover"
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

function Avatar({
  name,
  size = 32,
  ring = true,
}: {
  name?: string;
  size?: number;
  ring?: boolean;
}) {
  const initial = (name?.trim()?.[0] ?? "?").toUpperCase();
  const inner = (
    <span
      className="flex items-center justify-center rounded-full bg-gradient-to-br from-violet-500 via-pink-500 to-amber-400 font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.45 }}
    >
      {initial}
    </span>
  );
  if (!ring) return inner;
  return (
    <span className="inline-flex shrink-0 rounded-full bg-gradient-to-tr from-amber-400 via-pink-500 to-purple-600 p-[2px]">
      <span className="rounded-full bg-white p-[1.5px] dark:bg-black">{inner}</span>
    </span>
  );
}

function ActionRow({
  card,
  liked,
  saved,
  onLike,
  onSave,
  onComment,
}: {
  card: PostCard;
  liked: boolean;
  saved: boolean;
  onLike: () => void;
  onSave: () => void;
  onComment: () => void;
}) {
  const btn = "p-1.5 -m-0.5 transition active:scale-90";
  return (
    <div className="flex items-center gap-3 px-3 pt-2.5">
      <button
        type="button"
        aria-label={t("いいね")}
        onClick={onLike}
        className={`${btn} ${liked ? "text-rose-500" : "hover:opacity-60"}`}
      >
        <IconHeart className="h-6 w-6" filled={liked} />
      </button>
      <button
        type="button"
        aria-label={t("コメント")}
        onClick={onComment}
        className={`${btn} hover:opacity-60`}
      >
        <IconComment className="h-6 w-6" />
      </button>
      <a
        href={card.url}
        target="_blank"
        rel="noreferrer"
        aria-label={t("Instagramで開く")}
        className={`${btn} hover:opacity-60`}
      >
        <IconShare className="h-6 w-6" />
      </a>
      <button
        type="button"
        aria-label={t("保存")}
        onClick={onSave}
        className={`${btn} ml-auto hover:opacity-60`}
      >
        <IconBookmark className="h-6 w-6" filled={saved} />
      </button>
    </div>
  );
}

type TabId = "feed" | "search" | "reels" | "profile" | "open" | "site";

export default function InstagramApp() {
  const phone = usePhoneLayout();
  const dev = useDevMode();
  const [tab, setTab] = useState<TabId>("feed");
  // "site" tab (2.11, the official Instagram site through the
  // origin-isolated proxy, wariraOS style): the ProxyFrame mounts
  // on the first visit and then stays mounted — hidden, never
  // unmounted — so the proxied session (including a login done
  // inside the frame) survives switching to the other tabs.
  const [siteVisited, setSiteVisited] = useState(false);
  const [sitePhase, setSitePhase] = useState<ProxyPhase>("starting");
  const [siteError, setSiteError] = useState<string | null>(null);
  const [siteBooted, setSiteBooted] = useState(false);
  const [siteSlow, setSiteSlow] = useState(false);
  const [siteMountKey, setSiteMountKey] = useState(0);
  const [feed, setFeed] = useState<PostCard[]>([]);
  const [feedBusy, setFeedBusy] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [feedNote, setFeedNote] = useState<string | null>(null);
  const refreshCount = useRef(0);
  const feedRef = useRef<PostCard[]>([]);

  const [reels, setReels] = useState<PostCard[]>([]);
  const [reelsBusy, setReelsBusy] = useState(false);
  const [reelsError, setReelsError] = useState<string | null>(null);
  const [reelsNote, setReelsNote] = useState<string | null>(null);
  const reelsLoaded = useRef(false);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PostCard[]>([]);
  const [accounts, setAccounts] = useState<string[]>([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searches, setSearches] = useState<string[]>(loadSearches);

  const [urlInput, setUrlInput] = useState("");
  const [detail, setDetail] = useState<PostDetail | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [imgIdx, setImgIdx] = useState(0);
  const touchX = useRef<number | null>(null);
  // 2.14: the current detail-video viewing session (see
  // WatchSession / recordWatchOutcome). The effect below starts
  // a session when a video detail lands and folds it into the
  // signal store when the detail changes or closes — every exit
  // path (back button, tab switch, next-reel auto-advance,
  // unmount) passes through that cleanup.
  const watchRef = useRef<WatchSession | null>(null);
  useEffect(() => {
    if (!detail?.video) return;
    const card = detail;
    const session: WatchSession = {
      code: detail.code,
      maxRatio: 0,
      startedAt: Date.now(),
      recorded: false,
    };
    watchRef.current = session;
    return () => {
      if (watchRef.current === session) watchRef.current = null;
      recordWatchOutcome(card, session);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.code, detail?.video]);

  const [profile, setProfile] = useState<{
    user: string;
    image?: string;
    description?: string;
    stats?: {
      followers?: string;
      following?: string;
      posts?: string;
      bio?: string;
    };
    statsFailed?: boolean;
  } | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileInput, setProfileInput] = useState("");

  // Local likes / saves (2.2): the heart really toggles, the count
  // moves, and both persist on this device. Nothing is sent to
  // Instagram — there is no account to act as; the UI says so.
  const [likeRecs, setLikeRecs] = useState<LikeRec[]>(loadLikes);
  const liked = new Set(likeRecs.map((r) => r.code));
  const [saved, setSaved] = useState<Set<string>>(() => new Set(loadSaved()));
  const taste = buildTaste(likeRecs);

  /* B11: on-device follows / viewing history / author mutes /
   * post memos / grid density / reel auto-advance / saved sort. */
  const IG_FOLLOWS_KEY = "webos.instagram.follows.v1";
  const IG_HIST_KEY = "webos.instagram.history.v1";
  const IG_MUTED_KEY = "webos.instagram.muted.v1";
  const IG_MEMOS_KEY = "webos.instagram.memos.v1";
  const IG_DENSITY_KEY = "webos.instagram.density.v1";
  const IG_REELAUTO_KEY = "webos.instagram.reelAuto.v1";
  const IG_SAVEDSORT_KEY = "webos.instagram.savedSort.v1";
  const loadStrArr = (key: string): string[] => {
    try {
      const v = JSON.parse(localStorage.getItem(key) ?? "[]") as string[];
      return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
    } catch {
      return [];
    }
  };
  const [igFollows, setIgFollows] = useState<string[]>(() => loadStrArr(IG_FOLLOWS_KEY));
  const [igHist, setIgHist] = useState<PostCard[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(IG_HIST_KEY) ?? "[]") as PostCard[];
      return Array.isArray(v) ? v.filter((x) => x && x.code) : [];
    } catch {
      return [];
    }
  });
  const [igMuted, setIgMuted] = useState<string[]>(() => loadStrArr(IG_MUTED_KEY));
  const [igMemos, setIgMemos] = useState<Record<string, string>>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(IG_MEMOS_KEY) ?? "{}") as Record<string, string>;
      return v && typeof v === "object" ? v : {};
    } catch {
      return {};
    }
  });
  const [igDensity, setIgDensity] = useState<"cozy" | "compact">(() => {
    try {
      return localStorage.getItem(IG_DENSITY_KEY) === "compact" ? "compact" : "cozy";
    } catch {
      return "cozy";
    }
  });
  const [igReelAuto, setIgReelAuto] = useState<boolean>(() => {
    try {
      return localStorage.getItem(IG_REELAUTO_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [igRate, setIgRateState] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem("webos.instagram.rate"));
      return Number.isFinite(v) && v >= 0.25 && v <= 4 ? v : 1;
    } catch {
      return 1;
    }
  });
  const igVideoRef = useRef<HTMLVideoElement | null>(null);
  const setIgRate = useCallback((v: number) => {
    const next = Math.min(4, Math.max(0.25, Math.round(v * 20) / 20));
    setIgRateState(next);
    try {
      localStorage.setItem("webos.instagram.rate", String(next));
    } catch {
      /* ignore */
    }
    if (igVideoRef.current) igVideoRef.current.playbackRate = next;
  }, []);
  const [igSavedSort, setIgSavedSort] = useState<"recent" | "author">(() => {
    try {
      return localStorage.getItem(IG_SAVEDSORT_KEY) === "author" ? "author" : "recent";
    } catch {
      return "recent";
    }
  });
  const [igCopied, setIgCopied] = useState(false);
  const authorMuted = useCallback(
    (c: PostCard) => !!c.author && igMuted.includes(c.author),
    [igMuted],
  );
  const toggleIgFollow = useCallback((user: string) => {
    setIgFollows((prev) => {
      const next = prev.includes(user) ? prev.filter((x) => x !== user) : [user, ...prev];
      storeJson(IG_FOLLOWS_KEY, next);
      return next;
    });
  }, []);
  const toggleIgMute = useCallback((user: string) => {
    setIgMuted((prev) => {
      const next = prev.includes(user) ? prev.filter((x) => x !== user) : [...prev, user];
      storeJson(IG_MUTED_KEY, next);
      return next;
    });
  }, []);
  const recordIgHistory = useCallback((card: PostCard) => {
    setIgHist((prev) => {
      const next = [card, ...prev.filter((x) => x.code !== card.code)].slice(0, 40);
      storeJson(IG_HIST_KEY, next);
      return next;
    });
  }, []);

  const toggleLike = useCallback(
    (card: PostCard) => {
      setLikeRecs((prev) => {
        const has = prev.some((r) => r.code === card.code);
        const next = has
          ? prev.filter((r) => r.code !== card.code)
          : [
              {
                code: card.code,
                author: card.author,
                tags: extractTags(card.caption),
                keyword: card.keyword,
                at: Date.now(),
              },
              ...prev,
            ].slice(0, 300);
        storeJson(LIKES_KEY, next);
        return next;
      });
    },
    [],
  );

  const toggleSave = useCallback(
    (card: PostCard) => {
      // 2.14: saving (not un-saving) is a behavioural signal.
      // Likes deliberately do NOT record one — the taste profile
      // above already learns from them (no double counting).
      const adding = !saved.has(card.code);
      setSaved((prev) => {
        const next = new Set(prev);
        if (next.has(card.code)) next.delete(card.code);
        else next.add(card.code);
        storeJson(SAVED_KEY, [...next].slice(0, 300));
        return next;
      });
      if (adding) {
        recordFeedSignal("instagram", {
          kind: "save",
          author: authorKey(card),
          topics: cardTopics(card),
        });
      }
    },
    [saved],
  );

  // Interest preferences: null = never asked (first launch shows
  // the picker). Saved choices drive the feed's keyword pool.
  const [prefs, setPrefs] = useState<IgPrefs | null>(loadPrefs);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const showPrefs = prefsOpen || prefs === null;
  const savePrefs = useCallback((categories: string[]) => {
    const next: IgPrefs = { categories, done: true };
    storeJson(PREFS_KEY, next);
    setPrefs(next);
    setPrefsOpen(false);
  }, []);

  // Picker draft: re-seeded from the saved choices each time the
  // picker opens, so reopening from the profile tab edits in place.
  const [draftCats, setDraftCats] = useState<string[]>([]);
  useEffect(() => {
    if (showPrefs) setDraftCats(prefs?.categories ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPrefs]);

  const loadFeed = useCallback(async (useCache = false) => {
    setFeedBusy(true);
    setFeedError(null);
    setFeedNote(null);
    // Chosen interests lead the keyword pool; the built-in
    // rotation is the fallback when nothing was picked. Picks are
    // stored as genre names and mapped to their IG search words
    // here (2.4); words are deduped so rotation slots are not
    // wasted on repeats.
    let pool = [
      ...new Set(
        igKeywordsFor(
          prefs && prefs.categories.length > 0
            ? prefs.categories
            : REC_GENRE_NAMES,
        ),
      ),
    ];
    // 2.16: an empty pool must never dead-end the feed without a
    // single network attempt (the pre-2.16 locale bug did exactly
    // that). If name resolution ever comes back empty again —
    // stale picks, a renamed genre — fall back to the defaults.
    if (pool.length === 0) {
      pool = [...new Set(igKeywordsFor(REC_GENRE_NAMES))];
    }
    // v2.7 SWR: on the opening load, paint the last good grid
    // for this exact keyword pool first; the pipeline below
    // then refreshes it. A changed pool (prefs edited) misses
    // the signature and loads fresh.
    // v2.8 language filter (owner instruction, 2026-11-29): the
    // home feed shows only posts whose caption is in the user's
    // language — the OS language setting first (getLang already
    // falls back to the browser locale at startup). The language
    // is part of the cache signature so a pre-filter cache never
    // paints, and cached cards are filtered again on paint.
    const targetLang = getLang();
    const sig = pool.join("|") + "@" + targetLang;
    let paintedCache = false;
    if (useCache && feedRef.current.length === 0) {
      const cached = readCardCache(FEED_CACHE_KEY, sig);
      const cachedFiltered = cached
        ? cached.filter((c) => detectCaptionLang(c.caption) === targetLang)
        : null;
      if (cachedFiltered && cachedFiltered.length > 0) {
        feedRef.current = cachedFiltered;
        setFeed(cachedFiltered);
        paintedCache = true;
      }
    }
    // Upstream throttling is intermittent and time-of-day
    // dependent (measured 2026-11-27: the user's mornings worked,
    // the evening failed, and a fresh evening run here worked
    // again): Yahoo image search / Instagram OG fetches ride a
    // shared relay egress that gets rate-limited in bursts. On an
    // empty or failed attempt, rotate to the next keyword pair
    // and retry before surfacing an error — a single throttled
    // pair must not dead-end the whole feed.
    const merged: PostCard[] = [];
    const seen = new Set<string>();
    const seenImg = new Set<string>();
    let anyAttemptThrew = false;
    // v2.5: progressive paint. Cards render the moment each lands
    // (pre-2.5 the first paint waited for the whole keyword pair:
    // ~28 metadata fetches behind 25s timeouts).
    // v2.8: the language filter drops most discovered posts, so
    // the rotation keeps pulling fresh keyword pairs until enough
    // in-language posts are collected (target 12), the pool runs
    // out, or the budget ends — the feed must not come back
    // empty or skeletal just because the filter is strict.
    // v2.9: budget 30s -> 60s. Measured on the verify route: each
    // keyword pair costs several seconds of metadata fetches, so
    // 30s often converged to a handful of in-language posts (1-3).
    // Painting is progressive, so a longer budget only adds cards.
    const deadline = Date.now() + 60000;
    const push = (c: PostCard) => {
      if (detectCaptionLang(c.caption) !== targetLang) return;
      if (seen.has(c.code)) return;
      const ik = cardImageKey(c);
      if (ik && seenImg.has(ik)) return;
      seen.add(c.code);
      if (ik) seenImg.add(ik);
      merged.push(c);
      // Over a painted cache the grid stays until the fresh
      // batch is complete (swapping card-by-card would throw
      // away 20 cached posts for the first arrivals).
      if (!paintedCache) setFeed([...merged]);
    };
    const usedWords = new Set<string>();
    let cursor = refreshCount.current % pool.length;
    refreshCount.current += 1;
    while (merged.length < 12 && Date.now() < deadline) {
      const words: string[] = [];
      for (let k = 0; k < pool.length && words.length < 2; k++) {
        const w = pool[(cursor + k) % pool.length];
        if (!usedWords.has(w)) words.push(w);
      }
      if (words.length === 0) break;
      for (const w of words) usedWords.add(w);
      cursor = (cursor + 2) % pool.length;
      try {
        await Promise.all(
          words.map((w) => yahooImageSearch(w, push, deadline)),
        );
      } catch {
        anyAttemptThrew = true;
      }
    }
    if (merged.length > 0 && (!paintedCache || merged.length >= 3)) {
      feedRef.current = merged;
      setFeed(merged);
      writeCardCache(FEED_CACHE_KEY, sig, merged);
    } else if (paintedCache || feedRef.current.length > 0) {
      // The refresh came back empty/thin while content is on
      // screen: keep it and say so, instead of wiping the grid
      // into the error box (the pre-2.7 behavior on any burst
      // limit).
      setFeedNote(t("更新に失敗しました。前回の内容を表示しています。"));
    } else {
      setFeed([]);
      setFeedError(
        anyAttemptThrew
          ? t("取得に失敗しました。Instagram／検索側の一時的な制限（混雑）の可能性があります。時間をおいて「再試行」を押すか、検索タブや「URLで開く」もお試しください。")
          : t("お使いの言語の投稿が見つかりませんでした。時間をおいて「再試行」を押すか、検索タブや「URLで開く」もお試しください。"),
      );
    }
    setFeedBusy(false);
  }, [prefs]);

  useEffect(() => {
    void loadFeed(true);
  }, [loadFeed]);

  const loadReels = useCallback(async () => {
    setReelsBusy(true);
    setReelsError(null);
    setReelsNote(null);
    // v2.7 SWR, same pattern as the feed: paint the last good
    // reels grid, refresh behind it, keep it on failure.
    let paintedCache = false;
    if (reels.length === 0) {
      const cached = readCardCache(REELS_CACHE_KEY, "reels-v1");
      if (cached) {
        setReels(cached);
        paintedCache = true;
      }
    }
    try {
      let reelWords = REEL_GENRE_NAMES.flatMap(
        (n) => genreByName(n)?.ig.slice(0, 1) ?? [],
      );
      // 2.16: same empty-pool guard as the feed — never fail the
      // tab without a single network attempt.
      if (reelWords.length === 0) {
        reelWords = REC_GENRE_NAMES.flatMap(
          (n) => genreByName(n)?.ig.slice(0, 1) ?? [],
        );
      }
      // v2.5: reels also paint progressively as cards land.
      const merged: PostCard[] = [];
      const seen = new Set<string>();
      const push = (c: PostCard) => {
        if (c.kind !== "reel" || seen.has(c.code)) return;
        seen.add(c.code);
        merged.push(c);
        if (!paintedCache) setReels([...merged]);
      };
      await Promise.all(reelWords.map((w) => yahooImageSearch(w, push)));
      reelsLoaded.current = true;
      if (merged.length > 0 && (!paintedCache || merged.length >= 3)) {
        setReels(merged);
        writeCardCache(REELS_CACHE_KEY, "reels-v1", merged);
      } else if (paintedCache || reels.length > 0) {
        setReelsNote(t("更新に失敗しました。前回の内容を表示しています。"));
      } else {
        setReels([]);
        setReelsError(
          t("リールを取得できませんでした。時間をおいてもう一度お試しください。"),
        );
      }
    } catch {
      if (paintedCache || reels.length > 0) {
        setReelsNote(t("更新に失敗しました。前回の内容を表示しています。"));
      } else {
        setReelsError(t("取得に失敗しました。通信環境を確認して再試行してください。"));
      }
    } finally {
      setReelsBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (tab === "reels" && !reelsLoaded.current && !reelsBusy) void loadReels();
  }, [tab, loadReels, reelsBusy]);

  const openDetail = useCallback(async (card: PostCard) => {
    recordIgHistory(card);
    // 2.14: deliberately opening a post/reel is a signal.
    recordFeedSignal("instagram", {
      kind: "open",
      author: authorKey(card),
      topics: cardTopics(card),
    });
    setDetailBusy(true);
    setDetailError(null);
    setDetail(null);
    setImgIdx(0);
    setProfile(null);
    try {
      const d = await fetchPostDetail(card);
      if (d.images.length === 0 && !d.video) {
        setDetailError(
          t("この投稿のメディアを取得できませんでした（古い投稿では情報が公開されない場合があります）。"),
        );
      }
      setDetail(d);
    } catch {
      setDetailError(t("取得に失敗しました。再試行してください。"));
    } finally {
      setDetailBusy(false);
    }
  }, []);

  const runSearch = useCallback(
    async (word: string) => {
      const q = word.trim();
      if (!q) return;
      setSearchBusy(true);
      setSearchError(null);
      setDetail(null);
      setProfile(null);
      try {
        // The two sources fail independently (image search rides
        // the throttled path more often): one failing must not
        // take the other's results down with it.
        // v2.5: search results also paint progressively.
        const livePosts: PostCard[] = [];
        const pushPost = (c: PostCard) => {
          if (livePosts.some((p) => p.code === c.code)) return;
          livePosts.push(c);
          setResults([...livePosts]);
        };
        const [postsRes, acctsRes] = await Promise.allSettled([
          // v2.7: 20s budget — the search previously ran with
          // no deadline and measured 45s+ to settle on the VM
          // egress while its progressive results sat hidden
          // behind the spinner.
          yahooImageSearch(q, pushPost, Date.now() + 20000),
          yahooWebSearch(q),
        ]);
        const posts = postsRes.status === "fulfilled" ? dedupeCards(postsRes.value) : [];
        const accts = acctsRes.status === "fulfilled" ? acctsRes.value : [];
        setResults(posts);
        setAccounts(accts);
        if (posts.length === 0 && accts.length > 0) {
          setSearchError(
            t("投稿は取得できませんでした（Instagram／検索側の一時的な制限の可能性があります）。アカウントは下に表示しています。時間をおいてもう一度検索してください。"),
          );
        } else if (posts.length === 0 && postsRes.status === "rejected") {
          setSearchError(
            t("投稿を取得できませんでした（Instagram／検索側の一時的な制限の可能性があります）。時間をおいて再試行してください。"),
          );
        } else if (posts.length === 0) {
          setSearchError(t("投稿が見つかりませんでした。別の言葉で試してください。"));
        }
        const next = [q, ...searches.filter((s) => s !== q)].slice(0, 8);
        setSearches(next);
        try {
          localStorage.setItem(SEARCHES_KEY, JSON.stringify(next));
        } catch {
          /* private mode */
        }
      } catch {
        setSearchError(t("検索に失敗しました。再試行してください。"));
      } finally {
        setSearchBusy(false);
      }
    },
    [searches],
  );

  const removeSearch = (word: string) => {
    const next = searches.filter((s) => s !== word);
    setSearches(next);
    try {
      localStorage.setItem(SEARCHES_KEY, JSON.stringify(next));
    } catch {
      /* private mode */
    }
  };

  const openProfile = useCallback(async (user: string) => {
    const u = user.trim().replace(/^@/, "");
    if (!u) return;
    setProfileBusy(true);
    setProfile({ user: u });
    setDetail(null);
    try {
      let image: string | undefined;
      let description: string | undefined;
      let stats: {
        followers?: string;
        following?: string;
        posts?: string;
        bio?: string;
      } = {};
      try {
        const res = await relayGet(`https://www.instagram.com/${u}/`, BOT_UA);
        if (res.status === 200) {
          const og = parseOg(res.bodyText);
          image = og.image;
          description = og.description ?? og.title;
          stats = parseProfileStats(description);
        }
      } catch {
        /* fall through to the search-snippet source */
      }
      // v2.7: the profile page currently login-walls the relay
      // egress (302 → login → 429), leaving stats empty. Yahoo's
      // result snippet for the profile carries the same public
      // counts — fill whatever the OG route could not.
      if (!stats.followers) {
        const via = await fetchProfileStatsViaSearch(u);
        if (via) {
          stats = {
            followers: stats.followers ?? via.followers,
            following: stats.following ?? via.following,
            posts: stats.posts ?? via.posts,
            bio: stats.bio ?? via.bio,
          };
        }
      }
      const gotAnything =
        !!stats.followers || !!stats.posts || !!stats.bio || !!image;
      setProfile({
        user: u,
        image,
        description,
        stats,
        statsFailed: !gotAnything,
      });
    } catch {
      setProfile({ user: u, statsFailed: true });
    } finally {
      setProfileBusy(false);
    }
  }, []);

  const openByUrl = useCallback(() => {
    const m = urlInput.match(/instagram\.com\/(p|reel)\/([A-Za-z0-9_-]+)/);
    if (!m) {
      setDetailError(t("Instagramの投稿／リールのURLを貼り付けてください。"));
      return;
    }
    void openDetail({
      code: m[2],
      kind: m[1] as "p" | "reel",
      url: `https://www.instagram.com/${m[1]}/${m[2]}/`,
    });
  }, [urlInput, openDetail]);

  const goTab = (t: TabId) => {
    setTab(t);
    setDetail(null);
    setDetailError(null);
    setProfile(null);
    if (t === "site") setSiteVisited(true);
  };

  /* ---- official-site tab: proxy boot state (mirrors ServiceApp) ---- */

  const retrySite = useCallback(() => {
    setSitePhase("starting");
    setSiteError(null);
    setSiteBooted(false);
    setSiteSlow(false);
    setSiteMountKey((k) => k + 1);
  }, []);

  // Boot detection, ServiceApp's generic fallback: a completed
  // document with a reasonable amount of text counts as rendered.
  const handleSiteProbe = useCallback((probe: ProxyProbe) => {
    if (probe.readyState === "complete" && probe.textLen >= 150) {
      setSiteBooted(true);
    }
  }, []);

  // "Slow" hint after 30s without a boot (reset per mount).
  useEffect(() => {
    if (sitePhase !== "ready" || siteBooted) return;
    setSiteSlow(false);
    const id = window.setTimeout(() => setSiteSlow(true), 30000);
    return () => window.clearTimeout(id);
  }, [sitePhase, siteBooted, siteMountKey]);

  /* ---------------- feed post card ---------------- */

  const postCard = (c: PostCard) => (
    <article
      key={c.code}
      className="border-b border-neutral-200 bg-white pb-3 dark:border-neutral-800 dark:bg-black"
    >
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        {c.author ? (
          <button
            type="button"
            onClick={() => void openProfile(c.author!)}
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            <Avatar name={c.author ?? c.authorName} size={30} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold leading-tight">
                {displayName(c)}
              </span>
              {c.kind === "reel" && (
                <span className="block text-[11px] leading-tight text-neutral-500 dark:text-neutral-400">
                  {t("リール")}</span>
              )}
            </span>
          </button>
        ) : (
          <span className="flex min-w-0 items-center gap-2.5">
            <Avatar name={c.authorName} size={30} />
            <span className="min-w-0">
              <span
                className={`block truncate text-sm leading-tight ${
                  c.authorName
                    ? "font-semibold"
                    : "text-xs text-neutral-400 dark:text-neutral-500"
                }`}
              >
                {displayName(c)}
              </span>
              {c.kind === "reel" && (
                <span className="block text-[11px] leading-tight text-neutral-500 dark:text-neutral-400">
                  {t("リール")}</span>
              )}
            </span>
          </span>
        )}
        <a
          href={c.url}
          target="_blank"
          rel="noreferrer"
          aria-label={t("Instagramで開く")}
          className="ml-auto p-1 text-neutral-700 hover:opacity-60 dark:text-neutral-200"
        >
          <IconDots className="h-5 w-5" />
        </a>
      </div>
      <button
        type="button"
        onClick={() => void openDetail(c)}
        className="relative block w-full bg-black"
        aria-label={t("投稿を開く")}
      >
        {c.image ? (
          <CardImage src={c.image} alt={c.caption ?? ""} />
        ) : (
          <span className="flex aspect-square w-full items-center justify-center text-4xl text-white">
            <LucideGlyph name="camera" size={36} color="#ffffff" />
          </span>
        )}
        {c.kind === "reel" && (
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/45 text-white">
              <IconPlay className="ml-0.5 h-7 w-7" />
            </span>
          </span>
        )}
      </button>
      <ActionRow
        card={c}
        liked={liked.has(c.code)}
        saved={saved.has(c.code)}
        onLike={() => toggleLike(c)}
        onSave={() => toggleSave(c)}
        onComment={() => void openDetail(c)}
      />
      {(c.likes || c.comments) && (
        <div className="px-3 pt-1 text-sm">
          {c.likes && (
            <span className="font-semibold">
              {t("いいね！")}{bumpCount(c.likes, liked.has(c.code))}{t("件")}</span>
          )}
          {c.likes && c.comments && <span className="text-neutral-500 dark:text-neutral-400"> {t("・")}</span>}
          {c.comments && (
            <button
              type="button"
              onClick={() => void openDetail(c)}
              className="text-neutral-500 dark:text-neutral-400"
            >
              {t("コメント")}{c.comments}{t("件")}</button>
          )}
        </div>
      )}
      {c.caption && (
        <p className="px-3 pt-1 text-sm leading-snug">
          {(c.author || c.authorName) && (
            <span className="mr-1.5 font-semibold">{displayName(c)}</span>
          )}
          <span className="line-clamp-2">{c.caption}</span>
        </p>
      )}
    </article>
  );

  /* ---------------- explore grid (search results) ---------------- */

  const exploreGrid = (cards: PostCard[]) => (
    <div className="grid grid-cols-3 gap-[2px]">
      {cards.map((c) => (
        <button
          key={c.code}
          onClick={() => void openDetail(c)}
          className="relative aspect-square overflow-hidden bg-neutral-100 dark:bg-neutral-900"
          aria-label={c.caption ?? t("投稿を開く")}
        >
          {c.image ? (
            <img
              src={c.image}
              alt={c.caption ?? ""}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <span className="flex h-full items-center justify-center text-3xl"><LucideGlyph name="camera" size={30} /></span>
          )}
          {c.kind === "reel" && (
            <span className="absolute right-1.5 top-1.5 text-white drop-shadow">
              <IconReels className="h-5 w-5" filled />
            </span>
          )}
        </button>
      ))}
    </div>
  );

  const skeletonCards = (
    <div className="mx-auto w-full max-w-[470px]">
      {[0, 1].map((i) => (
        <div key={i} className="animate-pulse border-b border-neutral-200 pb-3 dark:border-neutral-800">
          <div className="flex items-center gap-2.5 px-3 py-2.5">
            <div className="h-8 w-8 rounded-full bg-neutral-200 dark:bg-neutral-800" />
            <div className="h-3 w-24 rounded bg-neutral-200 dark:bg-neutral-800" />
          </div>
          <div className="aspect-square w-full bg-neutral-200 dark:bg-neutral-800" />
          <div className="mx-3 mt-3 h-3 w-2/3 rounded bg-neutral-200 dark:bg-neutral-800" />
        </div>
      ))}
    </div>
  );

  /* ---------------- detail / profile views ---------------- */

  const detailView = detail && (
    <div className="mx-auto w-full max-w-[560px]">
      <article className="bg-white dark:bg-black">
        <div className="flex items-center gap-2.5 px-3 py-2.5">
          {detail.author ? (
            <button
              type="button"
              onClick={() => void openProfile(detail.author!)}
              className="flex min-w-0 items-center gap-2.5 text-left"
            >
              <Avatar name={detail.author ?? detail.authorName} size={30} />
              <span className="truncate text-sm font-semibold">
                {displayName(detail)}
              </span>
            </button>
          ) : (
            <span className="flex min-w-0 items-center gap-2.5">
              <Avatar name={detail.authorName} size={30} />
              <span
                className={`truncate text-sm ${
                  detail.authorName
                    ? "font-semibold"
                    : "text-xs text-neutral-400 dark:text-neutral-500"
                }`}
              >
                {displayName(detail)}
              </span>
            </span>
          )}
          <a
            href={detail.url}
            target="_blank"
            rel="noreferrer"
            aria-label={t("Instagramで開く")}
            className="ml-auto p-1 hover:opacity-60"
          >
            <IconDots className="h-5 w-5" />
          </a>
        </div>
        {detail.video ? (
          <>
          <video
            ref={igVideoRef}
            src={detail.video}
            poster={detail.images[0]}
            controls
            playsInline
            autoPlay={igReelAuto}
            onLoadedMetadata={(e) => {
              e.currentTarget.playbackRate = igRate;
            }}
            onTimeUpdate={(e) => {
              // 2.14: track the furthest playback ratio reached.
              const v = e.currentTarget;
              const s = watchRef.current;
              if (s && s.code === detail.code && v.duration > 0) {
                s.maxRatio = Math.max(s.maxRatio, v.currentTime / v.duration);
              }
            }}
            onEnded={() => {
              // 2.14: reaching the end is a "complete". With
              // auto-advance the session is folded by the effect
              // cleanup when the next detail lands; without it,
              // record now (a later replay starts no new session,
              // so this stays one signal per opening).
              const s = watchRef.current;
              if (s && s.code === detail.code) {
                s.maxRatio = 1;
                if (!igReelAuto) recordWatchOutcome(detail, s);
              }
              if (!igReelAuto) return;
              const pool = reels.length > 0 ? reels : feed;
              const idx = pool.findIndex((c) => c.code === detail.code);
              const next = pool[idx + 1] ?? pool.find((c) => c.code !== detail.code);
              if (next) void openDetail(next);
            }}
            className="max-h-[62vh] w-full bg-black object-contain"
          />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
            <span className="text-xs text-neutral-500 dark:text-neutral-400">{t("再生速度")}</span>
            <input
              type="range"
              min={0.25}
              max={4}
              step={0.05}
              value={igRate}
              onChange={(e) => setIgRate(Number(e.target.value))}
              aria-label={t("再生速度")}
              className="w-28 accent-pink-500"
            />
            <span className="text-xs font-semibold tabular-nums">
              {igRate.toFixed(2)}
              {t("倍")}
            </span>
            {[0.5, 1, 1.25, 1.5, 2].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setIgRate(r)}
                className={`rounded-full px-2.5 py-1 text-[11px] ${
                  igRate === r
                    ? "bg-neutral-900 font-bold text-white dark:bg-white dark:text-black"
                    : "bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
                }`}
              >
                {r}
                {t("倍")}
              </button>
            ))}
          </div>
          </>
        ) : detail.images.length > 0 ? (
          <div
            className="relative bg-black"
            onTouchStart={(e) => {
              touchX.current = e.touches[0].clientX;
            }}
            onTouchEnd={(e) => {
              if (touchX.current === null) return;
              const dx = e.changedTouches[0].clientX - touchX.current;
              touchX.current = null;
              if (Math.abs(dx) < 40 || detail.images.length < 2) return;
              setImgIdx((i) =>
                dx < 0
                  ? (i + 1) % detail.images.length
                  : (i - 1 + detail.images.length) % detail.images.length,
              );
            }}
          >
            <img
              src={detail.images[imgIdx]}
              alt={detail.caption ?? ""}
              className="max-h-[62vh] w-full object-contain"
            />
            {detail.images.length > 1 && (
              <>
                <button
                  onClick={() =>
                    setImgIdx((i) => (i - 1 + detail.images.length) % detail.images.length)
                  }
                  aria-label={t("前の画像")}
                  className="absolute left-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-lg font-bold text-neutral-800 shadow"
                >
                  ‹
                </button>
                <button
                  onClick={() => setImgIdx((i) => (i + 1) % detail.images.length)}
                  aria-label={t("次の画像")}
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-lg font-bold text-neutral-800 shadow"
                >
                  ›
                </button>
                <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">
                  {imgIdx + 1}/{detail.images.length}
                </span>
                <span className="absolute inset-x-0 bottom-2.5 flex justify-center gap-1.5">
                  {detail.images.map((_, i) => (
                    <span
                      key={i}
                      className={`h-1.5 w-1.5 rounded-full ${
                        i === imgIdx ? "bg-sky-500" : "bg-white/50"
                      }`}
                    />
                  ))}
                </span>
              </>
            )}
          </div>
        ) : null}
        <ActionRow
          card={detail}
          liked={liked.has(detail.code)}
          saved={saved.has(detail.code)}
          onLike={() => toggleLike(detail)}
          onSave={() => toggleSave(detail)}
          onComment={() => {}}
        />
        <div className="px-3 pb-4 pt-1">
          {(detail.likes || detail.comments) && (
            <div className="text-sm font-semibold">
              {detail.likes && (
                <>{t("いいね！")}{bumpCount(detail.likes, liked.has(detail.code))}{t("件")}</>
              )}
              {detail.likes && detail.comments && (
                <span className="font-normal text-neutral-500 dark:text-neutral-400"> {t("・")}</span>
              )}
              {detail.comments && (
                <span className="font-normal text-neutral-500 dark:text-neutral-400">
                  {t("コメント")}{detail.comments}{t("件")}</span>
              )}
            </div>
          )}
          {detail.caption && (
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">
              {(detail.author || detail.authorName) && (
                <span className="mr-1.5 font-semibold">{displayName(detail)}</span>
              )}
              {detail.caption}
            </p>
          )}
          {detail.date && (
            <div className="mt-1.5 text-[11px] uppercase tracking-wide text-neutral-400">
              {detail.date}
            </div>
          )}
          <a
            href={detail.url}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-block text-sm font-medium text-sky-600 hover:underline dark:text-sky-400"
          >
            {<I18nText jp={"Instagramで開く"} />}</a>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {detail.author && (
              <>
                <button
                  type="button"
                  onClick={() => toggleIgFollow(detail.author!)}
                  className={`rounded-full px-3 py-1.5 text-xs ${igFollows.includes(detail.author) ? "bg-sky-500 text-white" : "border border-neutral-300 dark:border-neutral-700"}`}
                >
                  {igFollows.includes(detail.author) ? t("フォロー中（この端末）") : t("フォロー（この端末）")}
                </button>
                <button
                  type="button"
                  onClick={() => toggleIgMute(detail.author!)}
                  className={`rounded-full px-3 py-1.5 text-xs ${igMuted.includes(detail.author) ? "bg-red-600 text-white" : "border border-neutral-300 dark:border-neutral-700"}`}
                >
                  {igMuted.includes(detail.author) ? t("ミュート中") : t("この作者をミュート")}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                const text = `${detail.caption ?? ""}\n${detail.url}`.trim();
                void navigator.clipboard
                  ?.writeText(text)
                  .then(() => {
                    setIgCopied(true);
                    window.setTimeout(() => setIgCopied(false), 1500);
                  })
                  .catch(() => {});
              }}
              className="rounded-full border border-neutral-300 px-3 py-1.5 text-xs dark:border-neutral-700"
            >
              {igCopied ? t("コピーしました") : t("共有テキストをコピー")}
            </button>
            {(detail.video || detail.images[imgIdx]) && (
              <button
                type="button"
                onClick={() => {
                  const src = detail.video ?? detail.images[imgIdx];
                  if (!src) return;
                  void (async () => {
                    try {
                      const res = await fetch(src);
                      if (!res.ok) throw new Error("fetch");
                      const blob = await res.blob();
                      const a = document.createElement("a");
                      a.href = URL.createObjectURL(blob);
                      a.download = detail.video ? `instagram-${detail.code}.mp4` : `instagram-${detail.code}.jpg`;
                      a.click();
                      window.setTimeout(() => URL.revokeObjectURL(a.href), 5000);
                    } catch {
                      window.open(src, "_blank", "noreferrer");
                    }
                  })();
                }}
                className="rounded-full border border-neutral-300 px-3 py-1.5 text-xs dark:border-neutral-700"
              >
                {detail.video ? t("動画を保存") : t("画像を保存")}
              </button>
            )}
            {detail.kind === "reel" && (
              <button
                type="button"
                onClick={() => {
                  const next = !igReelAuto;
                  setIgReelAuto(next);
                  try {
                    localStorage.setItem(IG_REELAUTO_KEY, next ? "1" : "0");
                  } catch {
                    /* ignore */
                  }
                }}
                className={`rounded-full px-3 py-1.5 text-xs ${igReelAuto ? "bg-sky-500 text-white" : "border border-neutral-300 dark:border-neutral-700"}`}
              >
                {t("次のリールを自動再生")}: {igReelAuto ? "ON" : "OFF"}
              </button>
            )}
          </div>
          <input
            value={igMemos[detail.code] ?? ""}
            onChange={(e) => {
              const next = { ...igMemos, [detail.code]: e.target.value };
              setIgMemos(next);
              storeJson(IG_MEMOS_KEY, next);
            }}
            placeholder={t("この投稿のメモ")}
            aria-label={t("この投稿のメモ")}
            className="mt-3 w-full rounded-full border border-neutral-300 bg-transparent px-3 py-2 text-xs outline-none focus:border-neutral-500 dark:border-neutral-700"
          />
        </div>
      </article>
      {detailError && (
        <p className="mx-3 mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-600 dark:bg-red-950 dark:text-red-300">
          {detailError}
        </p>
      )}
    </div>
  );

  const profileView = profile && (() => {
    const stats = profile.stats ?? parseProfileStats(profile.description);
    return (
      <div className="mx-auto w-full max-w-[560px] px-4 pt-4">
        <div className="flex items-center gap-5">
          {profile.image ? (
            <span className="inline-flex shrink-0 rounded-full bg-gradient-to-tr from-amber-400 via-pink-500 to-purple-600 p-[3px]">
              <img
                src={profile.image}
                alt={profile.user}
                className="h-[74px] w-[74px] rounded-full border-2 border-white object-cover dark:border-black"
              />
            </span>
          ) : (
            <Avatar name={profile.user} size={74} />
          )}
          <div className="flex flex-1 items-center justify-around text-center">
            {(
              [
                [stats.posts, t("投稿")],
                [stats.followers, t("フォロワー")],
                [stats.following, t("フォロー中")],
              ] as const
            ).map(([v, label]) => (
              <div key={label}>
                <div className="text-base font-bold leading-tight">{v ?? (profileBusy ? "…" : "—")}</div>
                <div className="text-xs text-neutral-500 dark:text-neutral-400">{label}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-3 text-sm font-semibold">@{profile.user}</div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => toggleIgFollow(profile.user)}
            className={`rounded-full px-3 py-1.5 text-xs ${igFollows.includes(profile.user) ? "bg-sky-500 text-white" : "border border-neutral-300 dark:border-neutral-700"}`}
          >
            {igFollows.includes(profile.user) ? t("フォロー中（この端末）") : t("フォロー（この端末）")}
          </button>
          <button
            type="button"
            onClick={() => toggleIgMute(profile.user)}
            className={`rounded-full px-3 py-1.5 text-xs ${igMuted.includes(profile.user) ? "bg-red-600 text-white" : "border border-neutral-300 dark:border-neutral-700"}`}
          >
            {igMuted.includes(profile.user) ? t("ミュート中") : t("この作者をミュート")}
          </button>
        </div>
        {profileBusy && (
          <div className="mt-1 text-xs text-neutral-400">{t("読み込み中…")}</div>
        )}
        {!profileBusy && profile.statsFailed && (
          <div className="mt-2 flex items-center gap-3 rounded-lg bg-amber-50 p-2.5 text-xs leading-relaxed text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
            <span>{t("プロフィール情報を取得できませんでした（Instagram側の制限中の可能性があります）。")}</span>
            <button
              type="button"
              onClick={() => void openProfile(profile.user)}
              className="shrink-0 rounded-full bg-amber-500 px-3 py-1 font-semibold text-white hover:bg-amber-400"
            >
              {t("再試行")}</button>
          </div>
        )}
        {stats.bio && (
          <p className="mt-1 whitespace-pre-wrap text-sm leading-snug">{stats.bio}</p>
        )}
        <div className="mt-4 flex items-center justify-center gap-6 border-t border-neutral-200 pt-2 dark:border-neutral-800">
          <span className="-mt-[9px] border-t border-neutral-900 pt-2 text-neutral-900 dark:border-white dark:text-white">
            <IconGrid className="h-6 w-6" />
          </span>
          <span className="pt-0 text-neutral-400">
            <IconReels className="h-6 w-6" />
          </span>
        </div>
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
          {t("プロフィールの投稿一覧は、ログインなしでは取得できません。投稿は「検索」や「URLで開く」から個別に開けます。")}</p>
        <a
          href={`https://www.instagram.com/${profile.user}/`}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-block text-sm font-medium text-sky-600 hover:underline dark:text-sky-400"
        >
          {<I18nText jp={"Instagramで開く"} />}</a>
      </div>
    );
  })();

  /* ---------------- first-launch interest picker ---------------- */

  const prefsView = (
    <div className="mx-auto w-full max-w-[470px] px-4 py-6">
      <h2 className="text-lg font-bold">{t("好きなジャンルを選んでください")}</h2>
      <p className="mt-2 text-sm leading-relaxed text-neutral-500 dark:text-neutral-400">
        {t("選んだジャンルの投稿がホームに出やすくなります。あとで付けた 「いいね」の傾向も合わせて、端末の中だけでおすすめを並べ替えます （外部に送信されることはありません）。プロフィールタブからいつでも変えられます。")}</p>
      <div className="mt-5">
        <GenreGrid value={draftCats} onChange={setDraftCats} variant="ig" />
      </div>
      <div className="mt-7 flex items-center gap-3">
        <button
          type="button"
          onClick={() => savePrefs(draftCats)}
          className="flex-1 rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-white"
        >
          {draftCats.length > 0 ? t("この内容で始める（{draftCats.length}件）", { "draftCats.length": draftCats.length }) : t("この内容で始める")}
        </button>
        {prefs ? (
          <button
            type="button"
            onClick={() => setPrefsOpen(false)}
            className="rounded-lg px-3 py-2.5 text-sm text-neutral-500 dark:text-neutral-400"
          >
            {t("キャンセル")}</button>
        ) : (
          <button
            type="button"
            onClick={() => savePrefs([])}
            className="rounded-lg px-3 py-2.5 text-sm text-neutral-500 dark:text-neutral-400"
          >
            {t("スキップ")}</button>
        )}
      </div>
      {likeRecs.length > 0 && (
        <p className="mt-4 text-[11px] leading-relaxed text-neutral-400">
          {t("いいね")}{likeRecs.length} {t("件がこの端末に保存されています（おすすめの並べ替えにだけ使います）。")}</p>
      )}
    </div>
  );

  /* ---------------- chrome (top bar / tab bar) ---------------- */

  const inSubView = !!profile || !!detail || detailBusy;
  const topTitle =
    profile?.user ?? (detail ? t("投稿") : tab === "open" ? t("URLで開く") : null);

  const tabs: { id: TabId; label: string; Icon: (p: IconProps) => JSX.Element }[] = [
    { id: "feed", label: t("ホーム"), Icon: IconHome },
    { id: "search", label: t("検索"), Icon: IconSearch },
    { id: "reels", label: t("リール"), Icon: IconReels },
    { id: "profile", label: t("プロフィール"), Icon: IconProfile },
    { id: "site", label: t("公式サイト"), Icon: IconGlobe },
  ];

  const siteActive = tab === "site" && !inSubView && !showPrefs;

  // The official-site view. Rendered once the tab has been visited
  // and never unmounted afterwards (see siteVisited): switching
  // away only hides it, so the proxied session is kept.
  const siteView = siteVisited ? (
    <div className={siteActive ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
      <p className="shrink-0 border-b border-neutral-200 px-3 py-2 text-[11px] leading-relaxed text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
        {dev
          ? t("Instagramの公式サイトをプロキシ経由で表示します。ログイン情報はInstagramに直接送られ、このOSには保存されません。")
          : t("Instagramの公式サイトを表示します。ログイン情報はInstagramに直接送られ、このOSには保存されません。")}
      </p>
      <div className="relative min-h-0 flex-1">
        <ProxyFrame
          key={siteMountKey}
          initialUrl="https://www.instagram.com/"
          bridge="service"
          autoHeal
          probeIntervalMs={3000}
          allow="autoplay; fullscreen; clipboard-write; microphone; camera; encrypted-media"
          title={t("公式サイト")}
          className="h-full w-full border-0"
          onState={(phase, error) => {
            setSitePhase(phase);
            if (error) setSiteError(error);
          }}
          onProbe={handleSiteProbe}
          onNav={() => setSiteBooted(true)}
        />
        {sitePhase === "error" ? (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white px-6 text-center dark:bg-black">
            <IconGlobe className="h-11 w-11 text-neutral-400" />
            <div className="text-sm text-neutral-600 dark:text-neutral-300">
              {t("読み込みに失敗しました。")}
              {dev && siteError && (
                <span className="mt-1 block text-xs text-neutral-400">{siteError}</span>
              )}
            </div>
            <button
              type="button"
              onClick={retrySite}
              className="rounded-full bg-sky-500 px-4 py-1.5 text-sm font-semibold text-white hover:bg-sky-400"
            >
              {t("再試行")}
            </button>
          </div>
        ) : (
          !siteBooted && (
            <>
              <ProxyProgressBar />
              <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex max-w-[88%] flex-col items-start gap-1.5">
                <div className="flex items-center gap-2 rounded-full bg-white/90 py-1.5 pl-2.5 pr-3 text-neutral-600 shadow-lg dark:bg-black/85 dark:text-neutral-300">
                  <IconGlobe className="h-5 w-5 text-neutral-400" />
                  <span className="text-xs">{t("読み込み中…")}</span>
                </div>
                {siteSlow && sitePhase === "ready" && (
                  <div className="max-w-sm rounded-xl bg-white/90 px-3 py-1.5 text-[11px] leading-relaxed text-neutral-500 shadow-lg dark:bg-black/85 dark:text-neutral-400">
                    {dev
                      ? t("プロキシ経由では読み込みに時間がかかることがあります。そのままお待ちください。")
                      : t("読み込みに時間がかかることがあります。そのままお待ちください。")}
                  </div>
                )}
              </div>
            </>
          )
        )}
      </div>
    </div>
  ) : null;

  return (
    <div className="flex h-full flex-col bg-white text-neutral-900 dark:bg-black dark:text-neutral-50">
      <header className="flex h-[52px] shrink-0 items-center gap-1 border-b border-neutral-200 px-3 dark:border-neutral-800">
        {inSubView || tab === "open" ? (
          <>
            <button
              type="button"
              aria-label={t("戻る")}
              onClick={() => {
                setProfile(null);
                setDetail(null);
                setDetailError(null);
                if (tab === "open") setTab("feed");
              }}
              className="p-1.5 hover:opacity-60"
            >
              <IconBack className="h-6 w-6" />
            </button>
            <span className="truncate text-base font-semibold">{topTitle}</span>
          </>
        ) : (
          <>
            <span
              className="bg-gradient-to-tr from-amber-500 via-pink-600 to-purple-600 bg-clip-text text-[22px] font-bold italic leading-none text-transparent"
              style={{ fontFamily: "'Segoe Script', 'Brush Script MT', cursive" }}
            >
              Instagram
            </span>
            <span className="ml-1 rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
              {tab === "site" ? t("公式サイト") : t("ログインなし閲覧")}</span>
            <div className="ml-auto flex items-center gap-1">
              {tab === "feed" && (
                <button
                  type="button"
                  aria-label={t("フィードを更新")}
                  onClick={() => void loadFeed()}
                  disabled={feedBusy}
                  className="p-2 hover:opacity-60 disabled:opacity-40"
                >
                  <IconRefresh className={`h-6 w-6 ${feedBusy ? "animate-spin" : ""}`} />
                </button>
              )}
              <button
                type="button"
                aria-label={t("URLで開く")}
                onClick={() => goTab("open")}
                className="p-2 hover:opacity-60"
              >
                <IconPlusSquare className="h-6 w-6" />
              </button>
            </div>
          </>
        )}
      </header>

      <div className="flex min-h-0 flex-1 flex-col">
        {siteView}
        <div
          className={`min-h-0 flex-1 overflow-y-auto ${siteActive ? "hidden" : ""}`}
        >
        {showPrefs ? (
          prefsView
        ) : profile ? (
          profileView
        ) : detailBusy ? (
          <div className="py-16 text-center text-sm text-neutral-400">{t("読み込み中…")}</div>
        ) : detail ? (
          detailView
        ) : (
          <>
            {tab === "feed" && (
              <div className={`mx-auto w-full ${phone ? "" : "max-w-[470px]"}`}>
                <p className="px-3 pb-1 pt-2 text-[11px] leading-relaxed text-neutral-400">
                  {t("人気キーワードから集めた公開投稿のうち、お使いの言語の投稿だけを表示しています（鮮度は検索インデックス次第）。")}{(likeRecs.length > 0 || (prefs && prefs.categories.length > 0)) &&
                    t(" あなたのいいねと選んだ好みをもとに、端末の中だけで並べ替えています。")}
                </p>
                {feedNote && (
                  <p className="mx-3 mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                    {feedNote}
                  </p>
                )}
                {feedBusy && feed.length === 0 ? (
                  skeletonCards
                ) : (
                  rankCards(feed, taste, prefs).filter((c) => !authorMuted(c)).map(postCard)
                )}
                {feedError && (
                  <div className="mx-3 mt-3 rounded-lg bg-amber-50 p-3 text-[13px] leading-relaxed text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                    <p>{feedError}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void loadFeed()}
                        className="rounded-full bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-400"
                      >
                        {t("再試行")}</button>
                      <button
                        type="button"
                        onClick={() => setTab("search")}
                        className="rounded-full bg-white/70 px-3.5 py-1.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-300 hover:bg-white dark:bg-white/10 dark:text-amber-100 dark:ring-amber-700"
                      >
                        {t("検索タブで探す")}</button>
                      <button
                        type="button"
                        onClick={() => setTab("open")}
                        className="rounded-full bg-white/70 px-3.5 py-1.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-300 hover:bg-white dark:bg-white/10 dark:text-amber-100 dark:ring-amber-700"
                      >
                        {t("URLで開く")}</button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === "reels" && (
              <div className={`mx-auto w-full ${phone ? "" : "max-w-[420px]"}`}>
                {reelsBusy && reels.length === 0 ? (
                  skeletonCards
                ) : (
                  rankCards(reels, taste, prefs).filter((c) => !authorMuted(c)).map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => void openDetail(c)}
                      className="relative block w-full border-b border-neutral-200 bg-black text-left dark:border-neutral-800"
                      aria-label={c.caption ?? t("リールを開く")}
                    >
                      {c.image ? (
                        <img
                          src={c.image}
                          alt={c.caption ?? ""}
                          className="aspect-[4/5] w-full object-cover opacity-95"
                          loading="lazy"
                        />
                      ) : (
                        <span className="flex aspect-[4/5] w-full items-center justify-center text-4xl text-white">
                          <LucideGlyph name="clapperboard" size={36} />
                        </span>
                      )}
                      <span className="absolute inset-0 flex items-center justify-center">
                        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/45 text-white">
                          <IconPlay className="ml-1 h-8 w-8" />
                        </span>
                      </span>
                      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent p-3 pt-10 text-white">
                        <span className="flex items-center gap-2">
                          <Avatar name={c.author ?? c.authorName} size={26} ring={false} />
                          <span
                            className={
                              c.author || c.authorName
                                ? "text-sm font-semibold"
                                : "text-xs text-white/70"
                            }
                          >
                            {displayName(c)}
                          </span>
                        </span>
                        {c.caption && (
                          <span className="mt-1.5 line-clamp-2 block text-[13px] leading-snug">
                            {c.caption}
                          </span>
                        )}
                        {c.likes && (
                          <span className="mt-1 flex items-center gap-1 text-xs text-white/85">
                            <IconHeart className="h-3.5 w-3.5" filled /> {c.likes}
                          </span>
                        )}
                      </span>
                    </button>
                  ))
                )}
                {reelsNote && (
                  <p className="mx-3 mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                    {reelsNote}
                  </p>
                )}
                {reelsError && (
                  <p className="mx-3 mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                    {reelsError}
                  </p>
                )}
              </div>
            )}

            {tab === "search" && (
              <div className={`mx-auto w-full ${phone ? "" : "max-w-[600px]"}`}>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runSearch(query);
                  }}
                  className="sticky top-0 z-10 bg-white px-3 py-2.5 dark:bg-black"
                >
                  <label className="flex items-center gap-2 rounded-lg bg-neutral-100 px-3 py-2 dark:bg-neutral-800">
                    <IconSearch className="h-4 w-4 shrink-0 text-neutral-400" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={t("検索（例：旅行、カフェ）")}
                      aria-label={t("検索")}
                      className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-neutral-400"
                    />
                    {query && (
                      <button
                        type="button"
                        aria-label={t("入力を消す")}
                        onClick={() => setQuery("")}
                        className="shrink-0 text-neutral-400 hover:text-neutral-600"
                      >
                        <LucideGlyph name="x" size={14} />
                      </button>
                    )}
                  </label>
                </form>
                {searchBusy && results.length === 0 && accounts.length === 0 ? (
                  <div className="py-16 text-center text-sm text-neutral-400">{t("検索中…")}</div>
                ) : results.length === 0 && accounts.length === 0 ? (
                  <>
                    {searches.length > 0 && (
                      <div className="px-3">
                        <div className="mb-1 flex items-center justify-between">
                          <span className="text-sm font-semibold">{t("最近の検索")}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setSearches([]);
                              try {
                                localStorage.removeItem(SEARCHES_KEY);
                              } catch {
                                /* private mode */
                              }
                            }}
                            className="text-xs text-sky-600 dark:text-sky-400"
                          >
                            {t("すべて消去")}</button>
                        </div>
                        {searches.map((s) => (
                          <div key={s} className="flex items-center">
                            <button
                              type="button"
                              onClick={() => {
                                setQuery(s);
                                void runSearch(s);
                              }}
                              className="flex flex-1 items-center gap-3 py-2 text-left"
                            >
                              <span className="flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200 text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
                                <IconClock className="h-5 w-5" />
                              </span>
                              <span className="text-sm font-medium">{s}</span>
                            </button>
                            <button
                              type="button"
                              aria-label={t("{s} を履歴から削除", { "s": s })}
                              onClick={() => removeSearch(s)}
                              className="p-2 text-neutral-400 hover:text-neutral-600"
                            >
                              <LucideGlyph name="x" size={14} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="px-3 py-6 text-center text-xs leading-relaxed text-neutral-400">
                      {t("キーワードで公開投稿とアカウントを探せます。")}</p>
                  </>
                ) : (
                  <>
                    {searchBusy && (
                      <p className="px-3 pb-1 text-xs text-neutral-400">{t("検索中…")}</p>
                    )}
                    {accounts.length > 0 && (
                      <div className="px-3 pb-2">
                        {accounts.map((u) => (
                          <button
                            key={u}
                            onClick={() => void openProfile(u)}
                            className="flex w-full items-center gap-3 py-2 text-left"
                          >
                            <Avatar name={u} size={40} ring={false} />
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-semibold">{u}</span>
                              <span className="block text-xs text-neutral-500 dark:text-neutral-400">
                                {t("プロフィールを見る")}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {results.length > 0 && exploreGrid(rankCards(results, taste, prefs).filter((c) => !authorMuted(c)))}
                  </>
                )}
                {searchError && (
                  <p className="mx-3 mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                    {searchError}
                  </p>
                )}
              </div>
            )}

            {tab === "profile" && (
              <div className="mx-auto w-full max-w-[420px] px-4 pt-8 text-center">
                <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border-2 border-neutral-800 text-neutral-800 dark:border-neutral-100 dark:text-neutral-100">
                  <IconProfile className="h-10 w-10" />
                </span>
                <p className="mt-4 text-sm leading-relaxed text-neutral-500 dark:text-neutral-400">
                  {t("自分のプロフィールはログインが必要なため表示できません。 公開アカウントのプロフィール概要は、ユーザー名から見ることができます。")}</p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void openProfile(profileInput);
                  }}
                  className="mt-5 flex gap-2"
                >
                  <input
                    value={profileInput}
                    onChange={(e) => setProfileInput(e.target.value)}
                    placeholder={t("ユーザー名（例：nasa）")}
                    aria-label={t("ユーザー名")}
                    className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-neutral-500 dark:border-neutral-700"
                  />
                  <button
                    type="submit"
                    disabled={profileBusy}
                    className="shrink-0 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {t("見る")}</button>
                </form>
                <div className="mt-8 border-t border-neutral-200 pt-5 text-left dark:border-neutral-800">
                  <div className="text-sm font-semibold">{t("あなたの好み（おすすめ設定）")}</div>
                  <p className="mt-1 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                    {prefs && prefs.categories.length > 0
                      ? t("選択中：{names}", { names: prefs.categories.map((c) => t(c)).join(getLang() === "ja" ? "、" : ", ") })
                      : t("まだ選ばれていません（おすすめは人気順です）")}
                    <br />
                    {t("いいね")}{likeRecs.length} {t("件をこの端末に保存し、並べ替えに使っています。")}</p>
                  <button
                    type="button"
                    onClick={() => setPrefsOpen(true)}
                    className="mt-3 rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium dark:border-neutral-700"
                  >
                    {t("好みを選ぶ／変える")}</button>
                </div>
                {accounts.length > 0 && (
                  <div className="mt-6 text-left">
                    <div className="mb-1 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                      {t("検索で見つかったアカウント")}</div>
                    {accounts.map((u) => (
                      <button
                        key={u}
                        onClick={() => void openProfile(u)}
                        className="flex w-full items-center gap-3 py-2 text-left"
                      >
                        <Avatar name={u} size={40} ring={false} />
                        <span className="text-sm font-semibold">{u}</span>
                      </button>
                    ))}
                  </div>
                )}
                {igFollows.length > 0 && (
                  <div className="mt-6 text-left">
                    <div className="mb-1 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                      {t("フォロー中（この端末）")}</div>
                    {igFollows.map((u) => (
                      <div key={u} className="flex items-center">
                        <button
                          onClick={() => void openProfile(u)}
                          className="flex flex-1 items-center gap-3 py-2 text-left"
                        >
                          <Avatar name={u} size={40} ring={false} />
                          <span className="text-sm font-semibold">{u}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleIgFollow(u)}
                          className="rounded-full border border-neutral-300 px-2.5 py-1 text-[11px] dark:border-neutral-700"
                        >
                          {t("解除")}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {saved.size > 0 && (
                  <div className="mt-6 text-left">
                    <div className="mb-1 flex items-center gap-2">
                      <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                        {t("保存した投稿")} ({saved.size})
                      </span>
                      <span className="flex-1" />
                      {(
                        [
                          ["recent", t("新しい順")],
                          ["author", t("作者順")],
                        ] as ["recent" | "author", string][]
                      ).map(([v, label]) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => {
                            setIgSavedSort(v);
                            try {
                              localStorage.setItem(IG_SAVEDSORT_KEY, v);
                            } catch {
                              /* ignore */
                            }
                          }}
                          className={`rounded-full px-2 py-0.5 text-[11px] ${igSavedSort === v ? "bg-sky-500 text-white" : "border border-neutral-300 dark:border-neutral-700"}`}
                        >
                          {label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          const next = igDensity === "cozy" ? "compact" : "cozy";
                          setIgDensity(next);
                          try {
                            localStorage.setItem(IG_DENSITY_KEY, next);
                          } catch {
                            /* ignore */
                          }
                        }}
                        className="rounded-full border border-neutral-300 px-2 py-0.5 text-[11px] dark:border-neutral-700"
                      >
                        {igDensity === "cozy" ? t("表示：標準") : t("表示：細かい")}
                      </button>
                    </div>
                    {(() => {
                      const byCode = new Map<string, PostCard>();
                      for (const c of [...igHist, ...feed, ...reels, ...results]) {
                        if (!byCode.has(c.code)) byCode.set(c.code, c);
                      }
                      let cards = [...saved]
                        .map((code) => byCode.get(code) ?? ({ code, kind: "p", url: `https://www.instagram.com/p/${code}/` } as PostCard))
                        .reverse();
                      if (igSavedSort === "author") {
                        cards = [...cards].sort((a, b) =>
                          (a.author ?? a.authorName ?? "").localeCompare(b.author ?? b.authorName ?? ""),
                        );
                      }
                      return (
                        <div className={`grid gap-[2px] ${igDensity === "compact" ? "grid-cols-4" : "grid-cols-3"}`}>
                          {cards.map((c) => (
                            <button
                              key={c.code}
                              onClick={() => void openDetail(c)}
                              className="relative aspect-square overflow-hidden bg-neutral-100 dark:bg-neutral-900"
                              aria-label={c.caption ?? t("投稿を開く")}
                            >
                              {c.image ? (
                                <img src={c.image} alt={c.caption ?? ""} className="h-full w-full object-cover" loading="lazy" />
                              ) : (
                                <span className="flex h-full w-full items-center justify-center text-2xl"><LucideGlyph name="camera" size={24} /></span>
                              )}
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                )}
                {igHist.length > 0 && (
                  <div className="mt-6 text-left">
                    <div className="mb-1 flex items-center gap-2">
                      <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                        {t("最近見た投稿")}</span>
                      <span className="flex-1" />
                      <button
                        type="button"
                        onClick={() => {
                          setIgHist([]);
                          storeJson(IG_HIST_KEY, []);
                        }}
                        className="text-[11px] text-sky-600 dark:text-sky-400"
                      >
                        {t("履歴を消す")}
                      </button>
                    </div>
                    <div className={`grid gap-[2px] ${igDensity === "compact" ? "grid-cols-4" : "grid-cols-3"}`}>
                      {igHist.slice(0, 12).map((c) => (
                        <button
                          key={c.code}
                          onClick={() => void openDetail(c)}
                          className="relative aspect-square overflow-hidden bg-neutral-100 dark:bg-neutral-900"
                          aria-label={c.caption ?? t("投稿を開く")}
                        >
                          {c.image ? (
                            <img src={c.image} alt={c.caption ?? ""} className="h-full w-full object-cover" loading="lazy" />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-2xl"><LucideGlyph name="camera" size={24} /></span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {igMuted.length > 0 && (
                  <div className="mt-6 text-left">
                    <div className="mb-1 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                      {t("ミュート中の作者")}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {igMuted.map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => toggleIgMute(u)}
                          className="rounded-full bg-red-100 px-2.5 py-1 text-[11px] text-red-700 dark:bg-red-950 dark:text-red-300"
                        >
                          @{u} <LucideGlyph name="x" size={12} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === "open" && (
              <div className="mx-auto w-full max-w-[560px] px-4 pt-4">
                <label htmlFor="ig-url-input" className="mb-1.5 block text-[13px] font-medium text-neutral-600 dark:text-neutral-300">
                  {t("投稿・リールのURL")}</label>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    openByUrl();
                  }}
                  className="flex gap-2"
                >
                  <input
                    id="ig-url-input"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder={t("https://www.instagram.com/p/… または /reel/…")}
                    aria-label={t("投稿・リールのURL")}
                    className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-neutral-500 dark:border-neutral-700"
                  />
                  <button
                    type="submit"
                    className="shrink-0 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white"
                  >
                    {t("開く")}</button>
                </form>
                <p className="mt-3 text-[13px] leading-relaxed text-neutral-500 dark:text-neutral-300">
                  {t("公開投稿・リールを表示します。古い投稿（2020〜2021年頃）は情報が公開されず表示できない場合があります。")}</p>
                {detailError && (
                  <p className="mt-3 rounded-lg bg-red-50 p-2 text-xs text-red-600 dark:bg-red-950 dark:text-red-300">
                    {detailError}
                  </p>
                )}
              </div>
            )}
          </>
        )}
        </div>
      </div>

      {!inSubView && (
        <nav className="flex shrink-0 items-stretch justify-around border-t border-neutral-200 bg-white px-2 pb-1 pt-1.5 dark:border-neutral-800 dark:bg-black">
          {tabs.map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                aria-label={label}
                aria-current={active ? "page" : undefined}
                onClick={() => goTab(id)}
                className={`flex min-w-[56px] flex-col items-center gap-0.5 rounded-lg px-3 py-1 ${
                  active ? "" : "text-neutral-500 dark:text-neutral-400"
                }`}
              >
                <Icon className="h-6 w-6" filled={active} />
                <span className={`text-[10px] ${active ? "font-semibold" : ""}`}>
                  {label}
                </span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
