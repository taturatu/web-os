/**
 * Sites the user pinned to the desktop from the Browser app
 * (Wave 3). The Browser's ⋮ menu writes here; the desktop shell
 * reads the list and renders one icon per site, opening it through
 * lib/browserIntent (requestBrowserOpen). This module is the single
 * source of truth: localStorage persistence + a CustomEvent so any
 * already-mounted listener (desktop icons, the Browser menu's own
 * pinned state) updates immediately.
 *
 * API for the desktop side:
 *   loadPinnedSites(): PinnedSite[]          — current list (oldest first)
 *   pinSite({ title, url, favicon? }): PinnedSite[]   — add/update by URL
 *   unpinSite(url): PinnedSite[]              — remove by URL
 *   isPinnedSite(url): boolean
 *   PINNED_SITES_CHANGED_EVENT                — "webos:pinned-sites-changed",
 *     dispatched on window after every change; event.detail is the
 *     new PinnedSite[].
 *   subscribePinnedSites(cb): () => void      — convenience listener.
 */

export interface PinnedSite {
  /** Stable id derived from the URL (also the dedupe key base). */
  id: string;
  title: string;
  /** Canonical http(s) URL of the pinned page. */
  url: string;
  /** Best-effort favicon URL (the site's /favicon.ico), may 404 —
   *  renderers should fall back to a letter chip. */
  favicon?: string;
  /** Epoch ms when the site was first pinned. */
  pinnedAt: number;
}

export const PINNED_SITES_STORAGE_KEY = "webos.pinnedSites";
export const PINNED_SITES_CHANGED_EVENT = "webos:pinned-sites-changed";
export const PINNED_SITES_LIMIT = 60;

function siteId(url: string): string {
  // Small stable hash (djb2) — collision risk is acceptable for a
  // desktop icon list, and the URL itself is the real dedupe key.
  let h = 5381;
  for (let i = 0; i < url.length; i++) h = ((h << 5) + h + url.charCodeAt(i)) | 0;
  return `site-${(h >>> 0).toString(36)}`;
}

function isValidSite(v: unknown): v is PinnedSite {
  if (typeof v !== "object" || v === null) return false;
  const s = v as PinnedSite;
  return (
    typeof s.id === "string" &&
    typeof s.title === "string" &&
    typeof s.url === "string" &&
    /^https?:\/\//i.test(s.url) &&
    typeof s.pinnedAt === "number"
  );
}

export function loadPinnedSites(): PinnedSite[] {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(PINNED_SITES_STORAGE_KEY) ?? "[]",
    );
    if (Array.isArray(parsed)) return parsed.filter(isValidSite);
  } catch {
    /* corrupted storage — start empty */
  }
  return [];
}

function savePinnedSites(list: PinnedSite[]): PinnedSite[] {
  const trimmed = list.slice(-PINNED_SITES_LIMIT);
  try {
    localStorage.setItem(PINNED_SITES_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    /* storage full/unavailable — the event below still carries the list */
  }
  try {
    window.dispatchEvent(
      new CustomEvent<PinnedSite[]>(PINNED_SITES_CHANGED_EVENT, { detail: trimmed }),
    );
  } catch {
    /* no window (tests) — persistence above is the fallback */
  }
  return trimmed;
}

export function isPinnedSite(url: string): boolean {
  return loadPinnedSites().some((s) => s.url === url);
}

/** Pin a site (or refresh its title/favicon when already pinned). */
export function pinSite(input: {
  title: string;
  url: string;
  favicon?: string;
}): PinnedSite[] {
  const url = input.url.trim();
  if (!/^https?:\/\//i.test(url)) return loadPinnedSites();
  const list = loadPinnedSites();
  const existing = list.find((s) => s.url === url);
  if (existing) {
    existing.title = input.title || existing.title;
    if (input.favicon) existing.favicon = input.favicon;
    return savePinnedSites(list);
  }
  const site: PinnedSite = {
    id: siteId(url),
    title: input.title || url,
    url,
    ...(input.favicon ? { favicon: input.favicon } : {}),
    pinnedAt: Date.now(),
  };
  return savePinnedSites([...list, site]);
}

/** Remove a pinned site by URL. Returns the new list. */
export function unpinSite(url: string): PinnedSite[] {
  return savePinnedSites(loadPinnedSites().filter((s) => s.url !== url));
}

/**
 * Subscribe to pinned-site changes. The callback receives the full
 * new list. Returns an unsubscribe function.
 */
export function subscribePinnedSites(
  cb: (sites: PinnedSite[]) => void,
): () => void {
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<PinnedSite[]>).detail;
    cb(Array.isArray(detail) ? detail : loadPinnedSites());
  };
  window.addEventListener(PINNED_SITES_CHANGED_EVENT, handler);
  return () => window.removeEventListener(PINNED_SITES_CHANGED_EVENT, handler);
}
