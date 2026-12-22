/**
 * Web OS — Wisp protocol relay server on Cloudflare Workers.
 *
 * Implements the Wisp v1 protocol (https://github.com/MercuryWorkshop/wisp-server-go
 * / wisp-js packet format) on top of a WebSocket, bridging each Wisp stream to a
 * real TCP socket via `cloudflare:sockets` connect().
 *
 * Packet format (verified against @mercuryworkshop/wisp-js src/packet.mjs):
 *   byte 0      : packet type (uint8)
 *   bytes 1..4  : stream id (uint32, little-endian)
 *   bytes 5..   : payload
 *
 *   0x01 CONNECT  payload: stream_type uint8 (0x01=TCP, 0x02=UDP),
 *                          port uint16 **little-endian**, hostname UTF-8 (rest)
 *   0x02 DATA     payload: raw bytes
 *   0x03 CONTINUE payload: buffer_remaining uint32 little-endian
 *   0x04 CLOSE    payload: reason uint8
 *   0x05 INFO     payload: Wisp v2 handshake (not implemented; v1 clients only)
 *
 * Per-stream host policy (2026-12-05):
 *   - Muse hosts (muse.ai / metaaivm.com and subdomains) are always
 *     refused: this path's egress is never the residential exit they
 *     are pinned to.
 *   - Pro-required hosts (YouTube / TikTok domains) are refused
 *     unless the connection's gate token payload carries the rx claim.
 *
 * Auth (anti-abuse for the free tier):
 *   A connection is allowed when EITHER
 *     - the Origin header exactly matches an entry of ALLOWED_ORIGINS, OR
 *     - the ?token= query parameter equals WISP_TOKEN.
 *   If WISP_TOKEN is unset, only the Origin check applies.
 *   If neither is configured, only localhost origins are allowed (safe default).
 */

import { connect } from "cloudflare:sockets";

export interface Env {
  WISP_TOKEN?: string;
  ALLOWED_ORIGINS?: string;
  /** Proxy gate signing secret (2026-11-28): when set, upgrades
   *  additionally require a valid gate token as ?pt= — an
   *  allowlisted Origin alone no longer suffices. */
  PROXY_TOKEN_SECRET?: string;
}

const PACKET = {
  CONNECT: 0x01,
  DATA: 0x02,
  CONTINUE: 0x03,
  CLOSE: 0x04,
  INFO: 0x05,
} as const;

const STREAM_TYPE = { TCP: 0x01, UDP: 0x02 } as const;

const CLOSE_REASON = {
  Unknown: 0x01,
  Voluntary: 0x02,
  NetworkError: 0x03,
  UnreachableHost: 0x42,
  NoResponse: 0x43,
  ConnRefused: 0x44,
  HostBlocked: 0x48,
} as const;

/** Client receive window we advertise per stream (matches wisp-js default). */
const BUFFER_SIZE = 128;

/* ------------------------------------------------------------------ */
/* packet helpers                                                      */
/* ------------------------------------------------------------------ */

function buildPacket(type: number, streamId: number, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(5 + payload.length);
  const view = new DataView(out.buffer);
  view.setUint8(0, type);
  view.setUint32(1, streamId, true);
  out.set(payload, 5);
  return out;
}

function continuePacket(streamId: number, bufferRemaining: number): Uint8Array {
  const payload = new Uint8Array(4);
  new DataView(payload.buffer).setUint32(0, bufferRemaining, true);
  return buildPacket(PACKET.CONTINUE, streamId, payload);
}

function closePacket(streamId: number, reason: number): Uint8Array {
  return buildPacket(PACKET.CLOSE, streamId, new Uint8Array([reason]));
}

/* ------------------------------------------------------------------ */
/* auth                                                                */
/* ------------------------------------------------------------------ */

function isAllowed(request: Request, url: URL, env: Env): boolean {
  const origin = request.headers.get("Origin") ?? "";
  const allowedOrigins = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const token = env.WISP_TOKEN ?? "";

  if (!token && allowedOrigins.length === 0) {
    // Safe default: nothing configured -> localhost only.
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  }
  if (allowedOrigins.length > 0 && origin && allowedOrigins.includes(origin)) {
    return true;
  }
  if (token && timingSafeEqualStr(url.searchParams.get("token") ?? "", token)) {
    return true;
  }
  return false;
}

/** Constant-time string comparison (review #7: the WISP_TOKEN check
 * must not leak the token through timing). Length still leaks, as
 * with every practical timing-safe compare. */
function timingSafeEqualStr(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const ca = a.length > 0 ? a.charCodeAt(i % a.length) : 0;
    const cb = b.length > 0 ? b.charCodeAt(i % b.length) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

/* ------------------------------------------------------------------ */
/* Proxy gate verification (2026-11-28, owner instruction)             */
/*                                                                     */
/* When PROXY_TOKEN_SECRET is configured, an allowlisted Origin is     */
/* no longer sufficient on its own (it is not a credential — scripts   */
/* can spoof it, measured against the relay). The upgrade must also    */
/* carry a gate token as ?pt=: HMAC-signed by the gate issuer (the     */
/* relay Worker's /__token routes), 30 min TTL (the issuance IP in      */
/* the payload is not enforced — CGN rotation). The legacy             */
/* ?token=<WISP_TOKEN> path stays as an alternative                   */
/* credential. When the secret is NOT configured (local dev), the      */
/* historical Origin/token check above applies unchanged.              */
/* ------------------------------------------------------------------ */

let gateKeyCache: { secret: string; key: CryptoKey } | null = null;

async function gateKey(env: Env): Promise<CryptoKey | null> {
  const secret = env.PROXY_TOKEN_SECRET ?? "";
  if (!secret) return null;
  if (gateKeyCache?.secret !== secret) {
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

function b64urlFromBytes(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Parsed gate-token payload (subset this relay acts on). */
interface GatePayload {
  v?: unknown;
  exp?: unknown;
  ip?: unknown;
  /** Pro entitlement (2026-12-05): present only when the relay issued
   *  this token to a client that presented a valid Pro token.
   *  `rxExp` is the entitlement expiry (ms epoch). */
  rx?: unknown;
  rxExp?: unknown;
}

interface GateResult {
  ok: boolean;
  /** Verified payload, or null for the legacy paths (gate not
   *  configured / WISP_TOKEN credential), which carry no Pro claim. */
  payload: GatePayload | null;
}

async function gateTokenInfo(request: Request, url: URL, env: Env): Promise<GateResult> {
  const key = await gateKey(env);
  if (!key) return { ok: true, payload: null }; // gate not configured (dev): legacy check governs
  // The WISP_TOKEN query credential remains a full alternative.
  const wispToken = env.WISP_TOKEN ?? "";
  if (wispToken && url.searchParams.get("token") === wispToken) {
    return { ok: true, payload: null };
  }
  // The shell presents the token as a path segment
  // (.../wisp/pt/<token>/ — the Wisp client libraries reject URLs
  // not ending in "/"); ?pt= is accepted too (manual checks).
  const pathMatch = url.pathname.match(/\/pt\/([^/]+)\/?$/);
  const pt =
    url.searchParams.get("pt") ??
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
  let payload: GatePayload;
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
  // here; rate control lives in the issuer caps and the dampers.
  return { ok: true, payload };
}

async function gateTokenOk(request: Request, url: URL, env: Env): Promise<boolean> {
  return (await gateTokenInfo(request, url, env)).ok;
}

/** True when the verified gate payload carries a live Pro claim. */
function payloadIsPro(payload: GatePayload | null): boolean {
  if (!payload || payload.rx !== 1) return false;
  return typeof payload.rxExp === "number" && payload.rxExp > Date.now();
}

/* ------------------------------------------------------------------ */
/* host classification (Pro tier / residential pinning, 2026-12-05)    */
/* ------------------------------------------------------------------ */

/**
 * Muse hosts must only ever be reached over the residential
 * (tablet/home) exit. This Worker runs on Cloudflare's network, so
 * its egress is NEVER residential: Muse streams are refused here
 * outright and the client falls back to the self-hosted path, which pins
 * them to the home exit.
 */
/** Lowercase + strip ONE trailing dot: "youtube.com." is the same
 * host as "youtube.com" but suffix checks miss it (review #7). */
function normalizeHost(hostname: string): string {
  const h = hostname.toLowerCase();
  return h.endsWith(".") ? h.slice(0, -1) : h;
}

function isMuseHost(hostname: string): boolean {
  const h = normalizeHost(hostname);
  return (
    h === "muse.ai" ||
    h.endsWith(".muse.ai") ||
    h === "metaaivm.com" ||
    h.endsWith(".metaaivm.com")
  );
}

function hostIsOrSubdomain(h: string, base: string): boolean {
  return h === base || h.endsWith("." + base);
}

/** Sites that require a Pro entitlement when reached via the proxy. */
function isProRequiredHost(hostname: string): boolean {
  const h = normalizeHost(hostname);
  return (
    hostIsOrSubdomain(h, "youtube.com") ||
    hostIsOrSubdomain(h, "youtu.be") ||
    hostIsOrSubdomain(h, "youtube-nocookie.com") ||
    hostIsOrSubdomain(h, "tiktok.com")
  );
}

function ipv4Blocked(ip: string): boolean {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true; // malformed literal — refuse rather than guess
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local (incl. cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGN shared space
  if (a >= 224) return true; // multicast / reserved
  return false;
}

/**
 * Block SSRF targets (private / loopback / link-local literals &
 * localhost names). Ported from the relay's browseTargetBlocked
 * (review #7) so both egress paths enforce the same policy: IPv6
 * bracket stripping, "::", fe80:, fc/fd, ::ffff:-mapped IPv4,
 * 100.64/10, 224/4 and *.localhost are all covered.
 */
function isBlockedHost(hostname: string): boolean {
  let h = hostname.toLowerCase();
  if (h.startsWith("[") && h.endsWith("]")) h = h.slice(1, -1);
  if (h.endsWith(".")) h = h.slice(0, -1);
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return ipv4Blocked(h);
  if (h.includes(":")) {
    if (h === "::1" || h === "::") return true;
    if (h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd")) return true;
    if (h.startsWith("::ffff:")) {
      const tail = h.slice("::ffff:".length);
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(tail)) return ipv4Blocked(tail);
      return true;
    }
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* per-connection stream management                                    */
/* ------------------------------------------------------------------ */

interface Stream {
  /** Null while the outbound TCP connection is still being established. */
  socket: Socket | null;
  writer: WritableStreamDefaultWriter<Uint8Array> | null;
  /**
   * Ordered backlog of client -> TCP payloads. Clients are allowed to send
   * DATA immediately after CONNECT (their initial send window is the stream-0
   * CONTINUE value), i.e. before `connect()` has finished. Those payloads
   * must be queued here, never dropped: dropping them silently corrupts
   * protocols like TLS, whose first flight (ClientHello) then never reaches
   * the server, and the peer eventually closes an idle connection, which the
   * client observes as a mid-handshake EOF.
   */
  queue: Uint8Array[];
  queuedBytes: number;
  draining: boolean;
  packetsReceived: number;
  closed: boolean;
}

/** Sanity cap for the pre-connect / slow-drain backlog of one stream. */
const MAX_QUEUED_BYTES = 16 * 1024 * 1024;

/**
 * Sanity cap on concurrent streams per connection (distribution
 * guard, 2026-11-28). A busy proxied page opens tens of streams;
 * without a cap a single client could pin thousands of outbound
 * sockets on the Worker's account.
 */
const MAX_STREAMS_PER_CONN = 256;

/* ------------------------------------------------------------------ */
/* distribution guard (2026-11-28)                                     */
/*                                                                     */
/* Web OS is publicly reachable and the Origin check is not a          */
/* credential (any script can send an allowlisted Origin), so this     */
/* Worker bounds, per client IP (CF-Connecting-IP, set by              */
/* Cloudflare and not spoofable through it): new connections via a     */
/* token bucket (burst 30, refill 30/min) and concurrent connections   */
/* (6 per IP, 64 per isolate). State is per-isolate in-memory, so      */
/* this is a flood damper, not a hard global quota.                    */
/* ------------------------------------------------------------------ */

const BUCKET_CAPACITY = 30;
const BUCKET_REFILL_PER_MS = 30 / 60000;
const MAX_CONCURRENT_PER_IP = 6;
const MAX_CONCURRENT_TOTAL = 64;

const buckets = new Map<string, { tokens: number; updatedAt: number }>();
const concurrentByIp = new Map<string, number>();
let concurrentTotal = 0;

function takeToken(ip: string, now: number): boolean {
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
  if (buckets.size > 10000) {
    for (const [k, v] of buckets) {
      if (now - v.updatedAt > 600000) buckets.delete(k);
    }
  }
  return true;
}

class WispConnection {
  private streams = new Map<number, Stream>();
  private ws: WebSocket;
  private wsClosed = false;
  /** Pro entitlement of this connection's gate token (false for the
   *  legacy ?token= path, which carries no payload). */
  private isPro: boolean;

  constructor(ws: WebSocket, isPro = false) {
    this.ws = ws;
    this.isPro = isPro;
  }

  private send(data: Uint8Array): void {
    if (this.wsClosed) return;
    try {
      this.ws.send(data);
    } catch {
      /* socket already gone */
    }
  }

  /** Send the initial CONTINUE for stream 0, as required by the spec. */
  hello(): void {
    this.send(continuePacket(0, BUFFER_SIZE));
  }

  async handleMessage(data: ArrayBuffer): Promise<void> {
    if (data.byteLength < 5) return;
    const bytes = new Uint8Array(data);
    const view = new DataView(data);
    const type = view.getUint8(0);
    const streamId = view.getUint32(1, true);
    const payload = bytes.subarray(5);

    switch (type) {
      case PACKET.CONNECT:
        await this.handleConnect(streamId, payload);
        break;
      case PACKET.DATA:
        await this.handleData(streamId, payload);
        break;
      case PACKET.CONTINUE:
        // Client telling us its receive window grew. We stream TCP reads as
        // they arrive (same pragmatic approach as wisp-js for small buffers),
        // so there is nothing to resume here.
        break;
      case PACKET.CLOSE:
        await this.closeStream(streamId, false);
        break;
      case PACKET.INFO:
        // Wisp v2 handshake packet: this server speaks v1, ignore it.
        break;
      default:
        break;
    }
  }

  private async handleConnect(streamId: number, payload: Uint8Array): Promise<void> {
    if (payload.length < 3) {
      this.send(closePacket(streamId, CLOSE_REASON.Unknown));
      return;
    }
    const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
    const streamType = view.getUint8(0);
    const port = view.getUint16(1, true); // little-endian per wisp-js packet.mjs
    const hostname = new TextDecoder().decode(payload.subarray(3));

    if (streamType !== STREAM_TYPE.TCP) {
      // UDP streams are not supported by this relay.
      this.send(closePacket(streamId, CLOSE_REASON.Unknown));
      return;
    }
    if (!hostname || isBlockedHost(hostname)) {
      this.send(closePacket(streamId, CLOSE_REASON.HostBlocked));
      return;
    }
    if (isMuseHost(hostname)) {
      // Muse traffic is pinned to the residential exit, which this
      // Cloudflare path can never provide: refuse the stream at
      // CONNECT time (same CLOSE-with-HostBlocked style as the
      // destination filter above) so the client uses the self-hosted path.
      this.send(closePacket(streamId, CLOSE_REASON.HostBlocked));
      return;
    }
    if (isProRequiredHost(hostname) && !this.isPro) {
      // Pro-only site without a Pro claim in the connection's gate
      // token: refuse the stream before any TCP connection is made.
      this.send(closePacket(streamId, CLOSE_REASON.HostBlocked));
      return;
    }
    if (this.streams.has(streamId)) {
      this.send(closePacket(streamId, CLOSE_REASON.Unknown));
      return;
    }
    if (this.streams.size >= MAX_STREAMS_PER_CONN) {
      this.send(closePacket(streamId, CLOSE_REASON.Unknown));
      return;
    }

    // Register the stream synchronously, BEFORE awaiting the TCP connect, so
    // DATA packets that arrive while the connection is being established are
    // queued on it (see the Stream interface) instead of being dropped.
    const stream: Stream = {
      socket: null,
      writer: null,
      queue: [],
      queuedBytes: 0,
      draining: false,
      packetsReceived: 0,
      closed: false,
    };
    this.streams.set(streamId, stream);

    let socket: Socket;
    try {
      socket = connect({ hostname, port }, { secureTransport: "off", allowHalfOpen: false });
      await socket.opened;
    } catch {
      this.streams.delete(streamId);
      stream.closed = true;
      stream.queue = [];
      stream.queuedBytes = 0;
      this.send(closePacket(streamId, CLOSE_REASON.ConnRefused));
      return;
    }

    if (stream.closed || this.streams.get(streamId) !== stream) {
      // The client closed the stream while we were connecting.
      try {
        await socket.close();
      } catch {
        /* ignore */
      }
      return;
    }

    stream.socket = socket;
    stream.writer = socket.writable.getWriter();

    // Advertise this stream's receive window.
    this.send(continuePacket(streamId, BUFFER_SIZE));

    // Flush any payloads that were queued while connecting, in order.
    void this.drainQueue(streamId, stream);

    // TCP -> WebSocket pump.
    (async () => {
      const reader = socket.readable.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.length > 0) {
            this.send(buildPacket(PACKET.DATA, streamId, value));
          }
        }
        this.send(closePacket(streamId, CLOSE_REASON.Voluntary));
      } catch {
        this.send(closePacket(streamId, CLOSE_REASON.NetworkError));
      } finally {
        reader.releaseLock();
        await this.closeStream(streamId, false);
      }
    })();
  }

  private async handleData(streamId: number, payload: Uint8Array): Promise<void> {
    const stream = this.streams.get(streamId);
    if (!stream || stream.closed) return;
    // Copy: payload is a view over the WS message buffer.
    const chunk = new Uint8Array(payload);
    stream.queue.push(chunk);
    stream.queuedBytes += chunk.length;
    if (stream.queuedBytes > MAX_QUEUED_BYTES) {
      // Misbehaving client flooding a stream that cannot drain.
      this.send(closePacket(streamId, CLOSE_REASON.NetworkError));
      await this.closeStream(streamId, false);
      return;
    }
    stream.packetsReceived++;
    // Flow control: top up the client's window every half buffer, like wisp-js.
    // (Only once the stream is established; the initial CONTINUE covers the rest.)
    if (stream.writer && stream.packetsReceived % (BUFFER_SIZE / 2) === 0) {
      this.send(continuePacket(streamId, BUFFER_SIZE));
    }
    void this.drainQueue(streamId, stream);
  }

  /**
   * Single ordered writer loop per stream: issues writer.write() calls in
   * exact arrival order, whether the payload arrived before or after the TCP
   * connection was established.
   */
  private async drainQueue(streamId: number, stream: Stream): Promise<void> {
    if (stream.draining || !stream.writer || stream.closed) return;
    stream.draining = true;
    try {
      while (stream.queue.length > 0 && !stream.closed && stream.writer) {
        const chunk = stream.queue.shift()!;
        stream.queuedBytes -= chunk.length;
        await stream.writer.write(chunk);
      }
    } catch {
      this.send(closePacket(streamId, CLOSE_REASON.NetworkError));
      await this.closeStream(streamId, false);
    } finally {
      stream.draining = false;
    }
  }

  async closeStream(streamId: number, notify: boolean): Promise<void> {
    const stream = this.streams.get(streamId);
    if (!stream) return;
    this.streams.delete(streamId);
    if (stream.closed) return;
    stream.closed = true;
    stream.queue = [];
    stream.queuedBytes = 0;
    if (notify) this.send(closePacket(streamId, CLOSE_REASON.Voluntary));
    if (stream.writer) {
      try {
        await stream.writer.close();
      } catch {
        /* ignore */
      }
    }
    if (stream.socket) {
      try {
        await stream.socket.close();
      } catch {
        /* ignore */
      }
    }
  }

  async closeAll(): Promise<void> {
    this.wsClosed = true;
    const ids = [...this.streams.keys()];
    await Promise.all(ids.map((id) => this.closeStream(id, false)));
  }
}

/* ------------------------------------------------------------------ */
/* fetch entrypoint                                                    */
/* ------------------------------------------------------------------ */

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return Response.json({ ok: true, service: "web-os-wisp", protocol: "wisp-v1" });
    }

    // The gate token rides as a trailing path segment
    // (/wisp/pt/<token>/ — see gateTokenOk), so the Wisp endpoint
    // matches by prefix, not by exact path.
    const isWispPath = url.pathname === "/wisp" || url.pathname.startsWith("/wisp/");
    if (isWispPath) {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected a WebSocket upgrade on /wisp/", { status: 426 });
      }
      if (!isAllowed(request, url, env)) {
        return new Response("Forbidden: origin not allowed and no valid token", {
          status: 403,
        });
      }
      const gate = await gateTokenInfo(request, url, env);
      if (!gate.ok) {
        return new Response("Unauthorized: gate token required", {
          status: 401,
        });
      }
      const isPro = payloadIsPro(gate.payload);

      const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
      if (!takeToken(ip, Date.now())) {
        return new Response("Too many new connections, slow down", {
          status: 429,
          headers: { "Retry-After": "30" },
        });
      }
      if (
        concurrentTotal >= MAX_CONCURRENT_TOTAL ||
        (concurrentByIp.get(ip) ?? 0) >= MAX_CONCURRENT_PER_IP
      ) {
        return new Response("Too many concurrent connections", {
          status: 503,
          headers: { "Retry-After": "30" },
        });
      }
      concurrentTotal += 1;
      concurrentByIp.set(ip, (concurrentByIp.get(ip) ?? 0) + 1);
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        concurrentTotal = Math.max(0, concurrentTotal - 1);
        const n = (concurrentByIp.get(ip) ?? 1) - 1;
        if (n <= 0) concurrentByIp.delete(ip);
        else concurrentByIp.set(ip, n);
      };

      const pair = new WebSocketPair();
      const [client, server] = [pair[0], pair[1]];
      server.accept();

      const conn = new WispConnection(server, isPro);
      conn.hello();

      server.addEventListener("message", (event: MessageEvent) => {
        if (event.data instanceof ArrayBuffer) {
          void conn.handleMessage(event.data);
        } else if (typeof event.data === "string") {
          // Wisp is binary-only; ignore text frames.
        }
      });
      server.addEventListener("close", () => {
        release();
        void conn.closeAll();
      });
      server.addEventListener("error", () => {
        release();
        void conn.closeAll();
      });

      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === "/") {
      return new Response(
        [
          "web-os-wisp — Wisp protocol relay for Web OS",
          "",
          "WebSocket endpoint : /wisp/  (Wisp v1, TCP only)",
          "Health check       : /health",
          "",
          "Access requires an allowed Origin (ALLOWED_ORIGINS) or ?token=<WISP_TOKEN>.",
        ].join("\n"),
        { headers: { "content-type": "text/plain; charset=utf-8" } },
      );
    }

    return new Response("Not found", { status: 404 });
  },
};
