// Web OS service worker: Ultraviolet + Bare-Mux.
// build: 2026-11-25 hang-guard1 + sw-update1 + scratch-js-fix1 + rootrel-fix1 + cookie-redirect1 + cookie-mirror1 + referer-fix1 + postmessage-options1 + dest-preserve1 + locorigin-fix1 + postmessage-array1 + redirect-manual-uv1 + origin-restore1 + fetchmeta1 + cookie-queue2 + cookie-gc1 + mirror-sync2 + scratch-stream1 + label-fix1 + mirror-xhr1 + classfield-fix1 + partial-src-fix1 + attach-nav1 + offline-cache1 + atomic-index1 + dl-fix1 + offline-fix1 + origin-isolation1 + coep-nav1 + load-retry1 + asset-5041 + media-cache1 + importmap-fix1 + body-idle-120s1 + offline-defer1 + reland-index1 + bare-retry1
// Bare-Mux itself runs in a SharedWorker (see /baremux/worker.js); the UV
// service worker talks to it through the BareClient protocol, and the
// transport configured from the page (Epoxy over Wisp) does the networking.
/* global UVServiceWorker */
/* Deployment base (2026-12-31, hub sub-path build): "" on the root-served
 * editions, "/webos" when the build is served under a prefix (tatu777
 * hub serves the same build at /webos/). Derived from this script's own
 * URL, so the same code works for both: the SW scope is its directory.
 *   swBase(p)   prefixes a root-absolute app path ("/assets/x" →
 *               "/webos/assets/x"); already-prefixed paths pass through.
 *   localPath(p) strips the base from a request pathname so the rest of
 *               this file keeps judging paths in root terms ("/assets/…"). */
const SW_BASE = (function () {
  try {
    var p = new URL(self.location.href).pathname.replace(/\/sw\.js$/, "/");
    return p === "/" ? "" : p.replace(/\/+$/, "");
  } catch (e) {
    return "";
  }
})();
function swBase(p) {
  if (!SW_BASE) return p;
  if (p === "/") return SW_BASE + "/";
  if (p.charAt(0) === "/" && p !== SW_BASE && p.indexOf(SW_BASE + "/") !== 0) return SW_BASE + p;
  return p;
}
function localPath(p) {
  if (!SW_BASE) return p;
  if (p === SW_BASE) return "/";
  if (p.indexOf(SW_BASE + "/") === 0) return p.slice(SW_BASE.length);
  return p;
}

importScripts(swBase("/uv/uv.bundle.js"));
importScripts(swBase("/uv/uv.config.js"));
importScripts(swBase("/uv/uv.sw.js"));
/* Same deployment base for the UV runtime paths the config names. The
 * config object is shared by reference with UVServiceWorker, so fixing
 * its paths before construction is enough. */
if (SW_BASE && self.__uv$config) {
  var __uvCfg = self.__uv$config;
  ["handler", "client", "bundle", "config", "sw", "prefix"].forEach(function (k) {
    if (typeof __uvCfg[k] === "string") __uvCfg[k] = swBase(__uvCfg[k]);
  });
}

const uv = new UVServiceWorker();

/* ------------------------------------------------------------------ *
 * Hang guard + request instrumentation.
 *
 * Problem (measured on YouTube watch pages): a proxied subresource
 * request can stall *forever* inside the transport — no response, no
 * error, no bytes. A parser-blocking <script> waiting on such a request
 * leaves the iframe on a white "loading" document indefinitely, and the
 * tab looks frozen even though nothing is actually running.
 *
 * Guard rails installed here (transport-agnostic, both engines):
 *  - HEAD timeout: if uv.fetch() has not produced a response at all
 *    within HEAD_TIMEOUT_MS, the request is answered with an error
 *    page (navigations) or a 504 (subresources) instead of hanging.
 *  - BODY idle timeout: once a response is streaming, if no chunk
 *    arrives for BODY_IDLE_TIMEOUT_MS the stream is errored, which
 *    fails the waiting load (script/img/fetch) and unblocks the page.
 *    Continuously streaming responses (video segments etc.) are
 *    unaffected — only *idle* streams trip the watchdog.
 *  - Instrumentation: every in-flight proxied request is tracked in
 *    `pendingRequests`. Entries older than 20 s are logged once, and
 *    the page can ask for the current list by posting
 *    { type: "webos-sw:pending" } to the service worker (a MessagePort
 *    reply carries the list). This is how a hanging request can be
 *    identified from the console / tests.
 * ------------------------------------------------------------------ */

const HEAD_TIMEOUT_MS = 45000;
// body-idle-120s (2026-12-16): the idle bound was 25s, which killed
// legitimate long-pause streams — the reported case is Google AI
// Mode, whose answer stream can pause far longer than 25s while
// the model works; erroring the stream mid-answer left the page
// without the follow-up composer (no send button for the next
// message). 120s still fails a genuinely stalled body (the hang
// this guard exists for) without cutting slow-but-alive streams.
const BODY_IDLE_TIMEOUT_MS = 120000;
const PENDING_WARN_MS = 20000;

const pendingRequests = new Map();
let pendingSeq = 0;

function swLog(...args) {
  console.warn("[webos-sw]", ...args);
}

/** Best-effort decode of a proxied URL back to the real one, for messages. */
function displayUrl(proxied) {
  try {
    const cfg = self.__uv$config;
    if (cfg && proxied.includes(cfg.prefix)) {
      const u = new URL(proxied);
      return cfg.decodeUrl(u.pathname.slice(cfg.prefix.length) + u.search) || proxied;
    }
  } catch {
    /* fall through */
  }
  return proxied;
}

/* ------------------------------------------------------------------ *
 * Leaked root-relative references from proxied pages.
 *
 * Measured (2026-11-25, official Scratch editor): Ultraviolet rewrites
 * most URLs, but references set through unhooked DOM surfaces escape
 * as bare root-relative paths — notably SVG <image> hrefs set by
 * Blockly (the workspace zoom controls and the green-flag / repeat
 * block icons, all under /static/blocks-media/). Resolved against
 * OUR origin they hit the Pages SPA fallback (200 text/html), so the
 * icons render as broken images. Semantically a root-relative URL
 * inside a proxied page means the *target* site's root, so when the
 * request's referrer is a proxied (/service/) document we re-route
 * the request to that document's real origin. Requests without a
 * proxied referrer, and Web OS's own paths, are untouched.
 * ------------------------------------------------------------------ */

const LOCAL_PATH_PREFIXES = [
  "/assets/", "/uv/", "/baremux/", "/epoxy/", "/libcurl/", "/v86/",
  "/icons/", "/images/", "/service/",
];
const LOCAL_PATHS = new Set([
  "/", "/index.html", "/sw.js", "/manifest.webmanifest", "/favicon.ico",
]);

function rescueLeakedRootRelative(event) {
  try {
    const request = event.request;
    if (request.method !== "GET" && request.method !== "HEAD") return null;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return null;
    const lp = localPath(url.pathname);
    if (LOCAL_PATHS.has(lp)) return null;
    if (LOCAL_PATH_PREFIXES.some((p) => lp.startsWith(p))) return null;
    const cfg = self.__uv$config;
    const referrer = request.referrer || "";
    if (!cfg || !referrer.startsWith(self.location.origin + cfg.prefix)) return null;
    const base = new URL(displayUrl(referrer));
    if (base.protocol !== "http:" && base.protocol !== "https:") return null;
    const target = base.origin + url.pathname + url.search;
    const proxied =
      self.location.origin + cfg.prefix + cfg.encodeUrl(target);
    return {
      request: new Request(proxied, {
        method: request.method,
        headers: request.headers,
        referrer,
        credentials: request.credentials,
      }),
    };
  } catch {
    return null;
  }
}

/**
 * Origin isolation (coep-nav1, 2026-11-27): UV-served documents are
 * framed by the proxy host page. The host document must itself carry
 * COEP: credentialless (that is what lets the COEP: credentialless
 * shell frame it without the credentialless attribute), and that
 * policy extends to the host's subframes: a navigation response
 * without its own embedder policy is blocked with
 * ERR_BLOCKED_BY_RESPONSE (measured — fetch() of the same URL from
 * the host page returned the page fine; only the frame navigation
 * was blocked). Give every UV navigation response the same policy
 * (plus CORP: same-origin) so proxied documents render in the host.
 */
function withEmbedderPolicy(response) {
  const headers = new Headers(response.headers);
  headers.set("Cross-Origin-Embedder-Policy", "credentialless");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isNavigationRequest(request, destination) {
  return (
    request.mode === "navigate" ||
    destination === "document" ||
    destination === "iframe"
  );
}

function timeoutErrorPage(entry, reason) {
  const real = displayUrl(entry.url);
  const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>Error</title>
<style>
  body { font-family: system-ui, sans-serif; background: #0f172a; color: #e2e8f0;
         display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
  .card { max-width: 34rem; padding: 2rem; }
  h1 { font-size: 1.25rem; margin: 0 0 .75rem; }
  p { line-height: 1.6; color: #94a3b8; word-break: break-all; }
  code { color: #fbbf24; }
</style>
</head>
<body>
<div class="card">
  <h1>⏱️ 読み込みがタイムアウトしました</h1>
  <p>Error processing your request — the proxy did not receive data in time
     (${reason}). The connection may have stalled; reloading the tab or
     switching the proxy engine (Epoxy / Libcurl) can help.</p>
  <p>URL: <code>${real.replace(/[<>&"]/g, "")}</code></p>
</div>
</body>
</html>`;
  return new Response(html, {
    status: 504,
    headers: {
      "content-type": "text/html; charset=utf-8",
      // coep-nav1: error pages are navigation responses too — see
      // withEmbedderPolicy.
      "Cross-Origin-Embedder-Policy": "credentialless",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}

/**
 * Pass a response body through an idle watchdog. Chunks flow unchanged;
 * if no chunk arrives within BODY_IDLE_TIMEOUT_MS the stream errors,
 * which terminates the consumer's load instead of hanging it forever.
 */
function watchBody(response, entry, onSettled) {
  if (!response.body) {
    onSettled();
    return response;
  }
  const reader = response.body.getReader();
  let settled = false;
  const settle = () => {
    if (!settled) {
      settled = true;
      onSettled();
    }
  };
  const stream = new ReadableStream({
    async pull(controller) {
      let timer = null;
      try {
        const result = await Promise.race([
          reader.read(),
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(new Error(`no data for ${BODY_IDLE_TIMEOUT_MS}ms`)),
              BODY_IDLE_TIMEOUT_MS,
            );
          }),
        ]);
        if (timer) clearTimeout(timer);
        if (result.done) {
          settle();
          controller.close();
        } else {
          controller.enqueue(result.value);
        }
      } catch (err) {
        if (timer) clearTimeout(timer);
        settle();
        swLog(
          `body stalled or errored after ${Date.now() - entry.startedAt}ms:`,
          displayUrl(entry.url),
          String(err && err.message ? err.message : err),
        );
        try {
          reader.cancel().catch(() => undefined);
        } catch {
          /* reader already closed */
        }
        controller.error(err);
      }
    },
    cancel(reason) {
      settle();
      return reader.cancel(reason).catch(() => undefined);
    },
  });
  return new Response(stream, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

/* ------------------------------------------------------------------ *
 * Scratch editor JS repair.
 *
 * Measured root cause (2026-11-25): the official Scratch editor bundle
 * (scratch.mit.edu/js/projects.bundle.js, ~18 MB) does not boot through
 * the proxy — #app stays empty. The bundle itself downloads completely
 * and parses fine directly, but Ultraviolet's JS rewriter corrupts it:
 * a class field declaration `class … { parent; … }` (scratch-storage)
 * is rewritten to `class … { __uv.$get(parent); … }`, and an expression
 * statement is not valid in a class body, so the whole bundle dies with
 * "SyntaxError: Unexpected token '.'" (the '.' of __uv.$get).
 *
 * Repair: for JavaScript responses whose target host is scratch.mit.edu
 * (or a subdomain), replace the statement-shaped wraps
 * `__uv.$get(<name>);` back to the bare field/statement `<name>;`.
 * That token only arises where the original code had `<name>;` as a
 * complete statement; in a block context the bare form is a discarded
 * read just like the wrapped one, and in a class body it restores the
 * intended field declaration. Verified offline: with exactly these
 * replacements the rewritten bundle parses cleanly.
 * ------------------------------------------------------------------ */

const SCRATCH_JS_REPAIRS = [
  ["__uv.$get(parent);", "parent;"],
  ["__uv.$get(top);", "top;"],
  ["__uv.$get(location);", "location;"],
  ["__uv.$get(eval);", "eval;"],
];
/* Streaming form of the repair (scratch-stream1, 2026-11-25).
 *
 * The original implementation cloned the response and awaited the
 * FULL body text before the page received a single byte. For the
 * ~18 MB editor bundle that serialized the whole transfer into the
 * SW: measured in production, the bundle's responseStart sat ~0.7 s
 * before its responseEnd (48.5 s to first byte on a loaded VM),
 * while a same-size JS from a non-Scratch host (no repair) showed
 * headers after ~31% of its total time — the browser could neither
 * stream-compile nor start dependent work, and the SW held the whole
 * bundle as a string (×2–3 copies) on the user's device.
 *
 * The replacement below performs the exact same four substitutions
 * as a byte-level TransformStream with a (maxToken−1)-byte holdback,
 * so a token split across chunk boundaries is still repaired and
 * bytes with no token pass through bit-identical. The tokens are
 * pure ASCII, and ASCII bytes never occur inside a UTF-8 multibyte
 * sequence, so byte replacement is exactly equivalent to the old
 * string replacement on the decoded body.
 */
const SCRATCH_REPAIR_PATTERNS = SCRATCH_JS_REPAIRS.map(([from, to]) => [
  Uint8Array.from(from, (c) => c.charCodeAt(0)),
  Uint8Array.from(to, (c) => c.charCodeAt(0)),
]);
const SCRATCH_HOLDBACK =
  Math.max(...SCRATCH_REPAIR_PATTERNS.map(([f]) => f.length)) - 1;

function indexOfBytes(hay, needle, from) {
  const n = needle.length;
  outer: for (let i = from; i + n <= hay.length; i++) {
    for (let j = 0; j < n; j++) if (hay[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

/** All [start, end, replacementBytes] occurrences of every pattern. */
function scratchOccurrences(buf) {
  const occ = [];
  for (const [from, to] of SCRATCH_REPAIR_PATTERNS) {
    let i = 0;
    for (;;) {
      const at = indexOfBytes(buf, from, i);
      if (at < 0) break;
      occ.push([at, at + from.length, to]);
      i = at + from.length;
    }
  }
  return occ.sort((a, b) => a[0] - b[0]);
}

function applyScratchOccurrences(buf, occ, upto) {
  const parts = [];
  let pos = 0;
  let total = 0;
  for (const [st, en, to] of occ) {
    if (st >= upto) break;
    parts.push(buf.subarray(pos, st), to);
    total += st - pos + to.length;
    pos = en;
  }
  parts.push(buf.subarray(pos, upto));
  total += upto - pos;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function makeScratchRepairStream() {
  let carry = new Uint8Array(0);
  return new TransformStream({
    transform(chunk, controller) {
      const buf = new Uint8Array(carry.length + chunk.length);
      buf.set(carry, 0);
      buf.set(chunk, carry.length);
      const occ = scratchOccurrences(buf);
      // Emit as much as possible, but never split an occurrence and
      // never emit the last HOLDBACK bytes (a token may start there
      // and continue into the next chunk).
      let cut = Math.max(0, buf.length - SCRATCH_HOLDBACK);
      for (const [st, en] of occ) {
        if (st < cut && en > cut) {
          cut = st;
          break;
        }
      }
      if (cut > 0) controller.enqueue(applyScratchOccurrences(buf, occ, cut));
      carry = buf.slice(cut);
    },
    flush(controller) {
      if (carry.length) {
        const occ = scratchOccurrences(carry);
        controller.enqueue(applyScratchOccurrences(carry, occ, carry.length));
        carry = new Uint8Array(0);
      }
    },
  });
}

/* RETIRED from the guardedFetch chain (scratch-label-dedup1):
 * this stage's four substitutions are a strict subset of label
 * repair #3 (LABEL_REPAIRS), which the next stage applies to
 * every JS response as a stream, so Scratch bundles are repaired
 * identically without a second pass. Kept intact for reference /
 * rollback; not called anywhere. */
async function maybeRepairScratchJs(response, request) {
  try {
    const type = response.headers.get("content-type") || "";
    if (!type.includes("javascript")) return response;
    const target = displayUrl(request.url);
    const host = new URL(target).hostname;
    if (host !== "scratch.mit.edu" && !host.endsWith(".scratch.mit.edu")) {
      return response;
    }
    if (!response.body) return response;
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("content-encoding");
    return new Response(response.body.pipeThrough(makeScratchRepairStream()), {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch {
    return response;
  }
}

/* ------------------------------------------------------------------ *
 * Labelled-statement JS repair (label-fix1, host-independent).
 *
 * Measured root cause (2026-11-25, X login whiteout): X's current
 * x-web bundle (abs.twimg.com, shared chunk BT9MNf4f.js) contains
 * labelled loops whose label is the identifier `top` — e.g.
 * `top:do{...}while(1)` and `continue top` (the signals library).
 * Ultraviolet's JS rewriter wraps bare references to window globals,
 * so the label definition becomes `__uv.$get(top):do{...}` and the
 * reference becomes `continue __uv.$get(top)` — both are SyntaxErrors,
 * so the whole module graph fails to instantiate and the page never
 * boots: no API calls, no render. The /i/flow/login document is
 * client-rendered only (its SSR body is empty), so it stays white
 * forever, while the landing page merely LOOKS fine because its SSR
 * body already contains the text.
 *
 * Repair: undo exactly those two wraps, which can only arise from
 * corrupted labels (a call expression is never valid in either
 * position, and a ternary/case body cannot start with a statement
 * keyword):
 *   <boundary>__uv.$get(<ident>):<statement keyword> -> <ident>:<kw>
 *   (continue|break) __uv.$get(<ident>)              -> $1 <ident>
 * Verified offline against the full x-web chunk set: exactly the 6
 * corruptions in BT9MNf4f.js are replaced and the chunk parses again;
 * every other chunk is byte-identical after the repair.
 *
 * Implementation mirrors the Scratch stream repair: the body is
 * processed as a latin1-mapped string (a byte<->char bijection, so
 * non-ASCII bytes pass through untouched) in a TransformStream with
 * a holdback tail, so matches spanning chunk boundaries are repaired
 * whole and nothing is ever fully buffered.
 * ------------------------------------------------------------------ */

/* Class-field repair (classfield-fix1, host-independent) — rides the
 * same stream as the label repairs below.
 *
 * Measured root cause (2026-11-25, ChatGPT login whiteout): UV's JS
 * rewriter wraps bare references to the four window globals it tracks
 * (location / eval / parent / top) as `__uv.$get(<name>)`. Its
 * exclusion list covers Property keys and MethodDefinition names, but
 * NOT PropertyDefinition — so a class FIELD named like one of those
 * globals is wrapped too:
 *     class A { parent; }        ->  class A { __uv.$get(parent); }
 *     class A { parent = null; } ->  class A { __uv.$get(parent)=null; }
 * A class body cannot contain a member access, so the parser dies at
 * the '.' of __uv.$get ("SyntaxError: Unexpected token '.'") and the
 * whole bundle never runs (chatgpt.com assets 399565 / 807489 were
 * the measured casualties; the Scratch bundle's `parent;` field was
 * the same corruption, previously patched for four hardcoded tokens
 * on scratch.mit.edu only).
 *
 * Why these two shapes are safe to restore anywhere:
 *  - `__uv.$get(<name>);` can only arise from a class field without
 *    an initializer, or from a bare `<name>;` expression statement
 *    (a discarded read — restoring it is the original semantics).
 *  - `__uv.$get(<name>)=` can only arise from a class field WITH an
 *    initializer: the rewriter explicitly skips AssignmentExpression
 *    left-hand sides, so it never emits this for a real assignment
 *    (and a call result is not a valid assignment target anyway).
 *  - The rewriter only ever wraps those four names, so the pattern
 *    is restricted to them. A computed field key (`[parent]`) keeps
 *    its `]` between the wrap and any `=`/`;`, so it never matches.
 * Verified offline against the full ChatGPT chunk set (~25 MB):
 * exactly the two corruptions are replaced, both chunks parse again
 * as modules, and every other chunk is byte-identical.
 */
const LABEL_HOLDBACK = 512;
const LABEL_REPAIRS = [
  [
    /(^|[;{}()])__uv\.\$get\(([A-Za-z_$][\w$]*)\)\s*:(do|for|while|switch|if|try|\{)/g,
    (m, pre, ident, kw) => pre + ident + ":" + kw,
  ],
  [
    /\b(continue|break)(\s+)__uv\.\$get\(([A-Za-z_$][\w$]*)\)/g,
    (m, kw, sp, ident) => kw + sp + ident,
  ],
  [
    /__uv\.\$get\((location|eval|parent|top)\)\s*;/g,
    (m, ident) => ident + ";",
  ],
  [
    /__uv\.\$get\((location|eval|parent|top)\)\s*=(?![=>])/g,
    (m, ident) => ident + "=",
  ],
];

function labelRepairRanges(text) {
  const ranges = [];
  for (const [re] of LABEL_REPAIRS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      ranges.push([m.index, m.index + m[0].length]);
      if (m[0].length === 0) re.lastIndex++;
    }
  }
  return ranges;
}

function applyLabelRepairs(text) {
  let out = text;
  for (const [re, fn] of LABEL_REPAIRS) {
    re.lastIndex = 0;
    out = out.replace(re, fn);
  }
  return out;
}

function bytesToLatin1(bytes) {
  let s = "";
  const STEP = 32768;
  for (let i = 0; i < bytes.length; i += STEP) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + STEP));
  }
  return s;
}

function latin1ToBytes(s) {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

function makeLabelRepairStream() {
  let carry = "";
  let prevChar = "";
  return new TransformStream({
    transform(chunk, controller) {
      carry += bytesToLatin1(chunk);
      const full = prevChar + carry;
      // Emit everything except the holdback tail; if a repair match
      // crosses the cut, defer the whole match to the next round.
      let cut = Math.max(0, carry.length - LABEL_HOLDBACK);
      for (const [st, en] of labelRepairRanges(full)) {
        const cst = st - prevChar.length;
        const cen = en - prevChar.length;
        if (cst < cut && cen > cut) {
          cut = Math.max(0, cst);
          break;
        }
      }
      if (cut > 0) {
        const emitOriginal = full.slice(prevChar.length, prevChar.length + cut);
        const repaired = applyLabelRepairs(prevChar + emitOriginal).slice(prevChar.length);
        if (repaired) controller.enqueue(latin1ToBytes(repaired));
        prevChar = emitOriginal.slice(-1);
        carry = carry.slice(cut);
      }
    },
    flush(controller) {
      if (carry.length) {
        const repaired = applyLabelRepairs(prevChar + carry).slice(prevChar.length);
        if (repaired) controller.enqueue(latin1ToBytes(repaired));
        carry = "";
      }
    },
  });
}

async function maybeRepairLabelJs(response) {
  try {
    const type = response.headers.get("content-type") || "";
    if (!type.includes("javascript")) return response;
    if (!response.body) return response;
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("content-encoding");
    return new Response(response.body.pipeThrough(makeLabelRepairStream()), {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch {
    return response;
  }
}

/* ------------------------------------------------------------------ *
 * Reddit faceplate-partial src repair (partial-src-fix1, reddit only).
 *
 * Measured root cause (2026-11-25, Reddit login renders Reddit's own
 * "Page not found"): the login form lives inside a
 * <faceplate-partial src="/svc/shreddit/partial/<id>/login-step">
 * element. UV's HTML rewriter rewrites that src attribute to the full
 * proxy URL and keeps the original in __uv-attr-src. Code that reads
 * the attribute through el.getAttribute('src') is protected — UV's
 * handler hooks getAttribute and returns the __uv-attr-* source value.
 * But faceplate-partial is a Lit element: its `src` PROPERTY is
 * populated by the browser straight from the raw attribute (via
 * attributeChangedCallback, no getAttribute call), so the property
 * holds the full proxy URL. The partial loader then builds the fetch
 * URL as `${location.origin}/${this.src}` — origin-prefixing what it
 * expects to be a path — producing
 *   https://www.reddit.com/https://<web-os origin>/service/<enc>
 * which Reddit serves its 404 page for, and the SPA swaps that in
 * instead of the login form.
 *
 * Repair: in HTML responses from reddit hosts, restore each
 * <faceplate-partial> tag's src attribute to its __uv-attr-src value
 * (the exact original, HTML-escaping preserved). The browser never
 * fetches a custom element's src itself, so nothing depends on the
 * attribute holding the proxy URL; the loader's origin-prefix then
 * reconstructs the real partial URL and UV's fetch hook proxies it
 * correctly. Buffered (documents are finite; the login shell is
 * ~400 KB) and limited to tags that carry both attributes.
 * ------------------------------------------------------------------ */

const REDDIT_PARTIAL_TAG =
  /<faceplate-partial\b(?:[^>"']|"[^"]*"|'[^']*')*>/g;

function repairRedditPartialSrc(html) {
  return html.replace(REDDIT_PARTIAL_TAG, (tag) => {
    const uv = tag.match(/\s__uv-attr-src="([^"]*)"/);
    if (!uv) return tag;
    return tag.replace(
      /(\s)src="[^"]*"/,
      (m, sp) => `${sp}src="${uv[1]}"`,
    );
  });
}

async function maybeRepairRedditPartial(response, request) {
  try {
    const type = response.headers.get("content-type") || "";
    if (!type.includes("text/html")) return response;
    const target = displayUrl(request.url);
    const host = new URL(target).hostname;
    if (host !== "reddit.com" && !host.endsWith(".reddit.com")) {
      return response;
    }
    if (!response.body) return response;
    const clone = response.clone();
    const text = await clone.text();
    if (!text.includes("<faceplate-partial")) return response;
    const repaired = repairRedditPartialSrc(text);
    if (repaired === text) return response;
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("content-encoding");
    return new Response(repaired, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch {
    return response;
  }
}

/**
 * Redirect handling for the cookie jar (cookie-redirect1, moved into UV
 * by redirect-manual-uv1 — this function is now a pass-through).
 *
 * Measured root cause of "cannot log in anywhere" for fetch/XHR-driven
 * flows: Bare-Mux's fetch() follows redirects *internally* when the
 * request's redirect mode is "follow" (the default for fetch/XHR) and
 * returns only the FINAL response. Ultraviolet stores cookies from the
 * response it is handed, so a Set-Cookie on an intermediate 301/302/303/
 * 307/308 response — session cookies are very often issued exactly
 * there — never reaches the cookie jar and is silently lost. Top-level
 * navigations were unaffected (their redirect mode is "manual", so
 * Bare-Mux returns the raw 3xx and UV stores its cookies), which is why
 * classic form logins worked while SPA/XHR logins did not.
 *
 * Original fix: hand UV a clone of the request with redirect:"manual".
 * UV then stores each hop's cookies and returns the raw 3xx response
 * (with the Location already rewritten to the proxied URL), and the
 * browser — whose original request still says "follow" — follows it
 * through this SW again, hop by hop, exactly like a classic bare
 * server.
 *
 * Why the clone is GONE (measured 2026-11-25, muse.ai login): building
 * a Request through the constructor silently drops every header the
 * fetch spec forbids for script construction — Origin, Referer,
 * Cookie, all Sec-* (Sec-Fetch-*, Sec-Ch-Ua), and more. httpbin echoes
 * showed proxied fetch/XHR arriving with only Accept / User-Agent /
 * Content-Type, while navigations (never cloned) kept their full set.
 * muse.ai's auth bootstrap (POST /api/auth/native/restart) rejects
 * such header-less POSTs with 403 at Meta's edge, so login through
 * Web OS was impossible on every transport and egress. The manual
 * redirect is now forced inside UV itself (copy-assets.mjs
 * patchUvSwRedirectManual, build tag redirect-manual-uv1): UV reads
 * headers from the ORIGINAL FetchEvent request and only the redirect
 * mode it passes to the bare client changes. Same hop-by-hop cookie
 * behaviour, no header loss. (The clone also had the dest-preserve1
 * hazard — a constructed Request always reports destination "" — which
 * is likewise moot now.)
 */
/**
 * Attachment-navigation interception (attach-nav1).
 *
 * Measured gap (2026-11-26, Google Lens): the Browser app captures
 * in-page downloads by listening for clicks on <a download> or on
 * links whose path ends in a known file extension. A plain link (or a
 * script-driven navigation) to an extension-less URL whose response
 * carries `Content-Disposition: attachment` — Lens's
 * lens.usercontent.google.com/banana?… is exactly that shape — slips
 * past the click hook, the navigation completes here, and Chrome's
 * own download manager saves the file: the Web OS save path (the
 * user's chosen folder via the File System Access API + the VFS
 * mirror) never runs, which the user experiences as "it saved, but
 * as a normal download".
 *
 * Fix at this choke point, where the response is already in hand:
 * for a GET navigation (document/iframe) answered 200 with an
 * attachment disposition, notify every window client with the
 * proxied URL (the shell's lib/attachmentDownloads handler re-fetches
 * it through the normal download pipeline) and answer 204, which
 * aborts the navigation and leaves the frame on the page the user
 * was looking at — the same net effect as a real browser download,
 * except the file lands where Web OS says it should.
 *
 * POST navigations are left alone: their bodies cannot be replayed
 * by the URL-only download pipeline, so a form-post download still
 * falls back to Chrome's save rather than fetching the wrong thing.
 */
// dl-fix1 (2026-11-26): the attachment rule above missed every file
// served WITHOUT a Content-Disposition header — thinkbroadband's zips
// are the measured case (Content-Type: application/zip, no CD at all).
// Those navigations slipped past both capture paths whenever the
// Browser app's click hook was not installed yet, and Chrome saved
// them as plain downloads. Extend the interception: a navigation
// answered 200 is also treated as a download when the real URL's path
// ends in a known file extension (list mirrors FILE_EXTENSIONS in
// src/lib/download.ts — keep the two in sync) or the Content-Type is
// a download type. Explicit `inline` dispositions and HTML are never
// intercepted, so in-browser viewing (PDF readers etc.) is untouched.
const DL_EXTENSIONS = new Set([
  "zip", "pdf", "png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico",
  "mp4", "webm", "mov", "mp3", "wav", "ogg", "flac",
  "exe", "msi", "dmg", "iso", "img", "apk", "deb", "rpm",
  "tar", "gz", "tgz", "bz2", "xz", "7z", "rar",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "csv", "txt",
  "json", "xml", "epub", "torrent", "bin",
]);
const DL_CONTENT_TYPES = new Set([
  "application/zip", "application/octet-stream", "application/pdf",
  "application/x-7z-compressed", "application/x-rar-compressed",
  "application/x-tar", "application/gzip", "application/x-bzip2",
  "application/x-xz", "application/vnd.android.package-archive",
  "application/x-msdownload", "application/x-msdos-program",
  "application/x-apple-diskimage", "application/x-iso9660-image",
  "application/epub+zip",
]);

async function maybeInterceptAttachmentNav(response, request, forget) {
  try {
    if (request.method !== "GET") return null;
    const isNavigation =
      request.mode === "navigate" ||
      request.destination === "document" ||
      request.destination === "iframe";
    if (!isNavigation) return null;
    // 206 counts too (dl-fix1 follow-up, measured 2026-11-26): a
    // navigation to a large file can be answered 206 Partial Content
    // (range-capable origin + transport), and the download pipeline
    // re-fetches by URL anyway, so intercepting it is safe.
    if (response.status !== 200 && response.status !== 206) return null;
    const disposition = response.headers.get("content-disposition") || "";
    if (/^\s*inline/i.test(disposition)) {
      // dl-fix1 follow-up (measured 2026-11-26): the transport
      // SYNTHESIZES `Content-Disposition: inline; filename="<url
      // basename>"` on navigation responses that carried no real
      // disposition at all (example.com gets filename="", a zip gets
      // filename="5MB.zip"). Treating that as an origin's genuine
      // inline intent blocked every no-CD download. Recognise the
      // synthetic shape and let the extension/type rules below
      // decide; a genuine inline for a VIEWABLE type (PDF, images,
      // media — the cases where in-browser viewing is the point) is
      // still respected. Synthetic when any of:
      //   - the filename is empty, or
      //   - it equals the (decoded) URL's last path segment, or
      //   - its extension is a download extension AND the content
      //     type is not a viewable one (a "view inline" intent for
      //     a zip/exe/apk is meaningless — browsers download those).
      let synthetic = false;
      try {
        const m = /filename\*?\s*=\s*"([^"]*)"/i.exec(disposition);
        const cdName = m ? m[1] : "";
        const seg = new URL(displayUrl(request.url)).pathname.split("/").pop() ?? "";
        let decodedSeg = seg;
        try {
          decodedSeg = decodeURIComponent(seg);
        } catch {
          /* keep raw */
        }
        const ct = (response.headers.get("content-type") || "")
          .split(";")[0]
          .trim()
          .toLowerCase();
        const viewable =
          ct === "application/pdf" ||
          ct.startsWith("image/") ||
          ct.startsWith("video/") ||
          ct.startsWith("audio/") ||
          ct.startsWith("text/");
        const dot = cdName.lastIndexOf(".");
        const cdExt = dot > 0 ? cdName.slice(dot + 1).toLowerCase() : "";
        synthetic =
          cdName === "" ||
          cdName === seg ||
          cdName === decodedSeg ||
          (DL_EXTENSIONS.has(cdExt) && !viewable);
      } catch {
        /* undecodable — respect the inline */
      }
      if (!synthetic) return null;
    }
    if (!/^\s*attachment/i.test(disposition)) {
      const contentType = (response.headers.get("content-type") || "")
        .split(";")[0]
        .trim()
        .toLowerCase();
      if (contentType === "text/html" || contentType === "application/xhtml+xml") {
        return null;
      }
      let byExtension = false;
      try {
        const path = new URL(displayUrl(request.url)).pathname;
        const seg = path.split("/").pop() ?? "";
        const dot = seg.lastIndexOf(".");
        if (dot > 0) byExtension = DL_EXTENSIONS.has(seg.slice(dot + 1).toLowerCase());
      } catch {
        /* undecodable URL — fall through to the type check */
      }
      if (!byExtension && !DL_CONTENT_TYPES.has(contentType)) return null;
    }
    try {
      await response.body?.cancel();
    } catch {
      /* body already consumed / not a stream — nothing to free */
    }
    forget();
    const note = { type: "webos:attachment-download", url: request.url };
    const wins = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true,
    });
    for (const client of wins) {
      try {
        client.postMessage(note);
      } catch {
        /* a client went away mid-broadcast — ignore */
      }
    }
    swLog("attachment navigation intercepted:", displayUrl(request.url));
    return new Response(null, {
      status: 204,
      headers: {
        // coep-nav1: this answers a navigation — see
        // withEmbedderPolicy.
        "Cross-Origin-Embedder-Policy": "credentialless",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  } catch {
    return null;
  }
}

function uvFetchEvent(event) {
  return event;
}

/* ------------------------------------------------------------------ *
 * Transport-death retry (bare-retry1, 2026-12-21).
 *
 * Measured failure (user report, real device): opening gigafile.nu
 * in the Browser showed the UV error page with "there are no bare
 * clients" and stayed there. The signature means the bare-mux
 * worker had no transport registered at the moment of the fetch —
 * the SharedWorker hosting the mux is routinely restarted by the
 * browser (idle / memory pressure), and until a client page notices
 * and re-applies the transport (BroadcastChannel refreshPort, or
 * the host's 45 s health watch), every fetch through the fresh
 * worker throws this instantly. The page-side recovery (heal →
 * guarded reload) only starts AFTER an error page has rendered,
 * and its reload is rationed to once per 10 minutes, so a restart
 * landing mid-session surfaced as a stuck error page.
 *
 * Fix at this choke point: a transport-death throw means the
 * request never reached the network, so for GET/HEAD it is safe to
 * try again. Retry a few times with growing delays, and nudge all
 * window clients (the proxy host page re-applies the transport on
 * "webos:transport-nudge" — see src/proxy-host/main.ts) so the
 * re-apply happens now instead of at the next health tick. Only
 * the death signature is retried; ordinary failures and the head
 * timeout keep their existing behaviour.
 * ------------------------------------------------------------------ */
const TRANSPORT_DEATH_RE = /no bare clients|invalid MessagePort/i;
const TRANSPORT_DEATH_RETRIES = 3;
const TRANSPORT_DEATH_DELAYS_MS = [700, 1600, 3200];

async function nudgeClientsToReapplyTransport() {
  try {
    const wins = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true,
    });
    for (const client of wins) {
      try {
        client.postMessage({ type: "webos:transport-nudge" });
      } catch {
        /* a client went away — ignore */
      }
    }
  } catch {
    /* matchAll unavailable — the retries still run */
  }
}

async function guardedFetch(event) {
  const request = event.request;
  const entry = {
    id: ++pendingSeq,
    url: request.url,
    method: request.method,
    destination: request.destination || "",
    startedAt: Date.now(),
    phase: "head",
    warned: false,
  };
  pendingRequests.set(entry.id, entry);
  const forget = () => pendingRequests.delete(entry.id);

  let headTimer = null;
  try {
    // bare-retry1: retry transport-death throws (see the note above
    // TRANSPORT_DEATH_RE) before surfacing an error. Each attempt
    // gets its own head-timeout race, exactly like the single-shot
    // fetch this replaces.
    let response = null;
    const retryableMethod = request.method === "GET" || request.method === "HEAD";
    for (let attempt = 0; ; attempt++) {
      try {
        response = await Promise.race([
          uv.fetch(uvFetchEvent(event)),
          new Promise((_, reject) => {
            headTimer = setTimeout(
              () => reject(new Error(`no response within ${HEAD_TIMEOUT_MS}ms`)),
              HEAD_TIMEOUT_MS,
            );
          }),
        ]);
        break;
      } catch (err) {
        if (headTimer) clearTimeout(headTimer);
        headTimer = null;
        const reason = err && err.message ? err.message : String(err);
        if (
          !retryableMethod ||
          attempt >= TRANSPORT_DEATH_RETRIES ||
          !TRANSPORT_DEATH_RE.test(reason)
        ) {
          throw err;
        }
        swLog(
          "transport-death fetch failure, retrying:",
          displayUrl(entry.url),
          reason,
        );
        void nudgeClientsToReapplyTransport();
        await new Promise((r) =>
          setTimeout(r, TRANSPORT_DEATH_DELAYS_MS[attempt] ?? 3200),
        );
      }
    }
    if (headTimer) clearTimeout(headTimer);
    entry.phase = "body";
    // Capture the target's own content-length BEFORE the repair
    // chain runs (importmap-size1): the streaming repairs delete
    // the header, so by the time maybeRepairImportMap looked at
    // the response the length was always 0 and its 2 MB guard
    // never fired — oversized JS got fully buffered by its
    // clone().text() even when no repair applied.
    const origLen = Number(response.headers.get("content-length") || 0);
    // No maybeRepairScratchJs stage anymore (scratch-label-dedup1):
    // its four repairs (`__uv.$get(<name>);` -> `<name>;` for
    // location/eval/parent/top) are exactly label repair #3 in
    // LABEL_REPAIRS, which maybeRepairLabelJs already applies to
    // every JS response — Scratch hosts included — as a stream.
    let repaired = await maybeRepairLabelJs(response);
    repaired = await maybeRepairRedditPartial(repaired, request);
    repaired = await maybeRepairImportMap(repaired, request, origLen);
    const attachNav = await maybeInterceptAttachmentNav(repaired, request, forget);
    if (attachNav) return attachNav;
    if (isNavigationRequest(request, entry.destination)) {
      repaired = withEmbedderPolicy(repaired);
    }
    return watchBody(repaired, entry, forget);
  } catch (err) {
    if (headTimer) clearTimeout(headTimer);
    forget();
    const reason = err && err.message ? err.message : String(err);
    swLog("proxied fetch failed:", displayUrl(entry.url), reason);
    const isNavigation = isNavigationRequest(request, entry.destination);
    if (isNavigation) return timeoutErrorPage(entry, reason);
    return new Response(`Proxy request failed: ${reason}`, {
      status: 504,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
}

// Periodically surface long-pending requests in the console so a hang
// can be attributed to a concrete URL from DevTools / test captures.
// The empty-pending guard keeps the tick a no-op while nothing is
// in flight, so the timer does not fight the SW's idle sleep.
setInterval(() => {
  if (pendingRequests.size === 0) return;
  const now = Date.now();
  for (const entry of pendingRequests.values()) {
    if (!entry.warned && now - entry.startedAt > PENDING_WARN_MS) {
      entry.warned = true;
      swLog(
        `request pending >${PENDING_WARN_MS / 1000}s (phase: ${entry.phase}):`,
        entry.method,
        displayUrl(entry.url),
      );
    }
  }
}, 5000);

/* ------------------------------------------------------------------ *
 * Offline shell cache (offline-cache1, 2026-11-26).
 *
 * Goal: Web OS boots to the desktop with no network at all, and
 * local-only apps keep working. Strategy by request class (same
 * origin GETs only; proxied /service/ traffic is UV's and never
 * touched here):
 *
 *  - /assets/* (content-hashed, immutable — and old names stay
 *    served thanks to build-time asset retention): CACHE-FIRST.
 *    A hit is always the right bytes; a miss goes to network and
 *    is stored. This is also what makes the page-driven background
 *    download work: fetching a build's file list (from
 *    /app-manifest.json) warms this cache for offline use.
 *  - Navigations, /app-manifest.json, and the non-hashed public
 *    files (/uv/, /baremux/, /epoxy/, /libcurl/, /v86/, /icons/…):
 *    NETWORK-FIRST with cache fallback, and every 200 is written
 *    back. Fresh builds therefore land exactly as before (nothing
 *    here can pin a stale index.html), while offline the last
 *    known copy is served. Exception (atomic-index1): index
 *    documents are written back only once their referenced build
 *    is fully cached, and offline a broken index falls back to
 *    the last-known-good one — see shellIndexPut below.
 *  - Requests with cache:"no-store"/"reload" (update polls in
 *    lib/swUpdate + lib/appUpdates, the background downloader):
 *    straight to network (with write-back), cache only as an
 *    offline fallback. Update detection can never be fooled by
 *    this cache.
 *  - Range requests are left to the network untouched (media
 *    streaming); cross-origin requests are left alone entirely
 *    (the real API apps fetch those themselves and show their own
 *    offline errors).
 *
 * The cache name is deliberately NOT versioned per build: hashed
 * asset names never collide across builds, and wiping the cache on
 * SW activation would destroy the offline capability the retained
 * assets provide. A generous entry cap is pruned on activate.
 * ------------------------------------------------------------------ */

const SHELL_CACHE = "webos-shell-v1";
const SHELL_CACHE_CAP = 1500;

function shellCachePut(request, response) {
  if (!response || response.status !== 200) return;
  const copy = response.clone();
  caches
    .open(SHELL_CACHE)
    .then((cache) => cache.put(request, copy))
    .catch(() => {
      /* quota / opaque — offline copy is best-effort */
    });
}

async function shellCacheMatch(request) {
  try {
    const cache = await caches.open(SHELL_CACHE);
    return await cache.match(request, { ignoreSearch: true });
  } catch {
    return undefined;
  }
}

/* ------------------------------------------------------------------ *
 * SPA-fallback poisoning guard (asset-5041, 2026-12-07).
 *
 * A content-hashed /assets/*.js file that has been deleted from the
 * deployment (aged out of the retained builds, or removed with a
 * leaked build) is answered by Pages with the SPA fallback: HTTP 200
 * text/html (the index document). Served to a module import, that
 * body is a SyntaxError — and worse, shellCachePut used to STORE the
 * HTML under the chunk URL, so the cache-first path replayed the
 * poison instantly on every later attempt, with no network traffic
 * and no chance for any retry to see a different answer (measured
 * 2026-12-07: old-version devices failing TikTok on a deleted pack
 * file kept the poisoned entry across sessions).
 *
 * Rules for /assets/*.js responses, applied after decryption (an
 * encrypted chunk decrypts to application/javascript, so a surviving
 * text/html type can only be the fallback):
 *  - a network answer of text/html is a missing asset: answer 504
 *    (a clean load failure the page-side retry / recovery machinery
 *    already understands) and never store it;
 *  - a cached text/html entry is poison: drop it and go to network;
 *  - on activate, sweep the shell cache and delete such entries, so
 *    a device that stored one under an older SW is cleaned by the
 *    SW update alone, before any page code runs.
 * ------------------------------------------------------------------ */

function isHtmlForJsAsset(pathname, response) {
  if (!pathname || !response) return false;
  pathname = localPath(pathname);
  if (!pathname.startsWith("/assets/") || !pathname.endsWith(".js")) return false;
  const type = (response.headers.get("content-type") || "").toLowerCase();
  return type.includes("text/html");
}

function assetUnavailableResponse() {
  return new Response("asset unavailable (removed from deployment)", {
    status: 504,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

async function dropPoisonedCacheEntry(request) {
  try {
    const cache = await caches.open(SHELL_CACHE);
    await cache.delete(request, { ignoreSearch: true });
  } catch {
    /* best effort */
  }
}

async function prunePoisonedAssetEntries() {
  try {
    const cache = await caches.open(SHELL_CACHE);
    const keys = await cache.keys();
    for (const key of keys) {
      let pathname = "";
      try {
        pathname = new URL(key.url).pathname;
      } catch {
        continue;
      }
      if (!localPath(pathname).startsWith("/assets/") || !pathname.endsWith(".js")) continue;
      const hit = await cache.match(key, { ignoreSearch: true });
      if (hit && isHtmlForJsAsset(pathname, hit)) {
        await cache.delete(key, { ignoreSearch: true });
      }
    }
  } catch {
    /* best effort — the read-path check still guards every hit */
  }
}

/* ------------------------------------------------------------------ *
 * Encrypted app chunks (main edition 2026-12-01 scope B; every
 * edition since 2026-12-03, encryption re-audit fix A6).
 *
 * Every deploy ships its non-shell JS chunks AES-256-GCM
 * encrypted (apps/web-os/scripts/encrypt-chunks.mjs), each edition
 * under its own chunk key: each file is
 * "WOSENC01" (8-byte magic) ‖ iv (12) ‖ ciphertext ‖ tag. The
 * decryption key never ships in the bundle — the relay hands it
 * out per edition (gate token on gated editions, proof of work on
 * the ungated ones), the page stores it and mirrors it
 * into the Cache API store below (lib/manifestFetch), and this SW
 * decrypts responses as they pass through, BEFORE they are stored
 * in the shell cache. The cache therefore only ever holds
 * plaintext, so the cache-first path, the atomic index landing,
 * the background download and the load-retry machinery all keep
 * working exactly as before; the encryption exists only on the
 * wire and at rest on the CDN.
 *
 * Per-build key rotation (2026-12-13, Wave 7): the chunk key
 * rotates every build, and the relay hands out TWO generations —
 * the current key and the previous build's — so chunks retained
 * from the previous build stay decryptable. New chunks ship as
 * "WOSENC03" ‖ genId (4) ‖ iv (12) ‖ ciphertext ‖ tag, where
 * genId is the generation identifier of the encrypting key (the
 * first 4 bytes of SHA-256 over the raw key bytes, computed by
 * both the encrypt script and the relay). This SW keeps both
 * generations in the key store below and picks the key whose id
 * matches the chunk's genId; WOSENC01/02 chunks carry no id and
 * are tried against the current key first, then the previous one.
 * The generation before last is dropped by the relay at the next
 * rotation, exactly when its chunks age out of the retained set.
 *
 * Safety: the transform triggers ONLY on the magic prefix. Every
 * edition's shell-closure files ship plaintext and pass through
 * untouched. When an encrypted
 * chunk arrives but no key is available yet (locked device, key
 * fetch still in flight), the SW answers 503 and stores nothing:
 * the page-side retry machinery treats it like any failed chunk
 * load and converges once the key lands.
 * ------------------------------------------------------------------ */

const CHUNK_ENC_MAGIC = "WOSENC01";
const CHUNK_ENC_MAGIC_V2 = "WOSENC02";
const CHUNK_ENC_MAGIC_V3 = "WOSENC03";
const CHUNK_KEY_CACHE = "webos-keys-v1";
const CHUNK_KEY_URL = self.location.origin + "/__webos_chunk_key";
const CHUNK_KEY_PREV_URL = self.location.origin + "/__webos_chunk_key_prev";

let chunkKeysPromise = null;

function chunkKeyReset() {
  chunkKeysPromise = null;
}

/** Load one generation's key from the key store: its CryptoKey
 *  plus its generation id (first 4 bytes of SHA-256 over the raw
 *  key bytes, hex — the same fingerprint the encrypt script
 *  stamps into WOSENC03 headers and the relay reports). */
async function loadChunkKeyEntry(url) {
  try {
    const cache = await caches.open(CHUNK_KEY_CACHE);
    const hit = await cache.match(url);
    if (!hit) return null;
    const b64 = (await hit.text()).trim();
    const bin = atob(b64);
    if (bin.length !== 32) return null;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const id = [...new Uint8Array(digest.slice(0, 4))]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const key = await crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, [
      "decrypt",
    ]);
    return { id, key };
  } catch {
    return null;
  }
}

/** Both generations the device currently holds, current first.
 *  Empty when no key has been mirrored yet. */
async function loadChunkKeys() {
  const [cur, prev] = await Promise.all([
    loadChunkKeyEntry(CHUNK_KEY_URL),
    loadChunkKeyEntry(CHUNK_KEY_PREV_URL),
  ]);
  const out = [];
  if (cur) out.push(cur);
  if (prev && (!cur || prev.id !== cur.id)) out.push(prev);
  return out;
}

function chunkKeys() {
  if (!chunkKeysPromise) chunkKeysPromise = loadChunkKeys();
  return chunkKeysPromise;
}

/** Wait briefly for keys that may still be on their way (the page
 *  fetches them from the relay right after gate unlock / the first
 *  manifest poll). Bounded so a genuinely locked device fails fast
 *  into the normal retry path. */
async function chunkKeysWait(maxMs) {
  const deadline = Date.now() + maxMs;
  for (;;) {
    const keys = await chunkKeys();
    if (keys.length > 0) return keys;
    if (Date.now() >= deadline) return [];
    chunkKeyReset();
    await new Promise((r) => setTimeout(r, 200));
  }
}

/**
 * Parse an encrypted chunk header. Returns null for plaintext;
 * otherwise { version, genId, ivOff, bodyOff } — version 1 is
 * WOSENC01 (plain plaintext), 2 is WOSENC02 (gzip), 3 is WOSENC03
 * (gzip + a 4-byte generation id right after the magic, so the
 * body starts 4 bytes later).
 */
function chunkEncInfo(buf) {
  if (buf.byteLength <= 8 + 12 + 16) return null;
  const head = new Uint8Array(buf, 0, 8);
  let v1 = true;
  let v2 = true;
  let v3 = true;
  for (let i = 0; i < 8; i++) {
    if (head[i] !== CHUNK_ENC_MAGIC.charCodeAt(i)) v1 = false;
    if (head[i] !== CHUNK_ENC_MAGIC_V2.charCodeAt(i)) v2 = false;
    if (head[i] !== CHUNK_ENC_MAGIC_V3.charCodeAt(i)) v3 = false;
  }
  if (v3) {
    if (buf.byteLength <= 8 + 4 + 12 + 16) return null;
    const gen = new Uint8Array(buf, 8, 4);
    const genId = [...gen].map((b) => b.toString(16).padStart(2, "0")).join("");
    return { version: 3, genId, ivOff: 12, bodyOff: 24 };
  }
  if (v2) return { version: 2, genId: null, ivOff: 8, bodyOff: 20 };
  if (v1) return { version: 1, genId: null, ivOff: 8, bodyOff: 20 };
  return null;
}

function startsWithChunkMagic(buf) {
  return chunkEncInfo(buf) !== null;
}

function isEncryptedChunkPath(pathname) {
  pathname = localPath(pathname);
  return pathname.startsWith("/assets/") && pathname.endsWith(".js");
}

/**
 * If `response` is an encrypted main-edition chunk, return a
 * decrypted plaintext response; if it is anything else, return it
 * untouched; if it is encrypted but cannot be decrypted (no key /
 * corrupt), return a 503 response the caller must not cache
 * (shellCachePut already stores 200s only).
 */
async function decryptChunkResponse(response) {
  if (!response || response.status !== 200) return response;
  let buf;
  try {
    buf = await response.clone().arrayBuffer();
  } catch {
    return response;
  }
  const info = chunkEncInfo(buf);
  if (!info) return response;
  // Key-arrival wait (2026-12-17, HAR-measured race): on a cold boot
  // the layout Main chunks can be requested ~2s in, while the chunk
  // key only lands after the manifest-key round trip (~5-7s). A 2s
  // wait answered 503 and stalled those chunks until the page-side
  // retry converged ~10s later. Wait up to 9s for the key instead:
  // encrypted chunks are only requested once the shell is up (the
  // shell closure itself is plaintext), so a genuinely keyless
  // device does not pay this on its boot path.
  const keys = await chunkKeysWait(9000);
  if (keys.length === 0) {
    return new Response("encrypted asset: key unavailable", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  // Key order: the generation the chunk names first (WOSENC03),
  // then the current key, then the previous one. Trying the other
  // generation after a GCM failure also covers a chunk whose
  // generation rotated between the relay's answer and this fetch.
  let ordered = keys;
  if (info.genId) {
    const match = keys.find((k) => k.id === info.genId);
    if (match) ordered = [match, ...keys.filter((k) => k !== match)];
  }
  let decryptedOk = null;
  for (const entry of ordered) {
    try {
      const decrypted = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: new Uint8Array(buf, info.ivOff, 12) },
        entry.key,
        new Uint8Array(buf, info.bodyOff),
      );
      let plain = decrypted;
      if (info.version >= 2) {
        // WOSENC02/03 plaintext is gzip-compressed; inflate it.
        const ds = new DecompressionStream("gzip");
        plain = await new Response(
          new Blob([decrypted]).stream().pipeThrough(ds),
        ).arrayBuffer();
      }
      decryptedOk = plain;
      break;
    } catch {
      /* try the next generation */
    }
  }
  if (decryptedOk) {
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("content-encoding");
    headers.set("content-type", "application/javascript; charset=utf-8");
    return new Response(decryptedOk, { status: 200, headers });
  }
  {
    // No held generation matches this ciphertext: the device is
    // holding stale/wrong chunk keys. That state is otherwise
    // permanent — the stored keys are length-valid, so every "has
    // key" check passes and no code path ever re-fetches them,
    // while every not-yet-cached encrypted chunk fails here
    // (measured 2026-12-01: an existing device ended up unable to
    // open almost any app). Drop the mirrored keys and tell the
    // page to re-fetch them from the relay (lib/manifestFetch
    // listens for this and overwrites its stored copies), so the
    // device self-heals on the next chunk load.
    try {
      const cache = await caches.open(CHUNK_KEY_CACHE);
      await cache.delete(CHUNK_KEY_URL);
      await cache.delete(CHUNK_KEY_PREV_URL);
    } catch {
      /* best effort */
    }
    chunkKeyReset();
    try {
      const wins = await self.clients.matchAll({ includeUncontrolled: true });
      for (const c of wins) {
        try {
          c.postMessage({ type: "webos:chunk-key-invalid" });
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* best effort */
    }
    return new Response("encrypted asset: decrypt failed", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
}

/* ------------------------------------------------------------------ *
 * Atomic index landing + last-known-good (atomic-index1, 2026-11-26).
 *
 * Measured failure (web-os-download-corruption-20261126.md): the
 * shell cache is shared across builds, and an index.html response
 * used to be written back the moment it passed through — including
 * the background downloader's FIRST step. A new index therefore
 * "landed" while its main bundle was still missing; reopening the
 * OS in that window overwrote the `/` entry with the same new index,
 * and offline the boot then 504'd on the bundle: a white screen
 * with no possible recovery (the recovery code itself lives in the
 * missing bundle).
 *
 * Defences installed here (the downloader itself now also fetches
 * the index last — lib/bgDownload.ts):
 *  - An index document is written back ONLY once every asset it
 *    references (assets/*.js / *.css in the HTML) is present in the
 *    cache. If the referenced bundle is missing, the SW tries to
 *    fetch it first; if that fails too, the write-back is SKIPPED
 *    and the previous (complete) index stays in place.
 *  - Every index that passes the guard is also kept under a
 *    separate LKG key. Offline, a cached index whose referenced
 *    assets are missing is never served when an LKG exists — the
 *    LKG is served instead, so even a cache poisoned by an older
 *    build of this SW (or any future variant of the bug) still
 *    boots the last known good build.
 * ------------------------------------------------------------------ */

const LKG_INDEX_KEY = "/__lkg_index";

/** Asset paths ("/assets/…") an index document references. */
function indexAssetRefs(html) {
  const refs = new Set();
  const re = /assets\/[\w.()\-]+\.(?:js|css)/g;
  let m;
  while ((m = re.exec(html)) !== null) refs.add(swBase("/" + m[0]));
  return [...refs];
}

async function cacheHasPath(pathname) {
  try {
    const cache = await caches.open(SHELL_CACHE);
    const hit = await cache.match(new Request(self.location.origin + swBase(pathname)), {
      ignoreSearch: true,
    });
    return !!hit;
  } catch {
    return false;
  }
}

/**
 * Guarded write-back for an index document. Stores `response` under
 * `request` (and as the LKG) only when the build it points at is
 * completely cached; otherwise stores nothing.
 */
async function shellIndexPut(request, response) {
  try {
    const html = await response.clone().text();
    const refs = indexAssetRefs(html);
    for (const ref of refs) {
      if (await cacheHasPath(ref)) continue;
      // The pair is incomplete: try to complete it before landing.
      try {
        let res = await fetch(ref);
        if (res && res.status === 200 && isEncryptedChunkPath(ref)) {
          res = await decryptChunkResponse(res);
        }
        if (res && res.status === 200) {
          const cache = await caches.open(SHELL_CACHE);
          await cache.put(new Request(self.location.origin + swBase(ref)), res);
        }
      } catch {
        /* still missing — the guard below keeps the old index */
      }
      if (!(await cacheHasPath(ref))) return;
    }
    const cache = await caches.open(SHELL_CACHE);
    await cache.put(request, response.clone());
    await cache.put(
      new Request(self.location.origin + swBase(LKG_INDEX_KEY)),
      response.clone(),
    );
  } catch {
    /* guarded write-back is best-effort; the old index stays */
  }
}

/** True when this cached index points at assets that are not cached. */
async function indexResponseUnsafe(response) {
  try {
    const html = await response.clone().text();
    for (const ref of indexAssetRefs(html)) {
      if (!(await cacheHasPath(ref))) return true;
    }
  } catch {
    /* unparseable — treat as safe rather than blocking a boot */
  }
  return false;
}

async function lkgIndexResponse() {
  return shellCacheMatch(new Request(self.location.origin + swBase(LKG_INDEX_KEY)));
}

/** Synchronous eligibility check (the fetch handler must decide
 *  whether to respondWith before any await). */
function offlineCacheEligible(request) {
  if (request.method !== "GET") return false;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return false;
  }
  if (url.origin !== self.location.origin) return false;
  const lp = localPath(url.pathname);
  if (lp === "/sw.js") return false;
  if (lp.startsWith("/service/")) return false;
  if (request.headers.has("range")) return false;
  return true;
}

async function handleOfflineCache(event) {
  const request = event.request;
  const url = new URL(request.url);
  const bypass = request.cache === "no-store" || request.cache === "reload";
  const isNavigation = request.mode === "navigate";
  const reqPath = localPath(url.pathname);
  const isHashedAsset = reqPath.startsWith("/assets/");
  // Anything that can carry the shell's index document: navigations
  // (the Pages SPA fallback answers every route with the index) and
  // direct fetches of / or /index.html (the background downloader's
  // landing step, update polls).
  const isIndexDoc =
    isNavigation || reqPath === "/" || reqPath === "/index.html";

  if (!bypass && isHashedAsset) {
    const hit = await shellCacheMatch(request);
    if (hit) {
      // asset-5041: a cached text/html body under a .js URL is the
      // SPA fallback stored by an older SW — poison, never a hit.
      if (isHtmlForJsAsset(url.pathname, hit)) {
        await dropPoisonedCacheEntry(request);
      } else {
        return hit;
      }
    }
    try {
      let res = await fetch(request);
      if (isEncryptedChunkPath(url.pathname)) {
        res = await decryptChunkResponse(res);
      }
      // asset-5041: the SPA fallback for a deleted chunk must fail
      // clean (504) and must never enter the cache.
      if (isHtmlForJsAsset(url.pathname, res)) return assetUnavailableResponse();
      shellCachePut(request, res);
      return res;
    } catch {
      return new Response("offline: asset not cached", {
        status: 504,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
  }

  // Network-first (navigations, manifest, public files, bypass polls).
  try {
    let res = await fetch(request);
    if (isHashedAsset && isEncryptedChunkPath(url.pathname)) {
      res = await decryptChunkResponse(res);
    }
    if (isHashedAsset && isHtmlForJsAsset(url.pathname, res)) {
      return assetUnavailableResponse();
    }
    if (isIndexDoc && res.status === 200) {
      // atomic-index1: an index lands only together with its build.
      await shellIndexPut(request, res);
    } else {
      shellCachePut(request, res);
    }
    return res;
  } catch (err) {
    const hit = await shellCacheMatch(request);
    if (hit) {
      if (isIndexDoc && (await indexResponseUnsafe(hit))) {
        // Poisoned entry (its bundle never landed): boot the LKG.
        const lkg = await lkgIndexResponse();
        if (lkg) return lkg;
      }
      return hit;
    }
    if (isNavigation) {
      const root =
        (await shellCacheMatch(new Request(self.location.origin + swBase("/")))) ||
        (await shellCacheMatch(new Request(self.location.origin + swBase("/index.html"))));
      if (root) {
        if (await indexResponseUnsafe(root)) {
          const lkg = await lkgIndexResponse();
          if (lkg) return lkg;
        }
        return root;
      }
    }
    throw err;
  }
}

// Let the page (or a test) inspect what is in flight right now, and
// let the background-download flow ask which files of a build are
// still missing from the offline cache.
self.addEventListener("message", (event) => {
  if (!event.data) return;
  if (event.data.type === "webos-sw:mapdebug") {
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage({
        type: "webos-sw:mapdebug",
        docs: [...importMapByDoc.entries()].map(([url, entries]) => ({
          url,
          keys: [...entries.keys()],
        })),
        moduleLinks: importMapDocOfModule.size,
        counters: self.__mapCounters || {},
      });
    }
    return;
  }
  if (event.data.type === "webos-sw:pending") {
    const now = Date.now();
    const list = [...pendingRequests.values()].map((e) => ({
      url: displayUrl(e.url),
      method: e.method,
      destination: e.destination,
      phase: e.phase,
      ageMs: now - e.startedAt,
    }));
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage({ type: "webos-sw:pending", requests: list });
    }
    return;
  }
  if (event.data.type === "webos:chunk-key" && typeof event.data.key === "string") {
    // lib/manifestFetch mirrors the edition's chunk keys here
    // (it also writes the Cache API store directly; both paths
    // store the same values). Persist them and drop the in-memory
    // keys so the next encrypted chunk uses the fresh values.
    // `prevKey` carries the previous generation (2026-12-13 key
    // rotation): a string stores it, an explicit null clears it,
    // and an absent field (older page builds) leaves it untouched.
    const keyB64 = event.data.key;
    const hasPrev = "prevKey" in event.data;
    const prevB64 = typeof event.data.prevKey === "string" ? event.data.prevKey : null;
    event.waitUntil(
      (async () => {
        try {
          const cache = await caches.open(CHUNK_KEY_CACHE);
          await cache.put(
            new Request(CHUNK_KEY_URL),
            new Response(keyB64, {
              headers: { "content-type": "text/plain" },
            }),
          );
          if (hasPrev) {
            if (prevB64) {
              await cache.put(
                new Request(CHUNK_KEY_PREV_URL),
                new Response(prevB64, {
                  headers: { "content-type": "text/plain" },
                }),
              );
            } else {
              await cache.delete(CHUNK_KEY_PREV_URL);
            }
          }
        } catch {
          /* best effort — the page also writes the store itself */
        }
        chunkKeyReset();
        // reland-index1 (2026-12-19): with the keys now in the
        // store, the current build's encrypted assets can finally
        // be decrypted, so retry landing the served index through
        // the guard. Navigation-time landing runs BEFORE the page
        // mirrors the keys and silently skips whenever the new
        // build's assets cannot be completed yet; without this
        // retry the cached index (and the LKG copied from it)
        // could lag several builds behind the served one, and an
        // offline boot then ran a stale build — old splash, old
        // lock screen (field chain 2026-12-19). Guarded and
        // best-effort: if the build still cannot be completed,
        // the previous index stays.
        try {
          const res = await fetch(
            new Request(self.location.origin + swBase("/"), { cache: "no-store" }),
          );
          if (res && res.status === 200) {
            await shellIndexPut(
              new Request(self.location.origin + swBase("/")),
              res,
            );
          }
        } catch {
          /* offline — the next navigation lands it instead */
        }
      })(),
    );
    return;
  }
  if (event.data.type === "webos:cache-evict" && Array.isArray(event.data.urls)) {
    // load-retry1 (2026-11-30): the page-side managed loader
    // (lib/loadRetry) asks for a chunk that just failed to load to be
    // dropped from the shell cache before it retries the import, so
    // a stored copy can never be served twice to a retry. (The 504
    // "offline: asset not cached" answer itself is never stored —
    // shellCachePut keeps 200s only — so this covers the rarer case
    // of a poisoned/stale 200 under the failed URL.) Best effort:
    // the reply is sent either way so the loader never waits on it.
    const port = event.ports && event.ports[0];
    event.waitUntil(
      (async () => {
        try {
          const cache = await caches.open(SHELL_CACHE);
          for (const u of event.data.urls) {
            try {
              await cache.delete(u);
            } catch {
              /* ignore */
            }
            try {
              await cache.delete(u, { ignoreSearch: true });
            } catch {
              /* ignore */
            }
          }
        } catch {
          /* cache unavailable — nothing to evict */
        }
        try {
          if (port) port.postMessage({ type: "webos:cache-evict", done: true });
        } catch {
          /* port closed */
        }
      })(),
    );
    return;
  }
  if (event.data.type === "webos:cache-check" && Array.isArray(event.data.urls)) {
    const port = event.ports && event.ports[0];
    if (!port) return;
    event.waitUntil(
      (async () => {
        const missing = [];
        try {
          const cache = await caches.open(SHELL_CACHE);
          for (const rel of event.data.urls) {
            const abs = new URL(swBase("/" + String(rel).replace(/^\//, "")), self.location.origin).href;
            let hit = await cache.match(abs, { ignoreSearch: true });
            if (!hit && rel === "index.html") {
              // The index document is stored under "/" (the
              // canonical fetch) and the LKG key, never under
              // "/index.html" — without this alias the completeness
              // check reported it missing forever and the page-side
              // gap repair re-downloaded the whole build on every
              // session (field report 2026-12-18).
              hit =
                (await cache.match(self.location.origin + swBase("/"), { ignoreSearch: true })) ||
                (await cache.match(self.location.origin + swBase(LKG_INDEX_KEY), { ignoreSearch: true }));
            }
            if (!hit) missing.push(rel);
          }
        } catch {
          /* cache unavailable — report everything missing */
          missing.push(...event.data.urls);
        }
        try {
          port.postMessage({ type: "webos:cache-check", missing });
        } catch {
          /* port closed */
        }
      })(),
    );
  }
});

// Take over immediately on update instead of waiting for old clients to
// close. A lingering old SW (whose Bare-Mux SharedWorker may already be
// gone) serving fetches in parallel with a freshly-initialised page is how
// "there are no bare clients" shows up right after a deploy; claiming the
// clients also makes the new SW control the current page at once.
self.addEventListener("install", (event) => {
  self.skipWaiting();
  // Best-effort: land the shell entry from the very first install
  // so a later offline reload can boot. This goes through the same
  // guarded landing as navigations (atomic-index1): the fetched
  // HTML is server-consistent, but the ASSETS it references are not
  // in the cache yet — and encrypted ones cannot be decrypted until
  // the chunk keys reach this SW — so an unguarded copy could
  // replace a complete LKG with an index whose build cannot boot
  // offline (field chain 2026-12-19: offline boot fell back to a
  // stale/unbootable index and an old build's splash + lock screen
  // surfaced). When the guard declines, the previous index + LKG
  // stay untouched; the chunk-key handler re-lands the index once
  // the keys arrive (reland-index1 below).
  event.waitUntil(
    (async () => {
      try {
        const res = await fetch(swBase("/"));
        if (res && res.status === 200) {
          await shellIndexPut(
            new Request(self.location.origin + swBase("/")),
            res,
          );
        }
      } catch {
        /* offline install — runtime caching will fill in later */
      }
      // PWA shell extras (2026-12-28): pre-cache the manifest and
      // icons so the installed app still has its identity offline.
      // Best-effort and limited to same-origin static paths — the
      // /service/ proxy traffic is untouched.
      try {
        const cache = await caches.open(SHELL_CACHE);
        for (const p of ["/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"]) {
          const req = new Request(self.location.origin + swBase(p));
          if (await cache.match(req, { ignoreSearch: true })) continue;
          const r = await fetch(req);
          if (r && r.status === 200) await cache.put(req, r.clone());
        }
      } catch {
        /* offline install or quota — runtime caching fills in later */
      }
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Re-seed the shell root + LKG (offline-boot fix, 2026-11-27 —
      // diag §7-2). Install does this once, but a cache that loses
      // entries later (browser eviction under storage pressure)
      // never regained them: activate now restores a missing `/`
      // from the network while online, and re-seeds a missing LKG
      // from a root whose build is completely cached.
      try {
        const cache = await caches.open(SHELL_CACHE);
        const rootReq = new Request(self.location.origin + swBase("/"));
        let root = await cache.match(rootReq, { ignoreSearch: true });
        if (!root) {
          try {
            const res = await fetch(swBase("/"));
            if (res && res.status === 200) {
              await cache.put(rootReq, res.clone());
              root = res;
            }
          } catch {
            /* offline activate — nothing to seed from */
          }
        }
        if (root && !(await indexResponseUnsafe(root))) {
          const lkgReq = new Request(self.location.origin + swBase(LKG_INDEX_KEY));
          if (!(await cache.match(lkgReq, { ignoreSearch: true }))) {
            await cache.put(lkgReq, root.clone());
          }
        }
      } catch {
        /* ignore */
      }
      // asset-5041: sweep out SPA-fallback bodies stored under .js
      // asset URLs by older SW versions, so a poisoned device is
      // cleaned by the SW update alone.
      await prunePoisonedAssetEntries();
      // Prune the offline cache to its cap (insertion order = oldest
      // first). The cache itself is never wiped on activation: it is
      // the offline capability, shared across SW versions.
      // Offline-boot fix §7-3: boot-critical entries are never
      // pruned — the shell roots, the LKG, and the assets the LKG
      // index references (the last-known-good build). Pruning those
      // is one of the ways a device silently loses offline boot.
      try {
        const cache = await caches.open(SHELL_CACHE);
        const keys = await cache.keys();
        if (keys.length > SHELL_CACHE_CAP) {
          const protect = new Set();
          const addProtect = (p) =>
            protect.add(self.location.origin + swBase(p));
          addProtect("/");
          addProtect("/index.html");
          addProtect(LKG_INDEX_KEY);
          try {
            const lkg = await cache.match(
              new Request(self.location.origin + swBase(LKG_INDEX_KEY)),
              { ignoreSearch: true },
            );
            if (lkg) {
              for (const ref of indexAssetRefs(await lkg.clone().text())) {
                addProtect(ref);
              }
            }
            const rootRes = await cache.match(
              new Request(self.location.origin + swBase("/")),
              { ignoreSearch: true },
            );
            if (rootRes) {
              for (const ref of indexAssetRefs(await rootRes.clone().text())) {
                addProtect(ref);
              }
            }
          } catch {
            /* protection is best-effort; the roots above still hold */
          }
          let excess = keys.length - SHELL_CACHE_CAP;
          for (const key of keys) {
            if (excess <= 0) break;
            if (protect.has(key.url)) continue;
            if (await cache.delete(key)) excess--;
          }
        }
      } catch {
        /* ignore */
      }
      await self.clients.claim();
      // Empty-cache detection (diag §7-2): if the shell cache is
      // (near-)empty even after the re-seed — eviction while
      // offline, a wiped profile — tell the pages so the update
      // prompt can run its cache-gap check and repair while online.
      try {
        const cache = await caches.open(SHELL_CACHE);
        const keys = await cache.keys();
        const hasRoot = keys.some((k) => {
          try {
            return localPath(new URL(k.url).pathname) === "/";
          } catch {
            return false;
          }
        });
        if (!hasRoot || keys.length < 3) {
          const clients = await self.clients.matchAll({ type: "window" });
          for (const c of clients) {
            try {
              c.postMessage({ type: "webos:cache-empty" });
            } catch {
              /* client gone */
            }
          }
        }
      } catch {
        /* ignore */
      }
    })(),
  );
});

/* ------------------------------------------------------------------ *
 * Origin isolation (origin-isolation1, 2026-11-27).
 *
 * This same sw.js is deployed to two kinds of origins:
 *  - the Web OS shell origins, registered as "/sw.js" — UV routing
 *    is DISABLED there. Proxied pages must never be served from the
 *    shell origin again (that same-origin serving was what let a
 *    proxied page read the shell's storage/DOM). Only the offline
 *    shell cache below runs.
 *  - the dedicated proxy origin (md6txy9qhkk6ygsna74zkik6s.pages.dev), where the
 *    proxy host page registers "/sw.js?proxy=1" — UV routing is
 *    enabled and this worker serves /service/ traffic exactly as
 *    before, now confined to the sacrificial proxy origin.
 * ------------------------------------------------------------------ */
const UV_ENABLED = self.location.search.includes("proxy=1");

/* ------------------------------------------------------------------ *
 * Proxied media cache (media-cache1, 2026-12-11).
 *
 * Why: a proxied page that preloads hundreds of small static files
 * before it becomes usable — the uwaki interrogation game fetches
 * 387 voice clips (≈17 MB, six at a time) before its start button
 * enables — pays the proxy's per-request latency on every single
 * file, on every visit, because the page itself keeps the bytes
 * only in memory. Through any of the proxy legs that stretches a
 * ~1-minute direct load past ten minutes (user report: the button
 * 「押せない」). Media/model/font payloads are effectively
 * immutable content files, so the proxy origin keeps them in a
 * Cache Storage bucket keyed by the proxied URL: a repeat visit
 * (or the same asset in another app — the cache lives on the
 * shared proxy origin) is served locally and only the files never
 * fetched before still cross the proxy. Scripts, styles, documents
 * and data are NOT cached here — only the extensions below, only
 * plain GETs without a Range header, only 200 responses with a
 * media-ish content type and a bounded size.
 * ------------------------------------------------------------------ */
const MEDIA_CACHE = "webos-media-v1";
const MEDIA_CACHE_MAX_BYTES = 64 * 1024 * 1024;
const MEDIA_CACHE_MAX_ENTRIES = 512;

/** Bound the media cache's growth (media-prune1): keys() comes
 * back in insertion order, so after a store, delete everything
 * beyond the newest MEDIA_CACHE_MAX_ENTRIES. Without a cap the
 * cache grew without limit, and the resulting storage pressure
 * could get the offline SHELL cache evicted by the browser. */
async function pruneMediaCache(cache) {
  try {
    const keys = await cache.keys();
    const excess = keys.length - MEDIA_CACHE_MAX_ENTRIES;
    for (let i = 0; i < excess; i++) {
      await cache.delete(keys[i]);
    }
  } catch {
    /* pruning is best-effort */
  }
}
const MEDIA_EXT_RE = /\.(mp3|ogg|oga|wav|m4a|aac|glb|bin|woff2|woff|ttf|otf)$/i;

function mediaCacheEligible(request) {
  if (request.method !== "GET") return false;
  if (request.headers.has("range")) return false;
  try {
    const real = displayUrl(request.url);
    return MEDIA_EXT_RE.test(new URL(real).pathname);
  } catch {
    return false;
  }
}

async function handleMediaCache(event) {
  const cache = await caches.open(MEDIA_CACHE);
  const hit = await cache.match(event.request, { ignoreVary: true });
  if (hit) return hit;
  const response = await guardedFetch(event);
  try {
    const type = (response.headers.get("content-type") || "").toLowerCase();
    const len = Number(response.headers.get("content-length") || 0);
    const typeOk =
      type.startsWith("audio/") ||
      type.startsWith("font/") ||
      type.startsWith("model/") ||
      type.includes("octet-stream") ||
      type.includes("gltf");
    if (
      response.status === 200 &&
      typeOk &&
      (!len || len <= MEDIA_CACHE_MAX_BYTES)
    ) {
      event.waitUntil(
        cache
          .put(event.request, response.clone())
          .then(() => pruneMediaCache(cache))
          .catch(() => {
            /* quota / opaque — caching is best-effort */
          }),
      );
    }
  } catch {
    /* caching must never break the response itself */
  }
  return response;
}

/* ------------------------------------------------------------------ *
 * Import map repair (importmap-fix1, 2026-12-11).
 *
 * Measured root cause of the uwaki interrogation game never
 * starting (the user's 「押せない」): Ultraviolet has no import
 * map support at all. A page that loads modules through an import
 * map (the standard three.js pattern:
 *   { "imports": { "three": "./lib/three/build/three.module.js",
 *                  "three/addons/": "./lib/three/examples/jsm/" } })
 * gets its bare specifiers resolved by the browser against the
 * PROXIED document URL, whose path is /service/<one encoded
 * segment>. Resolution produces a literal path under /service/
 * ("…/service/lib/three/build/three.module.js"); UV decodes that
 * literal as if it were an encoded target and the module 404s, so
 * the importing module never executes — no exception, no pending
 * request, the game's loader just creeps and stops (verified live
 * via CDP: 57 resources loaded, zero pending, three module 404s).
 *
 * Repair, in two halves:
 *  1. HTML (maybeRepairImportMap): rewrite each bare-specifier
 *     entry of every import map in the document. An exact entry
 *     becomes the full proxied URL of its resolved target. A
 *     prefix entry (key ends "/") becomes
 *     <prefix>@map/<base64url of the resolved prefix URL>/ — the
 *     browser appends the imported suffix after that segment.
 *     Relative keys/values are left exactly as served (the
 *     existing relative handling already lands them correctly).
 *  2. mapRescueEvent answers /service/@map/<b64>/<suffix> in the
 *     fetch listener: the real target is the b64-decoded base
 *     with the suffix resolved against it, re-encoded and served
 *     through the normal guarded fetch.
 *
 * Companion repairs for module bodies:
 *  - A "../" specifier in a served module resolves against the
 *    module's proxied URL and loses the encoded segment
 *    (GLTFLoader's '../utils/BufferGeometryUtils.js' landed on
 *    /utils/… and failed). Rewrite "../" import/export/
 *    dynamic-import specifiers in JS responses to the full
 *    proxied URL of the target resolved against the module's
 *    real URL. "./" specifiers are untouched (the root-relative
 *    rescue already lands them correctly).
 *  - Static module graphs do NOT consult the repaired import
 *    map (verified live: a dynamic import('three') from the
 *    document resolved through the repaired map, while main.js's
 *    static imports still produced the bogus targets —
 *    Ultraviolet's module handling resolves bare specifiers
 *    itself). So bare specifiers are ALSO rewritten directly in
 *    served module bodies, using the owning document's map,
 *    which the SW records when the document is served and finds
 *    again through the referrer chain (see the registry below).
 * ------------------------------------------------------------------ */
const MAP_MARKER = "@map/";
const IMPORTMAP_JS_MAX_BYTES = 2 * 1024 * 1024;

function b64urlEncodeText(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecodeText(b64) {
  const bin = atob(b64.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function isBareSpecifier(key) {
  return (
    key.length > 0 &&
    !key.startsWith(".") &&
    !key.startsWith("/") &&
    !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(key)
  );
}

/* Registry for the module-side repair below: static module
 * graphs turned out NOT to consult the (repaired) import map —
 * Ultraviolet's own module handling resolves bare specifiers
 * itself and produces the bogus targets — so the SW also rewrites
 * bare specifiers directly in served module bodies, using the
 * map of the document that owns the graph. The map is recorded
 * when a document is served; the owning document of a module is
 * found through the referrer chain (document → entry module →
 * imported module …), propagated as modules are served. */
const importMapByDoc = new Map(); // document real URL -> Map(bare key -> resolved real URL)
const importMapDocOfModule = new Map(); // module real URL -> document real URL
/* Real URLs of modules that were themselves served through the
 * relative rescue (see relativeSpecifierRescueEvent below), keyed by
 * their plain rest ("se.js"). A rescued module's own dynamic imports
 * resolve against its PLAIN proxied URL (the client loader sees
 * /service/se.js as the module URL), so the next hop's referrer is
 * another plain rest; this map recovers the real base for chains of
 * any depth (voice.js → se.js → amb.js …). Last write wins; plain
 * names are only unique per directory in practice, which matches how
 * the loader produces them. Declared up here (it used to sit by its
 * consumer) so the persistence mirror below can include it. */
const plainModuleRealUrl = new Map(); // plain rest -> real URL

/* Persistence for the two maps above (review 2026-12-13): they used
 * to live only in this worker's memory, so when the browser put the
 * SW to sleep mid-session the repair knowledge vanished and module
 * graphs served before the nap lost their bare-specifier rewriting.
 * The state is small (<= 32 documents / <= 256 module links), so it
 * is mirrored as one JSON document in a dedicated cache and restored
 * when the maps are empty. Writes start immediately and coalesce
 * (see persistImportMapsSoon); the restore is
 * kicked off at script evaluation so it races ahead of the first
 * fetch, and the async repair path awaits it explicitly. */
const IMPORTMAP_CACHE = "webos-importmap-v1";
const IMPORTMAP_KEY = self.location.origin + swBase("/__webos_importmap_state.json");
let importMapRestoreP = null;
let importMapRestoreDone = false;
let importMapPersistP = null;
let importMapPersistDirty = false;

function restoreImportMaps() {
  if (!importMapRestoreP) {
    importMapRestoreP = (async () => {
      try {
        if (importMapByDoc.size > 0) return;
        const cache = await caches.open(IMPORTMAP_CACHE);
        const res = await cache.match(IMPORTMAP_KEY);
        if (!res) return;
        const state = await res.json();
        if (importMapByDoc.size > 0) return; // repopulated meanwhile
        for (const [docUrl, pairs] of state.docs || []) {
          if (Array.isArray(pairs)) importMapByDoc.set(docUrl, new Map(pairs));
        }
        for (const [modUrl, docUrl] of state.modDoc || []) {
          importMapDocOfModule.set(modUrl, docUrl);
        }
        for (const [rest, realUrl] of state.plain || []) {
          plainModuleRealUrl.set(rest, realUrl);
        }
        trimAssoc(importMapByDoc, 32);
        trimAssoc(importMapDocOfModule, 256);
        trimAssoc(plainModuleRealUrl, 128);
      } catch {
        /* a missing/corrupt mirror just means a cold start */
      } finally {
        importMapRestoreDone = true;
      }
    })();
  }
  return importMapRestoreP;
}

/* Writes start immediately (no timer debounce — a sleeping SW could
 * be killed before a timer fires) and coalesce: a change that lands
 * while a write is in flight just marks the state dirty and the
 * completion handler writes once more. The fetch handler keeps the
 * worker alive for the in-flight write via event.waitUntil
 * (review #7). plainModuleRealUrl is part of the mirrored state. */
function persistImportMapsSoon() {
  if (importMapPersistP) {
    importMapPersistDirty = true;
    return;
  }
  importMapPersistP = (async () => {
    try {
      const state = {
        docs: [...importMapByDoc.entries()].map(([u, m]) => [u, [...m.entries()]]),
        modDoc: [...importMapDocOfModule.entries()],
        plain: [...plainModuleRealUrl.entries()],
      };
      const cache = await caches.open(IMPORTMAP_CACHE);
      await cache.put(
        IMPORTMAP_KEY,
        new Response(JSON.stringify(state), {
          headers: { "content-type": "application/json" },
        }),
      );
    } catch {
      /* persistence is best-effort */
    }
    importMapPersistP = null;
    if (importMapPersistDirty) {
      importMapPersistDirty = false;
      persistImportMapsSoon();
    }
  })();
}

restoreImportMaps();

function trimAssoc(map, cap) {
  while (map.size > cap) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

function rememberImportMap(docUrl, entries) {
  if (!entries || entries.size === 0) return;
  importMapByDoc.set(docUrl, entries);
  trimAssoc(importMapByDoc, 32);
  persistImportMapsSoon();
}

function importMapForRequest(request, moduleRealUrl) {
  try {
    const ref = request.referrer ? displayUrl(request.referrer) : "";
    if (!ref) return null;
    let docUrl = null;
    if (importMapByDoc.has(ref)) docUrl = ref;
    else if (importMapDocOfModule.has(ref)) docUrl = importMapDocOfModule.get(ref);
    if (!docUrl) return null;
    importMapDocOfModule.set(moduleRealUrl, docUrl);
    trimAssoc(importMapDocOfModule, 256);
    persistImportMapsSoon();
    return importMapByDoc.get(docUrl) || null;
  } catch {
    return null;
  }
}

function rewriteImportMapJson(jsonText, documentUrl, cfg, entries) {
  let map;
  try {
    map = JSON.parse(jsonText);
  } catch {
    return null;
  }
  if (!map || typeof map !== "object") return null;
  const rewriteScope = (scope) => {
    if (!scope || typeof scope !== "object") return false;
    let changed = false;
    for (const [key, value] of Object.entries(scope)) {
      if (typeof value !== "string" || !isBareSpecifier(key)) continue;
      let resolved;
      try {
        resolved = new URL(value, documentUrl).href;
      } catch {
        continue;
      }
      if (key.endsWith("/")) {
        if (!resolved.endsWith("/")) resolved += "/";
        scope[key] = cfg.prefix + MAP_MARKER + b64urlEncodeText(resolved) + "/";
      } else {
        scope[key] = self.location.origin + cfg.prefix + cfg.encodeUrl(resolved);
      }
      if (entries) entries.set(key, resolved);
      changed = true;
    }
    return changed;
  };
  let changed = rewriteScope(map.imports);
  if (map.scopes && typeof map.scopes === "object") {
    for (const scope of Object.values(map.scopes)) {
      if (rewriteScope(scope)) changed = true;
    }
  }
  return changed ? JSON.stringify(map) : null;
}

function repairImportMapsInHtml(html, documentUrl, cfg, entries) {
  return html.replace(
    /(<script\b[^>]*\btype\s*=\s*["']importmap["'][^>]*>)([\s\S]*?)(<\/script>)/gi,
    (whole, open, body, close) => {
      const rewritten = rewriteImportMapJson(body, documentUrl, cfg, entries);
      return rewritten === null ? whole : open + rewritten + close;
    },
  );
}

function repairParentImportsInJs(text, moduleUrl, cfg) {
  const proxied = (spec) => {
    try {
      const resolved = new URL(spec, moduleUrl).href;
      return self.location.origin + cfg.prefix + cfg.encodeUrl(resolved);
    } catch {
      return null;
    }
  };
  const swap = (match, pre, spec, post) => {
    const p = proxied(spec);
    return p ? pre + p + post : match;
  };
  return text
    .replace(/(\bfrom\s*["'])(\.\.\/[^"']*)(["'])/g, swap)
    .replace(/(\bimport\s*["'])(\.\.\/[^"']*)(["'])/g, swap)
    .replace(/(\bimport\s*\(\s*["'])(\.\.\/[^"']*)(["'])/g, swap);
}

function rewriteBareSpecifiersInJs(text, entries, cfg) {
  if (!entries || entries.size === 0) return text;
  const resolveBare = (spec) => {
    try {
      if (entries.has(spec)) {
        return self.location.origin + cfg.prefix + cfg.encodeUrl(entries.get(spec));
      }
      let best = null;
      for (const key of entries.keys()) {
        if (key.endsWith("/") && spec.startsWith(key) && (!best || key.length > best.length)) {
          best = key;
        }
      }
      if (best) {
        const resolved = entries.get(best) + spec.slice(best.length);
        return self.location.origin + cfg.prefix + cfg.encodeUrl(resolved);
      }
    } catch {
      /* fall through */
    }
    return null;
  };
  const swap = (match, pre, spec, post) => {
    if (!isBareSpecifier(spec)) return match;
    const p = resolveBare(spec);
    return p ? pre + p + post : match;
  };
  return text
    .replace(/(\bfrom\s*["'])([^"']+)(["'])/g, swap)
    .replace(/(\bimport\s*["'])([^"']+)(["'])/g, swap)
    .replace(/(\bimport\s*\(\s*["'])([^"']+)(["'])/g, swap);
}

/* Streaming import-map repair (perf-client1, 2026-12-30).
 *
 * maybeRepairImportMap used to run response.clone().text() on EVERY
 * HTML/JS response up to 2 MB before even checking for an import
 * map. Reading the clone to the end makes the tee buffer the whole
 * body for the untouched branch anyway, so every script and every
 * navigation paid a full buffer + UTF-8 decode + regex scan for a
 * repair that almost never applies.
 *
 * Both halves now repair as a stream (same latin1 byte-mapping +
 * holdback technique as makeLabelRepairStream above):
 *  - JS: bytes pass through untouched unless a "../" specifier (or,
 *    for a document with a registered import map, a bare specifier
 *    the map knows) actually appears. Matches crossing a chunk
 *    boundary are deferred whole with a 1 KB holdback tail.
 *  - HTML: the document streams through until a
 *    <script ... type="importmap" ...> tag appears; only that map's
 *    body (up to its </script>) is buffered, then rewritten.
 * A document/module without an import map is never buffered. */
const IMPORTMAP_JS_HOLDBACK = 1024;
const PARENT_IMPORT_PATTERNS = [
  /(\bfrom\s*["'])(\.\.\/[^"']*)(["'])/g,
  /(\bimport\s*["'])(\.\.\/[^"']*)(["'])/g,
  /(\bimport\s*\(\s*["'])(\.\.\/[^"']*)(["'])/g,
];
const BARE_IMPORT_PATTERNS = [
  /(\bfrom\s*["'])([^"']+)(["'])/g,
  /(\bimport\s*["'])([^"']+)(["'])/g,
  /(\bimport\s*\(\s*["'])([^"']+)(["'])/g,
];

/** The two JS repairs (the same rewrites repairParentImportsInJs and
 *  rewriteBareSpecifiersInJs did to the whole body before). */
function applyImportMapJsRepairs(text, moduleUrl, cfg, entries) {
  let out = text;
  if (out.includes("../")) out = repairParentImportsInJs(out, moduleUrl, cfg);
  if (entries) out = rewriteBareSpecifiersInJs(out, entries, cfg);
  return out;
}

/** Match ranges in `text` that a repair would change: the stream
 *  defers any match crossing its emit boundary until it is whole. */
function importMapRepairRanges(text, entries) {
  const ranges = [];
  for (const re of PARENT_IMPORT_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      ranges.push([m.index, m.index + m[0].length]);
      if (m[0].length === 0) re.lastIndex++;
    }
  }
  if (entries) {
    for (const re of BARE_IMPORT_PATTERNS) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text)) !== null) {
        if (isBareSpecifier(m[2])) ranges.push([m.index, m.index + m[0].length]);
        if (m[0].length === 0) re.lastIndex++;
      }
    }
  }
  return ranges;
}

function makeImportMapJsStream(moduleUrl, cfg, entries, counters) {
  let carry = "";
  let passthrough = false;
  return new TransformStream({
    transform(chunk, controller) {
      if (passthrough) {
        controller.enqueue(chunk);
        return;
      }
      try {
        carry += bytesToLatin1(chunk);
        let cut = Math.max(0, carry.length - IMPORTMAP_JS_HOLDBACK);
        // Defer every match that straddles the emit boundary, whole.
        const ranges = importMapRepairRanges(carry, entries);
        for (let guard = 0; guard < 64; guard++) {
          let moved = false;
          for (const [st, en] of ranges) {
            if (st < cut && en > cut) {
              cut = st;
              moved = true;
            }
          }
          if (!moved) break;
        }
        if (cut > 0) {
          const head = carry.slice(0, cut);
          carry = carry.slice(cut);
          const repaired = applyImportMapJsRepairs(head, moduleUrl, cfg, entries);
          if (repaired !== head && counters) {
            counters.jsRewritten = (counters.jsRewritten || 0) + 1;
          }
          controller.enqueue(latin1ToBytes(repaired));
        }
      } catch {
        // A repair failure must never break the asset: send what is
        // left untouched and pass every later chunk straight through.
        passthrough = true;
        if (carry) {
          controller.enqueue(latin1ToBytes(carry));
          carry = "";
        }
        controller.enqueue(chunk);
      }
    },
    flush(controller) {
      if (passthrough || !carry) return;
      try {
        const repaired = applyImportMapJsRepairs(carry, moduleUrl, cfg, entries);
        if (repaired !== carry && counters) {
          counters.jsRewritten = (counters.jsRewritten || 0) + 1;
        }
        controller.enqueue(latin1ToBytes(repaired));
      } catch {
        controller.enqueue(latin1ToBytes(carry));
      }
      carry = "";
    },
  });
}

const HTML_IMPORTMAP_OPEN_RE = /\btype\s*=\s*["']importmap["']/i;
const HTML_STREAM_TAIL = 16;

function makeImportMapHtmlStream(documentUrl, cfg, counters) {
  const docEntries = new Map();
  let carry = "";
  let state = "text"; // text | tag | body | pass
  let bodyChunks = [];
  let bodyLen = 0;

  const emitMap = (controller, closeTag) => {
    // The map body is UTF-8 text: decode, rewrite the JSON, encode.
    let raw = new Uint8Array(bodyLen);
    let off = 0;
    for (const c of bodyChunks) {
      raw.set(c, off);
      off += c.length;
    }
    bodyChunks = [];
    bodyLen = 0;
    let outBytes = raw;
    try {
      const text = new TextDecoder().decode(raw);
      const rewritten = rewriteImportMapJson(text, documentUrl, cfg, docEntries);
      if (rewritten !== null) outBytes = new TextEncoder().encode(rewritten);
    } catch {
      outBytes = raw;
    }
    controller.enqueue(outBytes);
    controller.enqueue(latin1ToBytes(closeTag));
    if (docEntries.size > 0) rememberImportMap(documentUrl, docEntries);
  };

  const process = (controller) => {
    for (;;) {
      if (state === "pass") {
        if (carry) {
          controller.enqueue(latin1ToBytes(carry));
          carry = "";
        }
        return;
      }
      if (state === "text") {
        const idx = carry.toLowerCase().indexOf("<script");
        if (idx === -1) {
          const keep = Math.min(carry.length, HTML_STREAM_TAIL);
          const emitLen = carry.length - keep;
          if (emitLen > 0) {
            controller.enqueue(latin1ToBytes(carry.slice(0, emitLen)));
            carry = carry.slice(emitLen);
          }
          return;
        }
        if (idx > 0) {
          controller.enqueue(latin1ToBytes(carry.slice(0, idx)));
          carry = carry.slice(idx);
        }
        state = "tag";
        continue;
      }
      if (state === "tag") {
        const gt = carry.indexOf(">");
        if (gt === -1) {
          if (carry.length > 8192) {
            // not a real tag opener — release one byte and keep scanning
            controller.enqueue(latin1ToBytes(carry.slice(0, 1)));
            carry = carry.slice(1);
            state = "text";
            continue;
          }
          return;
        }
        const tag = carry.slice(0, gt + 1);
        carry = carry.slice(gt + 1);
        controller.enqueue(latin1ToBytes(tag));
        if (HTML_IMPORTMAP_OPEN_RE.test(tag)) {
          counters.htmlMapSeen = (counters.htmlMapSeen || 0) + 1;
          state = "body";
          bodyChunks = [];
          bodyLen = 0;
        } else {
          state = "text";
        }
        continue;
      }
      // state === "body"
      const ci = carry.toLowerCase().indexOf("</script");
      if (ci === -1) {
        const keep = Math.min(carry.length, HTML_STREAM_TAIL);
        const take = carry.length - keep;
        if (take > 0) {
          const bytes = latin1ToBytes(carry.slice(0, take));
          bodyChunks.push(bytes);
          bodyLen += bytes.length;
          carry = carry.slice(take);
        }
        if (bodyLen > IMPORTMAP_JS_MAX_BYTES) {
          // runaway (unclosed) body — give up and stream the rest as-is
          for (const b of bodyChunks) controller.enqueue(b);
          bodyChunks = [];
          bodyLen = 0;
          state = "pass";
        }
        return;
      }
      if (ci > 0) {
        const bytes = latin1ToBytes(carry.slice(0, ci));
        bodyChunks.push(bytes);
        bodyLen += bytes.length;
        carry = carry.slice(ci);
      }
      const gt = carry.indexOf(">");
      if (gt === -1) return; // wait for the rest of the close tag
      const closeTag = carry.slice(0, gt + 1);
      carry = carry.slice(gt + 1);
      emitMap(controller, closeTag);
      state = "text";
    }
  };

  return new TransformStream({
    transform(chunk, controller) {
      try {
        carry += bytesToLatin1(chunk);
        process(controller);
      } catch {
        // Never break the document for a repair failure.
        state = "pass";
        if (carry) {
          controller.enqueue(latin1ToBytes(carry));
          carry = "";
        }
        controller.enqueue(chunk);
      }
    },
    flush(controller) {
      if (state === "body") {
        // unclosed map script: emit the buffered body and tail as-is
        for (const b of bodyChunks) controller.enqueue(b);
        bodyChunks = [];
        bodyLen = 0;
      }
      if (carry) {
        controller.enqueue(latin1ToBytes(carry));
        carry = "";
      }
      if (docEntries.size > 0) rememberImportMap(documentUrl, docEntries);
    },
  });
}

async function maybeRepairImportMap(response, request, knownLength) {
  try {
    const cfg = self.__uv$config;
    if (!cfg || !response.body) return response;
    const type = response.headers.get("content-type") || "";
    const isHtml = type.includes("text/html");
    const isJs = type.includes("javascript");
    if (!isHtml && !isJs) return response;
    // knownLength is the ORIGINAL response's content-length,
    // captured in guardedFetch before the repair chain deleted
    // the header (importmap-size1). Oversized bodies are returned
    // exactly as received — still streaming.
    const len = knownLength || Number(response.headers.get("content-length") || 0);
    if (len > IMPORTMAP_JS_MAX_BYTES) return response;
    const target = displayUrl(request.url);
    const counters = (self.__mapCounters = self.__mapCounters || {});
    if (isHtml) {
      // Stream the document through the map rewrite (perf-client1):
      // no clone().text() full buffer — pages without an import map
      // pass through byte-identical as a stream.
      const headers = new Headers(response.headers);
      headers.delete("content-length");
      headers.delete("content-encoding");
      return new Response(
        response.body.pipeThrough(makeImportMapHtmlStream(target, cfg, counters)),
        { status: response.status, statusText: response.statusText, headers },
      );
    }
    // After an SW nap the maps may still be restoring; this path is
    // async already, so wait for the mirror before consulting them.
    if (importMapByDoc.size === 0) await restoreImportMaps();
    const entries = importMapForRequest(request, target);
    counters.jsSeen = (counters.jsSeen || 0) + 1;
    if (entries) counters.jsMapHit = (counters.jsMapHit || 0) + 1;
    // Untouched JS streams through byte-for-byte; the stream only
    // rewrites actual matches (perf-client1).
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("content-encoding");
    return new Response(
      response.body.pipeThrough(makeImportMapJsStream(target, cfg, entries, counters)),
      { status: response.status, statusText: response.statusText, headers },
    );
  } catch {
    return response;
  }
}

/* Request-side correction for bogus bare-specifier resolutions
 * (the second half of importmap-fix1, added after live CDP
 * evidence): Ultraviolet does NOT rewrite module bodies in the
 * SW (verified — the SW serves the origin text verbatim), but
 * its client-side module loader resolves a static graph's
 * specifiers itself, treating a bare specifier as a path
 * relative to the importing module: 'three' imported from
 * …/js/main.js is fetched as the proxied URL of …/js/three
 * (404), and the import map is never consulted for the static
 * graph (a dynamic import('three') from page code DOES use the
 * repaired map — also verified). So when a request's decoded
 * target is exactly such a bogus resolution — the target path
 * contains "/<bare key>" (exact key: at the end; prefix key:
 * followed by the imported suffix) for a registered document's
 * map — serve the map-correct target instead. Legitimate targets
 * never match: a correctly resolved three.module.js URL does
 * not end with "/three" and contains no "/three/addons/". */
function correctBogusTarget(decoded, entries) {
  const q = decoded.indexOf("?");
  const base = q === -1 ? decoded : decoded.slice(0, q);
  const search = q === -1 ? "" : decoded.slice(q);
  let best = null;
  for (const [key, resolved] of entries) {
    if (key.endsWith("/")) {
      const needle = "/" + key;
      const idx = base.indexOf(needle);
      if (idx >= 0 && (!best || key.length > best.key.length)) {
        best = { key, corrected: resolved + base.slice(idx + needle.length) };
      }
    } else if (base.endsWith("/" + key)) {
      if (!best || key.length > best.key.length) {
        best = { key, corrected: resolved };
      }
    }
  }
  if (!best) return null;
  return best.corrected.includes("?") || !search
    ? best.corrected
    : best.corrected + search;
}

function bogusSpecifierRescueEvent(event) {
  try {
    const cfg = self.__uv$config;
    if (!cfg) return null;
    const request = event.request;
    if (request.method !== "GET" && request.method !== "HEAD") return null;
    if (importMapByDoc.size === 0) return null;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return null;
    if (!url.pathname.startsWith(cfg.prefix)) return null;
    const decoded = displayUrl(request.url);
    if (!/^https?:\/\//.test(decoded)) return null;
    for (const [docUrl, entries] of importMapByDoc) {
      const corrected = correctBogusTarget(decoded, entries);
      if (corrected && corrected !== decoded) {
        importMapDocOfModule.set(corrected, docUrl);
        trimAssoc(importMapDocOfModule, 256);
        const counters = (self.__mapCounters = self.__mapCounters || {});
        counters.bogusFixed = (counters.bogusFixed || 0) + 1;
        const proxied =
          self.location.origin + cfg.prefix + cfg.encodeUrl(corrected);
        return {
          request: new Request(proxied, {
            method: request.method,
            headers: request.headers,
            referrer: request.referrer,
            credentials: request.credentials,
          }),
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

/* Rescue for dynamic-import specifiers that Ultraviolet's
 * client resolved against the importing module's PROXIED URL
 * and flattened to "<prefix><plain filename>": voice.js does
 * import('./version.js') and the request arrives as
 * /service/version.js — not an encoded target at all, so the
 * stock path 500s. The remainder carries no '%' (a real encoded
 * target always does) and is a plain relative path; resolve it
 * against the referrer's real URL, which for module fetches is
 * the importing module itself. "@map/…" rests are the import
 * map marker above and are excluded. */
/* (plainModuleRealUrl is declared with the import-map state above so
 * the persistence mirror can include it.) */

function relativeSpecifierRescueEvent(event) {
  try {
    const cfg = self.__uv$config;
    if (!cfg) return null;
    const request = event.request;
    if (request.method !== "GET" && request.method !== "HEAD") return null;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return null;
    if (!url.pathname.startsWith(cfg.prefix)) return null;
    const rest = url.pathname.slice(cfg.prefix.length);
    if (!rest || rest.includes("%") || rest.startsWith("@")) return null;
    if (!/^[\w./-]+$/.test(rest)) return null;
    let base = "";
    const refRaw = request.referrer || "";
    if (refRaw) {
      try {
        const refUrl = new URL(refRaw);
        if (
          refUrl.origin === self.location.origin &&
          refUrl.pathname.startsWith(cfg.prefix)
        ) {
          const refRest = refUrl.pathname.slice(cfg.prefix.length);
          if (refRest && !refRest.includes("%") && !refRest.startsWith("@")) {
            base = plainModuleRealUrl.get(refRest) || "";
          }
        }
      } catch {
        /* fall through to the decoded-referrer path */
      }
      if (!base) {
        const decoded = displayUrl(refRaw);
        if (/^https?:\/\//.test(decoded)) base = decoded;
      }
    }
    if (!base) return null;
    const target = new URL(rest, base).href;
    plainModuleRealUrl.set(rest, target);
    trimAssoc(plainModuleRealUrl, 128);
    persistImportMapsSoon();
    const counters = (self.__mapCounters = self.__mapCounters || {});
    counters.relativeFixed = (counters.relativeFixed || 0) + 1;
    const proxied =
      self.location.origin + cfg.prefix + cfg.encodeUrl(target) + url.search;
    return {
      request: new Request(proxied, {
        method: request.method,
        headers: request.headers,
        referrer: request.referrer,
        credentials: request.credentials,
      }),
    };
  } catch {
    return null;
  }
}

/** Answer a /service/@map/<b64>/<suffix> request (see above). */
function mapRescueEvent(event) {
  try {
    const cfg = self.__uv$config;
    if (!cfg) return null;
    const request = event.request;
    if (request.method !== "GET" && request.method !== "HEAD") return null;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return null;
    const marker = cfg.prefix + MAP_MARKER;
    if (!url.pathname.startsWith(marker)) return null;
    const rest = url.pathname.slice(marker.length);
    const slash = rest.indexOf("/");
    const payload = slash === -1 ? rest : rest.slice(0, slash);
    const suffix = slash === -1 ? "" : rest.slice(slash + 1);
    if (!payload) return null;
    const base = new URL(b64urlDecodeText(payload));
    if (base.protocol !== "http:" && base.protocol !== "https:") return null;
    const target = suffix
      ? new URL(decodeURIComponent(suffix), base).href
      : base.href;
    const proxied =
      self.location.origin + cfg.prefix + cfg.encodeUrl(target) + url.search;
    return {
      request: new Request(proxied, {
        method: request.method,
        headers: request.headers,
        referrer: request.referrer,
        credentials: request.credentials,
      }),
    };
  } catch {
    return null;
  }
}

function uvFetchResponse(event) {
  const relativized = relativeSpecifierRescueEvent(event);
  if (relativized) return guardedFetch(relativized);
  const mapped = mapRescueEvent(event);
  if (mapped) return guardedFetch(mapped);
  const unbogused = bogusSpecifierRescueEvent(event);
  if (unbogused) return guardedFetch(unbogused);
  if (mediaCacheEligible(event.request)) return handleMediaCache(event);
  return guardedFetch(event);
}

self.addEventListener("fetch", (event) => {
  // Keep the worker alive until a pending import-map mirror write
  // lands (review #7: the save must ride event.waitUntil, not a
  // timer the browser can sleep through).
  if (importMapPersistP) {
    event.waitUntil(importMapPersistP.catch(() => undefined));
  }
  if (UV_ENABLED && uv.route(event)) {
    if (
      !importMapRestoreDone &&
      importMapByDoc.size === 0 &&
      plainModuleRealUrl.size === 0
    ) {
      // The worker just woke from a nap: the rescue chain below
      // judges synchronously against the in-memory maps, so the
      // first requests after a wake must wait for the persisted
      // state to be restored before being judged (review #7).
      event.respondWith(
        (async () => {
          await restoreImportMaps();
          return uvFetchResponse(event);
        })(),
      );
      return;
    }
    event.respondWith(uvFetchResponse(event));
    return;
  }
  const rescued = UV_ENABLED ? rescueLeakedRootRelative(event) : null;
  if (rescued) {
    event.respondWith(guardedFetch(rescued));
    return;
  }
  if (offlineCacheEligible(event.request)) {
    event.respondWith(handleOfflineCache(event));
    return;
  }
  // Non-proxied requests fall through to the default network handling.
});

/* ================================================================== */
/* Web Push (2026-12-13): the relay's /push/send delivers an          */
/* encrypted JSON payload { title, body, url, tag }; show it as a     */
/* system notification, and focus (or open) Web OS when tapped.      */
/* These listeners are independent of the fetch handling above —     */
/* the encrypted-chunk pipeline is not involved.                     */
/* ================================================================== */

self.addEventListener("push", (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json() || {};
    } catch {
      try {
        data = { body: event.data.text() };
      } catch {
        data = {};
      }
    }
  }
  const title =
    typeof data.title === "string" && data.title ? data.title : "Web OS";
  const options = {
    body: typeof data.body === "string" ? data.body : "",
    icon: swBase("/icons/icon-192.png"),
    badge: swBase("/icons/icon-192.png"),
    data: {
      url: typeof data.url === "string" && data.url ? data.url : "/",
    },
  };
  if (typeof data.tag === "string" && data.tag) options.tag = data.tag;
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target =
    (event.notification.data && event.notification.data.url) || swBase("/");
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of all) {
        if (client.url.startsWith(self.location.origin)) {
          try {
            await client.focus();
          } catch {
            /* focus is best-effort */
          }
          if ("navigate" in client) {
            try {
              await client.navigate(target);
            } catch {
              /* same-document or cross-origin target: focus is enough */
            }
          }
          return;
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});
