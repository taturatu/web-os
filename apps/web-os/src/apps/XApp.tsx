import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";
import { relayFetch } from "../lib/relayFetch";
import { useDevMode } from "../lib/devMode";
import {
  fetchXapiSearchTop,
  fetchXapiTrends,
  XapiError,
  type XapiTweet,
} from "../lib/xTwitterApi";
import {
  fetchWeirPosts,
  fetchWeirUsers,
  WeirError,
  type WeirPost,
  type WeirUser,
} from "../lib/xWeirApi";
import { t } from "../lib/i18n";
import "./i18n/XApp";
import { I18nText } from "../components/I18nText";

/**
 * X — real app (2026-11-28, graduated from the proxy wrapper after the
 * user asked for a deeper search: "Xをもっと探して"). The earlier
 * audit round had closed X as impossible (oEmbed is single-post only,
 * syndication timeline "empty"); a deeper measured probe found working
 * keyless routes:
 *
 * What is possible WITHOUT registration / login / keys (measured
 * 2026-11-28 from both the VM egress and the production relay):
 * - X's public web "guest" flow: POST api.twitter.com/1.1/guest/
 *   activate.json with the web client's public bearer (the constant
 *   shipped to every browser — not a user credential and not an API
 *   key anyone registered) returns a guest token. With it, the web
 *   GraphQL operations UserByScreenName (qid sLVLhk0bGj3MVFEKTdax1w)
 *   and UserTweets (qid QWF3SzpHmykQHsQMixG0cg) return full profile
 *   and timeline data (text / media / counts / views), and the v1.1
 *   trends/place.json returns real trends. These hosts send no CORS
 *   headers, so calls ride the Web OS relay (x.com / twitter.com /
 *   twimg.com were already on the relay allowlist). Guest quota is
 *   per-egress-IP (UserTweets: 50 per window measured), so the app
 *   caches profiles/trends briefly and degrades honestly on 429.
 * - Keyword search: Yahoo! JAPAN search (site:x.com …, via relay —
 *   the Instagram app's discovery route) returns real status URLs;
 *   each post is then hydrated from cdn.syndication.twimg.com/
 *   tweet-result (public widget token formula) via relay, which
 *   returns full post JSON (text / author / media / like counts).
 * - Single post by URL: same syndication route.
 *
 * Fallbacks and dead ends (measured, kept out of the app on purpose):
 * - syndication.twitter.com/srv/timeline-profile DOES return ~100
 *   full tweets in __NEXT_DATA__ (the earlier "empty" verdict was
 *   wrong), but its rate limit is 30/IP and was already exhausted on
 *   every shared egress tested, with an unreadable reset — too
 *   fragile to build on.
 * - FxTwitter (api.fxtwitter.com, CORS `*`): answers plain curl, but
 *   a direct browser fetch failed outright (30s, network error) from
 *   the verification browser and the relay egress gets a Cloudflare
 *   challenge (403). Kept only as a secondary hydration attempt for
 *   networks where it does answer.
 * - api.vxtwitter.com: 403 Cloudflare challenge from the VM egress.
 * - v1.1 statuses/user_timeline.json and search/tweets.json: removed
 *   (404, error 34). GraphQL SearchTimeline / TweetDetail: the query
 *   ids in circulation are stale ("Query not found") and current ids
 *   could not be extracted from this egress, so in-app search uses
 *   the search-engine route above instead.
 * - Nitter instances: dead / blocked / offline pages only.
 *
 * Scope honesty: viewing public posts only. Posting, liking,
 * following, DMs and login-only (protected) accounts are not
 * available. Search goes through a search engine, so the very latest
 * posts can be missing. If X rotates the GraphQL query ids, profile
 * pages fall back to the search-engine view and say so.
 *
 * "おすすめ" (For You) tab (2.1, 2026-11-29, user request): X's own
 * For You timeline is NOT guest-accessible — measured 2026-11-29
 * with the then-current query ids (HomeTimeline
 * KmJCeZ__ef1fNos7tKN_fg, HomeLatestTimeline IVA5BUbeYPTrpYekQH7jiA,
 * from the twitter-openapi placeholder): guest calls return a bare
 * 404 with an empty body. Control experiments from the same egress:
 * UserByScreenName returns 200, a corrupted query id returns 404
 * with {"message":"Query not found"}, and a valid id paired with a
 * wrong operation name also returns the bare 404 — so the home
 * timelines (and SearchTimeline / ExplorePage, same result) are
 * simply not in the guest-allowed operation set. The tab is
 * therefore an editorial feed this app builds itself: top Japan
 * trends -> popular posts per trend (search-engine route, ranked
 * by like/reply counts, not chronological), interleaved so no
 * single topic dominates, plus popular posts from a few public
 * accounts. The tab says so in plain language in the UI; it does
 * not pretend to be X's algorithm.
 *
 * 2.2 (2026-11-29): the feed's primary route is now the external
 * API twitterapi.io (lib/xTwitterApi.ts, via the relay Worker's
 * /xapi gateway — the key never ships in this bundle). Its Top
 * search returns the full engagement set (views / likes /
 * reposts / replies), so buckets are ranked by real popularity
 * instead of the syndication route's like+reply subset. The API
 * is credit-metered and the free starter grant is small
 * (10,000 credits ≈ 666 tweets), so the feed is cached on-device
 * for 30 minutes, the relay caches upstream responses for 30
 * minutes, and when the meter runs out the 2.1 Yahoo-edited feed
 * below takes over automatically as the fallback route. The
 * in-app note names the data source of whichever route actually
 * served the feed.
 *
 * 2.5 (2026-12-02, user request after a "おすすめがごみ" rating):
 * the feed is ranked algorithmically on-device. The user can pick
 * interest topics in the feed tab; a pick is a WEIGHT, not a
 * filter — posts outside the picks stay in the pool and can still
 * surface on popularity. Behaviour signals that already exist on
 * this device (local likes / bookmarks / author-profile opens /
 * outbound "open on X" taps, plus a small decay for pool posts
 * that were shown and ignored across reloads) accumulate into a
 * per-topic affinity map in localStorage, and the display order
 * blends popularity + picked topics + learned affinity. With no
 * picks and no learned signals the historical order is shown
 * unchanged. Picks also widen the candidate pool: the primary
 * route runs one Top search per picked topic (max 4, serial,
 * after 3 trend buckets instead of 5), and the pool is cached
 * per pick-set for the same 30 minutes as the plain feed, so
 * re-ranking itself never costs credits.
 */

// The web client's public bearer token. This is a constant embedded
// in the JavaScript X ships to every visitor's browser; it is not a
// developer API key and not tied to any account.
const WEB_BEARER =
  "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";

const QID_USER_BY_NAME = ["sLVLhk0bGj3MVFEKTdax1w", "Yka-W8dz7RaEuQNkroPkYw"];
const QID_USER_TWEETS = ["QWF3SzpHmykQHsQMixG0cg"];

const USER_FEATURES = {
  hidden_profile_subscriptions_enabled: true,
  rweb_tipjar_consumption_enabled: true,
  responsive_web_graphql_exclude_directive_enabled: true,
  verified_phone_label_enabled: false,
  subscriptions_verification_info_is_identity_verified_enabled: true,
  subscriptions_verification_info_verified_since_enabled: true,
  highlights_tweets_tab_ui_enabled: true,
  responsive_web_twitter_article_notes_tab_enabled: true,
  subscriptions_feature_can_gift_premium: true,
  creator_subscriptions_tweet_preview_api_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  responsive_web_graphql_timeline_navigation_enabled: true,
};

const TIMELINE_FEATURES = {
  rweb_tipjar_consumption_enabled: true,
  responsive_web_graphql_exclude_directive_enabled: true,
  verified_phone_label_enabled: false,
  creator_subscriptions_tweet_preview_api_enabled: true,
  responsive_web_graphql_timeline_navigation_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  communities_web_enable_tweet_community_results_fetch: true,
  c9s_tweet_anatomy_moderator_badge_enabled: true,
  articles_preview_enabled: true,
  tweetypie_unmention_optimization_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  view_counts_everywhere_api_enabled: true,
  longform_notetweets_consumption_enabled: true,
  responsive_web_twitter_article_tweet_consumption_enabled: true,
  tweet_awards_web_tipping_enabled: false,
  creator_subscriptions_quote_tweet_preview_enabled: false,
  freedom_of_speech_not_reach_fetch_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  rweb_video_timestamps_enabled: true,
  longform_notetweets_rich_text_read_enabled: true,
  longform_notetweets_inline_media_enabled: true,
  responsive_web_enhance_cards_enabled: false,
};

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

interface XUser {
  id: string;
  name: string;
  screenName: string;
  description: string;
  avatarUrl: string;
  bannerUrl: string;
  followers: number;
  following: number;
  statuses: number;
  isProtected: boolean;
  verified: boolean;
}

interface XMedia {
  type: "photo" | "video" | "gif";
  url: string; // photo: image url; video/gif: best mp4 variant
  poster: string;
}

interface XTweet {
  id: string;
  text: string;
  // Entity spans for rich rendering (GraphQL route only).
  segments?: Segment[];
  authorName: string;
  authorScreenName: string;
  authorAvatar: string;
  createdAt: string;
  replies: number;
  retweets: number;
  likes: number;
  views: number | null;
  media: XMedia[];
  quoted?: XTweet | null;
  retweetedBy?: string | null;
  url: string;
}

type Segment =
  | { kind: "text"; text: string }
  | { kind: "link"; text: string; href: string }
  | { kind: "mention"; text: string; screenName: string }
  | { kind: "hashtag"; text: string; tag: string };

interface Trend {
  name: string;
  volume: number | null;
}

/* ---------------- guest session (module-level cache) ---------------- */

let guestToken: string | null = null;
let guestTokenAt = 0;

async function getGuestToken(force = false): Promise<string> {
  if (!force && guestToken && Date.now() - guestTokenAt < 20 * 60 * 1000) {
    return guestToken;
  }
  const res = await relayFetch("https://api.twitter.com/1.1/guest/activate.json", {
    method: "POST",
    headers: { "user-agent": BROWSER_UA, authorization: `Bearer ${WEB_BEARER}` },
    body: "",
    timeoutMs: 30000,
  });
  if (res.status !== 200) throw new Error(`guest ${res.status}`);
  const json = JSON.parse(res.bodyText) as { guest_token?: string };
  if (!json.guest_token) throw new Error("guest token missing");
  guestToken = json.guest_token;
  guestTokenAt = Date.now();
  return guestToken;
}

async function guestFetch(url: string): Promise<{ status: number; json: unknown }> {
  const call = async (token: string) => {
    const res = await relayFetch(url, {
      headers: {
        "user-agent": BROWSER_UA,
        authorization: `Bearer ${WEB_BEARER}`,
        "x-guest-token": token,
        "x-twitter-active-user": "yes",
        "x-twitter-client-language": "en",
      },
      timeoutMs: 30000,
    });
    return res;
  };
  let token = await getGuestToken();
  let res = await call(token);
  if (res.status === 401 || res.status === 403) {
    token = await getGuestToken(true);
    res = await call(token);
  }
  let json: unknown = null;
  try {
    json = JSON.parse(res.bodyText);
  } catch {
    /* non-JSON error body */
  }
  return { status: res.status, json };
}

async function gql(
  op: string,
  qids: string[],
  variables: Record<string, unknown>,
  features: Record<string, unknown>,
): Promise<unknown> {
  let lastStatus = 0;
  for (const qid of qids) {
    const url =
      `https://api.twitter.com/graphql/${qid}/${op}` +
      `?variables=${encodeURIComponent(JSON.stringify(variables))}` +
      `&features=${encodeURIComponent(JSON.stringify(features))}`;
    const { status, json } = await guestFetch(url);
    lastStatus = status;
    if (status === 200 && json) return json;
    // 404 "Query not found" means this id rotated away; try the next.
    if (status !== 404) break;
  }
  throw new Error(`gql ${op} ${lastStatus}`);
}

/* ---------------- normalization: GraphQL ---------------- */

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

function buildSegments(legacy: Record<string, unknown>): Segment[] {
  const text = String(legacy.full_text ?? "");
  const entities = asRecord(legacy.entities);
  type Ent = { start: number; end: number; seg: Segment | null };
  const ents: Ent[] = [];
  const push = (list: unknown, fn: (e: Record<string, unknown>) => Segment | null) => {
    if (!Array.isArray(list)) return;
    for (const raw of list) {
      const e = asRecord(raw);
      const idx = e.indices as [number, number] | undefined;
      if (!idx) continue;
      ents.push({ start: idx[0], end: idx[1], seg: fn(e) });
    }
  };
  push(entities.urls, (e) => ({
    kind: "link",
    text: String(e.display_url ?? e.expanded_url ?? ""),
    href: String(e.expanded_url ?? e.url ?? ""),
  }));
  // Media t.co links are rendered as attachments, not text.
  push(entities.media, () => null);
  push(entities.user_mentions, (e) => ({
    kind: "mention",
    text: `@${String(e.screen_name ?? "")}`,
    screenName: String(e.screen_name ?? ""),
  }));
  push(entities.hashtags, (e) => ({
    kind: "hashtag",
    text: `#${String(e.text ?? "")}`,
    tag: String(e.text ?? ""),
  }));
  ents.sort((a, b) => a.start - b.start);
  const segs: Segment[] = [];
  let pos = 0;
  for (const ent of ents) {
    if (ent.start < pos) continue;
    if (ent.start > pos) segs.push({ kind: "text", text: text.slice(pos, ent.start) });
    if (ent.seg) segs.push(ent.seg);
    pos = ent.end;
  }
  if (pos < text.length) segs.push({ kind: "text", text: text.slice(pos) });
  return segs.filter((s) => s.kind !== "text" || s.text.length > 0);
}

function mediaFromLegacy(legacy: Record<string, unknown>): XMedia[] {
  const ext = asRecord(legacy.extended_entities);
  const ent = asRecord(legacy.entities);
  const list = (Array.isArray(ext.media) ? ext.media : Array.isArray(ent.media) ? ent.media : []) as Record<string, unknown>[];
  const out: XMedia[] = [];
  for (const m of list) {
    const type = String(m.type ?? "");
    const poster = String(m.media_url_https ?? "");
    if (type === "photo") {
      if (poster) out.push({ type: "photo", url: poster, poster });
    } else if (type === "video" || type === "animated_gif") {
      const vi = asRecord(m.video_info);
      const variants = (Array.isArray(vi.variants) ? vi.variants : []) as Record<string, unknown>[];
      const mp4s = variants
        .filter((v) => String(v.content_type ?? "") === "video/mp4")
        .sort((a, b) => Number(b.bitrate ?? 0) - Number(a.bitrate ?? 0));
      if (mp4s.length > 0) {
        out.push({ type: type === "video" ? "video" : "gif", url: String(mp4s[0].url), poster });
      } else if (poster) {
        out.push({ type: "photo", url: poster, poster });
      }
    }
  }
  return out;
}

function tweetFromResult(raw: unknown, depth = 0): XTweet | null {
  let result = asRecord(raw);
  if (result.__typename === "TweetWithVisibilityResults") {
    result = asRecord(result.tweet);
  }
  if (result.__typename !== "Tweet") return null;
  const legacy = asRecord(result.legacy);
  const core = asRecord(result.core);
  const userResult = asRecord(asRecord(core.user_results).result);
  const userLegacy = asRecord(userResult.legacy);
  const screenName = String(userLegacy.screen_name ?? "");
  const id = String(result.rest_id ?? legacy.id_str ?? "");
  if (!id || !screenName) return null;
  const views = asRecord(result.views);
  const tweet: XTweet = {
    id,
    text: String(legacy.full_text ?? ""),
    segments: buildSegments(legacy),
    authorName: String(userLegacy.name ?? screenName),
    authorScreenName: screenName,
    authorAvatar: String(userLegacy.profile_image_url_https ?? ""),
    createdAt: String(legacy.created_at ?? ""),
    replies: Number(legacy.reply_count ?? 0),
    retweets: Number(legacy.retweet_count ?? 0),
    likes: Number(legacy.favorite_count ?? 0),
    views: views.count != null ? Number(views.count) : null,
    media: mediaFromLegacy(legacy),
    url: `https://x.com/${screenName}/status/${id}`,
  };
  if (depth < 1) {
    const rt = asRecord(legacy.retweeted_status_result).result;
    if (rt) {
      const inner = tweetFromResult(rt, depth + 1);
      if (inner) {
        inner.retweetedBy = tweet.authorName;
        return inner;
      }
    }
    const quoted = asRecord(legacy.quoted_status_result).result;
    if (quoted) {
      const q = tweetFromResult(quoted, depth + 1);
      if (q) tweet.quoted = q;
    }
  }
  return tweet;
}

function parseTimeline(json: unknown): { tweets: XTweet[]; cursor: string | null } {
  const tweets: XTweet[] = [];
  let cursor: string | null = null;
  const seen = new Set<string>();
  const data = asRecord(json);
  const user = asRecord(asRecord(data.data).user);
  const result = asRecord(user.result);
  const timeline = asRecord(asRecord(result.timeline_v2).timeline);
  const instructions = Array.isArray(timeline.instructions) ? timeline.instructions : [];
  const visitEntry = (entryRaw: unknown) => {
    const entry = asRecord(entryRaw);
    const entryId = String(entry.entryId ?? "");
    const content = asRecord(entry.content);
    if (entryId.startsWith("cursor-bottom")) {
      cursor = String(content.value ?? "") || cursor;
      return;
    }
    if (!entryId.startsWith("tweet-")) return;
    const itemContent = asRecord(content.itemContent);
    if (itemContent.promotedMetadata) return;
    const tw = tweetFromResult(asRecord(itemContent.tweet_results).result);
    if (tw && !seen.has(tw.id)) {
      seen.add(tw.id);
      tweets.push(tw);
    }
  };
  for (const insRaw of instructions) {
    const ins = asRecord(insRaw);
    if (Array.isArray(ins.entries)) ins.entries.forEach(visitEntry);
    if (ins.entry) visitEntry(ins.entry);
  }
  return { tweets, cursor };
}

/* ---------------- data routes ---------------- */

const profileCache = new Map<string, { at: number; user: XUser; tweets: XTweet[]; cursor: string | null }>();

async function fetchProfile(screenName: string): Promise<{ user: XUser; tweets: XTweet[]; cursor: string | null }> {
  const key = screenName.toLowerCase();
  const cached = profileCache.get(key);
  if (cached && Date.now() - cached.at < 3 * 60 * 1000) return cached;
  const json = await gql(
    "UserByScreenName",
    QID_USER_BY_NAME,
    { screen_name: screenName, withSafetyModeUserFields: true },
    USER_FEATURES,
  );
  const result = asRecord(asRecord(asRecord(json).data).user).result as Record<string, unknown>;
  if (!result || result.__typename !== "User") throw new Error("user not found");
  const legacy = asRecord(result.legacy);
  const user: XUser = {
    id: String(result.rest_id ?? ""),
    name: String(legacy.name ?? screenName),
    screenName: String(legacy.screen_name ?? screenName),
    description: String(legacy.description ?? ""),
    avatarUrl: String(legacy.profile_image_url_https ?? "").replace("_normal", "_bigger"),
    bannerUrl: String(legacy.profile_banner_url ?? ""),
    followers: Number(legacy.followers_count ?? 0),
    following: Number(legacy.friends_count ?? 0),
    statuses: Number(legacy.statuses_count ?? 0),
    isProtected: Boolean(legacy.protected),
    verified: Boolean(result.is_blue_verified ?? legacy.verified),
  };
  if (user.isProtected) {
    const out = { user, tweets: [] as XTweet[], cursor: null };
    profileCache.set(key, { at: Date.now(), ...out });
    return out;
  }
  const tlJson = await gql(
    "UserTweets",
    QID_USER_TWEETS,
    {
      userId: user.id,
      count: 40,
      includePromotedContent: true,
      withQuickPromoteEligibilityTweetFields: true,
      withVoice: true,
      withV2Timeline: true,
    },
    TIMELINE_FEATURES,
  );
  const { tweets, cursor } = parseTimeline(tlJson);
  const out = { user, tweets, cursor };
  profileCache.set(key, { at: Date.now(), ...out });
  return out;
}

async function fetchMoreTweets(userId: string, cursor: string): Promise<{ tweets: XTweet[]; cursor: string | null }> {
  const tlJson = await gql(
    "UserTweets",
    QID_USER_TWEETS,
    {
      userId,
      count: 40,
      cursor,
      includePromotedContent: true,
      withQuickPromoteEligibilityTweetFields: true,
      withVoice: true,
      withV2Timeline: true,
    },
    TIMELINE_FEATURES,
  );
  return parseTimeline(tlJson);
}

let trendsCache: { at: number; trends: Trend[] } | null = null;

async function fetchTrends(): Promise<Trend[]> {
  if (trendsCache && Date.now() - trendsCache.at < 5 * 60 * 1000) return trendsCache.trends;
  const { status, json } = await guestFetch("https://api.twitter.com/1.1/trends/place.json?id=23424856");
  if (status !== 200 || !Array.isArray(json)) throw new Error(`trends ${status}`);
  const first = asRecord((json as unknown[])[0]);
  const list = Array.isArray(first.trends) ? first.trends : [];
  const trends: Trend[] = list.slice(0, 20).map((raw) => {
    const tr = asRecord(raw);
    return {
      name: String(tr.name ?? ""),
      volume: tr.tweet_volume != null ? Number(tr.tweet_volume) : null,
    };
  }).filter((tr) => tr.name);
  trendsCache = { at: Date.now(), trends };
  return trends;
}

/* -------- search-engine route (Yahoo) + FxTwitter hydration -------- */

interface StatusRef {
  user: string;
  id: string;
}

async function yahooStatusRefs(query: string, limit: number): Promise<StatusRef[]> {
  // Yahoo returns only a handful of status URLs per results page
  // (measured: 1-5 unique per page for site:x.com queries), so the
  // first three pages are fetched in parallel and merged.
  const pages = await Promise.all(
    [1, 11, 21].map(async (b) => {
      const url = `https://search.yahoo.co.jp/search?p=${encodeURIComponent(query)}&ei=UTF-8&b=${b}`;
      const res = await relayFetch(url, { headers: { "user-agent": BROWSER_UA }, timeoutMs: 30000 });
      if (res.status !== 200) throw new Error(`yahoo ${res.status}`);
      return res.bodyText;
    }),
  );
  const refs: StatusRef[] = [];
  const seen = new Set<string>();
  const re = /(?:x\.com|twitter\.com)\/([A-Za-z0-9_]+)\/status\/(\d+)/g;
  for (const html of pages) {
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(html)) !== null) {
      const [, user, id] = m;
      if (user === "intent" || user === "share" || user === "search") continue;
      if (seen.has(id)) continue;
      seen.add(id);
      refs.push({ user, id });
      if (refs.length >= limit) break;
    }
    if (refs.length >= limit) break;
  }
  return refs;
}

function tweetFromFx(raw: unknown): XTweet | null {
  const root = asRecord(raw);
  const tw = asRecord(root.tweet);
  if (!tw.id) return null;
  const author = asRecord(tw.author);
  const mediaRoot = asRecord(tw.media);
  const media: XMedia[] = [];
  const photos = Array.isArray(mediaRoot.photos) ? mediaRoot.photos : [];
  for (const p of photos) {
    const photo = asRecord(p);
    if (photo.url) media.push({ type: "photo", url: String(photo.url), poster: String(photo.url) });
  }
  if (media.length === 0) {
    const videos = Array.isArray(mediaRoot.videos) ? mediaRoot.videos : [];
    for (const v of videos) {
      const video = asRecord(v);
      if (video.url) {
        media.push({ type: "video", url: String(video.url), poster: String(video.thumbnail_url ?? "") });
      }
    }
  }
  const screenName = String(author.screen_name ?? "");
  return {
    id: String(tw.id),
    text: String(tw.text ?? ""),
    authorName: String(author.name ?? screenName),
    authorScreenName: screenName,
    authorAvatar: String(author.avatar_url ?? ""),
    createdAt: String(tw.created_at ?? ""),
    replies: Number(tw.replies ?? 0),
    retweets: Number(tw.retweets ?? 0),
    likes: Number(tw.likes ?? 0),
    views: tw.views != null ? Number(tw.views) : null,
    media,
    url: String(tw.url ?? `https://x.com/${screenName}/status/${String(tw.id)}`),
  };
}

async function fetchFxTweet(ref: StatusRef): Promise<XTweet | null> {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20000);
    const res = await fetch(`https://api.fxtwitter.com/${ref.user}/status/${ref.id}`, {
      signal: ctl.signal,
    }).finally(() => clearTimeout(timer));
    if (!res.ok) return null;
    return tweetFromFx(await res.json());
  } catch {
    return null;
  }
}

// Syndication tweet-result (cdn.syndication.twimg.com) is the primary
// hydration route: measured 2026-11-28, a direct browser fetch to
// api.fxtwitter.com fails outright from some networks and the relay's
// egress gets a Cloudflare challenge (403) from fxtwitter, while the
// syndication endpoint answers 200 through the relay. The token is
// the public widget formula (same one react-tweet uses).
function syndToken(id: string): string {
  return ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");
}

function tweetFromSynd(raw: unknown, depth = 0): XTweet | null {
  const tw = asRecord(raw);
  if (!tw.id_str) return null;
  const user = asRecord(tw.user);
  const screenName = String(user.screen_name ?? "");
  const media: XMedia[] = [];
  const mediaDetails = Array.isArray(tw.mediaDetails) ? tw.mediaDetails : [];
  for (const md of mediaDetails) {
    const m = asRecord(md);
    const poster = String(m.media_url_https ?? "");
    if (m.type === "photo") {
      if (poster) media.push({ type: "photo", url: poster, poster });
    } else if (m.type === "video" || m.type === "animated_gif") {
      const variants = Array.isArray(asRecord(m.video_info).variants)
        ? (asRecord(m.video_info).variants as unknown[])
        : [];
      let best: { url: string; bitrate: number } | null = null;
      for (const v of variants) {
        const variant = asRecord(v);
        if (variant.content_type === "video/mp4" && variant.url) {
          const bitrate = Number(variant.bitrate ?? 0);
          if (!best || bitrate > best.bitrate) best = { url: String(variant.url), bitrate };
        }
      }
      if (best) media.push({ type: "video", url: best.url, poster });
    }
  }
  const ent = asRecord(tw.entities);
  const segments = buildSegments({ full_text: tw.text, entities: ent });
  let quoted: XTweet | undefined;
  if (depth === 0 && tw.quoted_tweet) {
    quoted = tweetFromSynd(tw.quoted_tweet, 1) ?? undefined;
  }
  const id = String(tw.id_str);
  return {
    id,
    text: String(tw.text ?? ""),
    segments,
    authorName: String(user.name ?? screenName),
    authorScreenName: screenName,
    authorAvatar: String(user.profile_image_url_https ?? ""),
    createdAt: String(tw.created_at ?? ""),
    replies: Number(tw.conversation_count ?? 0),
    retweets: 0,
    likes: Number(tw.favorite_count ?? 0),
    views: null,
    media,
    quoted,
    url: `https://x.com/${screenName}/status/${id}`,
  };
}

async function fetchSyndTweet(ref: StatusRef): Promise<XTweet | null> {
  try {
    const url = `https://cdn.syndication.twimg.com/tweet-result?id=${ref.id}&lang=en&token=${syndToken(ref.id)}`;
    const res = await relayFetch(url, { headers: { "user-agent": BROWSER_UA }, timeoutMs: 20000 });
    if (res.status !== 200) return null;
    return tweetFromSynd(JSON.parse(res.bodyText));
  } catch {
    return null;
  }
}

async function hydrateRefs(refs: StatusRef[]): Promise<XTweet[]> {
  const results = await Promise.all(
    refs.map(async (r) => (await fetchSyndTweet(r)) ?? (await fetchFxTweet(r))),
  );
  return results.filter((x): x is XTweet => x !== null);
}

async function searchPosts(query: string): Promise<XTweet[]> {
  const refs = await yahooStatusRefs(`site:x.com ${query}`, 14);
  return hydrateRefs(refs);
}

/* -------- おすすめ (editorial "For You") feed -------- */

// The syndication route exposes like and reply counts (retweets and
// views come back empty there), so popularity ranking uses those.
function engagementScore(tw: XTweet): number {
  return tw.likes + tw.replies * 2;
}

// The twitterapi.io route returns the full metric set, so its
// ranking can also weigh reposts — the strongest popularity
// signal the keyless routes never see.
function engagementScoreFull(tw: XTweet): number {
  return tw.likes + tw.retweets * 3 + tw.replies * 2;
}

const FEED_ACCOUNTS = ["nasa", "JAXA_jp"];

/* --- 2.2 primary route: twitterapi.io via the relay gateway --- */

function tweetFromXapi(raw: XapiTweet, depth = 0): XTweet | null {
  const screenName = raw.author.userName;
  if (!raw.id || !screenName) return null;
  const tweet: XTweet = {
    id: raw.id,
    text: raw.text,
    // The gateway's slim shape mirrors the legacy entity/media
    // shapes, so the existing segment/media builders apply as-is.
    segments: buildSegments({ full_text: raw.text, entities: raw.entities }),
    authorName: raw.author.name || screenName,
    authorScreenName: screenName,
    authorAvatar: raw.author.profilePicture,
    createdAt: raw.createdAt,
    replies: raw.replyCount,
    retweets: raw.retweetCount,
    likes: raw.likeCount,
    views: raw.viewCount,
    media: mediaFromLegacy({
      extended_entities: { media: raw.media },
      entities: raw.entities,
    }),
    url: `https://x.com/${screenName}/status/${raw.id}`,
  };
  if (depth < 1) {
    if (raw.retweeted) {
      const inner = tweetFromXapi(raw.retweeted, depth + 1);
      if (inner) {
        inner.retweetedBy = tweet.authorName;
        return inner;
      }
    }
    if (raw.quoted) {
      const q = tweetFromXapi(raw.quoted, depth + 1);
      if (q) tweet.quoted = q;
    }
  }
  return tweet;
}

/* --- 2.6 (2026-12-31): Weir route (weirapp.io) for post/account search ---
 * Weir is the owner's connected X data API (2,000 free credits a
 * month; see lib/xWeirApi.ts). The relay Worker holds the API key
 * (WEIR_API_KEY) and this app only talks to /weir. Post search tries
 * Weir first and falls back to the search-engine route when Weir is
 * out of monthly credits (402), busy on the free tier (429) or not
 * configured; the notice says what happened in plain language.
 * Account search is Weir-only (no other route can search accounts). */

function tweetFromWeir(raw: WeirPost): XTweet | null {
  const screenName = raw.author?.username;
  if (!raw.id || !screenName) return null;
  return {
    id: raw.id,
    text: raw.text,
    authorName: raw.author.name || screenName,
    authorScreenName: screenName,
    authorAvatar: raw.author.profileImageUrl || "",
    createdAt: raw.createdAt,
    replies: raw.replyCount,
    retweets: raw.retweetCount,
    likes: raw.likeCount,
    views: raw.viewCount,
    media: (raw.media || [])
      .filter((m) => m && m.url)
      .map((m) => ({ type: m.type, url: m.url, poster: m.poster || "" })),
    url: raw.url || `https://x.com/${screenName}/status/${raw.id}`,
  };
}

/** Plain-language message for a failed Weir call (no buy prompt: billing is off-limits). */
function weirErrorMessage(e: unknown): string {
  if (e instanceof WeirError) {
    if (e.code === "quota") {
      const d = e.renewAt ? new Date(e.renewAt) : null;
      const when =
        d && !Number.isNaN(d.getTime())
          ? `${d.getUTCMonth() + 1}/${d.getUTCDate()}`
          : t("毎月1日");
      return t(
        "Weir の今月の無料枠（2,000クレジット）を使い切りました。{when}（UTC）にリセットされます。追加の課金は発生しません。",
        { when },
      );
    }
    if (e.code === "capacity") {
      const secs = e.retryAfter;
      if (typeof secs === "number" && secs > 0) {
        return t(
          "Weir の無料枠が混み合っているため、いまは応答できません。約{sec}秒後に再試行してください（失敗した呼び出しはクレジットを消費しません）。",
          { sec: secs },
        );
      }
      return t(
        "Weir の無料枠が混み合っているため、いまは応答できません。少し待ってから再試行してください（失敗した呼び出しはクレジットを消費しません）。",
      );
    }
    if (e.code === "bad_request") {
      return t("検索ワードが条件に合いません（長すぎるか空です）。");
    }
    if (e.code === "unconfigured" || e.code === "auth") {
      return t("Weir 検索は現在準備中です（APIキー未設定）。");
    }
  }
  return t("取得できませんでした。時間をおいて再試行してください。");
}

/**
 * Primary feed (2.2): Japan trends -> one Top search per trend
 * through the gateway, each bucket ranked by full engagement.
 * Trends come from the free guest route first; the gateway's
 * own trends action is only the backup for when the guest route
 * is rate-limited. Searches are issued SERIALLY: the upstream
 * free tier allows 0.2 QPS and the relay serializes anyway, so
 * serial asks keep the relay queue short. Account buckets from
 * 2.1 are not carried over here — each extra search is ~300
 * credits of a 10,000-credit grant; they remain in the Yahoo
 * fallback below.
 */
async function fetchFeedViaXapi(): Promise<XTweet[]> {
  let trendQueries: string[] = [];
  try {
    const trends = await fetchTrends();
    trendQueries = trends.slice(0, 5).map((tr) => tr.name);
  } catch {
    /* guest trends unavailable; try the gateway below */
  }
  if (trendQueries.length === 0) {
    const trends = await fetchXapiTrends();
    trendQueries = trends.slice(0, 5).map((tr) => tr.query || tr.name);
  }
  if (trendQueries.length === 0) throw new Error("no trends");
  const buckets: XTweet[][] = [];
  let firstError: unknown = null;
  for (const q of trendQueries) {
    try {
      const raws = await fetchXapiSearchTop(q);
      buckets.push(
        raws
          .filter((r) => !r.isReply)
          .map((r) => tweetFromXapi(r))
          .filter((x): x is XTweet => x !== null)
          .sort((a, b) => engagementScoreFull(b) - engagementScoreFull(a))
          .slice(0, 4),
      );
    } catch (err) {
      if (firstError === null) firstError = err;
      buckets.push([]);
    }
  }
  const out = interleaveBuckets(buckets);
  if (out.length === 0 && firstError) throw firstError;
  return out;
}

/* --- feed cache / circuit parking (credit discipline) --- */

type FeedRoute = "xapi" | "yahoo";

interface FeedEntry {
  at: number;
  route: FeedRoute;
  tweets: XTweet[];
}

const FEED_TTL_MS = 30 * 60 * 1000;
const FEED_STORE_KEY = "x.feed.cache.v2";
const FEED_STORE_KEY_V3 = "x.feed.cache.v3";
const XAPI_PARK_KEY = "x.feed.xapiParkedUntil";

let feedCache: FeedEntry | null = null;
let feedCacheKey = "";

function isFeedEntry(v: unknown): v is FeedEntry {
  const e = v as FeedEntry | null;
  return (
    !!e &&
    typeof e.at === "number" &&
    Array.isArray(e.tweets) &&
    (e.route === "xapi" || e.route === "yahoo")
  );
}

/** Cache key for a pick-set: "" is the plain (no-picks) feed. */
function feedPrefsKey(selected: string[]): string {
  return [...selected].sort().join(",");
}

function readStoredFeed(key: string): FeedEntry | null {
  try {
    const raw = localStorage.getItem(FEED_STORE_KEY_V3);
    if (raw) {
      const store = JSON.parse(raw) as Record<string, unknown>;
      if (store && isFeedEntry(store[key])) return store[key];
    }
    if (key === "") {
      // Pre-2.5 single-entry store, still valid for the plain feed.
      const legacy = localStorage.getItem(FEED_STORE_KEY);
      if (legacy) {
        const parsed = JSON.parse(legacy) as unknown;
        if (isFeedEntry(parsed)) return parsed;
      }
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredFeed(key: string, entry: FeedEntry): void {
  try {
    let store: Record<string, FeedEntry> = {};
    const raw = localStorage.getItem(FEED_STORE_KEY_V3);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === "object") {
        for (const [k, v] of Object.entries(parsed)) {
          if (isFeedEntry(v)) store[k] = v;
        }
      }
    }
    store[key] = entry;
    // Keep the plain feed plus the two most recent pick-sets.
    const keys = Object.keys(store).sort((a, b) => (store[b]?.at ?? 0) - (store[a]?.at ?? 0));
    const keep = new Set<string>(["", ...keys.filter((k) => k !== "").slice(0, 2)]);
    store = Object.fromEntries(Object.entries(store).filter(([k]) => keep.has(k)));
    localStorage.setItem(FEED_STORE_KEY_V3, JSON.stringify(store));
  } catch {
    /* storage full / unavailable: the in-memory cache still applies */
  }
}

function xapiParked(): boolean {
  try {
    return Number(localStorage.getItem(XAPI_PARK_KEY) ?? 0) > Date.now();
  } catch {
    return false;
  }
}

function parkXapi(hours = 6): void {
  try {
    localStorage.setItem(XAPI_PARK_KEY, String(Date.now() + hours * 60 * 60 * 1000));
  } catch {
    /* parking is best-effort */
  }
}

/* -------- 2.5: interest topics, learned affinity, ranking -------- */

interface XTopicDef {
  id: string;
  /** Japanese label, passed through t() like every other UI string. */
  label: string;
  /** Search query used to widen the candidate pool for this topic. */
  query: string;
  /** Lowercase substrings matched against post text for signals. */
  keywords: string[];
}

const X_TOPICS: XTopicDef[] = [
  { id: "tech", label: "テクノロジー", query: "AI テクノロジー", keywords: ["ai", "テクノロジー", "テック", "プログラミング", "ガジェット", "半導体", "ロボット", "スタートアップ"] },
  { id: "game", label: "ゲーム", query: "ゲーム 新作", keywords: ["ゲーム", "ゲーミング", "esports", "eスポーツ", "任天堂", "nintendo", "プレイステーション", "playstation", "steam", "ポケモン"] },
  { id: "anime", label: "アニメ", query: "アニメ", keywords: ["アニメ", "anime", "声優", "漫画", "マンガ", "manga", "ジャンプ"] },
  { id: "news", label: "ニュース", query: "ニュース 速報", keywords: ["ニュース", "速報", "新聞", "報道"] },
  { id: "sports", label: "スポーツ", query: "スポーツ", keywords: ["スポーツ", "野球", "サッカー", "プロ野球", "jリーグ", "大谷", "テニス", "ゴルフ", "相撲", "オリンピック"] },
  { id: "music", label: "音楽", query: "音楽 ライブ", keywords: ["音楽", "ライブ", "アルバム", "コンサート", "バンド", "アイドル"] },
  { id: "food", label: "料理", query: "グルメ レシピ", keywords: ["料理", "グルメ", "レシピ", "ラーメン", "カフェ", "スイーツ", "飯", "食べ"] },
  { id: "travel", label: "旅行", query: "旅行 絶景", keywords: ["旅行", "観光", "絶景", "温泉", "ホテル", "飛行機", "旅"] },
  { id: "business", label: "ビジネス", query: "ビジネス 経済", keywords: ["ビジネス", "経済", "株", "投資", "企業", "マーケティング", "日経", "円安"] },
  { id: "entertainment", label: "エンタメ", query: "エンタメ 芸能", keywords: ["エンタメ", "芸能", "テレビ", "ドラマ", "バラエティ", "有名人"] },
  { id: "science", label: "科学", query: "科学 宇宙", keywords: ["科学", "宇宙", "nasa", "jaxa", "研究", "物理", "生物"] },
];

/** Pool-widening searches per load, however many topics are picked. */
const MAX_TOPIC_SEARCHES = 4;

const X_PREFS_KEY = "webos.x.feedTopics.v1";
const X_AFFINITY_KEY = "webos.x.topicAffinity.v1";
const AFFINITY_MIN = -6;
const AFFINITY_MAX = 15;

function topicById(id: string): XTopicDef | undefined {
  return X_TOPICS.find((tp) => tp.id === id);
}

function matchTopics(text: string): string[] {
  const lower = text.toLowerCase();
  return X_TOPICS.filter((tp) => tp.keywords.some((kw) => lower.includes(kw))).map(
    (tp) => tp.id,
  );
}

function loadAffinity(): Record<string, number> {
  const raw = xLoad<Record<string, number>>(X_AFFINITY_KEY, {});
  const out: Record<string, number> = {};
  for (const tp of X_TOPICS) {
    const v = raw?.[tp.id];
    if (typeof v === "number" && Number.isFinite(v)) {
      out[tp.id] = Math.max(AFFINITY_MIN, Math.min(AFFINITY_MAX, v));
    }
  }
  return out;
}

/**
 * Fold one behaviour signal into the learned per-topic affinity
 * (like +3, bookmark +5, open +1..1.5, shown-and-ignored −0.3)
 * and persist it. Returns the new map.
 */
function applyAffinity(text: string, delta: number): Record<string, number> {
  const next = loadAffinity();
  const topics = matchTopics(text);
  if (topics.length === 0) return next;
  for (const id of topics) {
    next[id] = Math.max(AFFINITY_MIN, Math.min(AFFINITY_MAX, (next[id] ?? 0) + delta));
  }
  xSave(X_AFFINITY_KEY, next);
  return next;
}

/** Ranking weights: a picked topic is a strong nudge, never a gate. */
const SELECTED_TOPIC_BONUS = 2.4;
const AFFINITY_WEIGHT = 0.3;

/**
 * Algorithmic order for the おすすめ pool: log-scaled popularity
 * plus, per matched topic, the pick bonus and the learned
 * affinity. Posts matching nothing keep their popularity order,
 * so the feed stays mixed instead of becoming a filter.
 */
function rankFeed(
  tweets: XTweet[],
  selected: string[],
  affinity: Record<string, number>,
): XTweet[] {
  const seen = new Set<string>();
  const scored: { tw: XTweet; score: number; idx: number }[] = [];
  tweets.forEach((tw, idx) => {
    if (seen.has(tw.id)) return;
    seen.add(tw.id);
    let score = Math.log10(1 + engagementScoreFull(tw));
    for (const id of matchTopics(tw.text)) {
      if (selected.includes(id)) score += SELECTED_TOPIC_BONUS;
      score += Math.max(-3, Math.min(10, affinity[id] ?? 0)) * AFFINITY_WEIGHT;
    }
    scored.push({ tw, score, idx });
  });
  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
  return scored.map((s) => s.tw);
}

/** True once there is anything personal to rank by. */
function hasFeedSignals(selected: string[], affinity: Record<string, number>): boolean {
  if (selected.length > 0) return true;
  return Object.values(affinity).some((v) => Math.abs(v) >= 1);
}

/* --- 2.5 personalized pool: trends + one search per picked topic --- */

/**
 * Primary route with picks: 3 trend buckets (the plain feed uses
 * 5) plus one Top search per picked topic, serial like the plain
 * route. Picks widen the pool; they never narrow it — the trend
 * buckets stay, so unpicked topics still surface.
 */
async function fetchFeedViaXapiPersonalized(selected: string[]): Promise<XTweet[]> {
  let trendQueries: string[] = [];
  try {
    const trends = await fetchTrends();
    trendQueries = trends.slice(0, 3).map((tr) => tr.name);
  } catch {
    /* guest trends unavailable; try the gateway below */
  }
  if (trendQueries.length === 0) {
    try {
      const trends = await fetchXapiTrends();
      trendQueries = trends.slice(0, 3).map((tr) => tr.query || tr.name);
    } catch {
      /* the picks alone can still build a pool */
    }
  }
  const topicQueries = selected
    .slice(0, MAX_TOPIC_SEARCHES)
    .map((id) => topicById(id)?.query)
    .filter((q): q is string => !!q);
  const queries = [...trendQueries, ...topicQueries];
  if (queries.length === 0) throw new Error("no queries");
  const buckets: XTweet[][] = [];
  let firstError: unknown = null;
  for (const q of queries) {
    try {
      const raws = await fetchXapiSearchTop(q);
      buckets.push(
        raws
          .filter((r) => !r.isReply)
          .map((r) => tweetFromXapi(r))
          .filter((x): x is XTweet => x !== null)
          .sort((a, b) => engagementScoreFull(b) - engagementScoreFull(a))
          .slice(0, 5),
      );
    } catch (err) {
      if (firstError === null) firstError = err;
      buckets.push([]);
    }
  }
  const out = interleaveBuckets(buckets);
  if (out.length === 0 && firstError) throw firstError;
  return out;
}

/** Keyless route with picks: trend buckets + one Yahoo search per topic. */
async function fetchFeedViaYahooPersonalized(selected: string[]): Promise<XTweet[]> {
  const buckets: XTweet[][] = [];
  let trends: Trend[] = [];
  try {
    trends = await fetchTrends();
  } catch {
    /* the topic buckets below can still build a pool */
  }
  const trendBuckets = await Promise.all(
    trends.slice(0, 3).map(async (tr) => {
      try {
        const refs = await yahooStatusRefs(`site:x.com ${tr.name}`, 8);
        const tweets = await hydrateRefs(refs);
        return tweets.sort((a, b) => engagementScore(b) - engagementScore(a)).slice(0, 3);
      } catch {
        return [] as XTweet[];
      }
    }),
  );
  buckets.push(...trendBuckets);
  const topicBuckets = await Promise.all(
    selected.slice(0, MAX_TOPIC_SEARCHES).map(async (id) => {
      const tp = topicById(id);
      if (!tp) return [] as XTweet[];
      try {
        const tweets = await searchPosts(tp.query);
        return tweets.sort((a, b) => engagementScore(b) - engagementScore(a)).slice(0, 4);
      } catch {
        return [] as XTweet[];
      }
    }),
  );
  buckets.push(...topicBuckets);
  return interleaveBuckets(buckets);
}

/**
 * The feed entry point: on-device cache (30 min, keyed by the
 * pick-set) -> twitterapi.io primary route -> Yahoo-edited
 * fallback. A "dead" gateway error (credit grant exhausted / key
 * rejected) parks the primary route for 6 hours so loads during
 * the outage do not keep knocking on an empty meter; transient
 * errors just fall back for this load.
 */
async function fetchRecommendFeed(
  force = false,
  selected: string[] = [],
): Promise<{ tweets: XTweet[]; route: FeedRoute }> {
  const key = feedPrefsKey(selected);
  if (!force) {
    if (feedCache && feedCacheKey === key && Date.now() - feedCache.at < FEED_TTL_MS) {
      return { tweets: feedCache.tweets, route: feedCache.route };
    }
    const stored = readStoredFeed(key);
    if (stored && Date.now() - stored.at < FEED_TTL_MS) {
      feedCache = stored;
      feedCacheKey = key;
      return { tweets: stored.tweets, route: stored.route };
    }
  }
  if (!xapiParked()) {
    try {
      const tweets =
        selected.length > 0
          ? await fetchFeedViaXapiPersonalized(selected)
          : await fetchFeedViaXapi();
      if (tweets.length > 0) {
        const entry: FeedEntry = { at: Date.now(), route: "xapi", tweets };
        feedCache = entry;
        feedCacheKey = key;
        writeStoredFeed(key, entry);
        return { tweets, route: "xapi" };
      }
    } catch (err) {
      if (err instanceof XapiError && err.dead) parkXapi();
      /* fall through to the keyless feed */
    }
  }
  const tweets =
    selected.length > 0
      ? await fetchFeedViaYahooPersonalized(selected)
      : await fetchFeedViaYahoo();
  if (tweets.length > 0) {
    const entry: FeedEntry = { at: Date.now(), route: "yahoo", tweets };
    feedCache = entry;
    feedCacheKey = key;
    writeStoredFeed(key, entry);
  }
  return { tweets, route: "yahoo" };
}

/* --- 2.1 fallback route: trends + Yahoo-edited feed (keyless) --- */

// Round-robin interleave so no single topic dominates the top of
// the feed; the order is by popularity within each topic, not by
// time.
function interleaveBuckets(buckets: XTweet[][]): XTweet[] {
  const out: XTweet[] = [];
  const seen = new Set<string>();
  for (let depth = 0; ; depth++) {
    let added = false;
    for (const bucket of buckets) {
      const tw = bucket[depth];
      if (tw && !seen.has(tw.id)) {
        seen.add(tw.id);
        out.push(tw);
        added = true;
      }
    }
    if (!added) break;
  }
  return out;
}

async function fetchFeedViaYahoo(): Promise<XTweet[]> {
  const buckets: XTweet[][] = [];
  let trends: Trend[] = [];
  try {
    trends = await fetchTrends();
  } catch {
    /* the feed can still be built from the accounts below */
  }
  const trendBuckets = await Promise.all(
    trends.slice(0, 5).map(async (tr) => {
      try {
        const refs = await yahooStatusRefs(`site:x.com ${tr.name}`, 8);
        const tweets = await hydrateRefs(refs);
        return tweets.sort((a, b) => engagementScore(b) - engagementScore(a)).slice(0, 3);
      } catch {
        return [] as XTweet[];
      }
    }),
  );
  buckets.push(...trendBuckets);
  const accountBuckets = await Promise.all(
    FEED_ACCOUNTS.map(async (name) => {
      try {
        const refs = await yahooStatusRefs(`site:x.com/${name}`, 8);
        const own = refs.filter((r) => r.user.toLowerCase() === name.toLowerCase());
        const tweets = await hydrateRefs((own.length > 0 ? own : refs).slice(0, 6));
        return tweets.sort((a, b) => engagementScore(b) - engagementScore(a)).slice(0, 2);
      } catch {
        return [] as XTweet[];
      }
    }),
  );
  buckets.push(...accountBuckets);
  return interleaveBuckets(buckets);
}

async function searchUserPosts(screenName: string): Promise<XTweet[]> {
  const refs = await yahooStatusRefs(`site:x.com/${screenName}`, 30);
  const own = refs.filter((r) => r.user.toLowerCase() === screenName.toLowerCase());
  return hydrateRefs((own.length > 0 ? own : refs).slice(0, 14));
}

function parseStatusUrl(input: string): StatusRef | null {
  const m = input.match(/(?:x\.com|twitter\.com)\/([A-Za-z0-9_]+)\/status\/(\d+)/);
  if (!m) return null;
  return { user: m[1], id: m[2] };
}

/* ---------------- formatting ---------------- */

function fmtCount(n: number): string {
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1)}億`;
  if (n >= 10_000) return `${(n / 10_000).toFixed(1)}万`;
  return String(n);
}

function fmtDate(raw: string): string {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/* ---------------- UI ---------------- */

const PRESET_ACCOUNTS: { screenName: string; label: string }[] = [
  { screenName: "nasa", label: "NASA" },
  { screenName: "sorae_jp", label: "sorae（宇宙）" },
  { screenName: "JAXA_jp", label: "JAXA" },
  { screenName: "x", label: "X 公式" },
  { screenName: "YouTube", label: "YouTube 公式" },
];

type Tab = "feed" | "home" | "profile" | "search" | "saved";

/* B11: on-device lists for the X app (bookmarks / local likes /
 * follows / mutes / search history / text size / auto refresh).
 * Nothing here talks to X — bookmarks and likes live on this
 * device only, like the other service apps. */
const X_BK_KEY = "webos.x.bookmarks.v1";
const X_LIKE_KEY = "webos.x.likes.v1";
const X_FOLLOW_KEY = "webos.x.follows.v1";
const X_MUTEW_KEY = "webos.x.muteWords.v1";
const X_MUTED_KEY = "webos.x.muteUsers.v1";
const X_SEARCH_KEY = "webos.x.searches.v1";
const X_TSIZE_KEY = "webos.x.textSize.v1";
const X_AUTO_KEY = "webos.x.autoRefresh.v1";

function xLoad<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
    return v ?? fallback;
  } catch {
    return fallback;
  }
}
function xSave(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export default function XApp() {
  const phone = usePhoneLayout();
  const dev = useDevMode();
  const [tab, setTab] = useState<Tab>("feed");

  // おすすめ feed
  const [feed, setFeed] = useState<XTweet[]>([]);
  const [feedRoute, setFeedRoute] = useState<FeedRoute>("xapi");
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState(false);
  const [feedLoaded, setFeedLoaded] = useState(false);

  // home
  const [trends, setTrends] = useState<Trend[]>([]);
  const [trendsError, setTrendsError] = useState(false);

  // profile
  const [profileInput, setProfileInput] = useState("");
  const [profile, setProfile] = useState<{ user: XUser; tweets: XTweet[]; cursor: string | null } | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileLoadingMore, setProfileLoadingMore] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileFallback, setProfileFallback] = useState(false);
  const [fallbackTweets, setFallbackTweets] = useState<XTweet[]>([]);

  // search
  const [searchInput, setSearchInput] = useState("");
  const [searchResults, setSearchResults] = useState<XTweet[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  // 2.6: Weir search (posts + accounts)
  const [searchMode, setSearchMode] = useState<"posts" | "users">("posts");
  const [searchSort, setSearchSort] = useState<"top" | "latest">("top");
  const [searchSource, setSearchSource] = useState<"weir" | "yahoo" | null>(null);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const [userInput, setUserInput] = useState("");
  const [userResults, setUserResults] = useState<WeirUser[]>([]);
  const [userLoading, setUserLoading] = useState(false);
  const [userError, setUserError] = useState<string | null>(null);
  const [userSearched, setUserSearched] = useState(false);
  const [userCursor, setUserCursor] = useState<string | null>(null);
  const [userLoadingMore, setUserLoadingMore] = useState(false);

  const reqRef = useRef(0);

  /* B11 local features. */
  const [xBookmarks, setXBookmarks] = useState<XTweet[]>(() => xLoad<XTweet[]>(X_BK_KEY, []));
  const [xLikes, setXLikes] = useState<string[]>(() => xLoad<string[]>(X_LIKE_KEY, []));
  const [xFollows, setXFollows] = useState<string[]>(() => xLoad<string[]>(X_FOLLOW_KEY, []));
  const [xMuteWords, setXMuteWords] = useState<string[]>(() => xLoad<string[]>(X_MUTEW_KEY, []));
  const [xMuteUsers, setXMuteUsers] = useState<string[]>(() => xLoad<string[]>(X_MUTED_KEY, []));
  const [xSearches, setXSearches] = useState<string[]>(() => xLoad<string[]>(X_SEARCH_KEY, []));
  const [xTextSize, setXTextSize] = useState<number>(() => {
    const v = xLoad<number>(X_TSIZE_KEY, 14);
    return v === 13 || v === 16 ? v : 14;
  });
  const [xAuto, setXAuto] = useState<boolean>(() => xLoad<boolean>(X_AUTO_KEY, false));
  /* 2.5: picked interest topics + learned per-topic affinity. */
  const [xTopics, setXTopics] = useState<string[]>(() =>
    xLoad<string[]>(X_PREFS_KEY, []).filter((id) => topicById(id)),
  );
  const [affinity, setAffinity] = useState<Record<string, number>>(() => loadAffinity());
  const topicsRef = useRef(xTopics);
  topicsRef.current = xTopics;
  const likesRef = useRef(xLikes);
  likesRef.current = xLikes;
  const bookmarksRef = useRef(xBookmarks);
  bookmarksRef.current = xBookmarks;
  /** The pool currently on screen, for the shown-and-ignored decay. */
  const shownPoolRef = useRef<XTweet[]>([]);
  const bumpAffinity = useCallback((text: string, delta: number) => {
    setAffinity(applyAffinity(text, delta));
  }, []);
  const [xMuteInput, setXMuteInput] = useState("");
  const [xLightbox, setXLightbox] = useState<string | null>(null);
  const [xCopiedId, setXCopiedId] = useState<string | null>(null);

  const xVisible = useCallback(
    (tw: XTweet): boolean => {
      if (xMuteUsers.includes(tw.authorScreenName)) return false;
      return !xMuteWords.some((w) => w && tw.text.includes(w));
    },
    [xMuteUsers, xMuteWords],
  );
  const toggleXBookmark = useCallback(
    (tw: XTweet) => {
      const adding = !xBookmarks.some((x) => x.id === tw.id);
      setXBookmarks((prev) => {
        const has = prev.some((x) => x.id === tw.id);
        const next = has ? prev.filter((x) => x.id !== tw.id) : [tw, ...prev].slice(0, 200);
        xSave(X_BK_KEY, next);
        return next;
      });
      /* Saving a post is the strongest interest signal on-device. */
      bumpAffinity(tw.text, adding ? 5 : -2);
    },
    [xBookmarks, bumpAffinity],
  );
  const toggleXLike = useCallback(
    (tweet: XTweet) => {
      const adding = !xLikes.includes(tweet.id);
      setXLikes((prev) => {
        const next = prev.includes(tweet.id)
          ? prev.filter((x) => x !== tweet.id)
          : [tweet.id, ...prev].slice(0, 500);
        xSave(X_LIKE_KEY, next);
        return next;
      });
      bumpAffinity(tweet.text, adding ? 3 : -1);
    },
    [xLikes, bumpAffinity],
  );
  const toggleXFollow = useCallback((name: string) => {
    setXFollows((prev) => {
      const next = prev.includes(name) ? prev.filter((x) => x !== name) : [name, ...prev];
      xSave(X_FOLLOW_KEY, next);
      return next;
    });
  }, []);
  const toggleXMuteUser = useCallback((name: string) => {
    setXMuteUsers((prev) => {
      const next = prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name];
      xSave(X_MUTED_KEY, next);
      return next;
    });
  }, []);

  useEffect(() => {
    fetchTrends()
      .then(setTrends)
      .catch(() => setTrendsError(true));
  }, []);

  const loadFeed = useCallback(async (force = false) => {
    /* Skip signal: posts from the pool being replaced that drew
     * no like or bookmark fade slightly in the learned affinity. */
    if (shownPoolRef.current.length > 0) {
      for (const tw of shownPoolRef.current) {
        if (
          !likesRef.current.includes(tw.id) &&
          !bookmarksRef.current.some((b) => b.id === tw.id)
        ) {
          applyAffinity(tw.text, -0.3);
        }
      }
      setAffinity(loadAffinity());
    }
    setFeedLoading(true);
    setFeedError(false);
    try {
      const { tweets, route } = await fetchRecommendFeed(force, topicsRef.current);
      shownPoolRef.current = tweets;
      setFeed(tweets);
      setFeedRoute(route);
      if (tweets.length === 0) setFeedError(true);
    } catch {
      setFeedError(true);
    } finally {
      setFeedLoading(false);
      setFeedLoaded(true);
    }
  }, []);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  /* Changing the picks reloads the pool for the new pick-set
   * (served from the per-set cache when it is still fresh). */
  const prefsKeyNow = feedPrefsKey(xTopics);
  const lastPrefsKeyRef = useRef(prefsKeyNow);
  useEffect(() => {
    if (lastPrefsKeyRef.current === prefsKeyNow) return;
    lastPrefsKeyRef.current = prefsKeyNow;
    void loadFeed();
  }, [prefsKeyNow, loadFeed]);

  /* Display order: algorithmic blend once any signal exists,
   * the historical pool order before that. */
  const displayFeed = useMemo(
    () => (hasFeedSignals(xTopics, affinity) ? rankFeed(feed, xTopics, affinity) : feed),
    [feed, xTopics, affinity],
  );

  /* B11: optional auto refresh of the recommendation feed. */
  useEffect(() => {
    if (!xAuto) return;
    const id = window.setInterval(() => {
      void loadFeed(true);
    }, 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [xAuto, loadFeed]);

  const openProfile = useCallback(async (rawName: string) => {
    const name = rawName.trim().replace(/^@/, "");
    if (!name) return;
    const req = ++reqRef.current;
    setTab("profile");
    setProfileInput(name);
    setProfileLoading(true);
    setProfileError(null);
    setProfileFallback(false);
    setFallbackTweets([]);
    try {
      const data = await fetchProfile(name);
      if (reqRef.current !== req) return;
      setProfile(data);
    } catch {
      if (reqRef.current !== req) return;
      setProfile(null);
      // Fallback: search-engine view of the user's posts.
      try {
        const tweets = await searchUserPosts(name);
        if (reqRef.current !== req) return;
        if (tweets.length > 0) {
          setProfileFallback(true);
          setFallbackTweets(tweets);
        } else {
          setProfileError(t("ユーザーが見つかりませんでした。"));
        }
      } catch {
        if (reqRef.current !== req) return;
        setProfileError(t("取得できませんでした。時間をおいて再試行してください。"));
      }
    } finally {
      if (reqRef.current === req) setProfileLoading(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    if (!profile?.cursor || !profile.user) return;
    setProfileLoadingMore(true);
    try {
      const more = await fetchMoreTweets(profile.user.id, profile.cursor);
      setProfile((prev) => {
        if (!prev) return prev;
        const seen = new Set(prev.tweets.map((x) => x.id));
        return {
          ...prev,
          tweets: [...prev.tweets, ...more.tweets.filter((x) => !seen.has(x.id))],
          cursor: more.cursor,
        };
      });
    } catch {
      setProfileError(t("取得できませんでした。時間をおいて再試行してください。"));
    } finally {
      setProfileLoadingMore(false);
    }
  }, [profile]);

  const runSearch = useCallback(async (raw: string, sortOverride?: "top" | "latest") => {
    const q = raw.trim();
    if (!q) return;
    setXSearches((prev) => {
      const next = [q, ...prev.filter((x) => x !== q)].slice(0, 15);
      xSave(X_SEARCH_KEY, next);
      return next;
    });
    const req = ++reqRef.current;
    setTab("search");
    setSearchMode("posts");
    setSearchInput(q);
    setSearchLoading(true);
    setSearchError(null);
    setSearchNotice(null);
    setSearchSource(null);
    setSearched(true);
    try {
      const ref = parseStatusUrl(q);
      if (ref) {
        const tweets = await hydrateRefs([ref]);
        if (reqRef.current !== req) return;
        setSearchResults(tweets);
        if (tweets.length === 0) setSearchError(t("ポストが見つかりませんでした。"));
        return;
      }
      // 2.6: Weir first (real X search), then the search-engine route.
      let weirTweets: XTweet[] | null = null;
      try {
        const r = await fetchWeirPosts(q, { sort: sortOverride ?? searchSort, limit: 10 });
        weirTweets = r.tweets.map(tweetFromWeir).filter((x): x is XTweet => x !== null);
      } catch (e) {
        if (reqRef.current !== req) return;
        setSearchNotice(weirErrorMessage(e));
      }
      if (weirTweets) {
        if (reqRef.current !== req) return;
        setSearchSource("weir");
        setSearchResults(weirTweets);
        if (weirTweets.length === 0) setSearchError(t("ポストが見つかりませんでした。"));
        return;
      }
      const tweets = await searchPosts(q);
      if (reqRef.current !== req) return;
      setSearchSource("yahoo");
      setSearchResults(tweets);
      if (tweets.length === 0) setSearchError(t("ポストが見つかりませんでした。"));
    } catch {
      if (reqRef.current !== req) return;
      setSearchResults([]);
      setSearchError(t("取得できませんでした。時間をおいて再試行してください。"));
    } finally {
      if (reqRef.current === req) setSearchLoading(false);
    }
  }, [searchSort]);

  /* 2.6: account search through Weir (/v1/x/users/search via relay). */
  const runUserSearch = useCallback(async (raw: string, cursor?: string) => {
    const q = raw.trim();
    if (!q) return;
    const req = ++reqRef.current;
    setTab("search");
    setSearchMode("users");
    setUserInput(q);
    if (cursor) {
      setUserLoadingMore(true);
    } else {
      setUserLoading(true);
      setUserError(null);
      setUserSearched(true);
      setUserResults([]);
      setUserCursor(null);
    }
    try {
      const r = await fetchWeirUsers(q, cursor ? { cursor, limit: 10 } : { limit: 10 });
      if (reqRef.current !== req) return;
      setUserResults((prev) => {
        if (!cursor) return r.users;
        const seen = new Set(prev.map((u) => u.id || u.username));
        return [...prev, ...r.users.filter((u) => !seen.has(u.id || u.username))];
      });
      setUserCursor(r.nextCursor);
      if (!cursor && r.users.length === 0) setUserError(t("アカウントが見つかりませんでした。"));
    } catch (e) {
      if (reqRef.current !== req) return;
      if (!cursor) setUserError(weirErrorMessage(e));
    } finally {
      if (reqRef.current === req) {
        setUserLoading(false);
        setUserLoadingMore(false);
      }
    }
  }, []);

  const renderSegments = (tweet: XTweet) => {
    if (!tweet.segments) {
      // FxTwitter route: text already has expanded URLs; linkify plainly.
      const parts = tweet.text.split(/(https?:\/\/[^\s]+)/g);
      return parts.map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} href={part} target="_blank" rel="noreferrer" className="text-sky-400 underline break-all">
            {part}
          </a>
        ) : (
          <span key={i}>{part}</span>
        ),
      );
    }
    return tweet.segments.map((seg, i) => {
      if (seg.kind === "link") {
        return (
          <a key={i} href={seg.href} target="_blank" rel="noreferrer" className="text-sky-400 underline break-all">
            {seg.text}
          </a>
        );
      }
      if (seg.kind === "mention") {
        return (
          <button
            key={i}
            type="button"
            className="text-sky-400 hover:underline"
            onClick={() => void openProfile(seg.screenName)}
          >
            {seg.text}
          </button>
        );
      }
      if (seg.kind === "hashtag") {
        return (
          <button
            key={i}
            type="button"
            className="text-sky-400 hover:underline"
            onClick={() => void runSearch(seg.tag)}
          >
            {seg.text}
          </button>
        );
      }
      return <span key={i}>{seg.text}</span>;
    });
  };

  const tweetCard = (tweet: XTweet, nested = false) => (
    <div
      key={tweet.id}
      className={`rounded-xl border border-neutral-800 bg-neutral-900 ${nested ? "p-2.5" : "p-3"}`}
    >
      {tweet.retweetedBy && (
        <div className="mb-1 flex items-center gap-1 text-[11px] text-neutral-400"><LucideGlyph name="repeat" size={11} /> {tweet.retweetedBy} · {t("リポスト")}</div>
      )}
      <div className="flex items-start gap-2.5">
        {tweet.authorAvatar ? (
          <img src={tweet.authorAvatar} alt="" className="h-10 w-10 shrink-0 rounded-full" loading="lazy" />
        ) : (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-neutral-700 text-sm">✖️</div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-1.5">
            <button
              type="button"
              className="text-sm font-semibold text-neutral-50 hover:underline"
              onClick={() => {
                bumpAffinity(tweet.text, 1);
                void openProfile(tweet.authorScreenName);
              }}
            >
              {tweet.authorName}
            </button>
            <span className="text-xs text-neutral-400">@{tweet.authorScreenName}</span>
            <span className="text-xs text-neutral-500">{fmtDate(tweet.createdAt)}</span>
          </div>
          <p className="mt-0.5 whitespace-pre-wrap break-words leading-relaxed text-neutral-100" style={{ fontSize: `${xTextSize}px` }}>
            {renderSegments(tweet)}
          </p>
          {tweet.media.length > 0 && (
            <div className={`mt-2 grid gap-1.5 ${tweet.media.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
              {tweet.media.map((m, i) =>
                m.type === "photo" ? (
                  <button key={i} type="button" onClick={() => setXLightbox(m.url)} className="block" aria-label={t("画像を拡大")}>
                    <img
                      src={m.url}
                      alt=""
                      loading="lazy"
                      className="max-h-64 w-full rounded-lg object-cover"
                    />
                  </button>
                ) : (
                  <video
                    key={i}
                    src={m.url}
                    poster={m.poster || undefined}
                    controls
                    preload="none"
                    className="max-h-64 w-full rounded-lg bg-black object-contain"
                  />
                ),
              )}
            </div>
          )}
          {tweet.quoted && (
            <div className="mt-2">
              <div className="mb-1 text-[11px] text-neutral-400">{t("引用")}</div>
              {tweetCard(tweet.quoted, true)}
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-400">
            <span className="inline-flex items-center gap-1"><LucideGlyph name="messages-square" size={12} /> {fmtCount(tweet.replies)}</span>
            <span className="inline-flex items-center gap-1"><LucideGlyph name="repeat" size={12} /> {fmtCount(tweet.retweets)}</span>
            <button
              type="button"
              onClick={() => toggleXLike(tweet)}
              className={xLikes.includes(tweet.id) ? "text-rose-400" : "hover:text-rose-300"}
              aria-label={t("いいね（この端末のみ）")}
            >
              <LucideGlyph name="heart" size={13} color={xLikes.includes(tweet.id) ? "#e11d48" : "#94a3b8"} /> {fmtCount(tweet.likes + (xLikes.includes(tweet.id) ? 1 : 0))}
            </button>
            {tweet.views != null && <span className="inline-flex items-center gap-1"><LucideGlyph name="eye" size={12} /> {fmtCount(tweet.views)}</span>}
            <button
              type="button"
              onClick={() => toggleXBookmark(tweet)}
              className={xBookmarks.some((x) => x.id === tweet.id) ? "text-amber-300" : "hover:text-amber-200"}
            >
              {xBookmarks.some((x) => x.id === tweet.id) ? <I18nText jp={"保存済み"} /> : <I18nText jp={"保存"} />}
            </button>
            <button
              type="button"
              className="hover:text-neutral-200"
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(tweet.text)
                  .then(() => {
                    setXCopiedId(tweet.id);
                    window.setTimeout(() => setXCopiedId(null), 1500);
                  })
                  .catch(() => {});
              }}
            >
              {xCopiedId === tweet.id ? t("コピーしました") : t("本文をコピー")}
            </button>
            <button
              type="button"
              className="hover:text-neutral-200"
              onClick={() => {
                void navigator.clipboard?.writeText(tweet.url).catch(() => {});
              }}
            >
              {t("リンクをコピー")}
            </button>
            <a
              href={tweet.url}
              target="_blank"
              rel="noreferrer"
              className="text-sky-400 hover:underline"
              onClick={() => bumpAffinity(tweet.text, 1.5)}
            >
              {t("Xで開く")}
            </a>
          </div>
        </div>
      </div>
    </div>
  );

  const userCard = (u: WeirUser) => (
    <div
      key={u.id || u.username}
      className="flex gap-3 rounded-lg border border-neutral-800 bg-neutral-900 p-3"
    >
      {u.profileImageUrl ? (
        <img
          src={u.profileImageUrl}
          alt=""
          loading="lazy"
          className="h-10 w-10 shrink-0 rounded-full object-cover"
        />
      ) : (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-neutral-800 text-xs text-neutral-400">
          @
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => void openProfile(u.username)}
            className="truncate text-sm font-semibold hover:underline"
          >
            {u.name}
          </button>
          {u.verified && (
            <span className="text-xs text-sky-400" title={t("認証済み")}>
              ✔
            </span>
          )}
          <span className="text-xs text-neutral-400">@{u.username}</span>
          {u.protected && (
            <span className="rounded bg-neutral-800 px-1 text-[10px] text-neutral-400">
              {t("非公開")}
            </span>
          )}
        </div>
        {u.description && (
          <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-xs text-neutral-300">
            {u.description}
          </p>
        )}
        <div className="mt-1 text-[11px] text-neutral-400">
          {t("フォロワー")} {fmtCount(u.followersCount)} · {t("フォロー")} {fmtCount(u.followingCount)}
          {u.location ? ` · ${u.location}` : ""}
        </div>
        <button
          type="button"
          onClick={() => void openProfile(u.username)}
          className="mt-1.5 rounded-lg bg-neutral-800 px-3 py-1 text-xs text-neutral-100 hover:bg-neutral-700"
        >
          {t("プロフィールを開く")}
        </button>
      </div>
    </div>
  );

  const tabButton = (key: Tab, label: string) => (
    <button
      key={key}
      type="button"
      onClick={() => setTab(key)}
      className={`rounded-full px-3 py-1 text-xs ${
        tab === key ? "bg-sky-600 text-white" : "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex h-full flex-col bg-neutral-950 text-neutral-100">
      <div className="border-b border-neutral-800 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-base">✖️</span>
          <span className="text-sm font-semibold">X</span>
          <span className="rounded bg-neutral-800 px-2 py-0.5 text-[11px] text-neutral-300">
            {t("公開データの閲覧専用（ログイン不要）")}
          </span>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">
          {dev
            ? t("ログインなしで公開ポストを閲覧する実アプリです。Xの公開ゲスト機能・検索エンジン・外部API（TwitterAPI.io）経由でデータを取得します。投稿・いいね・フォロー・DMはできません。")
            : t("ログインなしで公開ポストを閲覧する実アプリです。投稿・いいね・フォロー・DMはできません。")}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {tabButton("feed", t("おすすめ"))}
          {tabButton("home", t("ホーム"))}
          {tabButton("profile", t("プロフィール"))}
          {tabButton("search", t("検索"))}
          {tabButton("saved", `${t("保存")} (${xBookmarks.length})`)}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {tab === "feed" && (
          <div className="flex flex-col gap-3">
            <p className="rounded-lg bg-neutral-900 px-3 py-2 text-[11px] leading-relaxed text-neutral-400">
              {feedRoute === "xapi"
                ? dev
                  ? t("この「おすすめ」は、外部API（TwitterAPI.io）の人気データをもとにこのアプリが編集したフィードです。本家Xのアルゴリズムそのものではなく、時系列順でもありません。")
                  : t("この「おすすめ」は、人気データをもとにこのアプリが編集したフィードです。本家Xのアルゴリズムそのものではなく、時系列順でもありません。")
                : t("この「おすすめ」は本家Xのアルゴリズムではなく、日本のトレンドと人気ポストをもとにこのアプリが編集したフィードです。時系列順ではありません。")}
            </p>
            <section className="rounded-lg bg-neutral-900 px-3 py-2.5">
              <h3 className="text-xs font-semibold text-neutral-300">{t("おすすめの好み")}</h3>
              <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">
                {t("興味のあるトピックを選ぶと、おすすめの並びに反映されます。絞り込みではなく、人気やこの端末での反応と合わせた並び替えです。")}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {X_TOPICS.map((tp) => {
                  const on = xTopics.includes(tp.id);
                  return (
                    <button
                      key={tp.id}
                      type="button"
                      onClick={() => {
                        const next = on
                          ? xTopics.filter((x) => x !== tp.id)
                          : [...xTopics, tp.id];
                        setXTopics(next);
                        xSave(X_PREFS_KEY, next);
                      }}
                      className={`rounded-full px-2.5 py-1 text-xs ${
                        on
                          ? "bg-sky-600 text-white"
                          : "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"
                      }`}
                    >
                      {t(tp.label)}
                    </button>
                  );
                })}
                {xTopics.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setXTopics([]);
                      xSave(X_PREFS_KEY, []);
                    }}
                    className="rounded-full bg-neutral-800 px-2.5 py-1 text-xs text-neutral-400 hover:bg-neutral-700"
                  >
                    {t("すべて解除")}
                  </button>
                )}
              </div>
              {hasFeedSignals(xTopics, affinity) && (
                <p className="mt-1.5 text-[11px] text-neutral-500">
                  {t("好みとこの端末での反応をもとに並べ替えています。")}
                </p>
              )}
            </section>
            {trends.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {trends.slice(0, 8).map((tr) => (
                  <button
                    key={tr.name}
                    type="button"
                    onClick={() => void runSearch(tr.name)}
                    className="rounded-full bg-neutral-800 px-2.5 py-1 text-xs text-neutral-200 hover:bg-neutral-700"
                  >
                    <span className="inline-flex items-center gap-1"><LucideGlyph name="flame" size={12} color="#f97316" /> {tr.name}</span>
                  </button>
                ))}
              </div>
            )}
            {feedLoading && feed.length === 0 && (
              <p className="text-sm text-neutral-400">{t("読み込み中…")}</p>
            )}
            {feedError && !feedLoading && (
              <p className="text-sm text-red-300">
                {t("取得できませんでした。時間をおいて再試行してください。")}
              </p>
            )}
            <div className="flex flex-col gap-2">{displayFeed.filter(xVisible).map((tw) => tweetCard(tw))}</div>
            {!feedLoading && feedLoaded && feed.length === 0 && !feedError && (
              <p className="text-sm text-neutral-400">{t("ポストが見つかりませんでした。")}</p>
            )}
            <button
              type="button"
              onClick={() => void loadFeed(true)}
              disabled={feedLoading}
              className="rounded-lg bg-neutral-800 px-4 py-2 text-sm text-neutral-100 hover:bg-neutral-700 disabled:opacity-50"
            >
              {feedLoading ? t("読み込み中…") : t("再読み込み")}
            </button>
          </div>
        )}

        {tab === "home" && (
          <div className="flex flex-col gap-4">
            <section>
              <h3 className="mb-2 text-xs font-semibold text-neutral-300">{t("日本のトレンド")}</h3>
              {trendsError && (
                <p className="text-xs text-neutral-400">{t("取得できませんでした。時間をおいて再試行してください。")}</p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {trends.map((tr) => (
                  <button
                    key={tr.name}
                    type="button"
                    onClick={() => void runSearch(tr.name)}
                    className="rounded-full bg-neutral-800 px-2.5 py-1 text-xs text-neutral-200 hover:bg-neutral-700"
                  >
                    {tr.name}
                    {tr.volume != null && <span className="ml-1 text-neutral-400">{fmtCount(tr.volume)}</span>}
                  </button>
                ))}
              </div>
            </section>
            <section>
              <h3 className="mb-2 text-xs font-semibold text-neutral-300">{t("おすすめアカウント")}</h3>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_ACCOUNTS.map((a) => (
                  <button
                    key={a.screenName}
                    type="button"
                    onClick={() => void openProfile(a.screenName)}
                    className="rounded-full bg-neutral-800 px-2.5 py-1 text-xs text-neutral-200 hover:bg-neutral-700"
                  >
                    {t(a.label)} <span className="text-neutral-400">@{a.screenName}</span>
                  </button>
                ))}
              </div>
            </section>
            {xFollows.length > 0 && (
              <section>
                <h3 className="mb-2 text-xs font-semibold text-neutral-300">{t("フォロー中（この端末）")}</h3>
                <div className="flex flex-wrap gap-1.5">
                  {xFollows.map((name) => (
                    <span key={name} className="inline-flex items-center gap-1 rounded-full bg-sky-950 px-2.5 py-1 text-xs text-sky-200">
                      <button type="button" onClick={() => void openProfile(name)}>@{name}</button>
                      <button type="button" aria-label={t("解除")} onClick={() => toggleXFollow(name)}>×</button>
                    </span>
                  ))}
                </div>
              </section>
            )}
            <section>
              <h3 className="mb-2 text-xs font-semibold text-neutral-300">{t("表示と絞り込み")}</h3>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-neutral-400">{t("文字サイズ")}</span>
                {[13, 14, 16].map((px) => (
                  <button
                    key={px}
                    type="button"
                    onClick={() => {
                      setXTextSize(px);
                      xSave(X_TSIZE_KEY, px);
                    }}
                    className={`rounded-full px-2.5 py-1 ${xTextSize === px ? "bg-sky-600 text-white" : "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"}`}
                  >
                    {px === 13 ? t("小") : px === 14 ? t("標準") : t("大")}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const next = !xAuto;
                    setXAuto(next);
                    xSave(X_AUTO_KEY, next);
                  }}
                  className={`rounded-full px-2.5 py-1 ${xAuto ? "bg-sky-600 text-white" : "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"}`}
                >
                  {t("おすすめを自動更新（5分ごと）")}: {xAuto ? "ON" : "OFF"}
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                <input
                  value={xMuteInput}
                  onChange={(e) => setXMuteInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && xMuteInput.trim()) {
                      const next = [...new Set([...xMuteWords, xMuteInput.trim()])];
                      setXMuteWords(next);
                      xSave(X_MUTEW_KEY, next);
                      setXMuteInput("");
                    }
                  }}
                  placeholder={t("ミュートワードを追加")}
                  aria-label={t("ミュートワードを追加")}
                  className="w-44 rounded-full border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-neutral-100 placeholder:text-neutral-500 outline-none focus:border-sky-500"
                />
                {xMuteWords.map((w) => (
                  <span key={w} className="inline-flex items-center gap-1 rounded-full bg-red-950 px-2.5 py-1 text-red-200">
                    {w}
                    <button
                      type="button"
                      aria-label={t("削除")}
                      onClick={() => {
                        const next = xMuteWords.filter((x) => x !== w);
                        setXMuteWords(next);
                        xSave(X_MUTEW_KEY, next);
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))}
                {xMuteUsers.length > 0 && (
                  <button
                    type="button"
                    className="rounded-full bg-neutral-800 px-2.5 py-1 text-neutral-300 hover:bg-neutral-700"
                    onClick={() => {
                      setXMuteUsers([]);
                      xSave(X_MUTED_KEY, []);
                    }}
                  >
                    {t("アカウントのミュートを全解除")} ({xMuteUsers.length})
                  </button>
                )}
              </div>
            </section>
          </div>
        )}

        {tab === "profile" && (
          <div className="flex flex-col gap-3">
            <div className={`flex gap-2 ${phone ? "flex-col" : "flex-row"}`}>
              <input
                value={profileInput}
                onChange={(e) => setProfileInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void openProfile(profileInput);
                }}
                placeholder={t("ユーザー名を入力（例：nasa）")}
                className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500"
              />
              <button
                type="button"
                onClick={() => void openProfile(profileInput)}
                className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500"
              >
                {t("開く")}
              </button>
            </div>

            {profileLoading && <p className="text-sm text-neutral-400">{t("読み込み中…")}</p>}
            {profileError && <p className="text-sm text-red-300">{profileError}</p>}

            {profile && (
              <>
                <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900">
                  {profile.user.bannerUrl && (
                    <img src={profile.user.bannerUrl} alt="" className="h-24 w-full object-cover" loading="lazy" />
                  )}
                  <div className="p-3">
                    <div className="flex items-center gap-3">
                      {profile.user.avatarUrl ? (
                        <img src={profile.user.avatarUrl} alt="" className="h-12 w-12 rounded-full" loading="lazy" />
                      ) : (
                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-neutral-700">✖️</div>
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-neutral-50">
                          {profile.user.name}
                          {profile.user.verified && <span className="ml-1 inline-flex text-sky-400"><LucideGlyph name="check" size={12} /></span>}
                        </div>
                        <div className="text-xs text-neutral-400">@{profile.user.screenName}</div>
                      </div>
                    </div>
                    {profile.user.description && (
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm text-neutral-200">
                        {profile.user.description}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-x-4 text-xs text-neutral-400">
                      <span>
                        {t("フォロー")} {fmtCount(profile.user.following)}
                      </span>
                      <span>
                        {t("フォロワー")} {fmtCount(profile.user.followers)}
                      </span>
                      <span>
                        {t("ポスト")} {fmtCount(profile.user.statuses)}
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleXFollow(profile.user.screenName)}
                        className={`rounded-full px-3 py-1.5 text-xs ${xFollows.includes(profile.user.screenName) ? "bg-sky-600 text-white hover:bg-sky-500" : "bg-neutral-800 text-neutral-200 hover:bg-neutral-700"}`}
                      >
                        {xFollows.includes(profile.user.screenName) ? t("フォロー中（この端末）") : t("フォロー（この端末）")}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleXMuteUser(profile.user.screenName)}
                        className={`rounded-full px-3 py-1.5 text-xs ${xMuteUsers.includes(profile.user.screenName) ? "bg-red-900 text-red-100" : "bg-neutral-800 text-neutral-200 hover:bg-neutral-700"}`}
                      >
                        {xMuteUsers.includes(profile.user.screenName) ? t("ミュート中") : t("このアカウントをミュート")}
                      </button>
                    </div>
                  </div>
                </div>

                {profile.user.isProtected ? (
                  <p className="text-sm text-neutral-400">{t("非公開アカウントのため、ポストを表示できません。")}</p>
                ) : (
                  <>
                    <div className="flex flex-col gap-2">
                      {profile.tweets.filter(xVisible).map((tw) => tweetCard(tw))}
                    </div>
                    {profile.tweets.length === 0 && (
                      <p className="text-sm text-neutral-400">{t("ポストが見つかりませんでした。")}</p>
                    )}
                    {profile.cursor && (
                      <button
                        type="button"
                        onClick={() => void loadMore()}
                        disabled={profileLoadingMore}
                        className="rounded-lg bg-neutral-800 px-4 py-2 text-sm text-neutral-100 hover:bg-neutral-700 disabled:opacity-50"
                      >
                        {profileLoadingMore ? t("読み込み中…") : t("もっと見る")}
                      </button>
                    )}
                  </>
                )}
              </>
            )}

            {profileFallback && (
              <>
                <p className="rounded-lg bg-neutral-900 px-3 py-2 text-[11px] leading-relaxed text-neutral-400">
                  {dev
                    ? t("通常の経路が混み合っているため、検索エンジン経由の簡易表示になっています。")
                    : t("混み合っているため、簡易表示になっています。")}
                </p>
                <div className="flex flex-col gap-2">{fallbackTweets.map((tw) => tweetCard(tw))}</div>
              </>
            )}

            {!profileLoading && !profile && !profileFallback && !profileError && (
              <p className="text-sm text-neutral-400">{t("プロフィールを開くにはユーザー名を入力してください。")}</p>
            )}
          </div>
        )}

        {tab === "search" && (
          <div className="flex flex-col gap-3">
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setSearchMode("posts")}
                className={`rounded-full px-3 py-1 text-xs ${
                  searchMode === "posts"
                    ? "bg-sky-600 text-white"
                    : "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"
                }`}
              >
                {t("ポスト検索")}
              </button>
              <button
                type="button"
                onClick={() => setSearchMode("users")}
                className={`rounded-full px-3 py-1 text-xs ${
                  searchMode === "users"
                    ? "bg-sky-600 text-white"
                    : "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"
                }`}
              >
                {t("アカウント検索")}
              </button>
            </div>
            {searchMode === "posts" && (
              <>
                <div className={`flex gap-2 ${phone ? "flex-col" : "flex-row"}`}>
                  <input
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void runSearch(searchInput);
                    }}
                    placeholder={t("ポストを検索（キーワードやポストのURL）")}
                    className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500"
                  />
                  <button
                    type="button"
                    onClick={() => void runSearch(searchInput)}
                    className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500"
                  >
                    {t("検索")}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-neutral-500">{t("並び順")}</span>
                  {(["top", "latest"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        setSearchSort(s);
                        if (searchInput.trim()) void runSearch(searchInput, s);
                      }}
                      className={`rounded-full px-2.5 py-1 ${
                        searchSort === s
                          ? "bg-sky-600 text-white"
                          : "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"
                      }`}
                    >
                      {s === "top" ? t("話題順") : t("新着順")}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] leading-relaxed text-neutral-400">
                  {searchSource === "weir"
                    ? t("Weir（X検索API）経由で公開ポストを検索しました。")
                    : searchSource === "yahoo"
                      ? t("Weir が使えないため、検索エンジン経由の簡易表示です。最新の投稿が反映されないことがあります。")
                      : dev
                        ? t("Weir（X検索API）で公開ポストを検索します。混み合っているときは検索エンジン経由に切り替わります。")
                        : t("検索では、最新の投稿が反映されないことがあります。")}
                </p>
                {searchNotice && (
                  <p className="rounded-lg border border-amber-700/60 bg-amber-950/40 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
                    {searchNotice}
                  </p>
                )}
                {searchLoading && <p className="text-sm text-neutral-400">{t("読み込み中…")}</p>}
                {searchError && <p className="text-sm text-red-300">{searchError}</p>}
                {xSearches.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-neutral-500">{t("検索履歴")}</span>
                    {xSearches.slice(0, 8).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => void runSearch(s)}
                        className="rounded-full bg-neutral-800 px-2.5 py-1 text-neutral-300 hover:bg-neutral-700"
                      >
                        {s}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="text-neutral-500 hover:text-neutral-300"
                      onClick={() => {
                        setXSearches([]);
                        xSave(X_SEARCH_KEY, []);
                      }}
                    >
                      {t("履歴を消す")}
                    </button>
                  </div>
                )}
                <div className="flex flex-col gap-2">{searchResults.filter(xVisible).map((tw) => tweetCard(tw))}</div>
                {!searchLoading && !searched && (
                  <p className="text-sm text-neutral-400">{t("キーワードで公開ポストを検索できます。ポストのURLを貼ると、そのポストを直接表示します。")}</p>
                )}
              </>
            )}
            {searchMode === "users" && (
              <>
                <div className={`flex gap-2 ${phone ? "flex-col" : "flex-row"}`}>
                  <input
                    value={userInput}
                    onChange={(e) => setUserInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void runUserSearch(userInput);
                    }}
                    placeholder={t("アカウントを検索（名前・@ユーザー名・プロフィール文）")}
                    maxLength={100}
                    className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500"
                  />
                  <button
                    type="button"
                    onClick={() => void runUserSearch(userInput)}
                    className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500"
                  >
                    {t("検索")}
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed text-neutral-400">
                  {t("Weir（X検索API）でXのアカウントを検索します。結果をタップするとプロフィールを開けます。無料枠は月2,000クレジットで、1回の検索は結果件数に応じて約11クレジット消費します。")}
                </p>
                {userLoading && <p className="text-sm text-neutral-400">{t("読み込み中…")}</p>}
                {userError && (
                  <p className="rounded-lg border border-amber-700/60 bg-amber-950/40 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
                    {userError}
                  </p>
                )}
                <div className="flex flex-col gap-2">{userResults.map((u) => userCard(u))}</div>
                {userCursor && !userLoadingMore && (
                  <button
                    type="button"
                    onClick={() => void runUserSearch(userInput, userCursor)}
                    className="rounded-lg bg-neutral-800 px-4 py-2 text-sm text-neutral-100 hover:bg-neutral-700"
                  >
                    {t("もっと見る")}
                  </button>
                )}
                {userLoadingMore && <p className="text-sm text-neutral-400">{t("読み込み中…")}</p>}
                {!userLoading && !userSearched && (
                  <p className="text-sm text-neutral-400">{t("名前やユーザー名でXのアカウントを探せます。")}</p>
                )}
              </>
            )}
          </div>
        )}

        {tab === "saved" && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-neutral-400">{t("{count}件", { count: xBookmarks.length })}</span>
              <span className="flex-1" />
              <button
                type="button"
                className="rounded-full bg-neutral-800 px-3 py-1 text-[11px] text-neutral-200 hover:bg-neutral-700"
                onClick={() => {
                  const text = xBookmarks
                    .map((tw) => `@${tw.authorScreenName}: ${tw.text}\n${tw.url}`)
                    .join("\n\n");
                  const blob = new Blob([text], { type: "text/plain" });
                  const a = document.createElement("a");
                  a.href = URL.createObjectURL(blob);
                  a.download = "x-bookmarks.txt";
                  a.click();
                  window.setTimeout(() => URL.revokeObjectURL(a.href), 5000);
                }}
              >
                {t("書き出す")}
              </button>
            </div>
            {xBookmarks.length === 0 && (
              <p className="text-sm text-neutral-400">{t("保存したポストはまだありません。")}</p>
            )}
            <div className="flex flex-col gap-2">{xBookmarks.map((tw) => tweetCard(tw))}</div>
          </div>
        )}
      </div>
      {xLightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setXLightbox(null)}
          role="dialog"
          aria-label={t("画像プレビュー")}
        >
          <img src={xLightbox} alt="" className="max-h-full max-w-full rounded-lg object-contain" />
        </div>
      )}
    </div>
  );
}
