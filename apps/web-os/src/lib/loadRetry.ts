/**
 * Managed retry for lazy app loads (load-retry1, 2026-11-30).
 *
 * The failure this guards against (measured during the 400-app
 * verification): the SW serves /assets/* cache-first, so opening an
 * app pack that is not cached yet during a network flap is answered
 * 504 "offline: asset not cached" and the dynamic import fails. The
 * window used to end up broken — title bar only, plus a raw
 * "Cannot read properties of undefined (reading '<Xxx>App')" —
 * because of how the failure surfaces:
 *
 *  - When Vite's preload helper hits the failed fetch it dispatches
 *    `vite:preloadError`; lib/chunkRecovery preventDefault()s that
 *    event (to run its own recovery), which makes __vitePreload
 *    SWALLOW the error and resolve the import with `undefined`.
 *    `(await loader())[name]` then reads a property of undefined.
 *  - chunkRecovery's own recovery is a full-page reload — effective
 *    for a stale tab after a deployment, but a sledgehammer for a
 *    transient flap: it throws away every open window even though
 *    the pack would load fine a second later.
 *
 * Policy implemented here:
 *  - A load is attempted up to MAX_ATTEMPTS times with a short
 *    backoff. A resolved module that fails validation (missing
 *    export — the swallowed-error shape above) counts as a failure
 *    exactly like a rejection.
 *  - Before each retry, the failed chunk is evicted from the SW
 *    shell cache (best effort, via the "webos:cache-evict" SW
 *    message) so a bad entry can never be served twice, and an SW
 *    update check is poked in case the worker itself is stale.
 *    (The 504 itself is never cached — shellCachePut stores 200s
 *    only — so once the network is back a plain re-import already
 *    heals; the eviction covers the rarer poisoned-200 case.)
 *  - While a retry sequence runs, chunkRecovery's reload escalation
 *    is deferred (begin/endManagedChunkLoad), so the first failed
 *    attempt cannot trigger a page reload underneath the retry.
 *  - If every attempt fails, the error propagates to the caller,
 *    whose UI offers a manual retry — no raw error text, no broken
 *    half-rendered window. The UI hosts (VersionedApp, Desktop's
 *    PackAppHost) additionally report the exhausted failure to
 *    lib/chunkRecovery: some chunk failures poison the page
 *    session's module map (a bad body parsed once replays as an
 *    instant SyntaxError on every later import, no network), so
 *    in-session retries can never converge and the guarded
 *    one-time reload is the only way out (measured 2026-12-02).
 *
 * The happy path is untouched: the first attempt is the plain load,
 * with no added latency and no duplicate fetch.
 */
import type { ComponentType } from "react";
import {
  beginManagedChunkLoad,
  endManagedChunkLoad,
  lastChunkErrorUrl,
} from "./chunkRecovery";
import { fetchAppManifest } from "./manifestFetch";
import { assetPathFromMessage } from "./base";
import { trackAppLoad } from "./activityAnalytics";

const MAX_ATTEMPTS = 3;
const BACKOFF_MS = [600, 1600];
const EVICT_ACK_TIMEOUT_MS = 1000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function chunkUrlFromError(err: unknown): string | null {
  if (!err) return null;
  const message = (err as { message?: string }).message || String(err);
  return assetPathFromMessage(message);
}

/**
 * Ask the service worker to drop one chunk URL from the offline
 * shell cache, so the next import goes to the network instead of
 * being served a stored copy. Best effort: resolves when the SW
 * acknowledges, after a short timeout, or immediately when there
 * is no controlling SW.
 */
function evictFromShellCache(pathname: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      const ctrl =
        typeof navigator !== "undefined"
          ? navigator.serviceWorker?.controller
          : null;
      if (!ctrl) {
        resolve();
        return;
      }
      const url = new URL(pathname, window.location.origin).href;
      const channel = new MessageChannel();
      const timer = setTimeout(() => resolve(), EVICT_ACK_TIMEOUT_MS);
      channel.port1.onmessage = () => {
        clearTimeout(timer);
        resolve();
      };
      ctrl.postMessage({ type: "webos:cache-evict", urls: [url] }, [
        channel.port2,
      ]);
    } catch {
      resolve();
    }
  });
}

/** Fire-and-forget SW update check (a stale worker heals itself). */
function pokeServiceWorkerUpdate(): void {
  try {
    void navigator.serviceWorker
      ?.getRegistration()
      .then((reg) => reg?.update())
      .catch(() => undefined);
  } catch {
    /* no SW — nothing to poke */
  }
}

/**
 * Run `fn` until it resolves with a value `isValid` accepts, up to
 * MAX_ATTEMPTS times with backoff. Rejects with the last error (or
 * a synthetic one when every attempt resolved-but-invalid).
 *
 * `attempt` (1-based) is handed to `fn` so loaders whose URL is
 * under their own control can cache-bust retries (app-load-retry2,
 * 2026-12-28: the browser's module map remembers a failed import URL
 * for the life of the document, so re-importing the same URL is an
 * instant failure with no network).
 */
export async function retryLoad<T>(
  fn: (attempt: number) => Promise<T>,
  isValid: (value: T) => boolean,
  label = "app",
): Promise<T> {
  beginManagedChunkLoad();
  let lastErr: unknown = null;
  try {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const value = await fn(attempt);
        if (isValid(value)) {
          // 2026-12-30 analytics gaps: recovered after a retry (count only).
          if (attempt > 1) trackAppLoad("retry", label, attempt - 1);
          return value;
        }
        // Resolved but unusable — the swallowed chunk-error shape
        // (module undefined / export missing). Counts as a failure.
        lastErr = new Error("load resolved with an unusable module");
      } catch (err) {
        lastErr = err;
      }
      if (attempt < MAX_ATTEMPTS) {
        const badUrl = chunkUrlFromError(lastErr) ?? lastChunkErrorUrl();
        if (badUrl) await evictFromShellCache(badUrl);
        pokeServiceWorkerUpdate();
        // Kick a manifest poll in the background: on the main
        // edition each poll re-verifies / backfills the chunk key
        // from the relay (lib/manifestFetch), and a wrong or
        // missing chunk key is the one cause of chunk failure that
        // neither eviction nor an SW update can fix. Fire-and-
        // forget — the poll also refreshes the manifest history
        // the dynamic loader resolves pack files from, and the
        // next attempt may already find the key in place.
        void fetchAppManifest().catch(() => undefined);
        await sleep(BACKOFF_MS[attempt - 1] ?? BACKOFF_MS[BACKOFF_MS.length - 1]);
      }
    }
    trackAppLoad("fail", label);
    throw lastErr ?? new Error("load failed");
  } finally {
    endManagedChunkLoad();
  }
}

/**
 * Load a lazy app pack and return the named component, retrying
 * transient chunk failures as described above.
 */
export async function loadPackComponent<M extends Record<string, unknown>>(
  loader: () => Promise<M>,
  exportName: keyof M,
  label = "app",
): Promise<ComponentType> {
  const mod = await retryLoad(
    loader,
    (m) => {
      const comp = (m as Record<string, unknown> | null | undefined)?.[
        exportName as string
      ];
      return typeof comp === "function" || (typeof comp === "object" && comp !== null);
    },
    label,
  );
  return (mod as Record<string, unknown>)[exportName as string] as ComponentType;
}
