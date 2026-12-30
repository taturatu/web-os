
import { t } from "./i18n";
import { ensureGate, gateConnectUrl, getGateEndpoints } from "./proxyGate";
import { trackProxyReselect, trackProxySelection } from "./activityAnalytics";
/**
 * Wisp endpoint resolution shared by the browser proxy and v86 networking.
 *
 * Two endpoints, in priority order:
 *  - primary : the self-hosted route (the wisp-js server on the InstaBox
 *              box "self-hosted", reached through a per-flavor bridge
 *              Worker). Fast, unrestricted exit — but the box can
 *              suspend / cool down, which used to take the whole
 *              Web OS browser down with it.
 *  - fallback: the Wisp relay on a Cloudflare Worker
 *              (apps/wisp-worker). Always on, but Workers' connect()
 *              cannot reach Cloudflare-hosted sites, and it is
 *              TCP-only.
 *
 * Endpoint discovery + auth (2026-11-28): the endpoint addresses
 * are NOT in this bundle anymore. They used to sit here in plain
 * text, and the servers gated on the Origin header alone — which
 * any script can spoof (measured bypass). Now lib/proxyGate first
 * obtains a short-lived, IP-bound access token from the gate
 * issuer (a signed challenge + iterated-hash proof-of-work), and
 * the issuer's response carries the endpoint map for this origin.
 * Connections present the token as ?pt=; the bridges / Workers
 * verify it server-side. Build-time VITE_WISP_URL /
 * VITE_WISP_FALLBACK_URL still win when set (local dev), in which
 * case no gate endpoints are needed.
 *
 * Selection: probe the primary with a short WebSocket handshake; if it
 * does not open, fall back. The probe result is cached for a few
 * seconds so transport re-applications stay cheap, and
 * selectWispEndpoint({ force: true }) (used by refreshTransport) always
 * re-probes — so once self-hosted is back, the next heal/retry returns to it.
 *
 * Cloudflare-only build flavor: the standalone build deployed to its
 * own Pages project (iexp6066q94yj0cwbmnrtltay) is compiled with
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

/**
 * True when the endpoint table is driven by build-time env (local
 * dev / legacy builds). In production builds neither variable is
 * set and the table is filled from the gate session instead — the
 * addresses never appear in the shipped bundle.
 */
const ENV_DRIVEN = Boolean(
  import.meta.env.VITE_WISP_URL || import.meta.env.VITE_WISP_FALLBACK_URL,
);

function primaryUrl(): string {
  const fromEnv = import.meta.env.VITE_WISP_URL;
  if (fromEnv) return withToken(fromEnv);
  // Dev default: the local wrangler dev server (see apps/wisp-worker).
  if (import.meta.env.DEV) return withToken("ws://localhost:8788/wisp/");
  // Production: filled in from the gate session (applyGateEndpoints).
  return "";
}

function fallbackUrl(): string {
  const fromEnv = import.meta.env.VITE_WISP_FALLBACK_URL;
  if (fromEnv) return withToken(fromEnv);
  if (import.meta.env.DEV) return withToken("ws://localhost:8788/wisp/");
  return "";
}

/**
 * Copy the endpoint map out of the current gate session into the
 * table. Returns false when no map is available yet (or the build
 * is env-driven, where the gate map must not override dev URLs).
 */
/** Wisp endpoints are PREFIX urls: the transports open the socket
 *  against the path as given, and an endpoint served without the
 *  trailing slash fails the first connection attempt (the retry
 *  then lands on the other endpoint, which masked it). Guarantee
 *  the slash at this single assembly point (HAR item 7, 2026-12-17)
 *  so every map the gate hands out is normalized the same way. */
function ensureTrailingSlash(url: string): string {
  if (!url) return url;
  try {
    const u = new URL(url);
    if (!u.pathname.endsWith("/")) u.pathname += "/";
    return u.toString();
  } catch {
    return url.endsWith("/") ? url : url + "/";
  }
}

function applyGateEndpoints(): boolean {
  if (ENV_DRIVEN) return false;
  const map = getGateEndpoints();
  if (!map) return false;
  WISP_ENDPOINTS.primary = {
    id: "primary",
    label: t(map.shell.primary.label),
    url: ensureTrailingSlash(map.shell.primary.url),
  };
  WISP_ENDPOINTS.fallback = {
    id: "fallback",
    label: t(map.shell.fallback.label),
    url: ensureTrailingSlash(map.shell.fallback.url),
  };
  if (activeEndpoint.url === "") {
    activeEndpoint = WISP_ENDPOINTS[activeEndpoint.id];
  }
  return true;
}

/**
 * Build flavor flag: "cloudflare" in the standalone Cloudflare-only
 * build (VITE_WISP_ONLY=cloudflare), "instabox" in the InstaBox-only
 * build (VITE_FLAVOR=instabox), "litedirect" in the Lite Direct
 * build (VITE_FLAVOR=litedirect), null in the main build. UI code
 * uses it only to label the flavor; endpoint selection keys off the
 * endpoint table below.
 */
export const WISP_ONLY: "cloudflare" | "instabox" | "litedirect" | null =
  import.meta.env.VITE_WISP_ONLY === "cloudflare"
    ? "cloudflare"
    : import.meta.env.VITE_FLAVOR === "instabox"
      ? "instabox"
      : import.meta.env.VITE_FLAVOR === "litedirect"
        ? "litedirect"
        : null;

export const WISP_ENDPOINTS: Record<WispEndpointId, WispEndpoint> =
  WISP_ONLY === "cloudflare"
    ? {
        // Cloudflare-only flavor: no self-hosted endpoint exists in this build.
        primary: { id: "primary", label: t("Cloudflare Worker (専用)"), url: fallbackUrl() },
        fallback: { id: "fallback", label: t("Cloudflare Worker (専用)"), url: fallbackUrl() },
      }
    : WISP_ONLY === "instabox"
      ? {
          // InstaBox-only flavor: primary is the self-hosted route (the
          // gate map names the flavor's twin bridge Worker, which
          // pipes verbatim to self-hosted — the shell origin cannot be
          // added to self-hosted's own Origin allowlist and self-hosted must not
          // be modified); the fallback slot is the flavor's
          // Cloudflare Wisp worker (web-os-wisp-homecf), engaged
          // only when the self-hosted handshake fails. Owner decision
          // 2026-12-02 (superseding the 2026-11-28 pinning of both
          // slots to self-hosted): with self-hosted on a planned-suspend
          // schedule, a self-hosted-only flavor would be unreachable for
          // hours a day. In production both URLs arrive via the
          // gate map (applyGateEndpoints); the env-driven values
          // here are the local-dev shape only.
          primary: { id: "primary", label: "self-hosted", url: primaryUrl() },
          fallback: { id: "fallback", label: t("Cloudflare Worker (予備)"), url: fallbackUrl() },
        }
      : WISP_ONLY === "litedirect"
        ? {
            // Lite Direct flavor: same pinning as the InstaBox-only
            // flavor, different twin. The gate map for this origin
            // pins both slots to the flavor's own bridge Worker,
            // whose upstream is self-hosted's direct-only Wisp server:
            // every stream exits from the InstaBox server's own
            // IP, never via the tablet/home exit the shared server
            // prefers. As in the instabox branch there is
            // deliberately no cross-flavor fallback here — no route
            // in this build can land on the home side.
            primary: { id: "primary", label: "self-hosted (direct)", url: primaryUrl() },
            fallback: { id: "fallback", label: "self-hosted (direct)", url: primaryUrl() },
          }
        : {
            primary: { id: "primary", label: "self-hosted", url: primaryUrl() },
            fallback: { id: "fallback", label: t("Cloudflare Worker (予備)"), url: fallbackUrl() },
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
  // Present the gate token on the connection URL: the bridges /
  // Workers reject upgrades without a valid ?pt= even from an
  // allowlisted Origin.
  return gateConnectUrl(activeEndpoint.url);
}

/* ------------------------------------------------------------------ */
/* probing / selection                                                 */
/* ------------------------------------------------------------------ */

const PROBE_TIMEOUT_MS = 2500;
const SELECTION_TTL_MS = 25000;

let lastSelectionAt = 0;
let selectionInFlight: Promise<WispEndpoint> | null = null;

/**
 * A Wisp endpoint is "reachable" when a WebSocket to it opens. The
 * probe carries the gate token (?pt=) exactly like a real
 * connection — without it the servers now reject the upgrade even
 * though the browser sends an allowlisted Origin. The socket is
 * closed immediately — servers tolerate empty connections.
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

async function runSelection(): Promise<WispEndpoint> {
  // Gate first: in production builds the endpoint table is empty
  // until the gate session delivers the map, and the probes need
  // the token. A gate failure leaves the table as-is; the probes
  // then fail and the caller's retry logic runs, as before.
  if (!ENV_DRIVEN) {
    try {
      await ensureGate();
      applyGateEndpoints();
    } catch {
      /* gate unreachable — fall through to probing */
    }
  }
  const { primary, fallback } = WISP_ENDPOINTS;
  if (primary.url !== fallback.url) {
    // Probe in parallel (2026-12-30): sequential probing cost up to
    // 6 s per dead candidate before the browser could start. The
    // highest-priority endpoint that opens wins, so ordering
    // semantics are unchanged; the pair is bounded by one probe
    // timeout instead of one per dead candidate.
    const [primaryOk, fallbackOk] = await Promise.all([
      probeWispEndpoint(primary.url),
      probeWispEndpoint(fallback.url),
    ]);
    if (primaryOk) {
      setActive(primary);
      trackProxySelection("primary");
      return activeEndpoint;
    }
    if (fallbackOk) {
      setActive(fallback);
      trackProxySelection("fallback");
      return activeEndpoint;
    }
    // Both unreachable: keep the current endpoint (its error messages
    // are the meaningful ones) and let the caller's retry logic run.
    trackProxySelection("none");
    return activeEndpoint;
  }
  setActive(primary);
  trackProxySelection("same");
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
  if (opts?.force) trackProxyReselect();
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
