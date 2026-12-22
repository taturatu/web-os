/**
 * tiktokDl — the TikTok app's fourth circuit (added 2026-11-28,
 * TikTok 3.13): a keyless public downloader API
 * (api.siputzx.my.id) that turns a canonical TikTok page URL
 * into DIRECT TikTok CDN mp4 URLs.
 *
 * Why this exists: the backup circuit (lib/tiktokAlt.ts) plays
 * Cobalt tunnels through a full-file Blob download, and the
 * files behind Yahoo discovery are big (measured 1.9–29.2 MB,
 * median ~8.6 MB). On a home connection the download regularly
 * outlasted the player's patience — the poster showed but the
 * video never started (user report, 2026-11-28). This circuit
 * returns the CDN's own play URLs instead (`video.hd.source` /
 * `video.sd.source` — measured: HTTP 206 range support,
 * video/mp4, NO Content-Disposition header), so a plain
 * <video> streams them progressively: playback starts after
 * the first chunks and seeking works. No Blob, no tunnel, no
 * expiry-prone middleman.
 *
 * Measured 2026-11-28 (probes tt-newsrc-probe-b/c/d/f):
 *   - 13+ resolves across 5 videos, all HTTP 200 with the full
 *     shape; latency 5.4–16.1 s (slow — callers hedge).
 *   - CORS: the API answers `Access-Control-Allow-Origin: *`,
 *     so the JSON call is legal directly from the app origin —
 *     but leg ORDER is relay-first anyway: measured from the
 *     production origin in the verification browser, the
 *     direct fetch hung to a 30 s timeout while the same call
 *     through the Web OS relay answered in ~3 s (the direct
 *     route depends on the caller's network path in ways the
 *     app cannot see). api.siputzx.my.id is on the relay
 *     allowlist for exactly this; the direct call remains as
 *     the second leg for networks where the relay is the
 *     unreachable one.
 *   - The API also returns fastdl.muscdn.app proxy URLs
 *     (`video.hd.url`) — those carry Content-Disposition:
 *     attachment, so they are deliberately NOT used; only the
 *     `source` CDN URLs are.
 *   - No account, no API key, no payment: a plain GET.
 *
 * Everything returned is untrusted external input: URLs are
 * accepted only when they parse as https URLs, and callers
 * still run items through sanitizeFeedVideo.
 */

import { relayFetch } from "./relayFetch";

export interface TtDirectMedia {
  /**
   * Preferred playback URL. When the API returns sources on
   * both CDN families, the tiktokcdn-family URL wins over
   * tokcdn.com regardless of the HD/SD label: measured
   * 2026-11-28, tokcdn.com media requests timed out over the
   * Web OS browser's home-egress path while the same file on
   * tiktokcdn-us answered in <1 s (and tiktokcdn is the family
   * tikwm / EnsembleData play URLs already use in this app).
   * The file itself was byte-identical in size on both hosts.
   */
  play: string;
  /** The other source URL, kept as an in-kind fallback. */
  fallback?: string;
}

const DL_API = "https://api.siputzx.my.id/api/d/tiktok";

function asHttpsUrl(v: unknown): string | undefined {
  if (typeof v !== "string" || v.length === 0) return undefined;
  try {
    const u = new URL(v);
    if (u.protocol === "https:" && u.hostname.includes(".")) return v;
  } catch {
    /* not a URL */
  }
  return undefined;
}

interface SiputzxShape {
  data?: {
    success?: unknown;
    type?: unknown;
    video?: {
      hd?: { source?: unknown };
      sd?: { source?: unknown };
    };
  };
}

/** Parse one API response body into direct media URLs. */
export function parseSiputzxJson(text: string): TtDirectMedia {
  const j = JSON.parse(text) as SiputzxShape;
  const d = j?.data;
  if (!d || d.success !== true || d.type !== "video") {
    throw new Error("dl shape");
  }
  const hd = asHttpsUrl(d.video?.hd?.source);
  const sd = asHttpsUrl(d.video?.sd?.source);
  const sources = [hd, sd].filter((u): u is string => u !== undefined);
  if (sources.length === 0) throw new Error("dl no media");
  const onTiktokCdn = (u: string) => {
    try {
      return new URL(u).hostname.includes("tiktokcdn");
    } catch {
      return false;
    }
  };
  const play = sources.find(onTiktokCdn) ?? sources[0];
  const fallback = sources.find((u) => u !== play);
  return { play, fallback };
}

/* Resolves are slow (seconds), and the same video can be asked
 * for by the feed round and again by its slide: cache per page
 * URL for a few minutes. CDN URLs carry their own expiry
 * (hours), so a 10-minute client cache stays well inside it. */
const cache = new Map<string, { media: TtDirectMedia; at: number }>();
const CACHE_MAX = 12;
const CACHE_TTL_MS = 10 * 60 * 1000;

/**
 * Resolve one canonical TikTok page URL to direct CDN media.
 * Relay leg first (measured dependable from the app origin),
 * direct fetch as the second leg. Throws on any failure —
 * callers fall back to the Cobalt/Blob path.
 */
export async function resolveTtDirect(
  pageUrl: string,
  timeoutMs = 15000,
): Promise<TtDirectMedia> {
  const hit = cache.get(pageUrl);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.media;
  const apiUrl = `${DL_API}?url=${encodeURIComponent(pageUrl)}`;
  let media: TtDirectMedia;
  try {
    const r = await relayFetch(apiUrl, {
      headers: { accept: "application/json" },
      timeoutMs,
    });
    if (r.status !== 200) throw new Error(`dl relay ${r.status}`);
    media = parseSiputzxJson(r.bodyText);
  } catch {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10000);
    try {
      const res = await fetch(apiUrl, {
        headers: { accept: "application/json" },
        signal: ctl.signal,
      });
      if (!res.ok) throw new Error(`dl ${res.status}`);
      media = parseSiputzxJson(await res.text());
    } finally {
      clearTimeout(timer);
    }
  }
  cache.set(pageUrl, { media, at: Date.now() });
  while (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  return media;
}
