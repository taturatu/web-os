/**
 * Ultraviolet + Bare-Mux + Epoxy(Wisp) bootstrap.
 *
 * How the pieces fit together:
 *  - /sw.js (public/sw.js) hosts the Ultraviolet service worker.
 *  - Bare-Mux v2 moves the actual networking into a worker
 *    (/baremux/worker.js); both this page and the UV service worker talk to it.
 *  - SharedWorker is the normal host for that worker — but Chrome for
 *    Android does not implement SharedWorker at all, and bare-mux 2.1.9's
 *    WorkerConnection dereferences the bare `SharedWorker` global when
 *    handed a worker path, so init died there with
 *    "ReferenceError: SharedWorker is not defined". On such browsers we
 *    host the same bundle in a Dedicated Worker instead
 *    (/baremux/dedicated-worker.js bridges the bundle's onconnect-based,
 *    MessagePort-shaped protocol) and hand bare-mux MessagePorts
 *    directly — a constructor form it supports natively
 *    (string | MessagePort | Promise<MessagePort>). The UV service
 *    worker obtains its port by posting {type:"getPort"} to window
 *    clients; with a SharedWorker bare-mux answers that itself, in the
 *    fallback we answer it from the page with dedicated-worker ports
 *    (installSwPortResponder below).
 *  - The transport plugged into Bare-Mux is Epoxy
 *    (@mercuryworkshop/epoxy-transport, served from /epoxy/index.mjs), which
 *    speaks the **Wisp protocol** to our Cloudflare Worker and adds
 *    epoxy-tls end-to-end encryption on top.
 *
 *  IMPORTANT — epoxy-transport is pinned to 2.1.29 on purpose:
 *  bare-mux 2.1.x hands request headers to the transport as a *plain object*
 *  (Object.fromEntries of the Headers), but epoxy-transport 3.x iterates
 *  them (`for (const [k, v] of headers)`), which throws
 *  "TypeError: headers is not iterable" for every proxied page.
 *  2.1.29 passes the headers object straight to the epoxy client and is the
 *  last version compatible with bare-mux 2.1.x. libcurl-transport 2.x has
 *  the same iteration bug, so it cannot be pointed at directly either —
 *  the libcurl engine below goes through a one-file adapter
 *  (/libcurl/adapter.mjs) that converts plain-object headers to entry
 *  arrays before delegating to the real LibcurlClient.
 *
 *  Two engines, switchable in the Browser UI (persisted in localStorage,
 *  default libcurl):
 *   - epoxy: the original transport. Its hyper-based HTTP/2 stack gets
 *     RST_STREAM (PROTOCOL_ERROR) from YouTube, so YouTube never loads.
 *   - libcurl: libcurl.js (real curl/nghttp2 in WASM) over the same Wisp
 *     tunnel — a standards-compliant h2 client, which YouTube accepts.
 *  On top of the manual switch, the Browser keeps a per-domain memory
 *  (see ENGINE_BY_HOST below): a host known to need a specific engine
 *  is opened on it directly, and a failed load automatically retries
 *  on the other engine.
 *
 *  Why Epoxy instead of using @mercuryworkshop/wisp-js directly?
 *  wisp-js ships a Wisp *client connection* (and a WebSocket polyfill), but it
 *  does not export a Bare-Mux-compatible transport object. Epoxy is the
 *  MercuryWorkshop-maintained Bare-Mux transport whose entire job is talking
 *  to a Wisp server, so the traffic path is still:
 *      browser -> Wisp (WebSocket) -> apps/wisp-worker -> target site
 *  exactly as specified; wisp-js remains a dependency and its packet format
 *  is what the worker implements.
 */
import { BareClient, BareMuxConnection } from "@mercuryworkshop/bare-mux";
import { getWispUrl, selectWispEndpoint } from "./wisp";
import { getGateToken, relayEndpoint } from "./proxyGate";
import { IS_INSTABOX_FLAVOR } from "./flavor";
import { PROXY_ORIGIN } from "./proxyBridge";
import { BASE_URL, withBase } from "./base";
import {
  trackProxyEngine,
  trackProxyInitResult,
  trackProxyLeg,
} from "./activityAnalytics";

interface UvConfig {
  prefix: string;
  encodeUrl: (url: string) => string;
  decodeUrl: (url: string) => string;
}

declare global {
  interface Window {
    __uv$config?: UvConfig;
  }
}

let initPromise: Promise<void> | null = null;

/**
 * Race a promise against a deadline. Several bare-mux / service-worker
 * calls below have no built-in timeout: if the mux worker is frozen or
 * was reaped (common on mobile), the call simply never settles, and the
 * caller latches forever — the Browser's engine select stayed disabled
 * for the whole session because `switchingTransport` never reset, and
 * proxy init sat in "starting" with no error and no retry. Timing the
 * call out turns those silent hangs into ordinary, retryable failures.
 */
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${ms}ms`)),
      ms,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`failed to load ${src}`));
    document.head.appendChild(s);
  });
}

/** Proxy engine selectable in the Browser UI. Persisted in localStorage. */
export type TransportEngine = "epoxy" | "libcurl";

const ENGINE_STORAGE_KEY = "webos.transportEngine";
/**
 * Native-TLS relay endpoint (apps/relay-worker). Both engines are
 * loaded through the relay wrappers in /relay/: requests to hosts on
 * the relay allowlist (X and the apps' API hosts — see
 * public/relay/relay-core.mjs) terminate their TLS at the relay
 * Worker's fetch() instead of the WASM transports, whose TLS
 * fingerprint large sites' risk engines reject. Everything else —
 * and any request the relay fails — uses the selected engine over
 * Wisp exactly as before.
 * Google hosts were on the allowlist until 2026-11-26; they were
 * removed by user decision so Google traffic exits from the home IP
 * over Wisp (the relay's Cloudflare egress drew the sorry page).
 */
/**
 * In the InstaBox-only flavor the native-TLS relay is disabled via
 * the "off" sentinel (see public/relay/relay-core.mjs): every
 * proxied request rides Wisp — i.e. the self-hosted route — for every host.
 */
const RELAY_URL = IS_INSTABOX_FLAVOR ? "off" : relayEndpoint("/fetch");
/**
 * General browsing relay (2026-12-08): the /browse endpoint of the
 * same relay Worker — a Wisp-independent path for general hosts,
 * with the bridge route policies enforced server-side. Disabled
 * ("off") in the InstaBox-only flavor like the native relay: that
 * flavor's traffic is pinned to the self-hosted route for every host.
 */
const BROWSE_URL = IS_INSTABOX_FLAVOR ? "off" : relayEndpoint("/browse");
const TRANSPORT_PATHS: Record<TransportEngine, string> = {
  epoxy: withBase("/relay/epoxy.mjs"),
  // The relay wrapper around the libcurl adapter (not the raw libcurl
  // dist) — see the header comment.
  libcurl: withBase("/relay/libcurl.mjs"),
};

function loadTransportEngine(): TransportEngine {
  // Default is libcurl: epoxy's hyper HTTP/2 stack is reset by YouTube
  // (RST_STREAM PROTOCOL_ERROR), so YouTube cannot even load on epoxy,
  // while libcurl (real curl/nghttp2 in WASM) plays it. An explicit
  // user choice in localStorage is still respected either way.
  try {
    return localStorage.getItem(ENGINE_STORAGE_KEY) === "epoxy" ? "epoxy" : "libcurl";
  } catch {
    return "libcurl";
  }
}

let transportEngine: TransportEngine = loadTransportEngine();

export function getTransportEngine(): TransportEngine {
  return transportEngine;
}

/**
 * Manual engine lock (2026-11-26, user requirement from the egress
 * diagnosis): ENGINE_STORAGE_KEY is only ever written by the manual
 * toolbar switch (setTransportEngine), so its presence means the
 * user explicitly picked an engine. While that choice exists, the
 * automatic machinery must NOT override it: no per-host align, no
 * heal→fallback engine switch, no rewriting of the per-host memory.
 * The user releases the lock by choosing 「自動」 in the same select
 * (clearManualEngineChoice). Diagnosis: web-os-egress-diag-20261126.md §4.
 */
export function hasManualEngineChoice(): boolean {
  try {
    const v = localStorage.getItem(ENGINE_STORAGE_KEY);
    return v === "epoxy" || v === "libcurl";
  } catch {
    return false;
  }
}

/** Release the manual lock and return to automatic engine selection. */
export function clearManualEngineChoice(): void {
  try {
    localStorage.removeItem(ENGINE_STORAGE_KEY);
  } catch {
    /* storage unavailable */
  }
}

/* ------------------------------------------------------------------ *
 * Path mode (2026-12-08, owner request): WHICH route proxied HTTP
 * requests take, independent of the engine choice above.
 *   "auto"  — Wisp first (today's behavior, allowlist hosts via the
 *             native-TLS relay); a request whose Wisp leg fails is
 *             retried over the general browsing relay (/browse).
 *   "wisp"  — Wisp only, exactly the pre-2026-12-08 behavior.
 *   "relay" — the browsing relay first for every HTTP request, Wisp
 *             as the fallback leg. WebSockets still ride Wisp in
 *             every mode (the relay is HTTP-only), and the relay
 *             path exits from Cloudflare, so some sites refuse it —
 *             the Browser UI says so where the mode is picked.
 * Persisted in localStorage; default "auto". The leg order itself
 * is implemented in public/relay/relay-core.mjs from the transport
 * options (browse URL + pathMode) — this module only owns the
 * preference and passes it down on every transport apply. The
 * browsing host keeps its own copy (init config + set-path-mode
 * messages, see src/proxy-host/main.ts).
 * ------------------------------------------------------------------ */

export type PathMode = "auto" | "wisp" | "relay";

const PATH_MODE_STORAGE_KEY = "webos.pathMode";

function loadPathMode(): PathMode {
  try {
    const v = localStorage.getItem(PATH_MODE_STORAGE_KEY);
    return v === "wisp" || v === "relay" ? v : "auto";
  } catch {
    return "auto";
  }
}

let pathMode: PathMode = loadPathMode();

export function getPathMode(): PathMode {
  return pathMode;
}

/** True when the browsing relay may be used at all in this build. */
export function browsePathAvailable(): boolean {
  return BROWSE_URL !== "off";
}

/**
 * Persist a new path mode and re-apply the shell-side transport
 * with it (the browsing host is commanded separately by the
 * Browser through ProxyFrame.setPathMode).
 */
export async function setPathMode(mode: PathMode): Promise<void> {
  pathMode = mode;
  try {
    localStorage.setItem(PATH_MODE_STORAGE_KEY, mode);
  } catch {
    /* storage unavailable: the in-memory choice still applies */
  }
  await applyTransport();
}

/**
 * Switch the proxy engine and re-apply the transport to the mux worker
 * (same mechanism refreshTransport() uses to heal a dropped Wisp socket).
 * Callers should treat a rejection as "the new engine failed to start".
 * This is the MANUAL switch: the choice is persisted as the user's
 * global preference (ENGINE_STORAGE_KEY).
 */
export async function setTransportEngine(engine: TransportEngine): Promise<void> {
  try {
    localStorage.setItem(ENGINE_STORAGE_KEY, engine);
  } catch {
    /* storage unavailable: the in-memory choice still applies */
  }
  await applyTransportEngine(engine);
}

/**
 * Apply an engine WITHOUT touching the persisted global preference.
 * Used by the per-domain memory and the automatic fallback in the
 * Browser: the transport that is actually running changes, but the
 * user's manual default (what a fresh session starts with) does not.
 */
export async function applyTransportEngine(engine: TransportEngine): Promise<void> {
  transportEngine = engine;
  await applyTransport();
}

/* ------------------------------------------------------------------ *
 * Per-domain engine memory.
 *
 * Some sites only open on one engine (YouTube resets epoxy's HTTP/2;
 * a few sites fail inside libcurl's session). When a host is known to
 * work on a specific engine, the Browser switches the applied engine
 * to the remembered one for that host and falls back to the other
 * engine automatically when a load fails. Stored as a JSON object
 * { host: engine } in localStorage; capped so it cannot grow forever.
 * ------------------------------------------------------------------ */

const ENGINE_BY_HOST_KEY = "webos.engineByHost";
const ENGINE_BY_HOST_LIMIT = 200;

function loadEngineByHost(): Record<string, TransportEngine> {
  try {
    const raw = localStorage.getItem(ENGINE_BY_HOST_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, TransportEngine> = {};
    for (const [host, value] of Object.entries(parsed)) {
      if (value === "epoxy" || value === "libcurl") out[host] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Static per-host engine defaults, consulted only when the learned
 * memory has no entry for the host. google.com properties default to
 * epoxy: reCAPTCHA's verification flow (demo/search sorry-page
 * checkbox) only completes on epoxy — measured 2026-11-25 after the
 * msgsource1 fix restored MessageEvent.source for proxied frame
 * channels (token issued, no challenge). A learned entry, once
 * recorded from an actual load outcome, always wins over these.
 */
const STATIC_ENGINE_BY_HOST: Record<string, TransportEngine> = {
  "google.com": "epoxy",
  "www.google.com": "epoxy",
  "recaptcha.net": "epoxy",
  "www.recaptcha.net": "epoxy",
};

export function getRememberedEngine(host: string): TransportEngine | null {
  if (!host) return null;
  // Manual lock: the remembered/static per-host engine must not
  // override the user's explicit choice (see hasManualEngineChoice).
  if (hasManualEngineChoice()) return null;
  return loadEngineByHost()[host] ?? STATIC_ENGINE_BY_HOST[host] ?? null;
}

export function rememberEngineForHost(host: string, engine: TransportEngine): void {
  if (!host) return;
  // Manual lock: never rewrite the per-host memory while the user
  // has pinned an engine by hand.
  if (hasManualEngineChoice()) return;
  try {
    const map = loadEngineByHost();
    if (map[host] === engine) return;
    map[host] = engine;
    const hosts = Object.keys(map);
    if (hosts.length > ENGINE_BY_HOST_LIMIT) {
      // Drop the oldest entries (object key order is insertion order).
      for (const h of hosts.slice(0, hosts.length - ENGINE_BY_HOST_LIMIT)) delete map[h];
    }
    localStorage.setItem(ENGINE_BY_HOST_KEY, JSON.stringify(map));
  } catch {
    /* storage unavailable: memory is best-effort */
  }
}

export function forgetRememberedEngine(host: string): void {
  try {
    const map = loadEngineByHost();
    if (!(host in map)) return;
    delete map[host];
    localStorage.setItem(ENGINE_BY_HOST_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

const BAREMUX_WORKER = withBase("/baremux/worker.js");
const BAREMUX_DEDICATED_WORKER = withBase("/baremux/dedicated-worker.js");

/** True when the browser can host the bare-mux worker as a SharedWorker. */
export const HAS_SHARED_WORKER = typeof SharedWorker !== "undefined";

/* ------------------------------------------------------------------ *
 * Dedicated-Worker fallback for browsers without SharedWorker
 * (Chrome for Android). The bare-mux bundle runs inside one dedicated
 * worker owned by this page; every consumer gets its own MessagePort
 * into it, and the transport singleton inside is shared by all ports.
 * ------------------------------------------------------------------ */

let muxWorker: Worker | null = null;
let muxPortWaiters: Array<{
  resolve: (port: MessagePort) => void;
  reject: (err: Error) => void;
}> = [];

function ensureMuxWorker(): Worker {
  if (muxWorker) return muxWorker;
  const worker = new Worker(BAREMUX_DEDICATED_WORKER);
  worker.onmessage = (event: MessageEvent) => {
    const data = event.data as { type?: string; port?: MessagePort } | null;
    if (data?.type === "bare-mux:port" && data.port) {
      const waiter = muxPortWaiters.shift();
      if (waiter) waiter.resolve(data.port);
      else data.port.close(); // nobody asked for it — don't leak the endpoint
    }
  };
  worker.onerror = () => {
    // A dead worker must not leave port requests hanging until timeout.
    const waiters = muxPortWaiters;
    muxPortWaiters = [];
    if (muxWorker === worker) muxWorker = null;
    for (const w of waiters) w.reject(new Error("bare-mux fallback worker failed"));
  };
  muxWorker = worker;
  return worker;
}

function requestMuxPort(timeoutMs = 4000): Promise<MessagePort> {
  const worker = ensureMuxWorker();
  return new Promise<MessagePort>((resolve, reject) => {
    const waiter = {
      resolve: (port: MessagePort) => {
        clearTimeout(timer);
        resolve(port);
      },
      reject: (err: Error) => {
        clearTimeout(timer);
        reject(err);
      },
    };
    const timer = setTimeout(() => {
      muxPortWaiters = muxPortWaiters.filter((w) => w !== waiter);
      reject(new Error("timed out waiting for a bare-mux port from the fallback worker"));
    }, timeoutMs);
    muxPortWaiters.push(waiter);
    worker.postMessage({ type: "bare-mux:request-port" });
  });
}

/**
 * A fresh MessagePort connected to the bare-mux worker hosted in a
 * dedicated worker. If the worker died (mobile browsers reap background
 * workers aggressively), rebuild it once before giving up.
 */
async function acquireMuxPort(): Promise<MessagePort> {
  try {
    return await requestMuxPort();
  } catch (firstError) {
    muxWorker?.terminate();
    muxWorker = null;
    try {
      return await requestMuxPort();
    } catch {
      throw firstError instanceof Error
        ? firstError
        : new Error("failed to reach the bare-mux fallback worker");
    }
  }
}

let swPortResponderInstalled = false;

/**
 * Fallback mode only: the UV service worker obtains its bare-mux port by
 * posting {type:"getPort", port} to window clients and waiting to be
 * handed a MessagePort on that port (bare-mux's WorkerConnection
 * client-port protocol). With a SharedWorker, bare-mux registers the
 * responder itself when constructed with a path; with the dedicated-
 * worker host, the page must answer with one of its ports instead.
 */
function installSwPortResponder(): void {
  if (swPortResponderInstalled || HAS_SHARED_WORKER) return;
  if (!("serviceWorker" in navigator)) return;
  swPortResponderInstalled = true;
  navigator.serviceWorker.addEventListener("message", (event) => {
    const data = event.data as { type?: string; port?: MessagePort } | null;
    if (!data || data.type !== "getPort" || !data.port) return;
    const replyPort = data.port;
    acquireMuxPort()
      .then((port) => replyPort.postMessage(port, [port]))
      .catch((err) =>
        console.warn("bare-mux: could not supply a port to the service worker", err),
      );
  });
}

/**
 * (Re)apply the selected engine's transport to the Bare-Mux worker and
 * verify it actually stuck. bare-mux keeps the transport as a singleton inside the
 * mux worker; if that worker is restarted by the browser (tab freeze /
 * discard, SW update, memory pressure — all common on mobile), the transport
 * is silently gone and every proxied fetch fails with
 * "there are no bare clients". Verification + retry makes init fail loudly
 * instead of letting the first navigation hit that error.
 */
async function applyTransport(): Promise<void> {
  // Pick the Wisp endpoint first (self-hosted primary, Cloudflare Worker
  // fallback — see lib/wisp.ts). Cached for a few seconds, so the
  // retry loop below and worker-restart re-applications stay cheap.
  await selectWispEndpoint();
  const transportPath = TRANSPORT_PATHS[transportEngine];
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      // SharedWorker browsers keep the original path-based connection;
      // without SharedWorker, hand bare-mux a MessagePort into the
      // dedicated-worker host instead of a path (see fallback above).
      const connection = HAS_SHARED_WORKER
        ? new BareMuxConnection(BAREMUX_WORKER)
        : new BareMuxConnection(await acquireMuxPort());
      // setTransport waits for the mux worker to answer; a frozen /
      // reaped worker never does. Bound the whole apply+verify so the
      // retry loop (and the UI latches above it) always make progress.
      const name = await withTimeout(
        (async () => {
          await connection.setTransport(transportPath, [
            {
              wisp: getWispUrl(),
              relay: RELAY_URL,
              // General browsing relay + path mode (2026-12-08):
              // relay-core.mjs orders the request legs from these.
              browse: BROWSE_URL,
              pathMode,
              // Proxy gate (2026-11-28): the relay rejects data
              // requests without this token; the mux worker attaches
              // it as a header on relay calls (relay-core.mjs).
              relayToken: getGateToken() ?? undefined,
            },
          ]);
          return connection.getTransport();
        })(),
        20000,
        "applying the proxy transport",
      );
      if (name === transportPath) {
        trackProxyEngine(transportEngine, pathMode);
        return;
      }
      lastError = new Error(`transport verification failed (got ${name || "none"})`);
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
  }
  throw lastError instanceof Error ? lastError : new Error("failed to set Bare-Mux transport");
}

let refreshListenerInstalled = false;

/**
 * The mux worker posts {type:"refreshPort"} on the "bare-mux"
 * BroadcastChannel every time it (re)starts. After a restart its transport
 * singleton is empty, so re-apply the transport right away; otherwise the
 * next proxied fetch throws "there are no bare clients" inside the iframe.
 */
function installTransportRefreshListener(): void {
  if (refreshListenerInstalled || typeof BroadcastChannel === "undefined") return;
  refreshListenerInstalled = true;
  const channel = new BroadcastChannel("bare-mux");
  let reapplying = false;
  channel.onmessage = (event) => {
    const data = event.data as { type?: string; host?: string; ok?: boolean; error?: string; via?: string } | null;
    // Relay transport diagnostics (posted by public/relay/relay-core.mjs
    // from inside the mux worker, whose console/network the page cannot
    // see). Keep the recent events on a window array for tests/support.
    if (data?.type === "webos-relay") {
      const w = window as unknown as { __webosRelayEvents?: unknown[] };
      (w.__webosRelayEvents ??= []).push({ ...data, at: Date.now() });
      if (w.__webosRelayEvents.length > 100) w.__webosRelayEvents.splice(0, w.__webosRelayEvents.length - 100);
      // 2026-12-30 analytics gaps: aggregate which relay leg served a request
      // (wisp / browse / fetch / browse-hedge → hedge) and how many failed.
      // Counts only — the host name in the event is never forwarded.
      trackProxyLeg(typeof data.via === "string" ? data.via : "other", data.ok === true);
      if (!data.ok) console.warn(`[webos] relay failed for ${data.host}: ${data.error}`);
      return;
    }
    if (data?.type !== "refreshPort" || reapplying) return;
    reapplying = true;
    applyTransport()
      .catch((err) => console.warn("bare-mux: transport re-apply after worker restart failed", err))
      .finally(() => {
        reapplying = false;
      });
  };
}

/**
 * Transport health watchdog. The refreshPort listener above covers a
 * mux-worker restart only when the broadcast actually reaches a live
 * page. When it does not — the tab was frozen/discarded at the moment
 * of the restart, or the worker died without a clean restart — the
 * transport stays missing and every proxied request fails with
 * "there are no bare clients" until something re-applies it. This
 * watchdog closes that gap: while the page is visible it verifies
 * every 45 s (and immediately when the tab becomes visible again)
 * that a transport is registered in the mux worker, and re-applies
 * the current engine when it is not. A healthy transport is left
 * completely alone — the probe is one read-only getTransport().
 */
let healthWatchStarted = false;
let healthProbeRunning = false;

async function probeTransportPresent(): Promise<boolean> {
  try {
    const connection = HAS_SHARED_WORKER
      ? new BareMuxConnection(BAREMUX_WORKER)
      : new BareMuxConnection(await withTimeout(acquireMuxPort(), 10000, "mux port"));
    const name = await withTimeout(connection.getTransport(), 10000, "getTransport");
    return typeof name === "string" && name.length > 0;
  } catch {
    return false;
  }
}

async function runTransportHealthCheck(): Promise<void> {
  if (healthProbeRunning) return;
  healthProbeRunning = true;
  try {
    if (await probeTransportPresent()) return;
    console.warn("[webos] transport missing from mux worker — re-applying");
    await applyTransport();
  } catch (err) {
    console.warn("[webos] transport health re-apply failed", err);
  } finally {
    healthProbeRunning = false;
  }
}

function startTransportHealthWatch(): void {
  if (healthWatchStarted) return;
  healthWatchStarted = true;
  window.setInterval(() => {
    if (!document.hidden) void runTransportHealthCheck();
  }, 45000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void runTransportHealthCheck();
  });
}

let cookieMirrorListenerInstalled = false;

/**
 * Forward the SW's "updateCookies" notices into proxied iframes.
 *
 * When the UV service worker stores cookies from an HTTP response it
 * posts {msg:"updateCookies", url} — but only to window clients, which
 * is just this top-level Web OS page. The UV handler that maintains a
 * proxied page's document.cookie mirror runs INSIDE the browser /
 * Scratch iframe and never hears it, so JS there keeps seeing the
 * cookie state from page-load time until the next navigation (an SPA
 * reading a token cookie set by its own page load — e.g. Scratch's
 * CSRF token — finds nothing and its login fails). Forward the notice
 * into the proxy-host iframes; the patched UV handler
 * (scripts/copy-assets.mjs, patchUvHandler) listens for it and
 * refreshes its mirror from the shared jar.
 *
 * Recipients are restricted to frames whose src is on PROXY_ORIGIN,
 * and the postMessage targetOrigin is that origin — broadcasting the
 * notice to every iframe in the shell would also deliver it to
 * unrelated third-party embeds (e.g. the wasmdroid frame), which
 * have no business learning which proxied URLs just set cookies.
 */
function installCookieMirrorForwarder(): void {
  if (cookieMirrorListenerInstalled) return;
  if (!("serviceWorker" in navigator)) return;
  cookieMirrorListenerInstalled = true;
  navigator.serviceWorker.addEventListener("message", (event) => {
    const data = event.data as { msg?: string } | null;
    if (!data || data.msg !== "updateCookies") return;
    document.querySelectorAll("iframe").forEach((frame) => {
      try {
        if (!frame.src || new URL(frame.src).origin !== PROXY_ORIGIN) return;
        frame.contentWindow?.postMessage(data, PROXY_ORIGIN);
      } catch {
        /* frame is navigating or already gone */
      }
    });
  });
}

async function initProxyOnce(): Promise<void> {
  if (!("serviceWorker" in navigator)) {
    throw new Error("Service Workers are not supported in this browser");
  }
  // UV bundle + config must exist on the page so we can encode URLs.
  await loadScript(withBase("/uv/uv.bundle.js"));
  await loadScript(withBase("/uv/uv.config.js"));
  if (!window.__uv$config) throw new Error("Ultraviolet config failed to load");

  // Fallback mode: start answering the UV service worker's "getPort"
  // requests before it can start serving proxied fetches.
  installSwPortResponder();
  installCookieMirrorForwarder();

  const registration = await navigator.serviceWorker.register(withBase("/sw.js"), {
    scope: BASE_URL,
    // Always fetch sw.js + its importScripts fresh on update checks, so a
    // deployed SW fix (e.g. the hang guard) is not held back by HTTP cache.
    updateViaCache: "none",
  });
  // serviceWorker.ready can hang indefinitely when an update leaves the
  // registration without an active worker; bound it so init fails (and
  // the one full retry in initProxy gets its chance) instead of the
  // Browser sitting in "starting" forever.
  await withTimeout(
    navigator.serviceWorker.ready,
    30000,
    "waiting for the service worker to become ready",
  );
  if (!registration.active) {
    // First-ever registration: wait until the worker activates — but with a
    // timeout, so a stuck install surfaces as an error instead of hanging
    // on "Starting proxy…" forever.
    await new Promise<void>((resolve, reject) => {
      const deadline = Date.now() + 15000;
      const check = () => {
        if (registration.active) return resolve();
        if (Date.now() > deadline) {
          return reject(new Error("service worker did not activate within 15s — reload the page"));
        }
        setTimeout(check, 50);
      };
      check();
    });
  }

  await applyTransport();
  installTransportRefreshListener();
  startTransportHealthWatch();
}

let prestageStarted = false;

/**
 * Idle prestage (2026-12-30): after boot, during idle time, run
 * gate issuance (PoW) + Wisp endpoint probing + transport apply
 * (epoxy/libcurl WASM init inside the mux worker) ahead of the
 * first browser open, instead of serially inside it. initProxy is
 * idempotent (shared initPromise), so the Browser simply joins
 * this work. Failures are swallowed — the normal init path and
 * its retry/auto-repair remain the authority. Skipped on
 * data-saver / very slow connections so idle prestage never
 * competes with the user's own traffic.
 */
export function prestageProxy(): void {
  if (prestageStarted) return;
  prestageStarted = true;
  try {
    const conn = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } })
      .connection;
    if (conn?.saveData || conn?.effectiveType === "slow-2g" || conn?.effectiveType === "2g") return;
  } catch {
    /* connection API unavailable — proceed */
  }
  const run = () => {
    void (async () => {
      try {
        await selectWispEndpoint(); // gate issuance + parallel probe
      } catch {
        /* initProxy below retries through the normal path */
      }
      await initProxy().catch(() => {
        // Allow a later real init to retry from scratch.
        resetProxyInit();
      });
    })();
  };
  const ric = (
    window as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    }
  ).requestIdleCallback;
  if (ric) ric(run, { timeout: 10000 });
  else window.setTimeout(run, 4000);
}

export function initProxy(): Promise<void> {
  if (initPromise) return initPromise;
  const startedAt = Date.now();
  const p = (async () => {
    try {
      await initProxyOnce();
      trackProxyInitResult(true, Date.now() - startedAt);
    } catch (firstError) {
      // One full retry: a failed first attempt right after a service-worker
      // update (old SW / SharedWorker being replaced under us) usually
      // succeeds on the second pass once the new workers have settled.
      console.warn("proxy init failed, retrying once:", firstError);
      await new Promise((r) => setTimeout(r, 500));
      try {
        await initProxyOnce();
        trackProxyInitResult(true, Date.now() - startedAt);
      } catch (secondError) {
        trackProxyInitResult(false, Date.now() - startedAt);
        throw secondError;
      }
    }
  })();
  initPromise = p;
  // Lazy-init (perf-client1, 2026-12-30): downloads now start this on
  // demand, so a final failure must not leave a permanently rejected
  // promise behind — the next download attempt gets a fresh try.
  p.catch(() => {
    if (initPromise === p) initPromise = null;
  });
  return p;
}

/** Forget a failed init so the UI retry button can start over cleanly. */
export function resetProxyInit(): void {
  initPromise = null;
}

/**
 * Re-apply the transport on demand. Needed because Epoxy has no Wisp
 * reconnect: if the Wisp WebSocket drops (box suspend, idle timeout on the
 * publishing proxy, network switch), the transport object stays registered
 * but every request fails with "Wisp: MuxTaskEnded". Re-setting the
 * transport builds a fresh Epoxy client and Wisp connection.
 *
 * The endpoint is re-probed (forced, no cache) before re-applying: if
 * self-hosted went down we land on the Cloudflare Worker fallback, and once
 * self-hosted is back the next refresh returns to it.
 */
export async function refreshTransport(): Promise<void> {
  // Lazy shell init (perf-client1, 2026-12-30): the shell-origin
  // transport exists only after a proxied download started initProxy.
  // Nothing to refresh before that — and calling applyTransport here
  // would wake the shell Bare-Mux worker / Wisp probe that the lazy
  // init is meant to keep dormant (e.g. on every visibilitychange).
  if (!initPromise) return;
  await selectWispEndpoint({ force: true });
  await applyTransport();
}

/** Turn a real URL into the proxied URL the iframe should load. */
export function proxiedUrl(target: string): string {
  const cfg = window.__uv$config;
  if (!cfg) throw new Error("proxy not initialized");
  return location.origin + cfg.prefix + cfg.encodeUrl(target);
}

/**
 * True when `url` is a UV-proxied URL (dl-fix1). Since the origin
 * isolation (2026-11-27) proxied URLs live on the proxy origin; the
 * shell origin is still accepted so a URL copied from an older build
 * (or typed by hand) decodes the same way.
 */
export function isProxiedUrl(url: string): boolean {
  const cfg = window.__uv$config;
  if (!cfg) return false;
  try {
    const u = new URL(url, location.origin);
    return (
      (u.origin === location.origin || u.origin === PROXY_ORIGIN) &&
      u.pathname.startsWith(cfg.prefix)
    );
  } catch {
    return false;
  }
}

/** Inverse of proxiedUrl(): recover the real URL from a proxied one. Returns null when the URL is not one of ours. */
export function unproxiedUrl(proxied: string): string | null {
  const cfg = window.__uv$config;
  if (!cfg) return null;
  try {
    const u = new URL(proxied, location.origin);
    if (
      (u.origin !== location.origin && u.origin !== PROXY_ORIGIN) ||
      !u.pathname.startsWith(cfg.prefix)
    )
      return null;
    return cfg.decodeUrl(u.pathname.slice(cfg.prefix.length) + u.search + u.hash);
  } catch {
    return null;
  }
}

let bareClient: BareClient | null = null;

/**
 * A BareClient bound to the same Bare-Mux worker the service worker
 * uses. Fetching through it goes page -> mux worker -> Epoxy(Wisp) ->
 * worker -> target, i.e. the exact same transport as proxied pages, but the
 * Response lands here in the page where we can turn it into a Blob download.
 * Only usable after initProxy() has configured the transport.
 */
export function getBareClient(): BareClient {
  if (!bareClient) {
    // BareClient also accepts a Promise<MessagePort> in place of a path;
    // in fallback mode the port comes from the dedicated-worker host.
    bareClient = HAS_SHARED_WORKER
      ? new BareClient(BAREMUX_WORKER)
      : new BareClient(acquireMuxPort());
  }
  return bareClient;
}
