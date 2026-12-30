/**
 * Shell-safe browser constants shared between the (lazy-loaded)
 * browser implementation and the shell (SetupWizard picks the
 * default search engine during OOBE). This module must never
 * import anything entitlement-related: it is part of the plaintext
 * shell closure by design.
 */
export type SearchEngineId = "duckduckgo" | "brave" | "bing" | "google";

export const SEARCH_ENGINES: { id: SearchEngineId; label: string; buildUrl: (q: string) => string; note?: string }[] = [
  {
    id: "duckduckgo",
    label: "DuckDuckGo",
    // HTML variant: lightweight and works well through the proxy (no CAPTCHA wall).
    buildUrl: (q) => `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`,
  },
  {
    id: "brave",
    label: "Brave Search",
    buildUrl: (q) => `https://search.brave.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    id: "bing",
    label: "Bing",
    buildUrl: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    id: "google",
    label: "Google",
    buildUrl: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
    note: "Google may show a CAPTCHA through the proxy",
  },
];

export const ENGINE_STORAGE_KEY = "webos.searchEngine";
export const START_PAGE_URL = "about:newtab";

/** Search engine id of a search-results URL (null for any other URL).
 *  Used only for the anonymous "web_search" analytics count (engine id
 *  only — the query is never read or sent). */
export function searchEngineIdOfUrl(url: string): SearchEngineId | null {
  try {
    const u = new URL(url);
    const h = u.hostname.toLowerCase().replace(/^www\./, "");
    if (h === "html.duckduckgo.com" || h === "duckduckgo.com" || h === "lite.duckduckgo.com") return "duckduckgo";
    if (h === "search.brave.com") return "brave";
    if (h === "bing.com") return "bing";
    if (h === "google.com" || /^google\.[a-z.]+$/.test(h)) return "google";
    return null;
  } catch {
    return null;
  }
}

export function loadSearchEngine(): SearchEngineId {
  try {
    const v = localStorage.getItem(ENGINE_STORAGE_KEY);
    if (v === "duckduckgo" || v === "brave" || v === "bing" || v === "google") return v;
  } catch { /* storage unavailable */ }
  return "duckduckgo";
}

export function normalizeInput(raw: string, engine: SearchEngineId = "duckduckgo"): string {
  const input = raw.trim();
  if (!input) return START_PAGE_URL;
  if (/^https?:\/\//i.test(input)) return input;
  // Looks like a domain / URL: has a dot, no spaces, plausible TLD.
  if (!/\s/.test(input) && /^[^\s]+\.[a-z]{2,}([/?#].*)?$/i.test(input)) {
    return `https://${input}`;
  }
  // Otherwise treat it as a search query with the selected engine.
  // Default is DuckDuckGo (HTML): Google Search throws a reCAPTCHA wall when
  // reached through the proxy's datacenter IPs, DDG does not.
  const eng = SEARCH_ENGINES.find((e) => e.id === engine) ?? SEARCH_ENGINES[0];
  return eng.buildUrl(input);
}
