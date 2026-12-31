/**
 * What's New — user-facing release notes bundled with each build.
 *
 * The build embeds this into /app-manifest.json (see vite.config.ts).
 * Running tabs poll that manifest, so after a silent OS update the
 * App Store's 「新機能」 section can show what changed — without any
 * reload prompt. The section is dismissible per release (the build id
 * is remembered in localStorage by lib/appUpdates.ts).
 *
 * The note TEXTS live in whatsnewData.ts, not here (2026-12-02,
 * security fix): this logic module ships in every flavour's shell
 * bundle, and the audit found the full detailed notes readable in
 * the public flavours' bundles because the data sat next to the
 * logic. Public builds swap the data module for a generic-only
 * stand-in at bundle time (vite.config.ts), so on those flavours
 * the detailed strings are absent from the shipped bytes, not just
 * hidden at display time. The main edition keeps the real data.
 *
 * HOW TO UPDATE:
 *   1. Set `release` in WHATS_NEW_ALL below to a short label for
 *      the new build (date is fine).
 *   2. LISTING RULE (2026-12-03, owner decision — this REPLACES
 *      the 2026-12-02 "one concise line per change" rule): What's
 *      New announces ONLY new OS features — a new mechanism or
 *      capability of the OS itself. Do NOT add notes for: new
 *      apps, improvements or version bumps of existing apps,
 *      theme work, bug fixes, or wording changes. A normal OS
 *      does not announce every app that was added, and neither
 *      does this one. If a build ships no new OS feature, leave
 *      WHATS_NEW_NOTES in whatsnewData.ts EMPTY: an empty release
 *      is correct and displays as no announcement at all
 *      (lib/appUpdates drops note-less entries from the pending
 *      list, and the What's New window filters them out).
 *      TEXT RULE (unchanged from 2026-12-02): when a note IS
 *      warranted, keep it at feature-name level — say WHAT the
 *      new capability is in a few words, never HOW it operates
 *      (no interaction flows, no step-by-step behaviour).
 *      Detailed notes were being enumerated from the public
 *      builds by an outside watcher and turned into a catch-up
 *      list, so detail is suppressed twice over: this rule for
 *      the text itself, and the public-flavor simplification
 *      below for everything the public builds display.
 *   3. If an app changed, also bump its version in appVersions.ts
 *      (version bumps are bookkeeping, not What's New material —
 *      see the listing rule above).
 *   4. When the release label rolls over, FIRST move the outgoing
 *      release into WHATS_NEW_PAST in whatsnewData.ts before
 *      replacing the notes, registering ONLY the notes that meet
 *      the current listing rule (new OS features) — if none
 *      qualify, register an empty list so stored history
 *      converges to no announcement. Device-side manifest
 *      history keeps showing past releases, and lib/appUpdates
 *      rewrites those entries from that table on every flavor — a
 *      release missing from the table falls back to a single neutral
 *      line, so an unregistered past release loses its notes
 *      entirely.
 * Older notes stay visible in the store from the manifest history
 * kept on the device (last few builds), so write each release as a
 * complete note for that build, not a cumulative changelog.
 */
import { IS_MAIN_FLAVOR } from "../lib/flavor";
import { WHATS_NEW_NOTES, WHATS_NEW_PAST } from "./whatsnewData";

export interface WhatsNew {
  release: string;
  notes: string[];
}

const WHATS_NEW_ALL: WhatsNew = {
  release: "2026-12-31",
  notes: WHATS_NEW_NOTES,
};

/**
 * From 2026-11-27 to 2026-12-08 the Cloudflare-only flavor shipped
 * without the ChatGPT app (see apps/services.ts), so its notes
 * dropped the dedicated "new app" note and removed ChatGPT from the
 * isolation note's example list. The user reversed that call on
 * 2026-12-08, so every flavor now keeps the full notes verbatim.
 */
const WHATS_NEW_FULL: WhatsNew = WHATS_NEW_ALL;

/**
 * Public-flavor simplification (2026-12-02, owner decision): on
 * every build except the gated main edition, What's New shows only
 * a generic "updated" line — no per-feature descriptions. The
 * public builds can be operated by anyone, and their detailed
 * release notes were being read off the screen and turned into a
 * feature catch-up list by an outside watcher. The release label
 * still shows (update cadence is visible from the build itself);
 * the detail is what is withheld. The main edition keeps the full
 * notes: it sits behind the entry gate and is the owner's own
 * surface. lib/appUpdates applies the same simplification to
 * manifest history already stored on a device, so notes delivered
 * by earlier builds are covered too.
 */
export const WHATS_NEW_PUBLIC_NOTES: string[] = [
  "Web OS を更新しました。アプリの改善や不具合の修正が含まれます。",
];

/** Replace an entry's notes with the generic public-flavor line,
 *  keeping the release label. */
export function simplifyWhatsNew(wn: WhatsNew): WhatsNew {
  return { release: wn.release, notes: [...WHATS_NEW_PUBLIC_NOTES] };
}

export const WHATS_NEW: WhatsNew = IS_MAIN_FLAVOR
  ? WHATS_NEW_FULL
  : simplifyWhatsNew(WHATS_NEW_FULL);

/** Past-release table (data: whatsnewData.ts). Re-exported so
 *  existing imports from this module keep working. */
export { WHATS_NEW_PAST };

/**
 * Rewrite a What's New entry to the concise standard when it
 * belongs to a PAST release: the current release passes through
 * untouched (its notes are written under the rule already), a
 * registered past release is replaced with its WHATS_NEW_PAST
 * notes, and an unregistered past release falls back to the
 * generic line — no detailed past text survives on any flavor.
 */
export function conciseWhatsNew(wn: WhatsNew): WhatsNew {
  if (wn.release === WHATS_NEW_ALL.release) return wn;
  const past = WHATS_NEW_PAST[wn.release];
  if (past) return { release: wn.release, notes: [...past] };
  return { release: wn.release, notes: [...WHATS_NEW_PUBLIC_NOTES] };
}
