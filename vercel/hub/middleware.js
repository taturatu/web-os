// tatu777 hub on Vercel (for tatu777.duckdns.org, A-record only host).
// Same reverse-proxy behaviour as ../_worker.js (Cloudflare Pages):
// / -> static hub page, /webos/* etc -> proxied to the real site with
// absolute-path references rewritten to stay under the prefix.
// WebSocket: Vercel Edge Middleware cannot pass through WS upgrades, so
// INCK KING's client is rewritten to connect its wss:// directly to the
// origin worker host instead of location.host.
const ROUTES = {
  webos: "https://qbr7z6h9vvop1415ojbox6k8k.pages.dev",
  ochako: "https://taturatu.github.io/ochako-web",
  inckking: "https://ink-splash.tatukoba115.workers.dev",
  miniagent: "https://mini-agent-jp.pages.dev",
  roulette: "https://roulette-quest-3d.pages.dev",
  utopia: "https://3003-agqzx2p54s4op3c6dci5yk36ne.instabox.tech",
};
const SEGMENTS = [
  "assets", "icons", "sw.js", "manifest.webmanifest", "app-manifest.json",
  "visit", "feedback", "push", "relay", "account", "rx", "uv", "baremux",
  "fetch", "drop", "challenge", "browse", "app", "favicon.svg", "favicon.ico",
  "room-info", "ws", "api", "static", "images", "sounds", "wallpapers",
  "css", "js", "img", "service", "bare", "main.html", "settings.html",
  "books.html", "gams", "p.html", "t.html",
];
const SEG_RE = new RegExp(
  `(["'\`])/(${SEGMENTS.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?=[/"'\`?#\\s]|$)`,
  "g"
);
const HTML_ATTR_RE = /((?:src|href|action|poster)\s*=\s*["'])\/(?!\/)/g;
const CSS_URL_RE = /url\(\s*(["']?)\/(?!\/)/g;
const MANIFEST_RE = /("(?:scope|start_url)"\s*:\s*")\/"/g;

function rewriteText(text, prefix, originBase, isHtml) {
  // SEO: canonical / og:url must keep pointing at the real site, not the hub path.
  const seoTags = [];
  if (isHtml) {
    text = text.replace(/<link[^>]*rel=["']canonical["'][^>]*>|<meta[^>]*property=["']og:url["'][^>]*>/gi, (m) => {
      seoTags.push(m);
      return `<!--seo-tag-${seoTags.length - 1}-->`;
    });
  }
  if (text.includes(originBase)) {
    text = text.split(originBase + "/").join(prefix + "/");
    text = text.split(originBase).join(prefix + "/");
  }
  if (isHtml && /(?:src|href|action|poster)\s*=\s*["']\//.test(text)) {
    text = text.replace(HTML_ATTR_RE, `$1${prefix}/`);
  }
  if (text.includes("url(")) {
    text = text.replace(CSS_URL_RE, `url($1${prefix}/`);
  }
  if (text.includes('"/') || text.includes("'/") || text.includes("`/")) {
    text = text.replace(SEG_RE, `$1${prefix}/$2`);
  }
  if (text.includes('"scope"') || text.includes('"start_url"')) {
    text = text.replace(MANIFEST_RE, `$1${prefix}/"`);
  }
  if (prefix === "/inckking") {
    // WS cannot be proxied here; point the client at the origin host.
    // (Segment rewrite above already turned '/ws' into '/inckking/ws'.)
    text = text.replace(
      /(["'])wss:\/\/\1\s*\+\s*location\.host\s*\+\s*(["'])\/inckking\/ws\2/g,
      "'wss://ink-splash.tatukoba115.workers.dev/ws'"
    );
    text = text.replace(
      /location\.host\s*\+\s*(["'])\/inckking\/ws\1/g,
      '"ink-splash.tatukoba115.workers.dev/ws"'
    );
  }
  seoTags.forEach((tag, i) => { text = text.replace(`<!--seo-tag-${i}-->`, tag); });
  return text;
}

async function proxy(request, prefix, originBase, subPath, url) {
  const upstream = originBase + subPath + url.search;
  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("content-length");
  const init = { method: request.method, headers, redirect: "manual" };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
    init.duplex = "half";
  }
  const resp = await fetch(upstream, init);
  const out = new Headers(resp.headers);
  out.delete("content-encoding");
  out.delete("content-length");
  out.delete("content-security-policy");
  out.delete("x-frame-options");
  const loc = out.get("location");
  if (loc) {
    if (loc.startsWith(originBase)) out.set("location", prefix + loc.slice(originBase.length) || prefix + "/");
    else if (loc.startsWith("/") && !loc.startsWith(prefix + "/")) out.set("location", prefix + loc);
  }
  const cookies = typeof resp.headers.getSetCookie === "function" ? resp.headers.getSetCookie() : [];
  if (cookies.length) {
    out.delete("set-cookie");
    for (const c of cookies) {
      out.append("set-cookie", c.replace(/;\s*Path=\/(?=[;\s]|$)/i, `; Path=${prefix}/`));
    }
  }
  const ct = (resp.headers.get("content-type") || "").toLowerCase();
  const isManifest = /manifest|app-manifest\.json/.test(subPath);
  const needsRewrite =
    ct.includes("html") || ct.includes("css") || ct.includes("javascript") ||
    (isManifest && (ct.includes("json") || ct.includes("manifest")));
  if (needsRewrite && resp.body && request.method !== "HEAD") {
    const text = await resp.text();
    return new Response(rewriteText(text, prefix, originBase, ct.includes("html")), {
      status: resp.status, statusText: resp.statusText, headers: out,
    });
  }
  return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers: out });
}

export const config = {
  matcher: [
    "/webos/:path*",
    "/ochako/:path*",
    "/inckking/:path*",
    "/miniagent/:path*",
    "/roulette/:path*",
    "/utopia/:path*",
    "/room-info",
    "/__ep/:path*",
  ],
};

// Vercel transfer saving (2026-12-29 owner instruction): every route
// that can be probed cross-origin is a last fallback on Vercel. A
// navigation to /<route>/ returns a tiny entrance that probes the
// non-Vercel hub origins and hands off to the first healthy one; only
// when all fail it still hands off to f5.si (2026-12-29: no Vercel proxying)
// Routes without CORS on the hub origins
// (inckking/miniagent/utopia) cannot be probed reliably and keep
// proxying directly.
const ENTRANCE_ROUTES = new Set(["webos", "ochako", "roulette", "inckking", "miniagent", "utopia"]);
const CORS_ROUTES = new Set(["webos", "ochako", "roulette"]);
function entranceHtml(route) {
  return `<!doctype html><html lang="ja"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>起動しています…</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f172a;color:#e2e8f0;font-family:system-ui,sans-serif}</style></head><body><p>起動しています…</p><script>
(function(){var route=${JSON.stringify(route)};var bases=["https://tatu777.f5.si/","https://tatu777.ddnsfree.com/","https://tatu777.pages.dev/"];var suffix=location.search+location.hash;var done=false;
function go(u){if(!done){done=true;location.replace(u);}}
function probe(base){return new Promise(function(resolve){var ctl=("AbortController" in window)?new AbortController():null;var t=setTimeout(function(){if(ctl)ctl.abort();resolve(false);},2500);
fetch(base+route+"/",{cache:"no-store",mode:${CORS_ROUTES.has(route) ? '"cors"' : '"no-cors"'},signal:ctl?ctl.signal:undefined}).then(function(r){return (r.ok||r.type==="opaque")?r.text().then(function(){return true;}).catch(function(){return true;}):false;}).then(function(ok){clearTimeout(t);resolve(!!ok);}).catch(function(){clearTimeout(t);resolve(false);});});}
var results=bases.map(probe);
(function next(i){if(i>=bases.length){go(bases[0]+route+"/"+suffix);return;}
results[i].then(function(ok){if(ok)go(bases[i]+route+"/"+suffix);else next(i+1);});})(0);})();
</script></body></html>`;
}

const KILL_SW = `self.addEventListener("install",function(){self.skipWaiting();});
self.addEventListener("activate",function(e){e.waitUntil((async function(){
try{var ks=await caches.keys();await Promise.all(ks.map(function(k){return caches.delete(k);}));}catch(err){}
try{await self.registration.unregister();}catch(err){}
var cs=await self.clients.matchAll({type:"window"});
cs.forEach(function(c){try{c.navigate(c.url);}catch(err){}});})());});
`;

export default async function middleware(request) {
  const url = new URL(request.url);
  const path = url.pathname;
  // 2026-12-29 emergency: Fast Origin Transfer at 90% of 10GB free tier.
  // Vercel no longer proxies ANY body: navigations get the tiny probe
  // entrance, everything else is a 302 to the Cloudflare hub (f5.si),
  // __ep returns a tiny 503 so clients fall to the next candidate, and
  // sw.js is a kill switch so returning SW users stop pulling assets
  // through this origin. Gate/Pro judgement untouched (relay-side).
  if (path.startsWith("/__ep/")) {
    return new Response('{"error":"moved"}', {
      status: 503,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
  if (path === "/room-info") {
    return Response.redirect(ROUTES.inckking + "/room-info" + url.search, 302);
  }
  const m = path.match(/^\/(webos|ochako|inckking|miniagent|roulette|utopia)(\/.*)?$/);
  if (m) {
    const prefix = "/" + m[1];
    if (!m[2]) {
      return Response.redirect(url.origin + prefix + "/" + url.search, 302);
    }
    if (/\/sw\.js$/.test(m[2])) {
      return new Response(KILL_SW, {
        headers: {
          "content-type": "application/javascript; charset=utf-8",
          "cache-control": "no-cache",
          "service-worker-allowed": prefix + "/",
        },
      });
    }
    if (
      m[2] === "/" && request.method === "GET" &&
      ENTRANCE_ROUTES.has(m[1]) &&
      (request.headers.get("accept") || "").includes("text/html")
    ) {
      return new Response(entranceHtml(m[1]), {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" },
      });
    }
    const q = new URLSearchParams(url.search);
    q.delete("__local");
    const qs = q.toString();
    return Response.redirect(
      "https://tatu777.f5.si" + path + (qs ? "?" + qs : ""), 302);
  }
  return undefined;
}
