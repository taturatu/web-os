
import { t } from "./i18n";
import { assetPathFromMessage } from "./base";/**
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
 *  - Exception (load-retry1): pack imports driven by lib/loadRetry
 *    retry in place first. While one of those sequences is in flight
 *    this module defers (see begin/endManagedChunkLoad below) — the
 *    reload escalation is the last resort for load paths that have
 *    no managed retry of their own.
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

/* Ambiguous patterns (split out 2026-12-15, owner report: "the
 * Settings app suddenly restarts the OS"). These two messages DO
 * occur in genuine chunk failures —
 *  - "invalid or unexpected token": a chunk body that is not valid
 *    JS (ciphertext / an HTML fallback served for a JS chunk URL)
 *    poisons the session module map; later imports of the same
 *    URL replay the SyntaxError with no network traffic
 *    (measured 2026-12-02 on the main edition);
 *  - "cannot read properties of undefined (reading '…')": the
 *    swallowed vite:preloadError shape — __vitePreload resolves
 *    the import with `undefined` and the consumer reads a named
 *    export off it (the 2026-12-02 TikTokApp form).
 * …but they are ALSO the shape of ordinary application TypeErrors
 * (an effect or handler reading a property of an undefined stored
 * object), which have nothing to do with chunk loading. Treating
 * every such error as a chunk failure force-reloaded the whole
 * page out from under the user — indistinguishable from a sudden
 * OS restart, and it fired for exactly the data-dependent errors
 * a fresh test environment never reproduces.
 *
 * Rule now: an ambiguous pattern only escalates when a real
 * vite:preloadError was recorded moments earlier in this session
 * (the poisoned-module-map sequence always starts with one: the
 * first bad import goes through __vitePreload). Otherwise the
 * error is logged (console + the events ring below) and left to
 * the app's own error handling — no reload. */
const AMBIGUOUS_CHUNK_PATTERNS = [
  "invalid or unexpected token",
  "cannot read properties of undefined (reading '",
];

const AMBIGUOUS_WINDOW_MS = 10_000;
let lastPreloadErrorAt = 0;

function errorHaystack(err: unknown): string {
  if (!err) return "";
  const name = (err as { name?: string }).name || "";
  const message = (err as { message?: string }).message || String(err);
  return `${name} ${message}`.toLowerCase();
}

export function isChunkLoadError(err: unknown): boolean {
  const haystack = errorHaystack(err);
  if (!haystack) return false;
  if (CHUNK_ERROR_PATTERNS.some((p) => haystack.includes(p))) return true;
  if (AMBIGUOUS_CHUNK_PATTERNS.some((p) => haystack.includes(p))) {
    return Date.now() - lastPreloadErrorAt < AMBIGUOUS_WINDOW_MS;
  }
  return false;
}

/* Session ring of chunk-recovery decisions (last 5), kept in
 * sessionStorage so a "sudden restart" report can be checked
 * against what this module actually did: { at, source, action,
 * message } with action "reload" | "banner" | "ignored-ambiguous"
 * | "managed-deferred". */
const EVENTS_KEY = "webos.chunkRecovery.events";

function logRecoveryEvent(source: string, action: string, err?: unknown): void {
  try {
    const raw = sessionStorage.getItem(EVENTS_KEY);
    const list = raw ? (JSON.parse(raw) as unknown[]) : [];
    const message = err
      ? String((err as { message?: string }).message || err).slice(0, 160)
      : "";
    list.push({ at: Date.now(), source, action, message });
    sessionStorage.setItem(EVENTS_KEY, JSON.stringify(list.slice(-5)));
  } catch {
    /* storage unavailable — console lines still carry the event */
  }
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

/* Timestamp of the most recent chunk failure this module has seen
 * (any branch). The healthy-clear timer below consults it: clearing
 * the reload history while failures are still recent re-arms the
 * one automatic reload, and a slow boot can then reload TWICE for
 * a single incident (field chain 2026-12-19: offline failure →
 * reload → second reload). */
let lastFailureAt = 0;

/* Offline handling (field chain 2026-12-19). While the device is
 * offline a chunk failure cannot heal by reloading — the fresh
 * build is unreachable — so the automatic reload is deferred: the
 * banner explains, and a one-time `online` listener performs the
 * single recorded reload once connectivity returns. */
let onlineRetryArmed = false;

function isOffline(): boolean {
  try {
    return typeof navigator !== "undefined" && navigator.onLine === false;
  } catch {
    return false;
  }
}

function armOnlineRetry(): void {
  if (onlineRetryArmed || typeof window === "undefined") return;
  onlineRetryArmed = true;
  window.addEventListener(
    "online",
    () => {
      onlineRetryArmed = false;
      // Connectivity is back: spend the session's one recorded
      // reload now. If the fresh boot still fails, the normal
      // escalation (banner, no loop) takes over from here.
      recordReload();
      inMemoryReloads += 1;
      window.location.reload();
    },
    { once: true },
  );
}

/* ------------------------------------------------------------------ *
 * Managed in-place retries (load-retry1, 2026-11-30).
 *
 * lib/loadRetry retries a failed pack import in place (bounded, with
 * backoff and a shell-cache eviction of the failed chunk) before
 * giving up. While such a retry sequence is in flight, the global
 * escalation below must NOT fire: a full-page reload on the first
 * failed attempt would pre-empt the in-place recovery, and in the
 * measured failure mode (a transient network flap while the SW
 * answers an uncached chunk with 504) the retry is exactly what
 * heals it. The loader brackets its attempts with
 * begin/endManagedChunkLoad; reportChunkFailure defers while the
 * depth is non-zero. When the loader's attempts run out it surfaces
 * its own in-window error UI with a manual retry button, so nothing
 * depends on this escalation for that path.
 * ------------------------------------------------------------------ */

let managedLoadDepth = 0;

export function beginManagedChunkLoad(): void {
  managedLoadDepth += 1;
}

export function endManagedChunkLoad(): void {
  managedLoadDepth = Math.max(0, managedLoadDepth - 1);
}

let lastPreloadError: unknown = null;

/**
 * Best-effort URL ("/assets/…") of the chunk whose preload failed
 * most recently, parsed from the vite:preloadError payload. The
 * managed loader uses it to evict the failed chunk from the SW
 * shell cache before retrying. Null when unknown (e.g. the error
 * was swallowed before any message existed).
 */
export function lastChunkErrorUrl(): string | null {
  if (!lastPreloadError) return null;
  const message =
    (lastPreloadError as { message?: string }).message ||
    String(lastPreloadError);
  return assetPathFromMessage(message);
}

/* ------------------------------------------------------------------ *
 * Hard recovery (2026-12-14, support-app incident).
 *
 * A plain reload does not heal every stale-client state: the SW
 * shell cache is cache-first for hashed assets, so a chunk body
 * stored in a bad form (wrong bytes under a chunk URL — e.g. a
 * response captured mid-deploy while generations were rotating)
 * is replayed on every reload, forever. The 2026-12-14 incident:
 * the support app failed with the chunk-error boundary on every
 * reload on a device whose caches predated a multi-flavor deploy
 * storm, while every flavor's server-side build verified clean.
 *
 * Hard recovery drops the two caches that can hold such poison —
 * the shell cache (chunk plaintext) and the chunk-key store (the
 * page re-mirrors / re-fetches the keys on the next boot) — and
 * then reloads. The SW registration itself is kept, so the
 * reloaded page stays controlled and encrypted chunks keep
 * decrypting. User data (localStorage / IndexedDB) is untouched.
 * ------------------------------------------------------------------ */

const RECOVERY_PURGE_CACHES = ["webos-shell-v1", "webos-keys-v1"];

export async function hardRecoverFromChunkFailure(): Promise<void> {
  try {
    sessionStorage.removeItem(RELOAD_LOG_KEY);
  } catch {
    /* ignore */
  }
  try {
    if (typeof caches !== "undefined") {
      await Promise.all(
        RECOVERY_PURGE_CACHES.map((name) =>
          caches.delete(name).catch(() => false),
        ),
      );
    }
  } catch {
    /* ignore — the reload below is still the best next step */
  }
  window.location.reload();
}

/** Plain-DOM recovery banner; works even if the React tree is gone. */
function showRecoveryBanner(mode?: "offline"): void {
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
        // Bottom-right card (W2, 2026-11-26: ALL notifications live
        // at the bottom right now). The old full-width TOP banner is
        // gone; a full-width BOTTOM banner was measured to overlap
        // the toast's reload button and swallow its clicks, so this
        // stays a narrow card (max-width 380px) stacked above the
        // taskbar / phone nav, right-aligned like the toast stack.
        "right:12px",
        "bottom:72px",
        "max-width:380px",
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
      mode === "offline"
        ? t("オフラインのため一部の読み込みに失敗しました。接続が回復すると自動で再読み込みします（保存済みのデータは消えません）。")
        : t("Web OS の更新でファイルが入れ替わり、一部の読み込みに失敗しています。再読み込みすると最新版に切り替わります（保存済みのデータは消えません）。");
    const btn = document.createElement("button");
    btn.textContent = t("再読み込み");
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
    // The banner only appears after a plain reload already failed,
    // so its button goes straight to the hard recovery (cache purge
    // + reload) instead of repeating the reload that did not heal.
    btn.addEventListener("click", () => {
      void hardRecoverFromChunkFailure();
    });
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
export function reportChunkFailure(source: string, err?: unknown): void {
  lastFailureAt = Date.now();
  if (managedLoadDepth > 0) {
    // A managed loader (lib/loadRetry) is actively retrying this
    // failure in place; escalating to a full-page reload now would
    // destroy the recovery in progress. The loader owns the outcome
    // (success, or its own error UI after the attempts run out).
    console.warn(
      `[webos] chunk load failed (${source}); managed retry in progress — not reloading`,
    );
    logRecoveryEvent(source, "managed-deferred", err);
    return;
  }
  // Offline (field chain 2026-12-19): reloading cannot reach the
  // fresh build, so it only throws away the running session (and,
  // on the stale-index path, can land the user on an older cached
  // build). Defer instead: banner now, one recorded reload when
  // the `online` event fires.
  if (isOffline()) {
    console.warn(
      `[webos] chunk load failed (${source}) while offline; deferring reload until back online`,
    );
    logRecoveryEvent(source, "offline-deferred", err);
    showRecoveryBanner("offline");
    armOnlineRetry();
    return;
  }
  // First-ever boot (HAR item 2, 2026-12-17): this device has never
  // landed a build (webos.lastLandedBuild unset), so a chunk
  // failure cannot be a stale-index version mismatch — the running
  // index IS the served build. The measured cause was the chunk-key
  // race (503 until the key lands), which the in-place retry
  // machinery converges on its own; an automatic reload here just
  // booted the OS twice. Log and let the retries work.
  let firstBoot = false;
  try {
    firstBoot = !localStorage.getItem("webos.lastLandedBuild");
  } catch {
    /* ignore */
  }
  if (firstBoot) {
    console.warn(`[webos] chunk load failed (${source}) during first boot; not auto-reloading`);
    logRecoveryEvent(source, "first-boot-deferred", err);
    return;
  }
  const recent = readReloadLog().length + inMemoryReloads;
  if (recent >= 1) {
    console.warn(`[webos] chunk load failed again (${source}); showing recovery banner instead of reloading`);
    logRecoveryEvent(source, "banner", err);
    showRecoveryBanner();
    return;
  }
  console.warn(`[webos] chunk load failed (${source}); reloading once to pick up the fresh build`);
  logRecoveryEvent(source, "reload", err);
  recordReload();
  inMemoryReloads += 1;
  window.location.reload();
}

/** True when the error's message matches one of the ambiguous
 *  patterns but the escalation rule (a vite:preloadError moments
 *  earlier) is not met: an ordinary application error that merely
 *  LOOKS like the chunk-failure shapes. Logged, never reloaded. */
function isAmbiguousOnlyError(err: unknown): boolean {
  const haystack = errorHaystack(err);
  if (!haystack) return false;
  if (CHUNK_ERROR_PATTERNS.some((p) => haystack.includes(p))) return false;
  return AMBIGUOUS_CHUNK_PATTERNS.some((p) => haystack.includes(p));
}

function handleGlobalError(source: string, err: unknown): void {
  if (isChunkLoadError(err)) {
    reportChunkFailure(source, err);
  } else if (isAmbiguousOnlyError(err)) {
    console.warn(
      `[webos] ignoring ambiguous error from ${source} (no recent chunk preload failure; not treated as a chunk load error)`,
      err,
    );
    logRecoveryEvent(source, "ignored-ambiguous", err);
  }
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
    // Remember the payload: its message names the failed chunk URL,
    // which the managed loader (lib/loadRetry) uses to evict the
    // chunk from the SW shell cache before retrying. Note that
    // preventDefault() also makes __vitePreload swallow the error
    // and resolve the import with `undefined` — the managed loader
    // treats a resolved-but-empty module as a failure for exactly
    // this reason.
    lastPreloadError =
      (event as unknown as { payload?: unknown }).payload ?? lastPreloadError;
    // The timestamp arms the ambiguous-pattern escalation window
    // (see AMBIGUOUS_CHUNK_PATTERNS above): the poisoned-module
    // replays this event precedes happen within moments of it.
    lastPreloadErrorAt = Date.now();
    reportChunkFailure("vite:preloadError", lastPreloadError);
  });

  window.addEventListener("unhandledrejection", (event) => {
    handleGlobalError("unhandledrejection", event.reason);
  });

  window.addEventListener("error", (event) => {
    handleGlobalError("window.onerror", event.error ?? event.message);
  });

  // A tab that has been running fine for a while earns back its one
  // automatic reload for the next, unrelated incident. The clear
  // only happens once failures have actually stopped: clearing on
  // a fixed 90s timer re-armed the reload while a slow (offline)
  // boot was still failing, producing the second reload of the
  // 2026-12-19 field chain. Re-check and re-arm instead.
  const healthyClear = () => {
    if (Date.now() - lastFailureAt < HEALTHY_CLEAR_MS) {
      window.setTimeout(healthyClear, HEALTHY_CLEAR_MS);
      return;
    }
    try {
      sessionStorage.removeItem(RELOAD_LOG_KEY);
    } catch {
      /* ignore */
    }
    inMemoryReloads = 0;
  };
  window.setTimeout(healthyClear, HEALTHY_CLEAR_MS);
}
