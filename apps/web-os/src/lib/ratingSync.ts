import { markRatingSentIfCurrent, pendingRatings } from "./appRatings";
import { gateFetch, relayEndpoint } from "./proxyGate";
import { deviceHash } from "./feedbackReplies";

/**
 * Rating delivery (2026-12-01): uploads the on-device app ratings
 * (lib/appRatings) to the relay so the developer actually receives
 * them. Each pending entry is POSTed to the relay /feedback route
 * with kind:"rating"; the relay files it under a separate "rating/"
 * KV prefix, distinct from improvement notes, and the entry's
 * client id makes the write idempotent — so a retry after a lost
 * response overwrites instead of duplicating.
 *
 * Failure policy: entries stay flagged unsent and are retried on
 * the next flush (app start, the `online` event, right after a new
 * rating is saved, or when the Feedback app opens). The first
 * failure stops the round so an offline device doesn't burn through
 * the queue with doomed requests.
 *
 * Late low-rating comments (2026-12-02): the prompt sends the
 * rating the moment a star is tapped, and a 1–2 star reason can be
 * attached to the same entry afterwards (updateRatingComment
 * flips it back to unsent). Two guards keep that race safe:
 *  - an entry is marked sent via markRatingSentIfCurrent, i.e.
 *    only when its stored comment still equals the snapshot that
 *    was POSTed; a reason attached mid-flight leaves it pending
 *    and the flush loops for another round, re-POSTing the SAME
 *    id (relay overwrites — never a duplicate record);
 *  - a flush requested while one is already running is not
 *    dropped: it sets a flag and the running flush loops again.
 *
 * 2026-12-31 owner report (「評価とフィードバックが届かない」): the
 * InstaBox-only (public home/hub) build now sends ratings through the
 * SAME relay /feedback data route as every other flavor (gate token +
 * allowed Origin; the proxy relay stays off for that flavor — only
 * this data route is used). The 2026-12 karte の「this edition never
 * contacts the relay」 check is gone.
 */

const RATINGS_URL = relayEndpoint("/feedback");
/** Upper bound on re-POST rounds within one flush call; anything
 *  still pending afterwards stays queued for the next trigger. */
const MAX_FLUSH_ROUNDS = 5;

let flushing = false;
let flushAgain = false;
let listenerArmed = false;

export async function flushPendingRatings(): Promise<void> {
  if (flushing) {
    // A rating (or its late comment) landed while a flush is in
    // flight — make the running flush take another round instead
    // of dropping this request on the floor.
    flushAgain = true;
    return;
  }
  if (pendingRatings().length === 0) return;
  flushing = true;
  try {
    for (let round = 0; round < MAX_FLUSH_ROUNDS; round++) {
      flushAgain = false;
      const pending = pendingRatings();
      if (pending.length === 0) return;
      // dh lets an owner reply reach this device as a notification
      // (lib/feedbackReplies); omitted if hashing is unavailable.
      const dh = await deviceHash().catch(() => undefined);
      for (const r of pending) {
        if (!r.id) continue;
        const commentSnapshot = r.comment ?? "";
        let res: Response;
        try {
          res = await gateFetch(RATINGS_URL, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              kind: "rating",
              ...(dh ? { dh } : {}),
              id: r.id,
              appId: r.appId,
              score: r.score,
              appVersion: r.appVersion ?? "",
              at: r.at,
              // Optional low-rating reason (score 1–2 only, set by
              // lib/appRatings); omitted when empty.
              ...(commentSnapshot ? { comment: commentSnapshot } : {}),
            }),
          });
        } catch {
          return; // offline / relay unreachable — retry on a later flush
        }
        if (!res.ok) return; // leave the rest queued
        markRatingSentIfCurrent(r.id, commentSnapshot);
      }
      // Another round is needed only when something is still
      // pending (a comment attached mid-flight) or a flush was
      // requested while this one ran.
      if (!flushAgain && pendingRatings().length === 0) return;
    }
  } finally {
    flushing = false;
  }
}

/** Arm the online-recovery flush once (called from the shell). */
export function initRatingSync(): void {
  if (listenerArmed) return;
  listenerArmed = true;
  window.addEventListener("online", () => {
    void flushPendingRatings();
  });
  void flushPendingRatings();
}
