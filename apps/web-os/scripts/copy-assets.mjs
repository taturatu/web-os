// Copies runtime assets out of node_modules into public/ so they can be
// served as plain static files (service worker scripts, UV bundle, the
// bare-mux shared worker, the epoxy transport module and the v86 wasm).
// Runs automatically via the predev / prebuild npm scripts.
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const publicDir = path.join(appDir, "public");

function pkgFile(pkg, file) {
  // Some packages don't export ./package.json, so resolve the entry point
  // and walk up to the package root (works with npm-workspaces hoisting).
  let dir = path.dirname(require.resolve(pkg));
  for (let i = 0; i < 6; i++) {
    const candidate = path.join(dir, "package.json");
    if (existsSync(candidate)) {
      try {
        if (JSON.parse(readFileSync(candidate, "utf8")).name === pkg) {
          return path.join(dir, file);
        }
      } catch {
        /* keep walking */
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error(`could not locate package root for ${pkg}`);
}

function copy(src, destRel) {
  const dest = path.join(publicDir, destRel);
  mkdirSync(path.dirname(dest), { recursive: true });
  if (!existsSync(src)) {
    console.warn(`[copy-assets] MISSING ${src} — skipping ${destRel}`);
    return;
  }
  copyFileSync(src, dest);
  console.log(`[copy-assets] ${destRel}`);
}

// Ultraviolet (service-worker side). uv.config.js and sw.js are hand-written
// in public/ and intentionally NOT overwritten.
for (const f of ["uv.bundle.js", "uv.client.js", "uv.handler.js", "uv.sw.js"]) {
  copy(pkgFile("@titaniumnetwork-dev/ultraviolet", `dist/${f}`), `uv/${f}`);
}
patchUvBundle();
patchUvDynamicImport();
patchUvBundleCookieGc();
patchUvHandler();
patchUvHandlerCookieQueue();
patchUvHandlerMirrorSync();
patchUvHandlerMirrorReplace();
patchUvHandlerSetSourceGuard();
patchUvSwReferer();
patchUvSwRefererClientFallback();
patchUvSwStripReferrerPolicy();
patchUvSwRedirectManual();
patchUvSwOrigin();
patchUvSwFetchMeta();
patchUvSwCookiePayload();
patchUvClientMirrorSync();
patchUvClientXhrMirrorSync();
patchUvPostMessage();
patchUvLocationOrigin();
patchUvMessageSource();

// Guard: a patch that unbalances a vendored UV bundle must fail the
// build here, not ship a service worker that dies at evaluation time
// (2026-12-14 incident: patchUvSwFetchMeta dropped a closing paren in
// its replacement string, uv.sw.js became a SyntaxError, the SW never
// registered, and every chunk-loaded app stopped opening).
{
  const { Script } = await import("node:vm");
  for (const f of ["uv.bundle.js", "uv.client.js", "uv.handler.js", "uv.sw.js"]) {
    const p = path.join(publicDir, "uv", f);
    try {
      new Script(readFileSync(p, "utf8"), { filename: f });
    } catch (e) {
      throw new Error(`[copy-assets] ${f}: syntax check failed after patching — ${e.message}`);
    }
  }
  console.log("[copy-assets] uv bundles: syntax check passed");
}

/**
 * Web OS patch to the vendored Ultraviolet CSS rewriter (applied to the
 * copied uv.bundle.js on every build, so it survives asset re-copies).
 *
 * Root cause it fixes (measured on YouTube's 3.2 MB kevlar stylesheet):
 * UV's url() regex is /url\(['"]?(.+?)['"]?\)/ — the capture requires at
 * least one character, so for an EMPTY url() immediately followed by
 * another ")" — the common `var(--x, url())` fallback pattern — the match
 * swallows the var() closing paren. The rewritten text then has unbalanced
 * parens, the CSS parser cannot resync, and ~90% of the rules are dropped
 * (19,454 -> 1,887 rules; YouTube icons render at natural SVG size, i.e.
 * giant). Three independent guards, all in the CSS class's rewrite/source
 * entry points (single choke point for the SW "style" path and every
 * client-side style hook):
 *   1. The url() capture becomes (.*?) so an empty url() matches with an
 *      empty capture and is left untouched.
 *   2. Stylesheets over 1 MB are returned unrewritten — a sheet that large
 *      is a framework bundle whose few url()s are absolute or data URIs;
 *      rewriting buys nothing and risks the whole layout.
 *   3. Balance guard (__wg): URL-only rewriting must preserve the counts
 *      of { } ( ). If the output's counts differ from the input's, a
 *      match spanned constructs and the original text is used instead.
 * The patch is anchor-based and fails the build if the anchors vanish
 * (i.e. the Ultraviolet version changed), rather than silently shipping
 * an unpatched bundle.
 */
function patchUvBundle() {
  const dest = path.join(publicDir, "uv/uv.bundle.js");
  let code = readFileSync(dest, "utf8");
  const urlRe = "/url\\(['\"]?(.+?)['\"]?\\)/gm";
  const urlReFixed = "/url\\(['\"]?(.*?)['\"]?\\)/gm";
  const methods =
    'rewrite(t,r){return this.recast(t,r,"rewrite")}source(t,r){return this.recast(t,r,"source")}';
  const methodsFixed =
    'rewrite(t,r){let s=new String(t).toString();return s.length>1048576?s:this.__wg(s,this.recast(s,r,"rewrite"))}' +
    'source(t,r){let s=new String(t).toString();return s.length>1048576?s:this.__wg(s,this.recast(s,r,"source"))}' +
    '__wg(t,o){let a=0,b=0,c=0,d=0;for(let k=0;k<t.length;k++){let h=t[k];if(h==="{")a++;else if(h==="}")b++;else if(h==="(")c++;else if(h===")")d++}' +
    'let e=0,f=0,g=0,j=0;for(let k=0;k<o.length;k++){let h=o[k];if(h==="{")e++;else if(h==="}")f++;else if(h==="(")g++;else if(h===")")j++}' +
    "return a===e&&b===f&&c===g&&d===j?o:t}";
  if (code.includes(urlReFixed) && code.includes("__wg")) {
    console.log("[copy-assets] uv.bundle.js: Web OS CSS patch already present");
    return;
  }
  if (!code.includes(urlRe) || !code.includes(methods)) {
    throw new Error(
      "[copy-assets] UV bundle patch anchors not found — the Ultraviolet " +
        "version may have changed. Refusing to ship an unpatched bundle " +
        "(large production stylesheets would break).",
    );
  }
  code = code.replace(urlRe, urlReFixed).replace(methods, methodsFixed);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.bundle.js: Web OS CSS patch applied");
}

/**
 * Web OS patch #2 to the vendored Ultraviolet bundle: dynamic import().
 *
 * Root cause it fixes (measured on nicovideo's watch page, which stayed
 * blank): Ultraviolet 3.2.10's JS rewriter (rewrite/script.js dynamicImport)
 * rewrites `import(expr)` into
 *     __uv.rewriteImport("<url of the importing script>", expr)
 * but the Ultraviolet class defines the method the other way round —
 * rewriteImport(str, src) rewrites `str` using `src` as the base. The two
 * disagree, so the runtime call rewrites the IMPORTING SCRIPT's own URL
 * (for an inline module: the document URL) and the browser tries to import
 * the page itself as a module:
 *     TypeError: Failed to fetch dynamically imported module:
 *       https://<host>/service/<encoded document URL>
 * Any app whose bootstrap is a dynamic import (React Router framework
 * mode, e.g. nicovideo's entry.client) therefore never starts.
 *
 * The only caller of rewriteImport in the whole UV distribution is that
 * generated wrapper (uv.client/uv.handler/uv.sw contain no references),
 * so the safe fix is to swap the parameters inside the method to match
 * the generated call: rewriteImport(src, str) -> rewriteUrl(str, base:
 * src). Anchor-based like the CSS patch: fails the build if the anchor
 * vanishes instead of silently shipping the broken bundle.
 */
function patchUvDynamicImport() {
  const dest = path.join(publicDir, "uv/uv.bundle.js");
  let code = readFileSync(dest, "utf8");
  const method =
    "rewriteImport(t,r,n=this.meta){return this.rewriteUrl(t,{...n,base:r})}";
  const methodFixed =
    "rewriteImport(t,r,n=this.meta){return this.rewriteUrl(r,{...n,base:t})}";
  if (code.includes(methodFixed)) {
    console.log("[copy-assets] uv.bundle.js: Web OS dynamic-import patch already present");
    return;
  }
  if (!code.includes(method)) {
    throw new Error(
      "[copy-assets] UV dynamic-import patch anchor not found — the " +
        "Ultraviolet version may have changed. Refusing to ship an " +
        "unpatched bundle (dynamic import() in proxied pages would " +
        "import the page itself and the app would never start).",
    );
  }
  code = code.replace(method, methodFixed);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.bundle.js: Web OS dynamic-import patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet bundle (uv.bundle.js): make
 * the cookie jar's garbage collection atomic.
 *
 * Root cause it fixes (isolated 2026-11-25 by in-page op tracing of the
 * AWS WAF token write on amazon.co.jp): stock UV's jar reader (getCookies,
 * minified `ja`) has a GC side effect — it reads ALL rows in one
 * transaction, then issues `delete` for each row its snapshot calls
 * expired in SEPARATE, later transactions. When a page writes cookies in
 * a tight burst — the WAF challenge writes 7 delete-writes (empty value,
 * expires 1970, several domain spellings) and then the real token set for
 * the SAME cookie id, all within one millisecond — a GC pass that
 * snapshotted the expired intermediate row can issue its delete AFTER
 * the fresh token's put has already landed, silently deleting the fresh
 * cookie. The jar ends up completely empty and the challenge loops
 * forever. Whether a session passed was pure transaction-timing luck.
 *
 * The patch rewrites `ja` to do the read and the deletes inside ONE
 * readwrite transaction. IndexedDB serializes overlapping readwrite
 * transactions, so the GC snapshot and its deletes are atomic with
 * respect to concurrent puts: a put that lands before the GC transaction
 * is seen by it (fresh rows are not expired, hence kept); a put that
 * lands after waits for the GC transaction and survives it. The expiry
 * semantics (set/maxAge/expires, rows without `set` kept) and the return
 * contract (the alive rows) are preserved exactly. Anchor-based like the
 * other bundle patches: fails the build if the anchor vanishes.
 */
function patchUvBundleCookieGc() {
  const dest = path.join(publicDir, "uv/uv.bundle.js");
  let code = readFileSync(dest, "utf8");
  const stock =
    'async function ja(e){let t=new Date;return(await e.getAll("cookies")).filter(r=>{let n=!1;return r.set&&(r.maxAge?n=r.set.getTime()+r.maxAge*1e3<t:r.expires&&(n=new Date(r.expires.toLocaleString())<t)),n?(e.delete("cookies",r.id),!1):!0})}';
  const fixed =
    'async function ja(e){let t=new Date,r=e.transaction("cookies","readwrite"),n=r.store,o=await n.getAll(),a=[];for(let u of o){let i=!1;u.set&&(u.maxAge?i=u.set.getTime()+u.maxAge*1e3<t:u.expires&&(i=new Date(u.expires.toLocaleString())<t)),i?n.delete(u.id):a.push(u)}await r.done;return a}';
  if (code.includes('e.transaction("cookies","readwrite")')) {
    console.log("[copy-assets] uv.bundle.js: Web OS cookie-GC patch already present");
    return;
  }
  if (!code.includes(stock)) {
    throw new Error(
      "[copy-assets] UV cookie-GC patch anchor not found — the " +
        "Ultraviolet version may have changed. Refusing to ship an " +
        "unpatched bundle (the jar GC would keep deleting fresh cookies " +
        "written right after a delete-write, e.g. the AWS WAF token).",
    );
  }
  code = code.replace(stock, fixed);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.bundle.js: Web OS cookie-GC patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet handler (uv.handler.js):
 * refresh the document.cookie mirror when the SW stores new cookies.
 *
 * Root cause it fixes: the mirror string a proxied page's JS reads via
 * document.cookie is serialized once, at page-load time, from the jar
 * as it was BEFORE that page's own request. Cookies the page's response
 * (or a later XHR/fetch response) sets over HTTP are stored in the jar
 * by the SW, and the SW posts {msg:"updateCookies"} — but only to
 * window clients, i.e. the top-level Web OS page, and stock UV's
 * handler has no listener for it anyway. Inside Web OS the proxied
 * page lives in an iframe, so its mirror stayed stale until the next
 * navigation: an SPA that reads a token cookie its own page load set
 * (Scratch's scratchcsrftoken is the measured example) sees nothing
 * and its login POST fails. The page side of this fix forwards the
 * SW's message into proxied iframes (src/lib/proxy.ts,
 * installCookieMirrorForwarder); this patch adds the missing listener
 * next to the getCookie/setCookie registrations, in the scope where
 * the mirror variable and the Ultraviolet instance live. Anchor-based,
 * fails the build if the anchor vanishes.
 */
function patchUvHandler() {
  const dest = path.join(publicDir, "uv/uv.handler.js");
  let code = readFileSync(dest, "utf8");
  const anchor = 'a.document.on("getCookie",t=>{t.data.value=u}),';
  const patched =
    anchor +
    'self.addEventListener("message",t=>{if(t.data&&t.data.msg==="updateCookies"){e.cookie.db().then(l=>e.cookie.getCookies(l).then(s=>{u=e.cookie.serialize(s,e.meta,!0)})).catch(()=>{})}}),';
  if (code.includes('t.data.msg==="updateCookies"')) {
    console.log("[copy-assets] uv.handler.js: Web OS cookie-mirror patch already present");
    return;
  }
  if (!code.includes(anchor)) {
    throw new Error(
      "[copy-assets] UV handler patch anchor not found — the Ultraviolet " +
        "version may have changed. Refusing to ship an unpatched handler " +
        "(proxied pages would keep a stale document.cookie mirror and " +
        "SPA logins reading token cookies would fail).",
    );
  }
  code = code.replace(anchor, patched);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.handler.js: Web OS cookie-mirror patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet handler (uv.handler.js):
 * serialize the jar writes behind JS document.cookie assignments.
 *
 * Root cause it fixes (measured 2026-11-25, isolated replay +
 * in-page op tracing): stock UV persists each JS cookie write through
 * an independent fire-and-forget chain —
 *     db().then(db => { setCookies(str, db); getCookies(db).then(refresh mirror) })
 * — and getCookies (the jar reader) has a GC side effect: rows it
 * judges expired AT READ TIME are deleted BY KEY, unconditionally.
 * When a page writes an expired (delete) cookie and a fresh cookie
 * for the same name+domain+path back-to-back — exactly what AWS WAF's
 * challenge.js does (7 deletes across domain variants, then the real
 * token set, all in one millisecond) — the delete's chain reads the
 * jar AFTER the set's put has already landed, sees its own expired
 * snapshot row, and issues a by-key delete that executes after (and
 * therefore erases) the fresh cookie. The jar ends up empty, the
 * token never reaches a document request, and the WAF challenge
 * loops forever (pass rate was pure luck: ~2 of 4 sessions). Single
 * writes and pure set-bursts were always fine; a spaced-out burst
 * was fine; only the tight delete-then-set burst lost everything,
 * including unrelated pre-existing cookies for the same key.
 *
 * Fix: run each write's chain through a per-document promise queue
 * stored on the Ultraviolet instance, so a write's store + GC read
 * fully settle before the next write's store begins. IndexedDB then
 * creates the GC delete transaction before the next put transaction,
 * and IDB's creation-order execution makes the outcome match plain
 * sequential cookie semantics. The synchronous mirror append in the
 * same listener is untouched (document.cookie reads stay immediate),
 * and a failed step is swallowed so one bad write cannot poison the
 * queue for the rest of the document's life. Anchor-based like the
 * other patches: fails the build if the anchor vanishes.
 */
function patchUvHandlerCookieQueue() {
  const dest = path.join(publicDir, "uv/uv.handler.js");
  let code = readFileSync(dest, "utf8");
  const anchor =
    'a.document.on("setCookie",t=>{e.cookie.db().then(l=>{e.cookie.setCookies(t.data.value,l,e.meta),e.cookie.getCookies(l).then(s=>{u=e.cookie.serialize(s,e.meta,!0)})});';
  // v2 (2026-11-25, acceptance round 2): v1 serialized the writes but kept a
  // full db()-open + setCookies + getCookies-refresh per write, so an 8-write
  // burst (7 WAF deletes + the token set) took ~1-4s to drain on a loaded
  // machine — longer than the document's remaining lifetime before the
  // challenge's own reload tore it down, so the token write (LAST in the
  // burst) still died with its document on some sessions. v2 keeps the
  // per-document queue but makes each step minimal: ONE shared db
  // connection (e.__dbp) and setCookies only. The mirror refresh is
  // coalesced into a single trailing getCookies 60ms after the last write
  // (the atomic-GC bundle patch makes that read safe at any interleaving;
  // if the document dies first only the in-memory mirror is stale, the jar
  // — which is what document requests are built from — is already right).
  const patched =
    'a.document.on("setCookie",t=>{e.__wq=(e.__wq||Promise.resolve()).then(()=>e.__dbp||(e.__dbp=e.cookie.db().catch(r=>{e.__dbp=null;throw r}))).then(l=>{e.cookie.setCookies(t.data.value,l,e.meta);clearTimeout(e.__wqt);e.__wqt=setTimeout(()=>{e.cookie.getCookies(l).then(s=>{u=e.cookie.serialize(s,e.meta,!0)}).catch(()=>{})},60)}).catch(()=>{});';
  if (code.includes("e.__wq")) {
    console.log("[copy-assets] uv.handler.js: Web OS cookie-queue patch already present");
    return;
  }
  if (!code.includes(anchor)) {
    throw new Error(
      "[copy-assets] UV handler cookie-queue patch anchor not found — the " +
        "Ultraviolet version may have changed. Refusing to ship an " +
        "unpatched handler (tight delete-then-set cookie bursts such " +
        "as the AWS WAF token write would keep losing the fresh cookie " +
        "to a stale GC delete and the jar would end up empty).",
    );
  }
  code = code.replace(anchor, patched);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.handler.js: Web OS cookie-queue patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet handler (uv.handler.js):
 * apply the SW's serialized cookie payload to the document.cookie
 * mirror IMMEDIATELY on an "updateCookies" notice, instead of waiting
 * for a fresh IndexedDB open + jar read to finish.
 *
 * Root cause it fixes (measured 2026-11-25 by the Scratch login team):
 * after an HTTP response stores a cookie (e.g. GET /csrf_token/), the
 * jar shows it at ~+0.17s but the page's document.cookie mirror only at
 * ~+0.43s — SW broadcast -> top-page forwarder -> iframe message -> the
 * handler opened a NEW db connection and re-read the whole jar before
 * updating the mirror string. An SPA that fetches a CSRF token and then
 * immediately reads document.cookie (Scratch's login does exactly this)
 * still sees nothing, sends the literal string "undefined" as the
 * X-CSRFToken header, gets Django's HTML 403, and spins forever.
 *
 * With patchUvSwCookiePayload the notice carries the cookie string the
 * SW serialized for the requesting URL. The handler applies it at once
 * when the notice's origin matches the document's origin (a broadcast
 * also reaches unrelated iframes; their origins differ, so they ignore
 * the payload). The jar re-read still runs afterwards as an exact
 * reconcile (now through the cached connection e.__dbp instead of a
 * fresh open), so any path-visibility nuance of the payload — it was
 * serialized for the request URL, not the document URL — is corrected
 * within milliseconds. Anchor is the listener patchUvHandler adds.
 */
function patchUvHandlerMirrorSync() {
  const dest = path.join(publicDir, "uv/uv.handler.js");
  let code = readFileSync(dest, "utf8");
  const anchor =
    'self.addEventListener("message",t=>{if(t.data&&t.data.msg==="updateCookies"){e.cookie.db().then(l=>e.cookie.getCookies(l).then(s=>{u=e.cookie.serialize(s,e.meta,!0)})).catch(()=>{})}}),';
  // mirror-sync2 adds the synchronous hook: the patched UV client
  // (patchUvClientMirrorSync) calls self.__webosMirrorSync with the
  // serialized cookie string the SW attached to the fetch response as
  // the x-webos-mirror header, BEFORE the app-facing fetch promise
  // resolves — so a document.cookie read in the app's very next
  // microtask already sees the cookie the response just set.
  const patched =
    'self.addEventListener("message",t=>{if(t.data&&t.data.msg==="updateCookies"){if(typeof t.data.cookies==="string"&&t.data.url){let o1=(t.data.url.match(/^https?:\\/\\/[^\\/]+/)||[])[0],o2=(e.location.href.match(/^https?:\\/\\/[^\\/]+/)||[])[0];if(o1&&o1===o2)u=t.data.cookies}(e.__dbp||(e.__dbp=e.cookie.db().catch(r=>{e.__dbp=null;throw r}))).then(l=>e.cookie.getCookies(l).then(s=>{u=e.cookie.serialize(s,e.meta,!0)})).catch(()=>{})}}),self.__webosMirrorSync=(v=>{if(typeof v==="string")u=v}),';
  if (code.includes("o1===o2")) {
    console.log("[copy-assets] uv.handler.js: Web OS mirror-sync patch already present");
    return;
  }
  if (!code.includes(anchor)) {
    throw new Error(
      "[copy-assets] UV handler mirror-sync patch anchor not found — the " +
        "Ultraviolet version (or the cookie-mirror patch) may have " +
        "changed. Refusing to ship an unpatched handler (SPAs reading " +
        "document.cookie right after a token fetch, e.g. Scratch login, " +
        "would keep racing the slow mirror refresh).",
    );
  }
  code = code.replace(anchor, patched);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.handler.js: Web OS mirror-sync patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet handler (uv.handler.js):
 * give the synchronous document.cookie mirror real replace/delete
 * semantics for JS cookie writes (mirror-replace1).
 *
 * Root cause it fixes (measured 2026-11-26 by the ChatGPT login
 * follow-up): stock UV's setCookie listener updates the mirror
 * string `u` APPEND-ONLY — a write of `name=value` appends a new
 * entry even when the name is already present, and a deletion write
 * (`name=; max-age=-1`, exactly what js-cookie-style deleteCookie
 * emits) appends `name=` while the old `name=<value>` entry stays.
 * The mirror only converges to the jar on the async refresh (the
 * cookie-queue patch's 60ms debounce, or the next navigation), so a
 * page that SYNCHRONOUSLY deletes a cookie and re-reads
 * document.cookie to check it is gone still sees it. ChatGPT's
 * geolocation-permission state machine does exactly that inside a
 * subscriber-notify loop ("while the cookie is still there, clear
 * again" — B(name).length > 0 in chunk 956483, modules szDV/GopI):
 * under UV the exit condition never becomes true, the loop recurses
 * through the notify chain until the stack overflows (RangeError
 * thrown inside UV's own set-cookie parser), the app's signals
 * library aggregates the error, and the app lands on its error
 * boundary ("ChatGPT hit a snag") before any session/API call is
 * made. On a real browser the deletion is visible synchronously
 * and the loop exits after one pass.
 *
 * Fix: inside the same validateCookie gate, first strip every
 * existing entry for the written name from the mirror, then append
 * `name=value` only when the write is not a deletion (maxAge <= 0
 * or an expires date in the past, per the set-cookie-parser fields
 * the handler already parsed into `r`). The jar write path
 * (cookie-queue) and the async full refresh are untouched.
 * Anchor-based like the other patches: fails the build if the
 * anchor vanishes.
 */
function patchUvHandlerMirrorReplace() {
  const dest = path.join(publicDir, "uv/uv.handler.js");
  let code = readFileSync(dest, "utf8");
  const anchor =
    'e.cookie.validateCookie(r,e.meta,!0)&&(u.length&&(u+="; "),u+=`${r.name}=${r.value}`),t.respondWith(t.data.value)})';
  const patched =
    'e.cookie.validateCookie(r,e.meta,!0)&&(u=u.split("; ").filter(s=>{let q=s.indexOf("=");return s&&(q<0?s.trim():s.slice(0,q).trim())!==r.name}).join("; "),((void 0!==r.maxAge&&r.maxAge<=0)||(r.expires&&new Date(r.expires).getTime()<=Date.now()))||(u.length&&(u+="; "),u+=`${r.name}=${r.value}`)),t.respondWith(t.data.value)})';
  if (code.includes("r.maxAge&&r.maxAge<=0")) {
    console.log("[copy-assets] uv.handler.js: Web OS mirror-replace patch already present");
    return;
  }
  if (!code.includes(anchor)) {
    throw new Error(
      "[copy-assets] UV handler mirror-replace patch anchor not found — the " +
        "Ultraviolet version may have changed. Refusing to ship an " +
        "unpatched handler (JS cookie deletions would stay invisible " +
        "to synchronous document.cookie reads, and delete-check loops " +
        "like ChatGPT's permission state machine would spin forever).",
    );
  }
  code = code.replace(anchor, patched);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.handler.js: Web OS mirror-replace patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet handler (uv.handler.js):
 * make __uv$setSource tolerate receivers that reject
 * Object.defineProperty (Immer drafts, frozen/sealed objects).
 *
 * Root cause it fixes (measured 2026-11-27 on poki.com, e.g.
 * /jp/g/count-control-legends: the page shell rendered but the game
 * never started): UV's JS rewriter rewrites every `.location` /
 * `.top` / `.parent` member access in proxied scripts into
 *     obj.__uv$setSource(__uv).__uv$location
 * and stock setSource unconditionally runs
 *     Object.defineProperty(this, "__uv$source", { value: ... })
 * on the receiver. Poki's Redux store (Redux Toolkit + Immer) has a
 * router slice whose LOCATION_CHANGE case reducer assigns
 * `draft.location = payload.location`; rewritten, that calls
 * setSource on the Immer draft, whose defineProperty trap throws
 * "[Immer] minified error nr: 11". The throw escapes the store
 * bootstrap dispatch (createReduxHistory) before React hydration is
 * kicked off, so the whole app stays a static SSR shell: no effects
 * run, the session thunk never dispatches, account.status stays
 * null, and GamePlayer never renders the game iframe. Reproduced on
 * demand in the proxied frame: dispatching @@router/LOCATION_CHANGE
 * threw nr. 11 (even with a null location), while a reducer that
 * does not touch `.location` (router/setForceReload) succeeded.
 *
 * Fix: keep the tagging for ordinary objects, but swallow a
 * defineProperty failure — the tag only records which script a
 * value came from (for rewriting dynamically created code); a state
 * draft never needs it, and crashing the host app over a lost tag
 * is strictly worse. Non-extensible receivers already skipped the
 * defineProperty in stock UV; this extends the same tolerance to
 * extensible-but-defineProperty-rejecting ones (Proxies with a
 * throwing defineProperty trap). Anchor-based like the other
 * patches: fails the build if the anchor vanishes.
 */
function patchUvHandlerSetSourceGuard() {
  const dest = path.join(publicDir, "uv/uv.handler.js");
  let code = readFileSync(dest, "utf8");
  const stock =
    "defineProperty(o.Object.prototype,e.methods.setSource,{value:function(t){return a.nativeMethods.isExtensible(this)?(a.nativeMethods.defineProperty(this,e.methods.source,{value:t,writable:!0,enumerable:!1}),this):this},enumerable:!1})";
  const fixed =
    "defineProperty(o.Object.prototype,e.methods.setSource,{value:function(t){if(!a.nativeMethods.isExtensible(this))return this;try{a.nativeMethods.defineProperty(this,e.methods.source,{value:t,writable:!0,enumerable:!1})}catch(r){}return this},enumerable:!1})";
  if (code.includes(fixed)) {
    console.log("[copy-assets] uv.handler.js: Web OS setSource-guard patch already present");
    return;
  }
  if (!code.includes(stock)) {
    throw new Error(
      "[copy-assets] UV handler setSource-guard patch anchor not found — the " +
        "Ultraviolet version may have changed. Refusing to ship an " +
        "unpatched handler (any Immer/Redux app whose reducers touch " +
        ".location/.top/.parent on a draft — e.g. Poki — would die " +
        "during bootstrap and never hydrate).",
    );
  }
  code = code.replace(stock, fixed);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.handler.js: Web OS setSource-guard patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet service worker (uv.sw.js):
 * when a response's Set-Cookie has been stored in the jar, include the
 * document.cookie string serialized for the requesting URL in the
 * "updateCookies" broadcast, so proxied pages can refresh their mirror
 * synchronously on receipt (see patchUvHandlerMirrorSync) instead of
 * re-reading the jar from IndexedDB first. The jar is re-read here in
 * the SW — one getCookies on the connection the fetch already opened —
 * which is far cheaper than the page-side open + read it replaces, and
 * it runs in the same promise chain that already posted the notice, so
 * the notice now also implies "the jar read reflects the store".
 */
function patchUvSwCookiePayload() {
  const dest = path.join(publicDir, "uv/uv.sw.js");
  let code = readFileSync(dest, "utf8");
  const anchor =
    'Promise.resolve(t.cookie.setCookies(r.headers["set-cookie"],w,t.meta)).then(()=>{self.clients.matchAll().then(function(i){i.forEach(function(n){n.postMessage({msg:"updateCookies",url:t.meta.url.href})})})})';
  // The chain is captured on the per-request Ultraviolet instance
  // (t.__ck, resolving to the serialized string) instead of detached,
  // and t.__ckSame records whether the request came from a document of
  // the SAME origin as the target (decoded from the request referrer):
  // only then may the response carry the mirror header (see the return
  // patch below and patchUvClientMirrorSync).
  const patched =
    '(t.__ck=Promise.resolve(t.cookie.setCookies(r.headers["set-cookie"],w,t.meta)).then(()=>t.cookie.getCookies(w)).then(q=>{let z=t.cookie.serialize(q||[],t.meta,!0);self.clients.matchAll().then(function(i){i.forEach(function(n){n.postMessage({msg:"updateCookies",url:t.meta.url.href,cookies:z})})});return z}).catch(()=>{}),t.__ckSame=!1,(()=>{try{t.__ckSame=!!e.referrer&&new URL(t.sourceUrl(e.referrer)).origin===t.meta.url.origin}catch(_){}})())';
  if (code.includes("t.__ckSame")) {
    console.log("[copy-assets] uv.sw.js: Web OS cookie-payload patch already present");
    return;
  }
  if (!code.includes(anchor)) {
    throw new Error(
      "[copy-assets] UV SW cookie-payload patch anchor not found — the " +
        "Ultraviolet version may have changed. Refusing to ship an " +
        "unpatched SW (updateCookies notices would carry no payload " +
        "and document.cookie mirrors would stay on the slow path).",
    );
  }
  code = code.replace(anchor, patched);
  // Second half: the fetch method's response construction awaits the
  // captured chain (only when the response actually set cookies) and,
  // for same-origin requesters, attaches the serialized mirror as the
  // x-webos-mirror response header. The patched UV client applies it
  // to the mirror before the app-facing fetch promise resolves, which
  // is what makes a document.cookie read in the app's next microtask
  // see the just-set cookie. Responses without Set-Cookie are not
  // delayed (t.__ck is undefined and the plain construction is used).
  const retAnchor =
    'l.intercepted?l.returnValue:new Response(r.body,{headers:r.headers,status:r.status,statusText:r.statusText})';
  const retPatched =
    'l.intercepted?l.returnValue:await(t.__ck?t.__ck.then(z2=>{if(typeof z2==="string"&&t.__ckSame)r.headers["x-webos-mirror"]=z2;return new Response(r.body,{headers:r.headers,status:r.status,statusText:r.statusText})}):new Response(r.body,{headers:r.headers,status:r.status,statusText:r.statusText}))';
  if (!code.includes(retAnchor)) {
    throw new Error(
      "[copy-assets] UV SW response-return anchor not found — the " +
        "Ultraviolet version may have changed. Refusing to ship a " +
        "half-patched SW (the x-webos-mirror header would never be " +
        "attached and mirror sync would stay asynchronous).",
    );
  }
  code = code.replace(retAnchor, retPatched);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.sw.js: Web OS cookie-payload patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet client (uv.client.js):
 * in the window.fetch override, when the SW attached an x-webos-mirror
 * header to the response (see patchUvSwCookiePayload), hand its value
 * to the handler-registered self.__webosMirrorSync hook BEFORE the
 * promise returned to the app resolves. This is the synchronous leg of
 * mirror-sync2: message-based mirror updates (mirror-sync1) measured
 * ~+0.9s behind the response under load, while an app like Scratch
 * reads document.cookie in the microtask right after its CSRF fetch
 * resolves and must already find the token there.
 */
function patchUvClientMirrorSync() {
  const dest = path.join(publicDir, "uv/uv.client.js");
  let code = readFileSync(dest, "utf8");
  const anchor =
    'return this.emit("request",i),i.intercepted?i.returnValue:i.target.call(i.that,i.data.input,i.data.options)';
  const patched =
    'return this.emit("request",i),i.intercepted?i.returnValue:i.target.call(i.that,i.data.input,i.data.options).then(s9=>{try{let m9=s9.headers.get("x-webos-mirror");m9!==null&&self.__webosMirrorSync&&self.__webosMirrorSync(m9)}catch(_){}return s9})';
  if (code.includes("__webosMirrorSync")) {
    console.log("[copy-assets] uv.client.js: Web OS mirror-sync patch already present");
    return;
  }
  if (!code.includes(anchor)) {
    throw new Error(
      "[copy-assets] UV client mirror-sync patch anchor not found — " +
        "the Ultraviolet version may have changed. Refusing to ship " +
        "an unpatched client (fetch responses could not update the " +
        "document.cookie mirror synchronously).",
    );
  }
  code = code.replace(anchor, patched);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.client.js: Web OS mirror-sync patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet client (uv.client.js):
 * the XHR leg of mirror-sync2 (mirror-xhr1). patchUvClientMirrorSync
 * only covers window.fetch, but UV's XMLHttpRequest override is a thin
 * wrapper around the NATIVE XHR (open rewrites the URL, send passes
 * through), so XHR responses never touched the synchronous mirror hook
 * and only refreshed document.cookie via the slow SW->page message
 * path (~+0.9s under load).
 *
 * Measured root cause (2026-11-25, real Scratch editor UI flow,
 * scratch-login-ui.mjs): the editor's login does
 *   XHR GET /csrf_token/ -> in its readyState-4 handler reads
 *   document.cookie for scratchcsrftoken -> XHR POST /accounts/login/
 *   with X-CSRFToken.
 * With XHR the mirror at the read moment did NOT yet contain the token
 * (it arrived seconds later), so the POST went out with NO X-CSRFToken
 * header at all, Django answered 403 (HTML), the app (responseType
 * json) had nothing to display, and the login form spun forever — in
 * both Chrome and Firefox, on a fresh profile. The fetch-based probe
 * passed because fetch HAS the synchronous hook.
 *
 * Fix: in the XHR class's overrideOpen, after the native open call,
 * register (once per XHR instance) a readystatechange listener. The
 * listener is registered at open() time — before apps assign their
 * handlers (the xhr-style libs assign onreadystatechange after open,
 * before send) — and it fires at HEADERS_RECEIVED (readyState 2),
 * strictly before any readyState-4/load handler can run. When the SW
 * attached an x-webos-mirror header to the response (same mechanism as
 * the fetch leg), the listener hands it to self.__webosMirrorSync at
 * state 2, so a document.cookie read in the app's completion handler
 * already sees the cookies the response just set. The done-flag is
 * reset on every open() so reused XHR instances stay correct.
 */
function patchUvClientXhrMirrorSync() {
  const dest = path.join(publicDir, "uv/uv.client.js");
  let code = readFileSync(dest, "utf8");
  const anchor =
    'overrideOpen(){this.ctx.override(this.xhrProto,"open",(t,r,e)=>{if(2>e.length)return t.apply(r,e);let[n,o,i=!0,c=null,l=null]=e,u=new a({method:n,input:o,async:i,user:c,password:l},t,r);return this.emit("open",u),u.intercepted?u.returnValue:u.target.call(u.that,u.data.method,u.data.input,u.data.async,u.data.user,u.data.password)})}';
  const patched =
    'overrideOpen(){this.ctx.override(this.xhrProto,"open",(t,r,e)=>{if(2>e.length)return t.apply(r,e);let[n,o,i=!0,c=null,l=null]=e,u=new a({method:n,input:o,async:i,user:c,password:l},t,r);return this.emit("open",u),u.intercepted?u.returnValue:(()=>{let rv=u.target.call(u.that,u.data.method,u.data.input,u.data.async,u.data.user,u.data.password);try{let x=u.that;x.__wbXhrDone=!1;if(!x.__wbXhrHook){x.__wbXhrHook=1;x.addEventListener("readystatechange",function(){if(this.readyState>=2&&!this.__wbXhrDone){let m=null;try{m=this.getResponseHeader("x-webos-mirror")}catch(_){}if(m!==null){this.__wbXhrDone=!0;try{self.__webosMirrorSync&&self.__webosMirrorSync(m)}catch(_){}}}})}}catch(_){}return rv})()})}';
  if (code.includes("__wbXhrHook")) {
    console.log("[copy-assets] uv.client.js: Web OS XHR mirror-sync patch already present");
    return;
  }
  if (!code.includes(anchor)) {
    throw new Error(
      "[copy-assets] UV client XHR mirror-sync patch anchor not found — " +
        "the Ultraviolet version may have changed. Refusing to ship " +
        "an unpatched client (XHR responses, e.g. Scratch's CSRF token " +
        "fetch, could not update the document.cookie mirror " +
        "synchronously and logins would keep failing with 403).",
    );
  }
  code = code.replace(anchor, patched);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.client.js: Web OS XHR mirror-sync patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet service worker (uv.sw.js):
 * drop self-referential / oversized Referer headers on proxied requests.
 *
 * Root cause it fixes (measured 2026-11-25 with httpbingo.org echoes and
 * CDP header captures, on BOTH transports): for a document navigation
 * started from the Web OS address bar, the FetchEvent's request.referrer
 * is the target's OWN proxied URL, so stock UV's referrer branch —
 *     o.headers.referer = <decoded referrer>
 * — sends the origin a Referer header containing the full target URL a
 * second time. The request the origin receives is therefore ~2x the URL
 * length plus normal headers: a 6,000-char URL already trips fly.io's
 * 431, and the user's 32,855-char Google AI Mode (udm=50) URL arrives as
 * a ~66 KB request head, which Google answers with a genuine
 * "413. That's an error. Your client issued a request that was too
 * large." Subresource/fetch requests are unaffected (their referrer is
 * the containing page, as in a real browser), and a plain browser loads
 * the same URL fine (200, measured) — the doubling is UV-specific.
 *
 * Fix: when the decoded referrer IS the target URL itself (self-
 * referential, semantically meaningless) or is longer than 2048 chars
 * (no legitimate referrer needs more), drop the Referer header instead
 * of forwarding it. Normal cross-page referrers pass through unchanged.
 * Anchor-based like the other patches: fails the build if the anchor
 * vanishes instead of silently shipping the doubling behaviour.
 */
function patchUvSwReferer() {
  const dest = path.join(publicDir, "uv/uv.sw.js");
  let code = readFileSync(dest, "utf8");
  const anchor =
    "e.referrer&&e.referrer.startsWith(location.origin)){let i=new URL(t.sourceUrl(e.referrer));(o.headers.origin||t.meta.url.origin!==i.origin&&e.mode===\"cors\")&&(o.headers.origin=i.origin),o.headers.referer=i.href}";
  const patched =
    "e.referrer&&e.referrer.startsWith(location.origin)){let i=new URL(t.sourceUrl(e.referrer));(o.headers.origin||t.meta.url.origin!==i.origin&&e.mode===\"cors\")&&(o.headers.origin=i.origin),(i.href===t.meta.url.href||i.href.length>2048?delete o.headers.referer:o.headers.referer=i.href)}";
  if (code.includes("i.href===t.meta.url.href")) {
    console.log("[copy-assets] uv.sw.js: Web OS referer patch already present");
    return;
  }
  if (!code.includes(anchor)) {
    throw new Error(
      "[copy-assets] UV sw referer patch anchor not found — the " +
        "Ultraviolet version may have changed. Refusing to ship an " +
        "unpatched sw (long-URL document navigations would keep " +
        "doubling their request size via a self-referential Referer).",
    );
  }
  code = code.replace(anchor, patched);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.sw.js: Web OS referer patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet service worker (uv.sw.js):
 * recover the referring document when the browser truncated the
 * referrer to the bare proxy origin (referer-client1).
 *
 * Root cause it fixes (measured 2026-11-27 on poki.com, after the
 * setSource-guard fix let the app hydrate): poki.com answers with
 * `Referrer-Policy: strict-origin`, so for the game iframe
 * (poki.com -> games.poki.com) a real browser sends
 * `Referer: https://poki.com/` and games.poki.com serves the game.
 * Through the proxy the browser applies the same policy to the
 * PROXIED document URL and sends `Referer: <proxy origin>/`. UV's
 * sourceUrl() then slices origin+prefix lengths off a URL that is
 * not a /service/ URL at all, gets "", resolves it against the
 * target URL, and the result looks "self-referential" — so the
 * referer-fix1 patch deletes the Referer header entirely.
 * games.poki.com grades strictly by Referer (measured with curl):
 * poki referer -> the game (25.6 KB), any other referer -> a
 * "game-not-available" stub (679 B), NO referer -> a "has moved"
 * interstitial. The proxied game therefore landed on "has moved"
 * on both transports.
 *
 * Fix: when the raw referrer is exactly the proxy origin (the
 * truncation signature — it carries no page information), recover
 * the referring document from the fetch event's client
 * (clientId, falling back to resultingClientId): the client's URL
 * is the referring page's /service/ URL. Decode it and send the
 * virtual page's ORIGIN as the referer — exactly what the page's
 * own Referrer-Policy would have produced for the virtual pair,
 * no more (the full URL stays private, as the policy intends).
 * Any failure (no client, client not a proxied page) falls back
 * to the previous decode behaviour. Anchor-based like the other
 * patches: fails the build if the anchor vanishes.
 */
function patchUvSwRefererClientFallback() {
  const dest = path.join(publicDir, "uv/uv.sw.js");
  let code = readFileSync(dest, "utf8");
  const anchor =
    "e.referrer&&e.referrer.startsWith(location.origin)){let i=new URL(t.sourceUrl(e.referrer));";
  const patched =
    'e.referrer&&e.referrer.startsWith(location.origin)){let i=await(async()=>{try{if(e.referrer===location.origin+"/"||e.referrer===location.origin){let p=(t.config&&t.config.prefix)||"/service/",c=(e.clientId&&await self.clients.get(e.clientId))||(e.resultingClientId&&await self.clients.get(e.resultingClientId));if(c&&c.url&&c.url.startsWith(location.origin+p))return new URL(new URL(t.sourceUrl(c.url)).origin+"/")}}catch(_){}return new URL(t.sourceUrl(e.referrer))})();';
  if (code.includes("referrer===location.origin")) {
    console.log("[copy-assets] uv.sw.js: Web OS referer-client patch already present");
    return;
  }
  if (!code.includes(anchor)) {
    throw new Error(
      "[copy-assets] UV sw referer-client patch anchor not found — the " +
        "Ultraviolet version may have changed. Refusing to ship an " +
        "unpatched sw (pages with an origin-only Referrer-Policy, " +
        "e.g. poki.com, would lose their Referer entirely and " +
        "referer-gated embeds such as Poki games would not load).",
    );
  }
  code = code.replace(anchor, patched);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.sw.js: Web OS referer-client patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet service worker (uv.sw.js):
 * strip the Referrer-Policy response header from proxied documents
 * (referer-policy-strip1).
 *
 * Root cause it fixes (measured 2026-11-27 on poki.com, companion to
 * the referer-client1 patch): poki.com sends
 * `Referrer-Policy: strict-origin`. A real browser therefore sends
 * `Referer: https://poki.com/` for the games.poki.com iframe and the
 * game loads. Through the proxy the browser applies the policy to
 * the PROXIED document URL and sends only the proxy origin; UV
 * cannot decode a page out of that, the referer is dropped, and
 * referer-gated embeds (Poki games, measured: poki referer -> game,
 * other referer -> "not available" stub, no referer -> "has moved"
 * interstitial) break. The referer-client1 fallback could not
 * recover the parent for navigation requests (neither clientId nor
 * resultingClientId resolves to a usable client during the fetch).
 *
 * Fix: add "referrer-policy" to UV's response-header strip list
 * (the same list that already removes CSP, COOP/COEP and
 * X-Frame-Options because the proxy re-originates the content).
 * Without the header the browser falls back to
 * strict-origin-when-cross-origin; proxied subrequests are
 * same-origin (everything lives under /service/), so the browser
 * sends the full PROXIED document URL, UV decodes it, and the
 * origin receives the full virtual referer — the value a real
 * browser sends for same-origin embeds. Trade-off, accepted for
 * the same reason as the other strips: for cross-origin virtual
 * pairs whose site asked for origin-only referers, the origin now
 * sees the full virtual URL (path/query of the referring page)
 * instead of just its origin. Anchor-based like the other
 * patches: fails the build if the anchor vanishes.
 */
function patchUvSwStripReferrerPolicy() {
  const dest = path.join(publicDir, "uv/uv.sw.js");
  let code = readFileSync(dest, "utf8");
  const anchor = 'O=["cross-origin-embedder-policy"';
  const patched = 'O=["referrer-policy","cross-origin-embedder-policy"';
  if (code.includes(patched)) {
    console.log("[copy-assets] uv.sw.js: Web OS referrer-policy strip already present");
    return;
  }
  if (!code.includes(anchor)) {
    throw new Error(
      "[copy-assets] UV sw referrer-policy strip anchor not found — the " +
        "Ultraviolet version may have changed. Refusing to ship an " +
        "unpatched sw (pages with an origin-only Referrer-Policy, " +
        "e.g. poki.com, would lose their Referer at the proxy and " +
        "referer-gated embeds such as Poki games would not load).",
    );
  }
  code = code.replace(anchor, patched);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.sw.js: Web OS referrer-policy strip applied");
}

/**
 * Web OS patch to the vendored Ultraviolet service worker (uv.sw.js):
 * force redirect:"manual" for fetch/XHR (destination "") requests when
 * UV builds the bare request, so every redirect hop's Set-Cookie reaches
 * the jar (the cookie-redirect1 behaviour), WITHOUT cloning the request.
 *
 * Root cause it fixes (measured 2026-11-25 with httpbin.org echoes):
 * cookie-redirect1 used to be implemented in our sw.js by handing UV a
 * clone — `new Request(req, { redirect: "manual" })`. Rebuilding a
 * Request through the constructor silently drops every header the
 * fetch spec marks forbidden for script construction (Origin, Referer,
 * Cookie, Sec-* — i.e. Sec-Fetch-*, Sec-Ch-Ua — and more): proxied
 * fetch/XHR requests arrived at origins with only Accept, User-Agent
 * and Content-Type left, while document/iframe navigations (never
 * cloned) kept their full header set. muse.ai's auth bootstrap
 * (POST /api/auth/native/restart) rejects such header-less POSTs with
 * 403 {"error":"Forbidden"} at Meta's edge — the user could not log in
 * to muse.ai through Web OS at all, on either transport or egress,
 * while telemetry POSTs without origin checks (falco, caa-events)
 * sailed through and a GET to the same endpoint reached the app (405).
 *
 * Fix: patch UV's request wrapper so the redirect mode IT passes to
 * the bare client is "manual" for destination "" requests whose
 * original mode is "follow". UV then stores each hop's cookies and
 * returns the raw 3xx (Location already rewritten to the proxied URL);
 * the browser — whose original request still says "follow" — follows
 * it through the SW hop by hop, exactly as with the clone, but the
 * headers UV forwards are now read from the ORIGINAL FetchEvent
 * request, untouched. sw.js no longer clones (see uvFetchEvent there).
 * Anchor-based like the other patches: fails the build if the anchor
 * vanishes.
 */
function patchUvSwRedirectManual() {
  const dest = path.join(publicDir, "uv/uv.sw.js");
  let code = readFileSync(dest, "utf8");
  const anchor = 'this.cache=e.cache,this.redirect=e.redirect,this.credentials="omit"';
  const patched =
    'this.cache=e.cache,this.redirect=""===e.destination&&"follow"===e.redirect?"manual":e.redirect,this.credentials="omit"';
  if (code.includes('"manual":e.redirect,this.credentials="omit"')) {
    console.log("[copy-assets] uv.sw.js: Web OS redirect-manual patch already present");
    return;
  }
  if (!code.includes(anchor)) {
    throw new Error(
      "[copy-assets] UV sw redirect-manual patch anchor not found — the " +
        "Ultraviolet version may have changed. Refusing to ship an " +
        "unpatched sw (redirect-hop cookies would be lost again, or " +
        "fetch/XHR headers would be stripped by the sw.js clone).",
    );
  }
  code = code.replace(anchor, patched);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.sw.js: Web OS redirect-manual patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet service worker (uv.sw.js):
 * restore the Origin header on proxied requests that a real browser
 * would stamp one on (non-GET/HEAD methods, or CORS-mode requests).
 *
 * Root cause it fixes (measured 2026-11-25 with httpbin.org echoes):
 * Chrome does not expose the Origin header to service workers (it is
 * added by the network stack, like Sec-Fetch-*), so the FetchEvent
 * request UV reads never carries one — and UV's referrer branch only
 * REWRITES an existing Origin (or a cross-origin CORS one). For the
 * common same-origin POST (a page calling its own API), the request
 * therefore left the proxy with no Origin at all. Browsers always
 * send Origin on POST fetch/XHR, and strict backends treat its
 * absence as a failed CSRF/origin check: muse.ai's auth bootstrap
 * (POST /api/auth/native/restart) kept answering 403 even after
 * redirect-manual-uv1 restored Referer and the client hints.
 *
 * Fix: inside UV's existing referrer branch (where `i` is the decoded
 * referrer — the virtual page URL), if no Origin was set and the
 * request is one a browser would stamp (method not GET/HEAD, or mode
 * "cors"), set Origin to the referrer's origin — exactly the value
 * the browser would have produced for the page that issued the
 * request. Requests a browser would leave Origin-less (plain GET/HEAD
 * subresource loads) are untouched. Anchor-based like the other
 * patches: fails the build if the anchor vanishes.
 */
function patchUvSwOrigin() {
  const dest = path.join(publicDir, "uv/uv.sw.js");
  let code = readFileSync(dest, "utf8");
  const anchor = ":o.headers.referer=i.href)}";
  const patched =
    ':o.headers.referer=i.href),!o.headers.origin&&(!C.includes(e.method.toUpperCase())||"cors"===e.mode)&&(o.headers.origin=i.origin)}';
  if (code.includes("!o.headers.origin&&(!C.includes(e.method")) {
    console.log("[copy-assets] uv.sw.js: Web OS origin patch already present");
    return;
  }
  if (!code.includes(anchor)) {
    throw new Error(
      "[copy-assets] UV sw origin patch anchor not found — the " +
        "Ultraviolet version (or the referer patch) may have changed. " +
        "Refusing to ship an unpatched sw (same-origin POSTs would " +
        "keep leaving without an Origin header).",
    );
  }
  code = code.replace(anchor, patched);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.sw.js: Web OS origin patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet service worker (uv.sw.js):
 * restore the fetch-metadata headers (Sec-Fetch-Dest / -Mode / -Site)
 * and Accept-Language on proxied requests.
 *
 * Root cause it fixes (measured 2026-11-25 with httpbin.org echoes):
 * Sec-Fetch-* and Accept-Language are, like Origin, added by the
 * browser's network stack and never exposed to service workers, so
 * EVERY request leaving the proxy lacked them — the last systematic
 * difference from a real browser once redirect-manual-uv1 and
 * origin-restore1 landed. muse.ai's edge kept answering its auth
 * bootstrap with 403 even with Origin/Referer/client hints restored
 * on both transports and both egresses; fetch metadata is the
 * standard signal Meta's edge (proxygen) consumes for exactly this
 * kind of request validation.
 *
 * Fix: the values are derived from the request itself, so they are
 * faithful statements, not spoofing — Dest is the request's own
 * destination ("" -> "empty" for fetch/XHR), Mode is the request's
 * own mode, and Site compares the (decoded) referrer origin with the
 * target origin: equal -> "same-origin", same registrable domain
 * (last two labels, or three under a known second-level ccTLD
 * suffix such as co.jp / ne.jp / co.uk) -> "same-site", else
 * "cross-site". Accept-Language is rebuilt from the SW's
 * navigator.languages with Chrome-style q-values, next to where UV
 * already stamps the User-Agent from navigator. Headers already
 * present are never overwritten. Anchor-based like the other
 * patches: fails the build if an anchor vanishes.
 *
 * Exception (fetchmeta-navskip1, measured 2026-11-25): the
 * Sec-Fetch-* stamping is SKIPPED for GET/HEAD navigations
 * (mode "navigate"). Stamping them there regressed Google sign-in:
 * accounts.google.com/ServiceLogin answers a document request that
 * carries Sec-Fetch-Dest: iframe with its generic 401 "malformed"
 * error page (Google's anti-embedding enforcement — the sign-in page
 * must not be framed), so the Gmail / Google Drive wrappers landed
 * on a 401 page whose "login button does nothing". Verified with
 * curl against the exact ServiceLogin URL: no Sec-Fetch-* -> 302 to
 * the sign-in UI; Sec-Fetch-Dest: iframe (any Site/User values) ->
 * 401; Sec-Fetch-Dest: document -> 302. Before fetchmeta1,
 * navigations carried no fetch metadata at all (the SW never sees
 * them) and Google sign-in rendered fine, so navigations return to
 * exactly that behaviour. Fetch/XHR (the muse.ai auth bootstrap
 * that motivated this patch) and non-GET navigations such as form
 * POSTs keep the full stamping.
 */
function patchUvSwFetchMeta() {
  const dest = path.join(publicDir, "uv/uv.sw.js");
  let code = readFileSync(dest, "utf8");
  if (code.includes('o.headers["sec-fetch-dest"]')) {
    console.log("[copy-assets] uv.sw.js: Web OS fetch-meta patch already present");
    return;
  }
  const anchorA = '(o.headers.origin=i.origin)}';
  const patchedA =
    '(o.headers.origin=i.origin),("navigate"===e.mode&&("GET"===e.method.toUpperCase()||"HEAD"===e.method.toUpperCase())||(o.headers["sec-fetch-dest"]||(o.headers["sec-fetch-dest"]=e.destination||"empty"),o.headers["sec-fetch-mode"]||(o.headers["sec-fetch-mode"]=e.mode),o.headers["sec-fetch-site"]||(o.headers["sec-fetch-site"]=i.origin===t.meta.url.origin?"same-origin":((h)=>{let p=h.split(\".\"),s=[\"co\",\"ne\",\"or\",\"ac\",\"go\",\"com\",\"net\",\"org\",\"edu\"];return p.length>2&&p[p.length-1].length===2&&s.includes(p[p.length-2])?p.slice(-3).join(\".\"):p.slice(-2).join(\".\")})(i.hostname)===((h)=>{let p=h.split(\".\"),s=[\"co\",\"ne\",\"or\",\"ac\",\"go\",\"com\",\"net\",\"org\",\"edu\"];return p.length>2&&p[p.length-1].length===2&&s.includes(p[p.length-2])?p.slice(-3).join(\".\"):p.slice(-2).join(\".\")})(t.meta.url.hostname)?\"same-site\":\"cross-site\")))}';
  if (!code.includes(anchorA)) {
    throw new Error(
      "[copy-assets] UV sw fetch-meta patch anchor A not found — the " +
        "Ultraviolet version (or the origin patch) may have changed. " +
        "Refusing to ship an unpatched sw (Sec-Fetch-* would stay " +
        "missing on every proxied request).",
    );
  }
  code = code.replace(anchorA, patchedA);
  const anchorB = 'o.headers["user-agent"]=navigator.userAgent,';
  const patchedB =
    'o.headers["user-agent"]=navigator.userAgent,o.headers["accept-language"]||(o.headers["accept-language"]=(navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language]).filter(Boolean).map((l,x)=>x?l+";q="+(1-x/10):l).join(",")),';
  if (!code.includes(anchorB)) {
    throw new Error(
      "[copy-assets] UV sw fetch-meta patch anchor B not found — the " +
        "Ultraviolet version may have changed. Refusing to ship an " +
        "unpatched sw (Accept-Language would stay missing).",
    );
  }
  code = code.replace(anchorB, patchedB);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.sw.js: Web OS fetch-meta patch applied");
}

/**
 * Web OS patch #5 to the vendored Ultraviolet client (uv.client.js):
 * honour the options-object form of postMessage.
 *
 * Root cause it fixes (measured 2026-11-25 on the official reCAPTCHA
 * demo): UV's postMessage overrides destructure the call positionally
 * as (message, origin, transfer). A caller using the modern form
 *     target.postMessage(msg, { targetOrigin, transfer: [port] })
 * therefore lands the options object in the "origin" slot and leaves
 * the extracted transfer list EMPTY. UV then re-issues the call as
 * postMessage(wrappedMsg, "*", []) — and because the (wrapped) message
 * still contains the MessagePort, the browser throws
 *     DataCloneError: A MessagePort could not be cloned because it
 *     was not transferred
 * and the message is LOST. reCAPTCHA's anchor/widget handshake passes
 * MessageChannel ports exactly this way, so the verification flow
 * silently stalls: the checkbox spinner runs forever, the worker is
 * created and killed on timeout in a loop, no challenge ever appears.
 * (The legacy positional form worked, which is why most sites were
 * fine.) Measured in the anchor frame: options form -> DataCloneError,
 * positional form -> port delivered.
 *
 * Fix: after each positional destructure, if the "origin" slot (or
 * the transfer slot itself, for port/worker targets) holds a non-array
 * object, treat it as the options object and extract .transfer /
 * .targetOrigin from it. Three call sites share the assumption: the
 * Window postMessage override, wrapPostMessage (window objects reached
 * through frames, and MessagePorts), and Worker.prototype.postMessage.
 * Anchor-based like the other patches: fails the build if an anchor
 * vanishes instead of silently shipping the dropping behaviour.
 *
 * Extension (postmessage-array1, measured 2026-11-25 on epoxy): the
 * legacy TWO-argument array form
 *     target.postMessage(msg, [port])
 * lands the transfer ARRAY in the "origin" slot. The original fix
 * treated any object there as an options object, so it read
 * .transfer off the array (undefined) and dropped the port SILENTLY
 * (no DataCloneError this time — the message itself carries no port,
 * so nothing throws; the receiver just sees ports=0). reCAPTCHA's
 * demo page hands its MessageChannel port to the anchor iframe in
 * exactly this form: the anchor received only the portless
 * "recaptcha-setup", never the ported one, so the verification
 * channel was never established and grecaptcha replaced the anchor
 * with the fallback ("Could not connect") — the checkbox the user
 * saw appear and then vanish. Isolated measurement on the proxied
 * demo (demo window -> anchor iframe): array form -> ports=0 and
 * the round-trip times out; options form and (msg, "*", [port])
 * -> ports=1 and the round-trip completes. Fix: when the origin
 * slot holds an array, it IS the transfer list — move it over and
 * clear the origin.
 */
function patchUvPostMessage() {
  const dest = path.join(publicDir, "uv/uv.client.js");
  let code = readFileSync(dest, "utf8");
  const sites = [
    [
      'this.ctx.worker?[n,i=[]]=e:[n,o,i=[]]=e;let c=new a({message:n,origin:o,transfer:i,worker:this.ctx.worker},t,r)',
      'this.ctx.worker?[n,i=[]]=e:[n,o,i=[]]=e;if(Array.isArray(o)){i=o,o=void 0}else if(o&&typeof o==="object"){i=o.transfer||[],o=o.targetOrigin}if(i&&typeof i==="object"&&!Array.isArray(i))i=i.transfer||[];let c=new a({message:n,origin:o,transfer:i,worker:this.ctx.worker},t,r)',
    ],
    [
      'e?([c,u=[]]=i,l=null):[c,l,u=[]]=i;let h=new a({message:c,origin:l,transfer:u,worker:this.ctx.worker},n,t)',
      'e?([c,u=[]]=i,l=null):[c,l,u=[]]=i;if(Array.isArray(l)){u=l,l=null}else if(l&&typeof l==="object"){u=l.transfer||[],l=l.targetOrigin}if(u&&typeof u==="object"&&!Array.isArray(u))u=u.transfer||[];let h=new a({message:c,origin:l,transfer:u,worker:this.ctx.worker},n,t)',
    ],
    [
      'let[n,o=[]]=e,i=new a({message:n,transfer:o},t,r)',
      'let[n,o=[]]=e,i=new a({message:n,transfer:o&&typeof o==="object"&&!Array.isArray(o)?o.transfer||[]:o},t,r)',
    ],
  ];
  if (sites.every(([, fixed]) => code.includes(fixed))) {
    console.log("[copy-assets] uv.client.js: Web OS postMessage patch already present");
    return;
  }
  for (const [orig] of sites) {
    if (!code.includes(orig)) {
      throw new Error(
        "[copy-assets] UV postMessage patch anchor not found — the " +
          "Ultraviolet version may have changed. Refusing to ship an " +
          "unpatched client (postMessage with an options object would " +
          "drop transferred MessagePorts and stall reCAPTCHA).",
      );
    }
  }
  for (const [orig, fixed] of sites) code = code.replace(orig, fixed);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.client.js: Web OS postMessage patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet handler (uv.handler.js):
 * present the TARGET origin through Location.prototype.origin as well.
 *
 * Root cause it fixes (measured 2026-11-25 on Google AI Mode, udm=50):
 * stock UV already makes `window.origin` return the target origin (the
 * handler code this patch anchors on), but `location.origin` still
 * returns the real — Web OS — origin, because the genuine Location
 * object cannot be replaced. Google's async/streaming data client
 * issues XHRs with RELATIVE URLs ("/async/folwr?...") and guards them
 * with an anti-redirect check (fWc in the aimh bundle):
 *     (origin(requestUrl) || location.origin)
 *       === origin(xhr.responseURL)
 * For a relative request the left side falls back to location.origin —
 * the Web OS origin under UV — while UV de-proxies responseURL to the
 * real target origin. The origins never match, so at HEADERS_RECEIVED
 * the client throws "HTTP redirect error" and aborts the stream. The
 * AI Mode answer therefore never finishes rendering: the page stays in
 * its pre-completion state ("Transcribing...", most app styles never
 * injected — 3,642 CSS rules vs 5,207 direct) and looks completely
 * unstyled. Measured in the live frame before the fix:
 * location.origin = https://web-os-8z3.pages.dev while the same
 * relative XHR's responseURL origin = https://www.google.com.
 *
 * Fix: right after the existing window.origin override, override the
 * Location prototype's origin getter the same way, so
 * `location.origin` also presents the target origin — consistent with
 * what UV already presents via window.origin and __uv.location.
 * Anchor-based like the other patches: fails the build if the anchor
 * vanishes instead of silently shipping the mismatched origin.
 *
 * Worker guard (added after a measured regression): the handler's
 * hook installer p(o) also runs inside dedicated workers (the SW
 * prepends an importScripts prelude to every proxied worker script),
 * and a worker global has NO `Location` interface — `o.Location` is
 * undefined there, so the unguarded `o.Location.prototype` access
 * threw a TypeError that aborted the whole handler evaluation, the
 * importScripts call, and with it the worker's own script (Scratch's
 * storage fetch-worker died before its first postMessage and the
 * editor stalled at "waiting for project info"). The override is
 * therefore applied only when `o.Location` exists: document contexts
 * (the AI Mode case) get the fix exactly as before, worker contexts
 * skip it and initialise like stock UV.
 */
function patchUvLocationOrigin() {
  const dest = path.join(publicDir, "uv/uv.handler.js");
  let code = readFileSync(dest, "utf8");
  const anchor = 'a.overrideDescriptor(o,"origin",{get:()=>e.location.origin})';
  const patched =
    anchor +
    ',o.Location&&a.overrideDescriptor(o.Location.prototype,"origin",{get:()=>e.location.origin})';
  if (code.includes('o.Location&&a.overrideDescriptor(o.Location.prototype')) {
    console.log("[copy-assets] uv.handler.js: Web OS location-origin patch already present");
    return;
  }
  if (!code.includes(anchor)) {
    throw new Error(
      "[copy-assets] UV location-origin patch anchor not found — the " +
        "Ultraviolet version may have changed. Refusing to ship an " +
        "unpatched handler (location.origin would keep returning the " +
        "proxy origin and origin-guarded streaming clients such as " +
        "Google AI Mode would abort their answer stream).",
    );
  }
  code = code.replace(anchor, patched);
  writeFileSync(dest, code);
  console.log("[copy-assets] uv.handler.js: Web OS location-origin patch applied");
}

/**
 * Web OS patch to the vendored Ultraviolet client + handler
 * (uv.client.js / uv.handler.js): restore MessageEvent.source for
 * cross-frame postMessage between proxied frames (msgsource1).
 *
 * Root cause (measured 2026-11-25, captcha-diag62a..69 + an isolated
 * local repro): UV replaces window.postMessage with a JS wrapper that
 * is an own property OF THE TARGET window, so a cross-frame call like
 * parent.postMessage(...) executes the wrapper — and the native call —
 * in the TARGET window's realm. The browser stamps the delivered
 * MessageEvent's source from the incumbent realm, so the event arrives
 * with source === the RECEIVER's own window instead of the sender.
 * The transferred MessagePorts themselves arrive intact (the whole
 * port conversation works in a direct/naked environment and the blobs
 * demonstrably reach the receiver's port), but sender-validating
 * protocols refuse the channel: reCAPTCHA's demo page checks
 * e.source against the anchor iframe's window, discards the setup,
 * and the verification protocol never starts (anchor times out ->
 * "Could not connect to the reCAPTCHA service"). An isolated repro
 * (two plain same-origin pages, parent window.postMessage replaced
 * by a pass-through JS wrapper) reproduces the exact artifact:
 * eqWindow=true, eqContentWindow=false.
 *
 * Fix: add a MessageEvent "source" descriptor override next to the
 * existing data/origin ones in the client message class, and a
 * handler-side listener that repairs the artifact case: when the
 * native source is the receiving window itself AND the event carries
 * at least one port (channel-setup style messages; genuine self
 * posts such as reCAPTCHA's portless announce are left untouched),
 * look at the related windows (parent + child frames) whose emulated
 * origin equals this frame's emulated origin. If exactly one such
 * window exists, it must be the sender — respondWith it. Zero or
 * multiple candidates: keep the native value (no guessing).
 * Only windows whose href actually carries the UV prefix count:
 * __uv.sourceUrl() resolves non-proxied URLs against the current
 * page's source, so without that guard the (unproxied) Web OS app
 * window would decode to this frame's own origin and false-match
 * as a candidate (measured in captcha-diag71).
 */
function patchUvMessageSource() {
  // --- uv.client.js: capture the native "source" descriptor and add
  // overrideMessageSource() next to overrideMessageData().
  const clientDest = path.join(publicDir, "uv/uv.client.js");
  let client = readFileSync(clientDest, "utf8");
  const ctorAnchor =
    'this.messageData=t.nativeMethods.getOwnPropertyDescriptor(this.messageProto,"data"),this.messageOrigin=t.nativeMethods.getOwnPropertyDescriptor(this.messageProto,"origin")}';
  const ctorPatched =
    'this.messageData=t.nativeMethods.getOwnPropertyDescriptor(this.messageProto,"data"),this.messageOrigin=t.nativeMethods.getOwnPropertyDescriptor(this.messageProto,"origin"),this.messageSource=t.nativeMethods.getOwnPropertyDescriptor(this.messageProto,"source")}';
  const methodAnchor =
    'overrideMessageData(){this.ctx.overrideDescriptor(this.messageProto,"data",{get:(t,r)=>{let e=new a({value:t.call(r)},t,r);return this.emit("data",e),e.intercepted?e.returnValue:e.data.value}})}';
  const methodPatched =
    methodAnchor +
    'overrideMessageSource(){this.ctx.overrideDescriptor(this.messageProto,"source",{get:(t,r)=>{let e=new a({value:t.call(r)},t,r);return this.emit("source",e),e.intercepted?e.returnValue:e.data.value}})}';
  if (client.includes("overrideMessageSource")) {
    console.log("[copy-assets] uv.client.js: Web OS message-source patch already present");
  } else {
    if (!client.includes(ctorAnchor) || !client.includes(methodAnchor)) {
      throw new Error(
        "[copy-assets] UV client message-source patch anchors not found — " +
          "the Ultraviolet version may have changed. Refusing to ship an " +
          "unpatched client (cross-frame MessageEvent.source would stay " +
          "the receiver itself and sender-validating protocols such as " +
          "reCAPTCHA would keep refusing proxied frame channels).",
      );
    }
    client = client.replace(ctorAnchor, ctorPatched).replace(methodAnchor, methodPatched);
    writeFileSync(clientDest, client);
    console.log("[copy-assets] uv.client.js: Web OS message-source patch applied");
  }

  // --- uv.handler.js: call overrideMessageSource() in the boot list
  // and register the "source" repair listener next to the "origin" one.
  const handlerDest = path.join(publicDir, "uv/uv.handler.js");
  let handler = readFileSync(handlerDest, "utf8");
  const bootAnchor = "a.message.overrideMessageData(),";
  const bootPatched = "a.message.overrideMessageData(),a.message.overrideMessageSource(),";
  const originListener =
    'a.message.on("origin",t=>{let r=a.message.messageData.get.call(t.that);typeof r=="object"&&r.__data&&r.__origin&&t.respondWith(r.__origin)})';
  const sourceListener =
    'a.message.on("source",t=>{try{let v=t.data.value;if(!v||v!==o)return;let ps=t.that.ports;if(!ps||!ps.length)return;let emu=w=>{try{let hh=w.location.href;if(!hh||hh.indexOf("/service/")<0)return null;return new URL(e.sourceUrl(hh)).origin}catch(_){return null}};let cand=[];let add=w=>{try{if(w&&w!==o&&emu(w)===e.location.origin&&cand.indexOf(w)<0)cand.push(w)}catch(_){}};add(o.parent);try{for(let i2=0;i2<o.frames.length;i2++)add(o.frames[i2])}catch(_){}try{let ifs=o.document.querySelectorAll("iframe");for(let i3=0;i3<ifs.length;i3++)add(ifs[i3].contentWindow)}catch(_){}if(cand.length===1)t.respondWith(cand[0])}catch(_){}})';
  if (handler.includes("overrideMessageSource")) {
    console.log("[copy-assets] uv.handler.js: Web OS message-source patch already present");
    return;
  }
  if (!handler.includes(bootAnchor) || !handler.includes(originListener)) {
    throw new Error(
      "[copy-assets] UV handler message-source patch anchors not found — " +
        "the Ultraviolet version may have changed. Refusing to ship an " +
        "unpatched handler (MessageEvent.source repair would not be " +
        "wired and reCAPTCHA-style sender validation would keep failing).",
    );
  }
  handler = handler
    .replace(bootAnchor, bootPatched)
    .replace(originListener, originListener + "," + sourceListener);
  writeFileSync(handlerDest, handler);
  console.log("[copy-assets] uv.handler.js: Web OS message-source patch applied");
}

// Bare-Mux shared worker (page <-> service worker transport channel).
copy(pkgFile("@mercuryworkshop/bare-mux", "dist/worker.js"), "baremux/worker.js");

// Epoxy transport (bare-mux transport speaking Wisp + epoxy-tls).
copy(pkgFile("@mercuryworkshop/epoxy-transport", "dist/index.mjs"), "epoxy/index.mjs");

// libcurl transport (bare-mux transport speaking Wisp via libcurl.js —
// a real curl/nghttp2 stack in WASM, wasm embedded as a base64 data URI
// so this single file is self-contained). Served next to the hand-written
// header-format adapter in public/libcurl/adapter.mjs; the adapter is
// what Bare-Mux is pointed at (see src/lib/proxy.ts).
copy(pkgFile("@mercuryworkshop/libcurl-transport", "dist/index.mjs"), "libcurl/index.mjs");

// v86 wasm binaries (the JS engine itself is imported as an ES module).
copy(pkgFile("v86", "build/v86.wasm"), "v86/v86.wasm");
copy(pkgFile("v86", "build/v86-fallback.wasm"), "v86/v86-fallback.wasm");

console.log("[copy-assets] done");
