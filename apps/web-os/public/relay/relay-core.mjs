// Native-TLS relay routing for Bare-Mux transports.
//
// Why this exists (measured 2026-11-26): the WASM transports'
// (libcurl-WASM / epoxy rustls) TLS fingerprint is rejected by large
// sites' risk engines — Google sign-in lands on "This browser or app
// may not be secure" / the Drive product page, Google Search returns
// the "unusual traffic" sorry page, x.com answers 403 with an empty
// body. The same requests over a native TLS stack pass. The relay
// Worker (apps/relay-worker; its address is handed to the shell
// by the proxy-gate issuer at runtime and passed in as an option —
// it is deliberately not written in this file)
// terminates the target connection with Cloudflare's fetch() — a
// native TLS stack — and streams the response back.
//
// wrapWithRelay(InnerClient) returns a transport class that behaves
// exactly like the wrapped engine transport (epoxy or libcurl),
// except that requests whose target host is on RELAY_HOST_SUFFIXES
// are sent to the relay instead of through Wisp. Any relay-side
// failure (network error, relay 5xx, malformed reply) falls back to
// the wrapped transport for that request, so the relay can only ever
// add a working path, never remove one.
//
// Protocol (see apps/relay-worker/src/index.js):
//   POST <relay>  body = [uint32 BE meta length][meta JSON][raw body]
//   meta = { url, method, headers: [[name, value], ...] }
//   reply = 200 + "x-relay-meta" header (base64url JSON
//           { status, statusText, headers: [[name, value], ...] }),
//           body streamed verbatim.
//
// Known limits (by design, v1):
//  - WebSocket (connect()) always stays on the wrapped Wisp
//    transport; the relay is HTTP-only.
//  - Requests with a streaming (ReadableStream) body stay on the
//    wrapped transport — the relay protocol buffers the request body
//    (sign-in / form posts are small; large uploads keep the old
//    path and its old behavior).
//
// Path selection (2026-12-08, owner request: a Wisp-independent
// route, because the single self-hosted box — planned suspends, free-plan
// cooldowns — made the browser feel unstable): the relay Worker
// also exposes /browse, a general-host variant of the same frame
// protocol that enforces the bridge route policies server-side
// (muse hosts always refused; YouTube / TikTok require the Pro
// claim in the gate token; private targets refused). The transport
// option "pathMode" picks the leg order for HTTP requests:
//   "wisp"  — legacy behavior exactly: allowlist hosts via /fetch,
//             everything else via the wrapped Wisp transport.
//   "auto"  — legacy first, but a failed Wisp leg is retried via
//             /browse (and a failed /fetch leg ends with /browse
//             after the Wisp leg). Default when a browse URL is set.
//             Idempotent GET/HEAD requests hedge (2026-12-30): if
//             the Wisp leg has not answered within 1.8 s the
//             /browse leg starts in parallel and the first success
//             wins (the loser is aborted). Non-idempotent requests
//             keep the strict sequential order — never replayed.
//   "relay" — /browse first for every HTTP request, Wisp as the
//             fallback leg.
// WebSockets (connect()) ignore pathMode: they always ride Wisp,
// so relay mode cannot carry sites whose live features need a
// WebSocket while Wisp itself is down — the Browser UI says so.
// Streaming-body requests likewise keep the legacy legs only (a
// consumed stream cannot be replayed onto another leg).

// No default relay URL (2026-11-28): the relay address is a proxy
// endpoint like the Wisp ones, so it arrives via the transport
// options from the gate session. Without an explicit option the
// relay is disabled and every request rides the wrapped transport.

// Mirrors RELAY_HOST_SUFFIXES in apps/relay-worker/src/index.js —
// the Worker enforces the same list server-side.
const RELAY_HOST_SUFFIXES = [
  // Google hosts removed 2026-11-26 (mirrors the Worker): Google now
  // rides Wisp and exits from the home IP instead of Cloudflare.
  "x.com",
  "twitter.com",
  "twimg.com",
  "tiktok.com",
  // Instagram app (W6, 2026-11-26): mirrors the Worker additions.
  "instagram.com",
  "cdninstagram.com",
  "search.yahoo.co.jp",
];

// Exact-match hosts — mirrors RELAY_HOST_EXACT in the Worker.
const RELAY_HOST_EXACT = ["api.cobalt.liubquanti.click"];

function hostUsesRelay(hostname) {
  const host = String(hostname || "").toLowerCase();
  if (!host) return false;
  if (RELAY_HOST_EXACT.includes(host)) return true;
  return RELAY_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith("." + suffix),
  );
}

// Bare-Mux hands request headers as a plain object; some call sites
// pass entry arrays / Headers. Normalize to entry pairs (same helper
// shape as the libcurl adapter).
function toHeaderEntries(headers) {
  if (headers == null) return [];
  if (typeof headers.forEach === "function" && typeof headers.get === "function") {
    const out = [];
    headers.forEach((value, key) => out.push([key, value]));
    return out;
  }
  if (typeof headers[Symbol.iterator] === "function") return Array.from(headers);
  if (typeof headers === "object") return Object.entries(headers);
  return [];
}

// Response headers -> the plain-object shape Bare-Mux/Ultraviolet
// expect (same conversion as the libcurl adapter): duplicate names
// collapse into an array of values.
function toHeaderObject(pairs) {
  const obj = {};
  for (const pair of pairs || []) {
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const key = String(pair[0]).toLowerCase();
    const value = pair[1];
    if (key in obj) {
      if (Array.isArray(obj[key])) obj[key].push(value);
      else obj[key] = [obj[key], value];
    } else {
      obj[key] = value;
    }
  }
  return obj;
}

function bytesToArrayBuffer(bytes) {
  return bytes.byteOffset === 0 && bytes.buffer.byteLength === bytes.byteLength
    ? bytes.buffer
    : bytes.slice().buffer;
}

async function bodyToBytes(body) {
  if (body == null) return new Uint8Array(0);
  if (typeof body === "string") return new TextEncoder().encode(body);
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (ArrayBuffer.isView(body)) {
    return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  }
  if (typeof Blob !== "undefined" && body instanceof Blob) {
    return new Uint8Array(await body.arrayBuffer());
  }
  if (typeof ReadableStream !== "undefined" && body instanceof ReadableStream) {
    // Buffer stream bodies (the service worker forwards most POST
    // bodies as streams). Relay-eligible hosts carry small payloads
    // (form posts, telemetry), so buffering is safe here; the bytes
    // are identical, so any original content-length stays valid.
    try {
      return new Uint8Array(await new Response(body).arrayBuffer());
    } catch {
      return null;
    }
  }
  // Anything more exotic: not relayable.
  return null;
}

// Diagnostics: report relay attempts/outcomes on the "bare-mux"
// BroadcastChannel (the page and the mux worker already share it for
// the refreshPort signal). The page-side listener in lib/proxy.ts
// logs failures; tests can collect the events from the page. This is
// the only reliable observability for transport behavior inside the
// mux worker — its console and network are not visible to the page.
let relayChannel = null;
function reportRelay(data) {
  try {
    if (!relayChannel) relayChannel = new BroadcastChannel("bare-mux");
    relayChannel.postMessage({ type: "webos-relay", ...data });
  } catch {
    /* diagnostics only */
  }
}

function b64urlDecode(text) {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function wrapWithRelay(InnerClient) {
  return class RelayTransport {
    constructor(...args) {
      this.client = new InnerClient(...args);
      const opt = args.find(
        (a) => a && typeof a === "object" && !Array.isArray(a),
      );
      // The sentinel "off" (InstaBox-only flavor) disables the relay
      // entirely: every request rides the wrapped Wisp transport.
      // Any other flavor passes the real relay URL (from the gate
      // session); a missing/empty option disables the relay.
      this.relayUrl =
        opt && opt.relay === "off"
          ? null
          : opt && typeof opt.relay === "string" && opt.relay
            ? opt.relay
            : null;
      // Proxy gate (2026-11-28): the relay requires the gate token
      // as an "x-proxy-token" header; the shell / proxy host pass
      // their current token in the transport options.
      this.relayToken =
        opt && typeof opt.relayToken === "string" && opt.relayToken
          ? opt.relayToken
          : null;
      // General browsing relay (/browse on the same Worker) and the
      // path selection mode (see the header comment). "off" / missing
      // disables the browse leg entirely (InstaBox-only flavor);
      // an unknown mode value degrades to "auto".
      this.browseUrl =
        opt && typeof opt.browse === "string" && opt.browse && opt.browse !== "off"
          ? opt.browse
          : null;
      this.pathMode =
        opt && (opt.pathMode === "wisp" || opt.pathMode === "relay")
          ? opt.pathMode
          : "auto";
    }

    get ready() {
      return this.client.ready;
    }

    async init() {
      return this.client.init();
    }

    async meta() {
      return this.client.meta();
    }

    async request(remote, method, body, headers, signal) {
      const url =
        typeof remote === "string" ? new URL(remote) : remote;
      const host = url ? url.hostname : "";
      const allowlisted = !!(url && this.relayUrl && hostUsesRelay(host));
      const canBrowse = !!(url && this.browseUrl && this.pathMode !== "wisp");
      const isStream =
        typeof ReadableStream !== "undefined" && body instanceof ReadableStream;

      // Streaming bodies keep the legacy legs exactly (see header):
      // allowlist hosts buffer-and-relay with a Wisp fallback on the
      // same bytes; everything else rides the wrapped transport.
      if (isStream) {
        if (allowlisted) {
          const bytes = await bodyToBytes(body);
          if (bytes !== null) {
            try {
              const res = await this.relayRequest(this.relayUrl, url, method, bytes, headers, signal);
              reportRelay({ host, ok: true, status: res.status, via: "fetch" });
              return res;
            } catch (err) {
              reportRelay({
                host,
                ok: false,
                error: String(err && err.message ? err.message : err).slice(0, 300),
                via: "fetch",
              });
              console.warn(
                "[webos] relay request failed; falling back to the Wisp transport:",
                err,
              );
              return this.client.request(remote, method, bytesToArrayBuffer(bytes), headers, signal);
            }
          }
          reportRelay({ host, ok: false, error: "request body is not relayable", via: "fetch" });
        }
        return this.client.request(remote, method, body, headers, signal);
      }

      // Leg order by path mode (see the header comment). With no
      // browse leg configured this collapses to the legacy behavior.
      let legs;
      if (!canBrowse) {
        legs = allowlisted ? ["fetch", "wisp"] : ["wisp"];
      } else if (this.pathMode === "relay") {
        legs = ["browse", "wisp"];
      } else {
        legs = allowlisted ? ["fetch", "wisp", "browse"] : ["wisp", "browse"];
      }

      // The body is buffered lazily, the first time a relay leg (or
      // a Wisp leg after one) needs replayable bytes; a body that
      // cannot be buffered at all simply skips the relay legs and
      // rides Wisp in its original form, as before.
      let bytes = null;
      let bytesFailed = false;
      const getBytes = async () => {
        if (bytes === null && !bytesFailed) {
          bytes = await bodyToBytes(body);
          if (bytes === null) bytesFailed = true;
        }
        return bytes;
      };

      // Hedge (2026-12-30): auto mode, non-allowlist host,
      // idempotent method only. Wisp starts immediately; /browse
      // joins after 1.8 s (or at once if Wisp fails fast). First
      // success wins; a definitive /browse refusal (403 Pro/policy)
      // never cancels a still-pending Wisp leg, and vice versa.
      const methodUpper = String(method || "GET").toUpperCase();
      if (
        legs.length === 2 &&
        legs[0] === "wisp" &&
        legs[1] === "browse" &&
        (methodUpper === "GET" || methodUpper === "HEAD")
      ) {
        const buffered = await getBytes();
        if (buffered !== null) {
          return this.hedgedRequest(remote, url, method, body, buffered, headers, signal, host);
        }
      }

      let lastError = null;
      for (const leg of legs) {
        if (leg === "wisp") {
          try {
            const res = await this.client.request(
              remote,
              method,
              // A null body stays null (GET/HEAD): the buffered form
              // is only substituted when there was a real body to
              // replay, matching the legacy fallback exactly.
              bytes !== null && body != null ? bytesToArrayBuffer(bytes) : body,
              headers,
              signal,
            );
            // 2026-12-30 analytics gaps: report the wisp leg success too so
            // relay leg counts can tell wisp from browse/fetch fallbacks.
            reportRelay({ host, ok: true, status: res && res.status, via: "wisp" });
            return res;
          } catch (err) {
            lastError = err;
          }
          continue;
        }
        const relayUrl = leg === "fetch" ? this.relayUrl : this.browseUrl;
        const buffered = await getBytes();
        if (buffered === null) {
          if (leg === "fetch") {
            reportRelay({ host, ok: false, error: "request body is not relayable", via: "fetch" });
          }
          continue;
        }
        try {
          const res = await this.relayRequest(relayUrl, url, method, buffered, headers, signal);
          reportRelay({ host, ok: true, status: res.status, via: leg });
          return res;
        } catch (err) {
          lastError = err;
          reportRelay({
            host,
            ok: false,
            error: String(err && err.message ? err.message : err).slice(0, 300),
            via: leg,
          });
          console.warn(
            `[webos] ${leg} relay request failed; trying the next path:`,
            err,
          );
        }
      }
      throw lastError instanceof Error
        ? lastError
        : new Error("every proxy path failed for this request");
    }

    async hedgedRequest(remote, url, method, body, bytes, headers, signal, host) {
      const HEDGE_DELAY_MS = 1800;
      const mkCtl = () => {
        const ctl = new AbortController();
        if (signal) {
          if (signal.aborted) ctl.abort();
          else signal.addEventListener("abort", () => ctl.abort(), { once: true });
        }
        return ctl;
      };
      const wispCtl = mkCtl();
      const browseCtl = mkCtl();
      let browseStarted = false;
      let resolveBrowse;
      const browseGate = new Promise((r) => { resolveBrowse = r; });
      const startBrowse = () => {
        if (!browseStarted) { browseStarted = true; resolveBrowse(); }
      };
      const hedgeTimer = setTimeout(startBrowse, HEDGE_DELAY_MS);
      const wispP = (async () => {
        try {
          const res = await this.client.request(
            remote, method,
            bytes !== null && body != null ? bytesToArrayBuffer(bytes) : body,
            headers, wispCtl.signal,
          );
          reportRelay({ host, ok: true, status: res && res.status, via: "wisp" });
          return res;
        } catch (err) {
          startBrowse(); // fast failure: don't wait out the hedge delay
          throw err;
        }
      })();
      const browseP = (async () => {
        await browseGate;
        try {
          const res = await this.relayRequest(this.browseUrl, url, method, bytes, headers, browseCtl.signal);
          reportRelay({ host, ok: true, status: res.status, via: "browse-hedge" });
          return res;
        } catch (err) {
          reportRelay({
            host, ok: false,
            error: String(err && err.message ? err.message : err).slice(0, 300),
            via: "browse-hedge",
          });
          throw err;
        }
      })();
      try {
        const winner = await Promise.any([wispP, browseP]);
        // Abort the loser; swallow its rejection.
        wispCtl.abort();
        browseCtl.abort();
        wispP.catch(() => {});
        browseP.catch(() => {});
        return winner;
      } catch (agg) {
        const errs = agg && Array.isArray(agg.errors) ? agg.errors : [agg];
        // Prefer a definitive relay refusal over a transport error
        // so Pro/policy answers surface exactly as before.
        const definitive = errs.find((e) =>
          /relay answered HTTP (400|401|403|404|429)/.test(String(e && e.message ? e.message : e)));
        throw definitive || errs[0] || new Error("every proxy path failed for this request");
      } finally {
        clearTimeout(hedgeTimer);
      }
    }

    async relayRequest(relayUrl, url, method, bytes, headers, signal) {
      const meta = JSON.stringify({
        url: url.href,
        method,
        headers: toHeaderEntries(headers),
      });
      const metaBuf = new TextEncoder().encode(meta);
      const frame = new Uint8Array(4 + metaBuf.length + bytes.length);
      new DataView(frame.buffer).setUint32(0, metaBuf.length);
      frame.set(metaBuf, 4);
      frame.set(bytes, 4 + metaBuf.length);
      const init = {
        method: "POST",
        body: frame,
        headers: { "content-type": "application/octet-stream" },
      };
      if (this.relayToken) init.headers["x-proxy-token"] = this.relayToken;
      // Per-candidate time-to-headers bound (2026-12-30): a hung
      // relay address used to stall the whole chain indefinitely.
      // Cleared once headers arrive; the body streams unbounded.
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 4000);
      if (signal) {
        if (signal.aborted) ctl.abort();
        else signal.addEventListener("abort", () => ctl.abort(), { once: true });
      }
      init.signal = ctl.signal;
      let res;
      try {
        res = await fetch(relayUrl, init);
      } finally {
        clearTimeout(timer);
      }
      const metaHeader = res.headers.get("x-relay-meta");
      if (!res.ok || !metaHeader) {
        const relayError = res.headers.get("x-relay-error") || "";
        try {
          await res.arrayBuffer();
        } catch {
          /* already broken */
        }
        throw new Error(`relay answered HTTP ${res.status} ${relayError}`);
      }
      const metaObj = JSON.parse(new TextDecoder().decode(b64urlDecode(metaHeader)));
      return {
        body: res.body,
        headers: toHeaderObject(metaObj.headers || []),
        status: metaObj.status,
        statusText: metaObj.statusText || "",
      };
    }

    connect(url, protocols, requestHeaders, onopen, onmessage, onclose, onerror) {
      // HTTP-only relay: WebSockets stay on the wrapped Wisp transport.
      return this.client.connect(
        url,
        protocols,
        requestHeaders,
        onopen,
        onmessage,
        onclose,
        onerror,
      );
    }
  };
}
