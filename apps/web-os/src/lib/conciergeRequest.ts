/**
 * Hand-off channel from the desktop AI-concierge widget to the
 * AI concierge app: the widget stashes the request text and
 * opens the app; the app consumes the stash on mount, and also
 * listens for the live event while it is already open. Same
 * shape as the share-to-Notepad stash in lib/share.ts:
 * sessionStorage + CustomEvent, consumed exactly once, with a
 * 60-second freshness window so a stale request never replays
 * on a later launch.
 */

const STASH_KEY = "webos.conciergeRequest.v1";
export const CONCIERGE_REQUEST_EVENT = "webos:concierge-request";

export interface ConciergeRequest {
  text: string;
  at: number;
}

/** Stash a request for the concierge app and notify a live
 *  instance (if one is open) through the event. */
export function stashConciergeRequest(text: string): void {
  const req: ConciergeRequest = { text, at: Date.now() };
  try {
    sessionStorage.setItem(STASH_KEY, JSON.stringify(req));
  } catch {
    /* storage unavailable: the live event below may still land */
  }
  window.dispatchEvent(
    new CustomEvent(CONCIERGE_REQUEST_EVENT, { detail: req }),
  );
}

/** Consume a pending widget request (the concierge app calls
 *  this on mount and on the live event). Each stash is taken
 *  once. Returns the request text, or null when there is no
 *  fresh pending request. */
export function takeConciergeRequest(): string | null {
  try {
    const raw = sessionStorage.getItem(STASH_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(STASH_KEY);
    const p = JSON.parse(raw) as ConciergeRequest;
    if (typeof p?.text !== "string" || !p.text.trim()) return null;
    if (Date.now() - (p.at ?? 0) > 60_000) return null;
    return p.text;
  } catch {
    return null;
  }
}
