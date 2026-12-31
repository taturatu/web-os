/**
 * xWeirApi — X post search and account search through Weir
 * (weirapp.io), added 2026-12-31 (owner instruction via おちゃ:
 * "Weir を Web OS に入れる").
 *
 * What Weir is: a prepaid X (Twitter) data API. The account's free
 * grant is 2,000 credits a month (no card, resets on the 1st UTC),
 * and calls stop when credits run out — there is no bill. Prices:
 * post search = 1 credit per call + 1 per post; account search =
 * 1 per call + 1 per account. Failed or refused calls cost nothing.
 *
 * Key handling: the API key is NOT in this bundle. It lives in the
 * relay Worker as the secret binding WEIR_API_KEY, and this module
 * only POSTs { action, query, ... } to the Worker's /weir route,
 * which builds the upstream call server-side (see
 * apps/relay-worker/src/index.js, "Weir gateway").
 *
 * Free-tier capacity: on a free workspace Weir answers `429` with
 * `error: "weir_capacity"` and a `retryAfter` in seconds when X's
 * capacity is being kept for accounts that bought credits
 * (details.reason: free_capacity / free_account_share /
 * heavy_account / source_capacity / credits_held). That is
 * temporary and never charged: wait Retry-After and retry. Running
 * out of monthly credits is `402` with `error: "weir_quota"` and
 * `renewAt` — NOT retryable until the 1st of the next month UTC.
 *
 * The relay also caches each request for 15 minutes and clamps the
 * result count (default 10, max 20) so one search costs about
 * 11 credits, not hundreds.
 */

import { gateFetch, relayEndpoint } from "./proxyGate";

/** The relay host is the proxy-gate issuer (lib/proxyGate). */
const WEIR_URL = relayEndpoint("/weir");

export interface WeirUser {
  id: string;
  username: string;
  name: string;
  description: string;
  profileImageUrl: string;
  verified: boolean;
  protected: boolean;
  location: string;
  followersCount: number;
  followingCount: number;
  statusesCount: number;
}

export interface WeirMedia {
  type: "photo" | "video" | "gif";
  url: string;
  poster: string;
}

export interface WeirPost {
  id: string;
  text: string;
  createdAt: string;
  lang: string;
  url: string;
  inReplyToId: string | null;
  author: {
    username: string;
    name: string;
    profileImageUrl: string;
    verified: boolean;
  };
  likeCount: number;
  retweetCount: number;
  replyCount: number;
  viewCount: number | null;
  quoteCount: number;
  bookmarkCount: number;
  media: WeirMedia[];
  entities: { hashtags: string[]; mentions: string[]; urls: string[] };
}

export type WeirErrorCode =
  | "quota" // 402: monthly free credits used up (not retryable)
  | "capacity" // 429: free-tier capacity busy (wait retryAfter, retryable)
  | "auth" // relay has no valid key / scope
  | "bad_request" // query rejected by validation
  | "unconfigured" // relay has no WEIR_API_KEY bound
  | "upstream" // 5xx / network / shape
  | "shape";

export class WeirError extends Error {
  code: WeirErrorCode = "upstream";
  status = 0;
  /** Weir's details.reason when it sent one (free_capacity, ...). */
  reason = "";
  /** Seconds to wait before retrying (429), when Weir said. */
  retryAfter: number | null = null;
  /** ISO instant when the monthly free credits return (402). */
  renewAt: string | null = null;
}

async function weirCall(
  body: Record<string, unknown>,
  timeoutMs = 60000,
): Promise<unknown> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await gateFetch(WEIR_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    const text = await res.text();
    let j: Record<string, unknown> | null = null;
    try {
      j = JSON.parse(text) as Record<string, unknown>;
    } catch {
      j = null;
    }
    if (!res.ok) {
      const err = new WeirError(`weir ${res.status}`);
      err.status = res.status;
      const code = j && typeof j.error === "string" ? j.error : "";
      if (code === "weir_quota") err.code = "quota";
      else if (code === "weir_capacity") err.code = "capacity";
      else if (code === "weir_auth") err.code = "auth";
      else if (code === "weir_bad_request") err.code = "bad_request";
      else if (code === "weir_not_configured") err.code = "unconfigured";
      else err.code = "upstream";
      if (j && typeof j.reason === "string") err.reason = j.reason;
      if (j && typeof j.retryAfter === "number" && Number.isFinite(j.retryAfter)) {
        err.retryAfter = j.retryAfter;
      } else if (res.status === 429) {
        const h = Number.parseInt(res.headers.get("retry-after") ?? "", 10);
        if (Number.isFinite(h) && h > 0) err.retryAfter = h;
      }
      if (j && typeof j.renewAt === "string" && j.renewAt) err.renewAt = j.renewAt;
      throw err;
    }
    if (!j) {
      const err = new WeirError("weir shape");
      err.code = "shape";
      throw err;
    }
    return j;
  } catch (e) {
    if (e instanceof WeirError) throw e;
    const err = new WeirError("weir network");
    err.code = "upstream";
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Search X accounts (1 credit + 1 per account; relay default 10, max 20). */
export async function fetchWeirUsers(
  query: string,
  opts?: { limit?: number; cursor?: string },
): Promise<{ users: WeirUser[]; nextCursor: string | null }> {
  const body: Record<string, unknown> = { action: "searchUsers", query };
  if (typeof opts?.limit === "number") body.limit = opts.limit;
  if (opts?.cursor) body.cursor = opts.cursor;
  const j = (await weirCall(body)) as {
    users?: WeirUser[];
    nextCursor?: unknown;
  };
  if (!j || !Array.isArray(j.users)) {
    const err = new WeirError("weir users shape");
    err.code = "shape";
    throw err;
  }
  return {
    users: j.users,
    nextCursor: typeof j.nextCursor === "string" && j.nextCursor ? j.nextCursor : null,
  };
}

/** Search public X posts (1 credit + 1 per post; relay default 10, max 20). */
export async function fetchWeirPosts(
  query: string,
  opts?: { limit?: number; cursor?: string; sort?: "latest" | "top" },
): Promise<{ tweets: WeirPost[]; nextCursor: string | null }> {
  const body: Record<string, unknown> = { action: "searchPosts", query };
  if (typeof opts?.limit === "number") body.limit = opts.limit;
  if (opts?.cursor) body.cursor = opts.cursor;
  if (opts?.sort) body.sort = opts.sort;
  const j = (await weirCall(body)) as {
    tweets?: WeirPost[];
    nextCursor?: unknown;
  };
  if (!j || !Array.isArray(j.tweets)) {
    const err = new WeirError("weir posts shape");
    err.code = "shape";
    throw err;
  }
  return {
    tweets: j.tweets,
    nextCursor: typeof j.nextCursor === "string" && j.nextCursor ? j.nextCursor : null,
  };
}
