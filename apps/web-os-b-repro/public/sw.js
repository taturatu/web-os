// Web OS service worker: Ultraviolet + Bare-Mux.
// build: 2026-11-25 hang-guard1 + sw-update1 + scratch-js-fix1 + rootrel-fix1 + cookie-redirect1 + cookie-mirror1 + referer-fix1 + postmessage-options1 + dest-preserve1 + locorigin-fix1 + postmessage-array1 + redirect-manual-uv1 + origin-restore1 + fetchmeta1 + cookie-queue2 + cookie-gc1 + mirror-sync2 + scratch-stream1 + label-fix1 + mirror-xhr1 + classfield-fix1 + partial-src-fix1 + attach-nav1 + offline-cache1
// Bare-Mux itself runs in a SharedWorker (see /baremux/worker.js); the UV
// service worker talks to it through the BareClient protocol, and the
// transport configured from the page (Epoxy over Wisp) does the networking.
/* global UVServiceWorker */
importScripts("/uv/uv.bundle.js");
importScripts("/uv/uv.config.js");
importScripts("/uv/uv.sw.js");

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
const BODY_IDLE_TIMEOUT_MS = 25000;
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
    if (LOCAL_PATHS.has(url.pathname)) return null;
    if (LOCAL_PATH_PREFIXES.some((p) => url.pathname.startsWith(p))) return null;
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
    headers: { "content-type": "text/html; charset=utf-8" },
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
async function maybeInterceptAttachmentNav(response, request, forget) {
  try {
    if (request.method !== "GET") return null;
    const isNavigation =
      request.mode === "navigate" ||
      request.destination === "document" ||
      request.destination === "iframe";
    if (!isNavigation) return null;
    if (response.status !== 200) return null;
    const disposition = response.headers.get("content-disposition") || "";
    if (!/^\s*attachment/i.test(disposition)) return null;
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
    return new Response(null, { status: 204 });
  } catch {
    return null;
  }
}

function uvFetchEvent(event) {
  return event;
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
    const response = await Promise.race([
      uv.fetch(uvFetchEvent(event)),
      new Promise((_, reject) => {
        headTimer = setTimeout(
          () => reject(new Error(`no response within ${HEAD_TIMEOUT_MS}ms`)),
          HEAD_TIMEOUT_MS,
        );
      }),
    ]);
    if (headTimer) clearTimeout(headTimer);
    entry.phase = "body";
    let repaired = await maybeRepairScratchJs(response, request);
    repaired = await maybeRepairLabelJs(repaired);
    repaired = await maybeRepairRedditPartial(repaired, request);
    const attachNav = await maybeInterceptAttachmentNav(repaired, request, forget);
    if (attachNav) return attachNav;
    return watchBody(repaired, entry, forget);
  } catch (err) {
    if (headTimer) clearTimeout(headTimer);
    forget();
    const reason = err && err.message ? err.message : String(err);
    swLog("proxied fetch failed:", displayUrl(entry.url), reason);
    const isNavigation =
      request.mode === "navigate" ||
      entry.destination === "document" ||
      entry.destination === "iframe";
    if (isNavigation) return timeoutErrorPage(entry, reason);
    return new Response(`Proxy request failed: ${reason}`, {
      status: 504,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
}

// Periodically surface long-pending requests in the console so a hang
// can be attributed to a concrete URL from DevTools / test captures.
setInterval(() => {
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
 *    known copy is served.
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
  if (url.pathname === "/sw.js") return false;
  if (url.pathname.startsWith("/service/")) return false;
  if (request.headers.has("range")) return false;
  return true;
}

async function handleOfflineCache(event) {
  const request = event.request;
  const url = new URL(request.url);
  const bypass = request.cache === "no-store" || request.cache === "reload";
  const isNavigation = request.mode === "navigate";
  const isHashedAsset = url.pathname.startsWith("/assets/");

  if (!bypass && isHashedAsset) {
    const hit = await shellCacheMatch(request);
    if (hit) return hit;
    try {
      const res = await fetch(request);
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
    const res = await fetch(request);
    shellCachePut(request, res);
    return res;
  } catch (err) {
    const hit = await shellCacheMatch(request);
    if (hit) return hit;
    if (isNavigation) {
      const root =
        (await shellCacheMatch(new Request(self.location.origin + "/"))) ||
        (await shellCacheMatch(new Request(self.location.origin + "/index.html")));
      if (root) return root;
    }
    throw err;
  }
}

// Let the page (or a test) inspect what is in flight right now, and
// let the background-download flow ask which files of a build are
// still missing from the offline cache.
self.addEventListener("message", (event) => {
  if (!event.data) return;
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
  if (event.data.type === "webos:cache-check" && Array.isArray(event.data.urls)) {
    const port = event.ports && event.ports[0];
    if (!port) return;
    event.waitUntil(
      (async () => {
        const missing = [];
        try {
          const cache = await caches.open(SHELL_CACHE);
          for (const rel of event.data.urls) {
            const abs = new URL("/" + String(rel).replace(/^\//, ""), self.location.origin).href;
            const hit = await cache.match(abs, { ignoreSearch: true });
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
  // Best-effort: have the shell entry cached from the very first
  // install so a later offline reload can boot.
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.add("/"))
      .catch(() => {
        /* offline install — runtime caching will fill in later */
      }),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Prune the offline cache to its cap (insertion order = oldest
      // first). The cache itself is never wiped on activation: it is
      // the offline capability, shared across SW versions.
      try {
        const cache = await caches.open(SHELL_CACHE);
        const keys = await cache.keys();
        if (keys.length > SHELL_CACHE_CAP) {
          for (const key of keys.slice(0, keys.length - SHELL_CACHE_CAP)) {
            await cache.delete(key);
          }
        }
      } catch {
        /* ignore */
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  if (uv.route(event)) {
    event.respondWith(guardedFetch(event));
    return;
  }
  const rescued = rescueLeakedRootRelative(event);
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
