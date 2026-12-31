/**
 * Web OS proxy host page (origin isolation, 2026-11-27).
 *
 * This page is the ONLY content served on the proxy origin
 * (https://md6txy9qhkk6ygsna74zkik6s.pages.dev). The Web OS shell embeds it in an
 * iframe; this page owns everything that must live on the same
 * origin as the proxied documents:
 *  - the Ultraviolet service worker (registered as /sw.js?proxy=1 —
 *    the query is what enables UV routing in the shared sw.js; on
 *    the shell origins the same file runs with UV disabled),
 *  - the Bare-Mux worker + Epoxy/Libcurl transports and the Wisp
 *    endpoint selection (endpoints are supplied by the shell at
 *    init: main flavor = self-hosted via the bridge Worker + the twin
 *    Worker fallback; Cloudflare flavor = the CF Worker),
 *  - the inner iframe that actually displays the proxied page, plus
 *    all the same-origin observation/bridging the shell apps used to
 *    do themselves (URL/title sync, UV error detection, download
 *    click hook, blob save bridges, find / reader / screenshot).
 *
 * The shell drives it over postMessage (see lib/proxyBridge.ts for
 * the trust rules). NOTHING is exposed on `window`: all state lives
 * in module scope, because a proxied page is same-origin with this
 * page and can reach its window/DOM — but not its module bindings
 * (including the session nonce). The parent origin is verified
 * against an allowlist before any command is accepted.
 */
import { BareMuxConnection } from "@mercuryworkshop/bare-mux";
import { ensureGate, gateConnectUrl, getGateToken } from "../lib/proxyGate";
import {
  isBackToBackProbe,
  nextProbeDelayMs,
  wantBodyTextProbe,
} from "./probePolicy";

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

type TransportEngine = "epoxy" | "libcurl";
type PathMode = "auto" | "wisp" | "relay";
type BridgeMode = "browser" | "service" | "scratch" | "ocha";

interface HostEndpoint {
  id: "primary" | "fallback" | "alt";
  label: string;
  url: string;
}

interface HostConfig {
  endpoints: {
    primary: HostEndpoint;
    fallback: HostEndpoint;
    alt?: HostEndpoint[];
  };
  /** Device-held entitlement token mirrored from the shell (see
   * applyRxToken below); null when no entitlement is stored. */
  rxToken?: string | null;
  relayUrl: string;
  relayUrls?: string[];
  browseRelayUrls?: string[];
  /** General browsing relay URL (or "off") + the path mode the
   *  shell's Browser preference currently selects (2026-12-08).
   *  relay-core.mjs orders the request legs from these options;
   *  later changes arrive as "set-path-mode" messages. */
  browseRelayUrl: string;
  pathMode: PathMode;
  engine: TransportEngine;
  bridge: BridgeMode;
  probeSelectors: string[];
  probeTexts: string[];
  probeIntervalMs: number;
  /** perf-client5 (2026-12-30): when true, the body-text probe (which
   *  reads body.innerText and forces a document-wide layout) runs only
   *  on search-engine hosts (the Browser's bot-wall probe); every other
   *  page gets the lightweight probe (title / #errorTrace / readyState
   *  only). Apps that pass boot texts for their own host leave this
   *  unset and keep the body-text probe everywhere. */
  probeTextOnSearchOnly?: boolean;
  autoHeal: boolean;
  allow: string;
  initialUrl: string;
}

const PARENT_ORIGINS = new Set([
  "https://web-os-8z3.pages.dev",
  "https://iexp6066q94yj0cwbmnrtltay.pages.dev",
  // Lite flavor shell (2026-11-28): same protocol, own origin.
  "https://ty0sz5mlwa3s6402p1shyuqtq.pages.dev",
  // Lite Direct flavor shell (2026-11-28): the lite edition whose
  // routes never pass through the home connection; same protocol,
  // own origin.
  "https://i8simgsy86wsncnng61o2v8pj.pages.dev",
  // InstaBox-only flavor shell (2026-11-28): same protocol, own origin.
  // The subdomain is a random string (owner instruction: this
  // flavor's link must not be guessable/identifiable).
  "https://qbr7z6h9vvop1415ojbox6k8k.pages.dev",
  // ChromeOS-dedicated edition shell (2026-12-09). It was missing
  // from this set, so the host silently dropped its init and
  // proxied apps on that edition could never start — added
  // 2026-12-11 when the omission surfaced.
  "https://1ld6dxueab30cuj7zw0x67d8a.pages.dev",
  // Standalone proxy viewer for 「浮気した夫に全部吐かせる」
  // (2026-12-11): a single-game site whose only job is opening
  // that game through this host (src/uwaki-site/).
  "https://934144ec86c3bfd60b6bb1c4f.pages.dev",
  // GitHub Pages copy of the home flavor shell (2026-12-22): same
  // build served from taturatu.github.io. It was missing here AND
  // from the frame-ancestors in proxy-host.headers, so on real
  // devices the browser refused to frame this host at all and the
  // bridge init would have been dropped even if framed.
  "https://taturatu.github.io",
  // Firebase Hosting copy of the home flavor shell (2026-12-22).
  "https://web-os-tatu.web.app",
  "https://web-os-tatu.firebaseapp.com",
  // Vercel Hosting copy of the home flavor shell (2026-12-23).
  "https://stage-nine-psi.vercel.app",
  // Hub / mirror domains serving the home flavor shell
  // (2026-12-26..31). The shell embeds this host from whichever
  // mirror the visitor landed on — including the /__ph fallback
  // candidates in lib/proxyBridge — so every mirror origin must be
  // accepted as a parent or init is silently dropped.
  "https://tatu777.f5.si",
  "https://tatu777.duckdns.org",
  "https://tatu777.ndjp.net",
  "https://tatu777.us.ci",
  "https://tatu777.cc.cd",
  "https://tatu777.invite-to.me",
  "https://tatu777.eu1z.net",
  "https://tatu777.podu.dev",
  "https://tatu777.ddnsfree.com",
  "https://ep1.tatu777.f5.si",
  "https://ep2.tatu777.f5.si",
  "https://ep3.tatu777.f5.si",
  "https://ep4.tatu777.f5.si",
  "https://tatu777.mooo.com",
  "https://tatu777.kozow.com",
  "https://tatu777.ddnsgeek.com",
  "https://tatu777.gleeze.com",
  "https://tatu777.bbroot.com",
  "https://tatu777.ccwu.cc",
  "https://tatu777.kz.ci",
  "https://www.tatu777.dynv6.net",
  "https://tatu777.pages.dev",
  // Apps Script shell wrapper (script.google.com webapp embedding
  // the home flavor; the shell document itself runs on this
  // googleusercontent origin).
  "https://n-33xtj3lqwmaa7sylzqjgnsv5tarmu4nb3zdeljq-0lu-script.googleusercontent.com",
  "http://localhost:5173",
  "http://localhost:5174",
]);

const TRANSPORT_PATHS: Record<TransportEngine, string> = {
  epoxy: "/relay/epoxy.mjs",
  libcurl: "/relay/libcurl.mjs",
};

const TRANSPORT_DEATH_RE = /no bare clients|invalid MessagePort/i;

/** File extensions treated as downloads (mirror of lib/download.ts
 *  FILE_EXTENSIONS and sw.js DL_EXTENSIONS — keep the three in sync). */
const FILE_EXTENSIONS = new Set([
  "zip", "pdf", "png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico",
  "mp4", "webm", "mov", "mp3", "wav", "ogg", "flac",
  "exe", "msi", "dmg", "iso", "img", "apk", "deb", "rpm",
  "tar", "gz", "tgz", "bz2", "xz", "7z", "rar",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "csv", "txt",
  "json", "xml", "epub", "torrent", "bin",
]);

/* ------------------------------------------------------------------ */
/* state (module scope only — see the header comment)                  */
/* ------------------------------------------------------------------ */

let parentOrigin = "";
let nonce = "";
let config: HostConfig | null = null;
let booted = false;
let booting = false;
let bootError = "";
let currentEngine: TransportEngine = "libcurl";
let currentPathMode: PathMode = "auto";
let activeEndpoint: HostEndpoint | null = null;
let inner: HTMLIFrameElement | null = null;
let pendingCommanded = false;
let lastHref = "";
let lastTitle = "";
let healAt = 0;
/** Increments with every new inner document; the shell paces its
 *  error-recovery evaluation by it (a fresh document = a fresh
 *  chance to advance the heal → fallback sequence). */
let navEpoch = 0;
let lastHookedDoc: Document | null = null;
let probeTimer = 0;
let navPollTimer = 0;
/** perf-client5 probe pacing state (see runProbe / scheduleProbe). */
let lastProbeAt = 0;
let lastProbeEpoch = -1;
let lastProbeReadyState = "";

function post(msg: Record<string, unknown>): void {
  if (!parentOrigin) return;
  try {
    window.parent.postMessage({ ns: "webos-proxy", nonce, ...msg }, parentOrigin);
  } catch {
    /* parent went away */
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

const scriptLoads = new Map<string, Promise<void>>();
function loadScript(src: string): Promise<void> {
  // Concurrent callers share the in-flight load. (The previous
  // "tag already exists → resolve immediately" shortcut resolved
  // before the script had executed, which is how a racing second
  // boot saw window.__uv$config as missing.)
  const existing = scriptLoads.get(src);
  if (existing) return existing;
  const p = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`failed to load ${src}`));
    document.head.appendChild(s);
  });
  scriptLoads.set(src, p);
  return p;
}

/* ------------------------------------------------------------------ */
/* Entitlement mirror (2026-12-07, route-level host policy)            */
/*                                                                     */
/* The shell hands the device-held entitlement token down in the      */
/* init config (and on later changes via "rx" messages). Mirroring    */
/* it into THIS origin's localStorage under the same RAW key lets     */
/* lib/proxyGate's issuance present it here, so the gate tokens       */
/* minted for this page's Wisp connections carry the claim the        */
/* bridges / Wisp workers enforce host policy on. Without the         */
/* mirror, this origin's tokens never carry the claim (its own        */
/* storage never sees the shell-side unlock).                         */
/* ------------------------------------------------------------------ */

const RX_MIRROR_KEY = "webos.sys.rx.v1";
let rxMirrored: string | null | undefined; // undefined = never applied
/** The latest mirror-triggered gate re-issuance; boot() awaits it
 * before applying the transport so the first connection of a
 * session is already minted from the mirrored inputs. */
let rxRefreshP: Promise<void> | null = null;

function applyRxToken(v: string | null | undefined): void {
  const next = typeof v === "string" && v.length >= 32 ? v : null;
  if (rxMirrored === next) return;
  rxMirrored = next;
  try {
    if (next) localStorage.setItem(RX_MIRROR_KEY, next);
    else localStorage.removeItem(RX_MIRROR_KEY);
  } catch {
    /* storage unavailable — issuance simply presents nothing */
  }
  // Re-mint this origin's gate session so connections opened from
  // now on present (or stop presenting) the claim; when the host is
  // already up, also rebuild the live transport on a fresh token.
  rxRefreshP = ensureGate({ force: true })
    .then(() => (booted ? applyTransport(currentEngine) : undefined))
    .then(() => undefined)
    .catch(() => undefined);
}

/* ------------------------------------------------------------------ */
/* Wisp endpoint selection (mirrors lib/wisp.ts semantics)             */
/* ------------------------------------------------------------------ */

const SELECTION_KEY = "webos-proxy-host.selection";
const SELECTION_TTL_MS = 25000;
let selectionInFlight: Promise<HostEndpoint> | null = null;

function probeEndpoint(url: string, timeoutMs = 2500): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    let ws: WebSocket | null = null;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        /* already gone */
      }
      resolve(ok);
    };
    const timer = setTimeout(() => done(false), timeoutMs);
    try {
      // Gate token attached exactly like a real connection — the
      // bridges / Wisp Workers reject tokenless upgrades now.
      ws = new WebSocket(gateConnectUrl(url));
    } catch {
      done(false);
      return;
    }
    ws.onopen = () => done(true);
    ws.onerror = () => done(false);
    ws.onclose = () => done(false);
  });
}

async function runSelection(): Promise<HostEndpoint> {
  // This page keeps its OWN gate session (its origin is the proxy
  // origin, which the issuer allowlists for token-only issuance):
  // the endpoints arrive from the shell, but the ?pt= token on
  // connections and the relay header token are minted here.
  try {
    await ensureGate();
  } catch {
    /* gate unreachable — probes fail and the retry flow runs */
  }
  const { primary, fallback } = config!.endpoints;
  // Fallback chain (2026-12-28): primary, fallback, then the same
  // bridges through hub hosts (alt), probed in order until one
  // opens. Remembered winner (by URL) is probed first.
  const seen = new Set<string>();
  const chain = [primary, fallback, ...(config!.endpoints.alt ?? [])].filter(
    (e) => {
      if (!/^wss?:\/\//.test(e.url) || seen.has(e.url)) return false;
      seen.add(e.url);
      return true;
    },
  );
  try {
    const remembered = localStorage.getItem("webos-proxy-host.wispEp");
    const idx = remembered ? chain.findIndex((e) => e.url === remembered) : -1;
    if (idx > 0) chain.unshift(chain.splice(idx, 1)[0]);
  } catch {
    /* storage unavailable */
  }
  // Parallel probe batches (2026-12-30, mirrors lib/wisp.ts):
  // highest-priority opener in the batch wins; bounded by one
  // probe timeout per batch instead of one per dead candidate.
  outer: for (let i = 0; i < chain.length; i += 4) {
    const batch = chain.slice(i, i + 4);
    const results = await Promise.all(batch.map((ep) => probeEndpoint(ep.url)));
    const winner = batch[results.findIndex(Boolean)];
    if (winner) {
      activeEndpoint = winner;
      try {
        localStorage.setItem("webos-proxy-host.wispEp", winner.url);
      } catch {
        /* ignore */
      }
      break outer;
    }
  }
  // Both unreachable: keep the current endpoint (or primary) — the
  // caller's retry logic surfaces the meaningful error.
  if (!activeEndpoint) activeEndpoint = primary;
  try {
    localStorage.setItem(
      SELECTION_KEY,
      JSON.stringify({ id: activeEndpoint.id, url: activeEndpoint.url, at: Date.now() }),
    );
  } catch {
    /* storage unavailable */
  }
  return activeEndpoint;
}

function selectEndpoint(opts?: { force?: boolean }): Promise<HostEndpoint> {
  if (!opts?.force) {
    try {
      const raw = localStorage.getItem(SELECTION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { id?: string; url?: string; at?: number };
        if (parsed.at && Date.now() - parsed.at < SELECTION_TTL_MS) {
          const all = [
            config!.endpoints.primary,
            config!.endpoints.fallback,
            ...(config!.endpoints.alt ?? []),
          ];
          const hit =
            all.find((e) => parsed.url && e.url === parsed.url) ??
            (parsed.id === "fallback" ? config!.endpoints.fallback : config!.endpoints.primary);
          activeEndpoint = hit;
          return Promise.resolve(hit);
        }
      }
    } catch {
      /* fall through to a live probe */
    }
  }
  if (selectionInFlight) return selectionInFlight;
  selectionInFlight = runSelection()
    .catch(() => activeEndpoint ?? config!.endpoints.primary)
    .finally(() => {
      selectionInFlight = null;
    });
  return selectionInFlight;
}

/* ------------------------------------------------------------------ */
/* Bare-Mux worker hosting (mirrors lib/proxy.ts, incl. the            */
/* dedicated-worker fallback for browsers without SharedWorker)        */
/* ------------------------------------------------------------------ */

const BAREMUX_WORKER = "/baremux/worker.js";
const BAREMUX_DEDICATED_WORKER = "/baremux/dedicated-worker.js";
const HAS_SHARED_WORKER = typeof SharedWorker !== "undefined";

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
      else data.port.close();
    }
  };
  worker.onerror = () => {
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
      .catch((err) => console.warn("bare-mux: could not supply a port to the service worker", err));
  });
}

/* ------------------------------------------------------------------ */
/* transport apply / refresh / health (mirrors lib/proxy.ts)           */
/* ------------------------------------------------------------------ */

async function newConnection(): Promise<BareMuxConnection> {
  return HAS_SHARED_WORKER
    ? new BareMuxConnection(BAREMUX_WORKER)
    : new BareMuxConnection(await acquireMuxPort());
}

async function applyTransport(engine: TransportEngine): Promise<void> {
  await selectEndpoint();
  // Never hand an empty/non-ws URL to the transport (epoxy's
  // "The Websocket URL must use the ws:// or wss:// protocols"
  // field failure, 2026-12-27 — the shell handed over an empty
  // endpoint map after a failed gate issuance). Fail meaningfully
  // so the shell's retry/auto-repair paths can act.
  if (!activeEndpoint || !/^wss?:\/\//.test(activeEndpoint.url)) {
    throw new Error("proxy gate session unavailable (no Wisp endpoint)");
  }
  const transportPath = TRANSPORT_PATHS[engine];
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const connection = await newConnection();
      const name = await withTimeout(
        (async () => {
          await connection.setTransport(transportPath, [
            {
              wisp: gateConnectUrl(activeEndpoint!.url),
              relay: config!.relayUrl,
              relayUrls: config!.relayUrls ?? [],
              browse: config!.browseRelayUrl,
              browseUrls: config!.browseRelayUrls ?? [],
              pathMode: currentPathMode,
              relayToken: getGateToken() ?? undefined,
            },
          ]);
          return connection.getTransport();
        })(),
        20000,
        "applying the proxy transport",
      );
      if (name === transportPath) {
        currentEngine = engine;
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

async function refreshTransport(): Promise<void> {
  await selectEndpoint({ force: true });
  await applyTransport(currentEngine);
}

function postEngine(): void {
  if (!activeEndpoint) return;
  post({
    type: "engine",
    engine: currentEngine,
    endpoint: { id: activeEndpoint.id, label: activeEndpoint.label, url: activeEndpoint.url },
  });
}

/* Sibling host instances (several Web OS windows open at once): with
 * a SharedWorker the transport is shared by construction. In the
 * dedicated-worker fallback each host page hosts its own worker, so
 * transport commands are broadcast to siblings to keep every worker
 * converged on the same engine. */
const siblingChannel =
  typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("webos-proxy-host-sync") : null;
if (siblingChannel) {
  siblingChannel.onmessage = (event) => {
    const data = event.data as { type?: string; engine?: TransportEngine; pathMode?: PathMode } | null;
    if (!booted || !data) return;
    if (data.type === "apply-engine" && data.engine && data.engine !== currentEngine) {
      void applyTransport(data.engine)
        .then(postEngine)
        .catch(() => {});
    }
    if (
      data.type === "apply-path-mode" &&
      data.pathMode &&
      data.pathMode !== currentPathMode
    ) {
      currentPathMode = data.pathMode;
      void applyTransport(currentEngine)
        .then(postEngine)
        .catch(() => {});
    }
    if (data.type === "refresh") {
      void refreshTransport()
        .then(postEngine)
        .catch(() => {});
    }
  };
}

function broadcastTransport(msg: Record<string, unknown>): void {
  try {
    siblingChannel?.postMessage(msg);
  } catch {
    /* channel closed */
  }
}

let refreshListenerInstalled = false;

/* 2026-12-30 analytics gaps: relay leg counters. relay-core posts
 * { type: "webos-relay", ok, via } on the "bare-mux" channel for every
 * relayed request leg; the host aggregates the counts and posts
 * { type: "relay-stats", legs, fails } to the shell every 15 s.
 * Numbers only — the host name in the event is never forwarded. */
const relayStatBuf: { legs: Record<string, number>; fails: number; timer: number } = {
  legs: {},
  fails: 0,
  timer: 0,
};

function noteRelayEvent(d: { ok?: boolean; via?: string }): void {
  if (d.ok === true) {
    const raw = String(d.via ?? "other");
    const key =
      raw === "browse-hedge" ? "hedge" : raw === "wisp" || raw === "browse" || raw === "fetch" ? raw : "other";
    relayStatBuf.legs[key] = (relayStatBuf.legs[key] ?? 0) + 1;
  } else {
    relayStatBuf.fails += 1;
  }
  if (relayStatBuf.timer) return;
  relayStatBuf.timer = window.setTimeout(() => {
    relayStatBuf.timer = 0;
    const legs = relayStatBuf.legs;
    const fails = relayStatBuf.fails;
    if (Object.keys(legs).length === 0 && fails === 0) return;
    relayStatBuf.legs = {};
    relayStatBuf.fails = 0;
    post({ type: "relay-stats", legs, fails });
  }, 15000);
}

function installTransportRefreshListener(): void {
  if (refreshListenerInstalled || typeof BroadcastChannel === "undefined") return;
  refreshListenerInstalled = true;
  const channel = new BroadcastChannel("bare-mux");
  let reapplying = false;
  channel.onmessage = (event) => {
    const data = event.data as { type?: string; ok?: boolean; via?: string } | null;
    if (data?.type === "webos-relay") {
      noteRelayEvent(data);
      return;
    }
    if (data?.type !== "refreshPort" || reapplying) return;
    reapplying = true;
    applyTransport(currentEngine)
      .then(postEngine)
      .catch((err) => console.warn("bare-mux: transport re-apply after worker restart failed", err))
      .finally(() => {
        reapplying = false;
      });
  };
}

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

function startTransportHealthWatch(): void {
  if (healthWatchStarted) return;
  healthWatchStarted = true;
  window.setInterval(() => {
    if (document.hidden || healthProbeRunning) return;
    healthProbeRunning = true;
    void (async () => {
      try {
        if (await probeTransportPresent()) return;
        console.warn("[webos-proxy-host] transport missing from mux worker — re-applying");
        await applyTransport(currentEngine);
        postEngine();
      } catch (err) {
        console.warn("[webos-proxy-host] transport health re-apply failed", err);
      } finally {
        healthProbeRunning = false;
      }
    })();
  }, 45000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      void probeTransportPresent().then((ok) => {
        if (!ok) {
          void applyTransport(currentEngine)
            .then(postEngine)
            .catch(() => {});
        }
      });
    }
  });
}

/* ------------------------------------------------------------------ */
/* download cookie hand-over (dl-cookie1, 2026-12-15)                 */
/* ------------------------------------------------------------------ */

/**
 * Serialize the UV cookie jar's cookies for `realUrl`, in the exact
 * shape Ultraviolet's own fetch path would send (mirrors uv.sw.js:
 * new Ultraviolet(config) -> cookie.db() -> meta -> getCookies ->
 * serialize). The shell's download pipeline re-fetches download URLs
 * with a raw Bare-Mux client that cannot read this jar (it lives on
 * this origin, inside UV's IndexedDB), so cookie-gated downloads —
 * gigafile's `gfsid` session cookie is the measured case — used to
 * receive an HTML error page instead of the file. The host therefore
 * hands the serialized Cookie header to the shell with every
 * download forward (attachment intercepts and click-hook links).
 * Returns "" when anything is unavailable; downloads then proceed
 * exactly as before.
 */
interface UvCookieApi {
  db(): Promise<unknown>;
  getCookies(db: unknown): Promise<unknown[] | null>;
  serialize(cookies: unknown[], meta: unknown, forDocument: boolean): string;
}
interface UvInstance {
  cookie: UvCookieApi;
  meta: { origin?: string; base?: URL; url?: URL };
}

async function serializeCookiesFor(realUrl: string): Promise<string> {
  try {
    const cfg = uvConfig();
    const UV = (window as unknown as { Ultraviolet?: new (c: UvConfig) => UvInstance })
      .Ultraviolet;
    if (!cfg || typeof UV !== "function") return "";
    const uv = new UV(cfg);
    const db = await uv.cookie.db();
    uv.meta.origin = location.origin;
    uv.meta.base = uv.meta.url = new URL(realUrl);
    const cookies = (await uv.cookie.getCookies(db)) || [];
    return uv.cookie.serialize(cookies, uv.meta, false) || "";
  } catch {
    return "";
  }
}

/* ------------------------------------------------------------------ */
/* service-worker message forwarding                                   */
/* ------------------------------------------------------------------ */

let swForwardingInstalled = false;

function installSwForwarding(): void {
  if (swForwardingInstalled || !("serviceWorker" in navigator)) return;
  swForwardingInstalled = true;
  navigator.serviceWorker.addEventListener("message", (event) => {
    const data = event.data as { msg?: string; type?: string; url?: string } | null;
    if (!data) return;
    // Transport-death nudge (bare-retry1, 2026-12-21): the UV
    // service worker hit "there are no bare clients" — the mux
    // worker lost its transport (SharedWorker restart) and the SW
    // is retrying the fetch for a few seconds. Re-apply the
    // transport NOW instead of waiting for the refreshPort
    // broadcast or the 45 s health watch to notice.
    if (data.type === "webos:transport-nudge") {
      if (booted) {
        void applyTransport(currentEngine)
          .then(postEngine)
          .catch(() => {});
      }
      return;
    }
    // Cookie mirror refresh: forward into the proxied frame (its UV
    // handler maintains document.cookie from the shared jar).
    if (data.msg === "updateCookies") {
      try {
        inner?.contentWindow?.postMessage(data, location.origin);
      } catch {
        /* frame navigating */
      }
      return;
    }
    // Attachment navigation intercepted by the SW: the shell runs
    // the download pipeline for it. dl-cookie1: include the target
    // site's cookies (the intercepted URL is proxied; decode it to
    // resolve the jar entries for the real URL).
    if (data.type === "webos:attachment-download" && typeof data.url === "string") {
      const proxiedUrl = data.url;
      const real = decodeProxied(proxiedUrl);
      void (async () => {
        const cookie = real ? await serializeCookiesFor(real) : "";
        post({ type: "attachment", url: proxiedUrl, ...(cookie ? { cookie } : {}) });
      })();
    }
  });
}

/* ------------------------------------------------------------------ */
/* inner frame: navigation, observation, hooks                         */
/* ------------------------------------------------------------------ */

function uvConfig(): UvConfig | null {
  return window.__uv$config ?? null;
}

function decodeProxied(href: string): string | null {
  const cfg = uvConfig();
  if (!cfg) return null;
  try {
    const u = new URL(href, location.origin);
    if (u.origin !== location.origin || !u.pathname.startsWith(cfg.prefix)) return null;
    return cfg.decodeUrl(u.pathname.slice(cfg.prefix.length) + u.search + u.hash);
  } catch {
    return null;
  }
}

function isFileUrl(url: string): boolean {
  try {
    const path = new URL(url).pathname;
    const seg = path.split("/").pop() ?? "";
    const dot = seg.lastIndexOf(".");
    if (dot <= 0) return false;
    return FILE_EXTENSIONS.has(seg.slice(dot + 1).toLowerCase());
  } catch {
    return false;
  }
}

function innerDoc(): Document | null {
  try {
    return inner?.contentDocument ?? null;
  } catch {
    return null;
  }
}

function innerWin(): (Window & typeof globalThis) | null {
  try {
    return (inner?.contentWindow as (Window & typeof globalThis) | null) ?? null;
  } catch {
    return null;
  }
}

function reportNav(commanded: boolean): void {
  const win = innerWin();
  if (!win) return;
  let href = "";
  let title = "";
  let textLen = 0;
  try {
    href = win.location.href;
    const doc = innerDoc();
    title = doc?.title ?? "";
    // perf-client5: textContent does not force a layout (innerText did).
    textLen = doc?.body?.textContent?.length ?? 0;
  } catch {
    return;
  }
  if (!href || href === "about:blank") return;
  const realUrl = decodeProxied(href);
  if (!realUrl) return;
  lastHref = href;
  lastTitle = title;
  post({ type: "nav", href, realUrl, title, textLen, commanded });
}

function innerTextOf(doc: Document): string {
  try {
    return doc.body?.innerText ?? "";
  } catch {
    return "";
  }
}

function buildProbe(): Record<string, unknown> | null {
  const doc = innerDoc();
  const win = innerWin();
  if (!doc || !win) return null;
  let href = "";
  try {
    href = win.location.href;
  } catch {
    return null;
  }
  if (!href || href === "about:blank") return null;
  const realUrl = decodeProxied(href);
  const title = doc.title ?? "";
  let hasErrorTrace = false;
  try {
    hasErrorTrace = !!doc.querySelector("#errorTrace");
  } catch {
    /* unreadable */
  }
  // Error pages only: the UV error page carries #errorTrace (a
  // textarea holding the trace) and the SW timeout page is titled
  // "Error". Both documents are tiny, so reading their trace/body
  // text here is cheap — and it is the only place portDeath
  // ("no bare clients" / "invalid MessagePort") is looked for.
  const looksLikeError = hasErrorTrace || title === "Error";
  let errorText = "";
  if (looksLikeError) {
    try {
      const traceEl = doc.querySelector("#errorTrace") as HTMLTextAreaElement | null;
      if (traceEl) errorText += `${traceEl.value ?? ""}\n${traceEl.textContent ?? ""}`;
      if (doc.body) errorText += `\n${doc.body.textContent ?? ""}`;
    } catch {
      errorText = "";
    }
  }
  const portDeath = looksLikeError ? TRANSPORT_DEATH_RE.test(errorText) : false;
  const isUvError = looksLikeError || portDeath;
  // Body-text probe (bot-wall phrases / app boot text): only when the
  // host was given probeTexts AND — with the Browser's search-only
  // scope — the page is a search-engine host. body.innerText forces a
  // full-document layout, so ordinary pages never reach it now.
  const wantTexts = wantBodyTextProbe({
    probeTextCount: config!.probeTexts.length,
    searchOnly: !!config!.probeTextOnSearchOnly,
    realUrl,
  });
  let text = "";
  let textLen = 0;
  if (wantTexts) {
    text = innerTextOf(doc);
    textLen = text.length;
  } else if (!config!.probeTextOnSearchOnly) {
    // Legacy apps (service / scratch / ocha / niconico / instagram)
    // keep their previous behaviour: textLen comes from innerText.
    textLen = innerTextOf(doc).length;
  } else if (!title) {
    // Browser lightweight probe: the shell's empty-page checks already
    // short-circuit on a title; only when there is none measure the
    // text (textContent does not force a layout).
    try {
      textLen = doc.body?.textContent?.length ?? 0;
    } catch {
      textLen = 0;
    }
  }
  const selectors: Record<string, boolean> = {};
  for (const sel of config!.probeSelectors) {
    try {
      selectors[sel] = !!doc.querySelector(sel);
    } catch {
      selectors[sel] = false;
    }
  }
  const texts: Record<string, boolean> = {};
  if (wantTexts) {
    for (const t of config!.probeTexts) texts[t] = text.includes(t);
  }
  return {
    href,
    realUrl,
    readyState: doc.readyState,
    title,
    textLen,
    hasErrorTrace,
    isUvError,
    portDeath,
    navEpoch,
    selectors,
    texts,
  };
}

function nextProbeDelay(readyState: string): number {
  return nextProbeDelayMs(config?.probeIntervalMs ?? 2000, readyState);
}

function scheduleProbe(delayMs: number): void {
  if (probeTimer) window.clearTimeout(probeTimer);
  probeTimer = window.setTimeout(() => {
    probeTimer = 0;
    runProbe();
  }, Math.max(250, delayMs));
}

function runProbe(): void {
  const now = Date.now();
  // Same-document de-dupe: the iframe load event and the probe timer
  // can land within a few hundred ms — skip the back-to-back second
  // probe and keep the existing cadence instead.
  if (isBackToBackProbe(now, lastProbeAt, navEpoch, lastProbeEpoch)) {
    scheduleProbe(nextProbeDelay(lastProbeReadyState));
    return;
  }
  lastProbeAt = now;
  lastProbeEpoch = navEpoch;
  const probe = buildProbe();
  if (!probe) {
    scheduleProbe(nextProbeDelay(""));
    return;
  }
  lastProbeReadyState = String(probe.readyState ?? "");
  post({ type: "probe", probe });
  // Lifetime auto-heal (service / scratch modes): a UV error page
  // appearing mid-session heals the transport and reloads the frame
  // in place, with a 30 s cooldown (mirrors the shell-side watch
  // these apps used to run themselves).
  if (config!.autoHeal && probe.hasErrorTrace) {
    if (now - healAt >= 30000) {
      healAt = now;
      void refreshTransport()
        .then(postEngine)
        .catch(() => {})
        .finally(() => {
          try {
            innerWin()?.location.reload();
          } catch {
            /* frame navigating */
          }
        });
    }
  }
  scheduleProbe(nextProbeDelay(lastProbeReadyState));
}

/* --- escape-navigation interception (all modes) ---
 * Measured 2026-12-02 (user report: the proxy origin's guidance
 * page — "Web OS のプロキシ表示用ページです" — suddenly replacing
 * the OS during Microsoft / Instagram use): a proxied document can
 * navigate contexts outside the inner frame, because its links and
 * scripts run with real targets:
 *  - <a target="_top"> / frame-buster scripts (top.location = …)
 *    navigate the WHOLE browser tab to the proxied URL. At top
 *    level the proxy origin has no controlling service worker
 *    (storage partitioning: the embedded partition's registration
 *    does not apply), so Pages serves the host page — the guidance
 *    note — as the entire tab and the OS is gone.
 *  - target="_blank" / window.open open a real browser tab on the
 *    proxy origin, which lands on the same guidance page.
 *  - target="_parent" replaces the host document itself, killing
 *    the bridge while the raw proxied page stays on screen.
 * The hard guarantee is the sandbox attribute the shell puts on
 * the host iframe (components/ProxyFrame.tsx): without
 * allow-top-navigation / allow-popups the browser refuses all of
 * the above. This hook is the soft half that keeps the links
 * USEFUL instead of dead: escape-target clicks and window.open
 * calls are decoded back to the real URL and handed to the shell
 * as "open-tab" (the shell opens a new OS tab, or navigates this
 * frame in place when the app has no tab concept), and forms with
 * escape targets are re-aimed at the inner frame itself. */
const escapeHookedDocs = new WeakSet<Document>();

function resolveAnchorReal(anchor: HTMLAnchorElement): string | null {
  const href = anchor.href;
  if (!href || href.startsWith("javascript:") || href.startsWith("blob:")) return null;
  if (href.startsWith(location.origin)) {
    return decodeProxied(href); // undecodable proxied href — never pass it on
  }
  return href;
}

function isEscapeTarget(target: string | null | undefined): boolean {
  const t = (target || "").toLowerCase();
  return t === "_top" || t === "_parent" || t === "_blank";
}

function hookEscapeDoc(doc: Document): void {
  if (escapeHookedDocs.has(doc)) return;
  escapeHookedDocs.add(doc);
  doc.addEventListener(
    "click",
    (e) => {
      if (e.defaultPrevented) return; // a mode hook already claimed it (downloads)
      const anchor = (e.target as HTMLElement | null)?.closest?.("a");
      if (!anchor || !isEscapeTarget(anchor.target)) return;
      if (anchor.hasAttribute("download")) return; // download flows own it
      const real = resolveAnchorReal(anchor);
      if (!real || !/^https?:\/\//i.test(real)) return;
      if (isFileUrl(real)) return; // browser-mode download hook owns file links
      e.preventDefault();
      e.stopPropagation();
      post({ type: "open-tab", url: real });
    },
    true,
  );
  // Forms aimed outside the frame: re-aim at the inner frame so
  // the submission (and its response) stays inside the OS.
  doc.addEventListener(
    "submit",
    (e) => {
      const form = e.target as HTMLFormElement | null;
      if (form && isEscapeTarget(form.target)) form.target = "_self";
    },
    true,
  );
  // window.open: Ultraviolet's wrapper would open a real browser
  // popup on the proxy origin (the guidance page again). Replace
  // it with the same open-tab hand-off; non-http(s) targets (e.g.
  // about:blank intermediates) keep the native behavior.
  const win = doc.defaultView as (Window & { __webosOpenHook?: boolean }) | null;
  if (win && !win.__webosOpenHook) {
    try {
      win.__webosOpenHook = true;
      const nativeOpen = win.open;
      win.open = function (url?: string | URL, ...rest: unknown[]) {
        try {
          if (typeof url === "string" && url) {
            let real: string | null = null;
            if (url.startsWith(location.origin)) {
              real = decodeProxied(url);
            } else if (/^https?:\/\//i.test(url)) {
              real = url;
            } else if (url.startsWith("//")) {
              real = "https:" + url;
            } else {
              const base = decodeProxied(win.location.href);
              if (base) real = new URL(url, base).href;
            }
            if (real && /^https?:\/\//i.test(real)) {
              post({ type: "open-tab", url: real });
              return null;
            }
          }
        } catch {
          /* fall through to native */
        }
        return (nativeOpen as (...a: unknown[]) => Window | null).call(win, url, ...rest);
      } as typeof window.open;
    } catch {
      /* non-writable window — the sandbox still blocks the escape */
    }
  }
}

/* --- download click hook (browser mode) --- */
const hookedDocs = new WeakSet<Document>();

function hookBrowserDoc(doc: Document): void {
  if (hookedDocs.has(doc)) return;
  hookedDocs.add(doc);
  doc.addEventListener(
    "click",
    (e) => {
      const anchor = (e.target as HTMLElement | null)?.closest?.("a");
      if (!anchor) return;
      const href = anchor.href;
      if (!href || href.startsWith("javascript:")) return;
      if (href.startsWith("blob:")) {
        if (anchor.hasAttribute("download")) {
          e.preventDefault();
          e.stopPropagation();
          const win = doc.defaultView;
          if (!win) return;
          const name = anchor.download || "download";
          win
            .fetch(href)
            .then((r) => r.blob())
            .then((blob) => post({ type: "download-blob", name, blob }))
            .catch(() => {});
        }
        return;
      }
      let real: string;
      if (href.startsWith(location.origin)) {
        const decoded = decodeProxied(href);
        if (!decoded) return; // undecodable proxied href — never pass it on
        real = decoded;
      } else {
        real = href;
      }
      if (anchor.hasAttribute("download") || isFileUrl(real)) {
        e.preventDefault();
        e.stopPropagation();
        // dl-cookie1: hand the site's cookies over with the link so
        // the shell's re-fetch can present them (see
        // serializeCookiesFor).
        void serializeCookiesFor(real).then((cookie) => {
          post({ type: "download-link", url: real, ...(cookie ? { cookie } : {}) });
        });
      }
    },
    true,
  );
}

/* --- blob save bridge (service / scratch modes) --- */
function hookBridgeDoc(doc: Document): void {
  const win = doc.defaultView as
    | (Window & { __webosDlBridge?: boolean })
    | null;
  if (!win || win.__webosDlBridge) return;
  win.__webosDlBridge = true;
  const mode = config!.bridge;
  const handle = (a: HTMLAnchorElement) => {
    const name = a.download || "download";
    const href = a.href;
    win
      .fetch(href)
      .then((r) => r.blob())
      .then(async (blob) => {
        if (mode === "scratch") {
          // Read the bytes in this realm: the shell cannot reliably
          // read a cross-realm blob (its arrayBuffer() can stall),
          // and the VFS mirror needs the bytes.
          let bytes: Uint8Array | undefined;
          try {
            bytes = new Uint8Array(await blob.arrayBuffer());
          } catch {
            /* shell falls back to reading the blob itself */
          }
          post({ type: "save-blob", name, blob, bytes });
        } else {
          post({ type: "save-blob", name, blob });
        }
      })
      .catch(() => {});
  };
  const proto = (win as unknown as { HTMLAnchorElement: typeof HTMLAnchorElement })
    .HTMLAnchorElement.prototype;
  const origClick = proto.click;
  proto.click = function (this: HTMLAnchorElement) {
    if (this.download && this.href.startsWith("blob:")) {
      (this as unknown as { __webosDlAt?: number }).__webosDlAt = Date.now();
      handle(this);
      return;
    }
    return origClick.call(this);
  };
  doc.addEventListener(
    "click",
    (e) => {
      const t = e.target as HTMLElement | null;
      const a = t?.closest?.("a[download]") as HTMLAnchorElement | null;
      if (!a || !a.href.startsWith("blob:")) return;
      const at = (a as unknown as { __webosDlAt?: number }).__webosDlAt;
      if (at && Date.now() - at < 1000) return;
      e.preventDefault();
      handle(a);
    },
    true,
  );
}

function hookInnerDoc(): void {
  const doc = innerDoc();
  if (!doc || !doc.documentElement) return;
  if (doc !== lastHookedDoc) {
    lastHookedDoc = doc;
    navEpoch += 1;
  }
  if (config!.bridge === "browser") hookBrowserDoc(doc);
  else if (config!.bridge === "service" || config!.bridge === "scratch") hookBridgeDoc(doc);
  hookEscapeDoc(doc);
  // Same-document navigation hooks (the page's own back/forward and
  // hash changes fire neither load nor a parent-visible event).
  const win = innerWin() as (Window & { __webosSyncHooked?: boolean }) | null;
  if (win && !win.__webosSyncHooked) {
    try {
      win.__webosSyncHooked = true;
      const onNav = () => reportNav(false);
      win.addEventListener("popstate", onNav);
      win.addEventListener("hashchange", onNav);
    } catch {
      /* the polling sync still covers us */
    }
  }
}

function navigateInner(url: string): void {
  const cfg = uvConfig();
  if (!cfg || !inner) return;
  pendingCommanded = true;
  lastHref = "";
  inner.src = location.origin + cfg.prefix + cfg.encodeUrl(url);
}

function startObservers(): void {
  if (probeTimer) window.clearTimeout(probeTimer);
  if (navPollTimer) window.clearInterval(navPollTimer);
  probeTimer = 0;
  lastProbeAt = 0;
  lastProbeEpoch = -1;
  lastProbeReadyState = "";
  scheduleProbe(Math.max(500, config!.probeIntervalMs));
  navPollTimer = window.setInterval(() => {
    hookInnerDoc();
    const win = innerWin();
    if (!win) return;
    let href = "";
    let title = "";
    try {
      href = win.location.href;
      title = innerDoc()?.title ?? "";
    } catch {
      return;
    }
    if (href && href !== "about:blank" && (href !== lastHref || title !== lastTitle)) {
      reportNav(false);
    }
  }, 1200);
}

/* ------------------------------------------------------------------ */
/* commands from the shell                                             */
/* ------------------------------------------------------------------ */

function doFind(id: unknown, query: string, backwards: boolean): void {
  const win = innerWin() as
    | (Window & { find?: (...args: unknown[]) => boolean })
    | null;
  let found = false;
  try {
    if (win?.find) found = win.find(query, false, backwards, true, false, true, false);
  } catch {
    found = false;
  }
  post({ type: "find-result", id, found });
}

function doReader(id: unknown): void {
  const doc = innerDoc();
  if (!doc?.body) {
    post({ type: "reader-result", id, title: "", text: "" });
    return;
  }
  try {
    const root = (doc.querySelector("article") ?? doc.querySelector("main") ?? doc.body).cloneNode(
      true,
    ) as HTMLElement;
    root
      .querySelectorAll("script, style, nav, header, footer, aside, form, button, svg, img, iframe, noscript")
      .forEach((el) => el.remove());
    const text = (root.innerText ?? "").replace(/\n{3,}/g, "\n\n").trim();
    post({ type: "reader-result", id, title: doc.title ?? "", text });
  } catch {
    post({ type: "reader-result", id, title: "", text: "" });
  }
}

async function doScreenshot(id: unknown): Promise<void> {
  const doc = innerDoc();
  if (!doc?.documentElement) {
    post({ type: "screenshot-result", id, blob: null });
    return;
  }
  try {
    const w = Math.max(doc.documentElement.scrollWidth, 320);
    const h = Math.min(Math.max(doc.documentElement.scrollHeight, 240), 16384);
    const clone = doc.documentElement.cloneNode(true) as HTMLElement;
    clone.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
    clone.setAttribute("width", String(w));
    clone.setAttribute("height", String(h));
    const html = new XMLSerializer().serializeToString(clone);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
      `<foreignObject width="100%" height="100%">${html}</foreignObject></svg>`;
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("render failed"));
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    });
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no 2d context");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    post({ type: "screenshot-result", id, blob });
  } catch {
    post({ type: "screenshot-result", id, blob: null });
  }
}

async function resetHost(): Promise<void> {
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration("/");
      await reg?.unregister();
    }
  } catch {
    /* reload regardless */
  }
  location.reload();
}

/* ------------------------------------------------------------------ */
/* boot                                                                */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* prestage (2026-12-03, load-feel rework)                             */
/*                                                                     */
/* Everything in boot() that does NOT depend on the shell's init       */
/* config starts the moment this page loads inside a frame: the UV     */
/* scripts, the service-worker registration/activation and this        */
/* origin's own gate session warm up while the shell is still          */
/* composing init (its own gate issuance included). boot() then        */
/* only awaits the in-flight promises, so the serial tail after        */
/* init is endpoint selection + transport apply + navigation.          */
/* Top-level visits (the guidance-page case) skip prestage             */
/* entirely — nothing about that path changes.                         */
/* ------------------------------------------------------------------ */

const IS_FRAMED = window.parent !== window;

let uvScriptsP: Promise<void> | null = null;
function loadUvScripts(): Promise<void> {
  if (!uvScriptsP) {
    uvScriptsP = (async () => {
      await loadScript("/uv/uv.bundle.js");
      await loadScript("/uv/uv.config.js");
      if (!window.__uv$config) throw new Error("Ultraviolet config failed to load");
    })();
    // A failed prestage must not poison a later boot(): drop the
    // memoized promise so boot retries the load itself.
    uvScriptsP.catch(() => {
      uvScriptsP = null;
    });
  }
  return uvScriptsP;
}

let swActiveP: Promise<ServiceWorkerRegistration> | null = null;
function ensureSwActive(): Promise<ServiceWorkerRegistration> {
  if (!swActiveP) {
    swActiveP = (async () => {
      const registration = await navigator.serviceWorker.register("/sw.js?proxy=1", {
        scope: "/",
        updateViaCache: "none",
      });
      await withTimeout(navigator.serviceWorker.ready, 30000, "waiting for the service worker");
      if (!registration.active) {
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
      return registration;
    })();
    swActiveP.catch(() => {
      swActiveP = null;
    });
  }
  return swActiveP;
}

function prestage(): void {
  if (!IS_FRAMED) return;
  // Embedded from the start: the guidance note is for top-level
  // visits only — never flash it inside the OS while starting.
  document.getElementById("note")?.remove();
  if (!("serviceWorker" in navigator)) return;
  installSwPortResponder();
  installSwForwarding();
  void loadUvScripts().catch(() => undefined);
  void ensureSwActive().catch(() => undefined);
  // This origin's own gate session (token-only): minting it runs a
  // proof-of-work grind on this origin's main thread — start it
  // now, in parallel with the shell's own issuance, instead of
  // serially inside boot's endpoint selection.
  void ensureGate().catch(() => undefined);
}

async function boot(): Promise<void> {
  try {
    if (!("serviceWorker" in navigator)) {
      throw new Error("Service Workers are not supported in this browser");
    }
    // Endpoint selection (gate + WS probes) overlaps whatever is
    // left of the prestage; applyTransport below reuses this very
    // selection via selectionInFlight / the 25 s cache.
    const uvP = loadUvScripts();
    const swP = ensureSwActive();
    // If the init carried an entitlement mirror, its re-issuance
    // must settle before endpoint selection bakes the gate token
    // into the Wisp URLs — otherwise the first connection can be
    // minted from the pre-mirror session (the prestage issuance)
    // and route-level policy refuses it. The UV / SW warm-up above
    // still overlaps the wait.
    if (rxRefreshP) await rxRefreshP;
    const selectionP = selectEndpoint();
    selectionP.catch(() => undefined);
    await uvP;
    await swP;

    await applyTransport(config!.engine);
    installTransportRefreshListener();
    startTransportHealthWatch();

    booted = true;
    // Boot succeeded: re-arm the one-shot self deep-reset below, so a
    // LATER boot failure in this same tab session can use it again
    // (review #7: the flag previously survived a successful boot, so
    // the second self-repair never fired).
    try {
      sessionStorage.removeItem("webos-proxy-host.bootReset");
    } catch {
      /* sessionStorage unavailable */
    }
    post({ type: "state", phase: "ready" });
    postEngine();
    startObservers();
    if (config!.initialUrl) navigateInner(config!.initialUrl);
  } catch (err) {
    bootError = err instanceof Error ? err.message : String(err);
    // Self deep-reset, once per tab session: a boot failure can be
    // this origin's own poisoned state — a service worker serving a
    // stale/broken cached copy of the UV scripts (the reported
    // "Ultraviolet config failed to load" on a real device, where
    // every retry failed the same way while fresh profiles booted
    // fine). Drop the SW registration and every Cache Storage entry
    // on THIS origin and reload uncontrolled; if boot still fails
    // afterwards, surface the error as before. User data is not
    // touched (localStorage / cookies stay).
    try {
      if (!sessionStorage.getItem("webos-proxy-host.bootReset")) {
        sessionStorage.setItem("webos-proxy-host.bootReset", "1");
        const reg = await navigator.serviceWorker.getRegistration("/");
        await reg?.unregister();
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
        location.reload();
        return;
      }
    } catch {
      /* fall through to the error report */
    }
    post({ type: "state", phase: "error", error: bootError });
  }
}

function createInnerFrame(): void {
  const app = document.getElementById("app");
  if (!app || inner) return;
  inner = document.createElement("iframe");
  inner.title = "Web OS proxy";
  inner.style.cssText = "border:0;width:100%;height:100%;display:block;background:#fff";
  if (config?.allow) inner.setAttribute("allow", config.allow);
  inner.allowFullscreen = true;
  inner.addEventListener("load", () => {
    hookInnerDoc();
    const commanded = pendingCommanded;
    pendingCommanded = false;
    reportNav(commanded);
    // Fresh document: probe now. runProbe reschedules the paced timer
    // and skips a back-to-back probe when one just ran for this doc.
    runProbe();
  });
  app.appendChild(inner);
}

/* ------------------------------------------------------------------ */
/* parent message handling                                             */
/* ------------------------------------------------------------------ */

window.addEventListener("message", (event) => {
  if (event.source !== window.parent) return;
  if (!PARENT_ORIGINS.has(event.origin)) return;
  const data = event.data as Record<string, unknown> | null;
  if (!data || data.ns !== "webos-proxy" || typeof data.type !== "string") return;

  if (data.type === "init") {
    parentOrigin = event.origin;
    nonce = String(data.nonce ?? "");
    config = data.config as HostConfig;
    if (
      config.pathMode === "auto" ||
      config.pathMode === "wisp" ||
      config.pathMode === "relay"
    ) {
      currentPathMode = config.pathMode;
    }
    applyRxToken(config.rxToken);
    document.getElementById("note")?.remove();
    if (inner && config.allow) inner.setAttribute("allow", config.allow);
    createInnerFrame();
    post({ type: "state", phase: "starting" });
    // Re-entry guard (measured bug, 2026-11-27): announce() fires
    // host-ready twice (script start + window load), so the shell
    // legitimately sends init twice. A second boot() started while
    // the first was still loading the UV scripts found the script
    // tags already present, resolved loadScript instantly, and threw
    // "Ultraviolet config failed to load" before the scripts had
    // executed — on slower devices/connections this won the race
    // every time and the proxy never started.
    if (!booted && !bootError && !booting) {
      booting = true;
      void boot().finally(() => {
        booting = false;
      });
    } else if (booted) {
      // Host was reset/reloaded under a live shell: re-report state
      // and re-navigate so the shell's frame comes back.
      post({ type: "state", phase: "ready" });
      postEngine();
    }
    return;
  }

  // Everything else requires the established session.
  if (!parentOrigin || event.origin !== parentOrigin) return;
  if (data.nonce !== nonce) return;

  switch (data.type) {
    case "rx":
      applyRxToken(data.rxToken as string | null | undefined);
      break;
    case "navigate":
      if (booted && typeof data.url === "string") navigateInner(data.url);
      break;
    case "reload":
      try {
        innerWin()?.location.reload();
      } catch {
        /* frame navigating */
      }
      break;
    case "set-engine": {
      const engine = data.engine as TransportEngine;
      if (engine === "epoxy" || engine === "libcurl") {
        broadcastTransport({ type: "apply-engine", engine });
        void applyTransport(engine)
          .then(postEngine)
          .catch(() => post({ type: "engine-error", engine }));
      }
      break;
    }
    case "set-path-mode": {
      const mode = data.pathMode as PathMode;
      if (mode === "auto" || mode === "wisp" || mode === "relay") {
        currentPathMode = mode;
        broadcastTransport({ type: "apply-path-mode", pathMode: mode });
        void applyTransport(currentEngine)
          .then(postEngine)
          .catch(() => post({ type: "engine-error", engine: currentEngine }));
      }
      break;
    }
    case "refresh-transport":
      broadcastTransport({ type: "refresh" });
      void refreshTransport()
        .then(postEngine)
        .catch(() => {});
      break;
    case "reset-host":
      void resetHost();
      break;
    case "find":
      doFind(data.id, String(data.query ?? ""), !!data.backwards);
      break;
    case "reader":
      doReader(data.id);
      break;
    case "screenshot":
      void doScreenshot(data.id);
      break;
    default:
      break;
  }
});

/* Announce readiness to whoever embedded us. The shell verifies our
 * origin + window identity before answering with init; the message
 * itself carries nothing sensitive, so a wildcard target is safe. */
function announce(): void {
  try {
    window.parent.postMessage({ ns: "webos-proxy", type: "host-ready" }, "*");
  } catch {
    /* not embedded */
  }
}
announce();
window.addEventListener("load", announce);
prestage();
