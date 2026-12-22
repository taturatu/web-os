/**
 * feedAlgo — shared on-device behavioural signal store for the
 * algorithmic おすすめ feeds (TikTok / Instagram / YouTube Shorts).
 *
 * What this is: the missing half of the local recommenders. The apps
 * already rank by explicit likes and by the picked interest genres;
 * this module accumulates what the user actually DOES — finishes a
 * video, watches most of it, opens a detail view, saves an item, or
 * flicks past in under a couple of seconds — into per-author and
 * per-topic weights, stored only on the device (there is no account
 * to send them to). Callers fold `feedSignalScore()` into their
 * existing ranker as ONE ingredient among several: picked interests
 * stay a soft reference, never a hard filter, and with too few
 * recorded events the score is 0 so the feed keeps its previous
 * ordering untouched.
 *
 * Freshness: weights decay with a 14-day half-life (applied lazily
 * on load/record), so last month's binge does not pin the feed
 * forever. Per-key values are clamped and the maps are capped, so
 * the store stays a few KB no matter how long the app is used.
 */

export type FeedSignalKind =
  | "complete" // watched to the end (or >= 90%)
  | "long" // watched >= 50%
  | "some" // watched 20-50%
  | "skip" // left almost immediately (< 20% and < ~3s)
  | "open" // opened the detail view / watched deliberately
  | "save"; // saved / bookmarked the item

const KIND_WEIGHT: Record<FeedSignalKind, number> = {
  complete: 2.0,
  long: 1.0,
  some: 0.25,
  skip: -1.0,
  open: 1.25,
  save: 2.0,
};

export interface FeedSignals {
  authors: Record<string, number>;
  topics: Record<string, number>;
  events: number;
  updatedAt: number;
}

const EMPTY: FeedSignals = { authors: {}, topics: {}, events: 0, updatedAt: 0 };

const HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1000;
const KEY_MIN = -8;
const KEY_MAX = 24;
const MAP_CAP = 240;
/** Below this many recorded events the feed is not yet "learned". */
export const FEED_SIGNAL_MIN_EVENTS = 4;

const cache = new Map<string, FeedSignals>();

function keyOf(app: string): string {
  return `webos.feedalgo.${app}.v1`;
}

function decayed(sig: FeedSignals, now: number): FeedSignals {
  if (!sig.updatedAt || now <= sig.updatedAt) return sig;
  const f = Math.pow(0.5, (now - sig.updatedAt) / HALF_LIFE_MS);
  if (f > 0.999) return sig;
  const scale = (m: Record<string, number>) => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(m)) {
      const nv = v * f;
      if (Math.abs(nv) >= 0.05) out[k] = nv;
    }
    return out;
  };
  return { ...sig, authors: scale(sig.authors), topics: scale(sig.topics) };
}

export function loadFeedSignals(app: string): FeedSignals {
  const hit = cache.get(app);
  if (hit) return hit;
  let sig: FeedSignals = { ...EMPTY, authors: {}, topics: {} };
  try {
    const raw = localStorage.getItem(keyOf(app));
    if (raw) {
      const j = JSON.parse(raw) as Partial<FeedSignals>;
      if (j && typeof j === "object") {
        sig = {
          authors: j.authors && typeof j.authors === "object" ? j.authors : {},
          topics: j.topics && typeof j.topics === "object" ? j.topics : {},
          events: typeof j.events === "number" ? j.events : 0,
          updatedAt: typeof j.updatedAt === "number" ? j.updatedAt : 0,
        };
      }
    }
  } catch {
    /* storage blocked: signals simply stay empty */
  }
  sig = decayed(sig, Date.now());
  cache.set(app, sig);
  return sig;
}

function saveFeedSignals(app: string, sig: FeedSignals) {
  cache.set(app, sig);
  try {
    localStorage.setItem(keyOf(app), JSON.stringify(sig));
  } catch {
    /* quota/blocked: keep the in-memory copy only */
  }
}

function bump(map: Record<string, number>, key: string, w: number) {
  if (!key) return;
  const next = (map[key] ?? 0) + w;
  map[key] = Math.max(KEY_MIN, Math.min(KEY_MAX, next));
  const keys = Object.keys(map);
  if (keys.length > MAP_CAP) {
    keys
      .sort((a, b) => Math.abs(map[a]) - Math.abs(map[b]))
      .slice(0, keys.length - MAP_CAP)
      .forEach((k) => delete map[k]);
  }
}

/**
 * Record one behavioural event. `author` is the item's author id /
 * handle (lowercased by the caller, matching the app's own taste
 * keys); `topics` are genre names and/or hashtags for the item.
 */
export function recordFeedSignal(
  app: string,
  ev: { kind: FeedSignalKind; author?: string; topics?: string[] },
): void {
  const w = KIND_WEIGHT[ev.kind];
  if (!w) return;
  const now = Date.now();
  const sig = decayed(loadFeedSignals(app), now);
  const authors = { ...sig.authors };
  const topics = { ...sig.topics };
  if (ev.author) bump(authors, ev.author, w);
  for (const t of ev.topics ?? []) bump(topics, t, w);
  saveFeedSignals(app, {
    authors,
    topics,
    events: sig.events + 1,
    updatedAt: now,
  });
}

/** True once enough behaviour has accumulated to steer ranking. */
export function hasFeedSignals(sig: FeedSignals): boolean {
  return sig.events >= FEED_SIGNAL_MIN_EVENTS;
}

/**
 * Behavioural score for one item. Author affinity dominates (the
 * strongest observed signal), topics add a capped sum. Returns 0
 * when there is not enough history yet, so callers can add this
 * straight into their existing score without changing cold-start
 * behaviour.
 */
export function feedSignalScore(
  sig: FeedSignals,
  author: string | undefined,
  topics: string[],
): number {
  if (!hasFeedSignals(sig)) return 0;
  let s = 0;
  if (author) {
    const a = sig.authors[author] ?? 0;
    s += Math.max(-6, Math.min(12, a));
  }
  let t = 0;
  for (const topic of topics) t += sig.topics[topic] ?? 0;
  s += Math.max(-6, Math.min(12, t));
  return s;
}
