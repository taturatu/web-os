/**
 * Shell ↔ proxy-host bridge (origin isolation, 2026-11-27).
 *
 * Ultraviolet serves proxied pages from the origin that hosts its
 * service worker, so while the proxy lived on the shell origin, any
 * proxied page could read the shell's localStorage and DOM (audit
 * batch 2, item 9 — measured). The proxy now lives on its OWN origin
 * (PROXY_ORIGIN below, a dedicated Pages project serving only the
 * proxy host page); the shell embeds that host page in an iframe and
 * the two talk exclusively through the postMessage protocol defined
 * here. Proxied pages are confined to the proxy origin: its storage
 * holds nothing but the proxy's own cookie jar and caches.
 *
 * Trust rules (the host origin is a sacrificial zone — a proxied page
 * is same-origin WITH THE HOST and can script it):
 *  - every host→shell message is accepted only when event.origin is
 *    exactly the candidate origin the channel was attached for
 *    (one of PROXY_ORIGINS, never the shell origin), event.source
 *    is the exact iframe window
 *    the channel was attached to, and (after the init handshake) the
 *    message carries the per-instance nonce the shell issued. The
 *    nonce never touches the host's window object or DOM (module
 *    scope only), so a proxied page cannot lift it from the host.
 *  - payloads are treated as untrusted input and shape-checked by
 *    the consumers before use.
 */
import { WISP_ONLY } from "./wisp";
import { getGateEndpoints, relayEndpoint } from "./proxyGate";

import { t } from "./i18n";
export const PROXY_ORIGIN = "https://md6txy9qhkk6ygsna74zkik6s.pages.dev";
export const PROXY_HOST_URL = `${PROXY_ORIGIN}/`;

/* Proxy-host fallback chain (2026-12-28, owner instruction: "if one
 * fails, go to the next" + "make as many as possible"). The same
 * proxy-host project answers on sibling subdomains of the hub host
 * (measured live 2026-12-28); each is a separate origin, so the
 * isolation model is unchanged — proxied pages stay confined to
 * whichever host origin served them, never the shell origin. The
 * shell tries candidates in order until one answers host-ready,
 * and remembers the winner on-device. */
export const PROXY_ORIGINS: string[] = [
  PROXY_ORIGIN,
  "https://p1.tatu777.f5.si",
  "https://p2.tatu777.f5.si",
  "https://p3.tatu777.f5.si",
  // 2026-12-31: hub-host embed routes (/__ph forwards to the same
  // proxy-host project). Each is a distinct origin from the shell
  // (same-origin candidates are filtered in orderedProxyOrigins),
  // so one blocked domain advances to the next automatically.
  "https://ep1.tatu777.f5.si/__ph",
  "https://ep2.tatu777.f5.si/__ph",
  "https://ep3.tatu777.f5.si/__ph",
  "https://ep4.tatu777.f5.si/__ph",
  "https://tatu777.ddnsfree.com/__ph",
  "https://tatu777.pages.dev/__ph",
  "https://tatu777.kozow.com/__ph",
  "https://tatu777.ddnsgeek.com/__ph",
  "https://tatu777.gleeze.com/__ph",
  "https://tatu777.bbroot.com/__ph",
  "https://tatu777.ccwu.cc/__ph",
  "https://tatu777.kz.ci/__ph",
];

/** Origin part of a proxy-host base (candidates may carry the
 *  /__ph path; postMessage origins never do). */
export function proxyBaseOrigin(base: string): string {
  try {
    return new URL(base).origin;
  } catch {
    return base;
  }
}

const PROXY_REMEMBER_KEY = "webos.sys.proxyOrigin.v1";

export function orderedProxyOrigins(): string[] {
  // Never embed a same-origin host: proxied pages must stay confined
  // to a sacrificial origin, never the shell origin.
  const here = (() => {
    try {
      return window.location.origin;
    } catch {
      return "";
    }
  })();
  const list = PROXY_ORIGINS.filter((b) => proxyBaseOrigin(b) !== here);
  try {
    const remembered = localStorage.getItem(PROXY_REMEMBER_KEY);
    if (remembered && list.includes(remembered)) {
      list.splice(list.indexOf(remembered), 1);
      list.unshift(remembered);
    }
  } catch {
    /* storage unavailable */
  }
  return list;
}

export function rememberProxyOrigin(origin: string): void {
  try {
    // Accept either a candidate base (with /__ph) or its bare
    // origin; store the candidate base so orderedProxyOrigins can
    // match it. Never remember the shell's own origin.
    const base = PROXY_ORIGINS.includes(origin)
      ? origin
      : PROXY_ORIGINS.find((b) => proxyBaseOrigin(b) === proxyBaseOrigin(origin));
    if (!base || proxyBaseOrigin(base) === window.location.origin) return;
    localStorage.setItem(PROXY_REMEMBER_KEY, base);
  } catch {
    /* ignore */
  }
}

/**
 * Native-TLS relay endpoint. Since 2026-11-28 the relay host is
 * the proxy-gate issuer (lib/proxyGate) — the only proxy-related
 * address left in the bundle; the Wisp endpoint addresses are
 * delivered by the gate session, never written here.
 */
export const RELAY_URL = relayEndpoint("/fetch");

/**
 * General browsing relay endpoint (2026-12-08): the Wisp-independent
 * second path for the Browser — same Worker, same frame protocol,
 * general hosts with the bridge route policies enforced server-side
 * (see apps/relay-worker). Handed to the proxy host at init like
 * RELAY_URL; the InstaBox-only flavor passes "off" for both.
 */
export const BROWSE_URL = relayEndpoint("/browse");

/** Relay/browse endpoint candidates handed to the proxy host so its
 *  relay legs can move to the next address when one is blocked.
 *  The prod gate (lib/proxyGate) currently issues a single relay
 *  host, so these are one-element lists until it grows candidates;
 *  the array shape is what the host consumes. */
export const RELAY_URLS: string[] = [RELAY_URL];
export const BROWSE_URLS: string[] = [BROWSE_URL];

export interface HostWispEndpoint {
  id: "primary" | "fallback" | "alt";
  label: string;
  url: string;
}

/**
 * Wisp endpoints handed to the proxy host at init. The host page is
 * flavor-agnostic; the shell (which knows its own flavor) supplies
 * the endpoints. Since 2026-11-28 the addresses come from the
 * shell's proxy-gate session (lib/proxyGate): the gate issuer's
 * response carries the per-origin endpoint map, whose "host"
 * section preserves the flavor pinning that used to be written
 * here in plain text —
 *  - main / Lite: the self-hosted route through the main bridge, with the
 *    dedicated twin Worker as fallback (the original Wisp Worker
 *    holds the WISP_TOKEN secret, is never redeployed, and is no
 *    longer part of the genuine path);
 *  - Cloudflare-only flavor: the CF Worker Wisp in both slots —
 *    the bridge/self-hosted route is never offered to this flavor;
 *  - InstaBox-only flavor: the primary slot is its twin bridge,
 *    whose upstream is self-hosted's direct-only Wisp server, so streams
 *    exit from the InstaBox server's own IP, never via the
 *    tablet/home exit (owner instruction, 2026-11-28); the
 *    fallback slot is the flavor's Cloudflare Wisp worker
 *    (web-os-wisp-homecf), used only while self-hosted is unreachable
 *    (owner decision, 2026-12-02) — fallback streams exit from
 *    Cloudflare, likewise never via the home connection;
 *  - Lite Direct: same pinning via its own twin, for the same
 *    reason — the publicly listed lite edition must not pass
 *    through the home connection.
 * Callers must await ensureGate() first (ProxyFrame does); before
 * a gate session exists this returns empty URLs and the host's
 * selection simply fails and retries. Build-time env URLs (local
 * dev) bypass the gate map exactly like lib/wisp.ts.
 */
export function getHostWispEndpoints(): {
  primary: HostWispEndpoint;
  fallback: HostWispEndpoint;
  alt: HostWispEndpoint[];
} {
  const envPrimary = import.meta.env.VITE_WISP_URL as string | undefined;
  const envFallback = import.meta.env.VITE_WISP_FALLBACK_URL as string | undefined;
  if (envPrimary || envFallback) {
    const label =
      WISP_ONLY === "cloudflare"
        ? t("Cloudflare Worker (専用)")
        : WISP_ONLY === "litedirect"
          ? "self-hosted (direct)"
          : "self-hosted";
    const primary: HostWispEndpoint = {
      id: "primary",
      label,
      url: envPrimary ?? envFallback ?? "",
    };
    const fallback: HostWispEndpoint = {
      id: "fallback",
      label:
        WISP_ONLY === "cloudflare"
          ? t("Cloudflare Worker (専用)")
          : WISP_ONLY
            ? label
            : t("Cloudflare Worker (予備)"),
      url: envFallback ?? envPrimary ?? "",
    };
    return { primary, fallback, alt: [] };
  }
  const host = getGateEndpoints()?.host;
  if (!host) {
    const empty: HostWispEndpoint = { id: "primary", label: "self-hosted", url: "" };
    return { primary: empty, fallback: { ...empty, id: "fallback" }, alt: [] };
  }
  return {
    primary: { id: "primary", label: t(host.primary.label), url: host.primary.url },
    fallback: { id: "fallback", label: t(host.fallback.label), url: host.fallback.url },
    // Extra Wisp bridges (hub-host routes) when the gate map carries
    // them; the prod gate type has no alt section yet, so this is
    // empty until lib/proxyGate grows one.
    alt: ((host as { alt?: { label: string; url: string }[] }).alt ?? []).map((a) => ({
      id: "alt" as const,
      label: t(a.label),
      url: a.url,
    })),
  };
}

/* ------------------------------------------------------------------ */
/* message plumbing                                                    */
/* ------------------------------------------------------------------ */

export interface HostMessage {
  ns: "webos-proxy";
  type: string;
  nonce?: string;
  [key: string]: unknown;
}

interface Channel {
  origin: string;
  nonce: string;
  onEvent: (msg: HostMessage) => void;
}

const channels = new Map<Window, Channel>();
const attachmentSubscribers = new Set<(proxiedUrl: string, cookie?: string) => void>();
let listenerInstalled = false;

function ensureListener(): void {
  if (listenerInstalled) return;
  listenerInstalled = true;
  window.addEventListener("message", (event) => {
    if (!PROXY_ORIGINS.some((b) => proxyBaseOrigin(b) === event.origin)) return;
    const data = event.data as HostMessage | null;
    if (!data || data.ns !== "webos-proxy" || typeof data.type !== "string") return;
    const channel = channels.get(event.source as Window);
    if (!channel || channel.origin !== event.origin) return;
    // host-ready is the one message sent before the host knows the
    // nonce; it carries nothing sensitive and is accepted on the
    // strength of origin+source alone. Everything else must echo
    // the nonce issued at init.
    if (data.type !== "host-ready" && data.nonce !== channel.nonce) return;
    if (data.type === "attachment" && typeof data.url === "string") {
      // dl-cookie1: the host also forwards the target site's cookies
      // (UV cookie jar) so the shell's re-fetch can present them.
      const cookie = typeof data.cookie === "string" && data.cookie ? data.cookie : undefined;
      for (const cb of attachmentSubscribers) {
        try {
          cb(data.url, cookie);
        } catch {
          /* a subscriber must not break the bridge */
        }
      }
    }
    channel.onEvent(data);
  });
}

/**
 * Attach a validated channel to a proxy-host iframe window. Returns
 * the detach function. One channel per iframe window.
 */
export function attachHostChannel(
  win: Window,
  nonce: string,
  onEvent: (msg: HostMessage) => void,
  origin: string = PROXY_ORIGIN,
): () => void {
  ensureListener();
  const channel: Channel = { origin: proxyBaseOrigin(origin), nonce, onEvent };
  channels.set(win, channel);
  return () => {
    // Identity check: re-attaching the same window for the next
    // fallback candidate (same nonce, new origin) must not be
    // undone by the previous attachment's detach.
    if (channels.get(win) === channel) channels.delete(win);
  };
}

/** Post a message to a proxy host window (targetOrigin pinned). */
export function postToHost(win: Window, msg: HostMessage): void {
  try {
    win.postMessage(msg, channels.get(win)?.origin ?? PROXY_ORIGIN);
  } catch {
    /* host window went away */
  }
}

/**
 * Subscribe to attachment-download forwards from any proxy host
 * (the proxy SW intercepts attachment navigations on the proxy
 * origin and its host page forwards them here). Used by
 * lib/attachmentDownloads.
 */
export function onProxyAttachment(cb: (proxiedUrl: string, cookie?: string) => void): () => void {
  ensureListener();
  attachmentSubscribers.add(cb);
  return () => {
    attachmentSubscribers.delete(cb);
  };
}
