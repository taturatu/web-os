/**
 * Bot-wall detection for the Browser (2026-12-03).
 *
 * Search engines sometimes answer a proxied search with a bot check
 * instead of results (Bing's "one last step" challenge, Google's
 * /sorry/ page, DuckDuckGo's in-page anomaly challenge). The wall is
 * the engine's dynamic risk scoring — it comes and goes with the
 * session and the moment (see the 2026-12-03 Bing investigation in
 * the renovation log), so it cannot be fixed away; what the Browser
 * CAN do is notice it and tell the user, in plain words, what
 * happened and offer a way forward (wait + reload, or reopen the
 * same search in another engine).
 *
 * Detection is shell-side, over the proxy host's continuous probes
 * (components/ProxyFrame.tsx): the host reports the page's real URL
 * and whether its body text contains each of BOT_WALL_PROBE_TEXTS.
 * This module turns one probe into a verdict. Every signature is
 * gated on the engine's own host, and the Bing text match also
 * requires a short page (the wall is nearly empty; a results page
 * that merely QUOTES the challenge phrases in a snippet is long), so
 * ordinary result pages and ordinary sites do not trip it.
 */

export type BotWallKind = "bing-challenge" | "google-sorry" | "ddg-challenge";

/** The subset of a host probe this module needs. */
export interface BotWallProbeLike {
  realUrl: string | null;
  textLen: number;
  texts: Record<string, boolean>;
}

const BING_TEXT_EN = "Please solve the following challenge to continue";
const BING_TEXT_JA = "以下の課題を解決してください";
const DDG_TEXT_1 = "bots use DuckDuckGo too";
const DDG_TEXT_2 = "Select all squares containing a duck";
const GOOGLE_TEXT = "Our systems have detected unusual traffic";

/** Body-text signatures the host should probe for (ProxyFrame prop). */
export const BOT_WALL_PROBE_TEXTS: string[] = [
  BING_TEXT_EN,
  BING_TEXT_JA,
  DDG_TEXT_1,
  DDG_TEXT_2,
  GOOGLE_TEXT,
];

/** The wall page is a near-empty interstitial; a real results page
 *  quoting the phrases runs far longer than this. */
const BING_WALL_MAX_TEXTLEN = 3000;

function isGoogleHost(host: string): boolean {
  if (host === "google.com" || host.endsWith(".google.com")) return true;
  // google.de / google.co.jp / google.com.au style hosts.
  return /^(.+\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host);
}

/** Decide whether a host probe shows a known bot wall. */
export function detectBotWall(probe: BotWallProbeLike): BotWallKind | null {
  const raw = probe.realUrl ?? "";
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  const texts = probe.texts ?? {};
  if (isGoogleHost(host)) {
    // The /sorry/ URL shape is the strongest signal; the page's own
    // wording is the backup for shapes that keep a normal path.
    if (u.pathname.startsWith("/sorry/")) return "google-sorry";
    if (texts[GOOGLE_TEXT]) return "google-sorry";
    return null;
  }
  if (host === "bing.com" || host.endsWith(".bing.com")) {
    if (
      (texts[BING_TEXT_EN] || texts[BING_TEXT_JA]) &&
      probe.textLen < BING_WALL_MAX_TEXTLEN
    ) {
      return "bing-challenge";
    }
    return null;
  }
  if (
    host === "duckduckgo.com" ||
    host === "www.duckduckgo.com" ||
    // The Browser's own DDG searches use the html endpoint, and it
    // serves the same anomaly challenge (verified in production
    // 2026-12-03 — the challenge text was present while the host
    // gate still excluded this host, so no banner appeared).
    host === "html.duckduckgo.com"
  ) {
    if (texts[DDG_TEXT_1] || texts[DDG_TEXT_2]) return "ddg-challenge";
    return null;
  }
  return null;
}

/** The search-engine id (BrowserApp's SearchEngineId) a wall belongs to. */
export function botWallEngineId(kind: BotWallKind): "bing" | "google" | "duckduckgo" {
  switch (kind) {
    case "bing-challenge":
      return "bing";
    case "google-sorry":
      return "google";
    case "ddg-challenge":
      return "duckduckgo";
  }
}

/**
 * Recover the user's search query from a walled URL, so the banner
 * can reopen the same search in another engine. Google's /sorry/
 * URL carries the original search URL in its `continue` parameter
 * (its own `q` parameter is an opaque id, not the query).
 */
export function extractSearchQuery(url: string, kind: BotWallKind): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "";
  }
  if (kind === "google-sorry" && u.pathname.startsWith("/sorry/")) {
    const cont = u.searchParams.get("continue");
    if (cont) {
      try {
        const q = new URL(cont).searchParams.get("q");
        if (q) return q;
      } catch {
        /* fall through to empty */
      }
    }
    return "";
  }
  return u.searchParams.get("q") ?? "";
}
