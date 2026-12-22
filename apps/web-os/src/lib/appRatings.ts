import { useEffect, useState } from "react";

/**
 * Per-app 5-step ratings (2026-12-01; started as a 3-step scale
 * and widened to 5 steps the same day, user request. The prompt's
 * presentation — star picker in a centered card, pick-then-send —
 * is this OS's own design).
 *
 * The shell (components/ShellOverlays AppRatingPrompt) asks at most
 * once per session per app — after 45 s of foreground use, or right
 * after a window that was used for 5 s+ is closed — and the answer
 * lands here. The Feedback app aggregates and displays them locally
 * (per-app average, distribution, recent history).
 *
 * Delivery (2026-12-01, user request "実際に送るようにして"):
 * every rating saved since this change carries a client-generated
 * `id` and a `sent` flag, and lib/ratingSync uploads unsent entries
 * to the relay's /feedback endpoint as {kind:"rating", ...}. The
 * relay stores them under its own "rating/" KV prefix (never in
 * the improvement-note inbox). Entries saved before this change
 * have no id — they stay on-device only and are never uploaded.
 * Only the rating itself is sent (app id, score, app version,
 * timestamp); no user / device identifiers ride along.
 *
 * Low-rating comments (2026-12-02, user request): when the user
 * picks 1–2 stars, the prompt offers an optional text field
 * ("どのようなところが良くないか、よければ書いてください"). The text is
 * stored on the entry as `comment` and uploaded with the rating;
 * it is never attached to ratings of 3+.
 *
 * Instant send + late comment (2026-12-02, user request): the
 * prompt now saves/uploads the rating the moment a star is tapped
 * (saveRating returns the entry id), and for 1–2 stars the reason
 * field appears afterwards in the same widget. Sending the reason
 * calls updateRatingComment, which attaches the text to the SAME
 * entry and flips it back to unsent; ratingSync re-POSTs it under
 * the same id, so the relay overwrites the same KV record — the
 * rating never duplicates, it just gains its comment.
 *
 * Storage: localStorage (per-user namespaced via lib/users) under
 * "webos.feedback.ratings.v1", newest last, capped at 300 entries
 * (oldest are dropped first). The key and the entry shape are
 * backward compatible: id / sent / appVersion are additive fields.
 */
export type RatingScore = 1 | 2 | 3 | 4 | 5;

export interface AppRating {
  appId: string;
  /** 5-step scale: 1 = とてもいまいち … 5 = とても良い */
  score: RatingScore;
  at: number;
  /** Client-generated id (also the relay-side dedupe key). Absent on
   *  entries saved before rating delivery existed. */
  id?: string;
  /** True once the relay has accepted this rating. */
  sent?: boolean;
  /** Version of the rated app at rating time (apps/appVersions). */
  appVersion?: string;
  /** Optional free-text reason, offered only for low ratings
   *  (score 1–2, 2026-12-02 user request). Absent on ratings saved
   *  before this change and on ratings of 3+; capped at
   *  RATING_COMMENT_MAX characters. */
  comment?: string;
}

/** Maximum length of a low-rating comment (client + relay agree). */
export const RATING_COMMENT_MAX = 1000;

/** Trim + cap a low-rating comment; returns "" when unusable. */
export function sanitizeRatingComment(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.trim().slice(0, RATING_COMMENT_MAX);
}

export const RATINGS_KEY = "webos.feedback.ratings.v1";
const MAX_RATINGS = 300;

const listeners = new Set<() => void>();

function isRating(v: unknown): v is AppRating {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.appId === "string" &&
    typeof r.score === "number" &&
    Number.isInteger(r.score) &&
    r.score >= 1 &&
    r.score <= 5 &&
    typeof r.at === "number"
  );
}

/**
 * Legacy migration (3-step era): entries saved by the original
 * 3-step build carry no `id` and their scores are on the old scale
 * (1 = いまいち, 2 = ふつう, 3 = 良い). They are remapped onto the
 * 5-step scale preserving the endpoints and the middle
 * (1 → 1, 2 → 3, 3 → 5), given a legacy id, and marked sent —
 * pre-delivery entries are never uploaded (see header). The
 * migrated array is written back once, so the remap can never be
 * applied twice.
 */
const LEGACY_REMAP: Record<number, RatingScore> = { 1: 1, 2: 3, 3: 5 };

function migrateLegacy(ratings: AppRating[]): AppRating[] {
  let changed = false;
  const out = ratings.map((r, i) => {
    if (typeof r.id === "string") return r;
    changed = true;
    return {
      ...r,
      score: LEGACY_REMAP[r.score] ?? r.score,
      id: `legacy-${r.at}-${i}`,
      sent: true,
    };
  });
  if (changed) {
    try {
      localStorage.setItem(RATINGS_KEY, JSON.stringify(out.slice(-MAX_RATINGS)));
    } catch {
      /* write-back is best-effort; in-memory values are already migrated */
    }
  }
  return out;
}

export function loadRatings(): AppRating[] {
  try {
    const raw = localStorage.getItem(RATINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return migrateLegacy(parsed.filter(isRating).slice(-MAX_RATINGS));
      }
    }
  } catch {
    /* storage blocked / corrupt — treat as no ratings yet */
  }
  return [];
}

function saveAll(ratings: AppRating[]): void {
  try {
    localStorage.setItem(RATINGS_KEY, JSON.stringify(ratings.slice(-MAX_RATINGS)));
  } catch {
    /* storage full/blocked — ratings are a nicety, never fatal */
  }
  listeners.forEach((fn) => fn());
}

function makeRatingId(at: number): string {
  return `r${at.toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function saveRating(
  appId: string,
  score: RatingScore,
  appVersion?: string,
  comment?: string,
): string {
  const at = Date.now();
  const entry: AppRating = { appId, score, at, id: makeRatingId(at), sent: false };
  if (appVersion) entry.appVersion = appVersion;
  // Comments exist only for low ratings (1–2): a comment passed
  // alongside a 3+ rating is dropped here, so a stale draft can
  // never ride along with a good rating.
  if (score <= 2) {
    const clean = sanitizeRatingComment(comment);
    if (clean) entry.comment = clean;
  }
  saveAll([...loadRatings(), entry]);
  // The id lets the caller attach a late low-rating comment to
  // this exact entry (updateRatingComment) — the relay-side KV key
  // is derived from it, so the follow-up POST overwrites in place.
  return entry.id as string;
}

/**
 * Attach (or replace) the low-rating reason on an existing entry
 * and queue it for re-delivery under the same id (2026-12-02).
 * Returns false when there is nothing to do: unknown id, a rating
 * of 3+ (comments never attach there), or an empty text. The entry
 * is flipped back to unsent even if the first upload already
 * landed — ratingSync's next flush re-POSTs it and the relay
 * overwrites the same "rating/<id>" record.
 */
export function updateRatingComment(id: string, comment: string): boolean {
  const clean = sanitizeRatingComment(comment);
  if (!clean) return false;
  const ratings = loadRatings();
  const idx = ratings.findIndex((r) => r.id === id);
  if (idx < 0) return false;
  if (ratings[idx].score > 2) return false;
  if (ratings[idx].comment === clean && ratings[idx].sent !== true) return true;
  const next = [...ratings];
  next[idx] = { ...next[idx], comment: clean, sent: false };
  saveAll(next);
  return true;
}

/** Ratings still waiting to be delivered to the relay (id-carrying
 *  entries not yet accepted). Legacy id-less entries are excluded —
 *  they predate delivery and stay local. */
export function pendingRatings(): AppRating[] {
  return loadRatings().filter((r) => typeof r.id === "string" && r.sent !== true);
}

export function markRatingsSent(ids: readonly string[]): void {
  if (ids.length === 0) return;
  const done = new Set(ids);
  saveAll(loadRatings().map((r) => (r.id && done.has(r.id) ? { ...r, sent: true } : r)));
}

/**
 * Mark one entry sent ONLY if its stored comment still matches
 * the snapshot that was actually POSTed (2026-12-02, race guard
 * for the late-comment flow): if the user attached a reason while
 * the first upload was in flight, the stored comment differs from
 * the snapshot — the entry then stays unsent and ratingSync's next
 * round re-POSTs it (same id, relay overwrites). Returns true when
 * the entry is now marked sent (or no longer exists).
 */
export function markRatingSentIfCurrent(id: string, commentSnapshot: string): boolean {
  const ratings = loadRatings();
  const entry = ratings.find((r) => r.id === id);
  if (!entry) return true;
  if ((entry.comment ?? "") !== commentSnapshot) return false;
  if (entry.sent === true) return true;
  saveAll(ratings.map((r) => (r.id === id ? { ...r, sent: true } : r)));
  return true;
}

export function clearRatings(): void {
  saveAll([]);
}

/** Live view of the stored ratings (same-tab saves + cross-tab storage events). */
export function useAppRatings(): AppRating[] {
  const [ratings, setRatings] = useState<AppRating[]>(() => loadRatings());
  useEffect(() => {
    const fn = () => setRatings(loadRatings());
    listeners.add(fn);
    const onStorage = (e: StorageEvent) => {
      if (e.key && e.key.endsWith(RATINGS_KEY)) fn();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(fn);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return ratings;
}

/**
 * Label for each step, shared by the prompt card and the Feedback
 * app. Presentation is star-based (see ratingStars): the prompt
 * shows a 5-star row the user taps to pick, with the step's label
 * shown live underneath — an original presentation for this OS.
 */
export const RATING_STEPS: { score: RatingScore; label: string }[] = [
  { score: 5, label: "とても良い" },
  { score: 4, label: "良い" },
  { score: 3, label: "ふつう" },
  { score: 2, label: "いまいち" },
  { score: 1, label: "とてもいまいち" },
];

export function ratingStep(score: number): { label: string; score: number } {
  const step = RATING_STEPS.find((s) => s.score === score) ?? RATING_STEPS[2];
  return { label: step.label, score: step.score };
}
