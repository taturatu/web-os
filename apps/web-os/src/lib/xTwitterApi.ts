/**
 * xTwitterApi — the X app's metered circuit (added 2026-11-29,
 * X 2.2): twitterapi.io Top search as the PRIMARY source for the
 * "おすすめ" feed.
 *
 * Why: the keyless routes cannot rank a real recommendation feed.
 * The syndication route (the 2.1 feed's hydration source) returns
 * like/reply counts only — no views, no reposts — and X's own
 * For You timeline is not guest-accessible (measured: the home
 * timeline operations return a bare 404 for guest tokens).
 * twitterapi.io's advanced search (queryType=Top) returns full
 * engagement metrics (viewCount / likeCount / retweetCount /
 * replyCount / quoteCount / bookmarkCount on 100% of sampled
 * posts, measured live 2026-11-29), so the feed can be ordered
 * by real popularity.
 *
 * Key handling: the API key is NOT in this bundle. It lives in
 * the relay Worker as a secret binding, and this module only
 * POSTs { action, query } to the Worker's /xapi route, which
 * builds the upstream URL server-side (see
 * apps/relay-worker/src/index.js).
 *
 * Credit discipline (the reason for every cache below): the key
 * is metered at 15 credits per returned tweet and the free
 * starter grant is 10,000 credits (≈ 666 tweets, 31-day expiry;
 * measured 2026-11-29). One feed generation — Top searches for
 * the top 5 Japan trends, ~20 tweets each — costs ≈ 1,500
 * credits, so the free grant alone covers only a handful of
 * generations. Defences, in order:
 *   1. The relay caches each search/trends response for 30 min
 *      and serializes upstream calls (free tier: 0.2 QPS).
 *   2. This module's callers cache the built feed on-device for
 *      30 min (see XApp's feed cache).
 *   3. When the route reports exhaustion (402/403/429 or a
 *      credit-flavoured error), XapiError.dead is set and the
 *      caller parks this circuit for hours, falling back to the
 *      keyless Yahoo-edited feed — the feed never hard-fails
 *      because the meter ran out.
 *
 * Response shape (measured live 2026-11-29; the relay slims the
 * upstream payload to exactly this subset): search returns
 * { tweets: [...] } with per-tweet id / text / createdAt /
 * counts / author { userName, name, profilePicture } /
 * entities (urls / media / hashtags / user_mentions, with
 * indices) / media (legacy-shaped: type, media_url_https,
 * video_info.variants) / quoted / retweeted (one level deep).
 * Trends returns { trends: [{ name, query }] } in rank order.
 */

import { gateFetch, relayEndpoint } from "./proxyGate";

/** The relay host is the proxy-gate issuer (lib/proxyGate). */
const XAPI_URL = relayEndpoint("/xapi");

export interface XapiEntity {
  indices?: [number, number];
  display_url?: string;
  expanded_url?: string;
  url?: string;
  text?: string;
  screen_name?: string;
}

export interface XapiMedia {
  type: string;
  media_url_https: string;
  video_info?: {
    variants: { content_type: string; url: string; bitrate?: number }[];
  };
}

export interface XapiTweet {
  id: string;
  text: string;
  createdAt: string;
  lang?: string;
  isReply: boolean;
  viewCount: number | null;
  likeCount: number;
  retweetCount: number;
  replyCount: number;
  quoteCount: number;
  bookmarkCount: number;
  author: { userName: string; name: string; profilePicture: string };
  entities: {
    urls: XapiEntity[];
    media: XapiEntity[];
    hashtags: XapiEntity[];
    user_mentions: XapiEntity[];
  };
  media: XapiMedia[];
  quoted?: XapiTweet;
  retweeted?: XapiTweet;
}

export interface XapiTrend {
  name: string;
  query: string;
}

export class XapiError extends Error {
  /**
   * "dead" = the circuit is unusable for a long while (credit
   * grant exhausted, key rejected, rate-limited): callers park
   * it for hours instead of retrying every load, and use the
   * keyless fallback feed meanwhile.
   */
  dead = false;
  status = 0;
}

async function xapiCall(
  body: Record<string, unknown>,
  timeoutMs = 60000,
): Promise<unknown> {
  // All flavors, including the InstaBox-only edition (re-enabled
  // 2026-11-29 alongside the TikTok EnsembleData circuit, which
  // had the same blanket disable): the call goes browser ->
  // Cloudflare relay Worker directly — never via Wisp, never
  // through the home connection — and the relay allowlists this
  // edition's origin.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await gateFetch(XAPI_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      const err = new XapiError(`xapi ${res.status}`);
      err.status = res.status;
      if (
        res.status === 402 ||
        res.status === 403 ||
        res.status === 429 ||
        res.status === 503 ||
        /credit|balance|insufficient|quota/i.test(text)
      ) {
        err.dead = true;
      }
      throw err;
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new XapiError("xapi shape");
    }
  } finally {
    clearTimeout(timer);
  }
}

/** Japan trends via the gateway (relay-cached for 30 min). */
export async function fetchXapiTrends(): Promise<XapiTrend[]> {
  const j = (await xapiCall({ action: "trends" })) as {
    trends?: { name?: unknown; query?: unknown }[];
  };
  if (!j || !Array.isArray(j.trends)) throw new XapiError("xapi trends shape");
  return j.trends
    .map((tr) => ({
      name: String(tr?.name ?? ""),
      query: String(tr?.query ?? tr?.name ?? ""),
    }))
    .filter((tr) => tr.name);
}

/**
 * One Top search through the gateway (~20 tweets, ≈ 300
 * credits upstream on a relay cache miss, 0 on a hit). The
 * relay serializes upstream calls at the free tier's 0.2 QPS,
 * so callers should still ask serially rather than queueing
 * many connections at once.
 */
export async function fetchXapiSearchTop(query: string): Promise<XapiTweet[]> {
  const j = (await xapiCall({ action: "search", query })) as {
    tweets?: XapiTweet[];
  };
  if (!j || !Array.isArray(j.tweets)) throw new XapiError("xapi search shape");
  return j.tweets;
}
