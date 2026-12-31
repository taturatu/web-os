/**
 * Deep links (Wave 7, 2026-12-13): start the OS from a URL.
 *
 *   ?theme=<shell theme id>   boot with that shell theme applied
 *   ?app=<app id>             open that app once the desktop is up
 *                             (i.e. after OOBE and the lock screen)
 *   ?demo=1                   start a throwaway guest session
 *                             (lib/users guest mode) with the
 *                             theme / app above applied inside it
 *   ?quick=1                  (Wave 8) when the setup wizard is
 *                             going to run anyway, finish it via
 *                             quick start (defaults, no password)
 *                             instead of walking all 11 steps.
 *                             Consumed by the wizard; App drops it
 *                             when no wizard will run. ?demo=1's
 *                             meaning is unchanged.
 *
 * Flow and safety rules:
 * - captureDeepLink() runs once from main.tsx before the first
 *   render. It reads the three parameters, stashes them in
 *   sessionStorage (so they survive the page reloads that a theme
 *   change into/out of Chromebook mode — lib/settings
 *   setShellTheme — and entering guest mode both perform), and
 *   strips them from the URL with history.replaceState: a reload
 *   or a shared copy of the URL never re-triggers the link, and
 *   the parameters do not linger in the history entry.
 * - Values are validated where they are consumed, never trusted
 *   blindly: the theme is checked against the shell-theme table
 *   (lib/settings isShellTheme) by the shell, the app id against
 *   the app registry by the desktop. Anything unknown is ignored.
 * - Each piece is consumed exactly once (take* clears it), so a
 *   later plain boot in the same tab session is unaffected.
 * - ?demo=1 is ALSO read directly by lib/users at module init
 *   (before this module can run): that is what turns the whole
 *   page load into a guest session. This module only records it
 *   for reporting; the guest flag itself lives in lib/users.
 */

export interface DeepLink {
  theme?: string;
  app?: string;
  demo: boolean;
  quick?: boolean;
  /** ?notify=1 (2026-12-30): open straight on the notification
   *  permission card. Used by the Apps Script iframe fallback:
   *  the embedded frame cannot ask for permission, so it opens
   *  this top-level page and the user taps 「通知を ON にする」
   *  here. */
  notify?: boolean;
}

const PENDING_KEY = "webos.sys.deepLink.v1";
const APP_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function readPending(): DeepLink | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DeepLink>;
    const out: DeepLink = { demo: parsed.demo === true };
    if (parsed.quick === true) out.quick = true;
    if (parsed.notify === true) out.notify = true;
    if (typeof parsed.theme === "string" && parsed.theme.length <= 32) {
      out.theme = parsed.theme;
    }
    if (typeof parsed.app === "string" && APP_ID_RE.test(parsed.app)) {
      out.app = parsed.app;
    }
    return out;
  } catch {
    return null;
  }
}

function writePending(link: DeepLink | null): void {
  try {
    if (link === null || (!link.theme && !link.app && !link.demo && !link.quick && !link.notify)) {
      sessionStorage.removeItem(PENDING_KEY);
    } else {
      sessionStorage.setItem(PENDING_KEY, JSON.stringify(link));
    }
  } catch {
    /* storage unavailable: the link simply does not survive reloads */
  }
}

let captured = false;

/**
 * Boot-path entry (main.tsx, before first render): capture
 * ?theme / ?app / ?demo from the URL, stash them for the shell,
 * and remove them from the address bar. Returns the captured
 * link, or the already-stashed one on a repeat call. Without any
 * of the parameters this is a no-op.
 */
export function captureDeepLink(): DeepLink | null {
  if (captured) return readPending();
  captured = true;
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(window.location.search);
  } catch {
    return readPending();
  }
  const theme = params.get("theme");
  const app = params.get("app");
  const demo = params.get("demo") === "1";
  const quick = params.get("quick") === "1";
  const notify = params.get("notify") === "1";
  if (!theme && !app && !demo && !quick && !notify) return readPending();

  const link: DeepLink = { demo };
  if (theme && theme.length <= 32) link.theme = theme;
  if (app && APP_ID_RE.test(app)) link.app = app;
  if (quick) link.quick = true;
  if (notify) link.notify = true;
  // Merge over a still-pending link (e.g. the guest-mode reload
  // re-enters the boot path): fresh parameters win per-field.
  const prev = readPending();
  const merged: DeepLink = {
    demo: demo || prev?.demo === true,
    theme: link.theme ?? prev?.theme,
    app: link.app ?? prev?.app,
    quick: quick || prev?.quick === true,
    notify: notify || prev?.notify === true,
  };
  writePending(merged);

  // Strip the consumed parameters (keep every other parameter and
  // the hash) so a reload is a plain boot.
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete("theme");
    url.searchParams.delete("app");
    url.searchParams.delete("demo");
    url.searchParams.delete("quick");
    url.searchParams.delete("notify");
    window.history.replaceState(null, "", url.toString());
  } catch {
    /* ignore */
  }
  return merged;
}

/** The pending link, without consuming anything. */
export function peekDeepLink(): DeepLink | null {
  return readPending();
}

/**
 * Take the theme half of the pending link (the shell applies it
 * once at boot via lib/settings setShellTheme, which honours the
 * Chromebook-mode linkage). Cleared even when the value turns out
 * invalid, so a bad link cannot re-apply on every boot.
 */
export function takeDeepLinkTheme(): string | null {
  const link = readPending();
  if (!link?.theme) return null;
  const theme = link.theme;
  writePending({ ...link, theme: undefined });
  return theme;
}

/**
 * Take the app half of the pending link. The desktop calls this
 * once it is mounted — which by construction is after OOBE and
 * after the lock screen has been passed — and opens the app if
 * the id exists in the registry.
 */
export function takeDeepLinkApp(): string | null {
  const link = readPending();
  if (!link?.app) return null;
  const app = link.app;
  writePending({ ...link, app: undefined });
  return app;
}

/**
 * Take the quick-start flag (Wave 8). The setup wizard calls this
 * on mount in "first" mode and, when set, finishes immediately
 * via quick start. App calls it (and drops the value) when no
 * wizard is going to run, so a stray ?quick=1 on an installed
 * device changes nothing.
 */
export function takeDeepLinkQuick(): boolean {
  const link = readPending();
  if (!link?.quick) return false;
  writePending({ ...link, quick: undefined });
  return true;
}

/**
 * Take the notification-card flag (?notify=1, 2026-12-30). The push
 * card in ShellOverlays calls this on mount and, when set, shows
 * itself right away on this top-level page (where the browser's
 * permission prompt is allowed). Consumed once, like the others.
 */
export function takeDeepLinkNotify(): boolean {
  const link = readPending();
  if (!link?.notify) return false;
  writePending({ ...link, notify: undefined });
  return true;
}
