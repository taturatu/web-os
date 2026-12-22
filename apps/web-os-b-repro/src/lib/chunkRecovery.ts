/**
 * Stale-tab chunk recovery.
 *
 * The failure this guards against (measured 2026-11-25, incl. the 18:10
 * incident): a deployment replaces the content-hashed assets while a
 * tab is open. The old tab keeps running its old main bundle, but the
 * next lazy chunk it asks for (an app pack, the v86 module, …) may no
 * longer be served under the old name, so the dynamic import rejects.
 * Depending on where the import happens, that used to surface as an app
 * window that never opens, a control that silently stops responding,
 * or — via a render throw — a full white page. The AppErrorBoundary
 * covers React.lazy render paths only; imports awaited inside event
 * handlers / effects reject into the void.
 *
 * Recovery policy:
 *  - Detect chunk-load failures globally (Vite's `vite:preloadError`,
 *    plus window error / unhandledrejection sniffing for the classic
 *    dynamic-import failure messages).
 *  - First failure in a session: reload the page ONCE automatically.
 *    index.html is served no-cache, so the reload lands on the fresh
 *    build and the tab heals itself without the user having to know
 *    anything was wrong.
 *  - If a chunk failure happens again shortly after that auto-reload,
 *    do NOT loop: show a self-contained recovery banner (plain DOM,
 *    not React — the React tree may be the thing that just died) with
 *    a manual reload button.
 *  - Reload history lives in sessionStorage and is cleared after the
 *    tab has run healthily for a while, so a later, unrelated incident
 *    gets its own one auto-reload.
 */

const RELOAD_LOG_KEY = "webos.chunkReloadLog";
const RELOAD_WINDOW_MS = 5 * 60 * 1000;
const HEALTHY_CLEAR_MS = 90 * 1000;
const BANNER_ID = "webos-chunk-recovery-banner";

const CHUNK_ERROR_PATTERNS = [
  // Chrome: "Failed to fetch dynamically imported module: <url>"
  "failed to fetch dynamically imported module",
  // Chromium variants / older wording
  "failed to fetch dynamically loaded module",
  // Firefox: "error loading dynamically imported module"
  "error loading dynamically imported module",
  // Safari: "Importing a module script failed"
  "importing a module script failed",
  "chunkloaderror",
  "loading chunk",
  "failed to load chunk",
];

export function isChunkLoadError(err: unknown): boolean {
  if (!err) return false;
  const name = (err as { name?: string }).name || "";
  const message = (err as { message?: string }).message || String(err);
  const haystack = `${name} ${message}`.toLowerCase();
  return CHUNK_ERROR_PATTERNS.some((p) => haystack.includes(p));
}

function readReloadLog(): number[] {
  try {
    const raw = sessionStorage.getItem(RELOAD_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter(
      (t): t is number => typeof t === "number" && now - t < RELOAD_WINDOW_MS,
    );
  } catch {
    return [];
  }
}

function recordReload(): void {
  try {
    const log = readReloadLog();
    log.push(Date.now());
    sessionStorage.setItem(RELOAD_LOG_KEY, JSON.stringify(log));
  } catch {
    /* storage unavailable — the in-memory guard below still applies */
  }
}

let inMemoryReloads = 0;
let bannerShown = false;

/** Plain-DOM recovery banner; works even if the React tree is gone. */
function showRecoveryBanner(): void {
  if (bannerShown || typeof document === "undefined") return;
  bannerShown = true;
  try {
    if (document.getElementById(BANNER_ID)) return;
    const el = document.createElement("div");
    el.id = BANNER_ID;
    el.setAttribute(
      "style",
      [
        "position:fixed",
        // Top of the screen, NOT the bottom: the UpdateToast lives at
        // the bottom-right and the taskbar along the bottom edge, and
        // a full-width bottom banner was measured to overlap the
        // toast's reload button and swallow its clicks.
        "inset:12px 12px auto 12px",
        "z-index:2147483647",
        "background:#1e293b",
        "color:#f1f5f9",
        "border:1px solid rgba(255,255,255,.15)",
        "border-radius:12px",
        "padding:14px 16px",
        "font:14px/1.5 system-ui,sans-serif",
        "box-shadow:0 12px 32px rgba(0,0,0,.45)",
      ].join(";"),
    );
    const text = document.createElement("div");
    text.textContent =
      "⚠️ Web OS の更新でファイルが入れ替わり、一部の読み込みに失敗しています。再読み込みすると最新版に切り替わります（保存済みのデータは消えません）。";
    const btn = document.createElement("button");
    btn.textContent = "再読み込み";
    btn.setAttribute(
      "style",
      [
        "margin-top:10px",
        "background:#0284c7",
        "color:#fff",
        "border:0",
        "border-radius:8px",
        "padding:8px 18px",
        "font:600 14px system-ui,sans-serif",
        "cursor:pointer",
      ].join(";"),
    );
    btn.addEventListener("click", () => window.location.reload());
    el.appendChild(text);
    el.appendChild(btn);
    document.body.appendChild(el);
  } catch {
    /* DOM unavailable — nothing more we can do */
  }
}

/**
 * Central entry for "a lazy chunk failed to load". Reloads once per
 * session window; after that, escalates to the persistent banner
 * instead of looping.
 */
export function reportChunkFailure(source: string): void {
  const recent = readReloadLog().length + inMemoryReloads;
  if (recent >= 1) {
    console.warn(`[webos] chunk load failed again (${source}); showing recovery banner instead of reloading`);
    showRecoveryBanner();
    return;
  }
  console.warn(`[webos] chunk load failed (${source}); reloading once to pick up the fresh build`);
  recordReload();
  inMemoryReloads += 1;
  window.location.reload();
}

let started = false;

export function initChunkRecovery(): void {
  if (started || typeof window === "undefined") return;
  started = true;

  // Vite fires this when a modulepreload / dynamic import of a hashed
  // chunk fails. preventDefault stops Vite from re-throwing it as an
  // unhandled error; we handle recovery ourselves.
  window.addEventListener("vite:preloadError", (event) => {
    event.preventDefault();
    reportChunkFailure("vite:preloadError");
  });

  window.addEventListener("unhandledrejection", (event) => {
    if (isChunkLoadError(event.reason)) {
      reportChunkFailure("unhandledrejection");
    }
  });

  window.addEventListener("error", (event) => {
    if (isChunkLoadError(event.error) || isChunkLoadError(event.message)) {
      reportChunkFailure("window.onerror");
    }
  });

  // A tab that has been running fine for a while earns back its one
  // automatic reload for the next, unrelated incident.
  window.setTimeout(() => {
    try {
      sessionStorage.removeItem(RELOAD_LOG_KEY);
    } catch {
      /* ignore */
    }
    inMemoryReloads = 0;
  }, HEALTHY_CLEAR_MS);
}
