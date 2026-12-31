import { saveRating, type RatingScore } from "./appRatings";
import { flushPendingRatings } from "./ratingSync";
import { runningBuildId } from "./appUpdates";
import { gateFetch, relayEndpoint } from "./proxyGate";
import { trackFeedbackSubmit } from "./activityAnalytics";

/**
 * Quick "ひとこと評価" (2026-12-31 owner request: 「みんなから評価とか
 * フィードバックを貰いたい」).
 *
 * A small corner card (components/QuickFeedbackCard) asks every so
 * often: 「使ってみてどう？」 — ★1〜5, optional tag chips, an optional
 * one-line note. It reuses ONLY the existing delivery paths:
 *
 *   - the star score is saved with lib/appRatings' saveRating("general",
 *     …) and delivered by lib/ratingSync → relay POST /feedback
 *     {kind:"rating", …} (same record type as the per-app rating card);
 *   - the tag chips + one-line note are sent as an ordinary feedback
 *     note through the same gateFetch → relay POST /feedback payload
 *     FeedbackApp uses ({appId:"general", text, category, priority,
 *     buildId}) and appended to FeedbackApp's sent history
 *     (webos.feedback.history.v1) so it shows up in 「送信履歴」.
 *
 * No new backend route or schema: both are shapes the relay already
 * accepts (the rating comment field only exists for scores 1–2 there,
 * which is why tags/notes travel as a feedback note for every score).
 *
 * Nag control (localStorage, webos.quickFeedback.v1):
 *   - submitted → never shown again on this device;
 *   - closed with 「あとで」/✕ → hidden for QUICK_FEEDBACK_RETRY_MS
 *     (3 days), then eligible again;
 *   - timing: first run = QUICK_FEEDBACK_FIRST_DELAY_MS (3 min) after
 *     the desktop was first reached; from the 2nd launch on it is
 *     eligible straight away. OOBE / the first seconds are never
 *     interrupted (the card component also waits for the desktop to be
 *     free of windows / phone apps).
 */

export const QUICK_FEEDBACK_KEY = "webos.quickFeedback.v1";
/** FeedbackApp's sent-history key (kept identical so entries appear there). */
export const QUICK_FEEDBACK_HISTORY_KEY = "webos.feedback.history.v1";
export const QUICK_FEEDBACK_FIRST_DELAY_MS = 3 * 60 * 1000;
export const QUICK_FEEDBACK_RETRY_MS = 3 * 24 * 60 * 60 * 1000;
export const QUICK_FEEDBACK_TAGS = [
  "動いた！",
  "重い・不具合",
  "機能ほしい",
  "ブロックされた",
] as const;
export type QuickFeedbackTag = (typeof QUICK_FEEDBACK_TAGS)[number];
export const QUICK_FEEDBACK_NOTE_MAX = 200;

export interface QuickFeedbackState {
  submitted?: boolean;
  submittedAt?: number;
  dismissedAt?: number;
  firstSeenAt?: number;
  launches?: number;
}

export function loadQuickFeedback(): QuickFeedbackState {
  try {
    const raw = localStorage.getItem(QUICK_FEEDBACK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as QuickFeedbackState;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed;
  } catch {
    return {};
  }
}

function saveQuickFeedback(st: QuickFeedbackState): void {
  try {
    localStorage.setItem(QUICK_FEEDBACK_KEY, JSON.stringify(st));
  } catch {
    /* storage blocked: the card simply cannot remember (not fatal) */
  }
}

let launchRegisteredThisLoad = false;

/** Count this page load once (first-reach time + launch count). */
export function registerQuickFeedbackLaunch(now = Date.now()): QuickFeedbackState {
  const st = loadQuickFeedback();
  if (launchRegisteredThisLoad) return st;
  launchRegisteredThisLoad = true;
  if (typeof st.firstSeenAt !== "number" || !st.firstSeenAt) st.firstSeenAt = now;
  st.launches = (st.launches ?? 0) + 1;
  saveQuickFeedback(st);
  return st;
}

/** Reset the once-per-load guard (tests / hot reload). */
export function __resetQuickFeedbackLaunchForTests(): void {
  launchRegisteredThisLoad = false;
}

/** Whether the quick-rating card is due to show right now. */
export function quickFeedbackDue(now = Date.now()): boolean {
  const st = loadQuickFeedback();
  if (st.submitted) return false;
  if (typeof st.dismissedAt === "number" && now - st.dismissedAt < QUICK_FEEDBACK_RETRY_MS) {
    return false;
  }
  if ((st.launches ?? 0) >= 2) return true;
  if (
    typeof st.firstSeenAt === "number" &&
    st.firstSeenAt > 0 &&
    now - st.firstSeenAt >= QUICK_FEEDBACK_FIRST_DELAY_MS
  ) {
    return true;
  }
  return false;
}

export function markQuickFeedbackSubmitted(now = Date.now()): void {
  const st = loadQuickFeedback();
  st.submitted = true;
  st.submittedAt = now;
  saveQuickFeedback(st);
}

export function markQuickFeedbackDismissed(now = Date.now()): void {
  const st = loadQuickFeedback();
  st.dismissedAt = now;
  saveQuickFeedback(st);
}

export interface QuickFeedbackInput {
  score: number | null;
  tags: string[];
  note: string;
}

export interface QuickFeedbackResult {
  ok: boolean;
  error?: string;
}

/** Compose the payload text the developer inbox shows for the note. */
export function composeQuickFeedbackText(input: {
  score: number | null;
  tags: string[];
  note: string;
}): string {
  const lines: string[] = [];
  const head = input.score != null ? `【ひとこと評価】★${input.score}/5` : "【ひとこと評価】";
  lines.push(head);
  if (input.tags.length > 0) lines.push(`タグ: ${input.tags.join(" / ")}`);
  const note = input.note.trim().slice(0, QUICK_FEEDBACK_NOTE_MAX);
  if (note) lines.push(note);
  return lines.join("\n");
}

/** Map the picked tags onto FeedbackApp's existing category ids. */
export function quickFeedbackCategory(tags: string[]): string {
  if (tags.includes("重い・不具合")) return "slow";
  if (tags.includes("ブロックされた")) return "bug";
  if (tags.includes("機能ほしい")) return "wish";
  return "other";
}

function appendFeedbackHistory(entry: {
  ts: number;
  appId: string;
  appTitle: string;
  text: string;
  category?: string;
  priority?: string;
}): void {
  try {
    const raw = localStorage.getItem(QUICK_FEEDBACK_HISTORY_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    localStorage.setItem(QUICK_FEEDBACK_HISTORY_KEY, JSON.stringify([entry, ...list].slice(0, 50)));
  } catch {
    /* history is a nicety, not the channel */
  }
}

/**
 * Send the quick rating through the existing routes:
 *   - tag chips / note → relay POST /feedback (feedback-note shape);
 *   - star score → saveRating + ratingSync (rating shape).
 * Marks the card as submitted only after the note (when one is due)
 * and the rating save both went through.
 */
export async function submitQuickFeedback(input: QuickFeedbackInput): Promise<QuickFeedbackResult> {
  const score: RatingScore | null =
    input.score != null && input.score >= 1 && input.score <= 5
      ? (Math.round(input.score) as RatingScore)
      : null;
  const tags = input.tags.filter((tg): tg is QuickFeedbackTag =>
    (QUICK_FEEDBACK_TAGS as readonly string[]).includes(tg),
  );
  const note = input.note.trim().slice(0, QUICK_FEEDBACK_NOTE_MAX);
  if (score == null && tags.length === 0 && !note) {
    return { ok: false, error: "empty" };
  }
  const buildId = (() => {
    try {
      return runningBuildId();
    } catch {
      return "";
    }
  })();
  const needsNote = tags.length > 0 || note.length > 0;
  if (needsNote) {
    const text = composeQuickFeedbackText({ score, tags, note });
    const category = quickFeedbackCategory(tags);
    try {
      const res = await gateFetch(relayEndpoint("/feedback"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          appId: "general",
          text,
          category,
          priority: "normal",
          ...(buildId ? { buildId } : {}),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
    appendFeedbackHistory({
      ts: Date.now(),
      appId: "general",
      appTitle: "Web OS 全体",
      text,
      category,
      priority: "normal",
    });
    try {
      trackFeedbackSubmit();
    } catch {
      /* analytics never blocks sending */
    }
  }
  if (score != null) {
    try {
      saveRating("general", score, buildId || undefined);
    } catch {
      /* storage blocked: the relay note (if any) still went out */
    }
    void flushPendingRatings();
  }
  markQuickFeedbackSubmitted();
  return { ok: true };
}
