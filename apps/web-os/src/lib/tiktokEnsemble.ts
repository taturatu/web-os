/**
 * tiktokEnsemble — the TikTok app's third circuit (added
 * 2026-11-28, TikTok 3.11): EnsembleData keyword search as the
 * PRIMARY feed source.
 *
 * Why: the main circuit (tikwm) rides a free quota shared by
 * every free-tier caller worldwide (10k requests/day total), so
 * the feed dies on days the user barely opened the app. The
 * backup circuit (lib/tiktokAlt.ts) works but is slow (search
 * discovery + per-video resolve + Blob download). EnsembleData
 * is a keyed API with a per-account daily budget (free trial:
 * 50 units/day, keyword search = 1 unit for ~20 posts WITH
 * direct CDN play URLs), so the feed no longer depends on a
 * commons — as long as the budget lasts. When it does not
 * (units exhausted, trial expired, API down), the caller falls
 * back to the keyless circuits unchanged.
 *
 * Token handling: the API token is NOT in this bundle. It lives
 * in the relay Worker as a secret binding, and this module only
 * POSTs search parameters to the Worker's /ensemble route,
 * which builds the upstream URL server-side (see
 * apps/relay-worker/src/index.js). CORS was measured open for
 * exactly this pattern (the Worker answers with the caller's
 * Web OS origin), so no framing protocol is needed here.
 *
 * Response shape (measured live 2026-11-28): the search returns
 * TikTok's internal aweme objects —
 *   { data: { nextCursor, data: [ { aweme_info: {...} } ] } }
 * with aweme_info.desc / .video.play_addr.url_list (direct CDN
 * mp4, the same class of signed URL tikwm returns — plays in a
 * plain <video>, no Blob step), .video.cover.url_list,
 * .statistics, .author, .music. Everything extracted below is
 * coerced from primitives only, and the caller still runs the
 * items through sanitizeFeedVideo (#31 defence in depth).
 */

export interface EdFeedVideo {
  video_id: string;
  title: string;
  cover: string;
  play: string;
  duration: number;
  region?: string;
  digg_count?: number;
  comment_count?: number;
  share_count?: number;
  play_count?: number;
  author?: { unique_id?: string; nickname?: string; avatar?: string };
  music_info?: { title?: string; author?: string };
  /**
   * v3.14: true when TikTok's own AIGC label marks this post as
   * AI-generated (aweme_info.aigc_info.created_by_ai === true,
   * or aigc_label_type > 0). Measured live 2026-11-29:
   * aigc_info was present on 20/20 sampled posts and the two
   * fields agreed on every one (the single labelled post had
   * created_by_ai=true AND aigc_label_type=2). Set only when
   * true; the TikTok app drops flagged items from the feed.
   * This is the only circuit whose payload carries the label —
   * tikwm / Yahoo / siputzx payloads have no AIGC data at all.
   */
  ai_generated?: boolean;
}

import { gateFetch, relayEndpoint } from "./proxyGate";

/** The relay host is the proxy-gate issuer (lib/proxyGate). */
const ENSEMBLE_URL = relayEndpoint("/ensemble");

export interface EnsembleBatch {
  videos: EdFeedVideo[];
  /** Cursor for the next page of this keyword; null = no more. */
  nextCursor: number | null;
}

export class EnsembleError extends Error {
  /**
   * "dead" = the circuit is unusable for a long while (unit
   * budget exhausted, trial expired, token rejected): callers
   * park it until the next day instead of retrying every load.
   */
  dead = false;
  status = 0;
}

function asStr(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

function asNum(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function firstUrl(v: unknown): string | undefined {
  if (!v || typeof v !== "object") return undefined;
  const list = (v as { url_list?: unknown }).url_list;
  if (!Array.isArray(list)) return undefined;
  for (const u of list) {
    const s = asStr(u);
    if (s) return s;
  }
  return undefined;
}

/** One aweme_info object -> feed item, or null when unplayable. */
function parseAweme(raw: unknown): EdFeedVideo | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as { aweme_info?: unknown };
  const aw = (item.aweme_info ?? raw) as Record<string, unknown>;
  if (!aw || typeof aw !== "object") return null;
  if (aw.is_ads === true) return null;
  // Photo/slideshow posts: their play_addr is a soundtrack, not
  // a video (same exclusion as the tikwm parser).
  if (aw.image_post_info && typeof aw.image_post_info === "object") return null;
  if (Array.isArray(aw.images) && aw.images.length > 0) return null;
  const video = (aw.video ?? {}) as Record<string, unknown>;
  const play = firstUrl(video.play_addr);
  if (!play) return null;
  const id = asStr(aw.aweme_id);
  if (!id) return null;
  const cover =
    firstUrl(video.cover) ?? firstUrl(video.origin_cover) ?? "";
  // TikTok's internal durations are milliseconds (measured:
  // 16500 for a 16.5s clip); tikwm-style seconds pass through.
  const rawDur = asNum(video.duration) ?? asNum(aw.duration) ?? 0;
  const duration = rawDur > 1000 ? Math.round(rawDur / 1000) : rawDur;
  const stats = (aw.statistics ?? {}) as Record<string, unknown>;
  const author = (aw.author ?? {}) as Record<string, unknown>;
  const music = (aw.music ?? {}) as Record<string, unknown>;
  // v3.14: TikTok's own AIGC label (see EdFeedVideo.ai_generated).
  const aigc = (aw.aigc_info ?? {}) as Record<string, unknown>;
  const aiGenerated =
    aigc.created_by_ai === true ||
    (typeof aigc.aigc_label_type === "number" && aigc.aigc_label_type > 0);
  return {
    video_id: id,
    title: asStr(aw.desc) ?? "",
    cover,
    play,
    duration,
    region: asStr(aw.region),
    digg_count: asNum(stats.digg_count),
    comment_count: asNum(stats.comment_count),
    share_count: asNum(stats.share_count),
    play_count: asNum(stats.play_count),
    author: {
      unique_id: asStr(author.unique_id),
      nickname: asStr(author.nickname),
      avatar: firstUrl(author.avatar_thumb),
    },
    music_info: {
      title: asStr(music.title),
      author: asStr(music.author),
    },
    ai_generated: aiGenerated || undefined,
  };
}

export function parseEnsembleJson(text: string): EnsembleBatch {
  const j = JSON.parse(text) as {
    data?: { nextCursor?: unknown; data?: unknown };
    detail?: unknown;
  };
  if (typeof j.detail === "string") {
    const err = new EnsembleError(j.detail);
    if (/unit|trial|expired|limit|subscription/i.test(j.detail)) err.dead = true;
    throw err;
  }
  const data = j.data;
  if (!data || !Array.isArray(data.data)) {
    throw new EnsembleError("ensemble shape");
  }
  const videos: EdFeedVideo[] = [];
  for (const raw of data.data) {
    const v = parseAweme(raw);
    if (v) videos.push(v);
  }
  const nc = asNum(data.nextCursor);
  return { videos, nextCursor: nc !== undefined && nc > 0 ? nc : null };
}

/**
 * One keyword-search call through the relay gateway (1 unit).
 * `country` is the region code the app already uses; GB is
 * mapped to EnsembleData's UK spelling.
 */
export async function fetchEnsembleSearch(
  params: { name: string; cursor?: number; country?: string },
  timeoutMs = 30000,
): Promise<EnsembleBatch> {
  // All flavors, including the InstaBox-only edition (re-enabled
  // 2026-11-29, owner report that the edition never used this
  // circuit): the call goes browser -> Cloudflare relay Worker
  // directly — never via Wisp, never through the home connection —
  // the relay already allowlists this edition's origin, and gate
  // issuance for it no longer requires the entry-gate unlock
  // (the edition's entry gate was removed the same day). The old
  // blanket disable rested on the stale assumption that any
  // relay-Worker route was off-limits to this edition.
  const country =
    params.country === "GB"
      ? "UK"
      : params.country && /^[A-Z]{2}$/.test(params.country)
        ? params.country
        : "";
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await gateFetch(ENSEMBLE_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "search",
        name: params.name,
        period: "30",
        cursor: params.cursor ?? 0,
        ...(country ? { country } : {}),
      }),
      signal: ctl.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      const err = new EnsembleError(`ensemble ${res.status}`);
      err.status = res.status;
      if (
        res.status === 503 ||
        /unit|trial|expired|limit|subscription|491/i.test(text)
      ) {
        err.dead = true;
      }
      throw err;
    }
    return parseEnsembleJson(text);
  } finally {
    clearTimeout(timer);
  }
}
