// Wisp open-failure retry for Bare-Mux transports.
//
// Why this exists (measured 2026-11-30): both engines open their Wisp
// uplink lazily, inside the mux worker, when the first request runs.
// If that one open fails transiently — the server on the other end
// was briefly congested or restarting (2026-11-30 13:41: self-hosted's Wisp
// had just been restored and one open did not complete) — the request
// rejects with the engine's uplink connect error and Ultraviolet
// renders its error page for what was a sub-second hiccup. The
// shell's recovery (heal → engine switch, in apps/BrowserApp.tsx)
// only starts from that error page, so a transient open failure
// always cost the user a visible error and a full page reload.
//
// wrapWithOpenRetry(InnerClient) returns a transport class that
// absorbs the transient case one layer earlier, inside the worker:
// when a request rejects with a Wisp *uplink open* failure (the
// signature set below), the wrapper
//   1. waits a short backoff,
//   2. rebuilds the inner client (a brand-new engine client = a
//      brand-new Wisp connection attempt — the same cure the shell's
//      refreshTransport achieves with setTransport, without the page
//      round-trip),
//   3. replays the request.
// At most MAX_RETRIES replays per request. Rebuilds are shared and
// rate-limited across the whole transport instance: a page load fires
// dozens of parallel requests, and one rebuild serves the whole burst
// (requests that fail while a rebuild is in flight await the same
// promise; requests that fail right after one skip straight to the
// replay), while a genuinely dead endpoint cannot spin rebuilds
// faster than the cooldown. When the retries are exhausted the
// original error propagates unchanged and the existing shell
// recovery runs exactly as before — this layer can only ever absorb
// failures, never change a final outcome for the worse.
//
// Ordering vs the rest of the machinery (disjoint by design):
//   this retry (same engine, fresh client, 0.4 s + 1.2 s backoff)
//   → UV error page → shell heal (full transport re-apply + reload)
//   → shell engine fallback (other engine, per-host memory).
// The manual engine lock is untouched: retries never switch engines,
// endpoints or hosts.
//
// Signatures — deliberately narrow, matched against the rejection
// message. They name the transport's own WebSocket to the Wisp
// server, never the target site:
//  - epoxy: "Wisp WebSocket failed to connect: websocket did not
//    open" / WebSocketConnectFailed("websocket did not open")
//    (reproduced byte-identically in the local harness, 2026-11-30).
//    An epoxy *target* connect failure instead names the target and
//    never contains these strings.
//  - libcurl: "Request failed with error code 7: Could not connect
//    to server" is what a failed uplink open produces (the wisp-js
//    connection registry drops the dead connection on error, so the
//    replay re-opens it). Curl error 7 can also surface for a target
//    whose connection is refused through a healthy tunnel; replaying
//    those costs at most the bounded retries above and the same error
//    then propagates, so the overlap is accepted and capped.
//
// Scope notes:
//  - Only request() is retried. connect() (proxied WebSockets)
//    delegates unchanged; an uplink rebuild triggered by a failed
//    request still heals subsequent connects.
//  - Requests whose body cannot be replayed (a live ReadableStream)
//    are never retried. Navigations and ordinary fetches carry no
//    body or a buffered one, so the incident case is covered.
//  - Diagnostics ride the "bare-mux" BroadcastChannel as
//    { type: "webos-open-retry", ... } — the same observability
//    channel relay-core.mjs uses for its "webos-relay" events.

const OPEN_FAILURE_RE =
  /websocket did not open|websocketconnectfailed|wisp websocket failed to connect|error code 7: could not connect/i;

const MAX_RETRIES = 2;
const BACKOFF_MS = [400, 1200];
const REBUILD_COOLDOWN_MS = 5000;

let diagChannel = null;
function reportDiag(data) {
  try {
    if (!diagChannel) diagChannel = new BroadcastChannel("bare-mux");
    diagChannel.postMessage({ type: "webos-open-retry", ...data });
  } catch {
    /* diagnostics only */
  }
}

function isOpenFailure(err) {
  if (!err) return false;
  const msg = String(err && err.message ? err.message : err);
  return OPEN_FAILURE_RE.test(msg);
}

function replayableBody(body) {
  if (body == null) return true;
  if (typeof body === "string") return true;
  if (body instanceof ArrayBuffer) return true;
  if (ArrayBuffer.isView(body)) return true;
  if (typeof Blob !== "undefined" && body instanceof Blob) return true;
  return false;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function wrapWithOpenRetry(InnerClient) {
  return class OpenRetryTransport {
    constructor(...args) {
      this.innerArgs = args;
      this.client = new InnerClient(...args);
      this.rebuildPromise = null;
      this.lastRebuildAt = 0;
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

    /**
     * Rebuild the inner client once, shared by every request that
     * failed in the same burst, and at most once per cooldown window.
     * A failed rebuild keeps the current client — the replayed
     * request then surfaces whatever error is current.
     */
    async rebuildClient() {
      if (this.rebuildPromise) return this.rebuildPromise;
      if (Date.now() - this.lastRebuildAt < REBUILD_COOLDOWN_MS) return;
      this.rebuildPromise = (async () => {
        try {
          const fresh = new InnerClient(...this.innerArgs);
          await fresh.init();
          this.client = fresh;
          this.lastRebuildAt = Date.now();
          reportDiag({ event: "rebuilt" });
        } catch (err) {
          reportDiag({
            event: "rebuild-failed",
            error: String(err && err.message ? err.message : err).slice(0, 300),
          });
        } finally {
          this.rebuildPromise = null;
        }
      })();
      return this.rebuildPromise;
    }

    async request(remote, method, body, headers, signal) {
      let retries = 0;
      for (;;) {
        try {
          return await this.client.request(remote, method, body, headers, signal);
        } catch (err) {
          if (
            retries >= MAX_RETRIES ||
            !isOpenFailure(err) ||
            !replayableBody(body) ||
            (signal && signal.aborted)
          ) {
            if (retries > 0) reportDiag({ event: "gave-up", retries });
            throw err;
          }
          retries += 1;
          reportDiag({
            event: "retry",
            attempt: retries,
            error: String(err && err.message ? err.message : err).slice(0, 300),
          });
          await sleep(BACKOFF_MS[retries - 1] ?? BACKOFF_MS[BACKOFF_MS.length - 1]);
          await this.rebuildClient();
        }
      }
    }

    connect(url, protocols, requestHeaders, onopen, onmessage, onclose, onerror) {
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
