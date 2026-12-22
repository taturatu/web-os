/**
 * tiktokAlt — the TikTok app's second circuit (added 2026-11-28,
 * user request: "別の回路も設定して").
 *
 * The main circuit is the free tikwm.com feed API, whose daily
 * quota is shared by every free-tier user worldwide: when it runs
 * dry the feed stops even if this user never opened the app
 * (measured 2026-11-27). This module is a fully independent path
 * that shares nothing with tikwm:
 *
 *   discovery  Yahoo! JAPAN image search (via the relay) — each
 *              result blob for a tiktok.com video page carries the
 *              canonical URL, the real caption, duration and a
 *              proxied cover image (measured ~20 videos/query).
 *   resolve    Cobalt community instances turn a video page URL
 *              into a media tunnel URL (xenon direct — CORS is
 *              open; liubquanti via the relay as second choice).
 *   playback   A Cobalt tunnel answers <video> loads with
 *              `Content-Disposition: attachment`, which Chrome's
 *              media stack rejects (MEDIA_ERR_SRC_NOT_SUPPORTED,
 *              bisected 2026-11-28), so the bytes are fetched as a
 *              Blob and played from an object URL instead.
 *
 * Everything here is keyless and uses only public information.
 */

import { relayFetch } from "./relayFetch";

export interface TtAltCandidate {
  id: string;
  pageUrl: string;
  author: string;
  title: string;
  cover: string;
  /** Seconds; 0 when the search blob carried no duration. */
  duration: number;
  commentCount: number;
}

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/* ------------------------------------------------------------------ */
/* Discovery: Yahoo image search                                       */
/* ------------------------------------------------------------------ */

function parseDuration(text: string | null): number {
  if (!text) return 0;
  const parts = text.split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/**
 * Harvest video candidates from one Yahoo image-search results
 * page. The page embeds one JSON blob per result; the TikTok ones
 * carry `refererUrl` (the canonical /video/ URL) plus, for most,
 * `description` (the real caption), `duration`, `commentCount`
 * and a `shareUrl` whose imgurl parameter is the Yahoo-proxied
 * cover. Fields are extracted from a window around each
 * refererUrl match — the blobs are flat, so a window is enough.
 */
export function parseYahooImageResults(html: string): TtAltCandidate[] {
  const un = html.replace(/\\"/g, '"').replace(/\\u0026/g, "&");
  const out: TtAltCandidate[] = [];
  const seen = new Set<string>();
  for (const m of un.matchAll(
    /"refererUrl":"(https:\/\/www\.tiktok\.com\/@([\w.]+)\/video\/(\d+))"/g,
  )) {
    const pageUrl = m[1].replace(/\\\//g, "/");
    const author = m[2];
    const id = m[3];
    if (seen.has(id)) continue;
    seen.add(id);
    const win = un.slice(Math.max(0, m.index - 400), m.index + 1600);
    const grab = (re: RegExp): string | null => {
      const g = win.match(re);
      return g ? g[1] : null;
    };
    const desc = grab(/"description":"((?:[^"\\]|\\.)*)"/);
    const title = desc
      ? desc.replace(/\\n/g, " ").replace(/\s+/g, " ").trim()
      : "";
    const share = grab(/"shareUrl":"((?:[^"\\]|\\.)*)"/);
    let cover = "";
    if (share) {
      const im = share.match(/imgurl=([^&]+)/);
      if (im) {
        try {
          cover = decodeURIComponent(im[1]);
        } catch {
          cover = "";
        }
      }
    }
    const comments = grab(/"commentCount":(\d+)/);
    out.push({
      id,
      pageUrl,
      author,
      title,
      cover,
      duration: parseDuration(grab(/"duration":"([\d:]+)"/)),
      commentCount: comments ? Number(comments) : 0,
    });
  }
  return out;
}

/**
 * Run several discovery queries (in parallel) and merge the
 * candidates, dropping ids the caller has already seen. Queries
 * are expected to already contain the site: scoping. `page` walks
 * Yahoo's result offset (b = page*20 + 1) so repeat harvests can
 * dig past the first page of a query instead of re-serving it.
 */
export async function harvestTtAltCandidates(
  queries: string[],
  excludeIds: Set<string>,
  timeoutMs = 12000,
  page = 0,
): Promise<TtAltCandidate[]> {
  const offset = page > 0 ? `&b=${page * 20 + 1}` : "";
  const perQuery = await Promise.all(
    queries.map(async (q) => {
      try {
        const res = await relayFetch(
          `https://search.yahoo.co.jp/image/search?p=${encodeURIComponent(q)}${offset}`,
          { headers: { "user-agent": BROWSER_UA }, timeoutMs },
        );
        if (res.status !== 200) return [];
        return parseYahooImageResults(res.bodyText);
      } catch {
        return [];
      }
    }),
  );
  const out: TtAltCandidate[] = [];
  const seen = new Set<string>(excludeIds);
  for (const list of perQuery) {
    for (const c of list) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      out.push(c);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Resolve: Cobalt tunnels                                             */
/* ------------------------------------------------------------------ */

const COBALT_XENON = "https://rue-cobalt.xenon.zone/";
const COBALT_LIUB = "https://api.cobalt.liubquanti.click/";

async function cobaltPost(
  instance: string,
  pageUrl: string,
  viaRelay: boolean,
  timeoutMs: number,
): Promise<string> {
  const body = JSON.stringify({ url: pageUrl });
  const headers = {
    "content-type": "application/json",
    accept: "application/json",
  };
  if (viaRelay) {
    const r = await relayFetch(instance, {
      method: "POST",
      headers,
      body,
      timeoutMs,
    });
    if (r.status !== 200) throw new Error(`cobalt ${r.status}`);
    const j = JSON.parse(r.bodyText) as { url?: string; status?: string };
    if (!j.url) throw new Error(`cobalt status ${j.status ?? "?"}`);
    return j.url;
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(instance, {
      method: "POST",
      headers,
      body,
      signal: ctl.signal,
    });
    if (!res.ok) throw new Error(`cobalt ${res.status}`);
    const j = (await res.json()) as { url?: string; status?: string };
    if (!j.url) throw new Error(`cobalt status ${j.status ?? "?"}`);
    return j.url;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolve one video page URL to a Cobalt tunnel URL. Xenon is
 * tried directly first (CORS-open, one less hop); liubquanti via
 * the relay is the second choice. Tunnel URLs expire (tens of
 * minutes), so callers re-resolve on playback failure instead of
 * caching them across sessions.
 */
export async function resolveTtTunnel(
  pageUrl: string,
  timeoutMs = 9000,
): Promise<string> {
  try {
    return await cobaltPost(COBALT_XENON, pageUrl, false, timeoutMs);
  } catch {
    return cobaltPost(COBALT_LIUB, pageUrl, true, timeoutMs);
  }
}

/* ------------------------------------------------------------------ */
/* Playback: tunnel bytes as a Blob URL                                */
/* ------------------------------------------------------------------ */

interface BlobEntry {
  url?: string;
  promise?: Promise<string>;
  at: number;
}

const blobCache = new Map<string, BlobEntry>();
const BLOB_CACHE_MAX = 4;

function trimBlobCache() {
  const ready = [...blobCache.entries()]
    .filter(([, e]) => e.url)
    .sort((a, b) => a[1].at - b[1].at);
  while (ready.length > BLOB_CACHE_MAX) {
    const [id, entry] = ready.shift()!;
    if (entry.url) URL.revokeObjectURL(entry.url);
    blobCache.delete(id);
  }
}

/** Why a blob download failed, in user-presentable terms. */
export class TtBlobError extends Error {
  reason: "http" | "stall" | "timeout" | "network";
  status?: number;
  constructor(
    message: string,
    reason: "http" | "stall" | "timeout" | "network",
    status?: number,
  ) {
    super(message);
    this.reason = reason;
    this.status = status;
  }
}

/**
 * Fetch a tunnel's bytes and return an object URL for <video>.
 * The tunnel response carries CORS `*` (measured), so the bytes
 * are fetched directly from the browser; the relay is not
 * involved in media transfer. Concurrent calls for the same id
 * share one download; failures are evicted so a retry starts
 * fresh (and can re-resolve an expired tunnel via pageUrl).
 *
 * v3.13: the old fixed 25 s abort is gone. The files behind
 * Yahoo discovery measure 1.9–29.2 MB (median ~8.6 MB), and a
 * full-file download of the big ones outlasted 25 s on home
 * connections — the poster showed but playback never started
 * (user report 2026-11-28). The download is now read as a
 * stream and aborted only when it stops making progress
 * (stallMs without a single chunk — a dead tunnel) or hits a
 * generous hard cap (timeoutMs). Slow-but-alive downloads of
 * large files now finish.
 */
export async function getTtBlobUrl(
  id: string,
  tunnel: string,
  timeoutMs = 150000,
  stallMs = 20000,
): Promise<string> {
  const existing = blobCache.get(id);
  if (existing?.url) {
    existing.at = Date.now();
    return existing.url;
  }
  if (existing?.promise) return existing.promise;
  const promise = (async () => {
    const ctl = new AbortController();
    let lastProgress = Date.now();
    let hardFired = false;
    let stallFired = false;
    const hardTimer = setTimeout(() => {
      hardFired = true;
      ctl.abort();
    }, timeoutMs);
    const stallTimer = setInterval(() => {
      if (Date.now() - lastProgress > stallMs) {
        stallFired = true;
        ctl.abort();
      }
    }, 2000);
    try {
      const res = await fetch(tunnel, { signal: ctl.signal });
      if (!res.ok) {
        throw new TtBlobError(`tunnel ${res.status}`, "http", res.status);
      }
      let blob: Blob;
      if (res.body && typeof res.body.getReader === "function") {
        const reader = res.body.getReader();
        const chunks: BlobPart[] = [];
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            chunks.push(value);
            lastProgress = Date.now();
          }
        }
        const ct = res.headers.get("content-type") ?? "";
        blob = new Blob(chunks, {
          type: ct.includes("video") ? ct : "video/mp4",
        });
      } else {
        blob = await res.blob();
        if (!blob.type) blob = new Blob([blob], { type: "video/mp4" });
      }
      const url = URL.createObjectURL(blob);
      blobCache.set(id, { url, at: Date.now() });
      trimBlobCache();
      return url;
    } catch (e) {
      blobCache.delete(id);
      if (e instanceof TtBlobError) throw e;
      if (hardFired) throw new TtBlobError("blob timeout", "timeout");
      if (stallFired) throw new TtBlobError("blob stall", "stall");
      throw new TtBlobError(
        e instanceof Error ? e.message : "blob network",
        "network",
      );
    } finally {
      clearTimeout(hardTimer);
      clearInterval(stallTimer);
    }
  })();
  blobCache.set(id, { promise, at: Date.now() });
  return promise;
}

/** Drop a cached blob (playback failed — force a fresh download). */
export function dropTtBlob(id: string) {
  const entry = blobCache.get(id);
  if (entry?.url) URL.revokeObjectURL(entry.url);
  blobCache.delete(id);
}
