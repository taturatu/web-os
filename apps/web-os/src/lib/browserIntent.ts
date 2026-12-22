/**
 * One-shot hand-off into the in-OS browser: Spotlight, pinned site
 * icons and other apps ask the browser to open a URL without knowing
 * whether it is already mounted. Mirrors the lib/storeIntent.ts
 * pattern: a pending value the browser consumes on mount, plus a
 * CustomEvent so an already-mounted browser opens a new tab right
 * away. The value is a plain http(s) URL; the browser side decides
 * how to normalise it (search vs. direct navigation).
 */

export const BROWSER_OPEN_URL_EVENT = "webos:browser-open-url";

let pendingUrl: string | null = null;

export function requestBrowserOpen(url: string): void {
  pendingUrl = url;
  try {
    window.dispatchEvent(
      new CustomEvent<string>(BROWSER_OPEN_URL_EVENT, { detail: url }),
    );
  } catch {
    /* the pending value still covers the not-yet-mounted case */
  }
}

export function takePendingBrowserUrl(): string | null {
  const url = pendingUrl;
  pendingUrl = null;
  return url;
}
