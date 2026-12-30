/**
 * Probe policy for the proxy host (perf-client5, 2026-12-30).
 *
 * The host's periodic probe runs over the proxied document. Reading
 * `body.innerText` forces a full-document layout, so it is reserved for
 * the pages that actually need body text:
 *  - search-engine hosts (the Browser's bot-wall probe), and
 *  - the documents of apps that pass their own boot texts (the
 *    `searchOnly` flag stays false for them).
 * Everything else gets the lightweight probe (title / #errorTrace /
 * readyState).
 *
 * Pure functions only (no DOM / window), so tests can bundle this file
 * directly with esbuild.
 */

/** Fast cadence is the configured probeIntervalMs while a document is
 *  still loading; once readyState is "complete" the probe relaxes to a
 *  6-10 s steady interval. */
export const RELAXED_PROBE_INTERVAL_MS = 6000;
export const PROBE_MAX_INTERVAL_MS = 10000;
/** Minimum spacing between probes of the same document: the iframe load
 *  event and the probe timer could otherwise land within a few hundred
 *  ms of each other and probe the same page twice. */
export const PROBE_MIN_GAP_MS = 300;

/** Search-engine hosts whose pages can show a bot wall (mirrors the
 *  host checks in lib/botWall.ts: google.* / bing.com /
 *  duckduckgo.com). */
export function isSearchEngineUrl(realUrl: string | null): boolean {
  if (!realUrl) return false;
  try {
    const host = new URL(realUrl).hostname.toLowerCase();
    if (host === "bing.com" || host.endsWith(".bing.com")) return true;
    if (
      host === "duckduckgo.com" ||
      host === "www.duckduckgo.com" ||
      host === "html.duckduckgo.com"
    ) {
      return true;
    }
    if (host === "google.com" || host.endsWith(".google.com")) return true;
    return /^(.+\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host);
  } catch {
    return false;
  }
}

/** Whether this probe should read body text (innerText) for the
 *  configured probeTexts. */
export function wantBodyTextProbe(opts: {
  probeTextCount: number;
  searchOnly: boolean;
  realUrl: string | null;
}): boolean {
  if (opts.probeTextCount <= 0) return false;
  if (!opts.searchOnly) return true;
  return isSearchEngineUrl(opts.realUrl);
}

/** Next probe delay for a document in the given readyState. */
export function nextProbeDelayMs(baseIntervalMs: number, readyState: string): number {
  const base = Math.max(500, Number.isFinite(baseIntervalMs) ? baseIntervalMs : 2000);
  if (readyState === "complete") {
    return Math.min(PROBE_MAX_INTERVAL_MS, Math.max(RELAXED_PROBE_INTERVAL_MS, base));
  }
  return base;
}

/** Same-document de-dupe: true when the last probe of this document ran
 *  less than PROBE_MIN_GAP_MS ago (skip the back-to-back probe). */
export function isBackToBackProbe(
  now: number,
  lastProbeAt: number,
  epoch: number,
  lastProbeEpoch: number,
): boolean {
  return now - lastProbeAt < PROBE_MIN_GAP_MS && epoch === lastProbeEpoch;
}
