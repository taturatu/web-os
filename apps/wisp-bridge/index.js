// web-os-wisp-bridge — transparent WebSocket bridge to the self-hosted Wisp
// server, created for the Web OS proxy-origin isolation (2026-11-27).
//
// Why this exists: Ultraviolet serves proxied pages from the origin
// that hosts its service worker. To keep proxied pages away from the
// Web OS shell's storage/DOM, the proxy moved to its own origin
// (https://web-os-proxy.pages.dev). But self-hosted's Wisp server gates its
// WebSocket upgrade on an Origin allowlist containing only the shell
// origins, and self-hosted itself must not be modified. This bridge is the
// enforcement point instead:
//   - client side: only ALLOWED_ORIGINS (the proxy origin + the shell
//     origins + localhost dev) may open a socket through the bridge;
//   - upstream side: the bridge presents the main shell origin, which
//     self-hosted already allows.
// The Wisp byte stream is piped verbatim in both directions — the
// bridge does not store or modify any traffic. Policy is
// unchanged (only Web OS pages can use self-hosted's egress); only the
// place the check runs has moved.
// Exception (2026-12-05, Pro tier): client->upstream messages are
// inspected for Wisp CONNECT packets, and a CONNECT to a
// Pro-required host (YouTube / TikTok) on a connection without a
// Pro gate-token claim is dropped and answered with a CLOSE packet
// (see gateClientMessage below). Everything else stays transparent.
// Second exception (2026-12-07, owner instruction): muse hosts
// follow a per-flavor residential-exit policy via the MUSE_POLICY
// binding — see the gate section below.
//
// Distribution guard (2026-11-28): Web OS is publicly reachable, and
// the Origin header is NOT a credential — any script can send an
// allowlisted Origin (verified with curl), and every public visitor
// of the main build arrives with one legitimately. self-hosted is a small
// home-side box (4 vCPU / 8 GiB, free InstaBox plan) behind a home
// connection, so an unbounded bridge would let strangers' proxy
// traffic saturate it. This bridge therefore bounds, per client IP:
//   - new connections: token bucket, burst 30, refill 30/min
//     (a human session needs a handful: transport connect + probes
//     + occasional heal reconnects);
//   - concurrent connections: 6 per IP, 48 per isolate;
//   - session lifetime: 2 h max, then both sides are closed (the
//     Web OS transport's heal/retry reconnects transparently).
// State is per-isolate in-memory: Cloudflare recycles isolates and
// spreads load, so the effective global ceiling is a multiple of
// these numbers — this is a flood damper that keeps self-hosted usable,
// not a hard global quota. Counters key on CF-Connecting-IP, which
// Cloudflare sets and clients cannot spoof through Cloudflare.

// Upstream self-hosted Wisp endpoint. Default: the shared server on port
// 3001, whose exit policy prefers the tablet/home exit. A worker may
// override this with the UPSTREAM_URL binding: web-os-wisp-home (the
// InstaBox-only flavor) points at port 3002, the direct-only server
// whose streams always exit from self-hosted itself (the InstaBox server's
// own IP), never via the home connection.
const DEFAULT_UPSTREAM = "https://3001-agqzx2p54s4op3c6dci5yk36ne.instabox.tech/wisp/";
const UPSTREAM_ORIGIN = "https://web-os-8z3.pages.dev";

const BUCKET_CAPACITY = 30;
const BUCKET_REFILL_PER_MS = 30 / 60000;
const MAX_CONCURRENT_PER_IP = 6;
const MAX_CONCURRENT_TOTAL = 48;
const MAX_SESSION_MS = 2 * 60 * 60 * 1000;

const buckets = new Map(); // ip -> { tokens, updatedAt }
const concurrentByIp = new Map(); // ip -> count
let concurrentTotal = 0;

/* ------------------------------------------------------------------ */
/* Proxy gate verification (2026-11-28, owner instruction)             */
/*                                                                     */
/* The Origin check above is not a credential (any script can send     */
/* an allowlisted Origin — measured bypass against the relay). The     */
/* Web OS shell now first obtains a short-lived access token from      */
/* the gate issuer (the relay Worker's /__token routes: signed         */
/* challenge + iterated-hash proof-of-work, per-IP issuance caps)      */
/* and presents it as ?pt= on the upgrade. Tokens are HMAC-signed      */
/* with the PROXY_TOKEN_SECRET binding (shared with the issuer,        */
/* never shipped to clients) and expire after 30 minutes. The          */
/* issuance IP recorded in the payload is not enforced (CGN /          */
/* egress rotation — see gateTokenOk). Verification here is            */
/* signature + expiry only — cheap, stateless.                         */
/*                                                                     */
/* Fail-closed: when the secret binding is absent the bridge refuses   */
/* non-localhost origins outright (production uploads always set       */
/* it; localhost keeps local dev working).                             */
/* ------------------------------------------------------------------ */

let gateKeyCache = { secret: null, key: null };
async function gateKey(env) {
  const secret = env.PROXY_TOKEN_SECRET || "";
  if (!secret) return null;
  if (gateKeyCache.secret !== secret) {
    gateKeyCache = {
      secret,
      key: await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      ),
    };
  }
  return gateKeyCache.key;
}

function b64urlFromBytes(bytes) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function gateTokenInfo(request, env) {
  const key = await gateKey(env);
  if (!key) {
    const origin = request.headers.get("Origin") || "";
    // No secret configured: localhost dev only, and no payload —
    // such connections are never Pro.
    return {
      ok: /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin),
      payload: null,
    };
  }
  const reqUrl = new URL(request.url);
  // The shell presents the token as a path segment
  // (.../wisp/pt/<token>/ — the Wisp client libraries reject URLs
  // not ending in "/"); ?pt= is accepted too (manual checks).
  const pathMatch = reqUrl.pathname.match(/\/pt\/([^/]+)\/?$/);
  const pt =
    reqUrl.searchParams.get("pt") ||
    (pathMatch ? decodeURIComponent(pathMatch[1]) : "");
  const dot = pt.indexOf(".");
  if (dot <= 0) return { ok: false, payload: null };
  const payloadB64 = pt.slice(0, dot);
  const sig = pt.slice(dot + 1);
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`token:${payloadB64}`),
  );
  const expected = b64urlFromBytes(new Uint8Array(mac));
  if (sig.length !== expected.length) return { ok: false, payload: null };
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) return { ok: false, payload: null };
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(payloadB64)));
  } catch {
    return { ok: false, payload: null };
  }
  if (!payload || payload.v !== 1) return { ok: false, payload: null };
  if (typeof payload.exp !== "number" || payload.exp <= Date.now()) {
    return { ok: false, payload: null };
  }
  // The payload's issuance IP is not compared: CGN / egress
  // rotation makes the apparent source address change between
  // requests for genuine clients (measured). Signature + expiry
  // here; rate control lives in the issuer caps and the dampers
  // below.
  return { ok: true, payload };
}

async function gateTokenOk(request, env) {
  return (await gateTokenInfo(request, env)).ok;
}

/** True when the verified gate payload carries a live Pro claim.
 *  The relay adds `rx: 1` + `rxExp` (ms epoch) to the payload
 *  only when the client presented a valid Pro token at issuance. */
function payloadIsPro(payload) {
  if (!payload || payload.rx !== 1) return false;
  return typeof payload.rxExp === "number" && payload.rxExp > Date.now();
}

/* ------------------------------------------------------------------ */
/* Pro-required host gate on Wisp CONNECT packets (2026-12-05)         */
/*                                                                     */
/* The bridge stays a transparent pipe for everything EXCEPT the       */
/* policy cases in gateClientMessage: a client->upstream Wisp          */
/* CONNECT packet whose hostname is a Pro-required site (YouTube /     */
/* TikTok) on a connection whose gate token carries no Pro claim.      */
/* That packet is dropped and the client gets a CLOSE for the same     */
/* stream id, so it fails fast instead of hanging.                     */
/*                                                                     */
/* Muse hosts follow the residential-exit flavor policy              */
/* (2026-12-07, owner instruction): the residential (tablet) exit      */
/* may only ever be reached from the MAIN flavor, and there only       */
/* with a valid Pro claim. Each bridge deployment declares its         */
/* flavor via the MUSE_POLICY binding:                                 */
/*   "pro" — main flavor's bridge (upstream 3001): muse CONNECTs       */
/*           require the rx claim; without it they are refused         */
/*           here, before the stream reaches the residential exit.     */
/*   "off" — every other flavor's bridge (Lite's dedicated twin,       */
/*           the standard flavor's 3002 bridge, Lite Direct): muse     */
/*           CONNECTs are refused unconditionally, Pro or not.         */
/*   unset — legacy behavior: muse hosts pass through to the node      */
/*           (the nodes keep their own pinning / refusal rules:         */
/*           3001 pins muse to the residential exit, 3002 refuses).    */
/*                                                                     */
/* Wisp v1 packet format: [type:uint8][stream_id:uint32 LE][payload].  */
/* CONNECT (0x01) payload: [stream_type:uint8][port:uint16 BE]         */
/* [hostname: UTF-8 to end of packet]. CLOSE (0x04) payload: reason    */
/* uint8. The reason used for a policy block is 0x48 (HostBlocked) —   */
/* the same value the CF Wisp relay uses for destination-filter        */
/* refusals, from the wisp-js CLOSE_REASON table.                      */
/* ------------------------------------------------------------------ */

const WISP_PACKET = { CONNECT: 0x01, CLOSE: 0x04 };
const CLOSE_REASON_HOST_BLOCKED = 0x48;

/** Lowercase + strip ONE trailing dot: "youtube.com." is the same
 * host as "youtube.com" but suffix checks miss it (review #7). */
function normalizeHost(hostname) {
  const h = String(hostname || "").toLowerCase();
  return h.endsWith(".") ? h.slice(0, -1) : h;
}

function hostIsOrSubdomain(h, base) {
  return h === base || h.endsWith("." + base);
}

/** Sites that require a Pro entitlement when reached via the proxy. */
function isProRequiredHost(hostname) {
  const h = normalizeHost(hostname);
  return (
    hostIsOrSubdomain(h, "youtube.com") ||
    hostIsOrSubdomain(h, "youtu.be") ||
    hostIsOrSubdomain(h, "youtube-nocookie.com") ||
    hostIsOrSubdomain(h, "tiktok.com")
  );
}

/** muse.ai and its gateways (*.metaaivm.com) — the hosts the
 * residential pinning and the MUSE_POLICY flavor rules apply to.
 * Same definition as the CF Wisp worker's muse-host check. */
function isMuseHost(hostname) {
  const h = normalizeHost(hostname);
  return hostIsOrSubdomain(h, "muse.ai") || hostIsOrSubdomain(h, "metaaivm.com");
}

function buildClosePacket(streamId, reason) {
  const out = new Uint8Array(6);
  const view = new DataView(out.buffer);
  view.setUint8(0, WISP_PACKET.CLOSE);
  view.setUint32(1, streamId, true);
  view.setUint8(5, reason);
  return out;
}

/**
 * Inspect one client->upstream WebSocket message.
 * Returns a CLOSE packet (Uint8Array) to send back to the client when
 * the message must be refused by the route-level policy:
 *  - a CONNECT to a muse host on an "off"-policy bridge (any
 *    flavor but main), claim or not;
 *  - a CONNECT to a muse host on a "pro"-policy bridge (main)
 *    whose gate token carries no Pro claim;
 *  - a CONNECT to a Pro-required host on a non-Pro connection.
 * Returns null when the message must be forwarded as-is. Only a
 * message whose first packet is a CONNECT is inspected; any other
 * message (DATA, text, too short, malformed) passes through.
 */
function gateClientMessage(data, isPro, musePolicy) {
  if (!(data instanceof ArrayBuffer)) return null;
  // header(5) + stream_type(1) + port(2) + at least 1 hostname byte.
  if (data.byteLength < 9) return null;
  const bytes = new Uint8Array(data);
  if (bytes[0] !== WISP_PACKET.CONNECT) return null;
  const streamId = new DataView(data).getUint32(1, true);
  const hostname = new TextDecoder().decode(bytes.subarray(8));
  if (isMuseHost(hostname)) {
    if (musePolicy === "off") return buildClosePacket(streamId, CLOSE_REASON_HOST_BLOCKED);
    if (musePolicy === "pro" && !isPro) return buildClosePacket(streamId, CLOSE_REASON_HOST_BLOCKED);
    return null;
  }
  if (isPro) return null;
  if (!isProRequiredHost(hostname)) return null;
  return buildClosePacket(streamId, CLOSE_REASON_HOST_BLOCKED);
}

// Named exports for unit tests only; the Worker entrypoint is the
// default export below.
export { gateClientMessage, isProRequiredHost, isMuseHost, buildClosePacket, payloadIsPro };

function takeToken(ip, now) {
  let b = buckets.get(ip);
  if (!b) {
    b = { tokens: BUCKET_CAPACITY, updatedAt: now };
    buckets.set(ip, b);
  }
  b.tokens = Math.min(
    BUCKET_CAPACITY,
    b.tokens + (now - b.updatedAt) * BUCKET_REFILL_PER_MS,
  );
  b.updatedAt = now;
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  // Opportunistic cleanup so the map cannot grow without bound.
  if (buckets.size > 10000) {
    for (const [k, v] of buckets) {
      if (now - v.updatedAt > 600000) buckets.delete(k);
    }
  }
  return true;
}

export default {
  async fetch(request, env) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("expected a websocket upgrade", { status: 426 });
    }
    const origin = request.headers.get("Origin") || "";
    const allowed = String(env.ALLOWED_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!allowed.includes(origin)) {
      return new Response("forbidden origin", { status: 403 });
    }
    const gate = await gateTokenInfo(request, env);
    if (!gate.ok) {
      return new Response("unauthorized: gate token required", { status: 401 });
    }
    const isPro = payloadIsPro(gate.payload);
    const musePolicy = String(env.MUSE_POLICY || "");
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (!takeToken(ip, Date.now())) {
      return new Response("too many new connections, slow down", {
        status: 429,
        headers: { "Retry-After": "30" },
      });
    }
    if (
      concurrentTotal >= MAX_CONCURRENT_TOTAL ||
      (concurrentByIp.get(ip) || 0) >= MAX_CONCURRENT_PER_IP
    ) {
      return new Response("too many concurrent connections", {
        status: 503,
        headers: { "Retry-After": "30" },
      });
    }
    let resp;
    try {
      // self-hosted-side auth (2026-11-28): self-hosted's Wisp servers no longer
      // accept an allowlisted Origin on its own (it is spoofable —
      // measured HTTP 101 with a curl-sent Origin). The bridge
      // presents self-hosted's own token from its TATU_TOKEN secret
      // binding; the token never reaches clients.
      let upstreamUrl = env.UPSTREAM_URL || DEFAULT_UPSTREAM;
      if (env.TATU_TOKEN) {
        const sep = upstreamUrl.includes("?") ? "&" : "?";
        // The dummy trailing parameter keeps the raw URL ENDING
        // WITH "/": wisp-js routes the connection to its Wisp
        // handler only when the full request URL (query included)
        // ends with a slash — a bare ?token= falls into the
        // wsproxy branch and dies with "improperly formatted
        // hostname/port" (measured on self-hosted, 2026-11-28).
        upstreamUrl = `${upstreamUrl}${sep}token=${encodeURIComponent(env.TATU_TOKEN)}&tail=/`;
      }
      resp = await fetch(upstreamUrl, {
        headers: { Upgrade: "websocket", Origin: UPSTREAM_ORIGIN },
      });
    } catch (err) {
      return new Response(`upstream connect failed: ${err}`, { status: 502 });
    }
    const upstreamWs = resp.webSocket;
    if (!upstreamWs) {
      return new Response(`upstream refused the upgrade (HTTP ${resp.status})`, {
        status: 502,
      });
    }
    concurrentTotal += 1;
    concurrentByIp.set(ip, (concurrentByIp.get(ip) || 0) + 1);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      concurrentTotal = Math.max(0, concurrentTotal - 1);
      const n = (concurrentByIp.get(ip) || 1) - 1;
      if (n <= 0) concurrentByIp.delete(ip);
      else concurrentByIp.set(ip, n);
    };
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    upstreamWs.accept();
    const lifetime = setTimeout(() => {
      try { server.close(1001, "session lifetime limit"); } catch { /* ignore */ }
      try { upstreamWs.close(1001, "session lifetime limit"); } catch { /* ignore */ }
    }, MAX_SESSION_MS);
    const onGone = () => {
      clearTimeout(lifetime);
      release();
    };
    server.addEventListener("message", (e) => {
      // Pro gate: inspect client->upstream messages for Wisp CONNECT
      // packets to Pro-required hosts. The inspection itself is
      // fail-open (a bug or an odd frame must not break the pipe);
      // a confirmed block is dropped deterministically and answered
      // with a CLOSE for that stream id.
      let closePacket = null;
      try {
        closePacket = gateClientMessage(e.data, isPro, musePolicy);
      } catch {
        closePacket = null;
      }
      if (closePacket) {
        try { server.send(closePacket); } catch { /* peer gone */ }
        return;
      }
      try { upstreamWs.send(e.data); } catch { /* peer gone */ }
    });
    upstreamWs.addEventListener("message", (e) => {
      try { server.send(e.data); } catch { /* peer gone */ }
    });
    server.addEventListener("close", (e) => {
      onGone();
      try { upstreamWs.close(e.code, e.reason); } catch { /* already closed */ }
    });
    upstreamWs.addEventListener("close", (e) => {
      onGone();
      try { server.close(e.code, e.reason); } catch { /* already closed */ }
    });
    server.addEventListener("error", () => {
      onGone();
      try { upstreamWs.close(1011, "client error"); } catch { /* ignore */ }
    });
    upstreamWs.addEventListener("error", () => {
      onGone();
      try { server.close(1011, "upstream error"); } catch { /* ignore */ }
    });
    return new Response(null, { status: 101, webSocket: client });
  },
};
