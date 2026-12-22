/**
 * Wisp endpoint resolution shared by the browser proxy and v86 networking.
 *
 * Two endpoints, in priority order:
 *  - primary : the wisp-js server on the InstaBox box "self-hosted"
 *              (VITE_WISP_URL at build time). Fast, unrestricted exit —
 *              but the box can suspend / cool down, which used to take
 *              the whole Web OS browser down with it.
 *  - fallback: the Wisp relay on a Cloudflare Worker
 *              (web-os-wisp.example.workers.dev, apps/wisp-worker).
 *              Always on, but Workers' connect() cannot reach
 *              Cloudflare-hosted sites, and it is TCP-only.
 *
 * Auth: BOTH endpoints gate on the page Origin (allowlist), the same
 * mechanism — no token is embedded in this frontend. The Worker also
 * accepts its WISP_TOKEN, but that secret stays server-side; shipping
 * it in a public bundle would make it public, not secret.
 *
 * Selection: probe the primary with a short WebSocket handshake; if it
 * does not open, fall back. The probe result is cached for a few
 * seconds so transport re-applications stay cheap, and
 * selectWispEndpoint({ force: true }) (used by refreshTransport) always
 * re-probes — so once self-hosted is back, the next heal/retry returns to it.
 *
 * Cloudflare-only build flavor: the standalone build deployed to its
 * own Pages project (web-os-cf) is compiled with
 * VITE_WISP_ONLY=cloudflare. In that flavor BOTH endpoint slots point
 * at the Worker: there is no self-hosted URL in the bundle at all, selection
 * collapses to the single endpoint (runSelection's same-URL branch),
 * and no setting or parameter can bring the primary back. The main
 * build does not set the flag and is completely unaffected.
 */

export type WispEndpointId = "primary" | "fallback";

export interface WispEndpoint {
  id: WispEndpointId;
  /** Short human label for status displays. */
  label: string;
  url: string;
}

function withToken(url: string): string {
  const token = import.meta.env.VITE_WISP_TOKEN;
  if (!token) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}token=${encodeURIComponent(token)}`;
}

function primaryUrl(): string {
  const fromEnv = import.meta.env.VITE_WISP_URL;
  if (fromEnv) return withToken(fromEnv);
  // Dev default: the local wrangler dev server (see apps/wisp-worker).
  if (import.meta.env.DEV) return withToken("ws://localhost:8788/wisp/");
  // Production without an explicit VITE_WISP_URL: the Worker is the only
  // endpoint we can derive — treat it as primary in that case.
  return withToken("wss://web-os-wisp.example.workers.dev/wisp/");
}

function fallbackUrl(): string {
  const fromEnv = import.meta.env.VITE_WISP_FALLBACK_URL;
  if (fromEnv) return withToken(fromEnv);
  return withToken("wss://web-os-wisp.example.workers.dev/wisp/");
}

/**
 * Build flavor flag: "cloudflare" in the standalone Cloudflare-only
 * build (VITE_WISP_ONLY=cloudflare), null in the main build. UI code
 * uses it only to label the flavor; endpoint selection keys off the
 * endpoint table below.
 */
export const WISP_ONLY: "cloudflare" | null =
  import.meta.env.VITE_WISP_ONLY === "cloudflare" ? "cloudflare" : null;

export const WISP_ENDPOINTS: Record<WispEndpointId, WispEndpoint> =
  WISP_ONLY === "cloudflare"
    ? {
        // Cloudflare-only flavor: no self-hosted endpoint exists in this build.
        primary: { id: "primary", label: "Cloudflare Worker (専用)", url: fallbackUrl() },
        fallback: { id: "fallback", label: "Cloudflare Worker (専用)", url: fallbackUrl() },
      }
    : {
        primary: { id: "primary", label: "self-hosted", url: primaryUrl() },
        fallback: { id: "fallback", label: "Cloudflare Worker (予備)", url: fallbackUrl() },
      };

/** Optimistic default: the primary, until a probe says otherwise. */
let activeEndpoint: WispEndpoint = WISP_ENDPOINTS.primary;

const listeners = new Set<(ep: WispEndpoint) => void>();

export function getActiveWispEndpoint(): WispEndpoint {
  return activeEndpoint;
}

export function onWispEndpointChange(cb: (ep: WispEndpoint) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function setActive(ep: WispEndpoint): void {
  if (activeEndpoint.id === ep.id) return;
  activeEndpoint = ep;
  for (const cb of listeners) {
    try {
      cb(ep);
    } catch {
      /* listener errors must not break selection */
    }
  }
}

export function getWispUrl(): string {
  return activeEndpoint.url;
}

/* ------------------------------------------------------------------ */
/* probing / selection                                                 */
/* ------------------------------------------------------------------ */

const PROBE_TIMEOUT_MS = 6000;
const SELECTION_TTL_MS = 25000;

let lastSelectionAt = 0;
let selectionInFlight: Promise<WispEndpoint> | null = null;

/**
 * A Wisp endpoint is "reachable" when a WebSocket to it opens. Both
 * servers gate the upgrade on Origin, and the browser always sends the
 * page Origin, so an open socket also proves we are allowed in. The
 * socket is closed immediately — servers tolerate empty connections.
 */
export function probeWispEndpoint(url: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<boolean> {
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
      ws = new WebSocket(url);
    } catch {
      done(false);
      return;
    }
    ws.onopen = () => done(true);
    ws.onerror = () => done(false);
    ws.onclose = () => done(false);
  });
}

async function runSelection(): Promise<WispEndpoint> {
  const { primary, fallback } = WISP_ENDPOINTS;
  if (primary.url !== fallback.url) {
    if (await probeWispEndpoint(primary.url)) {
      setActive(primary);
      return activeEndpoint;
    }
    if (await probeWispEndpoint(fallback.url)) {
      setActive(fallback);
      return activeEndpoint;
    }
    // Both unreachable: keep the current endpoint (its error messages
    // are the meaningful ones) and let the caller's retry logic run.
    return activeEndpoint;
  }
  setActive(primary);
  return activeEndpoint;
}

/**
 * Pick the best endpoint right now: primary first, Worker as fallback.
 * Cached for SELECTION_TTL_MS unless `force` is set — refreshTransport
 * forces a re-probe so a recovered primary is picked up on the next
 * heal/retry instead of sticking to the fallback forever.
 */
export function selectWispEndpoint(opts?: { force?: boolean }): Promise<WispEndpoint> {
  const now = Date.now();
  if (!opts?.force && lastSelectionAt > 0 && now - lastSelectionAt < SELECTION_TTL_MS) {
    return Promise.resolve(activeEndpoint);
  }
  if (selectionInFlight) return selectionInFlight;
  selectionInFlight = runSelection()
    .catch(() => activeEndpoint)
    .finally(() => {
      lastSelectionAt = Date.now();
      selectionInFlight = null;
    });
  return selectionInFlight;
}

/**
 * Convert a ws(s):// Wisp URL to the relay URL scheme v86 expects.
 * v86's network adapter maps `wisp://` -> `ws://` and `wisps://` -> `wss://`
 * (see register_ws in libv86). Mapping wss: to plain `wisp:` produced an
 * insecure ws:// endpoint, which browsers block as Mixed Content from an
 * HTTPS page — the SecurityError killed v86's init and the VM never booted.
 */
export function toV86RelayUrl(wispUrl: string): string {
  return wispUrl.replace(/^wss:/, "wisps:").replace(/^ws:/, "wisp:");
}
