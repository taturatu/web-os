import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";
import { relayFetch } from "../lib/relayFetch";
import { isDevMode, useDevMode } from "../lib/devMode";
import { genreByName, migrateGenreNames, ttGenresOf } from "../lib/genres";
import { trackVideoView } from "../lib/activityAnalytics";
import {
  dropTtBlob,
  getTtBlobUrl,
  harvestTtAltCandidates,
  resolveTtTunnel,
  TtBlobError,
  type TtAltCandidate,
} from "../lib/tiktokAlt";
import { resolveTtDirect } from "../lib/tiktokDl";
import {
  deleteTtOffline,
  downloadTtOffline,
  extractTtUrl,
  getTtOfflineBlob,
  listTtOffline,
  ttOfflineSourceFromUrl,
  type TtOfflineMeta,
} from "../lib/ttOffline";
import {
  EnsembleError,
  fetchEnsembleSearch,
} from "../lib/tiktokEnsemble";
import { GenreGrid } from "../components/GenrePicker";
import {
  feedSignalScore,
  hasFeedSignals,
  loadFeedSignals,
  recordFeedSignal,
  type FeedSignals,
} from "../lib/feedAlgo";

import { t } from "../lib/i18n";
import { canWatch, isProNow, recordWatch, usePro } from "../lib/rx";
import { RxUnlockPanel } from "./RxPanel";
import "./i18n/TikTokApp";
import { I18nText } from "../components/I18nText";
/**
 * TikTok — scrollable no-login feed + URL player (v3.1, 2026-11-26).
 *
 * v3.24 (2026-12-11, user: "tiktokの操作感が悪い" — all four
 * areas named: scroll, tap, heaviness, seek bar):
 *   - Scroll: wheel / trackpad gestures no longer fight the
 *     scroll-snap container. A non-passive wheel listener
 *     swallows vertical deltas over the feed, accumulates them,
 *     and steps exactly ONE slide per gesture (smooth), with a
 *     short lockout so momentum cannot skip slides or tug the
 *     snap back and forth. Arrow keys step too (focus lands on
 *     the feed after any pointer press inside it).
 *   - Tap: play/pause toggles on pointerup with a movement /
 *     duration guard (<10px, <500ms, active slide only) instead
 *     of the video's click, so the response is immediate and a
 *     scroll release never toggles. The rail's small targets
 *     grew: the follow button keeps its 20px visual inside a
 *     36px hit area, like/save/share gained padding.
 *   - Heaviness: FeedSlide is memoized on the props that change
 *     its rendering (callbacks ignored — they close over the
 *     same video id), so an active-slide change no longer
 *     re-renders every mounted slide.
 *   - Seek bar: the track's hit area is 36px tall (was 20px),
 *     the bar is 4px, and the thumb grows while scrubbing.
 *
 * v3.21 (2026-12-04): "同じ動画しか出てこない" fix, from a
 * production measurement the same day. The dominant cause was
 * the boot paint, not the pools: the cached last feed (up to
 * 30 items) became the head of every new session's list, fresh
 * batches appended behind it, and the cache re-saved that same
 * head — on reopen, 28 of the 30 head items had already been
 * served in the previous session, in the same order, and only
 * 6 new videos arrived in the first 45 s, all behind the
 * replay. The boot paint is now a placeholder of at most
 * BOOT_PAINT_MAX items that the first fresh batch of the
 * session replaces wholesale (the full cache still returns
 * when a session gets nothing fresh — offline / all circuits
 * down), and the stored cache is no longer overwritten by the
 * placeholder-only list. Second: the EnsembleData round now
 * retries a transient search failure once on a longer leash —
 * in a fresh profile every ED attempt across ~4 minutes of
 * loads failed silently (the attempts race the in-memory
 * proxy-gate session being established, and the 15 s abort
 * can land first) and the small shared tikwm trending pool
 * served instead; the next session's identical search worked.
 *
 * v3.20 (2026-12-02): the おすすめ ranking now also learns from
 * viewing behaviour, via the shared on-device signal store
 * (lib/feedAlgo.ts, app key "tiktok"). FeedSlide tracks the
 * furthest playback position reached while it is the active
 * slide (loop wraps do not lower it) and, exactly once when the
 * slide deactivates or unmounts, records one signal from that
 * maximum: >=90% "complete", >=50% "long", >=20% "some", and
 * <20% with a short (<3s) stay "skip" (a longer sub-20% stay
 * records nothing, and a slide that never actually played
 * records nothing either). Saving a video (ttSaved) also
 * records a "save" signal; likes are NOT recorded here — the
 * existing like-based taste already covers them, so recording
 * them again would double-count. rankTtVideos folds
 * feedSignalScore() into scoreTtVideo as one ingredient next
 * to likes and the picked genres (whose weights are unchanged
 * and stay a soft reference, never a hard filter); while fewer
 * than the store's minimum events have accumulated the signal
 * score is 0, so cold-start ordering is exactly as before. The
 * author key is the lowercased author.unique_id and the topics
 * are the union of ttGenresOf(title) and ttTagsOf(title).
 * Fetching, the seen-id memory and every storage format are
 * untouched — this is client-side re-ranking only.
 *
 * v3.14 (2026-11-29, user: "tiktokのおすすめは、AI消して"):
 * the おすすめ feed now drops videos TikTok itself labels as
 * AI-generated. The ONLY signal used is TikTok's own AIGC label
 * data — aweme_info.aigc_info (created_by_ai / aigc_label_type),
 * measured live 2026-11-29 in EnsembleData raw responses
 * (present on 20/20 sampled posts; the single AI-labelled post
 * had created_by_ai=true AND aigc_label_type=2, all others
 * false/0). That data exists ONLY on the EnsembleData circuit:
 * the relay's slim step now passes the two fields through and
 * lib/tiktokEnsemble.ts flags items as ai_generated; the queue
 * server in runEnsembleRound then never serves them. The other
 * circuits carry NO label data at all — tikwm's feed payload
 * was measured to have no AIGC field (its `ai_dynamic_cover`
 * is an animated-cover feature, NOT an AI-generation marker),
 * Yahoo discovery blobs and the siputzx resolver carry no such
 * metadata either — so items from those circuits are NOT
 * filtered (guessing would kill normal videos; a false
 * positive is worse than a miss). The corner chip states the
 * scope: AI生成の動画を除外しています（安定回線）.
 *
 * v3.13 (2026-11-28, user: find a no-registration source +
 * "予備回線でサムネイルは出るのに再生できない"): a fourth
 * circuit — a keyless downloader API (lib/tiktokDl.ts) that
 * resolves a video page to DIRECT TikTok CDN mp4 URLs — joins
 * the backup circuit in two places: at feed time, candidates
 * both Cobalt instances fail on are retried through it before
 * being dropped; at playback time it is the FIRST leg for
 * backup items (streaming playback, no Blob), hedged by the
 * Cobalt/Blob leg after 6 s. Diagnosis behind this (measured,
 * probes tt-newsrc-probe-a..f): Cobalt resolves succeeded
 * 24/24 and tunnels served real mp4, but the files measure
 * 1.9–29.2 MB and the Blob path aborted the whole download at
 * a fixed 25 s — on a home connection the big files never
 * finished, so the poster showed and playback never started.
 * The Blob download itself is fixed too (progress watchdog
 * instead of the fixed abort, lib/tiktokAlt.ts), and a slide
 * that still fails now says WHY (HTTP error / stall / timeout)
 * and offers a "next video" button instead of a dead poster.
 *
 * v3.11 (2026-11-28): a third circuit — EnsembleData keyword
 * search (lib/tiktokEnsemble.ts) — becomes the PRIMARY feed
 * source. It is a keyed API with a per-account daily budget
 * (free trial 50 units/day; one keyword search = 1 unit for
 * ~20 posts with direct CDN play URLs), replacing dependence
 * on tikwm's worldwide-shared free quota for the common case.
 * The token never enters this bundle: the relay Worker holds
 * it as a secret and injects it server-side (/ensemble route).
 * Budget discipline: search results are queued on-device with
 * a 30-minute freshness window (reopens inside it spend no
 * unit), the local spend estimate is capped at 20 units/day,
 * and any sign of exhaustion / trial expiry parks this circuit
 * until the next day. Whenever EnsembleData yields nothing —
 * parked, errored, or empty — the load falls through to the
 * existing keyless circuits (tikwm, then the Yahoo/Cobalt
 * backup) exactly as before. The corner chip says
 * 安定回線で表示中 while this circuit serves the feed.
 *
 * v3.10 (2026-11-28, user: "別の回路も設定して"): a second,
 * fully independent feed circuit (lib/tiktokAlt.ts) for when
 * tikwm's shared free quota runs dry — the 2026-11-27 outage
 * stopped the feed even for users who never opened the app,
 * because the 10k/day cap is shared by every free-tier caller
 * worldwide. The backup shares nothing with tikwm: discovery is
 * Yahoo! image search via the relay (each result blob carries
 * the video's canonical URL, real caption, duration and cover),
 * page URLs are resolved to media by Cobalt instances, and the
 * media bytes are played from a Blob URL (Cobalt tunnels answer
 * <video> loads with Content-Disposition: attachment, which
 * Chrome's media stack rejects — bisected). Switching is
 * automatic: a quota answer (or a total tikwm failure) flips
 * the feed to the backup, a chip in the corner says
 * 予備回線で表示中 while it is active, and a confirmed quota
 * parks tikwm for 30 minutes so reopening the app during an
 * outage goes straight to the backup instead of stalling on
 * the dead circuit first. tikwm also gained its apex host
 * (tikwm.com) as a third hedge leg — measured answering while
 * www returned 531 — but that is the same service, so it only
 * covers edge failures, not the quota.
 *
 * v3.4 (2026-11-27): the interest picker now offers the shared
 * 50 genres from lib/genres.ts — the same list as Instagram
 * (user: "ゲーム、IT・PC とかがない"), grouped with a filter box.
 * The ranker's title matcher uses the same shared keyword sets
 * (ttGenresOf). Picks persist as genre names; the storage format
 * is unchanged from the 12-genre era and every legacy name still
 * exists, so saved picks carry over untouched.
 *
 * v3.5 (2026-11-27, user: feed stuck on 読み込んでいます… with
 * prefs=ゲーム; "読み込みが長いのは耐えられない"): speed +
 * dead-upstream pass. Measured root cause of the hang: tikwm's
 * free tier was at its daily limit (code -1, "Free Api Limit:
 * 10000 request/1 day") AND slow-dripping ~30s per response
 * from every measured egress; the old retry chain (10s direct
 * ×2 + 15s relay per batch, up to 12 batches, no overall
 * deadline) multiplied that into minutes of spinner. Now:
 * hedged batches (relay copy joins at 3s or on direct failure,
 * first success wins; direct 6s / relay 7s), max 6 batches, a
 * hard pool deadline (10s), quota
 * answers from both paths stop the load at once with a clear
 * message, and the boot cache paints at any age
 * (stale-while-revalidate). Targets: first video within ~5s on
 * a healthy upstream; content, quota notice or error+retry
 * within ~12s worst case — never an open-ended spinner.
 *
 * The user asked for the real TikTok experience: open the app and
 * scroll through videos, no login. TikTok has NO official public
 * feed API, so the feed rides the free no-key tikwm.com API
 * (measured 2026-11-26):
 *   GET https://www.tikwm.com/api/feed/list?region=JP&count=10
 *   -> { code: 0, data: [ {video_id, title, cover, play, region,
 *      author, digg_count, ...} ] }, CORS is
 *   `Access-Control-Allow-Origin: *` and every call returns a
 *   fresh batch of trending videos, so "load more" = fetch again
 *   + dedupe by video_id.
 *
 * v3.1 — region + player controls (user requests, 2026-11-26):
 * the tikwm `region` parameter does NOT strictly filter (measured:
 * region=JP returned 13 items of which only 3 were JP — VN/QA/SA/
 * TW/NP/US/IT/PK/PH/BE made up the rest), so the feed filters
 * client-side on each item's own `region` field and keeps pulling
 * batches until enough matches are collected. The region defaults
 * to the device's location (timeZone, then language; JP fallback)
 * and can be switched in the feed's region selector (persisted).
 * The player gained a speed toggle (0.5/1/1.5/2x, carried across
 * slides) and a seekable progress bar (tap/drag, time labels).
 * The `play` field is a TikTok CDN mp4 (range GET measured 206
 * video/mp4 with no special headers) and plays in a plain <video>.
 * Direct fetch is the primary path; the Web OS relay is the
 * fallback (tikwm.com is on the relay allowlist).
 * The tikwm search endpoint is behind a Cloudflare challenge from
 * every egress we measured, so there is no keyword search — the
 * feed + the URL player below are what is honestly reachable.
 *
 * Playback design: vertical scroll-snap feed. Only the active slide
 * (and its neighbours) mount a <video>; everything else shows the
 * cover image, so scrolling stays light. Autoplay is muted (the
 * browser requires a gesture for sound); the speaker button — or
 * tapping the volume hint — unmutes. Tap toggles play/pause.
 * Comment/share counts are display-only: without a login there is
 * no way to act on them, and the UI says so.
 *
 * v3.2 — likes, taste, preferences and speed (user requests,
 * 2026-11-27): the heart is now a real toggle — it fills, the
 * count moves, the state persists on the device (never sent
 * anywhere; there is no login), and liked authors/hashtags plus a
 * first-launch genre picker steer the ranking of incoming
 * batches. The author line always renders (nickname-only and an
 * honest 投稿者不明 fallback included). Loading got faster:
 * batches are fetched in parallel waves of 3 with a 10s attempt
 * timeout (was serial, 25s), and the last feed is cached for an
 * instant repaint on reopen (6h TTL).
 *
 * The URL player tab is the previous app kept intact: paste a
 * video URL -> official embed player via oEmbed. Access paths
 * (fixed 2026-11-26): oEmbed goes through the native-TLS relay,
 * vm./vt. share links are resolved through the relay's redirect
 * chain, and the player iframe needs the `credentialless`
 * attribute because the shell's COEP: credentialless otherwise
 * blocks it (ERR_BLOCKED_BY_RESPONSE — measured).
 */

/* ------------------------------------------------------------------ */
/* Feed (tikwm)                                                        */
/* ------------------------------------------------------------------ */

interface FeedVideo {
  video_id: string;
  title: string;
  cover: string;
  play: string;
  duration: number;
  region?: string;
  images?: string[];
  digg_count?: number;
  comment_count?: number;
  share_count?: number;
  play_count?: number;
  is_ad?: boolean;
  author?: { unique_id?: string; nickname?: string; avatar?: string };
  music_info?: { title?: string; author?: string };
  /**
   * Backup-circuit items (v3.10): `play` holds a Cobalt tunnel
   * URL — NOT directly playable (the tunnel answers media loads
   * with Content-Disposition: attachment) — and FeedSlide turns
   * it into a Blob URL before playback. pageUrl is the
   * canonical TikTok page, used to re-resolve an expired
   * tunnel. Absent on regular tikwm items.
   *
   * v3.13: `direct: true` marks items whose `play` is already a
   * direct CDN mp4 (minted by the tiktokDl resolver when both
   * Cobalt instances failed at feed time). FeedSlide plays it
   * as-is and only escalates to the resolve chain if it errors.
   */
  alt?: { pageUrl: string; direct?: boolean };
  /**
   * v3.14: TikTok's own AIGC label says this video is
   * AI-generated. Only EnsembleData items ever carry this flag
   * (set in lib/tiktokEnsemble.ts from aweme_info.aigc_info);
   * the tikwm and backup-circuit payloads contain no AIGC label
   * data, so their items are never flagged — and never filtered.
   * Flagged items are dropped at serve time in runEnsembleRound.
   */
  ai_generated?: boolean;
}

const REGION_KEY = "webos.tiktok.region";
const RATE_KEY = "webos.tiktok.rate";

/* ------------------------------------------------------------------ */
/* Likes, taste and preferences (v3.2)                                 */
/*                                                                     */
/* Same local-only personalization as Instagram 2.2: likes never     */
/* leave the device (there is no login to send them to), but the     */
/* heart toggles, the count moves, the state persists, and liked     */
/* authors / hashtags steer the order of incoming batches. A         */
/* first-launch picker asks for favourite genres; the picks also     */
/* feed the ranking. Speed work in the same release: batches are     */
/* fetched in parallel waves instead of one-by-one, and the last     */
/* feed is cached so reopening paints instantly.                     */
/* ------------------------------------------------------------------ */

const TT_LIKES_KEY = "webos.tiktok.likes.v1";
const TT_PREFS_KEY = "webos.tiktok.prefs.v1";
const TT_CACHE_KEY = "webos.tiktok.feedcache.v1";
const TT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
/**
 * v3.21: how many cached items the boot paint shows. The paint
 * is a placeholder only (see the FeedView notes at the state
 * declarations): the first fresh batch of the session replaces
 * it wholesale, so a deep paint would just replay more of the
 * previous session before the replacement lands.
 */
const BOOT_PAINT_MAX = 4;

interface TtLikeRec {
  id: string;
  author: string;
  tags: string[];
  at: number;
}

interface TtPrefs {
  categories: string[];
  done: boolean;
}

/* The 50-genre list itself lives in lib/genres.ts, shared with
 * the Instagram app (user request 2026-11-27: both apps offer the
 * same 50 genres, ゲーム and IT・PC included). Picks are stored as
 * genre names — the same format as the 12-genre era, and every
 * legacy name still exists, so saved picks carry over untouched. */

function ttTagsOf(title: string): string[] {
  const tags: string[] = [];
  const re = /#([^\s#]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(title)) !== null) {
    const t = m[1].trim().toLowerCase();
    if (t && !tags.includes(t)) tags.push(t);
  }
  return tags.slice(0, 10);
}

function loadTtLikes(): TtLikeRec[] {
  try {
    const raw = JSON.parse(localStorage.getItem(TT_LIKES_KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (r): r is TtLikeRec =>
        !!r && typeof r === "object" && typeof (r as TtLikeRec).id === "string",
    );
  } catch {
    return [];
  }
}

function saveTtLikes(likes: TtLikeRec[]) {
  try {
    localStorage.setItem(TT_LIKES_KEY, JSON.stringify(likes.slice(0, 300)));
  } catch {
    /* storage full/blocked: likes just won't persist */
  }
}

function loadTtPrefs(): TtPrefs | null {
  try {
    const raw = localStorage.getItem(TT_PREFS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as TtPrefs;
    if (!p || !Array.isArray(p.categories)) return null;
    // Genre-list migration (50-genre era): drop names that no
    // longer exist. Every 12-era name still exists, so in practice
    // saved picks pass through unchanged.
    return {
      categories: migrateGenreNames(p.categories.filter((c) => typeof c === "string")),
      done: !!p.done,
    };
  } catch {
    return null;
  }
}

function saveTtPrefs(prefs: TtPrefs) {
  try {
    localStorage.setItem(TT_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

interface TtTaste {
  authors: Map<string, number>;
  tags: Map<string, number>;
}

function buildTtTaste(likes: TtLikeRec[]): TtTaste {
  const authors = new Map<string, number>();
  const tags = new Map<string, number>();
  for (const l of likes) {
    if (l.author) authors.set(l.author, (authors.get(l.author) ?? 0) + 1);
    for (const t of l.tags) tags.set(t, (tags.get(t) ?? 0) + 1);
  }
  return { authors, tags };
}

/** Topics a behavioural signal is recorded / scored under for a
 *  video (v3.20): the shared genre names its title matches, plus
 *  its hashtags — the same union FeedSlide records signals with. */
function ttTopicsOf(v: FeedVideo): string[] {
  return [...new Set([...ttGenresOf(v.title), ...ttTagsOf(v.title)])];
}

function scoreTtVideo(
  v: FeedVideo,
  taste: TtTaste,
  prefsCats: string[],
  sig?: FeedSignals,
): number {
  let s = 0;
  const author = (v.author?.unique_id ?? "").toLowerCase();
  if (author) s += 6 * Math.min(3, taste.authors.get(author) ?? 0);
  for (const t of ttTagsOf(v.title)) s += 3 * Math.min(2, taste.tags.get(t) ?? 0);
  if (prefsCats.length > 0) {
    const cats = ttGenresOf(v.title);
    for (const c of cats) if (prefsCats.includes(c)) s += 2;
  }
  // v3.20: viewing-behaviour signals (lib/feedAlgo) as one more
  // ingredient. feedSignalScore itself returns 0 until enough
  // events have accumulated, so cold-start ordering is unchanged.
  if (sig) s += feedSignalScore(sig, author, ttTopicsOf(v));
  return s;
}

/** Stable best-first ordering by taste score. */
function rankTtVideos(list: FeedVideo[], likes: TtLikeRec[], prefsCats: string[]): FeedVideo[] {
  // v3.20: behaviour signals can steer the order even when the
  // user has no likes and no genre picks yet, so they count as
  // a reason not to take the untouched-order shortcut.
  const sig = loadFeedSignals("tiktok");
  if (likes.length === 0 && prefsCats.length === 0 && !hasFeedSignals(sig)) return list;
  const taste = buildTtTaste(likes);
  return list
    .map((v, i) => ({ v, i, s: scoreTtVideo(v, taste, prefsCats, sig) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.v);
}

interface TtCache {
  region: string;
  at: number;
  videos: FeedVideo[];
}

function loadTtCache(region: string, allowStale = false): FeedVideo[] {
  try {
    const raw = localStorage.getItem(TT_CACHE_KEY);
    if (!raw) return [];
    const c = JSON.parse(raw) as TtCache;
    if (!c || c.region !== region || !Array.isArray(c.videos)) return [];
    // v3.5 stale-while-revalidate: the boot paint accepts a cache
    // of ANY age — reopening the app shows the last feed instantly
    // and the mount load appends fresh videos behind it, instead
    // of a cold spinner whenever the TTL had lapsed (or the
    // upstream is having a bad day).
    if (!allowStale && Date.now() - (c.at ?? 0) > TT_CACHE_TTL_MS) return [];
    return c.videos
      .filter(
        (v) => v && typeof v.video_id === "string" && typeof v.play === "string",
      )
      .map(sanitizeFeedVideo);
  } catch {
    return [];
  }
}

function saveTtCache(region: string, videos: FeedVideo[]) {
  try {
    const payload: TtCache = { region, at: Date.now(), videos: videos.slice(0, 30) };
    localStorage.setItem(TT_CACHE_KEY, JSON.stringify(payload));
  } catch {
    /* quota: the cache is a nicety, drop it silently */
  }
}

/* ------------------------------------------------------------------ */
/* Watched-video memory (v3.17)                                        */
/*                                                                     */
/* The seen set used to live only for the session, seeded from the   */
/* 30-item boot cache — so every new session, every new day and      */
/* every other device was served the same head of the same small     */
/* pool again (measured 2026-12-01 on the production build: two      */
/* fresh devices shared 24 of 30 served videos, and a third device   */
/* on the fallback circuit was served a list entirely contained in   */
/* the primary circuit's). Seen ids now persist on-device for a      */
/* week (capped), so rounds keep moving past what this device has    */
/* already been shown instead of circling the pool head.             */
/* ------------------------------------------------------------------ */

const TT_SEEN_KEY = "webos.tiktok.seen.v1";
const TT_SEEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const TT_SEEN_CAP = 500;

function loadTtSeen(): string[] {
  try {
    const raw = localStorage.getItem(TT_SEEN_KEY);
    if (!raw) return [];
    const s = JSON.parse(raw) as { at?: unknown; ids?: unknown };
    if (!s || typeof s.at !== "number" || Date.now() - s.at > TT_SEEN_TTL_MS) {
      return [];
    }
    return Array.isArray(s.ids)
      ? s.ids.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

function saveTtSeen(ids: string[]) {
  try {
    localStorage.setItem(
      TT_SEEN_KEY,
      JSON.stringify({ at: Date.now(), ids: ids.slice(-TT_SEEN_CAP) }),
    );
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* Free-tier daily cap bookkeeping (lib/rx). The watch-history      */
/* entries carry no timestamps, so the "already counted today"    */
/* set lives here as a day-scoped id list: a video id enters it   */
/* exactly when recordWatch fires for that video, which is what   */
/* keeps a re-activated slide (scroll back, loop, remount) from   */
/* counting twice in one day. Shared by the feed and the URL      */
/* player so both surfaces dedupe against the same set.          */
/* ------------------------------------------------------------------ */

const TT_COUNTED_KEY = "webos.tiktok.counted.v1";

function ttCountedToday(id: string): boolean {
  try {
    const raw = localStorage.getItem(TT_COUNTED_KEY);
    if (!raw) return false;
    const s = JSON.parse(raw) as { date?: unknown; ids?: unknown };
    if (!s || s.date !== localDateStr() || !Array.isArray(s.ids)) return false;
    return s.ids.includes(id);
  } catch {
    return false;
  }
}

function ttMarkCountedToday(id: string): void {
  try {
    const today = localDateStr();
    let ids: string[] = [];
    const raw = localStorage.getItem(TT_COUNTED_KEY);
    if (raw) {
      const s = JSON.parse(raw) as { date?: unknown; ids?: unknown };
      if (s && s.date === today && Array.isArray(s.ids)) {
        ids = s.ids.filter((x): x is string => typeof x === "string");
      }
    }
    if (!ids.includes(id)) ids.push(id);
    localStorage.setItem(TT_COUNTED_KEY, JSON.stringify({ date: today, ids }));
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* Backup circuit switch state (v3.10)                                 */
/*                                                                     */
/* A confirmed tikwm quota parks the main circuit for 30 minutes     */
/* (stored, so it survives remounts and app restarts): during an     */
/* outage every open would otherwise burn ~8s discovering the        */
/* quota again before the backup could start. Non-quota failures     */
/* do NOT park — they may be transient, so the next open retries     */
/* tikwm first and only the failing round hands over.                */
/* ------------------------------------------------------------------ */

const TT_DOWN_KEY = "webos.tiktok.tikwmDownUntil";

function tikwmParked(): boolean {
  try {
    return Date.now() < Number(localStorage.getItem(TT_DOWN_KEY) ?? 0);
  } catch {
    return false;
  }
}

function parkTikwm(ms: number) {
  try {
    localStorage.setItem(TT_DOWN_KEY, String(Date.now() + ms));
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* EnsembleData primary circuit state (v3.11)                          */
/*                                                                     */
/* The trial budget is 50 units/day for the whole account, and   */
/* the same token serves every device and both Web OS flavors,   */
/* so the client is deliberately frugal:                         */
/*   - search results are queued on-device (persisted) and a     */
/*     queue younger than ED_STATE_TTL_MS is served without an   */
/*     API call — reopening the app inside the window is free;   */
/*   - the local spend estimate is capped at ED_DAILY_CAP        */
/*     units/day, leaving headroom for other devices;            */
/*   - exhaustion / trial-expiry answers park the circuit until  */
/*     the next local midnight (persisted, like tikwm parking).  */
/* The persisted queue is region-scoped: FeedView remounts on a  */
/* region change, and a different region must not inherit the    */
/* old region's cursors (the unit counter does carry over).      */
/* ------------------------------------------------------------------ */

const TT_ED_DOWN_KEY = "webos.tiktok.edDownUntil";
const TT_ED_STATE_KEY = "webos.tiktok.edstate.v1";
const ED_DAILY_CAP = 20;
const ED_STATE_TTL_MS = 30 * 60 * 1000;

interface EdState {
  /** Local date (YYYY-MM-DD) the unit counter belongs to. */
  date: string;
  /** Last successful API fetch time (ms). */
  at: number;
  region: string;
  queue: FeedVideo[];
  cursors: Record<string, number | null>;
  kwIndex: number;
  /** Local estimate of units spent today. */
  units: number;
}

function localDateStr(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function edParked(): boolean {
  try {
    return Date.now() < Number(localStorage.getItem(TT_ED_DOWN_KEY) ?? 0);
  } catch {
    return false;
  }
}

function parkEdUntilTomorrow() {
  try {
    const t = new Date();
    t.setHours(24, 0, 0, 0);
    localStorage.setItem(TT_ED_DOWN_KEY, String(t.getTime()));
  } catch {
    /* ignore */
  }
}

function loadEdState(region: string): EdState {
  const fresh: EdState = {
    date: localDateStr(),
    at: 0,
    region,
    queue: [],
    cursors: {},
    // v3.17: start the keyword rotation at a random offset. Every
    // device used to start at keyword 0 every day, so the first
    // pages served were identical everywhere; a random start
    // spreads devices and days across the pool.
    kwIndex: Math.floor(Math.random() * 8),
    units: 0,
  };
  try {
    const raw = localStorage.getItem(TT_ED_STATE_KEY);
    if (!raw) return fresh;
    const s = JSON.parse(raw) as EdState;
    if (!s || typeof s !== "object") return fresh;
    // A new day resets the counter, the queue and the cursors.
    if (s.date !== fresh.date) return fresh;
    const units = typeof s.units === "number" ? s.units : 0;
    if (s.region !== region) return { ...fresh, units };
    return {
      date: fresh.date,
      at: typeof s.at === "number" ? s.at : 0,
      region,
      queue: (Array.isArray(s.queue) ? s.queue : [])
        .filter(
          (v) =>
            v &&
            typeof v.video_id === "string" &&
            typeof v.play === "string",
        )
        .map(sanitizeFeedVideo),
      cursors:
        s.cursors && typeof s.cursors === "object" ? s.cursors : {},
      kwIndex: typeof s.kwIndex === "number" ? s.kwIndex : 0,
      units,
    };
  } catch {
    return fresh;
  }
}

function saveEdState(s: EdState) {
  try {
    localStorage.setItem(
      TT_ED_STATE_KEY,
      JSON.stringify({ ...s, queue: s.queue.slice(0, 40) }),
    );
  } catch {
    /* quota: the queue is a nicety, drop it silently */
  }
}

/** Regions offered in the feed's selector (code -> Japanese label). */
const REGION_OPTIONS: { code: string; label: string }[] = [
  { code: "JP", label: t("日本") },
  { code: "US", label: t("アメリカ") },
  { code: "KR", label: t("韓国") },
  { code: "TW", label: t("台湾") },
  { code: "TH", label: t("タイ") },
  { code: "VN", label: t("ベトナム") },
  { code: "ID", label: t("インドネシア") },
  { code: "PH", label: t("フィリピン") },
  { code: "IN", label: t("インド") },
  { code: "GB", label: t("イギリス") },
  { code: "FR", label: t("フランス") },
  { code: "DE", label: t("ドイツ") },
  { code: "ES", label: t("スペイン") },
  { code: "IT", label: t("イタリア") },
  { code: "TR", label: t("トルコ") },
  { code: "BR", label: t("ブラジル") },
  { code: "MX", label: t("メキシコ") },
  { code: "CA", label: t("カナダ") },
  { code: "AU", label: t("オーストラリア") },
  { code: "RU", label: t("ロシア") },
];

const TZ_REGION: Record<string, string> = {
  "Asia/Tokyo": "JP",
  "Asia/Seoul": "KR",
  "Asia/Taipei": "TW",
  "Asia/Bangkok": "TH",
  "Asia/Jakarta": "ID",
  "Asia/Manila": "PH",
  "Asia/Ho_Chi_Minh": "VN",
  "Asia/Kuala_Lumpur": "MY",
  "Asia/Singapore": "SG",
  "Asia/Kolkata": "IN",
  "Asia/Dubai": "AE",
  "America/New_York": "US",
  "America/Chicago": "US",
  "America/Denver": "US",
  "America/Los_Angeles": "US",
  "America/Toronto": "CA",
  "America/Mexico_City": "MX",
  "America/Sao_Paulo": "BR",
  "America/Bogota": "CO",
  "America/Santiago": "CL",
  "America/Argentina/Buenos_Aires": "AR",
  "America/Lima": "PE",
  "Europe/London": "GB",
  "Europe/Paris": "FR",
  "Europe/Berlin": "DE",
  "Europe/Madrid": "ES",
  "Europe/Rome": "IT",
  "Europe/Moscow": "RU",
  "Europe/Istanbul": "TR",
  "Europe/Warsaw": "PL",
  "Europe/Amsterdam": "NL",
  "Australia/Sydney": "AU",
  "Pacific/Auckland": "NZ",
};

const LANG_REGION: Record<string, string> = {
  ja: "JP",
  ko: "KR",
  th: "TH",
  vi: "VN",
  id: "ID",
  ms: "MY",
  hi: "IN",
  ar: "AE",
  pt: "BR",
  fr: "FR",
  de: "DE",
  it: "IT",
  ru: "RU",
  tr: "TR",
  en: "US",
};

/**
 * Best-effort region from the device itself: timeZone first (the
 * strongest location signal available without a permission prompt),
 * then the UI language. JP is the fallback — the user is in Japan,
 * and a wrong guess is one tap away in the selector.
 */
function detectRegion(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TZ_REGION[tz]) return TZ_REGION[tz];
  } catch {
    /* fall through to language */
  }
  try {
    const lang = navigator.language || "";
    if (lang.toLowerCase().startsWith("zh")) return "TW";
    const byLang = LANG_REGION[lang] ?? LANG_REGION[lang.split("-")[0]];
    if (byLang) return byLang;
    const suffix = lang.split("-")[1];
    if (suffix && /^[A-Za-z]{2}$/.test(suffix)) return suffix.toUpperCase();
  } catch {
    /* fall through to default */
  }
  return "JP";
}

function initialRegion(): string {
  try {
    const saved = localStorage.getItem(REGION_KEY);
    if (saved && /^[A-Z]{2}$/.test(saved)) return saved;
  } catch {
    /* ignore */
  }
  return detectRegion();
}

function feedUrl(region: string): string {
  return `https://www.tikwm.com/api/feed/list?region=${encodeURIComponent(region)}&count=10`;
}

/** Apex host of the same tikwm service (v3.10 hedge leg). */
function feedUrlApex(region: string): string {
  return `https://tikwm.com/api/feed/list?region=${encodeURIComponent(region)}&count=10`;
}

/**
 * tikwm sometimes returns text fields as numeric-keyed OBJECTS
 * instead of strings (measured on the live feed 2026-11-28:
 * music_info.title = {"9":1969775477} on JP item 7709728953648303367,
 * music_info.author = {"9":1361077089,"14":1701607777} on JP item
 * 7712825770753887506). FeedSlide renders music_info.title / title /
 * author names directly as React children, so such an object throws
 * Minified React error #31 ("Objects are not valid as a React child
 * (found: object with keys {9})") and crashes the whole app — the
 * exact error the user hit on-device. Coerce every rendered text
 * field to a real string at the data boundary (fresh parses AND the
 * on-device feed cache, which may already hold a poisoned item) so
 * untrusted API data can never reach React as an object.
 */
function asText(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

function sanitizeFeedVideo(v: FeedVideo): FeedVideo {
  const a =
    v.author && typeof v.author === "object" ? v.author : undefined;
  const m =
    v.music_info && typeof v.music_info === "object"
      ? v.music_info
      : undefined;
  return {
    ...v,
    title: asText(v.title) ?? "",
    author: a
      ? {
          unique_id: asText(a.unique_id),
          nickname: asText(a.nickname),
          avatar: asText(a.avatar),
        }
      : undefined,
    music_info: m
      ? { title: asText(m.title), author: asText(m.author) }
      : undefined,
  };
}

function parseFeedJson(text: string): FeedVideo[] {
  const j = JSON.parse(text) as { code?: number; msg?: string; data?: unknown };
  if (j.code !== 0) {
    const err = new Error(
      `feed code ${j.code}${j.msg ? `: ${j.msg}` : ""}`,
    ) as Error & { quota?: boolean };
    // The free tier's daily cap (measured 2026-11-27:
    // "Free Api Limit: 10000 request/1 day", code -1) is fatal
    // for the whole load, not per-batch retry fodder.
    if (j.msg && /limit/i.test(j.msg)) err.quota = true;
    throw err;
  }
  const raw = Array.isArray(j.data)
    ? j.data
    : (j.data as { videos?: unknown })?.videos;
  if (!Array.isArray(raw)) throw new Error("feed shape");
  return raw.filter(
    (v): v is FeedVideo =>
      !!v &&
      typeof v === "object" &&
      typeof (v as FeedVideo).video_id === "string" &&
      typeof (v as FeedVideo).play === "string" &&
      typeof (v as FeedVideo).cover === "string" &&
      !(v as FeedVideo).is_ad &&
      // Photo-mode posts carry an `images` array and their `play`
      // URL is the soundtrack (an audio file), not a video — in a
      // <video> feed they can never show a picture, so leave them
      // out (measured: mime_type=audio_mpeg, readyState stuck 0).
      !(
        Array.isArray((v as FeedVideo).images) &&
        ((v as FeedVideo).images?.length ?? 0) > 0
      ),
  ).map(sanitizeFeedVideo);
}

/**
 * One feed batch, hedged (v3.5; three legs since v3.10). The
 * direct fetch starts at once; the apex-host copy joins at
 * 1.5s and the relay copy at 3s (or as soon as both direct
 * legs have failed) — first success wins. Leg timeouts were
 * deliberately tight (direct 6s, relay 7s, batch settled by
 * ~10s worst case) until v3.18: on 2026-12-01 tikwm measured
 * 16–18s end-to-end (server-side processing alone 5–6s), so
 * every leg was aborted before the answer arrived and the
 * whole circuit read as dead while the upstream was merely
 * slow. Legs now get 20s and the batch cap is 24s; first
 * success still wins, so a healthy upstream is as fast as
 * before, and the pool deadline in loadMore still bounds
 * the visible wait before the backup circuit takes over.
 * The pre-3.5 chain (10s
 * direct ×2 retries + 15s relay, up to 12 batches) turned a
 * sick upstream into minutes of "読み込んでいます…": on
 * 2026-11-27 tikwm's free tier sat at its daily limit AND
 * slow-dripped (~30s per response from every measured egress),
 * and the retry multiplication hid that behind an endless
 * spinner (user's real-device report, prefs=ゲーム — the genre
 * only ranks, it never gated this). A quota answer from ALL
 * legs is fatal for the load: fetchFeedBatch rejects with a
 * quota-marked error and the pool stops at once (since v3.10
 * the pool then hands over to the backup circuit instead of
 * giving up — see loadMore).
 */
async function fetchFeedBatch(region: string): Promise<FeedVideo[]> {
  const url = feedUrl(region);
  const isQuota = (e: unknown) =>
    (e as { quota?: boolean } | null)?.quota === true;
  return new Promise<FeedVideo[]>((resolve, reject) => {
    let settled = false;
    // v3.10: three legs race — direct www, direct apex
    // (tikwm.com: same service, different edge — measured
    // answering while www returned 531), and the relay copy of
    // www. The batch fails only when ALL legs have failed, and
    // it counts as quota only when every leg said quota.
    const LEGS = 3;
    const errs: unknown[] = [];
    let failedLegs = 0;
    let relayStarted = false;
    const timers: number[] = [];
    // Hard cap: the batch settles within 24s no matter what —
    // waiting for every leg would otherwise leave the batch
    // pending forever when an abort never lands (proxy stall).
    // (10s until v3.18 — see the header note: a slow-dripping
    // but alive tikwm needs the longer leash.)
    const capTimer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      const first = errs.find((e) => e instanceof Error);
      reject(first instanceof Error ? first : new Error("feed timeout"));
    }, 24000);
    const win = (v: FeedVideo[]) => {
      if (settled) return;
      settled = true;
      timers.forEach((t) => window.clearTimeout(t));
      window.clearTimeout(capTimer);
      resolve(v);
    };
    const startRelay = () => {
      if (relayStarted || settled) return;
      relayStarted = true;
      relayFetch(url, { timeoutMs: 20000 })
        .then((r) => {
          if (r.status !== 200) throw new Error(`feed relay ${r.status}`);
          return parseFeedJson(r.bodyText);
        })
        .then(win, legFail);
    };
    const legFail = (e: unknown) => {
      if (settled) return;
      errs.push(e);
      failedLegs++;
      // Both direct legs dead: don't wait out the relay hedge.
      if (failedLegs === 2) startRelay();
      if (failedLegs < LEGS) return;
      settled = true;
      window.clearTimeout(capTimer);
      if (errs.every(isQuota)) {
        const err = new Error("feed quota") as Error & { quota?: boolean };
        err.quota = true;
        reject(err);
      } else {
        const first = errs.find((x) => x instanceof Error);
        reject(first instanceof Error ? first : new Error("feed failed"));
      }
    };
    const directLeg = (legUrl: string) => {
      (async () => {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 20000);
        try {
          const res = await fetch(legUrl, { signal: ctl.signal });
          if (!res.ok) throw new Error(`feed ${res.status}`);
          return parseFeedJson(await res.text());
        } finally {
          clearTimeout(timer);
        }
      })().then(win, legFail);
    };
    directLeg(url);
    timers.push(window.setTimeout(() => directLeg(feedUrlApex(region)), 1500));
    timers.push(window.setTimeout(startRelay, 3000));
  });
}

const compact = new Intl.NumberFormat("ja-JP", { notation: "compact" });
function fmtCount(n?: number): string {
  return typeof n === "number" && n > 0 ? compact.format(n) : "0";
}

function fmtBytes(b: number): string {
  if (b >= 1048576) return `${(b / 1048576).toFixed(1)}MB`;
  return `${Math.max(1, Math.round(b / 1024))}KB`;
}
function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** User-facing reason for a failed backup-circuit Blob leg. */
function blobFailReason(e: unknown): string {
  if (e instanceof TtBlobError) {
    if (e.reason === "http") {
      // Raw HTTP detail is developer-mode only; the default UI gets
      // the plain "could not load" reason below.
      if (!isDevMode()) return t("再生用データを取得できませんでした");
      return t("取得先がエラーを返しました（HTTP {status}）", {
        status: String(e.status ?? "?"),
      });
    }
    if (e.reason === "stall") return t("ダウンロードが止まってしまいました");
    if (e.reason === "timeout") return t("時間がかかりすぎました");
  }
  return t("再生用データを取得できませんでした");
}

function FeedSlide({
  video,
  active,
  neighbour,
  muted,
  onToggleMute,
  rate,
  onCycleRate,
  onSetRate,
  liked,
  onToggleLike,
  loopOn,
  saved,
  onToggleSave,
  following,
  onToggleFollow,
  onMuteAuthor,
  offlineState,
  onDownload,
}: {
  video: FeedVideo;
  active: boolean;
  neighbour: boolean;
  muted: boolean;
  onToggleMute: () => void;
  rate: number;
  onCycleRate: () => void;
  onSetRate: (r: number) => void;
  liked: boolean;
  onToggleLike: () => void;
  loopOn: boolean;
  saved: boolean;
  onToggleSave: () => void;
  following: boolean;
  onToggleFollow: () => void;
  onMuteAuthor: () => void;
  offlineState: "none" | "busy" | "saved";
  onDownload: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);
  const [scrubbingUi, setScrubbingUi] = useState(false);
  /** v3.24: tap detection for play/pause (see the section's
   *  pointer handlers) — pointerdown position/time, judged on
   *  pointerup so a scroll release never counts as a tap. */
  const tapRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const [paused, setPaused] = useState(false);
  const [failed, setFailed] = useState(false);
  const [rateOpen, setRateOpen] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);
  const showVideo = active || neighbour;

  // Backup-circuit playback (v3.10, reworked v3.13). Two ways
  // to a playable src:
  //   direct — the tiktokDl resolver (lib/tiktokDl.ts) mints a
  //     direct TikTok CDN mp4 for the page; the element streams
  //     it, so playback starts after the first chunks at any
  //     file size. Items the feed round already minted this
  //     way (alt.direct) start here with no resolve at all.
  //   blob — the v3.10 path: `play` is a Cobalt tunnel URL,
  //     which a <video> cannot load directly (the tunnel
  //     answers media loads with Content-Disposition:
  //     attachment, rejected by Chrome's media stack), so the
  //     bytes are fetched as a Blob and the element plays the
  //     object URL. A failed attempt drops the cached blob and
  //     re-resolves a fresh tunnel, so an expired tunnel
  //     self-heals.
  // The direct resolver is slow (measured 5–16 s), so after
  // 6 s the Blob leg starts in parallel and the first src to
  // arrive wins. If every leg fails, the slide shows WHY
  // (HTTP error / stall / timeout) plus retry and next-video
  // actions instead of a dead poster — the pre-3.13 behaviour
  // (poster + tiny retry text) is what the user reported as
  // "サムネイルは出るのに再生できない".
  const author = video.author?.unique_id ?? "";
  const watchUrl = author
    ? `https://www.tiktok.com/@${author}/video/${video.video_id}`
    : `https://www.tiktok.com/video/${video.video_id}`;
  const altPageUrl = video.alt?.pageUrl;
  const altDirect = video.alt?.direct === true;
  // v3.19: regular feed items (the Ensemble circuit) play their
  // direct CDN URL as-is, but when that path fails OR stalls on
  // the device's network the slide now escalates into the same
  // resolve chain the backup circuit uses, keyed by the item's
  // canonical watch URL. `resolverUrl` is the URL the chain runs
  // for: the backup circuit's page URL from the start, the watch
  // URL once a regular item has escalated.
  const [escalated, setEscalated] = useState(false);
  const resolverUrl = altPageUrl ?? (escalated ? watchUrl : undefined);
  const [playSrc, setPlaySrc] = useState<string | null>(() =>
    altDirect ? video.play : null,
  );
  const [srcKind, setSrcKind] = useState<"direct" | "blob" | null>(() =>
    altDirect ? "direct" : null,
  );
  const [attempt, setAttempt] = useState(0);
  const [failReason, setFailReason] = useState<string | null>(null);
  const directDeadRef = useRef(false);
  /** The resolver's second CDN source, tried before escalating
   *  to the Blob leg when the first direct src errors. */
  const directAltRef = useRef<string | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const tunnelRef = useRef(video.play);
  useEffect(() => {
    tunnelRef.current = video.play;
  }, [video.play]);

  // Behavioural watch signals (v3.20, lib/feedAlgo): while this
  // slide is the active one, remember the FURTHEST playback
  // position reached (loop playback wraps currentTime back to
  // 0, so a plain last-value read would under-report a looped
  // video — the maximum is what counts). When the slide stops
  // being active, or unmounts, that maximum is turned into
  // exactly one signal. The author/topics are mirrored into a
  // ref on every render so the unmount flush — whose closure
  // would otherwise be the first render's — still describes
  // this video.
  const watchMaxRef = useRef(0);
  const watchStartRef = useRef<number | null>(null);
  const watchPlayedRef = useRef(false);
  const watchSentRef = useRef(false);
  const watchMetaRef = useRef<{ author: string; topics: string[] }>({
    author: "",
    topics: [],
  });
  useEffect(() => {
    watchMetaRef.current = {
      author: (video.author?.unique_id ?? "").toLowerCase(),
      topics: ttTopicsOf(video),
    };
  });
  const flushWatchSignal = useCallback(() => {
    if (watchSentRef.current) return;
    const startedAt = watchStartRef.current;
    // Never became active: nothing to judge.
    if (startedAt == null) return;
    // Never actually played (a slide stuck loading / errored
    // says nothing about taste, so it must not be recorded as
    // a skip). Reset the clock instead of consuming the one
    // shot, so a later activation that does play is judged on
    // its own stay.
    if (!watchPlayedRef.current) {
      watchStartRef.current = null;
      return;
    }
    watchSentRef.current = true;
    // Anonymous activity analytics: one video_view per slide that
    // actually played (skip/unplayed slides are not counted).
    trackVideoView("tiktok");
    const ratio = watchMaxRef.current;
    const dwellSec = (Date.now() - startedAt) / 1000;
    const { author: a, topics } = watchMetaRef.current;
    if (ratio >= 0.9) {
      recordFeedSignal("tiktok", { kind: "complete", author: a, topics });
    } else if (ratio >= 0.5) {
      recordFeedSignal("tiktok", { kind: "long", author: a, topics });
    } else if (ratio >= 0.2) {
      recordFeedSignal("tiktok", { kind: "some", author: a, topics });
    } else if (dwellSec < 3) {
      // feedAlgo's own definition of a skip: <20% AND a short
      // stay. A longer sub-20% stay (long video, brief look)
      // is neither a skip nor "some" — record nothing.
      recordFeedSignal("tiktok", { kind: "skip", author: a, topics });
    }
  }, []);
  useEffect(() => {
    if (active) {
      if (watchStartRef.current == null && !watchSentRef.current) {
        watchStartRef.current = Date.now();
      }
    } else {
      flushWatchSignal();
    }
  }, [active, flushWatchSignal]);
  useEffect(() => () => flushWatchSignal(), [flushWatchSignal]);
  useEffect(() => {
    if (!resolverUrl || !showVideo || playSrc) return;
    let cancelled = false;
    let settled = false;
    const win = (url: string, kind: "direct" | "blob") => {
      if (cancelled || settled) return;
      settled = true;
      setSrcKind(kind);
      setPlaySrc(url);
    };
    (async () => {
      const blobLeg = async (): Promise<string> => {
        // Escalated regular item (v3.19): tunnelRef still holds
        // the item's direct CDN URL, which is exactly the URL
        // that just failed or stalled on this device — do not
        // spend a stall-timeout re-fetching it as a pseudo
        // tunnel; resolve a fresh tunnel first.
        if (!altPageUrl) {
          tunnelRef.current = await resolveTtTunnel(resolverUrl);
          return await getTtBlobUrl(video.video_id, tunnelRef.current);
        }
        try {
          return await getTtBlobUrl(video.video_id, tunnelRef.current);
        } catch {
          tunnelRef.current = await resolveTtTunnel(resolverUrl);
          return await getTtBlobUrl(video.video_id, tunnelRef.current);
        }
      };
      let blobPromise: Promise<string> | null = null;
      const startBlob = () => {
        if (!blobPromise) {
          blobPromise = blobLeg();
          blobPromise.then(
            (u) => win(u, "blob"),
            () => {},
          );
        }
        return blobPromise;
      };
      if (!directDeadRef.current) {
        const hedge = window.setTimeout(() => void startBlob(), 6000);
        try {
          const media = await resolveTtDirect(resolverUrl);
          window.clearTimeout(hedge);
          directAltRef.current = media.fallback ?? null;
          win(media.play, "direct");
          return;
        } catch {
          /* direct leg failed — the Blob leg takes over */
        }
        window.clearTimeout(hedge);
      }
      try {
        await startBlob();
      } catch (e) {
        if (!cancelled && !settled) {
          settled = true;
          setFailReason(blobFailReason(e));
          setFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [resolverUrl, showVideo, playSrc, attempt, video.video_id]);

  const goNext = useCallback(() => {
    const next = sectionRef.current
      ?.nextElementSibling as HTMLElement | null;
    if (next) next.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  // Seek: jump the active video to the tapped/dragged position.
  // The track swallows its own pointer stream (touch-action: none
  // + pointer capture), so a drag on the bar never turns into a
  // feed scroll — the scroll-snap container only sees gestures
  // that start elsewhere.
  const seekFromClientX = useCallback((clientX: number) => {
    const track = trackRef.current;
    const el = videoRef.current;
    if (!track || !el || !(el.duration > 0)) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(
      1,
      Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)),
    );
    el.currentTime = ratio * el.duration;
    setCur(el.currentTime);
  }, []);

  // Keyboard operation for the seek slider (audit 2026-11-27):
  // arrows seek ±5s, Home/End jump, Space toggles play/pause —
  // the bar used to be pointer-only despite role="slider".
  const seekBy = useCallback((delta: number) => {
    const el = videoRef.current;
    if (!el || !(el.duration > 0)) return;
    el.currentTime = Math.min(el.duration, Math.max(0, el.currentTime + delta));
    setCur(el.currentTime);
  }, []);
  const seekTo = useCallback((t: number) => {
    const el = videoRef.current;
    if (!el || !(el.duration > 0)) return;
    el.currentTime = Math.min(el.duration, Math.max(0, t));
    setCur(el.currentTime);
  }, []);
  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
      setPaused(false);
    } else {
      el.pause();
      setPaused(true);
    }
  }, []);

  const retryLoad = useCallback(() => {
    setFailed(false);
    setFailReason(null);
    if (resolverUrl) {
      // Backup circuit: discard the (possibly expired) blob
      // and re-run the whole resolve chain (direct + Blob).
      dropTtBlob(video.video_id);
      directDeadRef.current = false;
      directAltRef.current = null;
      setPlaySrc(null);
      setSrcKind(null);
      setAttempt((a) => a + 1);
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    try {
      el.load();
      if (active) void el.play().catch(() => {});
    } catch {
      /* element gone — state reset is enough */
    }
  }, [active, resolverUrl, video.video_id]);

  // Play only while active; keep the muted property in sync (React
  // does not reliably reflect the muted attribute). A slide whose
  // media errored (a timeout is enough — the CDN path is flaky)
  // retries its load when it becomes active again instead of
  // staying dead for the whole session (measured in verification).
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = muted;
    // Keep the chosen speed on this element (a fresh mount or a
    // slide change must not silently fall back to 1x).
    el.playbackRate = rate;
    if (active && failed) {
      retryLoad();
      return;
    }
    if (active && !paused) {
      void el.play().catch(() => {
        /* autoplay refusal: the poster + tap-to-play remain */
      });
    } else {
      el.pause();
    }
  }, [active, muted, paused, showVideo, failed, retryLoad, rate]);

  // Stall watchdog (v3.19): a direct CDN media request can hang
  // on some networks — it neither completes nor errors, so
  // onError never fires and the slide used to sit black at
  // 0:00 / 0:00 forever with no failure UI (measured on the
  // user's device 2026-12-02, and reproduced by hanging the CDN
  // requests in a test browser: readyState stays 0, duration
  // never arrives). If the active slide's element still has no
  // metadata/data after the grace period, take the same way out
  // as a hard error: a resolver-minted direct src drops to its
  // alternate source / the Blob leg, and a regular feed item
  // escalates into the resolve chain.
  useEffect(() => {
    if (!active || !showVideo || failed) return;
    const timer = window.setTimeout(() => {
      const el = videoRef.current;
      if (!el) return;
      if (el.readyState >= 2 || el.currentTime > 0 || el.error) return;
      if (resolverUrl && srcKind === "direct" && playSrc) {
        const alt = directAltRef.current;
        if (alt && alt !== playSrc) {
          directAltRef.current = null;
          setPlaySrc(alt);
          return;
        }
        directDeadRef.current = true;
        setPlaySrc(null);
        setSrcKind(null);
        setAttempt((a) => a + 1);
        return;
      }
      if (!resolverUrl) {
        setEscalated(true);
      }
      // resolverUrl set but playSrc not yet: the resolve chain
      // is still working and reports its own failure — the
      // watchdog leaves it alone.
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [active, showVideo, failed, resolverUrl, srcKind, playSrc, attempt, video.video_id]);

  useEffect(() => {
    if (!active) setPaused(false);
  }, [active]);

  return (
    <section
      ref={sectionRef}
      className="relative h-full w-full shrink-0 snap-start snap-always overflow-hidden bg-black"
      aria-label={video.title}
      onPointerDown={(e) => {
        if (e.button === 0 && e.isPrimary) {
          tapRef.current = { x: e.clientX, y: e.clientY, t: performance.now() };
        }
      }}
      onPointerUp={(e) => {
        const s = tapRef.current;
        tapRef.current = null;
        if (!s || !e.isPrimary || !active) return;
        if (performance.now() - s.t > 500) return;
        if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) return;
        // Interactive children (rail buttons, links, the seek
        // slider) own their taps.
        if (
          (e.target as HTMLElement).closest(
            "button, a, [role='slider'], select, input, textarea",
          )
        )
          return;
        togglePlay();
      }}
      onPointerCancel={() => {
        tapRef.current = null;
      }}
    >
      {showVideo ? (
        <video
          ref={(el) => {
            videoRef.current = el;
            // React's video typing has no referrerPolicy prop; set
            // it as an attribute (TikTok CDN signed URLs are happiest
            // with no Referer — measured via curl).
            if (el) el.setAttribute("referrerpolicy", "no-referrer");
          }}
          className="absolute inset-0 h-full w-full object-contain"
          src={resolverUrl ? (playSrc ?? undefined) : video.play}
          poster={video.cover}
          loop={loopOn}
          playsInline
          muted={muted}
          preload={active ? "auto" : "metadata"}
          onError={() => {
            // v3.13: a direct CDN src that errors first tries
            // the resolver's other CDN source; if none is left
            // it escalates to the Blob leg instead of dying on
            // the spot. The direct leg is marked dead so the
            // chain does not loop back to the same URL.
            if (resolverUrl && srcKind === "direct" && playSrc) {
              const alt = directAltRef.current;
              if (alt && alt !== playSrc) {
                directAltRef.current = null;
                setPlaySrc(alt);
                return;
              }
              directDeadRef.current = true;
              setPlaySrc(null);
              setSrcKind(null);
              setAttempt((a) => a + 1);
              return;
            }
            // v3.19: a regular feed item whose direct CDN src
            // errored escalates into the resolve chain (keyed by
            // the watch URL) instead of dying on the spot — the
            // chain's own failure still lands on the failed
            // state below, now with a measured reason.
            if (!altPageUrl && !escalated) {
              setEscalated(true);
              return;
            }
            setFailed(true);
          }}
          onCanPlay={(e) => {
            setFailed(false);
            // Re-assert the speed: some browsers reset
            // playbackRate when a new source starts playing.
            e.currentTarget.playbackRate = rate;
            // v3.19: a src that arrives through the resolve
            // chain (first resolve, alternate-source swap, or a
            // stall/error escalation) lands on an element whose
            // earlier play() request was aborted by the src
            // change itself, and no effect re-issues play() —
            // the slide sat loaded (readyState 4) but paused
            // forever. Re-assert playback for the active slide
            // the user has not paused.
            if (active && !paused) {
              void e.currentTarget.play().catch(() => {});
            }
          }}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            el.playbackRate = rate;
            if (el.duration > 0) setDur(el.duration);
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            setCur(el.currentTime);
            if (el.duration > 0) setDur(el.duration);
            // v3.20: track the furthest point reached for the
            // watch signal (see flushWatchSignal). currentTime
            // alone would wrap to 0 on every loop.
            if (el.currentTime > 0) watchPlayedRef.current = true;
            if (el.duration > 0) {
              const ratio = el.currentTime / el.duration;
              if (ratio > watchMaxRef.current) watchMaxRef.current = ratio;
            }
          }}
          onEnded={() => {
            // v3.20: a non-looping playthrough reached the end
            // even if the last timeupdate landed just short.
            watchPlayedRef.current = true;
            watchMaxRef.current = 1;
          }}
        />
      ) : (
        <img
          src={video.cover}
          alt=""
          className="absolute inset-0 h-full w-full object-contain"
          loading="lazy"
          referrerPolicy="no-referrer"
          draggable={false}
        />
      )}

      {/* paused indicator */}
      {active && paused && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/50 text-3xl text-white">
            <LucideGlyph name="play" size={30} color="#ffffff" />
          </span>
        </div>
      )}

      {/* backup circuit still resolving / downloading: say so,
          instead of leaving a silent frozen poster (v3.13) */}
      {active && resolverUrl && !playSrc && !failed && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2">
          <span className="h-10 w-10 animate-spin rounded-full border-2 border-white/30 border-t-white" />
          <span className="text-xs text-white/80">{t("動画を読み込んでいます…")}</span>
        </div>
      )}

      {/* playback failure: the video stays mounted so it can
          recover — tap to reload it, skip to the next video,
          or open the official page. Backup-circuit failures
          carry the measured reason (v3.13). */}
      {failed && (
        <div className="absolute inset-x-0 top-16 mx-auto w-fit max-w-[85%] rounded-lg bg-black/70 px-3 py-2 text-center text-xs text-slate-200">
          {t("読み込みに失敗しました")}
          {failReason && (
            <span className="mt-0.5 block text-[11px] text-slate-600 dark:text-slate-300">
              {failReason}
            </span>
          )}
          <button
            type="button"
            onClick={retryLoad}
            className="ml-2 font-semibold text-sky-400 underline"
          >
            {t("再試行")}</button>
          <button
            type="button"
            onClick={goNext}
            className="ml-2 font-semibold text-sky-400 underline"
          >
            {t("次の動画へ")}</button>
          <a
            className="ml-2 text-sky-400 underline"
            href={watchUrl}
            target="_blank"
            rel="noreferrer"
          >
            {t("TikTokで開く")}</a>
        </div>
      )}

      {/* right rail: the like button really toggles (v3.2, local
          only — no login exists to send it to); the other counts
          stay display-only */}
      <div className="absolute right-2 bottom-24 flex flex-col items-center gap-2 text-white">
        {video.author?.avatar ? (
          <img
            src={video.author.avatar}
            alt=""
            className="h-11 w-11 rounded-full border-2 border-white/80 object-cover"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-700 text-lg">
            <LucideGlyph name="music" size={18} color="#ffffff" />
          </span>
        )}
        {author && (
          <button
            type="button"
            onClick={onToggleFollow}
            aria-pressed={following}
            aria-label={following ? t("フォローをやめる") : t("フォロー（この端末）")}
            className="-mt-8 flex h-9 w-9 items-center justify-center"
          >
            <span
              className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold text-white ${following ? "bg-emerald-500" : "bg-rose-500"}`}
            >
              {following ? <LucideGlyph name="check" size={11} color="#ffffff" /> : <LucideGlyph name="plus" size={11} color="#ffffff" />}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleLike}
          aria-pressed={liked}
          aria-label={liked ? t("いいねを取り消す") : t("いいね")}
          className="flex flex-col items-center p-2 text-[11px] font-semibold drop-shadow transition active:scale-90"
        >
          <svg
            viewBox="0 0 24 24"
            className={`h-8 w-8 ${liked ? "fill-rose-500 text-rose-500" : "fill-white text-white"}`}
            aria-hidden="true"
          >
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
          </svg>
          {fmtCount((video.digg_count ?? 0) + (liked ? 1 : 0))}
        </button>
        <span className="flex flex-col items-center text-[11px] font-semibold drop-shadow">
          <LucideGlyph name="messages-square" size={24} />
          {fmtCount(video.comment_count)}
        </span>
        <button
          type="button"
          onClick={onToggleSave}
          aria-pressed={saved}
          aria-label={saved ? t("保存を取り消す") : t("保存する")}
          className="flex flex-col items-center p-2 text-[11px] font-semibold drop-shadow transition active:scale-90"
        >
          <span className={saved ? "" : "opacity-90"}><LucideGlyph name="save" size={24} color={saved ? "#f59e0b" : "#ffffff"} /></span>
          {saved ? t("保存済み") : t("保存")}
        </button>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard
              ?.writeText(`${video.title}\n${watchUrl}`)
              .catch(() => {});
          }}
          aria-label={t("共有テキストをコピー")}
          className="flex flex-col items-center p-2 text-[11px] font-semibold drop-shadow transition active:scale-90"
        >
          <LucideGlyph name="share-2" size={24} />
          {fmtCount(video.share_count)}
        </button>
        <span className="flex flex-col items-center text-[11px] font-semibold drop-shadow">
          <LucideGlyph name="play" size={24} />
          {fmtCount(video.play_count)}
        </span>
        <button
          type="button"
          onClick={onToggleMute}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-xl"
          aria-label={muted ? t("音を出す") : t("ミュートする")}
          title={muted ? t("音を出す") : t("ミュートする")}
        >
          {muted ? <LucideGlyph name="volume-x" size={20} /> : <LucideGlyph name="volume-2" size={20} />}
        </button>
        <div className="relative">
          <button
            type="button"
            onClick={() => setRateOpen((o) => !o)}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-[13px] font-bold text-white"
            aria-label={t("再生速度を調整する")}
            title={t("再生速度（タップで調整パネル）")}
          >
            {rate}×
          </button>
          {rateOpen && (
            <div className="absolute top-0 right-full mr-2 w-52 rounded-xl bg-black/80 p-3 text-white backdrop-blur">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs">{t("再生速度")}</span>
                <span className="text-sm font-bold tabular-nums">{rate.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.25}
                max={3}
                step={0.05}
                value={rate}
                onChange={(e) => onSetRate(Number(e.target.value))}
                aria-label={t("再生速度")}
                className="w-full accent-rose-500"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[0.5, 1, 1.25, 1.5, 2].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onSetRate(r)}
                    className={`rounded-full px-2.5 py-1 text-[11px] ${
                      rate === r ? "bg-white font-bold text-black" : "bg-white/20 text-white"
                    }`}
                  >
                    {r}×
                  </button>
                ))}
                <button
                  type="button"
                  onClick={onCycleRate}
                  className="rounded-full bg-white/20 px-2.5 py-1 text-[11px] text-white"
                >
                  {t("順送り")}
                </button>
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onDownload}
          disabled={offlineState === "busy"}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-xl"
          aria-label={
            offlineState === "saved"
              ? t("オフライン保存済み")
              : t("オフライン保存（端末にダウンロード）")
          }
          title={
            offlineState === "saved"
              ? t("オフライン保存済み")
              : t("オフライン保存（端末にダウンロード）")
          }
        >
          {offlineState === "saved" ? <LucideGlyph name="check" size={20} color="#34d399" /> : offlineState === "busy" ? <LucideGlyph name="hourglass" size={20} /> : <LucideGlyph name="download" size={20} />}
        </button>
      </div>

      {/* bottom meta (extra bottom padding clears the seek bar) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-3 pt-10 pb-10 pr-16">
        {/* Author line always renders (v3.2): unique_id, else the
            nickname alone, else an honest "unknown" — the line
            used to vanish entirely when unique_id was missing. */}
        {author ? (
          <p className="text-sm font-bold text-white drop-shadow">
            @{author}
            {video.author?.nickname && video.author.nickname !== author && (
              <span className="ml-2 text-xs font-normal text-slate-600 dark:text-slate-300">
                {video.author.nickname}
              </span>
            )}
          </p>
        ) : video.author?.nickname ? (
          <p className="text-sm font-bold text-white drop-shadow">
            {video.author.nickname}
          </p>
        ) : (
          <p className="text-sm font-bold text-slate-500 dark:text-slate-400 drop-shadow">{t("投稿者不明")}</p>
        )}
        <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-slate-800 dark:text-slate-100">
          {video.title}
        </p>
        {video.music_info?.title && (
          <p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1"><LucideGlyph name="music" size={12} /> {video.music_info.title}</span>
            {video.music_info.author ? ` — ${video.music_info.author}` : ""}
          </p>
        )}
        <a
          className="pointer-events-auto mt-1.5 inline-block text-[11px] text-slate-500 dark:text-slate-400 underline"
          href={watchUrl}
          target="_blank"
          rel="noreferrer"
        >
          {t("TikTokで開く")}</a>
        {author && (
          <button
            type="button"
            onClick={onMuteAuthor}
            className="pointer-events-auto ml-3 mt-1.5 inline-block text-[11px] text-slate-500 underline"
          >
            {t("この作者をミュート")}</button>
        )}
      </div>

      {/* seek bar: tap / drag to jump. Only the active slide gets
          the interactive bar; its pointer stream is captured by
          the track itself (touch-action: none), so scrubbing can
          never scroll the snap feed underneath. */}
      {active && !failed && (
        <div className="absolute inset-x-0 bottom-0 z-10 flex items-center gap-2 px-3 pt-3 pb-1.5">
          <span className="shrink-0 text-[10px] font-medium text-white/90 tabular-nums drop-shadow">
            {fmtTime(cur)} / {fmtTime(dur)}
          </span>
          <div
            ref={trackRef}
            role="slider"
            tabIndex={0}
            aria-label={t("再生位置（矢印キーで移動、スペースで再生・一時停止）")}
            aria-valuemin={0}
            aria-valuemax={Math.round(dur)}
            aria-valuenow={Math.round(cur)}
            aria-valuetext={`${fmtTime(cur)} / ${fmtTime(dur)}`}
            className="relative h-9 flex-1 cursor-pointer rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            style={{ touchAction: "none" }}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                e.preventDefault();
                seekBy(5);
              } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                e.preventDefault();
                seekBy(-5);
              } else if (e.key === "Home") {
                e.preventDefault();
                seekTo(0);
              } else if (e.key === "End") {
                e.preventDefault();
                seekTo(dur);
              } else if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                togglePlay();
              }
            }}
            onPointerDown={(e) => {
              scrubbingRef.current = true;
              setScrubbingUi(true);
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                /* capture is a nicety, not a requirement */
              }
              seekFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (scrubbingRef.current) seekFromClientX(e.clientX);
            }}
            onPointerUp={() => {
              scrubbingRef.current = false;
              setScrubbingUi(false);
            }}
            onPointerCancel={() => {
              scrubbingRef.current = false;
              setScrubbingUi(false);
            }}
          >
            <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded bg-white/25">
              <div
                className="h-full rounded bg-rose-500"
                style={{ width: `${dur > 0 ? (cur / dur) * 100 : 0}%` }}
              />
            </div>
            <div
              className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-500 shadow transition-all duration-100 ${scrubbingUi ? "h-5 w-5" : "h-3.5 w-3.5"}`}
              style={{ left: `${dur > 0 ? (cur / dur) * 100 : 0}%` }}
            />
          </div>
        </div>
      )}
    </section>
  );
}

type FeedSlideProps = Parameters<typeof FeedSlide>[0];

/** v3.24: skip re-rendering slides whose visible state did not
 *  change when the feed re-renders — an active-slide change
 *  used to re-render every mounted slide. The callbacks are
 *  ignored by the comparison: each one closes over the same
 *  video id it was created for, so an older closure still acts
 *  on the right video. */
const FeedSlideMemo = memo(
  FeedSlide,
  (a: FeedSlideProps, b: FeedSlideProps) =>
    a.video.video_id === b.video.video_id &&
    a.active === b.active &&
    a.neighbour === b.neighbour &&
    a.muted === b.muted &&
    a.rate === b.rate &&
    a.liked === b.liked &&
    a.loopOn === b.loopOn &&
    a.saved === b.saved &&
    a.following === b.following &&
    a.offlineState === b.offlineState,
);

/** Region picker shown over the feed (and on the error screen, so
 *  a region with no videos is never a dead end). */
function RegionSelector({
  region,
  onRegionChange,
}: {
  region: string;
  onRegionChange: (r: string) => void;
}) {
  const options = REGION_OPTIONS.some((o) => o.code === region)
    ? REGION_OPTIONS
    : [{ code: region, label: region }, ...REGION_OPTIONS];
  return (
    <label className="flex items-center gap-1 rounded-full bg-black/55 py-1 pr-2 pl-2.5">
      <span aria-hidden="true" className="text-[11px]">
        <LucideGlyph name="globe" size={11} />
      </span>
      <select
        value={region}
        onChange={(e) => onRegionChange(e.target.value)}
        className="max-w-[7.5rem] bg-transparent text-[11px] font-semibold text-slate-800 dark:text-slate-100 outline-none [&>option]:bg-slate-50 dark:bg-slate-900"
        aria-label={t("地域（おすすめ動画の対象地域）")}
        title={t("おすすめ動画の地域")}
      >
        {options.map((o) => (
          <option key={o.code} value={o.code}>
            {o.label}（{o.code}）
          </option>
        ))}
      </select>
    </label>
  );
}

const RATES = [1, 1.5, 2, 0.5];

function FeedView({
  region,
  onRegionChange,
  prefsCats,
}: {
  region: string;
  onRegionChange: (r: string) => void;
  prefsCats: string[];
}) {
  const dev = useDevMode();
  // v3.2: the last feed for this region is cached on the device,
  // so reopening the app paints instantly and fresh batches append
  // behind it (signed CDN URLs die eventually — 6h TTL).
  const [bootCache] = useState(() => loadTtCache(region, true));
  const [likes, setLikes] = useState<TtLikeRec[]>(() => loadTtLikes());
  const likesRef = useRef(likes);
  const prefsCatsRef = useRef(prefsCats);
  const [videos, setVideos] = useState<FeedVideo[]>(() =>
    // v3.21: the boot paint is capped at BOOT_PAINT_MAX items.
    // Until v3.20 the whole cache (up to 30) became the head of
    // the list and fresh batches only appended BEHIND it, and
    // the cache re-saved that same head — so every reopen led
    // with the previous session's videos in the same order,
    // indefinitely (measured 2026-12-04 on production: 28 of
    // the 30 reopened head items had already been served in
    // the previous session, and only 6 new videos arrived in
    // the first 45 s, all behind the replay). The paint is now
    // a short placeholder: the first fresh batch of the session
    // drops it entirely (see the placeholder effect below).
    rankTtVideos(bootCache, likes, prefsCats).slice(0, BOOT_PAINT_MAX),
  );
  const [activeIdx, setActiveIdx] = useState(0);
  // Free-tier daily cap (lib/rx): at the cap the feed stops —
  // the active slide is deactivated and a cap overlay covers
  // the feed so nothing further can be scrolled to.
  const { pro: rxPro } = usePro();
  const [ttCapBlocked, setTtCapBlocked] = useState(false);
  const [ttCapPanelOpen, setTtCapPanelOpen] = useState(false);
  const [muted, setMuted] = useState(true);
  const [loading, setLoading] = useState(bootCache.length === 0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [exhausted, setExhausted] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shortfall, setShortfall] = useState(false);
  const likedIds = useMemo(() => new Set(likes.map((l) => l.id)), [likes]);
  const personalized = likes.length > 0 || prefsCats.length > 0;

  const toggleLike = useCallback((v: FeedVideo) => {
    setLikes((prev) => {
      const exists = prev.some((l) => l.id === v.video_id);
      const next = exists
        ? prev.filter((l) => l.id !== v.video_id)
        : [
            {
              id: v.video_id,
              author: (v.author?.unique_id ?? "").toLowerCase(),
              tags: ttTagsOf(v.title),
              at: Date.now(),
            },
            ...prev,
          ];
      saveTtLikes(next);
      likesRef.current = next;
      return next;
    });
  }, []);

  // Changing preferences re-ranks what is already on screen.
  useEffect(() => {
    prefsCatsRef.current = prefsCats;
    setVideos((prev) => rankTtVideos(prev, likesRef.current, prefsCats));
  }, [prefsCats]);

  /* B11: on-device collections — saved videos, author follows,
   * mute words / authors, loop toggle, watch history, memos and
   * a collection panel. Feed fetching is untouched; mutes only
   * filter what is rendered. */
  const TT_SAVED_KEY = "webos.tiktok.saved.v1";
  const TT_FOLLOWS_KEY = "webos.tiktok.follows.v1";
  const TT_MUTEW_KEY = "webos.tiktok.muteWords.v1";
  const TT_MUTED_KEY = "webos.tiktok.muteAuthors.v1";
  const TT_LOOP_KEY = "webos.tiktok.loop.v1";
  const TT_WHIST_KEY = "webos.tiktok.watchHistory.v1";
  const TT_MEMOS_KEY = "webos.tiktok.memos.v1";
  const ttLoad = <T,>(key: string, fallback: T): T => {
    try {
      const v = JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
      return v ?? fallback;
    } catch {
      return fallback;
    }
  };
  const ttSave = (key: string, value: unknown) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  };
  const [ttSaved, setTtSaved] = useState<FeedVideo[]>(() => ttLoad<FeedVideo[]>(TT_SAVED_KEY, []));
  const [ttFollows, setTtFollows] = useState<string[]>(() => ttLoad<string[]>(TT_FOLLOWS_KEY, []));
  const [ttMuteWords, setTtMuteWords] = useState<string[]>(() => ttLoad<string[]>(TT_MUTEW_KEY, []));
  const [ttMuteAuthors, setTtMuteAuthors] = useState<string[]>(() => ttLoad<string[]>(TT_MUTED_KEY, []));
  const [ttLoop, setTtLoop] = useState<boolean>(() => ttLoad<boolean>(TT_LOOP_KEY, true));
  const [ttWatchHist, setTtWatchHist] = useState<FeedVideo[]>(() => ttLoad<FeedVideo[]>(TT_WHIST_KEY, []));
  const [ttMemos, setTtMemos] = useState<Record<string, string>>(() => ttLoad<Record<string, string>>(TT_MEMOS_KEY, {}));
  const [ttPanel, setTtPanel] = useState<null | "saved" | "history" | "follows" | "settings" | "offline">(null);

  /* Offline downloads (v3.17): videos the user explicitly saved
   * to the device (lib/ttOffline, IndexedDB) so they play with
   * no network. The list metadata is loaded on mount and kept in
   * step with downloads / deletions made here. */
  const [ttDlList, setTtDlList] = useState<TtOfflineMeta[]>([]);
  const [ttDlBusyIds, setTtDlBusyIds] = useState<Set<string>>(new Set());
  const [ttDlError, setTtDlError] = useState(false);
  const [ttPlayOffline, setTtPlayOffline] = useState<{ meta: TtOfflineMeta; url: string } | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    () => typeof navigator !== "undefined" && !navigator.onLine,
  );

  useEffect(() => {
    let live = true;
    void listTtOffline()
      .then((list) => {
        if (live) setTtDlList(list);
      })
      .catch(() => {});
    const on = () => setIsOffline(false);
    const off = () => setIsOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      live = false;
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const ttDlSavedIds = useMemo(
    () => new Set(ttDlList.map((m) => m.id)),
    [ttDlList],
  );

  const downloadForOffline = useCallback(async (v: FeedVideo) => {
    setTtDlBusyIds((prev) => new Set(prev).add(v.video_id));
    setTtDlError(false);
    try {
      const meta = await downloadTtOffline(v);
      setTtDlList((prev) => [meta, ...prev.filter((x) => x.id !== meta.id)]);
    } catch {
      setTtDlError(true);
    } finally {
      setTtDlBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(v.video_id);
        return next;
      });
    }
  }, []);

  const deleteOffline = useCallback(async (id: string) => {
    try {
      await deleteTtOffline(id);
    } catch {
      /* still drop it from the list below */
    }
    setTtDlList((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const playOffline = useCallback(async (meta: TtOfflineMeta) => {
    try {
      const blob = await getTtOfflineBlob(meta.id);
      if (!blob) return;
      setTtPlayOffline({ meta, url: URL.createObjectURL(blob) });
    } catch {
      /* nothing playable stored */
    }
  }, []);

  const closeOfflinePlayer = useCallback(() => {
    setTtPlayOffline((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);
  const [ttMuteInput, setTtMuteInput] = useState("");
  const [ttHistQuery, setTtHistQuery] = useState("");

  const ttVisible = useCallback(
    (v: FeedVideo): boolean => {
      const author = (v.author?.unique_id ?? "").toLowerCase();
      if (author && ttMuteAuthors.includes(author)) return false;
      return !ttMuteWords.some((w) => w && v.title.includes(w));
    },
    [ttMuteAuthors, ttMuteWords],
  );
  const shownVideos = videos.filter(ttVisible);
  const activeVideo = shownVideos[activeIdx] ?? null;

  const toggleTtSave = useCallback((v: FeedVideo) => {
    // v3.20: adding to ttSaved also records a "save" behaviour
    // signal (removing a save records nothing). Decided outside
    // the state updater so a StrictMode double-invoke of the
    // updater cannot double-record. Likes are deliberately NOT
    // recorded here — the like-based taste already covers them.
    const adding = !ttSaved.some((x) => x.video_id === v.video_id);
    if (adding) {
      recordFeedSignal("tiktok", {
        kind: "save",
        author: (v.author?.unique_id ?? "").toLowerCase(),
        topics: ttTopicsOf(v),
      });
    }
    setTtSaved((prev) => {
      const has = prev.some((x) => x.video_id === v.video_id);
      const next = has ? prev.filter((x) => x.video_id !== v.video_id) : [v, ...prev].slice(0, 200);
      ttSave(TT_SAVED_KEY, next);
      return next;
    });
  }, [ttSaved]);
  const toggleTtFollow = useCallback((v: FeedVideo) => {
    const author = (v.author?.unique_id ?? "").toLowerCase();
    if (!author) return;
    setTtFollows((prev) => {
      const next = prev.includes(author) ? prev.filter((x) => x !== author) : [author, ...prev];
      ttSave(TT_FOLLOWS_KEY, next);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const muteTtAuthor = useCallback((v: FeedVideo) => {
    const author = (v.author?.unique_id ?? "").toLowerCase();
    if (!author) return;
    setTtMuteAuthors((prev) => {
      const next = prev.includes(author) ? prev : [...prev, author];
      ttSave(TT_MUTED_KEY, next);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The cap lifts as soon as the entitlement arrives in place.
  useEffect(() => {
    if (rxPro && ttCapBlocked) {
      setTtCapBlocked(false);
      setTtCapPanelOpen(false);
    }
  }, [rxPro, ttCapBlocked]);

  // Record the actively watched video into the watch history.
  // The free-tier cap hooks in at this same point — this effect
  // is the feed's "a slide became active and its playback is
  // starting" record — so counting and history always agree:
  // a video that passes here is counted exactly once per day
  // (ttCountedToday dedupes re-activations), and a video that
  // hits the cap is neither counted nor recorded, and the feed
  // stops behind the cap overlay.
  useEffect(() => {
    const v = shownVideos[activeIdx];
    if (!v) return;
    if (!isProNow() && !ttCountedToday(v.video_id)) {
      if (!canWatch("tiktok")) {
        setTtCapBlocked(true);
        return;
      }
      recordWatch("tiktok");
      ttMarkCountedToday(v.video_id);
    }
    setTtWatchHist((prev) => {
      if (prev[0]?.video_id === v.video_id) return prev;
      const next = [v, ...prev.filter((x) => x.video_id !== v.video_id)].slice(0, 50);
      ttSave(TT_WHIST_KEY, next);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIdx, videos]);

  // Keep the instant-paint cache warm.
  useEffect(() => {
    if (videos.length === 0) return;
    // v3.21: while the list is still only the boot placeholder,
    // do not overwrite the stored cache with the capped paint —
    // the cache is the offline / dead-upstream fallback and
    // keeps its full depth until a list that contains fresh
    // items replaces it.
    if (
      bootIdsRef.current.size > 0 &&
      !videos.some((v) => !bootIdsRef.current.has(v.video_id))
    ) {
      return;
    }
    saveTtCache(region, videos);
  }, [videos, region]);
  const [rate, setRate] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem(RATE_KEY));
      return RATES.includes(v) ? v : 1;
    } catch {
      return 1;
    }
  });
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // v3.17: the seen set is seeded from the persisted watched
  // memory as well as the boot cache, and every newly served
  // video is written back through markSeen.
  const [bootSeen] = useState(loadTtSeen);
  const seenRef = useRef<Set<string>>(
    new Set([...bootCache.map((v) => v.video_id), ...bootSeen]),
  );
  const seenListRef = useRef<string[]>([...bootSeen]);
  const markSeen = useCallback((id: string) => {
    if (seenRef.current.has(id)) return;
    seenRef.current.add(id);
    seenListRef.current.push(id);
    if (seenListRef.current.length > TT_SEEN_CAP) {
      seenListRef.current = seenListRef.current.slice(-TT_SEEN_CAP);
    }
    saveTtSeen(seenListRef.current);
  }, []);
  const matchCountRef = useRef(Math.min(bootCache.length, BOOT_PAINT_MAX));
  const hadCacheRef = useRef(bootCache.length > 0);
  // v3.21: boot-placeholder bookkeeping. bootIdsRef identifies
  // the replayed items; freshLandedRef flips the moment any
  // non-boot item joins the list, at which point the placeholder
  // effect below removes the replay wholesale so the session's
  // feed head is fresh. fallbackShownRef guards the one-time
  // expansion back to the full cache when a session gets no
  // fresh items at all (offline / every circuit down) — there
  // the replay is the only thing to watch, as before.
  const bootIdsRef = useRef<Set<string>>(
    new Set(bootCache.map((v) => v.video_id)),
  );
  const freshLandedRef = useRef(bootCache.length === 0);
  const fallbackShownRef = useRef(false);

  useEffect(() => {
    if (freshLandedRef.current) return;
    if (!videos.some((v) => !bootIdsRef.current.has(v.video_id))) return;
    freshLandedRef.current = true;
    setVideos((prev) =>
      prev.filter((v) => !bootIdsRef.current.has(v.video_id)),
    );
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setActiveIdx(0);
  }, [videos]);

  useEffect(() => {
    if (freshLandedRef.current || fallbackShownRef.current) return;
    if (!exhausted && !error && !loadFailed) return;
    if (videos.length >= bootCache.length) return;
    fallbackShownRef.current = true;
    setVideos(rankTtVideos(bootCache, likesRef.current, prefsCatsRef.current));
  }, [exhausted, error, loadFailed, videos.length, bootCache]);
  const busyRef = useRef(false);
  const retryTimerRef = useRef<number | null>(null);
  const loadMoreRef = useRef<(initial?: boolean, isRetry?: boolean) => Promise<void>>(
    async () => {},
  );

  // Backup circuit (v3.10): providerRef is the session's active
  // circuit; feedSource mirrors it for the corner chip so the
  // user can tell which circuit is serving the feed.
  // v3.11: "ensemble" (EnsembleData) is the primary circuit and
  // the initial provider; tikwm/alt remain as fallbacks.
  const providerRef = useRef<"ensemble" | "tikwm" | "alt">("ensemble");
  const [feedSource, setFeedSource] = useState<"ensemble" | "tikwm" | "alt">(
    "tikwm",
  );
  const altQueueRef = useRef<TtAltCandidate[]>([]);
  const altPageRef = useRef(0);

  // EnsembleData circuit (v3.11): the persisted state (queue,
  // per-keyword cursors, today's unit estimate) loads lazily on
  // the first round and is saved back after every fetch.
  const edStateRef = useRef<EdState | null>(null);
  const getEdState = useCallback((): EdState => {
    if (!edStateRef.current) edStateRef.current = loadEdState(region);
    return edStateRef.current;
  }, [region]);

  // Search keywords for EnsembleData: the picked genres' lead
  // keyword from the shared genre list first (genres.ts `tt`
  // sets — ゲーム for ゲーム, etc.), then generic terms. One
  // keyword is searched per API call and the rotation advances,
  // so a multi-genre user gets an interleaved mix over rounds.
  // v3.17: the generic pool grew from 8 to 24 words — with only
  // 8 keywords, the first page of every keyword was the same
  // small set of popular videos for every device (see the seen
  // memory note above), which is what made the feed feel stuck
  // on repeat.
  const buildEnsembleKeywords = useCallback((): string[] => {
    const words: string[] = [];
    for (const name of prefsCatsRef.current) {
      const w = genreByName(name)?.tt[0];
      if (w && !words.includes(w)) words.push(w);
    }
    for (const w of [
      "おすすめ", "人気", "ダンス", "ゲーム", "料理", "音楽", "動物", "面白い",
      "ペット", "旅行", "スポーツ", "美容", "車", "映画", "アニメ", "ニュース",
      "キャンプ", "自然", "ガジェット", "イラスト", "読書", "写真", "DIY", "子育て",
    ]) {
      if (!words.includes(w)) words.push(w);
    }
    return words;
  }, []);

  /**
   * One EnsembleData round: serve up to `target` videos from
   * the persisted queue, topping it up with keyword searches
   * (1 unit each, ~20 posts) only when the queue runs dry.
   * Returns how many videos were appended. Any failure mode —
   * parked circuit, daily cap, API error, exhausted keywords —
   * simply returns what it has (often 0) and the caller falls
   * through to the keyless circuits.
   */
  const runEnsembleRound = useCallback(
    async (target: number): Promise<number> => {
      if (edParked()) return 0;
      const st = getEdState();
      let appended = 0;
      const appendFromQueue = () => {
        const fresh: FeedVideo[] = [];
        while (st.queue.length > 0 && fresh.length < target - appended) {
          const v = st.queue.shift()!;
          // v3.14: never serve items TikTok itself labels as
          // AI-generated (flag set from aigc_info on the
          // EnsembleData circuit — the only circuit whose payload
          // carries the label). Filtering at serve time is the
          // single choke point: every ED item reaches the feed
          // through this loop, however it entered the queue.
          if (v.ai_generated === true) continue;
          if (seenRef.current.has(v.video_id)) continue;
          markSeen(v.video_id);
          fresh.push(v);
        }
        if (fresh.length > 0) {
          appended += fresh.length;
          matchCountRef.current += fresh.length;
          const ranked = rankTtVideos(
            fresh,
            likesRef.current,
            prefsCatsRef.current,
          );
          setVideos((prev) => [...prev, ...ranked]);
          setLoadFailed(false);
          setError(null);
          setLoading(false);
        }
      };
      appendFromQueue();
      let guard = 0;
      while (appended < target && guard++ < 4) {
        if (st.queue.length > 0) {
          appendFromQueue();
          continue;
        }
        // Queue dry. A round that already served fresh-queue
        // videos inside the TTL window does not chain-fetch —
        // that is what makes reopening the app cost 0 units.
        if (
          appended > 0 &&
          st.at > 0 &&
          Date.now() - st.at < ED_STATE_TTL_MS
        ) {
          break;
        }
        if (edParked()) break;
        if (st.units >= ED_DAILY_CAP) {
          parkEdUntilTomorrow();
          break;
        }
        const keywords = buildEnsembleKeywords();
        let kw: string | null = null;
        for (let i = 0; i < keywords.length; i++) {
          const cand = keywords[(st.kwIndex + i) % keywords.length];
          if (st.cursors[cand] !== null) {
            kw = cand;
            st.kwIndex = (st.kwIndex + i) % keywords.length;
            break;
          }
        }
        if (!kw) break; // every keyword's pages are exhausted
        let batch;
        let searchErr: unknown = null;
        // v3.21: a transient failure gets ONE retry on a longer
        // leash before the round gives up on this circuit.
        // Measured 2026-12-04 on production: in a fresh profile
        // every EnsembleData attempt across ~4 minutes of loads
        // failed silently and the tikwm pool served instead,
        // while the same profile's next session searched fine.
        // The first attempts race the proxy-gate session
        // (challenge + PoW + issue, held in memory only) still
        // being established on a slow connection, and the 15 s
        // abort can land before the data fetch even starts; by
        // the retry the gate session exists. Dead / 503 answers
        // keep their parking behaviour and are not retried.
        for (let attempt = 0; attempt < 2 && !batch; attempt++) {
          try {
            batch = await fetchEnsembleSearch(
              { name: kw, cursor: st.cursors[kw] ?? 0, country: region },
              // v3.12: 15s cap (was 30s). The relay round trip
              // measures ~9.5s worst case; a hanging ED call must
              // not stall the fallthrough to the keyless circuits
              // for half a minute on a cold start. (v3.21: the
              // retry above uses the old 30s leash.)
              attempt === 0 ? 15000 : 30000,
            );
          } catch (e) {
            searchErr = e;
            if (e instanceof EnsembleError && (e.dead || e.status === 503)) {
              break;
            }
            if (attempt === 0) {
              await new Promise((r) => setTimeout(r, 1200));
            }
          }
        }
        if (!batch) {
          // Exhaustion / trial expiry parks the circuit until
          // tomorrow; a 503 means the relay has no token
          // configured, which will not fix itself mid-session —
          // park for an hour so loads stop paying the attempt.
          // Anything else is treated as transient: this round
          // just ends and the keyless circuits take over.
          const e = searchErr;
          if (e instanceof EnsembleError && e.dead) {
            parkEdUntilTomorrow();
          } else if (e instanceof EnsembleError && e.status === 503) {
            try {
              localStorage.setItem(
                TT_ED_DOWN_KEY,
                String(Date.now() + 60 * 60 * 1000),
              );
            } catch {
              /* ignore */
            }
          }
          break;
        }
        st.units += 1;
        st.at = Date.now();
        st.cursors[kw] =
          batch.videos.length === 0 && batch.nextCursor === null
            ? null
            : batch.nextCursor;
        st.kwIndex = (st.kwIndex + 1) % keywords.length;
        for (const v of batch.videos) st.queue.push(sanitizeFeedVideo(v));
        saveEdState(st);
        appendFromQueue();
      }
      saveEdState(st);
      return appended;
    },
    [buildEnsembleKeywords, getEdState, markSeen, region],
  );

  // Discovery queries for the backup: the picked genres' Yahoo
  // image-search words first (the same `ig` sets Instagram
  // discovery uses), then generic terms. Three queries per
  // harvest, rotating through the pool; the Yahoo result page
  // advances with each harvest (altPageRef).
  const buildAltQueries = useCallback((rotate: number): string[] => {
    const words: string[] = [];
    for (const name of prefsCatsRef.current) {
      const w = genreByName(name)?.ig[0];
      if (w && !words.includes(w)) words.push(w);
    }
    for (const w of ["人気", "おすすめ", "ダンス", "ゲーム", "料理", "音楽", "動物", "面白い"]) {
      if (!words.includes(w)) words.push(w);
    }
    const qs: string[] = [];
    for (let i = 0; i < 3; i++) {
      qs.push(`site:tiktok.com ${words[(rotate + i) % words.length]}`);
    }
    return qs;
  }, []);

  /**
   * One backup-circuit round: top up the candidate queue from
   * Yahoo image search if it runs low, then resolve up to
   * `target` candidates through Cobalt (waves of 5 — a single
   * instance slows down under wider parallel fire, measured)
   * and append each video the moment it resolves. Returns how
   * many videos were appended.
   */
  const runAltRound = useCallback(
    async (target: number): Promise<number> => {
      if (altQueueRef.current.length < target) {
        const page = altPageRef.current;
        const harvested = await harvestTtAltCandidates(
          buildAltQueries(page * 3),
          seenRef.current,
          12000,
          page,
        );
        if (harvested.length > 0) {
          altQueueRef.current.push(...harvested);
          altPageRef.current = page + 1;
        } else if (page > 0) {
          // Deep pages ran dry — wrap to the first pages, where
          // new uploads land over time.
          altPageRef.current = 0;
        }
      }
      const batch = altQueueRef.current.splice(0, target);
      if (batch.length === 0) return 0;
      let appended = 0;
      for (let i = 0; i < batch.length; i += 5) {
        await Promise.all(
          batch.slice(i, i + 5).map(async (c) => {
            // Yahoo blob data is external input: build the
            // item from plain strings/numbers only and pass
            // it through the same sanitizer as tikwm items.
            const base = {
              video_id: c.id,
              title: c.title,
              cover: c.cover,
              duration: c.duration,
              region,
              comment_count: c.commentCount,
              author: { unique_id: c.author, nickname: c.author },
            };
            let v: FeedVideo | null = null;
            try {
              const tunnel = await resolveTtTunnel(c.pageUrl);
              v = sanitizeFeedVideo({
                ...base,
                play: tunnel,
                alt: { pageUrl: c.pageUrl },
              });
            } catch {
              // v3.13: both Cobalt instances failed — before
              // dropping the candidate, try the keyless
              // downloader circuit (lib/tiktokDl.ts), which
              // mints a direct CDN mp4 for the same page.
              try {
                const media = await resolveTtDirect(c.pageUrl);
                v = sanitizeFeedVideo({
                  ...base,
                  play: media.play,
                  alt: { pageUrl: c.pageUrl, direct: true },
                });
              } catch {
                /* unresolvable candidate — skip it */
              }
            }
            if (!v) return;
            if (seenRef.current.has(c.id)) return;
            markSeen(c.id);
            appended++;
            matchCountRef.current++;
            const ranked = rankTtVideos(
              [v],
              likesRef.current,
              prefsCatsRef.current,
            );
            setVideos((prev) => [...prev, ...ranked]);
            setLoadFailed(false);
            setError(null);
            setLoading(false);
          }),
        );
      }
      return appended;
    },
    [buildAltQueries, markSeen, region],
  );

  const cycleRate = useCallback(() => {
    setRate((r) => {
      const next = RATES[(RATES.indexOf(r) + 1) % RATES.length];
      try {
        localStorage.setItem(RATE_KEY, String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  // Fine rate setting from the slide's rate panel (slider /
  // presets). Same persistence as the cycle button.
  const setRatePersist = useCallback((v: number) => {
    const next = Math.min(3, Math.max(0.25, Math.round(v * 20) / 20));
    setRate(next);
    try {
      localStorage.setItem(RATE_KEY, String(next));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(
    () => () => {
      if (retryTimerRef.current != null) window.clearTimeout(retryTimerRef.current);
    },
    [],
  );

  const loadMore = useCallback(async (initial = false, isRetry = false) => {
    if (busyRef.current) return;
    busyRef.current = true;
    if (initial) setLoading(true);
    else setLoadingMore(true);
    try {
      // Region filtering: the tikwm `region` parameter does NOT
      // strictly filter (measured: a region=JP request returned
      // only ~1/4 JP items), so matches are picked client-side
      // from each item's own `region` field.
      // v3.2 collection: up to 3 batches in flight, consumed in
      // COMPLETION order, and every batch paints the moment it
      // lands instead of waiting for the whole round. (The first
      // parallel-wave version still gated the paint on the
      // slowest batch of the wave — measured 29.9s to first paint
      // when one batch hung; the serial original measured 14.0s
      // on a lucky run. First paint should cost ONE batch.)
      const target = initial ? 10 : 6;
      // Primary circuit (v3.11): EnsembleData. Served from the
      // persisted queue while fresh (no unit spent); a round
      // that appends anything ends the load here. Parked /
      // errored / empty rounds fall through to the keyless
      // circuits below, unchanged.
      if (!edParked()) {
        const edAppended = await runEnsembleRound(target).catch(() => 0);
        if (edAppended > 0) {
          providerRef.current = "ensemble";
          setFeedSource("ensemble");
          if (initial) setShortfall(matchCountRef.current < target);
          setError(null);
          return;
        }
      }
      // Backup circuit first (v3.10) when tikwm is parked
      // (confirmed quota, stored deadline) or this session
      // already switched over: don't burn seconds re-discovering
      // a dead main circuit on every load.
      if (providerRef.current === "alt" || tikwmParked()) {
        providerRef.current = "alt";
        setFeedSource("alt");
        const altAppended = await runAltRound(target);
        if (altAppended > 0) {
          if (initial) setShortfall(matchCountRef.current < target);
          setError(null);
          return;
        }
        if (!initial) {
          setExhausted(true);
          return;
        }
        const err = new Error("feed alt empty") as Error & {
          quota?: boolean;
          altTried?: boolean;
        };
        if (tikwmParked()) err.quota = true;
        err.altTried = true;
        throw err;
      }
      // v3.5: fewer, faster batches plus a hard pool deadline.
      // Pre-3.5 the pool could churn 12 batches × ~35s of retries
      // before conceding — minutes of spinner on a dead upstream.
      // Now: 6 batches max, and the pool resolves at the deadline
      // (10s) whatever state it is in;
      // batches that land late still append progressively.
      const maxBatches = 6;
      let okBatches = 0;
      let lastErr: unknown = null;
      let collected = 0;
      let appendedAny = false;
      let quotaDead = false;
      await new Promise<void>((resolvePool) => {
        let launched = 0;
        let finished = 0;
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          window.clearTimeout(deadlineTimer);
          resolvePool();
        };
        const deadlineTimer = window.setTimeout(
          finish,
          initial ? 10000 : 10000,
        );
        const finishIfReady = () => {
          if (collected >= target || finished >= maxBatches) finish();
        };
        const launch = () => {
          if (done || launched >= maxBatches) return;
          launched++;
          fetchFeedBatch(region)
            .then((batch) => {
              okBatches++;
              const fresh: FeedVideo[] = [];
              for (const v of batch) {
                if (seenRef.current.has(v.video_id)) continue;
                markSeen(v.video_id);
                if ((v.region ?? "").toUpperCase() === region) fresh.push(v);
              }
              if (fresh.length > 0) {
                collected += fresh.length;
                matchCountRef.current += fresh.length;
                appendedAny = true;
                // Taste ranking per incoming chunk: liked
                // authors / hashtags and chosen genres float up.
                const ranked = rankTtVideos(
                  fresh,
                  likesRef.current,
                  prefsCatsRef.current,
                );
                setVideos((prev) => [...prev, ...ranked]);
                setLoadFailed(false);
                setError(null);
                if (initial) setLoading(false);
              }
            })
            .catch((e) => {
              lastErr = e;
              // Quota is global, not per-batch: stop the pool
              // now instead of burning the remaining batches.
              if ((e as { quota?: boolean } | null)?.quota === true) {
                quotaDead = true;
                finish();
              }
            })
            .finally(() => {
              finished++;
              finishIfReady();
              // Keep the pipe full: one completion, one new launch.
              if (!done && collected < target) launch();
            });
        };
        launch();
        launch();
        launch();
        finishIfReady();
      });
      if (appendedAny) {
        // v3.11: tikwm served this round — the corner chip must
        // not keep claiming the EnsembleData circuit.
        providerRef.current = "tikwm";
        setFeedSource("tikwm");
      }
      if (quotaDead && !appendedAny) {
        // v3.10: a confirmed quota no longer ends the load —
        // park tikwm for 30 minutes and hand THIS load to the
        // backup circuit. Only if the backup also comes back
        // empty does the quota error surface.
        parkTikwm(30 * 60 * 1000);
        providerRef.current = "alt";
        setFeedSource("alt");
        const altAppended = await runAltRound(target);
        if (altAppended > 0) {
          if (initial) setShortfall(matchCountRef.current < target);
          setError(null);
          return;
        }
        const err = new Error("feed quota") as Error & {
          quota?: boolean;
          altTried?: boolean;
        };
        err.quota = true;
        err.altTried = true;
        throw err;
      }
      if (!appendedAny && okBatches > 0) {
        // v3.17: the API answered, but everything it offered was
        // already seen on this device (or outside the region) —
        // the trending pool is small and shared, so this is the
        // common "same videos again" state rather than an error.
        // Hand the round to the backup circuit (a different
        // discovery pool) before declaring the feed finished or
        // the region empty; the existing messages still apply
        // when the backup also comes back empty.
        providerRef.current = "alt";
        setFeedSource("alt");
        const altAppended = await runAltRound(target);
        if (altAppended > 0) {
          if (initial) setShortfall(matchCountRef.current < target);
          setError(null);
          return;
        }
      }
      if (!appendedAny && initial) {
        if (okBatches === 0) {
          // v3.10: total tikwm failure — try the backup circuit
          // before surfacing the error. No parking here: the
          // failure may be transient, so the next app open
          // retries tikwm first again.
          providerRef.current = "alt";
          setFeedSource("alt");
          const altAppended = await runAltRound(target);
          if (altAppended > 0) {
            setShortfall(matchCountRef.current < target);
            setError(null);
            return;
          }
          const err = (lastErr instanceof Error
            ? lastErr
            : new Error(t("動画が取得できませんでした"))) as Error & {
            altTried?: boolean;
          };
          err.altTried = true;
          throw err;
        }
        // The API answered, just not with this region's videos.
        setError(
          t("選択中の地域（{region}）の動画が見つかりませんでした。地域を変えるか、時間をおいて再試行してください。", { "region": region }),
        );
        setShortfall(true);
        return;
      }
      if (!appendedAny && !initial) setExhausted(true);
      if (initial) setShortfall(matchCountRef.current < target);
      setError(null);
    } catch (e) {
      if (initial) {
        if ((e as { quota?: boolean } | null)?.quota === true) {
          setError(
            (e as { altTried?: boolean }).altTried
              ? isDevMode()
                ? t("無料APIの本日の利用上限に達し、予備回線でも動画を取得できませんでした。時間をおいて再試行してください（上限は日次で回復します）。")
                : t("本日の利用上限に達し、動画を取得できませんでした。時間をおいて再試行してください（上限は日次で回復します）。")
              : isDevMode()
                ? t("無料APIの本日の利用上限に達しました。時間をおいて再試行してください（上限は日次で回復します）。URLを貼って見る方法は「URLで再生」タブから使えます。")
                : t("本日の利用上限に達しました。時間をおいて再試行してください（上限は日次で回復します）。URLを貼って見る方法は「URLで再生」タブから使えます。"),
          );
        } else if ((e as { altTried?: boolean } | null)?.altTried) {
          setError(
            isDevMode()
              ? t("フィードを取得できませんでした（予備回線でも取得できませんでした）。時間をおいて再試行してください。")
              : t("フィードを取得できませんでした。時間をおいて再試行してください。"),
          );
        } else {
          setError(
            e instanceof Error && isDevMode()
              ? t("フィードを取得できませんでした（{e.message}）", { "e.message": e.message })
              : t("フィードを取得できませんでした"),
          );
        }
      } else {
        // v3.10: a failed append round hands over to the backup
        // circuit once before surfacing anything.
        providerRef.current = "alt";
        setFeedSource("alt");
        const altAppended = await runAltRound(6).catch(() => 0);
        if (altAppended > 0) {
          setLoadFailed(false);
          setError(null);
        } else {
          // Load-more failure used to be swallowed whole, which made
          // the feed look "finished" at ~8 videos whenever the free
          // API hiccuped. Surface it, and auto-retry once shortly
          // after; the footer stays tappable for manual retries.
          setLoadFailed(true);
          if (!isRetry && retryTimerRef.current == null) {
            retryTimerRef.current = window.setTimeout(() => {
              retryTimerRef.current = null;
              void loadMoreRef.current(false, true);
            }, 4000);
          }
        }
      }
    } finally {
      busyRef.current = false;
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    loadMoreRef.current = loadMore;
  }, [loadMore]);

  useEffect(() => {
    // With a warm cache the first paint already happened; the
    // mount load then runs as an append (fresh videos land behind
    // the cached ones) instead of blanking the feed with the
    // full-screen loading state.
    void loadMore(!hadCacheRef.current);
  }, [loadMore]);

  // Track which slide is in view + prefetch the next batch early.
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const slides = root.querySelectorAll<HTMLElement>("[data-slide]");
    if (slides.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (en.isIntersecting) {
            const idx = Number(
              (en.target as HTMLElement).dataset.slide ?? 0,
            );
            setActiveIdx(idx);
          }
        }
      },
      { root, threshold: 0.55 },
    );
    slides.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [videos.length]);

  // Wheel / trackpad / arrow-key stepping (v3.24). The snap
  // container alone made wheel input feel broken: small deltas
  // scrolled a little and snapped back, big flicks skipped
  // slides. Vertical wheel deltas over the feed are now
  // swallowed and accumulated; crossing the threshold steps
  // exactly one slide, and a short lockout eats the rest of
  // the gesture's momentum. At either end of the list the
  // native scroll is left alone (the footer note can still be
  // reached). Arrow keys step the same way when focus is
  // inside the feed (any pointer press inside focuses the
  // container — see its onPointerDown).
  const activeIdxRef = useRef(activeIdx);
  useEffect(() => {
    activeIdxRef.current = activeIdx;
  }, [activeIdx]);
  const stepToSlide = useCallback((idx: number) => {
    const root = scrollRef.current;
    if (!root) return false;
    const el = root.querySelector<HTMLElement>(`[data-slide="${idx}"]`);
    if (!el) return false;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    return true;
  }, []);
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    let acc = 0;
    let lastT = 0;
    let lockUntil = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // pinch-zoom gesture, not a scroll
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const now = performance.now();
      if (now - lastT > 250) acc = 0;
      lastT = now;
      const unit =
        e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? root.clientHeight : 1;
      acc += e.deltaY * unit;
      if (now < lockUntil) {
        e.preventDefault();
        return;
      }
      if (Math.abs(acc) < 48) {
        // Part of a gesture that has not earned a step yet:
        // swallow it so the snap never tugs against the user.
        e.preventDefault();
        return;
      }
      const dir = acc > 0 ? 1 : -1;
      acc = 0;
      if (stepToSlide(activeIdxRef.current + dir)) {
        e.preventDefault();
        lockUntil = now + 600;
      }
    };
    root.addEventListener("wheel", onWheel, { passive: false });
    return () => root.removeEventListener("wheel", onWheel);
  }, [stepToSlide]);
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const t = e.target as HTMLElement | null;
      if (!t || !root.contains(t)) return;
      if (
        t.closest(
          "input, select, textarea, [role='slider'], [contenteditable='true']",
        )
      )
        return;
      e.preventDefault();
      stepToSlide(activeIdxRef.current + (e.key === "ArrowDown" ? 1 : -1));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [stepToSlide]);

  useEffect(() => {
    if (!exhausted && videos.length > 0 && activeIdx >= videos.length - 3) {
      void loadMore();
    }
  }, [activeIdx, videos.length, loadMore, exhausted]);

  if (loading && videos.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-black text-slate-600 dark:text-slate-300">
        <LucideGlyph name="music" size={36} />
        <p className="text-sm">{t("おすすめ動画を読み込んでいます…")}</p>
      </div>
    );
  }

  if (error && videos.length === 0) {
    return (
      <div className="relative flex h-full flex-col items-center justify-center gap-3 bg-black px-6 text-center">
        <div className="absolute top-2 right-2">
          <RegionSelector region={region} onRegionChange={onRegionChange} />
        </div>
        <span className="text-4xl">😢</span>
        {isOffline ? (
          <>
            <p className="text-sm text-slate-700 dark:text-slate-200">
              {t("オフラインのため新しい動画は取得できません。保存した動画は下のリストから見られます。")}</p>
            {ttDlList.length > 0 && (
              <div className="grid max-h-[45%] w-full max-w-md grid-cols-2 gap-2 overflow-y-auto">
                {ttDlList.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => void playOffline(m)}
                    className="overflow-hidden rounded-lg border border-slate-700/80 bg-slate-100 dark:bg-slate-800/60 text-left"
                  >
                    <img src={m.cover} alt="" className="h-24 w-full object-cover" loading="lazy" referrerPolicy="no-referrer" />
                    <span className="line-clamp-2 block px-2 py-1.5 text-xs leading-snug text-slate-700 dark:text-slate-200">{m.title}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <p className="text-sm text-red-200">{error}</p>
            <p className="text-xs text-slate-500">
              {t("時間をおいて再試行してください。URLを貼って見る方法は「URLで再生」タブから使えます。")}</p>
            <button
              type="button"
              onClick={() => void loadMore(true)}
              className="rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-500"
            >
              {t("再試行")}</button>
          </>
        )}
        {ttPlayOffline && (
          <div className="absolute inset-0 z-40 flex flex-col bg-black">
            <div className="flex items-center gap-2 px-3 py-2">
              <span className="line-clamp-1 flex-1 text-left text-xs text-slate-600 dark:text-slate-300">{ttPlayOffline.meta.title}</span>
              <button
                type="button"
                onClick={closeOfflinePlayer}
                className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200"
              >
                {t("閉じる")}</button>
            </div>
            <video
              src={ttPlayOffline.url}
              controls
              autoPlay
              playsInline
              onLoadedMetadata={(e) => {
                e.currentTarget.playbackRate = rate;
              }}
              className="min-h-0 flex-1 w-full object-contain"
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative h-full bg-black">
      <div
        ref={scrollRef}
        tabIndex={-1}
        onPointerDown={() => {
          // Land keyboard focus on the feed so the arrow-key
          // stepping above can see the events (v3.24).
          scrollRef.current?.focus({ preventScroll: true });
        }}
        className="h-full snap-y snap-mandatory overflow-y-auto overscroll-contain outline-none"
      >
        {shownVideos.map((v, i) => (
          <div key={v.video_id} data-slide={i} className="h-full w-full">
            <FeedSlideMemo
              video={v}
              active={i === activeIdx && !ttCapBlocked}
              neighbour={Math.abs(i - activeIdx) === 1}
              muted={muted}
              onToggleMute={() => setMuted((m) => !m)}
              rate={rate}
              onCycleRate={cycleRate}
              onSetRate={setRatePersist}
              liked={likedIds.has(v.video_id)}
              onToggleLike={() => toggleLike(v)}
              loopOn={ttLoop}
              saved={ttSaved.some((x) => x.video_id === v.video_id)}
              onToggleSave={() => toggleTtSave(v)}
              following={ttFollows.includes((v.author?.unique_id ?? "").toLowerCase())}
              onToggleFollow={() => toggleTtFollow(v)}
              onMuteAuthor={() => muteTtAuthor(v)}
              offlineState={
                ttDlBusyIds.has(v.video_id)
                  ? "busy"
                  : ttDlSavedIds.has(v.video_id)
                    ? "saved"
                    : "none"
              }
              onDownload={() => void downloadForOffline(v)}
            />
          </div>
        ))}
        <button
          type="button"
          onClick={() => {
            if (loadFailed && !loadingMore) {
              setLoadFailed(false);
              void loadMore(false, true);
            }
          }}
          className="flex h-24 w-full snap-start items-center justify-center px-6 text-center text-xs text-slate-500"
        >
          {loadingMore
            ? t("次の動画を読み込んでいます…")
            : loadFailed
              ? t("次の動画の読み込みに失敗しました（タップで再試行）")
              : exhausted
                ? t("いま取得できる新しい動画はここまでです（上の ↻ 更新で入れ替えられます）")
                : t("スクロールで次の動画へ")}
        </button>
      </div>
      {ttCapBlocked && (
        <div className="absolute inset-0 z-40 flex flex-col items-center gap-3 overflow-y-auto bg-black px-6 py-10 text-center">
          <p className="text-sm text-slate-200">{t("今日の無料分は終了しました")}</p>
          {ttCapPanelOpen ? (
            <div className="w-full max-w-md text-left">
              <RxUnlockPanel />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setTtCapPanelOpen(true)}
              className="rounded-full bg-slate-800 px-5 py-2.5 text-sm text-slate-100 hover:bg-slate-700"
            >
              {t("制限を解除する")}</button>
          )}
        </div>
      )}
      {ttDlError && (
        <button
          type="button"
          onClick={() => setTtDlError(false)}
          className="absolute bottom-24 left-1/2 z-30 w-max max-w-[85%] -translate-x-1/2 rounded-lg bg-red-900/90 px-3 py-2 text-center text-xs text-red-100"
        >
          {t("動画を保存できませんでした。通信環境を確認して再試行してください。")}</button>
      )}
      {ttPlayOffline && (
        <div className="absolute inset-0 z-40 flex flex-col bg-black">
          <div className="flex items-center gap-2 px-3 py-2">
            <span className="line-clamp-1 flex-1 text-left text-xs text-slate-600 dark:text-slate-300">{ttPlayOffline.meta.title}</span>
            <button
              type="button"
              onClick={closeOfflinePlayer}
              className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200"
            >
              {t("閉じる")}</button>
          </div>
          <video
            src={ttPlayOffline.url}
            controls
            autoPlay
            playsInline
            className="min-h-0 flex-1 w-full object-contain"
          />
        </div>
      )}
      {muted && (
        <div className="pointer-events-none absolute top-2 left-2 max-w-[calc(100%-10rem)] truncate rounded-full bg-black/50 px-3 py-1.5 text-[11px] text-slate-200">
          {<I18nText jp={"音なしで再生中（右下のボタンで音が出ます）"} />}</div>
      )}
      <div className="absolute top-2 right-2 z-20">
        <RegionSelector region={region} onRegionChange={onRegionChange} />
      </div>
      {shortfall && !loading && (
        <div className="absolute top-11 right-2 z-20 max-w-[75%] rounded-lg bg-black/60 px-2.5 py-1.5 text-right text-[11px] text-amber-200">
          {t("この地域の動画は少なめです（")}{videos.length}{t("本表示中）")}</div>
      )}
      {!shortfall && personalized && !loading && (
        <div className="absolute top-11 right-2 z-20 max-w-[75%] rounded-lg bg-black/60 px-2.5 py-1.5 text-right text-[11px] text-rose-200">
          {<I18nText jp={"いいね・好みをもとに並び替えています"} />}</div>
      )}
      {dev && feedSource === "alt" && !loading && (
        <div className="absolute top-11 left-2 z-20 max-w-[60%] rounded-lg bg-black/60 px-2.5 py-1.5 text-[11px] text-sky-200">
          {t("予備回線で表示中（メイン回線から自動で切り替えました）")}</div>
      )}
      {dev && feedSource === "ensemble" && !loading && (
        <div className="absolute top-11 left-2 z-20 max-w-[60%] rounded-lg bg-black/60 px-2.5 py-1.5 text-[11px] text-emerald-200">
          {t("安定回線で表示中（EnsembleData API）")}</div>
      )}
      {feedSource === "ensemble" && !loading && (
        <div className="absolute top-11 left-2 z-20 max-w-[60%] rounded-lg bg-black/60 px-2.5 py-1.5 text-[11px] text-emerald-200/80">
          {dev ? t("AI生成の動画を除外しています（安定回線）") : t("AI生成の動画を除外しています")}</div>
      )}
      <button
        type="button"
        onClick={() => setTtPanel("saved")}
        className="absolute top-1/2 left-2 z-20 flex -translate-y-1/2 flex-col items-center gap-0.5 rounded-full bg-black/55 px-2 py-3 text-[10px] text-white"
        aria-label={t("コレクションを開く")}
      >
        <LucideGlyph name="book-open" size={16} />
        {t("保存")}
        {ttSaved.length > 0 && <span>{ttSaved.length}</span>}
      </button>
      {ttPanel && (
        <div className="absolute inset-0 z-30 overflow-y-auto bg-slate-950/[.97] px-3 py-3">
          <div className="flex items-center gap-1.5">
            {(
              [
                ["saved", t("保存")],
                ["offline", t("ダウンロード")],
                ["history", t("履歴")],
                ["follows", t("フォロー中")],
                ["settings", t("設定")],
              ] as ["saved" | "offline" | "history" | "follows" | "settings", string][]
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setTtPanel(v)}
                className={`rounded-full px-3 py-1.5 text-xs ${ttPanel === v ? "bg-rose-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
              >
                {label}
              </button>
            ))}
            <span className="flex-1" />
            <button
              type="button"
              onClick={() => setTtPanel(null)}
              className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200"
            >
              {t("閉じる")}
            </button>
          </div>

          {ttPanel === "saved" && (
            <div className="mt-3">
              <div className="mb-2 flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">{t("{count}件", { count: ttSaved.length })}</span>
                <span className="flex-1" />
                <button
                  type="button"
                  className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-[11px] text-slate-700 dark:text-slate-200"
                  onClick={() => {
                    const text = ttSaved
                      .map((v) => `${v.title}\nhttps://www.tiktok.com/@${v.author?.unique_id ?? ""}/video/${v.video_id}`)
                      .join("\n\n");
                    const blob = new Blob([text], { type: "text/plain" });
                    const a = document.createElement("a");
                    a.href = URL.createObjectURL(blob);
                    a.download = "tiktok-saved.txt";
                    a.click();
                    window.setTimeout(() => URL.revokeObjectURL(a.href), 5000);
                  }}
                >
                  {t("書き出す")}
                </button>
              </div>
              {ttSaved.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("保存した動画はまだありません。")}</p>}
              <div className="grid grid-cols-2 gap-2">
                {ttSaved.map((v) => (
                  <div key={v.video_id} className="overflow-hidden rounded-lg border border-slate-700/80 bg-slate-100 dark:bg-slate-800/60">
                    <button
                      type="button"
                      className="block w-full text-left"
                      onClick={() => {
                        const idx = shownVideos.findIndex((x) => x.video_id === v.video_id);
                        if (idx >= 0) {
                          setTtPanel(null);
                          window.setTimeout(() => {
                            scrollRef.current
                              ?.querySelector(`[data-slide="${idx}"]`)
                              ?.scrollIntoView({ behavior: "smooth" });
                          }, 50);
                        } else {
                          void navigator.clipboard
                            ?.writeText(`https://www.tiktok.com/@${v.author?.unique_id ?? ""}/video/${v.video_id}`)
                            .catch(() => {});
                        }
                      }}
                    >
                      <img src={v.cover} alt="" className="h-28 w-full object-cover" loading="lazy" referrerPolicy="no-referrer" />
                      <span className="line-clamp-2 block px-2 py-1.5 text-xs leading-snug text-slate-700 dark:text-slate-200">{v.title}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleTtSave(v)}
                      className="w-full bg-slate-50 dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-500 dark:text-slate-400"
                    >
                      {t("保存を取り消す")}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {ttPanel === "offline" && (
            <div className="mt-3">
              <div className="mb-2 flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {t("合計{size}・{count}件", {
                    size: fmtBytes(ttDlList.reduce((a, m) => a + m.size, 0)),
                    count: ttDlList.length,
                  })}</span>
              </div>
              {ttDlList.length === 0 && (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {t("まだ保存した動画がありません。動画の「オフライン保存」ボタンから保存できます。")}</p>
              )}
              <div className="grid grid-cols-2 gap-2">
                {ttDlList.map((m) => (
                  <div key={m.id} className="overflow-hidden rounded-lg border border-slate-700/80 bg-slate-100 dark:bg-slate-800/60">
                    <button
                      type="button"
                      className="block w-full text-left"
                      onClick={() => void playOffline(m)}
                    >
                      <img src={m.cover} alt="" className="h-28 w-full object-cover" loading="lazy" referrerPolicy="no-referrer" />
                      <span className="line-clamp-2 block px-2 py-1.5 text-xs leading-snug text-slate-700 dark:text-slate-200">{m.title}</span>
                      <span className="block px-2 pb-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {fmtBytes(m.size)}・{new Date(m.savedAt).toLocaleDateString()}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteOffline(m.id)}
                      className="w-full bg-slate-50 dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-500 dark:text-slate-400"
                    >
                      {t("削除する")}</button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {ttPanel === "history" && (
            <div className="mt-3">
              <input
                value={ttHistQuery}
                onChange={(e) => setTtHistQuery(e.target.value)}
                placeholder={t("履歴を検索")}
                aria-label={t("履歴を検索")}
                className="w-full rounded-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500"
              />
              <div className="mt-2 flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {t("{count}件", { count: ttWatchHist.length })}
                </span>
                <span className="flex-1" />
                <button
                  type="button"
                  className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-[11px] text-slate-700 dark:text-slate-200"
                  onClick={() => {
                    setTtWatchHist([]);
                    ttSave(TT_WHIST_KEY, []);
                  }}
                >
                  {t("履歴をすべて消す")}
                </button>
              </div>
              <div className="mt-2 space-y-1.5">
                {ttWatchHist
                  .filter((v) => !ttHistQuery.trim() || v.title.includes(ttHistQuery.trim()))
                  .map((v) => (
                    <div key={v.video_id} className="flex items-center gap-2 rounded-lg bg-slate-50 dark:bg-slate-900 px-2 py-1.5">
                      <img src={v.cover} alt="" className="h-10 w-10 rounded object-cover" loading="lazy" referrerPolicy="no-referrer" />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-1 block text-xs text-slate-700 dark:text-slate-200">{v.title}</span>
                        <span className="block text-[11px] text-slate-500">@{v.author?.unique_id ?? ""}</span>
                      </span>
                      <button
                        type="button"
                        className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] text-slate-600 dark:text-slate-300"
                        onClick={() => {
                          setTtWatchHist((prev) => {
                            const next = prev.filter((x) => x.video_id !== v.video_id);
                            ttSave(TT_WHIST_KEY, next);
                            return next;
                          });
                        }}
                      >
                        {t("削除")}
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {ttPanel === "follows" && (
            <div className="mt-3 space-y-1.5">
              <p className="text-[11px] text-slate-500">{t("この端末だけのリストです。タップするとTikTokで開きます。")}</p>
              {ttFollows.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("フォロー中の作者はいません。")}</p>}
              {ttFollows.map((author) => (
                <div key={author} className="flex items-center gap-2 rounded-lg bg-slate-50 dark:bg-slate-900 px-3 py-2">
                  <a
                    href={`https://www.tiktok.com/@${author}`}
                    target="_blank"
                    rel="noreferrer"
                    className="min-w-0 flex-1 truncate text-sm text-slate-800 dark:text-slate-100"
                  >
                    @{author}
                  </a>
                  <button
                    type="button"
                    className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] text-slate-600 dark:text-slate-300"
                    onClick={() => {
                      const next = ttFollows.filter((x) => x !== author);
                      setTtFollows(next);
                      ttSave(TT_FOLLOWS_KEY, next);
                    }}
                  >
                    {t("解除")}
                  </button>
                </div>
              ))}
            </div>
          )}

          {ttPanel === "settings" && (
            <div className="mt-3 space-y-4">
              <div>
                <h3 className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">{t("ミュートワード")}</h3>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <input
                    value={ttMuteInput}
                    onChange={(e) => setTtMuteInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && ttMuteInput.trim()) {
                        const next = [...new Set([...ttMuteWords, ttMuteInput.trim()])];
                        setTtMuteWords(next);
                        ttSave(TT_MUTEW_KEY, next);
                        setTtMuteInput("");
                      }
                    }}
                    placeholder={t("ミュートワードを追加")}
                    aria-label={t("ミュートワードを追加")}
                    className="w-44 rounded-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500"
                  />
                  {ttMuteWords.map((w) => (
                    <span key={w} className="inline-flex items-center gap-1 rounded-full bg-red-950 px-2.5 py-1 text-red-200">
                      {w}
                      <button
                        type="button"
                        aria-label={t("削除")}
                        onClick={() => {
                          const next = ttMuteWords.filter((x) => x !== w);
                          setTtMuteWords(next);
                          ttSave(TT_MUTEW_KEY, next);
                        }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
              {ttMuteAuthors.length > 0 && (
                <div>
                  <h3 className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">{t("ミュート中の作者")}</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {ttMuteAuthors.map((author) => (
                      <button
                        key={author}
                        type="button"
                        onClick={() => {
                          const next = ttMuteAuthors.filter((x) => x !== author);
                          setTtMuteAuthors(next);
                          ttSave(TT_MUTED_KEY, next);
                        }}
                        className="rounded-full bg-red-950 px-2.5 py-1 text-[11px] text-red-200"
                      >
                        @{author} <LucideGlyph name="x" size={12} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-600 dark:text-slate-300">{t("ループ再生")}</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = !ttLoop;
                    setTtLoop(next);
                    ttSave(TT_LOOP_KEY, next);
                  }}
                  className={`rounded-full px-3 py-1 ${ttLoop ? "bg-rose-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
                >
                  {ttLoop ? "ON" : "OFF"}
                </button>
              </div>
              {activeVideo && (
                <div>
                  <h3 className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">{t("表示中の動画のメモ")}</h3>
                  <input
                    value={ttMemos[activeVideo.video_id] ?? ""}
                    onChange={(e) => {
                      const next = { ...ttMemos, [activeVideo.video_id]: e.target.value };
                      setTtMemos(next);
                      ttSave(TT_MEMOS_KEY, next);
                    }}
                    placeholder={t("この動画のメモ")}
                    aria-label={t("この動画のメモ")}
                    className="w-full rounded-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* URL player (oEmbed, previous app kept intact)                       */
/* ------------------------------------------------------------------ */

interface OEmbed {
  title?: string;
  author_name?: string;
  author_url?: string;
  thumbnail_url?: string;
  html?: string;
}

interface HistoryItem {
  url: string;
  id: string;
  title: string;
  author: string;
  thumb?: string;
  at: number;
}

const HISTORY_KEY = "webos.tiktok.history";

function loadHistory(): HistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed))
        return parsed
          .filter((x): x is HistoryItem => !!x && typeof x === "object" && "id" in x)
          .map((x) => ({
            ...x,
            title: asText(x.title) ?? "",
            author: asText(x.author) ?? "",
            thumb: asText(x.thumb),
          }));
    }
  } catch {
    /* ignore */
  }
  return [];
}

function videoIdFromUrl(url: string): string | null {
  const m = url.match(/video\/(\d+)/) || url.match(/player\/v1\/(\d+)/);
  return m ? m[1] : null;
}

function playerSrc(id: string): string {
  return `https://www.tiktok.com/player/v1/${id}?music_info=1&description=1`;
}

/** oEmbed via the relay (proxy); direct fetch as fallback. */
async function fetchOEmbed(videoUrl: string): Promise<OEmbed> {
  const oe = `https://www.tiktok.com/oembed?url=${encodeURIComponent(videoUrl)}`;
  try {
    const r = await relayFetch(oe, { timeoutMs: 25000 });
    if (r.status !== 200) throw new Error(`oEmbed ${r.status}`);
    return JSON.parse(r.bodyText) as OEmbed;
  } catch {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 25000);
    try {
      const res = await fetch(oe, { signal: ctl.signal });
      if (!res.ok) throw new Error(`oEmbed ${res.status}`);
      return (await res.json()) as OEmbed;
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Share links (vm.tiktok.com / vt.tiktok.com) carry no video id and
 * oEmbed rejects them. Walk the redirect chain through the relay
 * (which returns 3xx + Location instead of following) to land on
 * the canonical /video/<id> URL. Best-effort: any failure returns
 * the input unchanged.
 */
async function resolveShortUrl(url: string): Promise<string> {
  let cur = url;
  for (let i = 0; i < 4; i++) {
    if (videoIdFromUrl(cur)) return cur;
    try {
      const r = await relayFetch(cur, { timeoutMs: 15000 });
      if (r.status >= 300 && r.status < 400) {
        const loc = r.headers.get("location");
        if (!loc) break;
        cur = new URL(loc, cur).toString();
        continue;
      }
    } catch {
      /* fall through with what we have */
    }
    break;
  }
  return cur;
}

function UrlPlayer() {
  const phone = usePhoneLayout();
  const [input, setInput] = useState("");
  const [current, setCurrent] = useState<HistoryItem | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>(() => loadHistory());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Free-tier daily cap (lib/rx), shared with the feed through
  // the ttCountedToday set: at the cap the player never mounts.
  const { pro: rxPro } = usePro();
  const [capBlocked, setCapBlocked] = useState(false);
  const [capPanelOpen, setCapPanelOpen] = useState(false);

  // The cap lifts as soon as the entitlement arrives in place.
  useEffect(() => {
    if (rxPro && capBlocked) {
      setCapBlocked(false);
      setCapPanelOpen(false);
    }
  }, [rxPro, capBlocked]);

  const play = async (rawUrl: string) => {
    // Share sheets paste text around the link — keep just the URL.
    const pasted = extractTtUrl(rawUrl);
    if (!pasted) return;
    setBusy(true);
    setError(null);
    try {
      const url = videoIdFromUrl(pasted) ? pasted : await resolveShortUrl(pasted);
      const data = await fetchOEmbed(url);
      const id = videoIdFromUrl(data.html ?? "") ?? videoIdFromUrl(url);
      if (!id) throw new Error(t("動画IDを特定できませんでした（URLを確認してください）"));
      // Free-tier cap: checked once the video id is known and
      // before the player mounts. A video already counted today
      // replays freely; a new one needs a free slot.
      if (!isProNow() && !ttCountedToday(id)) {
        if (!canWatch("tiktok")) {
          setCapBlocked(true);
          return;
        }
        recordWatch("tiktok");
        ttMarkCountedToday(id);
      }
      setCapBlocked(false);
      const item: HistoryItem = {
        url,
        id,
        title: asText(data.title) || t("(タイトルなし)"),
        author: asText(data.author_name) || "",
        thumb: asText(data.thumbnail_url),
        at: Date.now(),
      };
      setCurrent(item);
      setHistory((prev) => {
        const next = [item, ...prev.filter((h) => h.id !== id)].slice(0, 12);
        try {
          localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    } catch (e) {
      setError(
        e instanceof Error && isDevMode()
          ? t("読み込めませんでした（{e.message}）。非公開・削除済みの動画は読み込めません。", { "e.message": e.message })
          : t("読み込めませんでした。非公開・削除済みの動画は読み込めません。"),
      );
    } finally {
      setBusy(false);
    }
  };

  /* Manual offline acquisition (2027-01-01): paste a TikTok URL and
   * fetch the file into the on-device offline library (lib/ttOffline,
   * IndexedDB) so it plays with no network — even when TikTok's
   * online feed / API is unreachable (CORS / name resolution).
   * Counted against the same free-tier daily cap as watching
   * (lib/rx) at acquisition time: a Pro entitlement, or a video
   * already counted today, is free; a new video needs a free slot
   * before the download starts and is charged only once it lands. */
  const [offlineList, setOfflineList] = useState<TtOfflineMeta[]>([]);
  const [offlineSaveBusy, setOfflineSaveBusy] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ kind: "ok" | "info" | "error"; text: string } | null>(null);
  const [saveCapBlocked, setSaveCapBlocked] = useState(false);
  const [saveCapPanelOpen, setSaveCapPanelOpen] = useState(false);
  const [offlinePlay, setOfflinePlay] = useState<{ meta: TtOfflineMeta; url: string } | null>(null);
  const offlinePlayUrlRef = useRef<string | null>(null);
  const [online, setOnline] = useState<boolean>(
    () => typeof navigator === "undefined" || navigator.onLine !== false,
  );

  useEffect(() => {
    let live = true;
    void listTtOffline()
      .then((list) => {
        if (live) setOfflineList(list);
      })
      .catch(() => {});
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      live = false;
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  useEffect(
    () => () => {
      if (offlinePlayUrlRef.current) URL.revokeObjectURL(offlinePlayUrlRef.current);
      offlinePlayUrlRef.current = null;
    },
    [],
  );

  // The cap lifts as soon as the entitlement arrives in place.
  useEffect(() => {
    if (rxPro && saveCapBlocked) {
      setSaveCapBlocked(false);
      setSaveCapPanelOpen(false);
    }
  }, [rxPro, saveCapBlocked]);

  const stopOfflinePlay = () => {
    if (offlinePlayUrlRef.current) {
      URL.revokeObjectURL(offlinePlayUrlRef.current);
      offlinePlayUrlRef.current = null;
    }
    setOfflinePlay(null);
  };

  const saveOffline = async (rawUrl: string) => {
    const pasted = extractTtUrl(rawUrl);
    if (!pasted) return;
    setOfflineSaveBusy(true);
    setSaveNotice(null);
    setSaveCapBlocked(false);
    try {
      if (!online) {
        setSaveNotice({ kind: "error", text: t("オフラインのため取得できません。通信が回復してから保存してください。") });
        return;
      }
      const url = videoIdFromUrl(pasted) ? pasted : await resolveShortUrl(pasted);
      // oEmbed supplies title/cover/author; the download itself only
      // needs the page URL, so keep going when oEmbed is unreachable.
      let oe: OEmbed | null = null;
      try {
        oe = await fetchOEmbed(url);
      } catch {
        oe = null;
      }
      const id = videoIdFromUrl(oe?.html ?? "") ?? videoIdFromUrl(url);
      if (!id) throw new Error(t("動画IDを特定できませんでした（URLを確認してください）"));
      if (offlineList.some((m) => m.id === id)) {
        setSaveNotice({ kind: "info", text: t("この動画はすでにオフライン保存済みです。") });
        return;
      }
      const alreadyCounted = ttCountedToday(id);
      if (!isProNow() && !alreadyCounted && !canWatch("tiktok")) {
        setSaveCapBlocked(true);
        return;
      }
      const meta = await downloadTtOffline(
        ttOfflineSourceFromUrl({
          id,
          pageUrl: url,
          title: asText(oe?.title) ?? "",
          cover: asText(oe?.thumbnail_url) ?? "",
          authorName: asText(oe?.author_name) ?? "",
        }),
      );
      if (!isProNow() && !alreadyCounted) {
        recordWatch("tiktok");
        ttMarkCountedToday(id);
      }
      setOfflineList((prev) => [meta, ...prev.filter((x) => x.id !== meta.id)]);
      setSaveNotice({ kind: "ok", text: t("オフライン保存しました。通信がなくても再生できます。") });
    } catch (e) {
      setSaveNotice({
        kind: "error",
        text:
          e instanceof Error && isDevMode()
            ? t("オフライン保存できませんでした（{e.message}）。", { "e.message": e.message })
            : t("オフライン保存できませんでした。通信環境や動画のURLをご確認のうえ再試行してください。"),
      });
    } finally {
      setOfflineSaveBusy(false);
    }
  };

  const playSavedOffline = async (meta: TtOfflineMeta) => {
    try {
      const blob = await getTtOfflineBlob(meta.id);
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      if (offlinePlayUrlRef.current) URL.revokeObjectURL(offlinePlayUrlRef.current);
      offlinePlayUrlRef.current = url;
      setOfflinePlay({ meta, url });
    } catch {
      setSaveNotice({ kind: "error", text: t("保存した動画を読み込めませんでした。") });
    }
  };

  const removeSavedOffline = async (id: string) => {
    try {
      await deleteTtOffline(id);
    } catch {
      /* still drop it from the list below */
    }
    setOfflineList((prev) => prev.filter((x) => x.id !== id));
    if (offlinePlay?.meta.id === id) stopOfflinePlay();
  };

  return (
    <div className="relative h-full bg-slate-950 text-slate-100">
      <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl px-3 py-3">
        <p className="text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
          {t("動画のURLを貼ると公式プレイヤーで再生します。共有リンク（vm.tiktok.com の短縮URL）もそのまま貼れます。")}</p>
        <p className="mt-1 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">
          {t("「オフライン保存」を押すと動画を端末に保存し、通信がなくても再生できます（無料プランでは取得も1日の視聴枠に数えます）。")}</p>

        <form
          className={`mt-3 flex gap-2 ${phone ? "flex-col" : "flex-row"}`}
          onSubmit={(e) => {
            e.preventDefault();
            void play(input);
          }}
        >
          <label htmlFor="tiktok-url-input" className="flex shrink-0 items-center text-[13px] font-medium text-slate-600 dark:text-slate-300">
            {t("動画のURL")}</label>
          <input
            id="tiktok-url-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="https://www.tiktok.com/@user/video/…"
            aria-label={t("動画のURL")}
            className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-50 dark:bg-slate-900 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
          />
          <div className="flex shrink-0 gap-2">
            <button type="submit" disabled={busy || offlineSaveBusy} className="shrink-0 rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50">
              {busy ? t("読み込み中…") : t("再生")}
            </button>
            <button
              type="button"
              disabled={busy || offlineSaveBusy}
              onClick={() => void saveOffline(input)}
              className="shrink-0 rounded-lg border border-sky-600 px-4 py-2.5 text-sm font-semibold text-sky-300 hover:bg-sky-950 disabled:opacity-50"
            >
              {offlineSaveBusy ? t("保存中…") : t("オフライン保存")}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-3 rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
        )}

        {saveNotice && (
          <div
            role="status"
            className={`mt-3 rounded-lg border px-4 py-3 text-sm ${
              saveNotice.kind === "error"
                ? "border-red-900/60 bg-red-950/40 text-red-200"
                : saveNotice.kind === "ok"
                  ? "border-emerald-900/60 bg-emerald-950/40 text-emerald-200"
                  : "border-slate-700/80 bg-slate-900/60 text-slate-200"
            }`}
          >
            {saveNotice.text}
          </div>
        )}

        {saveCapBlocked && (
          <div className="mt-4 flex flex-col items-center gap-3 rounded-lg border border-slate-700/80 bg-slate-900/50 px-4 py-6 text-center">
            <p className="text-sm text-slate-200">{t("今日の無料分は終了しました")}</p>
            {saveCapPanelOpen ? (
              <div className="w-full max-w-md text-left">
                <RxUnlockPanel />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSaveCapPanelOpen(true)}
                className="rounded-full bg-slate-800 px-5 py-2.5 text-sm text-slate-100 hover:bg-slate-700"
              >
                {t("制限を解除する")}</button>
            )}
          </div>
        )}

        {capBlocked && (
          <div className="mt-4 flex flex-col items-center gap-3 px-4 py-6 text-center">
            <p className="text-sm text-slate-200">{t("今日の無料分は終了しました")}</p>
            {capPanelOpen ? (
              <div className="w-full max-w-md text-left">
                <RxUnlockPanel />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setCapPanelOpen(true)}
                className="rounded-full bg-slate-800 px-5 py-2.5 text-sm text-slate-100 hover:bg-slate-700"
              >
                {t("制限を解除する")}</button>
            )}
          </div>
        )}

        {current && !capBlocked && (
          <div className="mt-4">
            <div className={`mx-auto ${phone ? "max-w-[340px]" : "max-w-[360px]"}`}>
              <div className="relative w-full overflow-hidden rounded-xl bg-black" style={{ aspectRatio: "325 / 578" }}>
                <iframe
                  key={current.id}
                  ref={(el) => {
                    if (!el) return;
                    // The shell's COEP: credentialless blocks this
                    // cross-origin frame (TikTok sends no CORP)
                    // unless the iframe opts into credentialless
                    // mode. The attribute must be set BEFORE the
                    // navigation starts, so src is assigned here —
                    // after the attribute — never as a JSX prop.
                    el.setAttribute("credentialless", "");
                    const want = playerSrc(current.id);
                    if (el.getAttribute("src") !== want) el.src = want;
                  }}
                  className="absolute inset-0 h-full w-full"
                  allow="fullscreen; encrypted-media; picture-in-picture"
                  allowFullScreen
                  title={current.title}
                />
              </div>
            </div>
            <p className="mt-2 line-clamp-2 text-center text-sm text-slate-600 dark:text-slate-300">{current.title}</p>
            {current.author && <p className="text-center text-xs text-slate-500">{current.author}</p>}
          </div>
        )}

        <div className="mt-6">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-600 dark:text-slate-300">{t("オフライン保存した動画")}</h2>
            {offlineList.length > 0 && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t("合計{size}・{count}件", {
                  size: fmtBytes(offlineList.reduce((a, m) => a + m.size, 0)),
                  count: offlineList.length,
                })}
              </span>
            )}
          </div>
          {!online && (
            <p className="mb-2 rounded-lg border border-amber-900/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
              {t("オフラインです。保存済みの動画は再生できます。")}</p>
          )}
          {offlineList.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t("まだオフライン保存した動画はありません。URLを貼って「オフライン保存」を押すと、通信がなくても再生できます。")}</p>
          ) : (
            <div className={`grid gap-2 ${phone ? "grid-cols-2" : "grid-cols-3"}`}>
              {offlineList.map((m) => (
                <div key={m.id} className="overflow-hidden rounded-lg border border-slate-700/80 bg-slate-100 dark:bg-slate-800/60">
                  <button type="button" className="block w-full text-left" onClick={() => void playSavedOffline(m)}>
                    {m.cover ? (
                      <img
                        src={m.cover}
                        alt=""
                        className="h-28 w-full object-cover"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          // Offline (or a hot-link refusal): drop the broken
                          // thumbnail instead of showing the browser's
                          // broken-image icon over the saved card.
                          e.currentTarget.style.display = "none";
                        }}
                      />
                    ) : (
                      <span className="flex h-28 w-full items-center justify-center bg-slate-100 dark:bg-slate-800 text-2xl"><LucideGlyph name="music" size={24} /></span>
                    )}
                    <span className="line-clamp-2 block px-2 py-1.5 text-xs leading-snug text-slate-700 dark:text-slate-200">
                      {m.title || t("(タイトルなし)")}</span>
                    <span className="block px-2 pb-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {fmtBytes(m.size)}・{new Date(m.savedAt).toLocaleDateString()}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeSavedOffline(m.id)}
                    className="w-full bg-slate-50 dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-500 dark:text-slate-400"
                  >
                    {t("削除する")}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {history.length > 0 && (
          <div className="mt-6">
            <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("最近再生した動画")}</h2>
            <div className={`grid gap-2 ${phone ? "grid-cols-2" : "grid-cols-3"}`}>
              {history.map((h) => (
                <button
                  key={h.id}
                  className="overflow-hidden rounded-lg border border-slate-700/80 bg-slate-100 dark:bg-slate-800/60 text-left hover:border-sky-700"
                  onClick={() => {
                    setInput(h.url);
                    setCurrent(h);
                    setError(null);
                  }}
                >
                  {h.thumb ? (
                    <img src={h.thumb} alt="" className="h-28 w-full object-cover" loading="lazy" />
                  ) : (
                    <span className="flex h-28 w-full items-center justify-center bg-slate-100 dark:bg-slate-800 text-2xl"><LucideGlyph name="music" size={24} /></span>
                  )}
                  <span className="block px-2 py-1.5">
                    <span className="line-clamp-2 block text-xs leading-snug text-slate-700 dark:text-slate-200">{h.title}</span>
                    {h.author && <span className="mt-0.5 block truncate text-[11px] text-slate-500">{h.author}</span>}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      </div>
      {offlinePlay && (
        <div className="absolute inset-0 z-40 flex flex-col bg-black">
          <div className="flex items-center gap-2 px-3 py-2">
            <span className="line-clamp-1 flex-1 text-left text-xs text-slate-300">{offlinePlay.meta.title || t("(タイトルなし)")}</span>
            <span className="shrink-0 rounded-full bg-emerald-900/60 px-2 py-0.5 text-[10px] text-emerald-200">{t("オフライン再生")}</span>
            <button
              type="button"
              onClick={stopOfflinePlay}
              className="shrink-0 rounded-full bg-slate-800 px-3 py-1.5 text-xs text-slate-200"
            >
              {t("閉じる")}
            </button>
          </div>
          <video
            src={offlinePlay.url}
            controls
            autoPlay
            playsInline
            className="min-h-0 w-full flex-1 object-contain"
          />
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* App shell: feed / URL player tabs                                   */
/* ------------------------------------------------------------------ */

/** First-launch genre picker (also re-opened from the header). */
function TtPrefsPicker({
  initial,
  onDone,
}: {
  initial: string[];
  onDone: (cats: string[]) => void;
}) {
  const [sel, setSel] = useState<string[]>(initial);
  return (
    <div className="flex h-full flex-col items-center gap-4 overflow-y-auto bg-slate-950 px-5 py-6">
      <LucideGlyph name="music" size={36} />
      <h2 className="text-center text-base font-bold text-slate-800 dark:text-slate-100">
        {t("好きなジャンルを選んでください")}</h2>
      <p className="max-w-sm text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {t("選んだジャンルと、いいねした動画の傾向をもとに、おすすめの並び順が変わります。設定はこの端末の中だけに保存されます（外部には送信されません）。")}</p>
      <div className="w-full max-w-md">
        <GenreGrid value={sel} onChange={setSel} variant="tt" />
      </div>
      <div className="flex items-center gap-3 pb-2">
        <button
          type="button"
          onClick={() => onDone(sel)}
          className="rounded-lg bg-rose-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-rose-500"
        >
          {sel.length > 0 ? t("この内容で始める（{sel.length}件）", { "sel.length": sel.length }) : t("この内容で始める")}
        </button>
        <button
          type="button"
          onClick={() => onDone([])}
          className="text-xs text-slate-500 dark:text-slate-400 underline"
        >
          {t("スキップ")}</button>
      </div>
    </div>
  );
}

export default function TikTokApp() {
  const phone = usePhoneLayout();
  const [tab, setTab] = useState<"feed" | "url">("feed");
  const [prefs, setPrefs] = useState<TtPrefs | null>(() => loadTtPrefs());
  const [pickerOpen, setPickerOpen] = useState(false);
  const applyPrefs = useCallback((cats: string[]) => {
    const p: TtPrefs = { categories: cats, done: true };
    saveTtPrefs(p);
    setPrefs(p);
    setPickerOpen(false);
  }, []);
  // Bumping feedKey remounts the feed = a fresh batch of videos.
  // The button lives in the header: a floating one inside the feed
  // overlapped the right rail (measured in the v3.0 screenshots).
  const [feedKey, setFeedKey] = useState(0);
  // Feed region: saved choice wins, else the device's location
  // (timeZone/language). Part of the FeedView key, so changing it
  // remounts the feed with a clean slate — no stale-region videos
  // or in-flight loads can leak across.
  const [region, setRegion] = useState<string>(() => initialRegion());
  const changeRegion = useCallback((r: string) => {
    try {
      localStorage.setItem(REGION_KEY, r);
    } catch {
      /* ignore */
    }
    setRegion(r);
  }, []);

  // First launch: ask for favourite genres before the feed.
  if (!prefs?.done) {
    return (
      <div className="h-full bg-slate-950">
        <TtPrefsPicker initial={[]} onDone={applyPrefs} />
      </div>
    );
  }

  return (
    <div className="relative flex h-full flex-col bg-slate-950 text-slate-100">
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 dark:border-slate-800 px-3 py-2">
        <LucideGlyph name="music" size={20} />
        <h1 className="text-base font-bold">TikTok</h1>
        {!phone && (
          <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-500 dark:text-slate-400">
            {t("ログインなしで視聴")}</span>
        )}
        {tab === "feed" && (
          <button
            type="button"
            onClick={() => setFeedKey((k) => k + 1)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:bg-slate-800"
            title={t("新しい動画に入れ替える")}
          >
            {t("↻ 更新")}</button>
        )}
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:bg-slate-800"
          title={t("好きなジャンルを選び直す")}
        >
          {<I18nText jp={"好み"} />}</button>
        <div className="ml-auto flex overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab("feed")}
            className={`px-3 py-1.5 whitespace-nowrap ${tab === "feed" ? "bg-rose-600 text-white" : "bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300"}`}
          >
            {t("おすすめ")}</button>
          <button
            type="button"
            onClick={() => setTab("url")}
            className={`px-3 py-1.5 whitespace-nowrap ${tab === "url" ? "bg-rose-600 text-white" : "bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300"}`}
          >
            {t("URLで再生")}</button>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        {tab === "feed" ? (
          // Desktop: a centred phone-width column, like TikTok web.
          // Phone: the column is the full width anyway.
          <div className="mx-auto h-full w-full max-w-[480px]">
            <FeedView
              key={`${feedKey}:${region}`}
              region={region}
              onRegionChange={changeRegion}
              prefsCats={prefs.categories}
            />
          </div>
        ) : (
          <UrlPlayer />
        )}
      </div>
      {pickerOpen && (
        <div className="absolute inset-0 z-30">
          <TtPrefsPicker initial={prefs.categories} onDone={applyPrefs} />
        </div>
      )}
    </div>
  );
}
