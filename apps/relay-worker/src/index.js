// Web OS native-TLS relay.
//
// Why this exists (measured 2026-11-26): the browser-side WASM
// transports (libcurl-WASM / epoxy rustls) have a TLS fingerprint that
// large sites' risk engines reject — Google sign-in lands on
// "This browser or app may not be secure" / the Drive product page,
// Google Search returns the "unusual traffic" sorry page, and x.com
// answers document requests with 403 + empty body. The same requests
// over a native TLS stack pass (Node via the tatu Wisp path returned
// the identifier UI and x.com's real HTML). This Worker terminates the
// target connection with Cloudflare's fetch() — a native TLS stack —
// for an allowlist of hosts, on behalf of the Web OS proxy transport.
//
// Protocol (POST /fetch):
//   request body  = [uint32 BE: meta length][meta JSON][raw body bytes]
//   meta          = { url, method, headers: [[name, value], ...] }
//   response      = HTTP 200, header "x-relay-meta" carrying
//                   base64url(JSON { status, statusText,
//                                    headers: [[name, value], ...] }),
//                   body = the upstream body, streamed verbatim.
//   upstream error = HTTP 502 + "x-relay-error" header, so the client
//                   transport can fall back to the Wisp path.
//
// Gates: the caller's Origin must be in ALLOWED_ORIGINS (same list as
// the Wisp workers), and the target host must be on RELAY_HOSTS below.
// Redirects are NOT followed here (redirect: "manual") — the client
// (Ultraviolet) owns redirect handling, exactly as with Wisp.

/* --- D1-backed KV-compatible store (2026-12-25, owner instruction
 * "他も移したい"): all former SYNC_KV / FEEDBACK_KV records now live
 * in D1 (webos-store, table kv_store(ns,k,v,exp)) so account,
 * session, sync, AirDrop, push, Pro-code, feedback and rating writes
 * no longer consume the KV daily write/list quota (D1 free tier:
 * 100,000 rows written/day vs KV 1,000 writes/day). Existing KV
 * records were migrated; the KV copies are left untouched as a
 * fallback (used only when STORE_DB is unbound). TTL semantics are
 * preserved via the exp column (epoch seconds, filtered on read). */
function d1Store(db, ns) {
  const nowS = () => Math.floor(Date.now() / 1000);
  return {
    async get(k) {
      const r = await db
        .prepare("SELECT v FROM kv_store WHERE ns=? AND k=? AND (exp IS NULL OR exp>?)")
        .bind(ns, k, nowS())
        .first();
      return r ? r.v : null;
    },
    async put(k, v, opts) {
      const exp =
        opts && opts.expirationTtl
          ? nowS() + opts.expirationTtl
          : opts && opts.expiration
            ? opts.expiration
            : null;
      await db
        .prepare(
          "INSERT INTO kv_store(ns,k,v,exp) VALUES(?,?,?,?) ON CONFLICT(ns,k) DO UPDATE SET v=excluded.v, exp=excluded.exp",
        )
        .bind(ns, k, String(v), exp)
        .run();
    },
    async delete(k) {
      await db.prepare("DELETE FROM kv_store WHERE ns=? AND k=?").bind(ns, k).run();
    },
    async list(opts = {}) {
      const prefix = opts.prefix || "";
      const limit = Math.min(opts.limit || 1000, 1000);
      const after = opts.cursor || "";
      const { results } = await db
        .prepare(
          "SELECT k FROM kv_store WHERE ns=? AND k>=? AND k>? AND (exp IS NULL OR exp>?) ORDER BY k LIMIT ?",
        )
        .bind(ns, prefix, after, nowS(), limit + 1)
        .all();
      const rows = (results || []).filter((r) => r.k.startsWith(prefix));
      const page = rows.slice(0, limit);
      const complete = rows.length <= limit;
      return {
        keys: page.map((r) => ({ name: r.k })),
        list_complete: complete,
        cursor: complete ? undefined : page[page.length - 1].k,
      };
    },
    // Bulk read in ONE query (2027-01-01): aggregations used to
    // list() then get() each record sequentially — with D1 that is
    // up to 1,000 round trips and /activity/stats timed out with a
    // Cloudflare 500 (measured ~55 s). Values ride along here.
    async listValues(opts = {}) {
      const prefix = opts.prefix || "";
      const limit = Math.min(opts.limit || 1000, 1000);
      const { results } = await db
        .prepare(
          "SELECT k, v FROM kv_store WHERE ns=? AND k>=? AND k<? AND (exp IS NULL OR exp>?) ORDER BY k LIMIT ?",
        )
        .bind(ns, prefix, prefix + "\ufffd", nowS(), limit)
        .all();
      return (results || [])
        .filter((r) => r.k.startsWith(prefix))
        .map((r) => ({ name: r.k, value: r.v }));
    },
  };
}
/** [{name, value}] for a prefix: one D1 query when available,
 *  bounded-concurrency gets on the KV fallback. */
async function storeListValues(kv, prefix, limit) {
  if (kv && typeof kv.listValues === "function") {
    return kv.listValues({ prefix, limit });
  }
  const list = await kv.list({ prefix, limit });
  const keys = list.keys || [];
  const out = new Array(keys.length);
  let next = 0;
  async function worker() {
    while (next < keys.length) {
      const i = next++;
      out[i] = { name: keys[i].name, value: await kv.get(keys[i].name) };
    }
  }
  await Promise.all(Array.from({ length: Math.min(20, keys.length) }, worker));
  return out.filter((r) => r && r.value);
}
function syncStore(env) {
  return env.STORE_DB ? d1Store(env.STORE_DB, "sync") : env.SYNC_KV;
}
function feedbackStore(env) {
  return env.STORE_DB ? d1Store(env.STORE_DB, "feedback") : env.FEEDBACK_KV;
}
function activityStore(env) {
  // D1 first (2026-12-30): activity batches arrive every ~30s per
  // visitor, so KV writes would burn the daily quota fast.
  return env.STORE_DB ? d1Store(env.STORE_DB, "activity") : env.ACTIVITY_KV || env.FEEDBACK_KV;
}

const RELAY_HOST_SUFFIXES = [
  // Google hosts were REMOVED on 2026-11-26 (user decision after the
  // egress diagnosis): via this relay, Google saw a Cloudflare egress
  // IP (172.71.x) and served the "unusual traffic" sorry page readily.
  // Google traffic now rides Wisp like everything else, exiting from
  // the home IP (203.0.113.10), and the tradeoff (WASM TLS
  // fingerprint vs datacenter IP reputation) is being measured.
  // See web-os-egress-diag-20261126.md.
  "x.com",
  "twitter.com",
  "twimg.com",
  // FxTwitter API (X app 2.0, 2026-11-28): keyless public tweet
  // JSON, reserved as a spare hydration route for the X app's
  // search results. Measured the same day: this relay's egress gets
  // a Cloudflare challenge (403) from fxtwitter, so the app
  // currently hydrates via cdn.syndication.twimg.com (twimg.com
  // above) and only tries fxtwitter directly from the browser.
  "fxtwitter.com",
  // TikTok: the app fetches oEmbed through this relay (user request,
  // 2026-11-26). Suffix match also covers vm./vt. short-link hosts.
  "tiktok.com",
  // tikwm.com: free no-key TikTok feed API. The app fetches it
  // directly (CORS is *), this entry is the fallback path for the
  // scrollable no-login feed (2026-11-26).
  "tikwm.com",
  // Instagram app (W6, 2026-11-26): crawler-UA og/embed fetches for
  // post metadata. Suffix match also covers i./www. subdomains.
  "instagram.com",
  // Instagram media CDN (og:image / mp4 hosts) — allowed so the app
  // can route media through the relay if a direct <img>/<video>
  // reference is blocked in some environment.
  "cdninstagram.com",
  // Yahoo! JAPAN search: the Instagram app's recommend/search
  // pipeline collects public post URLs from its HTML result pages.
  "search.yahoo.co.jp",
];

// Exact-match hosts (suffix matching would be too broad for these).
const RELAY_HOST_EXACT = [
  // Cobalt public instance: keyless Instagram media resolver
  // (POST {"url": <post URL>} -> picker / redirect JSON).
  "api.cobalt.liubquanti.click",
  // Second Cobalt community instance for rotation (added
  // 2026-11-27): the liubquanti instance rate-limits this relay's
  // shared egress (429 measured in bursts), so the Instagram app
  // rotates between instances instead of depending on one.
  "rue-cobalt.xenon.zone",
  // TikTok app (3.13, 2026-11-28): keyless downloader API used
  // as the backup circuit's direct-mp4 resolver (lib/tiktokDl.ts).
  // The API answers CORS *, so the app calls it directly; this
  // entry is only the second leg for when the direct path is
  // unreachable from the user's network. JSON only — the media
  // bytes never ride the relay (they stream from TikTok's CDN).
  "api.siputzx.my.id",
  // YouTube app (2.3, 2026-11-28): Piped / Invidious API hosts.
  // Measured on the user's home network (transix, shared egress IP):
  // direct API calls failed on all 15 Piped hosts — the two that
  // answered at all returned HTTP 500 while the same requests from a
  // datacenter egress returned 200 in the same minutes, i.e. the
  // instances behave differently per client IP. The app therefore
  // retries API calls through this relay (Cloudflare egress) as a
  // second path. Only the small JSON API calls ride the relay; the
  // video bytes themselves are loaded by the <video> element
  // directly from the instances' own stream proxies.
  "api.piped.private.coffee",
  "pipedapi.ducks.party",
  "pipedapi.kavin.rocks",
  "pipedapi.leptons.xyz",
  "pipedapi.nosebs.ru",
  "pipedapi-libre.kavin.rocks",
  "piped-api.privacy.com.de",
  "pipedapi.adminforge.de",
  "api.piped.yt",
  "pipedapi.drgns.space",
  "pipedapi.owo.si",
  "piped-api.codespace.cz",
  "pipedapi.reallyaweso.me",
  "pipedapi.darkness.services",
  "pipedapi.orangenet.cc",
  "yt.chocolatemoo53.com",
  "invidious.tiekoetter.com",
  "inv.nadeko.net",
  "invidious.nerdvpn.de",
  "inv-ygg.nadeko.net",
  "yewtu.be",
  "iv.datura.network",
  "invidious.0011.lt",
  "invidious.jing.rocks",
  "invidious.privacyredirect.com",
  "id.420129.xyz",
  "inv.us.projectsegfau.lt",
  "invidious.reallyaweso.me",
  "invidious.perennialte.ch",
  "inv.vern.cc",
  // YouTube app (2.9, 2026-11-29): re-measurement candidates after
  // the home-network total wipeout of the 2.8 list. Cobalt community
  // instances from the opt-in instances.cobalt.best registry
  // (kwiat/instances) and extra Invidious community hosts. Entries
  // that measure dead stay inert; the app only lists measured-alive
  // hosts.
  "kityune.imput.net",
  "olly.imput.net",
  "nachos.imput.net",
  "sunny.imput.net",
  "blossom.imput.net",
  "noodle.imput.net",
  "cobalt-api.kwiatekmiki.com",
  "cobalt-7.kwiatekmiki.com",
  "cobalt-backend.canine.tools",
  "downloadapi.stuff.solutions",
  "capi.3kh0.net",
  "cobalt-api.meowing.de",
  "cobalt-api.clxxped.lol",
  "invidious.fdn.fr",
  "invidious.protokolla.fi",
  "yt.artemislena.eu",
  "vid.puffyan.us",
  "invidious.flokinet.to",
  "inv.tux.pizza",
  // Service real-app round (2026-11-28): keyless public endpoints
  // measured reachable from the relay egress. niconico's official
  // Snapshot search API (no CORS, so it must ride the relay), note's
  // public v3 search / note APIs (no CORS), Yahoo! News RSS + article
  // HTML (no CORS). amazon / pixiv / reddit are probe entries: their
  // keyless paths were measured dead from other egresses (bot wall /
  // CF challenge / 403) and are re-measured through this relay before
  // any app work; if they stay dead the entries are inert.
  "snapshot.search.nicovideo.jp",
  "note.com",
  "news.yahoo.co.jp",
  "www.amazon.co.jp",
  "www.pixiv.net",
  "www.reddit.com",
];

// Hop-by-hop / framing headers that must not be forwarded verbatim.
const SKIP_REQUEST_HEADERS = new Set([
  "host",
  "content-length",
  "connection",
  "keep-alive",
  "proxy-connection",
  "transfer-encoding",
  "te",
  "trailer",
  "upgrade",
]);

// Response headers dropped from the relayed metadata: the Worker's
// fetch() already decompressed the body, so content-encoding would be
// a lie downstream, and content-length no longer describes the stream.
const SKIP_RESPONSE_HEADERS = new Set([
  "content-length",
  "content-encoding",
  "connection",
  "keep-alive",
  "transfer-encoding",
]);

// In-isolate hit log for /__stats (an isolate serves many requests
// before being recycled, so this is a reliable "was the browser here"
// signal alongside the Cache API copy).
const memLog = [];

/* ================================================================== */
/* Proxy gate (2026-11-28, owner instruction; protocol made           */
/* non-public 2026-11-29)                                              */
/*                                                                     */
/* The Origin gate alone was measured bypassable: curl with a          */
/* spoofed allowlisted Origin pulled real data from /ensemble. And     */
/* every proxy endpoint address sat in the public JS bundle in plain   */
/* text. The gate closes both, and the 2026-11-29 revision removes     */
/* the readable protocol specification from circulation entirely:      */
/*                                                                     */
/*   - Issuance lives under a per-deploy random path segment. The      */
/*     accepted segments come from the GATE_PATH_SEGMENTS binding      */
/*     (current + previous deploy generation), uploaded by             */
/*     upload-relay.py from the deploy-side state file; the legacy     */
/*     fixed path is just one possible segment value and is retired    */
/*     by rotation.                                                    */
/*   - The challenge is an HMAC-signed payload carrying indices        */
/*     into a server-side computation family. The family tables        */
/*     exist ONLY in this file and in the (obfuscated) client          */
/*     issuance module — deliberately not written down anywhere        */
/*     else. The server picks the family member per challenge, so      */
/*     no fixed client-side recipe keeps working, and the family       */
/*     can be re-pointed server-side without a client redeploy.        */
/*   - For the entry-gated editions (the GATE_VERIFY_ORIGINS set:      */
/*     main / Lite / localhost dev), issuance also                     */
/*     requires the entry gate's unlock token in the "x-gate-unlock"   */
/*     header — a script without the entry password cannot use the     */
/*     issuer for those editions at all. Tokens issued that way        */
/*     carry a gate flag in their payload, and the relay data          */
/*     routes demand the flag when the caller's Origin is gated.       */
/*                                                                     */
/* A verified issuance returns (a) a signed access token (30 min       */
/* TTL; no IP in the payload — not enforced, CGN rotation)   */
/* and (b) the Wisp / bridge endpoint map for the caller's Origin.     */
/* The endpoint addresses exist ONLY inside this gated response —      */
/* the bundle ships just this issuer's address.                        */
/*                                                                     */
/* /fetch, /ensemble, /feedback POST and /__stats additionally         */
/* require the access token in the "x-proxy-token" header; the Wisp    */
/* bridges / workers require it in the upgrade path. Issuance is       */
/* rate-limited per IP (in-isolate buckets, same damper pattern as     */
/* the bridges). The signing secret is the PROXY_TOKEN_SECRET          */
/* binding, shared with the bridges / Wisp workers; it never ships     */
/* to clients.                                                         */
/* ================================================================== */

const GATE_TOKEN_TTL_MS = 30 * 60 * 1000;
const GATE_CHALLENGE_TTL_MS = 3 * 60 * 1000;

const GATE_EP = {
  bridge: "wss://web-os-wisp-bridge.example.workers.dev/wisp/",
  twin: "wss://web-os-wisp-proxy.example.workers.dev/wisp/",
  cf: "wss://web-os-wisp-cf.example.workers.dev/wisp/",
  home: "wss://web-os-wisp-home.example.workers.dev/wisp/",
  homecf: "wss://web-os-wisp-homecf.example.workers.dev/wisp/",
  litedirect: "wss://web-os-wisp-litedirect.example.workers.dev/wisp/",
  litebridge: "wss://web-os-wisp-litebridge.example.workers.dev/wisp/",
};

/* The Linux distro image Worker (single-file Range view of the
 * distro parts). Server-side only: it is handed to the shell
 * inside the gate issuance response (gateMapForOrigin below) and
 * from there to the linux host at init — since 2026-12-08 it no
 * longer appears in any shipped client bundle (owner instruction:
 * no operator-identifying hostname readable in the client JS). */
const LINUX_IMG_BASE = "https://web-os-linux-img.example.workers.dev";

// Endpoint fallback chain (2026-12-28): the same bridges are also
// reachable through hub hosts (/<__wisp>/<name>/ forwarding on
// tatu777.f5.si + siblings + ddnsfree + tatu777.pages.dev), for
// networks whose filter blocks workers.dev. Alt entries keep the
// exact flavor pinning (same bridge name) — only the address the
// client dials changes. ToS-restricted hub hosts never forward.
const GATE_ALT_HOSTS = [
  "tatu777.f5.si",
  "ep1.tatu777.f5.si",
  "ep2.tatu777.f5.si",
  "ep3.tatu777.f5.si",
  "ep4.tatu777.f5.si",
  "tatu777.ddnsfree.com",
  "tatu777.pages.dev",
];
function gateMapForOrigin(origin) {
  const ep = (id, label, url) => ({ id, label, url });
  const nameOf = (url) => Object.keys(GATE_EP).find((k) => GATE_EP[k] === url) || null;
  const pair = (primary, fallback) => {
    const alt = [];
    for (const base of [primary, fallback]) {
      const name = nameOf(base.url);
      if (!name) continue;
      for (const host of GATE_ALT_HOSTS) {
        alt.push(ep("alt", base.label, `wss://${host}/__wisp/${name}/wisp/`));
      }
    }
    return { primary, fallback, alt };
  };
  const main = {
    relay: true,
    linuxImg: LINUX_IMG_BASE,
    shell: pair(
      ep("primary", "tatu (InstaBox)", GATE_EP.bridge),
      ep("fallback", "Cloudflare Worker (予備)", GATE_EP.twin),
    ),
    host: pair(
      ep("primary", "tatu (InstaBox)", GATE_EP.bridge),
      ep("fallback", "Cloudflare Worker (予備)", GATE_EP.twin),
    ),
  };
  switch (origin) {
    case "https://web-os-8z3.pages.dev":
    case "https://web-0s-8z3.pages.dev":
    // ChromeOS-dedicated edition (2026-12-09): main-aligned by
    // design — the same bridge pair (MUSE_POLICY=pro on the
    // bridge), the same residential exit rules as the main origin.
    case "https://1ld6dxueab30cuj7zw0x67d8a.pages.dev":
    case "http://localhost:5173":
    case "http://localhost:5174":
    case "http://127.0.0.1:8088":
      return main;
    case "https://ty0sz5mlwa3s6402p1shyuqtq.pages.dev":
      // Lite edition: the same tatu route as main EXCEPT its own
      // bridge twin (web-os-wisp-litebridge, MUSE_POLICY=off).
      // Residential-exit flavor policy (2026-12-07, owner
      // instruction): the residential exit is reachable only from
      // the main flavor and only with a Pro claim — the Lite
      // bridge refuses muse CONNECTs unconditionally, so sharing
      // main's bridge here would have let Lite+Pro through.
      return {
        relay: true,
        linuxImg: LINUX_IMG_BASE,
        shell: pair(
          ep("primary", "tatu (InstaBox)", GATE_EP.litebridge),
          ep("fallback", "Cloudflare Worker (予備)", GATE_EP.twin),
        ),
        host: pair(
          ep("primary", "tatu (InstaBox)", GATE_EP.litebridge),
          ep("fallback", "Cloudflare Worker (予備)", GATE_EP.twin),
        ),
      };
    case "https://iexp6066q94yj0cwbmnrtltay.pages.dev":
      return {
        relay: true,
        linuxImg: LINUX_IMG_BASE,
        shell: pair(
          ep("primary", "Cloudflare Worker (専用)", GATE_EP.cf),
          ep("fallback", "Cloudflare Worker (専用)", GATE_EP.cf),
        ),
        host: pair(
          ep("primary", "Cloudflare Worker (専用)", GATE_EP.cf),
          ep("fallback", "Cloudflare Worker (専用)", GATE_EP.cf),
        ),
      };
    case "https://i8simgsy86wsncnng61o2v8pj.pages.dev":
      return {
        relay: true,
        linuxImg: LINUX_IMG_BASE,
        shell: pair(
          ep("primary", "tatu (InstaBox・direct)", GATE_EP.litedirect),
          ep("fallback", "tatu (InstaBox・direct)", GATE_EP.litedirect),
        ),
        host: pair(
          ep("primary", "tatu (InstaBox・direct)", GATE_EP.litedirect),
          ep("fallback", "tatu (InstaBox・direct)", GATE_EP.litedirect),
        ),
      };
    case "https://qbr7z6h9vvop1415ojbox6k8k.pages.dev":
    // GitHub Pages mirror of this same edition (2026-12-22, owner
    // request): the identical home-flavor build served from
    // taturatu.github.io. Same endpoint map as the canonical origin
    // below — it is the same edition, only the serving host differs.
    case "https://taturatu.github.io":
    // Firebase Hosting mirror of this same edition (2026-12-22,
    // owner request): the identical home-flavor build served from
    // web-os-tatu.web.app / web-os-tatu.firebaseapp.com. Same
    // endpoint map as the canonical origin — same edition, only
    // the serving host differs.
    case "https://web-os-tatu.web.app":
    case "https://web-os-tatu.firebaseapp.com":
    // Vercel Hosting mirror of this same edition (2026-12-23,
    // owner request): the identical home-flavor build served from
    // stage-nine-psi.vercel.app. Same endpoint map as the canonical
    // origin — same edition, only the serving host differs.
    case "https://stage-nine-psi.vercel.app":
    // Hub site copy of this same edition (2026-12-26): identical
    // home-flavor build served under tatu777.f5.si/webos.
    case "https://tatu777.f5.si":
    case "https://tatu777.duckdns.org":
    case "https://tatu777.ndjp.net":
    case "https://tatu777.us.ci":
    case "https://tatu777.cc.cd":
    case "https://tatu777.invite-to.me":
    case "https://tatu777.eu1z.net":
    case "https://tatu777.podu.dev":
    case "https://tatu777.ddnsfree.com":
    case "https://tatu777.mooo.com":
    case "https://ep1.tatu777.f5.si":
    case "https://ep2.tatu777.f5.si":
    case "https://ep3.tatu777.f5.si":
    case "https://ep4.tatu777.f5.si":
    // Apps Script shell edition (2026-12-29): same home-flavor build
    // embedded in the Apps Script project; exact execution origin only.
    case "https://n-33xtj3lqwmaa7sylzqjgnsv5tarmu4nb3zdeljq-0lu-script.googleusercontent.com":
    // Standalone proxy viewer for 「浮気した夫に全部吐かせる」
    // (2026-12-11, owner request): a single-game public site. It
    // takes the same Wisp pinning as the InstaBox-only edition
    // below (tatu direct route, Cloudflare fallback) for its
    // fallback legs; its first leg is the /browse relay (the
    // game preloads ~390 voice clips and was latency-bound on
    // Wisp), whose egress is Cloudflare — never the home/tablet
    // exit either way.
    case "https://934144ec86c3bfd60b6bb1c4f.pages.dev":
      // InstaBox-only flavor: tatu bridge primary, Cloudflare Wisp
      // fallback (owner decision 2026-12-02, superseding the
      // 2026-11-28 "no Cloudflare fallback" pinning: with tatu on a
      // planned-suspend schedule, a tatu-only flavor is unreachable
      // for hours every day). Selection probes the primary first and
      // falls back only when the tatu handshake fails; the fallback
      // worker (web-os-wisp-homecf) terminates Wisp on Cloudflare,
      // so fallback traffic exits from Cloudflare — never via the
      // home connection. relay stays false: the native-TLS relay
      // remains disabled for this flavor, as before.
      return {
        relay: false,
        linuxImg: LINUX_IMG_BASE,
        shell: pair(
          ep("primary", "tatu (InstaBox)", GATE_EP.home),
          ep("fallback", "Cloudflare Worker (予備)", GATE_EP.homecf),
        ),
        host: pair(
          ep("primary", "tatu (InstaBox)", GATE_EP.home),
          ep("fallback", "Cloudflare Worker (予備)", GATE_EP.homecf),
        ),
      };
    default:
      // The proxy-host origin (and anything else allowlisted) gets a
      // token but no endpoint map: the host receives its endpoints
      // from the shell and only needs the token for its own calls.
      return null;
  }
}

/* --- gate crypto helpers (WebCrypto; secret never leaves Workers) --- */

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

async function gateSign(env, kind, payloadB64) {
  const key = await gateKey(env);
  if (!key) return null;
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${kind}:${payloadB64}`),
  );
  return b64urlFromBytes(new Uint8Array(mac));
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function gateSeal(env, kind, payloadObj) {
  const payloadB64 = b64urlFromBytes(new TextEncoder().encode(JSON.stringify(payloadObj)));
  const sig = await gateSign(env, kind, payloadB64);
  if (!sig) return null;
  return `${payloadB64}.${sig}`;
}

async function gateUnseal(env, kind, sealed) {
  if (typeof sealed !== "string") return null;
  const dot = sealed.indexOf(".");
  if (dot <= 0) return null;
  const payloadB64 = sealed.slice(0, dot);
  const sig = sealed.slice(dot + 1);
  const expected = await gateSign(env, kind, payloadB64);
  if (!expected || !timingSafeEqualStr(sig, expected)) return null;
  try {
    return JSON.parse(new TextDecoder().decode(b64urlToBytes(payloadB64)));
  } catch {
    return null;
  }
}

/**
 * Verify an access token for this request (signature + expiry).
 * The payload deliberately carries no IP and none is compared:
 * measured in production, both the sandbox egress and the
 * owner's transix CGN rotate the apparent source address between
 * requests, so an IP-bound token flapped between valid and
 * invalid for genuine clients — and since the token rides in a
 * URL path, a recorded IP would leak to anyone seeing that URL
 * (removed 2026-12-23). Abuse control rests on the signature,
 * the 30-minute TTL, the per-IP issuance caps and the bridges'
 * flow dampers instead.
 */
async function gateTokenPayload(request, env) {
  const token = request.headers.get("x-proxy-token") || "";
  const payload = await gateUnseal(env, "token", token);
  if (!payload || payload.v !== 1) return null;
  if (typeof payload.exp !== "number" || payload.exp <= Date.now()) return null;
  return payload;
}

async function gateTokenValid(request, env) {
  return (await gateTokenPayload(request, env)) !== null;
}

/**
 * Access check for the relay data routes: a valid token, and —
 * when the caller's Origin belongs to an entry-gated edition —
 * the token must have been issued against the entry gate (payload
 * flag "g"). Without this, a token minted through a public
 * edition's open issuance would satisfy the data routes under a
 * spoofed gated Origin, reopening a slice of the old bypass.
 * (GATE_VERIFY_ORIGINS is declared with the gate-verify section
 * below; it is only read at request time.)
 */
async function gateAccessOk(request, env) {
  const payload = await gateTokenPayload(request, env);
  if (!payload) return false;
  const origin = request.headers.get("Origin") || "";
  if (GATE_VERIFY_ORIGINS.includes(origin) && payload.g !== 1) return false;
  return true;
}

/* ================================================================== */
/* Entry-gate unlock tokens — dynamic form (2026-12-13, Wave 7       */
/* encryption leftover, review batch 5 design).                        */
/*                                                                     */
/* Until now the unlock credential was the single static             */
/* GATE_UNLOCK_TOKEN secret: /gate-verify handed it out verbatim     */
/* and every check was a string compare against it, so it could      */
/* never expire and never be revoked per device. The dynamic form    */
/* replaces it with a short-lived HMAC-sealed token (same gateSeal   */
/* machinery and the same PROXY_TOKEN_SECRET signing key the gate    */
/* access tokens use, kind "unlock" for domain separation):          */
/*                                                                     */
/*   payload { v: 2, iat, exp, jti }  — exp is 30 days out, jti is   */
/*   a random per-issuance id. Revoked jtis are recorded in          */
/*   SYNC_KV under "unlock-revoked:<jti>" (POST /gate-unlock/revoke, */
/*   operator-only) so a single device's token can be killed         */
/*   without rotating the secret for everyone.                       */
/*                                                                     */
/* Migration: verification accepts BOTH forms. Devices that          */
/* unlocked before this shipped hold the static token and keep       */
/* working; the next time they pass /gate-verify (password entry     */
/* after expiry / a fresh device) they are issued the dynamic form   */
/* and the static value is never handed out again — except as a      */
/* fallback when sealing is unavailable, so a missing signing        */
/* secret can never break the gate outright. The same verification   */
/* (unlockTokenValid) guards every unlock check: gate issuance       */
/* (handleGateRoute) and manifest/chunk key delivery                 */
/* (handleManifestKey), whether the request arrives directly or      */
/* forwarded by the boot gateway / from a proxy-host origin — the    */
/* proxy data plane in turn only accepts gate access tokens whose    */
/* issuance passed this check (payload flag "g" above).              */
/* ================================================================== */

const UNLOCK_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const UNLOCK_REVOKE_PREFIX = "unlock-revoked:";

function unlockJti() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Issue a dynamic unlock token, or null when sealing is
 *  unavailable (no signing secret configured). */
async function unlockTokenIssue(env) {
  const now = Date.now();
  const payload = { v: 2, iat: now, exp: now + UNLOCK_TOKEN_TTL_MS, jti: unlockJti() };
  const token = await gateSeal(env, "unlock", payload);
  return token ? { token, exp: payload.exp } : null;
}

async function unlockJtiRevoked(env, jti) {
  if (!syncStore(env) || typeof jti !== "string" || jti.length === 0) return false;
  try {
    return (await syncStore(env).get(UNLOCK_REVOKE_PREFIX + jti)) !== null;
  } catch {
    return false;
  }
}

/**
 * Accept a presented unlock credential: the legacy static token
 * (migration path — see the section comment) or a dynamic token
 * whose signature verifies, whose exp is still ahead and whose
 * jti is not revoked.
 */
async function unlockTokenValid(env, presented) {
  if (typeof presented !== "string" || presented.length === 0) return false;
  if (env.GATE_UNLOCK_TOKEN && timingSafeEqualStr(presented, env.GATE_UNLOCK_TOKEN)) {
    return true;
  }
  const payload = await gateUnseal(env, "unlock", presented);
  if (!payload || payload.v !== 2) return false;
  if (typeof payload.exp !== "number" || payload.exp <= Date.now()) return false;
  if (typeof payload.jti !== "string" || payload.jti.length === 0) return false;
  if (await unlockJtiRevoked(env, payload.jti)) return false;
  return true;
}

/**
 * POST /gate-unlock/revoke { jti } or { token } — operator route
 * (not a browser route): authenticated with the BOOT_SECRET
 * binding, the same operator credential the boot gateway forwards
 * with. Records the jti on the revocation list for the remaining
 * lifetime of any token that could carry it. Fails closed when
 * the secret or the KV store is not configured.
 */
async function handleGateUnlockRevoke(request, env) {
  const json = (status, obj) =>
    new Response(JSON.stringify(obj), {
      status,
      headers: { "content-type": "application/json" },
    });
  if (request.method !== "POST") {
    return json(405, { ok: false, error: "method_not_allowed" });
  }
  const presented = request.headers.get("x-boot-secret") || "";
  if (
    !env.BOOT_SECRET ||
    presented.length === 0 ||
    !timingSafeEqualStr(presented, env.BOOT_SECRET)
  ) {
    return json(401, { ok: false, error: "unauthorized" });
  }
  if (!syncStore(env)) {
    return json(503, { ok: false, error: "revocation_store_unavailable" });
  }
  let body;
  try {
    const text = await request.text();
    if (text.length > 4096) throw new Error("too large");
    body = JSON.parse(text);
  } catch {
    return json(400, { ok: false, error: "bad_body" });
  }
  let jti = typeof body?.jti === "string" ? body.jti : "";
  if (!jti && typeof body?.token === "string") {
    const payload = await gateUnseal(env, "unlock", body.token);
    if (payload && typeof payload.jti === "string") jti = payload.jti;
  }
  if (!/^[0-9a-f]{32}$/.test(jti)) {
    return json(400, { ok: false, error: "bad_jti" });
  }
  await syncStore(env).put(UNLOCK_REVOKE_PREFIX + jti, String(Date.now()), {
    expirationTtl: Math.floor(UNLOCK_TOKEN_TTL_MS / 1000) + 86400,
  });
  return json(200, { ok: true });
}

/* --- boot gateway forwarding (2026-12-08) ---
 * The shell's two bootstrap calls (entry-gate verify, manifest
 * key) no longer address this Worker directly: they go to a
 * dedicated gateway (a neutrally named Pages project whose
 * _worker.js is server-side only) which forwards them here only
 * for callers from the Web OS origins, so this Worker's hostname
 * appears in no shipped client bundle. The gateway authenticates
 * its forward with the BOOT_SECRET binding and carries the real
 * caller Origin / client IP in x-boot-* headers; those headers
 * are trusted ONLY when the secret matches. Without a valid
 * secret the headers are ignored and the request is treated as a
 * direct call, exactly as before — the direct path keeps working
 * for already-shipped builds. */
function bootForwardOk(request, env) {
  const presented = request.headers.get("x-boot-secret") || "";
  return !!env.BOOT_SECRET && presented.length > 0 && timingSafeEqualStr(presented, env.BOOT_SECRET);
}

function effectiveOrigin(request, env) {
  if (bootForwardOk(request, env)) return request.headers.get("x-boot-origin") || "";
  return request.headers.get("Origin") || "";
}

function clientIp(request, env) {
  if (bootForwardOk(request, env)) {
    const ip = request.headers.get("x-boot-ip");
    if (ip) return ip;
  }
  return request.headers.get("CF-Connecting-IP") || "unknown";
}

/* --- gate seed / PoW (mirror of lib/proxyGate.ts) --- */

function hexToBytesGate(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function concatBytesGate(...parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

async function sha256Gate(bytes) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

/* --- gate computation family (v2; mirror of the client issuance
 * module in lib/proxyGate.ts, which ships obfuscated). A challenge
 * carries only INDICES into these tables; the tables themselves
 * are part of the non-public protocol and are intentionally not
 * reproduced in any document. A sequence string is read over a
 * small token alphabet naming byte sources available at that
 * stage; "T" always denotes the entry's own tag bytes. --- */

const GATE_FAMILY = {
  init: [
    { tag: "w2-ash", seq: "SRT" },
    { tag: "w2-birch", seq: "TSR" },
    { tag: "", seq: "RSR" },
    { tag: "w2-cedar", seq: "TR" },
  ],
  iter: [
    { tag: "", seq: "SH" },
    { tag: "", seq: "HR" },
    { tag: "", seq: "HSR" },
    { tag: "w2-iota", seq: "SHT" },
  ],
  pow: [
    { tag: "", seq: "NCD" },
    { tag: "", seq: "DB" },
    { tag: "", seq: "DCNCS" },
    { tag: "", seq: "BD" },
  ],
};

const GATE_TE = new TextEncoder();

function gateApplySeq(entry, src) {
  const parts = [];
  for (const ch of entry.seq) {
    if (ch === "T") parts.push(GATE_TE.encode(entry.tag));
    else if (src[ch]) parts.push(src[ch]);
  }
  return concatBytesGate(...parts);
}

async function gateSeedV2(ch) {
  const rnd = hexToBytesGate(ch.rnd);
  const salt = hexToBytesGate(ch.salt);
  let h = await sha256Gate(gateApplySeq(GATE_FAMILY.init[ch.a], { R: rnd, S: salt }));
  const iter = GATE_FAMILY.iter[ch.b];
  for (let i = 0; i < ch.rounds; i++) {
    h = await sha256Gate(gateApplySeq(iter, { H: h, R: rnd, S: salt }));
  }
  return h;
}

async function gatePowDigestV2(ch, seed, nonce) {
  const salt = hexToBytesGate(ch.salt);
  const be = new Uint8Array(4);
  new DataView(be.buffer).setUint32(0, nonce);
  return sha256Gate(
    gateApplySeq(GATE_FAMILY.pow[ch.p], {
      D: seed,
      N: GATE_TE.encode(String(nonce)),
      B: be,
      S: salt,
      C: GATE_TE.encode(":"),
    }),
  );
}

function leadingZeroBitsGate(bytes) {
  let n = 0;
  for (const b of bytes) {
    if (b === 0) {
      n += 8;
      continue;
    }
    let mask = 0x80;
    while (mask && (b & mask) === 0) {
      n += 1;
      mask >>= 1;
    }
    break;
  }
  return n;
}

/* --- issuance rate limits (per IP, in-isolate token buckets) --- */

const gateBuckets = new Map(); // `${kind}:${ip}` -> { tokens, updatedAt }
function gateTake(kind, ip, capacity, refillPerMs, now) {
  const keyName = `${kind}:${ip}`;
  let b = gateBuckets.get(keyName);
  if (!b) {
    b = { tokens: capacity, updatedAt: now };
    gateBuckets.set(keyName, b);
  }
  b.tokens = Math.min(capacity, b.tokens + (now - b.updatedAt) * refillPerMs);
  b.updatedAt = now;
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  if (gateBuckets.size > 10000) {
    for (const [k, v] of gateBuckets) {
      if (now - v.updatedAt > 600000) gateBuckets.delete(k);
    }
  }
  return true;
}

/**
 * Accepted issuance path segments (deploy-rotated). The binding
 * carries the current and previous deploy generations so a flavor
 * built one rotation ago still issues; anything else — including
 * the retired fixed path once rotation has moved past it — does
 * not route at all. The legacy segment value keeps its historical
 * path shape; generated segments live under /x/<segment>.
 */
function acceptedGateSegments(env) {
  return String(env.GATE_PATH_SEGMENTS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function gateRouteKind(pathname, env) {
  for (const seg of acceptedGateSegments(env)) {
    const base = seg === "__token" ? "/__token" : `/x/${seg}`;
    if (pathname === `${base}/challenge`) return "challenge";
    if (pathname === base) return "issue";
  }
  return null;
}

async function handleGateRoute(request, env, cors, originOk, kind) {
  if (!originOk) {
    return new Response("forbidden origin", { status: 403, headers: cors });
  }
  if (!env.PROXY_TOKEN_SECRET) {
    return new Response("gate not configured", { status: 503, headers: cors });
  }
  // Entry-gate linkage (2026-11-29): for the entry-gated editions,
  // issuance additionally requires the entry gate's unlock token.
  // The password itself is never involved here — the client
  // presents the bearer token it already stores from unlocking
  // the entry gate, so genuine users see no extra step, while a
  // script without the password cannot use the issuer for these
  // editions at all. Fail closed when the secret is missing.
  const origin = request.headers.get("Origin") || "";
  let unlocked = false;
  if (GATE_VERIFY_ORIGINS.includes(origin)) {
    if (!env.GATE_UNLOCK_TOKEN) {
      return new Response("gate not configured", { status: 503, headers: cors });
    }
    const presented = request.headers.get("x-gate-unlock") || "";
    if (!(await unlockTokenValid(env, presented))) {
      return new Response("entry gate required", { status: 403, headers: cors });
    }
    unlocked = true;
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Date.now();
  if (kind === "challenge") {
    if (request.method !== "POST") {
      return new Response("method not allowed", { status: 405, headers: cors });
    }
    // Challenge fetch: burst 30, refill 30 / 10 min per IP.
    if (!gateTake("challenge", ip, 30, 30 / 600000, now)) {
      return new Response("too many challenges", { status: 429, headers: cors });
    }
    const rndBytes = crypto.getRandomValues(new Uint8Array(16));
    const saltBytes = crypto.getRandomValues(new Uint8Array(8));
    const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, "0")).join("");
    const payload = {
      v: 2,
      ts: now,
      rnd: hex(rndBytes),
      salt: hex(saltBytes),
      rounds: 700 + Math.floor(Math.random() * 800),
      a: Math.floor(Math.random() * GATE_FAMILY.init.length),
      b: Math.floor(Math.random() * GATE_FAMILY.iter.length),
      p: Math.floor(Math.random() * GATE_FAMILY.pow.length),
      diff: 14 + Math.floor(Math.random() * 2),
    };
    const c = await gateSeal(env, "challenge", payload);
    if (!c) return new Response("gate unavailable", { status: 503, headers: cors });
    return new Response(
      JSON.stringify({
        c,
        rnd: payload.rnd,
        salt: payload.salt,
        rounds: payload.rounds,
        diff: payload.diff,
        sch: { a: payload.a, b: payload.b, p: payload.p },
      }),
      { headers: { "content-type": "application/json", ...cors } },
    );
  }
  if (kind === "issue") {
    if (request.method !== "POST") {
      return new Response("method not allowed", { status: 405, headers: cors });
    }
    // Issuance: burst 8, refill 8 / 10 min per IP. A legitimate
    // client needs one issuance per page context per ~28 minutes
    // (the token is cached until shortly before expiry), so this
    // leaves heavy headroom while capping script-driven supply.
    if (!gateTake("issue", ip, 8, 8 / 600000, now)) {
      return new Response("too many token requests", { status: 429, headers: cors });
    }
    let body;
    try {
      const text = await request.text();
      if (text.length > 4096) throw new Error("too large");
      body = JSON.parse(text);
    } catch (err) {
      return new Response(`bad gate body: ${err}`, { status: 400, headers: cors });
    }
    const ch = await gateUnseal(env, "challenge", body?.c);
    if (
      !ch ||
      ch.v !== 2 ||
      typeof ch.ts !== "number" ||
      now - ch.ts > GATE_CHALLENGE_TTL_MS ||
      ch.ts > now + 60000 ||
      !GATE_FAMILY.init[ch.a] ||
      !GATE_FAMILY.iter[ch.b] ||
      !GATE_FAMILY.pow[ch.p]
    ) {
      return new Response("bad or expired challenge", { status: 401, headers: cors });
    }
    const nonce = Number(body?.nonce);
    if (!Number.isInteger(nonce) || nonce < 0 || nonce > 100000000) {
      return new Response("bad nonce", { status: 400, headers: cors });
    }
    const seed = await gateSeedV2(ch);
    const digest = await gatePowDigestV2(ch, seed, nonce);
    if (leadingZeroBitsGate(digest) < ch.diff) {
      return new Response("proof of work not satisfied", { status: 401, headers: cors });
    }
    const exp = now + GATE_TOKEN_TTL_MS;
    // No IP in the payload (2026-12-23): the token rides in the
    // /pt/<token>/ URL path on WebSocket upgrades, so anything in
    // the payload is readable by whoever sees that URL (history,
    // logs, screenshots). The issuance IP was never compared by
    // any validator (CGN rotation — see gateTokenPayload), so
    // carrying it was pure exposure with no function.
    const tokenPayload = { v: 1, iat: now, exp };
    if (unlocked) tokenPayload.g = 1;
    // Pro linkage (2026-12-05): a valid signed Pro token presented
    // at issuance is folded into the gate token so bridges / Wisp
    // workers can enforce Pro-only hosts server-side. Absent or
    // invalid Pro tokens change nothing (no pro fields at all).
    const rxPayload = await proTokenPayload(request.headers.get("x-rx-token") || "");
    if (rxPayload) {
      tokenPayload.rx = 1;
      tokenPayload.rxExp = rxPayload.exp;
    }
    const token = await gateSeal(env, "token", tokenPayload);
    if (!token) return new Response("gate unavailable", { status: 503, headers: cors });
    return new Response(
      JSON.stringify({ token, exp, endpoints: gateMapForOrigin(request.headers.get("Origin") || "") }),
      { headers: { "content-type": "application/json", ...cors } },
    );
  }
  return new Response("not found", { status: 404, headers: cors });
}

/* ================================================================== */
/* Entry password gate verification (2026-11-28, owner instruction)    */
/*                                                                     */
/* The home-route editions (main / Lite / InstaBox-only) show a        */
/* password gate before the OS boots. The owner ruled that neither     */
/* the password nor any password-derived hash may ship in the site     */
/* bundle (a shipped hash would be brute-forced offline), so the       */
/* check lives here instead:                                           */
/*                                                                     */
/*   POST /gate-verify { password }                                    */
/*     -> 200 { ok: true, token }   token = a dynamic unlock token     */
/*        (2026-12-13, Wave 7: HMAC-sealed, exp + jti, revocable;      */
/*        see the unlock token section). The client stores it on       */
/*        the device; while it stays valid the device is not asked     */
/*        again. The static GATE_UNLOCK_TOKEN secret remains only      */
/*        as the migration / sealing-unavailable fallback.             */
/*     -> 401 { ok: false }         wrong password                     */
/*     -> 429 { ok: false }         per-IP attempt budget exhausted    */
/*     -> 503 { ok: false }         secrets not configured             */
/*                                                                     */
/* The password itself is the GATE_PASSWORD secret binding; both       */
/* secrets are uploaded by upload-relay.py from the local key store    */
/* and never appear in code, the client bundle, or any record. The     */
/* comparison runs over SHA-256 digests with the timing-safe compare   */
/* above, and attempts are throttled with the same per-IP token        */
/* bucket as gate issuance (burst 10, refill 10 / 10 min — a household */
/* shares one egress IP, and a human needs a handful of tries).        */
/*                                                                     */
/* Origin list is route-specific: only the entry-gated editions       */
/* (main / original Lite / localhost dev) are listed. The             */
/* InstaBox-only origin was removed on 2026-11-29 (owner              */
/* instruction): that edition is the public one handed to outside     */
/* users and its traffic structurally never routes through the home   */
/* connection, so its entry gate was removed on the client side too   */
/* (lib/flavor IS_HOME_ROUTE_FLAVOR) and its issuance no longer       */
/* requires — or accepts — the unlock linkage.                        */
/* ================================================================== */

const GATE_VERIFY_ORIGINS = [
  "https://web-os-8z3.pages.dev",
  "https://web-0s-8z3.pages.dev",
  "https://ty0sz5mlwa3s6402p1shyuqtq.pages.dev",
  // ChromeOS-dedicated edition (2026-12-09): entry-gated like the
  // main edition (same GATE_PASSWORD / unlock token).
  "https://1ld6dxueab30cuj7zw0x67d8a.pages.dev",
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:8088",
];

async function handleGateVerify(request, env) {
  const origin = effectiveOrigin(request, env);
  const originOk = GATE_VERIFY_ORIGINS.includes(origin);
  const cors = {
    "Access-Control-Allow-Origin": originOk ? origin : "null",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    Vary: "Origin",
  };
  const json = (status, obj) =>
    new Response(JSON.stringify(obj), {
      status,
      headers: { "content-type": "application/json", ...cors },
    });
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }
  if (request.method !== "POST") {
    return new Response("method not allowed", { status: 405, headers: cors });
  }
  if (!originOk) {
    return new Response("forbidden origin", { status: 403, headers: cors });
  }
  if (!env.GATE_PASSWORD || !env.GATE_UNLOCK_TOKEN) {
    return json(503, { ok: false, error: "gate_not_configured" });
  }
  const ip = clientIp(request, env);
  if (!gateTake("gateverify", ip, 10, 10 / 600000, Date.now())) {
    return json(429, { ok: false, error: "too_many_attempts" });
  }
  let body;
  try {
    const text = await request.text();
    if (text.length > 1024) throw new Error("too large");
    body = JSON.parse(text);
  } catch (err) {
    return new Response(`bad gate-verify body: ${err}`, { status: 400, headers: cors });
  }
  const candidate = typeof body?.password === "string" ? body.password : "";
  const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, "0")).join("");
  const candidateDigest = hex(await sha256Gate(new TextEncoder().encode(candidate)));
  const expectedDigest = hex(await sha256Gate(new TextEncoder().encode(env.GATE_PASSWORD)));
  if (!timingSafeEqualStr(candidateDigest, expectedDigest)) {
    return json(401, { ok: false });
  }
  // Dynamic unlock token (2026-12-13, Wave 7): issue the sealed
  // short-lived form (exp + jti, individually revocable — see the
  // unlock token section above) instead of handing out the static
  // secret. The static token is returned only when sealing is
  // unavailable, so a missing signing secret can never break the
  // gate; verification accepts both forms during the migration.
  const issued = await unlockTokenIssue(env);
  if (issued) {
    return json(200, { ok: true, token: issued.token, exp: issued.exp });
  }
  return json(200, { ok: true, token: env.GATE_UNLOCK_TOKEN });
}

/* ================================================================== */
/* Manifest decryption key delivery (2026-12-01, owner instruction;   */
/* extended to every edition + main chunk key the same day, scope B)   */
/*                                                                     */
/* Every edition's /app-manifest.json is a public static file, and     */
/* the main edition's plaintext What's New notes + app/version map     */
/* were being harvested by a third party watching the site. All        */
/* deploys now ship those fields AES-GCM-encrypted, each edition       */
/* with its OWN key (apps/web-os/scripts/encrypt-manifest.mjs); this   */
/* route hands the caller's edition key out under an edition-          */
/* appropriate check:                                                  */
/*                                                                     */
/*   - Entry-gated editions (main / Lite / localhost dev): the         */
/*     request must present the entry-gate unlock token in the         */
/*     "x-gate-unlock" header (the same bearer <redacted> the gate        */
/*     issuance routes check). Every edition's response also carries   */
/*     its app-chunk decryption key (chunkKey, the per-edition         */
/*     CHUNK_KEY* secret): since 2026-12-03 (encryption re-audit       */
/*     fix A6) every deploy ships its non-shell JS chunks encrypted    */
/*     and the service worker decrypts them with the edition's key.    */
/*   - Ungated editions (CF / InstaBox-only / Lite Direct): there is   */
/*     no password to check, so issuance requires a small proof of     */
/*     work instead: POST /manifest-key/challenge returns an HMAC-     */
/*     sealed, origin-bound, 3-minute challenge; the client answers    */
/*     with a nonce whose SHA-256 over "<salt>.<nonce>" has >= diff    */
/*     leading zero bits. Challenges are single-use (2026-12-03): a    */
/*     redeemed challenge is recorded in SYNC_KV and a second          */
/*     redemption is refused. This is deliberately OBFUSCATION GRADE — */
/*     anyone willing to implement the protocol can obtain the key —   */
/*     but a watcher that merely polls the manifest file (the          */
/*     observed monitoring pattern) gets only ciphertext, and the      */
/*     per-IP buckets cap scripted harvesting.                         */
/*                                                                     */
/*   POST /manifest-key          (gated: header x-gate-unlock)         */
/*   POST /manifest-key          (ungated: JSON { c, nonce })          */
/*   POST /manifest-key/challenge (ungated only)                       */
/*     -> 200 { ok: true, key }   key = the edition's secret (base64)  */
/*     -> 401 { ok: false }       token / proof missing or wrong       */
/*     -> 403 { ok: false }       origin not a manifest-key edition    */
/*     -> 429 { ok: false }       per-IP attempt budget exhausted      */
/*     -> 503 { ok: false }       secrets not configured               */
/* ================================================================== */

const MANIFEST_KEY_FLAVORS = [
  {
    origins: [
      "https://web-os-8z3.pages.dev",
      "https://web-0s-8z3.pages.dev",
      "http://localhost:5173",
      "http://localhost:5174",
      "http://127.0.0.1:8088",
    ],
    secret: "MANIFEST_KEY",
    gated: true,
    chunkSecret: "CHUNK_KEY",
    chunkPrevSecret: "CHUNK_KEY_PREV",
  },
  {
    origins: ["https://ty0sz5mlwa3s6402p1shyuqtq.pages.dev"],
    secret: "MANIFEST_KEY_LITE",
    gated: true,
    chunkSecret: "CHUNK_KEY_LITE",
    chunkPrevSecret: "CHUNK_KEY_LITE_PREV",
  },
  {
    // ChromeOS-dedicated edition (2026-12-09): gated (unlock token),
    // its OWN manifest/chunk key pair like every other edition.
    origins: ["https://1ld6dxueab30cuj7zw0x67d8a.pages.dev"],
    secret: "MANIFEST_KEY_CHROMEOS",
    gated: true,
    chunkSecret: "CHUNK_KEY_CHROMEOS",
    chunkPrevSecret: "CHUNK_KEY_CHROMEOS_PREV",
  },
  {
    origins: ["https://iexp6066q94yj0cwbmnrtltay.pages.dev"],
    secret: "MANIFEST_KEY_CF",
    gated: false,
    chunkSecret: "CHUNK_KEY_CF",
    chunkPrevSecret: "CHUNK_KEY_CF_PREV",
  },
  {
    origins: [
      "https://qbr7z6h9vvop1415ojbox6k8k.pages.dev",
      // GitHub Pages mirror of this edition (2026-12-22): same build,
      // same chunk keys, different serving host.
      "https://taturatu.github.io",
      // Firebase Hosting mirror of this edition (2026-12-22): same
      // build, same chunk keys, different serving host.
      "https://web-os-tatu.web.app",
      "https://web-os-tatu.firebaseapp.com",
      // Vercel Hosting mirror of this edition (2026-12-23): same
      // build, same chunk keys, different serving host.
      "https://stage-nine-psi.vercel.app",
      // Hub site mirror of this edition (2026-12-26).
      "https://tatu777.f5.si",
      "https://tatu777.duckdns.org",
      "https://tatu777.ndjp.net",
      "https://tatu777.us.ci",
      "https://tatu777.cc.cd",
      "https://tatu777.invite-to.me",
      "https://tatu777.eu1z.net",
      "https://tatu777.podu.dev",
      "https://tatu777.ddnsfree.com",
      "https://tatu777.mooo.com",
      "https://ep1.tatu777.f5.si",
      "https://ep2.tatu777.f5.si",
      "https://ep3.tatu777.f5.si",
      "https://ep4.tatu777.f5.si",
      "https://n-33xtj3lqwmaa7sylzqjgnsv5tarmu4nb3zdeljq-0lu-script.googleusercontent.com",
    ],
    secret: "MANIFEST_KEY_HOME",
    gated: false,
    chunkSecret: "CHUNK_KEY_HOME",
    chunkPrevSecret: "CHUNK_KEY_HOME_PREV",
  },
  {
    origins: ["https://i8simgsy86wsncnng61o2v8pj.pages.dev"],
    secret: "MANIFEST_KEY_LITEDIRECT",
    gated: false,
    chunkSecret: "CHUNK_KEY_LITEDIRECT",
    chunkPrevSecret: "CHUNK_KEY_LITEDIRECT_PREV",
  },
];

function manifestKeyFlavor(origin) {
  return MANIFEST_KEY_FLAVORS.find((f) => f.origins.includes(origin)) || null;
}

const MANIFEST_POW_DIFF = 16;
const MANIFEST_POW_TTL_MS = 3 * 60 * 1000;

function manifestKeyCors(origin, flavor) {
  return {
    "Access-Control-Allow-Origin": flavor ? origin : "null",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, x-gate-unlock",
    Vary: "Origin",
  };
}

async function handleManifestKeyChallenge(request, env) {
  const origin = effectiveOrigin(request, env);
  const flavor = manifestKeyFlavor(origin);
  const cors = manifestKeyCors(origin, flavor);
  const json = (status, obj) =>
    new Response(JSON.stringify(obj), {
      status,
      headers: { "content-type": "application/json", ...cors },
    });
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }
  if (request.method !== "POST") {
    return new Response("method not allowed", { status: 405, headers: cors });
  }
  if (!flavor || flavor.gated) {
    return json(403, { ok: false, error: "pow_not_available_for_origin" });
  }
  if (!env[flavor.secret] || !env.PROXY_TOKEN_SECRET) {
    return json(503, { ok: false, error: "manifest_key_not_configured" });
  }
  const ip = clientIp(request, env);
  if (!gateTake("mkeychal", ip, 20, 20 / 600000, Date.now())) {
    return json(429, { ok: false, error: "too_many_attempts" });
  }
  const saltBytes = crypto.getRandomValues(new Uint8Array(8));
  const salt = [...saltBytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const payload = { v: 1, origin, ts: Date.now(), salt, diff: MANIFEST_POW_DIFF };
  const c = await gateSeal(env, "mkeychal", payload);
  if (!c) {
    return json(503, { ok: false, error: "manifest_key_not_configured" });
  }
  return json(200, { ok: true, c, salt, diff: MANIFEST_POW_DIFF });
}

async function handleManifestKey(request, env) {
  const origin = effectiveOrigin(request, env);
  const flavor = manifestKeyFlavor(origin);
  const cors = manifestKeyCors(origin, flavor);
  const json = (status, obj) =>
    new Response(JSON.stringify(obj), {
      status,
      headers: { "content-type": "application/json", ...cors },
    });
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }
  if (request.method !== "POST") {
    return new Response("method not allowed", { status: 405, headers: cors });
  }
  if (!flavor) {
    return new Response("forbidden origin", { status: 403, headers: cors });
  }
  if (!env[flavor.secret] || (flavor.gated && !env.GATE_UNLOCK_TOKEN)) {
    return json(503, { ok: false, error: "manifest_key_not_configured" });
  }
  const ip = clientIp(request, env);
  if (!gateTake("manifestkey", ip, 10, 10 / 600000, Date.now())) {
    return json(429, { ok: false, error: "too_many_attempts" });
  }
  if (flavor.gated) {
    const presented = request.headers.get("x-gate-unlock") || "";
    if (!(await unlockTokenValid(env, presented))) {
      return json(401, { ok: false });
    }
    const out = { ok: true, key: env[flavor.secret] };
    Object.assign(out, await chunkKeyFields(env, flavor));
    return json(200, out);
  }
  // Ungated editions: redeem a proof-of-work challenge.
  let body;
  try {
    const text = await request.text();
    if (text.length > 4096) throw new Error("too large");
    body = JSON.parse(text);
  } catch {
    return json(400, { ok: false, error: "bad_body" });
  }
  const ch = await gateUnseal(env, "mkeychal", body?.c);
  const now = Date.now();
  if (
    !ch ||
    ch.v !== 1 ||
    ch.origin !== origin ||
    typeof ch.ts !== "number" ||
    now - ch.ts > MANIFEST_POW_TTL_MS ||
    ch.ts > now + 60000 ||
    typeof ch.salt !== "string" ||
    typeof ch.diff !== "number"
  ) {
    return json(401, { ok: false, error: "bad_or_expired_challenge" });
  }
  const nonce = Number(body?.nonce);
  if (!Number.isInteger(nonce) || nonce < 0 || nonce > 100000000) {
    return json(400, { ok: false, error: "bad_nonce" });
  }
  const digest = await sha256Gate(new TextEncoder().encode(`${ch.salt}.${nonce}`));
  if (leadingZeroBitsGate(digest) < ch.diff) {
    return json(401, { ok: false, error: "proof_of_work_not_satisfied" });
  }
  /* Single-use challenges (2026-12-03, encryption re-audit fix):
   * until now the same sealed challenge could be redeemed repeatedly
   * with different valid nonces until it expired. Record each
   * redeemed challenge (by SHA-256 of the sealed string) in SYNC_KV
   * and refuse a second redemption. The marker outlives the
   * challenge TTL (600 s > 180 s) so a replay inside the validity
   * window is always caught. KV is eventually consistent, so two
   * redemptions racing within the same instant could both pass —
   * accepted at this route's obfuscation grade; sequential replays
   * (the measured case) are refused. When SYNC_KV is not bound the
   * route keeps its previous behaviour rather than failing closed
   * on a missing binding. */
  if (syncStore(env)) {
    const cDigest = await sha256Gate(new TextEncoder().encode(String(body.c)));
    const cHex = [...cDigest].map((b) => b.toString(16).padStart(2, "0")).join("");
    const usedKey = `mkey-used:${cHex}`;
    // Store-outage hardening (2026-12-31): the single-use marker is
    // best-effort. When the store is unavailable (e.g. the KV daily
    // write quota is exhausted) a failed get/put must not turn key
    // delivery into a 500 — the proof of work above and the per-IP
    // bucket still gate issuance, so proceed and issue the key. A
    // marker that IS readable still refuses a replay, exactly as
    // before; only an unreadable/unwritable store degrades to the
    // pre-single-use behaviour for the challenge's 3-minute life.
    let alreadyRedeemed = false;
    try {
      alreadyRedeemed = !!(await syncStore(env).get(usedKey));
    } catch {
      /* marker unreadable: proceed with issuance */
    }
    if (alreadyRedeemed) {
      return json(401, { ok: false, error: "challenge_already_redeemed" });
    }
    try {
      await syncStore(env).put(usedKey, "1", { expirationTtl: 600 });
    } catch {
      /* marker unwritable (quota/outage): proceed with issuance */
    }
  }
  const out = { ok: true, key: env[flavor.secret] };
  Object.assign(out, await chunkKeyFields(env, flavor));
  return json(200, out);
}

/**
 * The chunk-key fields of a /manifest-key response (2026-12-13,
 * Wave 7: per-build chunk key rotation, review batch 5 design).
 *
 * Each edition's chunk key now rotates per build. The relay hands
 * out TWO generations — the current key and, when the previous
 * generation's secret (CHUNK_KEY*_PREV) is bound, the previous
 * one — so chunks retained from the last build stay decryptable
 * while the new build's chunks use the new key. Every chunk
 * carries the generation id of its key (scripts/encrypt-chunks
 * stamps it into the WOSENC03 header); the id is the first 4 bytes
 * of SHA-256 over the raw key bytes, hex — a fingerprint, not key
 * material, safe to hand out alongside the keys themselves. The
 * SW keeps both generations and picks by that id (public/sw.js);
 * WOSENC01/02 chunks carry no id and are tried against the
 * current key first, then the previous one.
 *
 * chunkKeyPrev is present (null when no previous generation is
 * bound) whenever chunkKey is, so clients can treat the field as
 * authoritative and drop a stale stored previous key.
 */
async function chunkKeyId(keyB64) {
  try {
    const bin = atob(keyB64);
    if (bin.length !== 32) return null;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const digest = await sha256Gate(bytes);
    return [...digest.slice(0, 4)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

async function chunkKeyFields(env, flavor) {
  const out = {};
  if (!flavor.chunkSecret || !env[flavor.chunkSecret]) return out;
  out.chunkKey = env[flavor.chunkSecret];
  out.chunkKeyId = await chunkKeyId(env[flavor.chunkSecret]);
  out.chunkKeyPrev = null;
  out.chunkKeyPrevId = null;
  if (flavor.chunkPrevSecret && env[flavor.chunkPrevSecret]) {
    out.chunkKeyPrev = env[flavor.chunkPrevSecret];
    out.chunkKeyPrevId = await chunkKeyId(env[flavor.chunkPrevSecret]);
  }
  return out;
}

function hostAllowed(hostname) {
  const host = hostname.toLowerCase();
  if (RELAY_HOST_EXACT.includes(host)) return true;
  return RELAY_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith("." + suffix),
  );
}

/* ================================================================== */
/* General browsing relay (POST /browse, 2026-12-08, owner request)   */
/*                                                                    */
/* A Wisp-independent second path for the Web OS Browser: same frame  */
/* protocol as /fetch, but instead of the app allowlist above it      */
/* accepts general web hosts and enforces the route policies the      */
/* Wisp bridges enforce on CONNECT packets, so this path can never    */
/* become a side door around them:                                    */
/*   - muse hosts (muse.ai / *.metaaivm.com): always refused. Muse  */
/*     traffic is pinned to the main flavor + Pro claim + the         */
/*     residential exit over Wisp; this Worker's egress is            */
/*     Cloudflare, which is never that exit.                          */
/*   - Pro-required hosts (youtube.com / youtube-nocookie.com /       */
/*     tiktok.com, subdomains included): require a live Pro claim     */
/*     (rx) in the caller's gate token — the same payload check the   */
/*     bridges run (payloadIsPro there).                              */
/*   - Private / loopback / link-local targets: refused (SSRF         */
/*     guard). IP literals are checked numerically; "localhost" and   */
/*     *.local / *.internal names are refused outright.               */
/* Everything else is fetched with this Worker's native TLS and       */
/* streamed back exactly like /fetch (redirects stay manual — the     */
/* client owns them). Known limits of this path, by construction:     */
/* HTTP only (WebSockets still ride Wisp), Cloudflare egress (sites   */
/* that block datacenter IPs or are themselves Cloudflare-hosted may  */
/* refuse), and the request body is buffered (no streaming uploads).  */
/* ================================================================== */

function browseHostIsOrSubdomain(host, suffix) {
  return host === suffix || host.endsWith("." + suffix);
}

function browseIsMuseHost(host) {
  return (
    browseHostIsOrSubdomain(host, "muse.ai") ||
    browseHostIsOrSubdomain(host, "metaaivm.com")
  );
}

function browseIsProRequiredHost(host) {
  return (
    browseHostIsOrSubdomain(host, "youtube.com") ||
    browseHostIsOrSubdomain(host, "youtube-nocookie.com") ||
    browseHostIsOrSubdomain(host, "tiktok.com")
  );
}

function browseIpv4Blocked(ip) {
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

function browseTargetBlocked(host) {
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (host.endsWith(".local") || host.endsWith(".internal")) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return browseIpv4Blocked(host);
  if (host.includes(":")) {
    // IPv6 literal: only refuse the well-known non-public ranges;
    // Cloudflare's fetch() refuses the rest of the local space too.
    const h = host.toLowerCase();
    if (h === "::1" || h === "::") return true;
    if (h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd")) return true;
    if (h.startsWith("::ffff:")) {
      const tail = h.slice("::ffff:".length);
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(tail)) return browseIpv4Blocked(tail);
      return true;
    }
    return false;
  }
  return false;
}

/** Same claim check the Wisp bridges run on their gate payloads. */
function browsePayloadIsPro(payload) {
  if (!payload || payload.rx !== 1) return false;
  return typeof payload.rxExp === "number" && payload.rxExp > Date.now();
}

/**
 * Policy for one /browse target. Returns the x-relay-error value to
 * refuse with, or null when the fetch may proceed.
 */
function browsePolicyError(hostname, gatePayload) {
  let host = String(hostname || "").toLowerCase();
  // new URL().hostname keeps the brackets on IPv6 literals
  // ("[::1]"); strip them or every IPv6 comparison in
  // browseTargetBlocked misses and the check is a no-op.
  if (host.startsWith("[") && host.endsWith("]")) host = host.slice(1, -1);
  // A trailing dot is the same host ("youtube.com." === "youtube.com")
  // but string-suffix checks miss it — strip it before classifying
  // (review #7, same fix as the Wisp paths).
  if (host.endsWith(".")) host = host.slice(0, -1);
  if (!host) return "bad-url";
  if (browseIsMuseHost(host)) return "host-blocked";
  if (browseTargetBlocked(host)) return "host-blocked";
  if (browseIsProRequiredHost(host) && !browsePayloadIsPro(gatePayload)) {
    return "pro-required";
  }
  return null;
}

/* /browse upstream limits (Wave 7, 2026-12-13): without these, a
 * slow or endless upstream ties up the Worker and an unbounded
 * body is streamed straight through to the client. The timeout
 * covers connect + headers (it is released once the headers are
 * in); the size cap is enforced while streaming the body (see the
 * /browse branch of the shared /fetch handler), so a lying or
 * absent content-length cannot smuggle an oversized body past it.
 * dl-stream2 (2026-12-15): file-download responses are exempt
 * from the page cap and stream through instead — see
 * browseResponseIsDownload / BROWSE_DOWNLOAD_MAX_BYTES below.
 * browse-stream (2026-12-16): ordinary responses stream through
 * the same way (the Wave 7 whole-body buffered read is gone) —
 * see the browse-stream comment in the handler. */
const BROWSE_TIMEOUT_MS = 20000;
const BROWSE_MAX_RESPONSE_BYTES = 10 * 1024 * 1024;

/* Download streaming for /browse (dl-stream2, 2026-12-15): the
 * Wave 7 page cap (10MB, buffered) made every real file download
 * over this path fail — gigafile's 29.6MB attachment was refused
 * with 413 before a byte was read. Responses that are file
 * downloads therefore stream straight through like /fetch, with
 * two bounds kept: the connect+headers timeout above, and a hard
 * byte ceiling enforced WHILE streaming (an endless upstream
 * still cannot run forever; exceeding the ceiling errors the
 * stream, so the client sees a failed download, never a silently
 * truncated file). The download test mirrors the service
 * worker's attachment rules (public/sw.js): an attachment
 * disposition, a download content type, or a download extension
 * on the target path — HTML is never treated as a download. */
const BROWSE_DOWNLOAD_MAX_BYTES = 1024 * 1024 * 1024;
const BROWSE_DL_EXTENSIONS = new Set([
  "zip", "pdf", "png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico",
  "mp4", "webm", "mov", "mp3", "wav", "ogg", "flac",
  "exe", "msi", "dmg", "iso", "img", "apk", "deb", "rpm",
  "tar", "gz", "tgz", "bz2", "xz", "7z", "rar",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "csv", "txt",
  "json", "xml", "epub", "torrent", "bin",
]);
const BROWSE_DL_CONTENT_TYPES = new Set([
  "application/zip", "application/octet-stream", "application/pdf",
  "application/x-7z-compressed", "application/x-rar-compressed",
  "application/x-tar", "application/gzip", "application/x-bzip2",
  "application/x-xz", "application/vnd.android.package-archive",
  "application/x-msdownload", "application/x-msdos-program",
  "application/x-apple-diskimage", "application/x-iso9660-image",
  "application/epub+zip",
]);

function browseResponseIsDownload(headers, targetUrl) {
  const disposition = headers.get("content-disposition") || "";
  if (/^\s*attachment/i.test(disposition)) return true;
  if (/^\s*inline/i.test(disposition)) return false;
  const contentType = (headers.get("content-type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (contentType === "text/html" || contentType === "application/xhtml+xml") {
    return false;
  }
  if (BROWSE_DL_CONTENT_TYPES.has(contentType)) return true;
  try {
    const seg = new URL(targetUrl).pathname.split("/").pop() ?? "";
    const dot = seg.lastIndexOf(".");
    if (dot > 0) return BROWSE_DL_EXTENSIONS.has(seg.slice(dot + 1).toLowerCase());
  } catch {
    /* undecodable URL — not a download */
  }
  return false;
}

/** Pass a body through, erroring the stream once `limit` bytes pass. */
function capStreamBytes(body, limit) {
  if (!body) return body;
  let seen = 0;
  const limiter = new TransformStream({
    transform(chunk, controller) {
      seen += chunk.byteLength;
      if (seen > limit) {
        controller.error(new Error("download exceeds relay ceiling"));
        return;
      }
      controller.enqueue(chunk);
    },
  });
  return body.pipeThrough(limiter);
}

function b64urlEncode(bytes) {  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Slim an EnsembleData TikTok keyword-search response to the
 *  field subset the Web OS TikTok client reads (parseAweme in
 *  lib/tiktokEnsemble.ts). Returns null when the shape is not
 *  the expected one (error payloads pass through verbatim). */
function slimEnsembleSearch(j) {
  if (!j || typeof j !== "object") return null;
  if (typeof j.detail === "string") return null; // error shape: verbatim
  const data = j.data;
  if (!data || !Array.isArray(data.data)) return null;
  const first = (v) => {
    const list = v && typeof v === "object" ? v.url_list : null;
    if (!Array.isArray(list)) return undefined;
    const s = list.find((u) => typeof u === "string" && u.length > 0);
    return s ? { url_list: [s] } : undefined;
  };
  const items = data.data.map((raw) => {
    const aw = (raw && typeof raw === "object" ? raw.aweme_info ?? raw : null) || {};
    const video = aw.video && typeof aw.video === "object" ? aw.video : {};
    const stats = aw.statistics && typeof aw.statistics === "object" ? aw.statistics : {};
    const author = aw.author && typeof aw.author === "object" ? aw.author : {};
    const music = aw.music && typeof aw.music === "object" ? aw.music : {};
    return {
      aweme_info: {
        aweme_id: aw.aweme_id,
        desc: aw.desc,
        region: aw.region,
        is_ads: aw.is_ads,
        image_post_info: aw.image_post_info ? {} : undefined,
        images: Array.isArray(aw.images) && aw.images.length > 0 ? [1] : undefined,
        duration: aw.duration,
        video: {
          play_addr: first(video.play_addr),
          cover: first(video.cover),
          origin_cover: first(video.origin_cover),
          duration: video.duration,
        },
        statistics: {
          digg_count: stats.digg_count,
          comment_count: stats.comment_count,
          share_count: stats.share_count,
          play_count: stats.play_count,
        },
        author: {
          unique_id: author.unique_id,
          nickname: author.nickname,
          avatar_thumb: first(author.avatar_thumb),
        },
        // v3.14 (2026-11-29): TikTok's own AIGC label, passed
        // through (booleans/numbers only) so the client can drop
        // AI-generated posts from the feed. Measured live: the
        // upstream aweme_info carries aigc_info on every post.
        aigc_info:
          aw.aigc_info && typeof aw.aigc_info === "object"
            ? {
                created_by_ai: aw.aigc_info.created_by_ai === true,
                aigc_label_type:
                  typeof aw.aigc_info.aigc_label_type === "number"
                    ? aw.aigc_info.aigc_label_type
                    : undefined,
              }
            : undefined,
        music: { title: music.title, author: music.author },
      },
    };
  });
  return { data: { nextCursor: data.nextCursor, data: items } };
}

/* ================================================================== */
/* X API gateway (2026-11-29, X app 2.2; primary upstream migrated   */
/* to TwittrAPI 2026-12-02, owner-approved, twitterapi.io kept as     */
/* the automatic fallback)                                              */
/*                                                                     */
/* The X app's "おすすめ" feed is built from a metered Top search:    */
/* real engagement metrics (views / likes / reposts) for the posts     */
/* under Japan's top trends — data the keyless routes cannot           */
/* provide (the syndication route has no view or repost counts,        */
/* and X's own For You timeline is not guest-accessible).              */
/*                                                                     */
/* Primary: TwittrAPI (api.twittrapi.com, X-API-KEY header, key in     */
/* the TWITTRAPI_KEY secret). Measured live 2026-12-02 before the      */
/* migration: $0.0001 per call ($0.0006 per feed generation vs          */
/* ~$0.0195 on twitterapi.io, ~1/32), and the search response carried  */
/* views plus every other engagement count on 100% of 80 sampled       */
/* tweets. Its shapes differ from twitterapi.io's, so this route       */
/* normalizes BOTH upstreams into the one slim shape the X client      */
/* reads (see slimXapiTweet / slimTwittrTweet). If TwittrAPI fails     */
/* for any reason — network error, timeout, non-2xx (incl. balance     */
/* exhaustion), or an unparseable body — the SAME request is retried   */
/* against twitterapi.io before anything is reported to the client,    */
/* so an upstream outage never hard-fails the feed.                    */
/*                                                                     */
/* Fallback: twitterapi.io (api.twitterapi.io, x-api-key header, key   */
/* in the TWITTERAPI_KEY secret). Its credit meter is steep             */
/* (15 credits per returned tweet; the free starter grant was          */
/* 10,000 credits ≈ 666 tweets — measured 2026-11-29: one trends       */
/* call + two Top searches returning 42 tweets cost 795 credits),       */
/* which is why it is no longer the primary; it stays wired so the     */
/* migration is reversible by simply unsetting TWITTRAPI_KEY.          */
/*                                                                     */
/* Shared discipline (both upstreams):                                 */
/*   - The keys live ONLY here as secret bindings (uploaded by         */
/*     upload-relay.py from the local key store); the client           */
/*     bundle never carries either.                                    */
/*   - Actions are a fixed pair — { action: "trends" } (Japan,         */
/*     woeid 23424856) and { action: "search", query } (Top             */
/*     only) — so the route cannot become a general proxy.             */
/*   - Upstream calls are SERIALIZED per isolate. The gap before a     */
/*     call depends on its provider: twitterapi.io's free tier         */
/*     allows 0.2 QPS (1 request / 5 s) and back-to-back calls         */
/*     were measured to draw 429s, so its calls keep >= 5.5 s          */
/*     spacing; TwittrAPI is priced per call with no such QPS cap      */
/*     (measured), so its calls use a short 1.2 s gap — with its        */
/*     measured 4-10 s latency a full feed build (1 trends + ~5        */
/*     searches) stays well inside the client's 60 s per-call          */
/*     timeout. Each upstream fetch also carries a 25 s abort          */
/*     timeout so a hung provider falls back instead of stalling.      */
/*   - Responses are slimmed to the fields the X client reads          */
/*     (a raw search page is ~170 KB; the slim form is a few            */
/*     tens of KB) and cached for 30 minutes in the Cache API           */
/*     (per-PoP, best-effort — the client's 30-minute on-device         */
/*     cache is the primary saver). A cache hit costs zero              */
/*     upstream calls and skips the queue entirely. The cache is        */
/*     shared across providers: whichever upstream answered, the        */
/*     normalized result is what gets cached.                          */
/*   - When BOTH upstreams fail, the last failure's status passes      */
/*     through with a small JSON error body so the client can          */
/*     classify (credit exhaustion / rate limit -> park this route     */
/*     and fall back to the keyless Yahoo-edited feed).                */
/*                                                                     */
/* 2026-12-03 chain extension (owner-approved): the feed was found   */
/* broken in production (0 cards) — twitterapi.io's free credit is   */
/* exhausted (provider alert 2026-12-02) and TwittrAPI no longer     */
/* served as primary. Two pre-registered free-credit upstreams were  */
/* wired in and now form the chain, in this order:                   */
/*   1. TwitterAPIs.com (api.twitterapis.com, Bearer, secret          */
/*      TWITTERAPIS_KEY; $0.0008/call, $0.50 free credit, no expiry;  */
/*      snake_case dialect — see slimTapis* below).                   */
/*   2. GetXAPI (api.getxapi.com, Bearer, secret GETXAPI_KEY;         */
/*      $0.001/call on advanced_search v1, $0.10 free credit, no      */
/*      expiry; twitterapi.io-shaped — see slimGetx* below).          */
/* TwittrAPI and twitterapi.io are parked (not attempted); their     */
/* slim code and bindings remain so either can be restored by        */
/* re-adding its attempt entry. The 30-minute shared cache is        */
/* unchanged and stays the main spend guard for these small free     */
/* balances (~6 upstream calls per feed generation, cached across    */
/* providers), so no per-provider cache split was needed.            */
/* ================================================================== */

const XAPI_TRENDS_URL =
  "https://api.twitterapi.io/twitter/trends?woeid=23424856&count=30";
const XAPI_SEARCH_BASE = "https://api.twitterapi.io/twitter/tweet/advanced_search";
const TWITTR_TRENDS_URL = "https://api.twittrapi.com/trends/23424856";
const TWITTR_SEARCH_BASE = "https://api.twittrapi.com/search";
const TAPIS_TRENDS_URL =
  "https://api.twitterapis.com/twitter/trends?woeid=23424856";
const TAPIS_SEARCH_BASE = "https://api.twitterapis.com/twitter/tweet/advanced_search";
const GETX_TRENDS_URL = "https://api.getxapi.com/twitter/trends?woeid=23424856";
const GETX_SEARCH_BASE = "https://api.getxapi.com/twitter/tweet/advanced_search";
const XAPI_CACHE_TTL_S = 30 * 60;
const XAPI_GAP_TWITTERAPI_MS = 5500;
const XAPI_GAP_TWITTR_MS = 1200;
const XAPI_GAP_TAPIS_MS = 1200;
const XAPI_GAP_GETX_MS = 1500;
const XAPI_UPSTREAM_TIMEOUT_MS = 25000;
/* Throttle handling for the metered upstreams (revised
 * 2026-12-08 after a local replica of this Worker captured the
 * real upstream bodies, which the route itself drops by design):
 * both providers throttle with explicit retry hints, on very
 * different scales. GetXAPI answers 429 {"error":"Please try
 * again shortly.","retry_after":1} even on first contact, while
 * TwitterAPIs search answers 503 {"error":"no_capacity",
 * "retry_after_seconds":56..120} whenever its read capacity is
 * saturated (its trends/replies endpoints are unaffected, and a
 * direct call minutes earlier succeeded — the capacity is a
 * provider-global window that opens and closes over minutes).
 * A bare fall-through therefore left the /xapi search step —
 * and with it the X app's primary feed — failing whenever the
 * window was shut. The attempt loop now honours short retry
 * hints in-request (enough for GetXAPI's 1-second windows and
 * brief TwitterAPIs blips), and when a request still fails
 * throttled, a background warmer (waitUntil) keeps retrying
 * patiently and fills the shared 30-minute cache for the next
 * caller — the long TwitterAPIs windows are deliberately NOT
 * waited out inside a client request. Only a success consumes
 * provider credit. */
const XAPI_THROTTLE_WAIT_CAP_MS = 10000;
const XAPI_THROTTLE_BUDGET_MS = 20000;
const XAPI_THROTTLE_DEFAULT_WAITS_MS = [3000, 8000];
let xapiChain = Promise.resolve();
let xapiLastAt = 0;

function xapiSerialize(fn, gapMs = XAPI_GAP_TWITTERAPI_MS) {
  const run = async () => {
    const wait = Math.max(0, xapiLastAt + gapMs - Date.now());
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    xapiLastAt = Date.now();
    return fn();
  };
  const p = xapiChain.then(run, run);
  xapiChain = p.then(
    () => {},
    () => {},
  );
  return p;
}

async function xapiCacheGet(keyUrl) {
  try {
    const hit = await caches.default.match(keyUrl);
    if (!hit) return null;
    return await hit.text();
  } catch {
    return null;
  }
}

async function xapiCachePut(keyUrl, text) {
  try {
    await caches.default.put(
      keyUrl,
      new Response(text, {
        headers: {
          "content-type": "application/json",
          "cache-control": `public, max-age=${XAPI_CACHE_TTL_S}`,
        },
      }),
    );
  } catch {
    /* cache is best-effort */
  }
}

function xapiNum(v) {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Slim one twitterapi.io tweet object to the subset the X client
 *  reads (mirrors the legacy GraphQL shapes XApp already parses:
 *  entities with indices, extended media with video variants).
 *  Quoted / retweeted tweets are slimmed one level deep. */
function slimXapiTweet(raw, depth = 0) {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw.id ?? "");
  const author = raw.author && typeof raw.author === "object" ? raw.author : {};
  const screenName = String(author.userName ?? "");
  if (!id || !screenName) return null;
  const ent = raw.entities && typeof raw.entities === "object" ? raw.entities : {};
  const pickEnt = (list) =>
    (Array.isArray(list) ? list : [])
      .map((e) => {
        if (!e || typeof e !== "object") return null;
        const out = {};
        if (Array.isArray(e.indices)) out.indices = e.indices;
        for (const k of ["display_url", "expanded_url", "url", "text", "screen_name"]) {
          if (typeof e[k] === "string") out[k] = e[k];
        }
        return out;
      })
      .filter(Boolean);
  const ext =
    raw.extendedEntities && typeof raw.extendedEntities === "object"
      ? raw.extendedEntities
      : {};
  const media = (Array.isArray(ext.media) ? ext.media : [])
    .map((m) => {
      if (!m || typeof m !== "object") return null;
      const vi = m.video_info && typeof m.video_info === "object" ? m.video_info : null;
      return {
        type: String(m.type ?? ""),
        media_url_https: String(m.media_url_https ?? ""),
        ...(vi
          ? {
              video_info: {
                variants: (Array.isArray(vi.variants) ? vi.variants : []).map((v) => ({
                  content_type: String(v?.content_type ?? ""),
                  url: String(v?.url ?? ""),
                  ...(typeof v?.bitrate === "number" ? { bitrate: v.bitrate } : {}),
                })),
              },
            }
          : {}),
      };
    })
    .filter(Boolean);
  const out = {
    id,
    text: String(raw.text ?? ""),
    createdAt: String(raw.createdAt ?? ""),
    ...(typeof raw.lang === "string" ? { lang: raw.lang } : {}),
    isReply: raw.isReply === true,
    viewCount: xapiNum(raw.viewCount),
    likeCount: xapiNum(raw.likeCount) ?? 0,
    retweetCount: xapiNum(raw.retweetCount) ?? 0,
    replyCount: xapiNum(raw.replyCount) ?? 0,
    quoteCount: xapiNum(raw.quoteCount) ?? 0,
    bookmarkCount: xapiNum(raw.bookmarkCount) ?? 0,
    author: {
      userName: screenName,
      name: String(author.name ?? screenName),
      profilePicture: String(author.profilePicture ?? ""),
    },
    entities: {
      urls: pickEnt(ent.urls),
      media: pickEnt(ent.media),
      hashtags: pickEnt(ent.hashtags),
      user_mentions: pickEnt(ent.user_mentions),
    },
    media,
  };
  if (depth < 1) {
    if (raw.quoted_tweet) {
      const q = slimXapiTweet(raw.quoted_tweet, depth + 1);
      if (q) out.quoted = q;
    }
    if (raw.retweeted_tweet) {
      const r = slimXapiTweet(raw.retweeted_tweet, depth + 1);
      if (r) out.retweeted = r;
    }
  }
  return out;
}

function slimXapiSearch(j) {
  if (!j || typeof j !== "object" || !Array.isArray(j.tweets)) return null;
  return {
    tweets: j.tweets.map((t) => slimXapiTweet(t)).filter(Boolean),
  };
}

function slimXapiTrends(j) {
  if (!j || typeof j !== "object" || !Array.isArray(j.trends)) return null;
  const trends = j.trends
    .map((raw) => {
      const tr = raw && typeof raw === "object" ? raw.trend : null;
      if (!tr || typeof tr !== "object") return null;
      const name = String(tr.name ?? "");
      const query = String(tr.target?.query ?? name);
      if (!name) return null;
      return { name, query, rank: typeof tr.rank === "number" ? tr.rank : 0 };
    })
    .filter(Boolean)
    .sort((a, b) => a.rank - b.rank)
    .map(({ name, query }) => ({ name, query }));
  return { trends };
}

/* ---- TwittrAPI normalization (primary upstream, 2026-12-02) ------
 * TwittrAPI's "simple" format (measured live 2026-12-02):
 *   trends: [{ trends: [{ name, query (percent-encoded), url,
 *            tweet_volume }] }] — X's native shape, one wrapper.
 *   search: { data: [tweet], nextCursor, hasNextPage } where a
 *   tweet is { id, text, createdAt (ISO), lang, author { username,
 *   name, avatarUrl }, counts { likes, retweets, replies, quotes,
 *   bookmarks, views }, media [{ type, url (direct file URL),
 *   previewUrl }], hashtags [name], mentions [{ id, username }],
 *   urls [expanded url], replyTo, quoted, retweetOf }.
 * The slim output is EXACTLY the shape slimXapiTweet produces, so
 * the client cannot tell which upstream answered. Differences
 * bridged here:
 *   - counts nest under `counts` (views <- counts.views etc.).
 *   - author.username / author.avatarUrl -> userName /
 *     profilePicture.
 *   - The simple format carries NO entity indices, but hashtags,
 *     mentions and expanded URLs appear verbatim in the text, so
 *     indices are recovered by locating each token in order
 *     (buildSegments on the client needs them to linkify). Media
 *     entities are omitted (their t.co form is not recoverable);
 *     the media itself travels in the media array as before.
 *   - Media: a photo's `url` is the image itself; a video's `url`
 *     is a direct mp4, mapped to a single video/mp4 variant with
 *     `previewUrl` as the poster (media_url_https).
 *   - quoted / retweetOf nest the same simple shape (one level). */

function slimTwittrTrends(j) {
  if (!Array.isArray(j) || j.length === 0) return null;
  const list = j[0] && typeof j[0] === "object" ? j[0].trends : null;
  if (!Array.isArray(list)) return null;
  const trends = list
    .map((raw) => {
      if (!raw || typeof raw !== "object") return null;
      const name = String(raw.name ?? "");
      if (!name) return null;
      let query = String(raw.query ?? name);
      try {
        query = decodeURIComponent(query);
      } catch {
        /* keep the encoded form; search still accepts it */
      }
      return { name, query };
    })
    .filter(Boolean);
  return trends.length > 0 ? { trends } : null;
}

function slimTwittrTweet(raw, depth = 0) {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw.id ?? "");
  const author = raw.author && typeof raw.author === "object" ? raw.author : {};
  const screenName = String(author.username ?? "");
  if (!id || !screenName) return null;
  const text = String(raw.text ?? "");
  const counts = raw.counts && typeof raw.counts === "object" ? raw.counts : {};
  // Recover entity indices by locating tokens in the text, in
  // order, so repeated tokens land on successive occurrences.
  const locate = (needle, from) => {
    if (!needle) return null;
    const at = text.indexOf(needle, from);
    return at < 0 ? null : [at, at + needle.length];
  };
  const entities = { urls: [], media: [], hashtags: [], user_mentions: [] };
  let pos = 0;
  for (const tag of Array.isArray(raw.hashtags) ? raw.hashtags : []) {
    const t = typeof tag === "string" ? tag : String(tag?.text ?? "");
    if (!t) continue;
    const idx = locate(`#${t}`, pos) ?? locate(`#${t}`, 0);
    if (idx) {
      entities.hashtags.push({ indices: idx, text: t });
      pos = idx[1];
    }
  }
  pos = 0;
  for (const m of Array.isArray(raw.mentions) ? raw.mentions : []) {
    const name =
      typeof m === "string" ? m : String(m?.username ?? m?.screen_name ?? "");
    if (!name) continue;
    const idx = locate(`@${name}`, pos) ?? locate(`@${name}`, 0);
    if (idx) {
      entities.user_mentions.push({ indices: idx, screen_name: name });
      pos = idx[1];
    }
  }
  pos = 0;
  for (const u of Array.isArray(raw.urls) ? raw.urls : []) {
    const url =
      typeof u === "string" ? u : String(u?.expanded_url ?? u?.url ?? "");
    if (!url) continue;
    const idx = locate(url, pos) ?? locate(url, 0);
    if (idx) {
      entities.urls.push({ indices: idx, display_url: url, expanded_url: url, url });
      pos = idx[1];
    }
  }
  const media = (Array.isArray(raw.media) ? raw.media : [])
    .map((m) => {
      if (!m || typeof m !== "object") return null;
      const type = String(m.type ?? "");
      const url = String(m.url ?? "");
      const preview = String(m.previewUrl ?? "");
      if (type === "photo") {
        return url ? { type: "photo", media_url_https: url } : null;
      }
      if (type === "video" || type === "animated_gif") {
        if (!url && !preview) return null;
        return {
          type,
          media_url_https: preview || url,
          ...(url
            ? {
                video_info: {
                  variants: [{ content_type: "video/mp4", url }],
                },
              }
            : {}),
        };
      }
      return null;
    })
    .filter(Boolean);
  const out = {
    id,
    text,
    createdAt: String(raw.createdAt ?? ""),
    ...(typeof raw.lang === "string" ? { lang: raw.lang } : {}),
    isReply: raw.replyTo != null,
    viewCount: xapiNum(counts.views),
    likeCount: xapiNum(counts.likes) ?? 0,
    retweetCount: xapiNum(counts.retweets) ?? 0,
    replyCount: xapiNum(counts.replies) ?? 0,
    quoteCount: xapiNum(counts.quotes) ?? 0,
    bookmarkCount: xapiNum(counts.bookmarks) ?? 0,
    author: {
      userName: screenName,
      name: String(author.name ?? screenName),
      profilePicture: String(author.avatarUrl ?? ""),
    },
    entities,
    media,
  };
  if (depth < 1) {
    if (raw.quoted) {
      const q = slimTwittrTweet(raw.quoted, depth + 1);
      if (q) out.quoted = q;
    }
    if (raw.retweetOf) {
      const r = slimTwittrTweet(raw.retweetOf, depth + 1);
      if (r) out.retweeted = r;
    }
  }
  return out;
}

function slimTwittrSearch(j) {
  if (!j || typeof j !== "object" || !Array.isArray(j.data)) return null;
  return {
    tweets: j.data.map((t) => slimTwittrTweet(t)).filter(Boolean),
  };
}

/* ---- TwitterAPIs.com normalization (added 2026-12-03) ------------
 * TwitterAPIs (api.twitterapis.com, Authorization: Bearer, key in
 * the TWITTERAPIS_KEY secret) speaks a snake_case dialect:
 *   trends: { trends: [{ name, query, tweet_volume, ... }] }
 *     (defensively also accepts the twitterapi.io nested form and
 *     the X-native array wrapper).
 *   search: { tweets: [tweet], next_cursor, has_more } where a tweet
 *   is { id, text, created_at, lang, favorite_count, retweet_count,
 *   reply_count, quote_count, bookmark_count, view_count, is_reply,
 *   in_reply_to_status_id, author { username, name,
 *   profile_image_url_https }, entities { hashtags, urls,
 *   user_mentions }, media [{ type, media_url_https, video_info }],
 *   quoted_tweet, retweeted_tweet } — field names per the provider's
 *   published compact-field definition (2026-11-29 survey + docs
 *   re-checked 2026-12-03). The converter below rewrites that into
 *   TwittrAPI's "simple" shape and delegates to slimTwittrTweet, so
 *   entity-index recovery and the slim output stay identical across
 *   upstreams; camelCase variants are accepted everywhere as a
 *   safety net. */

function tapisToSimple(raw) {
  if (!raw || typeof raw !== "object") return null;
  const a = raw.author && typeof raw.author === "object" ? raw.author : {};
  const ent = raw.entities && typeof raw.entities === "object" ? raw.entities : {};
  const strList = (list, keys) =>
    (Array.isArray(list) ? list : [])
      .map((e) => {
        if (typeof e === "string") return e;
        if (!e || typeof e !== "object") return "";
        for (const k of keys) {
          if (typeof e[k] === "string" && e[k]) return e[k];
        }
        return "";
      })
      .filter(Boolean);
  const hashtags = strList(ent.hashtags ?? raw.hashtags, ["text", "tag"]);
  const mentions = strList(
    ent.user_mentions ?? ent.mentions ?? raw.mentioned_users,
    ["username", "screen_name"],
  );
  const urls = strList(ent.urls ?? raw.urls, ["expanded_url", "url", "display_url"]);
  const media = [];
  // Media sources, richest first: extended_entities.media (legacy
  // shape, measured on the real payload) then the top-level media
  // array; deduped by resulting file/still URL.
  const extEnt =
    raw.extended_entities && typeof raw.extended_entities === "object"
      ? raw.extended_entities
      : raw.extendedEntities && typeof raw.extendedEntities === "object"
        ? raw.extendedEntities
        : {};
  const mediaSrc = [
    ...(Array.isArray(extEnt.media) ? extEnt.media : []),
    ...(Array.isArray(raw.media) ? raw.media : []),
  ];
  const seenMedia = new Set();
  for (const m of mediaSrc) {
    if (!m || typeof m !== "object") continue;
    const type = String(m.type ?? "");
    const still = String(m.media_url_https ?? m.previewUrl ?? m.thumbnail_url ?? "");
    let fileUrl = String(m.url ?? "");
    const variants =
      m.video_info && typeof m.video_info === "object" && Array.isArray(m.video_info.variants)
        ? m.video_info.variants
        : [];
    const mp4 = variants
      .filter((v) => v && v.content_type === "video/mp4" && typeof v.url === "string")
      .sort((x, y) => (y.bitrate ?? 0) - (x.bitrate ?? 0))[0];
    if (mp4) fileUrl = mp4.url;
    const pushKey = `${type}:${fileUrl || still}`;
    if (seenMedia.has(pushKey)) continue;
    seenMedia.add(pushKey);
    if (type === "photo") {
      const u = still || fileUrl;
      if (u) media.push({ type: "photo", url: u });
    } else if (type === "video" || type === "animated_gif") {
      media.push({ type, url: fileUrl, previewUrl: still || fileUrl });
    }
  }
  for (const p of Array.isArray(raw.photos) ? raw.photos : []) {
    const u =
      typeof p === "string"
        ? p
        : String(p?.media_url_https ?? p?.url ?? "");
    if (u) media.push({ type: "photo", url: u });
  }
  for (const v of Array.isArray(raw.videos) ? raw.videos : []) {
    if (!v || typeof v !== "object") continue;
    media.push({
      type: "video",
      url: String(v.url ?? v.video_url ?? ""),
      previewUrl: String(v.previewUrl ?? v.thumbnail_url ?? v.preview_image_url_https ?? ""),
    });
  }
  const isReply = raw.is_reply ?? raw.isReply;
  return {
    id: raw.id,
    text: raw.text,
    createdAt: raw.created_at ?? raw.createdAt,
    lang: raw.lang,
    replyTo:
      raw.in_reply_to_status_id ?? raw.inReplyToId ?? (isReply ? "1" : null),
    author: {
      username: a.username ?? a.userName,
      name: a.name,
      avatarUrl:
        a.profile_image_url_https ??
        a.profile_image_url ??
        a.profilePicture ??
        a.avatar_url ??
        a.avatarUrl ??
        "",
    },
    counts: {
      views: raw.view_count ?? raw.viewCount,
      likes: raw.favorite_count ?? raw.likeCount,
      retweets: raw.retweet_count ?? raw.retweetCount,
      replies: raw.reply_count ?? raw.replyCount,
      quotes: raw.quote_count ?? raw.quoteCount,
      bookmarks: raw.bookmark_count ?? raw.bookmarkCount,
    },
    hashtags,
    mentions,
    urls,
    media,
    quoted: raw.quoted_tweet
      ? tapisToSimple(raw.quoted_tweet)
      : (raw.quoted ?? null),
    retweetOf: raw.retweeted_tweet
      ? tapisToSimple(raw.retweeted_tweet)
      : raw.retweeted_status
        ? tapisToSimple(raw.retweeted_status)
        : (raw.retweetOf ?? null),
  };
}

/* Keep only slim-relevant fields of one provider entity item,
 * preserving its indices when the provider supplied them (measured
 * on the real TwitterAPIs payload: entities carry text/indices for
 * hashtags and url/expanded_url/display_url/indices for urls). */
function tapisEntItem(e, isMention) {
  if (!e || typeof e !== "object") return null;
  const out = {};
  for (const k of ["text", "url", "expanded_url", "display_url", "screen_name"]) {
    if (typeof e[k] === "string" && e[k]) out[k] = e[k];
  }
  if (isMention && !out.screen_name && typeof e.username === "string") {
    out.screen_name = e.username;
  }
  if (Array.isArray(e.indices) && e.indices.length === 2) out.indices = e.indices;
  return Object.keys(out).length ? out : null;
}

function slimTapisTweet(raw, depth = 0) {
  const simple = tapisToSimple(raw);
  if (!simple) return null;
  // Convert the flat level through the TwittrAPI slim path with
  // nesting stripped, then re-attach nesting through THIS
  // converter so provider shapes are honoured at every level.
  const out = slimTwittrTweet({ ...simple, quoted: null, retweetOf: null }, 1);
  if (!out) return null;
  // Prefer the provider's own entity indices over the ones located
  // from the text (a located lookup cannot find an expanded_url
  // that never appears verbatim in the tweet text).
  const ent =
    raw.entities && typeof raw.entities === "object" ? raw.entities : null;
  if (ent) {
    const hashtags = (Array.isArray(ent.hashtags) ? ent.hashtags : [])
      .map((e) => tapisEntItem(e, false))
      .filter((e) => e && e.text);
    const mentions = (Array.isArray(ent.user_mentions) ? ent.user_mentions : [])
      .map((e) => tapisEntItem(e, true))
      .filter((e) => e && e.screen_name);
    const urls = (Array.isArray(ent.urls) ? ent.urls : [])
      .map((e) => tapisEntItem(e, false))
      .filter((e) => e && (e.url || e.expanded_url));
    if (hashtags.length) out.entities.hashtags = hashtags;
    if (mentions.length) out.entities.user_mentions = mentions;
    if (urls.length) out.entities.urls = urls;
  }
  if (depth < 1) {
    const q = raw.quoted_tweet ?? raw.quoted;
    if (q) {
      const qs = slimTapisTweet(q, depth + 1);
      if (qs) out.quoted = qs;
    }
    const r = raw.retweeted_tweet ?? raw.retweeted_status ?? raw.retweetOf;
    if (r) {
      const rs = slimTapisTweet(r, depth + 1);
      if (rs) out.retweeted = rs;
    }
  }
  return out;
}

function slimTapisSearch(j) {
  const list =
    j && typeof j === "object"
      ? (j.tweets ?? j.data ?? (Array.isArray(j) ? j : null))
      : null;
  if (!Array.isArray(list)) return null;
  return { tweets: list.map((t) => slimTapisTweet(t)).filter(Boolean) };
}

function slimTapisTrends(j) {
  let list = null;
  if (Array.isArray(j)) {
    list = j[0] && typeof j[0] === "object" && Array.isArray(j[0].trends) ? j[0].trends : j;
  } else if (j && typeof j === "object") {
    list = j.trends ?? (j.data && typeof j.data === "object" ? j.data.trends : null) ?? null;
  }
  if (!Array.isArray(list)) return null;
  const trends = list
    .map((raw) => {
      if (!raw || typeof raw !== "object") return null;
      const tr = raw.trend && typeof raw.trend === "object" ? raw.trend : raw;
      const name = String(tr.name ?? "");
      if (!name) return null;
      let query = String(tr.query ?? tr.target?.query ?? name);
      try {
        query = decodeURIComponent(query);
      } catch {
        /* keep the encoded form */
      }
      return { name, query, rank: typeof tr.rank === "number" ? tr.rank : 0 };
    })
    .filter(Boolean)
    .sort((x, y) => x.rank - y.rank)
    .map(({ name, query }) => ({ name, query }));
  return trends.length > 0 ? { trends } : null;
}

/* ---- GetXAPI normalization (added 2026-12-03) --------------------
 * GetXAPI (api.getxapi.com, Authorization: Bearer, key in the
 * GETXAPI_KEY secret) mirrors twitterapi.io's tweet shape almost
 * exactly (per its published OpenAPI spec, re-checked 2026-12-03):
 * search returns { tweets: [...] } with camelCase counts and
 * author { userName, name, profilePicture }; the one structural
 * difference is that media rides in a top-level `media` array
 * instead of `extendedEntities.media`, so the injector below fills
 * extendedEntities in (one nesting level, matching slimXapiTweet's
 * recursion depth) and delegates. Its trends shape is flat:
 * { trends: [{ rank, name, query, search_url, promoted, ... }] }. */

function getxInject(raw, depth = 0) {
  if (!raw || typeof raw !== "object") return raw;
  const out = { ...raw };
  const hasExt =
    raw.extendedEntities &&
    typeof raw.extendedEntities === "object" &&
    Array.isArray(raw.extendedEntities.media);
  if (!hasExt && Array.isArray(raw.media)) {
    out.extendedEntities = { media: raw.media };
  }
  if (depth < 1) {
    if (raw.quoted_tweet) out.quoted_tweet = getxInject(raw.quoted_tweet, depth + 1);
    if (raw.retweeted_tweet) out.retweeted_tweet = getxInject(raw.retweeted_tweet, depth + 1);
  }
  return out;
}

function slimGetxTweet(raw, depth = 0) {
  return slimXapiTweet(getxInject(raw), depth);
}

function slimGetxSearch(j) {
  if (!j || typeof j !== "object" || !Array.isArray(j.tweets)) return null;
  return { tweets: j.tweets.map((t) => slimGetxTweet(t)).filter(Boolean) };
}

function slimGetxTrends(j) {
  if (!j || typeof j !== "object" || !Array.isArray(j.trends)) return null;
  const trends = j.trends
    .map((raw) => {
      if (!raw || typeof raw !== "object") return null;
      const name = String(raw.name ?? "");
      if (!name) return null;
      return {
        name,
        query: String(raw.query ?? name),
        rank: typeof raw.rank === "number" ? raw.rank : 0,
      };
    })
    .filter(Boolean)
    .sort((x, y) => x.rank - y.rank)
    .map(({ name, query }) => ({ name, query }));
  return trends.length > 0 ? { trends } : null;
}

/* ================================================================== */
/* Account sync (2026-11-30, owner instruction)                        */
/*                                                                     */
/* Optional cloud accounts so a Web OS user can share their profile    */
/* and OS settings across devices. Design rules:                       */
/*                                                                     */
/*   - The password NEVER reaches this Worker, in any form a human     */
/*     could read: the client derives a PBKDF2-SHA256 verifier         */
/*     (salt + 100k iterations, same parameters as the local user      */
/*     passwords in lib/users.ts) and sends only that verifier.        */
/*     The Worker stores SHA-256(verifier), so even the stored         */
/*     record is not itself a usable credential.                       */
/*   - Login returns a random session token (30 days). Only its        */
/*     SHA-256 is stored (sess/<hash>), so a KV read cannot be         */
/*     replayed as a session. Sync routes require the token in         */
/*     the "x-account-token" header.                                   */
/*   - Storage is the SYNC_KV namespace (kv-setup-sync.py):            */
/*       acct/<lowercased accountId>  { accountId, salt, iter,         */
/*         verifierHash, createdAt } — lowercased key since 2026-12-05 */
/*         for case-insensitive uniqueness; reads fall back to the     */
/*         legacy exact-case key (see accountRecordGet).               */
/*       sess/<tokenHash>  { accountId, exp }                          */
/*       sync/<accountId>  { profile, settings, updatedAt }            */
/*   - Sync conflicts resolve last-write-wins on the client-           */
/*     supplied updatedAt timestamp; a stale PUT is refused with       */
/*     the current blob so the client can converge.                    */
/*   - Like every relay data route, all /account routes require a      */
/*     proxy gate token (gateAccessOk); create/login additionally      */
/*     take per-IP token-bucket budgets against scripted abuse.        */
/*   - What syncs is the profile (name/icon) + OS settings only.       */
/*     App data, entry-gate unlock tokens, developer-mode state,       */
/*     WebAuthn registrations and lock credentials (pattern hash /     */
/*     local user password) NEVER leave the device and are not         */
/*     accepted here beyond the fixed profile/settings shape.          */
/* ================================================================== */

const ACCOUNT_ID_RE = /^[A-Za-z0-9_.-]{3,32}$/;
const ACCOUNT_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

async function accountSha256Hex(text) {
  const digest = await sha256Gate(new TextEncoder().encode(text));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Account record lookup with case-insensitive uniqueness support
 * (2026-12-05): new accounts are stored under the lowercased key
 * acct/<lower> so "YourOwnerName" and "tachan5" cannot both register.
 * Accounts created before this change live under their exact-case
 * key, so reads fall back lowercased -> exact-case and existing
 * logins keep working.
 */
async function accountRecordGet(kv, accountId) {
  const lowerKey = `acct/${accountId.toLowerCase()}`;
  const raw = await kv.get(lowerKey);
  if (raw !== null) return raw;
  const exactKey = `acct/${accountId}`;
  if (exactKey === lowerKey) return null;
  return kv.get(exactKey);
}

/**
 * Create-time uniqueness check. The lowercased/exact key lookups
 * cover every account created under the current scheme, but a
 * legacy record can sit under a THIRD casing (acct/BobLegacy vs a
 * create attempt for "boblegacy") that no direct key lookup can
 * find — and letting that create through would then shadow the
 * legacy record in the fallback order above. So create also scans
 * the acct/ prefix comparing lowercased key names. Create is
 * rate-limited to a trickle, so the scan stays cheap; if listing
 * fails, the direct key checks still stand on their own.
 */
async function accountNameTaken(kv, accountId) {
  if ((await accountRecordGet(kv, accountId)) !== null) return true;
  const lowerKey = `acct/${accountId.toLowerCase()}`;
  try {
    let cursor;
    for (let page = 0; page < 20; page++) {
      const res = await kv.list({ prefix: "acct/", cursor });
      for (const entry of res.keys || []) {
        if (String(entry.name || "").toLowerCase() === lowerKey) return true;
      }
      if (res.list_complete || !res.cursor) break;
      cursor = res.cursor;
    }
  } catch {
    /* listing unavailable: fall back to the direct key checks */
  }
  return false;
}

/** Resolve the session for this request, or null. */
async function accountSession(env, request) {
  const token = request.headers.get("x-account-token") || "";
  if (!token || token.length > 256) return null;
  const key = `sess/${await accountSha256Hex(token)}`;
  const raw = await syncStore(env).get(key);
  if (!raw) return null;
  try {
    const sess = JSON.parse(raw);
    if (typeof sess.exp !== "number" || sess.exp <= Date.now()) {
      await syncStore(env).delete(key);
      return null;
    }
    return { accountId: String(sess.accountId || ""), key };
  } catch {
    return null;
  }
}

/* ================================================================== */
/* AirDrop presence + signaling (2026-12-16, owner instruction)       */
/*                                                                    */
/* The AirDrop app used to require copying long connection codes by   */
/* hand. Now the relay only brokers the introduction: a device that   */
/* opens the app registers a short-lived presence, devices signed     */
/* into the same Web OS account discover each other automatically,    */
/* and the WebRTC signals (offer / answer) travel through a tiny      */
/* per-device mailbox here. File and text payloads NEVER pass         */
/* through the relay — once the data channel opens, everything is     */
/* peer-to-peer, exactly as before.                                   */
/*                                                                    */
/* Scopes (a device may be in both at once):                          */
/*   account scope — derived ONLY from the verified account session   */
/*     (x-account-token). A client cannot name another account, so    */
/*     presence is visible exclusively to the same account's own      */
/*     devices.                                                       */
/*   room scope — for partners on a different account: a 5-digit      */
/*     numeric code ("合言葉"). Five digits are guessable in          */
/*     principle, so the code is defended by lifetime and throttles   */
/*     instead of length: the room record lives 10 minutes, join      */
/*     attempts take per-IP and per-code token buckets, and room      */
/*     presence / mailboxes expire within minutes.                    */
/*                                                                    */
/* Storage (SYNC_KV):                                                 */
/*   drop/room/<sha256("drop-room:"+code)>  { createdAt }  TTL 600s   */
/*   drop/p/<scope>/<sha256(deviceId)>      { id, name, at } TTL 600s */
/*   drop/m/<scope>/<sha256(deviceId)>      [messages]     TTL 600s   */
/*                                                                    */
/* KV write discipline (2026-12-16, owner instruction after the     */
/* free-plan 1,000 puts/day cap was hit): writes happen ONLY on      */
/* state changes — hello (deduped by a read-check), room create /    */
/* join, signal delivery, mailbox drain, leave. list / poll are      */
/* read-only; presence is NOT refreshed by polling. A presence       */
/* record lives for its full TTL and expires naturally; list tells   */
/* the caller whether its own record is still there (selfPresent)    */
/* so the client re-registers only when it is actually gone.         */
/* where <scope> is "a/<sha256(lowercased accountId)>" or             */
/* "r/<sha256("drop-room:"+code)>". Keys are hashed so a KV read       */
/* never exposes account ids, room codes or device ids in the clear.  */
/* ================================================================== */

const DROP_ROOM_TTL_S = 600;
const DROP_PRESENCE_TTL_S = 600;
const DROP_PRESENCE_REFRESH_S = 300;
const DROP_MAIL_TTL_S = 600;
const DROP_MAIL_MAX = 16;
const DROP_PAYLOAD_MAX = 128 * 1024;
const DROP_DEVICE_RE = /^[A-Za-z0-9_-]{8,64}$/;
const DROP_ROOM_RE = /^[0-9]{5}$/;
const DROP_SIGNAL_KINDS = new Set(["offer", "answer", "decline", "bye"]);

async function dropScopeForAccount(accountId) {
  return `a/${await accountSha256Hex(accountId.toLowerCase())}`;
}

async function dropScopeForRoom(code) {
  return `r/${await accountSha256Hex(`drop-room:${code}`)}`;
}

async function dropRoomKey(code) {
  return `drop/room/${await accountSha256Hex(`drop-room:${code}`)}`;
}

async function dropPresenceKey(scope, deviceId) {
  return `drop/p/${scope}/${await accountSha256Hex(deviceId)}`;
}

async function dropMailKey(scope, deviceId) {
  return `drop/m/${scope}/${await accountSha256Hex(deviceId)}`;
}

/** /drop/* routes. Same Origin gate + gateAccessOk as the data
 *  routes. Account scope additionally requires a live account
 *  session; room scope requires current membership (a live presence
 *  record), except for room-create / room-join themselves. */
async function handleDropRoute(request, env, cors, originOk, sub) {
  const json = (status, obj) =>
    new Response(JSON.stringify(obj), {
      status,
      headers: { "content-type": "application/json", ...cors },
    });
  if (request.method !== "POST") {
    return new Response("method not allowed", { status: 405, headers: cors });
  }
  if (!originOk) {
    return new Response("forbidden origin", { status: 403, headers: cors });
  }
  if (!(await gateAccessOk(request, env))) {
    return new Response("unauthorized", { status: 401, headers: cors });
  }
  if (!syncStore(env)) {
    return json(503, { error: "drop_not_configured" });
  }
  const kv = syncStore(env);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  let body;
  try {
    const text = await request.text();
    if (text.length > DROP_PAYLOAD_MAX + 16384) throw new Error("too large");
    body = JSON.parse(text);
  } catch (err) {
    return new Response(`bad drop body: ${err}`, { status: 400, headers: cors });
  }
  const deviceId = String(body?.deviceId ?? "");
  const name = String(body?.name ?? "").slice(0, 40);
  if (!DROP_DEVICE_RE.test(deviceId)) {
    return json(400, { error: "bad_device" });
  }
  const room = typeof body?.room === "string" ? body.room : "";
  if (room && !DROP_ROOM_RE.test(room)) {
    return json(400, { error: "bad_room_code" });
  }

  const readPresence = async (scope, id) => {
    const raw = await kv.get(await dropPresenceKey(scope, id));
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  };
  /* Presence is written only when it is missing, stale (older
   * than the refresh window) or the display name changed. The
   * read-check costs a KV read; a put costs 1,000x the free-plan
   * daily budget share, so read-first is the right trade. */
  const writePresence = async (scope) => {
    const existing = await readPresence(scope, deviceId);
    if (
      existing &&
      existing.name === name &&
      Date.now() - (Number(existing.at) || 0) < DROP_PRESENCE_REFRESH_S * 1000
    ) {
      return;
    }
    await kv.put(
      await dropPresenceKey(scope, deviceId),
      JSON.stringify({ id: deviceId, name, at: Date.now() }),
      { expirationTtl: DROP_PRESENCE_TTL_S },
    );
  };

  /* Resolve the scope for this call. Returns { scope } or a
   * ready-made error response. For room scope the caller must
   * already be a member (live presence), except on join. */
  const resolveScope = async (needMembership) => {
    if (room) {
      const scope = await dropScopeForRoom(room);
      if (needMembership && !(await readPresence(scope, deviceId))) {
        return { error: json(403, { error: "not_a_member" }) };
      }
      return { scope };
    }
    const sess = await accountSession(env, request);
    if (!sess) return { error: json(401, { error: "session_required" }) };
    return { scope: await dropScopeForAccount(sess.accountId), sess };
  };

  if (sub === "room-create") {
    // Creating rooms: burst 5, refill 5 / 10 min per IP.
    if (!gateTake("dropcreate", ip, 5, 5 / 600000, Date.now())) {
      return json(429, { error: "too_many_attempts" });
    }
    for (let attempt = 0; attempt < 8; attempt++) {
      const bytes = crypto.getRandomValues(new Uint8Array(4));
      const num = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
      const code = String(num % 100000).padStart(5, "0");
      const key = await dropRoomKey(code);
      if (await kv.get(key)) continue; // collision: roll again
      await kv.put(key, JSON.stringify({ createdAt: Date.now() }), {
        expirationTtl: DROP_ROOM_TTL_S,
      });
      const scope = await dropScopeForRoom(code);
      await writePresence(scope);
      return json(200, { ok: true, room: code, expiresIn: DROP_ROOM_TTL_S });
    }
    return json(503, { error: "room_unavailable" });
  }

  if (sub === "room-join") {
    if (!room) return json(400, { error: "bad_room_code" });
    // Guessing defense: per-IP budget AND a per-code budget (the
    // bucket key is the room hash, so hammering one code drains
    // that code's bucket, not just the attacker's IP budget).
    const codeHash = await accountSha256Hex(`drop-room:${room}`);
    if (
      !gateTake("dropjoin", ip, 10, 10 / 600000, Date.now()) ||
      !gateTake("dropjoincode", codeHash, 15, 15 / 600000, Date.now())
    ) {
      return json(429, { error: "too_many_attempts" });
    }
    if (!(await kv.get(await dropRoomKey(room)))) {
      return json(404, { error: "room_not_found" });
    }
    const scope = await dropScopeForRoom(room);
    await writePresence(scope);
    return json(200, { ok: true, room, expiresIn: DROP_ROOM_TTL_S });
  }

  if (sub === "hello") {
    const { scope, error } = await resolveScope(!!room);
    if (error) return error;
    await writePresence(scope);
    return json(200, { ok: true });
  }

  if (sub === "list") {
    const { scope, error } = await resolveScope(!!room);
    if (error) return error;
    // Read-only: no presence write here. selfPresent tells the
    // caller whether its own record is still alive so it can
    // re-register (one put) only when it actually expired.
    const self = await readPresence(scope, deviceId);
    const res = await kv.list({ prefix: `drop/p/${scope}/`, limit: 32 });
    const peers = [];
    const now = Date.now();
    for (const entry of res.keys || []) {
      const raw = await kv.get(entry.name);
      if (!raw) continue;
      try {
        const p = JSON.parse(raw);
        if (
          p &&
          typeof p.id === "string" &&
          p.id !== deviceId &&
          now - (Number(p.at) || 0) < DROP_PRESENCE_TTL_S * 1000
        ) {
          peers.push({ id: p.id, name: String(p.name ?? "").slice(0, 40), at: Number(p.at) || 0 });
        }
      } catch {
        /* skip corrupt presence */
      }
    }
    return json(200, { ok: true, peers, selfPresent: !!self });
  }

  if (sub === "signal") {
    const { scope, error } = await resolveScope(!!room);
    if (error) return error;
    if (!(await readPresence(scope, deviceId))) {
      return json(403, { error: "not_present" });
    }
    const to = String(body?.to ?? "");
    const kind = String(body?.kind ?? "");
    const payload = typeof body?.payload === "string" ? body.payload : "";
    if (!DROP_DEVICE_RE.test(to) || to === deviceId || !DROP_SIGNAL_KINDS.has(kind)) {
      return json(400, { error: "bad_signal" });
    }
    if (payload.length > DROP_PAYLOAD_MAX) {
      return json(413, { error: "signal_too_large" });
    }
    if (!(await readPresence(scope, to))) {
      return json(404, { error: "peer_not_present" });
    }
    const mailKey = await dropMailKey(scope, to);
    let box = [];
    const rawBox = await kv.get(mailKey);
    if (rawBox) {
      try {
        const parsed = JSON.parse(rawBox);
        if (Array.isArray(parsed)) box = parsed;
      } catch {
        box = [];
      }
    }
    box.push({ from: deviceId, fromName: name, kind, payload, at: Date.now() });
    if (box.length > DROP_MAIL_MAX) box = box.slice(box.length - DROP_MAIL_MAX);
    await kv.put(mailKey, JSON.stringify(box), { expirationTtl: DROP_MAIL_TTL_S });
    return json(200, { ok: true });
  }

  if (sub === "poll") {
    const { scope, error } = await resolveScope(!!room);
    if (error) return error;
    // Read-only unless there is mail to drain (the delete is the
    // only write, and only when a message actually arrived).
    const mailKey = await dropMailKey(scope, deviceId);
    const raw = await kv.get(mailKey);
    if (!raw) return json(200, { ok: true, messages: [] });
    await kv.delete(mailKey);
    try {
      const parsed = JSON.parse(raw);
      return json(200, { ok: true, messages: Array.isArray(parsed) ? parsed : [] });
    } catch {
      return json(200, { ok: true, messages: [] });
    }
  }

  if (sub === "leave") {
    const { scope, error } = await resolveScope(false);
    if (error) return error;
    await kv.delete(await dropPresenceKey(scope, deviceId));
    await kv.delete(await dropMailKey(scope, deviceId));
    return json(200, { ok: true });
  }

  return new Response("not found", { status: 404, headers: cors });
}

/* ================================================================== */
/* Pro entitlement tokens (2026-12-05, owner instruction)            */
/*                                                                     */
/* Pro is proven by an Ed25519-signed token issued here — no Web OS    */
/* account is required and the client only ever holds the public key   */
/* (PRO_PUBLIC_KEY below) to verify locally. Format:                   */
/*   v1.<payloadB64url>.<sigB64url>                                    */
/* payload = { v:1, rx:1, k:"t"|"o", s:sub, iat, exp } (opaque       */
/* field names: the token is user-held and base64-readable)             */
/* (ms timestamps; exp = iat + 365 days). The signature covers the     */
/* literal string "v1.<payloadB64url>". The private key lives only     */
/* in the RX_SIGNING_KEY secret binding (PKCS8 DER, base64).           */
/*                                                                     */
/* Earning paths (either task suffices since 2026-12-07 — OR):        */
/*   - X task: the user likes + replies to the configured Playout      */
/*     post. The REPLY is verified server-side: the relay walks the    */
/*     post's replies through the same X data chain as /xapi           */
/*     (TwitterAPIs, then GetXAPI) and looks for the entered           */
/*     username among the reply authors. The LIKE cannot be            */
/*     verified with these data paths (measured 2026-12-07: neither    */
/*     provider offers a likers-of-a-post endpoint — /tweet/likes      */
/*     and /tweet/likers 404 on both — and TwitterAPIs' user/likes     */
/*     read answers 409 session_required without a registered X        */
/*     session and, under X's current like privacy, only ever          */
/*     exposes the session account's own likes). The like therefore    */
/*     stays a requested action in the panel copy but is NOT a gate    */
/*     condition; the check discloses likeCheck:"unavailable".         */
/*     Bookmarks are not externally observable at all and are no       */
/*     longer part of the task.                                        */
/*   - Scratch task: the relay verifies the Scratch tasks against      */
/*     the public Scratch API (favorite + love + >=5 studios on the    */
/*     configured project). love has NO per-user public endpoint       */
/*     (measured: /projects/{id}/loves/{user} and friends all 404),     */
/*     so the fallback is the project's stats.loves >= 1, disclosed    */
/*     to the client as loveCheck:"stats-fallback".                    */
/*   - owner: the Web OS account "YourOwnerName" (reserved name, see the     */
/*     /account section) gets a token from any live session.           */
/*                                                                     */
/* One-time codes (2026-12-13, owner decision): the task checks       */
/* above had an impersonation hole on the X side — anyone could       */
/* enter the username of somebody who had ALREADY replied and         */
/* claim without doing anything. Earning a token now requires a       */
/* relay-issued one-time code: POST /rx/code returns a short           */
/* "WOS-XXXX" code (record in SYNC_KV under rxc/<sha256>, 30 min       */
/* TTL, single use). The user posts the code inside their X reply      */
/* to the task post, or inside a comment on the Scratch project.       */
/* /rx/check and /rx/claim then require BOTH the entered username     */
/* as the reply/comment author AND the live code in its text — a       */
/* code only the claimant was shown, inside a post only the           */
/* account owner can make, so another person's ID cannot pass.         */
/* A successful claim consumes the code. On the Scratch side the       */
/* gate (owner instructions 2026-12-29 / 2026-12-30) is the coded     */
/* comment AND favorite (star) AND love (heart) AND the project         */
/* sitting in at least PRO_SCRATCH_STUDIO_TARGET studios. The         */
/* favorite / love / studios used to be non-gated copy only; they     */
/* are mandatory now. The former X task no longer counts: an          */
/* xName-only check/claim is refused (no_task_name).                   */
/*                                                                     */
/* Ad gate AND Scratch task (owner instruction 2026-12-30): Pro       */
/* through the Scratch task ALSO requires a live ad-gate pass. The    */
/* caller presents the token it got from /rx/adgate (sub "adgate")    */
/* in the x-rx-token header on /rx/check and /rx/claim; check         */
/* reports it as adGate and a claim without it answers 403           */
/* adgate_required. (The ad-gate token itself still grants 24 h of    */
/* Pro, unchanged; owner / task tokens and the local point pass are    */
/* unaffected, so existing Pro holders keep what they have until      */
/* their token expires.)                                              */
/*                                                                     */
/* A valid token presented as x-rx-token at gate issuance is          */
/* folded into the gate token payload as rx:1 + rxExp, so the          */
/* bridges / Wisp workers can gate Pro-only hosts server-side.         */
/*                                                                     */
/* Ad gate (2026-12-13): GET /rx/adgate mints a 24-hour variant of     */
/* the same token (sub "adgate") for visitors who passed the ad        */
/* locker, and 302-redirects to the main edition with ?rxpass=.        */
/* See PRO_ADGATE_* constants below.                                   */
/* Fail-closed: any key import failure returns 503 / invalid.          */
/* ================================================================== */

const PRO_PUBLIC_KEY_B64 =
  "MCowBQYDK2VwAyEAf3GUelxvH1k1qTV5eb3vtkInhHJYFadAh6F+ug5lfK0=";
const PRO_TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000;
const PRO_CAPS = { youtube: 10, tiktok: 30 };
const PRO_FALLBACK_X_TASK_URL = "https://x.com/tata5357/status/2129173658203783644";
const PRO_FALLBACK_SCRATCH_PROJECT_ID = "0000000000";
const PRO_SCRATCH_AUTHOR = "YourOwnerName";
/* Studio-diffusion task (owner instruction 2026-12-29, 6; the
 * Scratch gate 2026-12-30 keeps this target): the project must sit
 * in at least this many studios. The relay counts via the public
 * API (author-namespace listing). */
const PRO_SCRATCH_STUDIO_TARGET = 6;
const PRO_RESERVED_ACCOUNT_LOWER = "tachan5";
const SCRATCH_NAME_RE = /^[A-Za-z0-9_-]{3,32}$/;
const X_NAME_RE = /^[A-Za-z0-9_]{1,15}$/;
const X_REPLIES_TAPIS_BASE = "https://api.twitterapis.com/twitter/tweet/replies";
const X_REPLIES_GETX_BASE = "https://api.getxapi.com/twitter/tweet/replies";
/* One-time unlock codes: "WOS-XXXX" from an unambiguous alphabet
 * (no I/L/O/0/1), 30-minute TTL, single use, stored in SYNC_KV. */
const PRO_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const PRO_CODE_TTL_MS = 30 * 60 * 1000;
const PRO_CODE_RE = /^WOS-([A-Z0-9]{4})$/;
/* Ad gate (2026-12-13, owner decision): GET /rx/adgate is the
 * landing point after a visitor passes the ad locker (LootLabs).
 * It mints a SHORT-LIVED variant of the same signed token (24 h,
 * kind "t", sub "adgate") and 302-redirects to the main edition
 * with the token in ?rxpass= — the client verifies and stores it
 * through the normal rx path. The route is a top-level browser
 * navigation, so it cannot carry an Origin / gate token: it sits
 * in front of those checks in handleProRoute and is guarded by
 * an IP rate limit instead. */
const PRO_ADGATE_TTL_MS = 24 * 60 * 60 * 1000;
const PRO_ADGATE_TARGET = "https://web-os-8z3.pages.dev/";

function proConfig(env) {
  return {
    taskUrl: env.RX_TASK_URL || PRO_FALLBACK_X_TASK_URL,
    scratchId: env.RX_SCRATCH_ID || PRO_FALLBACK_SCRATCH_PROJECT_ID,
    scratchAuthor: PRO_SCRATCH_AUTHOR,
  };
}

let proSignKeyCache = { secret: null, key: null, failed: false };
async function proSignKey(env) {
  const secret = env.RX_SIGNING_KEY || "";
  if (!secret) return null;
  if (proSignKeyCache.secret !== secret) {
    proSignKeyCache = { secret, key: null, failed: false };
    try {
      proSignKeyCache.key = await crypto.subtle.importKey(
        "pkcs8",
        b64urlToBytes(secret.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")),
        { name: "Ed25519" },
        false,
        ["sign"],
      );
    } catch {
      proSignKeyCache.failed = true;
    }
  }
  return proSignKeyCache.failed ? null : proSignKeyCache.key;
}

let proVerifyKeyCache = null;
async function proVerifyKey() {
  if (!proVerifyKeyCache) {
    try {
      proVerifyKeyCache = await crypto.subtle.importKey(
        "spki",
        b64urlToBytes(PRO_PUBLIC_KEY_B64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")),
        { name: "Ed25519" },
        false,
        ["verify"],
      );
    } catch {
      return null;
    }
  }
  return proVerifyKeyCache;
}

/** Issue a Pro token, or null when signing is unavailable.
 *  `ttlMs` defaults to the standard one-year entitlement; the
 *  ad-gate path (see handleProRoute "adgate") passes 24 hours. */
async function proIssueToken(env, kind, sub, ttlMs = PRO_TOKEN_TTL_MS) {
  const key = await proSignKey(env);
  if (!key) return null;
  const now = Date.now();
  const payload = { v: 1, rx: 1, k: kind === "owner" ? "o" : "t", s: sub, iat: now, exp: now + ttlMs };
  const payloadB64 = b64urlFromBytes(new TextEncoder().encode(JSON.stringify(payload)));
  let sig;
  try {
    sig = await crypto.subtle.sign(
      "Ed25519",
      key,
      new TextEncoder().encode(`v1.${payloadB64}`),
    );
  } catch {
    return null;
  }
  return { token: `v1.${payloadB64}.${b64urlFromBytes(new Uint8Array(sig))}`, exp: payload.exp, payload };
}

/** Parse + verify a Pro token. Returns the payload, or null. */
async function proTokenPayload(token) {
  if (typeof token !== "string" || token.length > 1024) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const key = await proVerifyKey();
  if (!key) return null;
  let ok = false;
  try {
    ok = await crypto.subtle.verify(
      "Ed25519",
      key,
      b64urlToBytes(parts[2]),
      new TextEncoder().encode(`v1.${parts[1]}`),
    );
  } catch {
    return null;
  }
  if (!ok) return null;
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  } catch {
    return null;
  }
  if (!payload || payload.v !== 1 || payload.rx !== 1) return null;
  if (payload.k !== "t" && payload.k !== "o") return null;
  if (typeof payload.exp !== "number" || payload.exp <= Date.now()) return null;
  return payload;
}

async function proTokenValid(token) {
  return (await proTokenPayload(token)) !== null;
}

/**
 * Scratch engagement state for one user against the public API:
 * { favorite, love, loveCheck, studios, studioTarget }, or null
 * when the Scratch API is unreachable / errors (caller answers 502).
 * Shared by the legacy check (no code) and the code flow.
 *
 *   - favorite: the project is in the user's favorites listing;
 *   - love: Scratch exposes no per-user loves listing (the
 *     /projects/<id>/loves/<user> route is 404 in production), so
 *     this is the project's stats.loves >= 1, disclosed as
 *     loveCheck: "stats-fallback";
 *   - studios: how many studios hold the project (author-namespace
 *     listing — /projects/<id>/studios does not exist).
 */
async function proCheckScratchEngagement(env, scratchName) {
  const { scratchId: scratchProjectId, scratchAuthor } = proConfig(env);
  const api = "https://api.scratch.mit.edu";
  const opts = { headers: { "user-agent": "web-os-relay rx-check" } };
  try {
    let favorite = false;
    for (let page = 0; page < 5 && !favorite; page++) {
      const res = await fetch(
        `${api}/users/${encodeURIComponent(scratchName)}/favorites?limit=40&offset=${page * 40}`,
        opts,
      );
      if (!res.ok) return null;
      const list = await res.json();
      if (!Array.isArray(list)) return null;
      for (const item of list) {
        if (String(item?.id) === String(scratchProjectId)) {
          favorite = true;
          break;
        }
      }
      if (list.length < 40) break;
    }
    const projRes = await fetch(`${api}/projects/${scratchProjectId}`, opts);
    if (!projRes.ok) return null;
    const proj = await projRes.json();
    const loves = Number(proj?.stats?.loves);
    const love = Number.isFinite(loves) && loves >= 1;
    // The project-studios listing lives under the AUTHOR's namespace
    // (/users/<author>/projects/<id>/studios); /projects/<id>/studios
    // does not exist (measured 404 in production, which used to turn
    // every check into a 502). Paginate until a short page; the count
    // is exact for any realistic studio count.
    let studios = 0;
    for (let page = 0; page < 5; page++) {
      const studiosRes = await fetch(
        `${api}/users/${encodeURIComponent(scratchAuthor)}/projects/${scratchProjectId}/studios?limit=40&offset=${page * 40}`,
        opts,
      );
      if (!studiosRes.ok) return null;
      const studiosList = await studiosRes.json();
      if (!Array.isArray(studiosList)) return null;
      studios += studiosList.length;
      if (studiosList.length < 40) break;
    }
    return {
      favorite,
      love,
      loveCheck: "stats-fallback",
      studios,
      studioTarget: PRO_SCRATCH_STUDIO_TARGET,
    };
  } catch {
    return null;
  }
}

/**
 * Verify the Scratch task (legacy, code-less display check).
 * Gate: favorite && love && studios >= studioTarget.
 */
async function proCheckScratch(env, scratchName) {
  const s = await proCheckScratchEngagement(env, scratchName);
  if (!s) return null;
  return {
    ...s,
    ok: s.favorite && s.love && s.studios >= PRO_SCRATCH_STUDIO_TARGET,
  };
}

/**
 * Verify the X task for one user: did this username reply to the
 * configured task post? The post's replies are walked through the
 * same upstream chain as the /xapi gateway (TwitterAPIs first,
 * GetXAPI fallback; serialized with the provider gap), paging
 * until the author is found or the replies run out.
 *
 * When `code` is given (the one-time-code flow), ok additionally
 * requires one of the user's own replies to contain the code in
 * its text — the author match alone no longer suffices, and the
 * walk continues past a code-less reply by the same author in
 * case the coded one sits on a later page.
 *
 * Returns { replied, codeFound?, like:false,
 * likeCheck:"unavailable", ok }, or null when every upstream
 * fails (caller answers 502). The like is reported as
 * not-verifiable on purpose — see the section comment above for
 * the measured reasons; ok rests on the reply.
 */
async function proCheckX(env, xName, code) {
  const { taskUrl } = proConfig(env);
  const idMatch = /\/status\/(\d+)/.exec(taskUrl || "");
  if (!idMatch) return null;
  const tweetId = idMatch[1];
  const target = xName.toLowerCase();
  const wantCode = code ? String(code).toUpperCase() : null;
  const attempts = [
    ...(env.TWITTERAPIS_KEY
      ? [
          {
            gapMs: XAPI_GAP_TAPIS_MS,
            headers: { Authorization: `Bearer ${env.TWITTERAPIS_KEY}` },
            url: (cursor) =>
              `${X_REPLIES_TAPIS_BASE}?tweetId=${encodeURIComponent(tweetId)}` +
              (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""),
            // TwitterAPIs snake_case dialect: tweets[].author.username,
            // paging via has_more + next_cursor.
            entries: (data) =>
              Array.isArray(data?.tweets)
                ? data.tweets.map((tw) => ({
                    name: String(tw?.author?.username ?? ""),
                    text: String(tw?.text ?? tw?.full_text ?? ""),
                  }))
                : null,
            next: (data) =>
              data?.has_more && typeof data?.next_cursor === "string" && data.next_cursor
                ? data.next_cursor
                : null,
          },
        ]
      : []),
    ...(env.GETXAPI_KEY
      ? [
          {
            gapMs: XAPI_GAP_GETX_MS,
            headers: { Authorization: `Bearer ${env.GETXAPI_KEY}` },
            url: (cursor) =>
              `${X_REPLIES_GETX_BASE}?id=${encodeURIComponent(tweetId)}` +
              (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""),
            // GetXAPI (twitterapi.io-shaped): replies[].author.userName,
            // paging via has_more + next_cursor.
            entries: (data) =>
              Array.isArray(data?.replies)
                ? data.replies.map((tw) => ({
                    name: String(tw?.author?.userName ?? ""),
                    text: String(tw?.text ?? tw?.full_text ?? ""),
                  }))
                : null,
            next: (data) =>
              data?.has_more && typeof data?.next_cursor === "string" && data.next_cursor
                ? data.next_cursor
                : null,
          },
        ]
      : []),
  ];
  if (attempts.length === 0) return null;
  for (const att of attempts) {
    let cursor = null;
    let answered = false;
    let failed = false;
    let replied = false;
    for (let page = 0; page < 5; page++) {
      let res;
      try {
        res = await xapiSerialize(
          () =>
            fetch(att.url(cursor), {
              method: "GET",
              headers: att.headers,
              signal: AbortSignal.timeout(XAPI_UPSTREAM_TIMEOUT_MS),
            }),
          att.gapMs,
        );
      } catch {
        failed = true;
        break;
      }
      if (!res.ok) {
        failed = true;
        break;
      }
      let data;
      try {
        data = await res.json();
      } catch {
        failed = true;
        break;
      }
      const entries = att.entries(data);
      if (!entries) {
        failed = true;
        break;
      }
      answered = true;
      for (const entry of entries) {
        if (entry.name.toLowerCase() !== target) continue;
        replied = true;
        if (!wantCode || entry.text.toUpperCase().includes(wantCode)) {
          return {
            replied: true,
            ...(wantCode ? { codeFound: true } : {}),
            like: false,
            likeCheck: "unavailable",
            ok: true,
          };
        }
      }
      cursor = att.next(data);
      if (!cursor) break;
    }
    // A provider that answered completely is authoritative: the
    // username simply is not among the repliers (or none of its
    // replies carries the code). Only a failed provider falls
    // through to the next one.
    if (!failed && answered) {
      return {
        replied,
        ...(wantCode ? { codeFound: false } : {}),
        like: false,
        likeCheck: "unavailable",
        ok: false,
      };
    }
  }
  return null;
}

/* ================================================================== */
/* One-time unlock codes (2026-12-13)                                  */
/*                                                                     */
/* POST /rx/code issues a "WOS-XXXX" code; the record lives in         */
/* SYNC_KV under rxc/<sha256(code)> as { exp, used } so the code        */
/* itself is never a KV key and a leaked key list reveals nothing.     */
/* Codes are single-use: a successful /rx/claim consumes the record,   */
/* and check/claim report codeState so the panel can say exactly       */
/* what is wrong (missing / expired / used) instead of a generic no.   */
/* ================================================================== */

/** Normalise a user-supplied code, or null when it is not shaped
 *  like one (right prefix, 4 chars from the issue alphabet). */
function proNormalizeCode(raw) {
  if (typeof raw !== "string") return null;
  const c = raw.trim().toUpperCase();
  const m = PRO_CODE_RE.exec(c);
  if (!m) return null;
  for (const ch of m[1]) {
    if (!PRO_CODE_ALPHABET.includes(ch)) return null;
  }
  return c;
}

async function proCodeKey(code) {
  return `rxc/${await accountSha256Hex(code)}`;
}

/** Issue a fresh one-time code. Returns { code, exp } or null. */
async function proIssueCode(env) {
  if (!syncStore(env)) return null;
  let suffix = "";
  while (suffix.length < 4) {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    for (const b of bytes) {
      // Rejection sampling: 31-char alphabet, drop bytes >= 248
      // so every character is (near-)uniform.
      if (b < 248 && suffix.length < 4) {
        suffix += PRO_CODE_ALPHABET[b % PRO_CODE_ALPHABET.length];
      }
    }
  }
  const code = `WOS-${suffix}`;
  const exp = Date.now() + PRO_CODE_TTL_MS;
  try {
    await syncStore(env).put(
      await proCodeKey(code),
      JSON.stringify({ exp, used: 0 }),
      { expirationTtl: Math.ceil(PRO_CODE_TTL_MS / 1000) + 60 },
    );
  } catch {
    return null;
  }
  return { code, exp };
}

/** Look up a code record without changing it. */
async function proCodeLookup(env, code) {
  if (!syncStore(env)) return { state: "unavailable" };
  let raw;
  try {
    raw = await syncStore(env).get(await proCodeKey(code));
  } catch {
    return { state: "unavailable" };
  }
  if (!raw) return { state: "missing" };
  let rec;
  try {
    rec = JSON.parse(raw);
  } catch {
    return { state: "missing" };
  }
  if (!rec || typeof rec.exp !== "number" || rec.exp <= Date.now()) {
    return { state: "expired", rec };
  }
  if (rec.used) return { state: "used", rec };
  return { state: "ok", rec };
}

/** Mark a code as redeemed. Only a live, unused code consumes. */
async function proCodeConsume(env, code) {
  const { state, rec } = await proCodeLookup(env, code);
  if (state !== "ok") return false;
  try {
    await syncStore(env).put(
      await proCodeKey(code),
      JSON.stringify({ ...rec, used: 1 }),
      {
        expirationTtl: Math.max(
          60,
          Math.ceil((rec.exp - Date.now()) / 1000) + 60,
        ),
      },
    );
  } catch {
    return false;
  }
  return true;
}

/** Undo a consume (used when token issuance fails after the code
 *  was already redeemed, so the user is not left with a dead code
 *  and no token). */
async function proCodeRestore(env, code) {
  const { rec } = await proCodeLookup(env, code);
  if (!rec) return;
  try {
    await syncStore(env).put(
      await proCodeKey(code),
      JSON.stringify({ ...rec, used: 0 }),
      {
        expirationTtl: Math.max(
          60,
          Math.ceil((rec.exp - Date.now()) / 1000) + 60,
        ),
      },
    );
  } catch {
    /* best effort */
  }
}

/**
 * Verify the Scratch one-time-code task: does the configured
 * project carry a comment by this user whose text contains the
 * code? Top-level comments only (that is what the panel asks the
 * user to post), newest first, paged like the favorites walk.
 * Returns { commented, codeFound, ok }, or null when the Scratch
 * API is unreachable / errors (caller answers 502).
 */
async function proCheckScratchCode(env, scratchName, code) {
  const { scratchId } = proConfig(env);
  const api = "https://api.scratch.mit.edu";
  const opts = { headers: { "user-agent": "web-os-relay rx-check" } };
  const target = scratchName.toLowerCase();
  const want = String(code).toUpperCase();
  let commented = false;
  let codeFound = false;
  try {
    for (let page = 0; page < 5; page++) {
      const res = await fetch(
        `${api}/projects/${scratchId}/comments?limit=40&offset=${page * 40}`,
        opts,
      );
      if (!res.ok) return null;
      const list = await res.json();
      if (!Array.isArray(list)) return null;
      for (const item of list) {
        if (String(item?.author?.username ?? "").toLowerCase() !== target) {
          continue;
        }
        commented = true;
        if (String(item?.content ?? "").toUpperCase().includes(want)) {
          codeFound = true;
        }
      }
      if (list.length < 40) break;
    }
    // Owner instruction 2026-12-30: the star (favorite), the heart
    // (love) and the studio target are mandatory gate conditions
    // together with the coded comment — no longer optional copy.
    const engagement = await proCheckScratchEngagement(env, scratchName);
    if (!engagement) return null;
    return {
      commented,
      codeFound,
      ...engagement,
      ok:
        codeFound &&
        engagement.favorite &&
        engagement.love &&
        engagement.studios >= PRO_SCRATCH_STUDIO_TARGET,
    };
  } catch {
    return null;
  }
}

/* ================================================================== */
/* Web Push (2026-12-13, owner instruction)                            */
/*                                                                     */
/* Subscriptions live in SYNC_KV under push/<sha256(endpoint)> as      */
/* the verbatim PushSubscription JSON ({ endpoint, expirationTime,     */
/* keys: { p256dh, auth } }). /push/subscribe and /push/unsubscribe    */
/* sit behind the same Origin + gate checks as /rx/*.                  */
/* /push/send is the operator-only broadcast: it is called from        */
/* operator tooling rather than a browser page, so instead of the      */
/* Origin/gate checks it requires the PUSH_SEND_SECRET shared          */
/* secret in the x-push-secret header. Delivery follows RFC 8291       */
/* (aes128gcm payload encryption: ECDH P-256 + HKDF-SHA256 +           */
/* AES-128-GCM, implemented over WebCrypto/HMAC below) and RFC 8292    */
/* (VAPID: ES256 JWT signed with the VAPID_PRIVATE_JWK secret; the     */
/* public key ships as the VAPID_PUBLIC_KEY plain binding and is       */
/* embedded in the client). Subscriptions the push service reports     */
/* as gone (404/410) are deleted during a send.                        */
/* ================================================================== */

/** Subscriptions processed per /push/send call (see the batching
 *  note in handlePushRoute). */
const PUSH_SEND_BATCH_SIZE = 20;

function pushConcat(...parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

async function pushSubKey(endpoint) {
  return `push/${await accountSha256Hex(endpoint)}`;
}

async function pushHmacSha256(keyBytes, dataBytes) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, dataBytes));
}

/** HKDF-Expand only (RFC 5869): every Web Push output fits in a
 *  single block (<= 32 bytes), so T(1) is all that is needed. */
async function pushHkdfExpand(prk, info, length) {
  const t1 = await pushHmacSha256(prk, pushConcat(info, Uint8Array.of(1)));
  return t1.slice(0, length);
}

/** Encrypt one payload for one subscription (RFC 8291 §3.3-3.4,
 *  §4: single record, 0x02 final-record delimiter, no padding). */
async function pushEncrypt(subscription, payloadBytes) {
  try {
    const uaPublic = b64urlToBytes(String(subscription?.keys?.p256dh ?? ""));
    const authSecret = b64urlToBytes(String(subscription?.keys?.auth ?? ""));
    if (uaPublic.length !== 65 || authSecret.length < 16) return null;
    const asKeys = await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveBits"],
    );
    const asPublic = new Uint8Array(
      await crypto.subtle.exportKey("raw", asKeys.publicKey),
    );
    const uaKey = await crypto.subtle.importKey(
      "raw",
      uaPublic,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [],
    );
    const ecdhSecret = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: "ECDH", public: uaKey },
        asKeys.privateKey,
        256,
      ),
    );
    const enc = new TextEncoder();
    // IKM: HKDF with the auth secret as salt over the ECDH secret,
    // info = "WebPush: info" || 0x00 || ua_public || as_public.
    const keyInfo = pushConcat(
      enc.encode("WebPush: info"),
      Uint8Array.of(0),
      uaPublic,
      asPublic,
    );
    const ikmPrk = await pushHmacSha256(authSecret, ecdhSecret);
    const ikm = await pushHkdfExpand(ikmPrk, keyInfo, 32);
    // Content keys: HKDF with a fresh salt over the IKM.
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const prk = await pushHmacSha256(salt, ikm);
    const cek = await pushHkdfExpand(
      prk,
      pushConcat(enc.encode("Content-Encoding: aes128gcm"), Uint8Array.of(0)),
      16,
    );
    const nonce = await pushHkdfExpand(
      prk,
      pushConcat(enc.encode("Content-Encoding: nonce"), Uint8Array.of(0)),
      12,
    );
    const plain = pushConcat(payloadBytes, Uint8Array.of(2));
    const cekKey = await crypto.subtle.importKey(
      "raw",
      cek,
      { name: "AES-GCM" },
      false,
      ["encrypt"],
    );
    const cipher = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: nonce, tagLength: 128 },
        cekKey,
        plain,
      ),
    );
    const rs = new Uint8Array(4);
    new DataView(rs.buffer).setUint32(0, 4096, false);
    return pushConcat(salt, rs, Uint8Array.of(asPublic.length), asPublic, cipher);
  } catch {
    return null;
  }
}

let vapidKeyCache = { jwk: null, key: null, failed: false };
async function vapidSignKey(env) {
  const raw = env.VAPID_PRIVATE_JWK || "";
  if (!raw) return null;
  if (vapidKeyCache.jwk !== raw) {
    vapidKeyCache = { jwk: raw, key: null, failed: false };
    try {
      vapidKeyCache.key = await crypto.subtle.importKey(
        "jwk",
        JSON.parse(raw),
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["sign"],
      );
    } catch {
      vapidKeyCache.failed = true;
    }
  }
  return vapidKeyCache.failed ? null : vapidKeyCache.key;
}

/** Build the VAPID Authorization material for one endpoint
 *  (RFC 8292): an ES256 JWT whose aud is the push service origin.
 *  WebCrypto's ECDSA signature is already the raw R||S form JWS
 *  requires. Returns { jwt, publicKey } or null. */
async function vapidAuth(env, endpoint) {
  const key = await vapidSignKey(env);
  if (!key || !env.VAPID_PUBLIC_KEY) return null;
  let aud;
  try {
    aud = new URL(endpoint).origin;
  } catch {
    return null;
  }
  const enc = new TextEncoder();
  const b64json = (obj) =>
    b64urlFromBytes(enc.encode(JSON.stringify(obj)));
  const signingInput = `${b64json({ typ: "JWT", alg: "ES256" })}.${b64json({
    aud,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: "https://web-os-8z3.pages.dev/",
  })}`;
  let sig;
  try {
    sig = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      enc.encode(signingInput),
    );
  } catch {
    return null;
  }
  return {
    jwt: `${signingInput}.${b64urlFromBytes(new Uint8Array(sig))}`,
    publicKey: env.VAPID_PUBLIC_KEY,
  };
}

/** Deliver one encrypted payload to one subscription. */
async function pushSendOne(env, subscription, payloadBytes) {
  const body = await pushEncrypt(subscription, payloadBytes);
  if (!body) return { status: 0, dead: false };
  const vapid = await vapidAuth(env, subscription.endpoint);
  if (!vapid) return { status: 0, dead: false };
  let res;
  try {
    res = await fetch(subscription.endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/octet-stream",
        "content-encoding": "aes128gcm",
        ttl: "86400",
        authorization: `vapid t=${vapid.jwt}, k=${vapid.publicKey}`,
      },
      body,
    });
  } catch {
    return { status: 0, dead: false };
  }
  return { status: res.status, dead: res.status === 404 || res.status === 410 };
}

/* Push endpoint allowlist (Wave 7, 2026-12-13 — SSRF guard).
 * A subscription endpoint is a URL this Worker will POST to on
 * /push/send, so accepting arbitrary https:// URLs would make
 * the relay a blind POST oracle. Real browser push services use
 * a small, known set of hosts:
 *   - Chrome / Edge(Chromium) / Android: fcm.googleapis.com
 *     (older Chrome endpoints were on android.googleapis.com —
 *     long retired; not accepted)
 *   - Firefox: updates.push.services.mozilla.com
 *   - Safari: *.push.apple.com (web.push.apple.com etc.)
 *   - Windows Notification Service (legacy Edge / Windows
 *     clients): *.notify.windows.com
 * Anything else is refused at subscribe time, and re-checked at
 * send time so a record stored before this guard existed is
 * never fetched either. */
const PUSH_ENDPOINT_EXACT_HOSTS = new Set([
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
]);
const PUSH_ENDPOINT_HOST_SUFFIXES = ["push.apple.com", "notify.windows.com"];

function pushEndpointAllowed(endpoint) {
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  if (PUSH_ENDPOINT_EXACT_HOSTS.has(host)) return true;
  return PUSH_ENDPOINT_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith("." + suffix),
  );
}

function pushValidSubscription(sub) {
  if (!sub || typeof sub !== "object") return false;
  if (typeof sub.endpoint !== "string" || !pushEndpointAllowed(sub.endpoint)) {
    return false;
  }
  if (sub.endpoint.length > 1024) return false;
  const keys = sub.keys;
  if (!keys || typeof keys !== "object") return false;
  if (typeof keys.p256dh !== "string" || typeof keys.auth !== "string") {
    return false;
  }
  try {
    if (b64urlToBytes(keys.p256dh).length !== 65) return false;
    if (b64urlToBytes(keys.auth).length < 16) return false;
  } catch {
    return false;
  }
  return true;
}

/** /push/* routes. subscribe/unsubscribe: same Origin gate +
 *  gateAccessOk as the data routes. send: operator secret only. */
async function handlePushRoute(request, env, cors, originOk, sub) {
  const json = (status, obj) =>
    new Response(JSON.stringify(obj), {
      status,
      headers: { "content-type": "application/json", ...cors },
    });

  if (sub === "send") {
    if (request.method !== "POST") {
      return new Response("method not allowed", { status: 405, headers: cors });
    }
    const secret = env.PUSH_SEND_SECRET || "";
    const given = request.headers.get("x-push-secret") || "";
    if (!secret || !timingSafeEqualStr(given, secret)) {
      return json(403, { error: "forbidden" });
    }
    if (!syncStore(env)) {
      return json(503, { error: "push_not_configured" });
    }
    let body;
    try {
      const text = await request.text();
      if (text.length > 8192) throw new Error("too large");
      body = JSON.parse(text);
    } catch (err) {
      return new Response(`bad push body: ${err}`, { status: 400, headers: cors });
    }
    const title =
      typeof body?.title === "string" && body.title ? body.title : "Web OS";
    const text = typeof body?.body === "string" ? body.body : "";
    const url = typeof body?.url === "string" ? body.url : "/";
    const tag = typeof body?.tag === "string" ? body.tag : undefined;
    const payloadBytes = new TextEncoder().encode(
      JSON.stringify({ title, body: text, url, tag }),
    );
    /* Batched sending (Wave 7, 2026-12-13 — fatal-bug class):
     * the old loop walked EVERY subscription serially in one
     * request (list + one kv.get + one fetch per subscriber),
     * which hits the Workers free-tier cap of 50 subrequests
     * per request at roughly 25–45 subscribers and silently
     * stops reaching the rest. Now one call processes at most
     * PUSH_SEND_BATCH_SIZE subscriptions: the KV list page size
     * IS the batch size, so the returned nextCursor resumes
     * exactly after the last processed key. The operator sender
     * loops, passing `cursor` back, until `done` is true (or
     * nextCursor is null), aggregating the counters itself.
     * {total, sent, failed, removed} keep their meaning, now
     * scoped to this batch. Worst case subrequests per call:
     * 1 list + 20 gets + 20 fetches + a few deletes — under 50. */
    const startCursor =
      typeof body?.cursor === "string" && body.cursor ? body.cursor : undefined;
    let total = 0;
    let sent = 0;
    let failed = 0;
    let removed = 0;
    let nextCursor = null;
    let done = false;
    try {
      const res = await syncStore(env).list({
        prefix: "push/",
        cursor: startCursor,
        limit: PUSH_SEND_BATCH_SIZE,
      });
      for (const entry of res.keys || []) {
        const raw = await syncStore(env).get(entry.name);
        if (!raw) continue;
        let subscription;
        try {
          subscription = JSON.parse(raw);
        } catch {
          continue;
        }
        if (!pushValidSubscription(subscription)) continue;
        total++;
        const result = await pushSendOne(env, subscription, payloadBytes);
        if (result.status >= 200 && result.status < 300) {
          sent++;
        } else if (result.dead) {
          await syncStore(env).delete(entry.name);
          removed++;
        } else {
          failed++;
        }
      }
      done = !!(res.list_complete || !res.cursor);
      nextCursor = done ? null : res.cursor;
    } catch {
      return json(502, {
        error: "send_failed",
        total,
        sent,
        failed,
        removed,
        batchSize: PUSH_SEND_BATCH_SIZE,
        nextCursor,
        done,
      });
    }
    return json(200, {
      total,
      sent,
      failed,
      removed,
      batchSize: PUSH_SEND_BATCH_SIZE,
      nextCursor,
      done,
    });
  }

  if (!originOk) {
    return new Response("forbidden origin", { status: 403, headers: cors });
  }
  if (!(await gateAccessOk(request, env))) {
    return new Response("unauthorized", { status: 401, headers: cors });
  }
  if (!syncStore(env)) {
    return json(503, { error: "push_not_configured" });
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";

  if (sub === "subscribe" || sub === "unsubscribe") {
    if (request.method !== "POST") {
      return new Response("method not allowed", { status: 405, headers: cors });
    }
    if (!gateTake("pushsub", ip, 10, 10 / 600000, Date.now())) {
      return json(429, { error: "too_many_attempts" });
    }
    let body;
    try {
      const text = await request.text();
      if (text.length > 8192) throw new Error("too large");
      body = JSON.parse(text);
    } catch (err) {
      return new Response(`bad push body: ${err}`, { status: 400, headers: cors });
    }
    if (sub === "subscribe") {
      const subscription = body?.subscription ?? body;
      if (!pushValidSubscription(subscription)) {
        return json(400, { error: "bad_subscription" });
      }
      await syncStore(env).put(
        await pushSubKey(subscription.endpoint),
        JSON.stringify({
          endpoint: subscription.endpoint,
          expirationTime: subscription.expirationTime ?? null,
          keys: {
            p256dh: subscription.keys.p256dh,
            auth: subscription.keys.auth,
          },
        }),
      );
      return json(200, { ok: true });
    }
    const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
    if (!endpoint) {
      return json(400, { error: "bad_endpoint" });
    }
    await syncStore(env).delete(await pushSubKey(endpoint));
    return json(200, { ok: true });
  }

  return new Response("not found", { status: 404, headers: cors });
}

/** /rx/* routes. Same Origin gate + gateAccessOk as the data routes,
 *  except "adgate" (see PRO_ADGATE_* above): a top-level navigation
 *  landing point, guarded by an IP rate limit instead. */
async function handleProRoute(request, env, cors, originOk, sub) {
  const json = (status, obj) =>
    new Response(JSON.stringify(obj), {
      status,
      headers: { "content-type": "application/json", ...cors },
    });
  if (sub === "adgate") {
    if (request.method !== "GET") {
      return new Response("method not allowed", { status: 405, headers: cors });
    }
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    // Minting is cheap but each token is a day of entitlement:
    // burst 5, refill 5 / 10 min per IP (same shape as /rx/code).
    if (!gateTake("rxadgate", ip, 5, 5 / 600000, Date.now())) {
      return new Response("too many attempts", { status: 429, headers: cors });
    }
    const issued = await proIssueToken(env, "tasks", "adgate", PRO_ADGATE_TTL_MS);
    if (!issued) {
      return new Response("signing unavailable", { status: 503, headers: cors });
    }
    return new Response(null, {
      status: 302,
      headers: {
        Location: `${PRO_ADGATE_TARGET}?rxpass=${encodeURIComponent(issued.token)}`,
        "Cache-Control": "no-store",
      },
    });
  }
  if (!originOk) {
    return new Response("forbidden origin", { status: 403, headers: cors });
  }
  if (!(await gateAccessOk(request, env))) {
    return new Response("unauthorized", { status: 401, headers: cors });
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";

  if (sub === "config") {
    if (request.method !== "GET") {
      return new Response("method not allowed", { status: 405, headers: cors });
    }
    const cfg = proConfig(env);
    return json(200, {
      taskUrl: cfg.taskUrl,
      scratchId: cfg.scratchId,
      scratchAuthor: cfg.scratchAuthor,
      caps: PRO_CAPS,
      publicKey: PRO_PUBLIC_KEY_B64,
    });
  }

  if (sub === "code") {
    if (request.method !== "POST") {
      return new Response("method not allowed", { status: 405, headers: cors });
    }
    // Issuing is cheap but each code is a guessable secret while it
    // lives: burst 5, refill 5 / 10 min per IP.
    if (!gateTake("rxcode", ip, 5, 5 / 600000, Date.now())) {
      return json(429, { error: "too_many_attempts" });
    }
    const issuedCode = await proIssueCode(env);
    if (!issuedCode) {
      return json(503, { error: "code_unavailable" });
    }
    return json(200, { code: issuedCode.code, exp: issuedCode.exp });
  }

  if (sub === "check" || sub === "claim") {
    if (request.method !== "POST") {
      return new Response("method not allowed", { status: 405, headers: cors });
    }
    // Checks fan out to the Scratch public API and the metered X
    // data chain: burst 10, refill 10 / 10 min per IP, same bucket
    // shape as the other routes.
    if (!gateTake("rxchk", ip, 10, 10 / 600000, Date.now())) {
      return json(429, { error: "too_many_attempts" });
    }
    let body;
    try {
      const text = await request.text();
      if (text.length > 4096) throw new Error("too large");
      body = JSON.parse(text);
    } catch (err) {
      return new Response(`bad rx body: ${err}`, { status: 400, headers: cors });
    }
    // One task route (owner instructions 2026-12-29 / 2026-12-30):
    // the Scratch task only — an xName-only request is refused.
    // The caller names its Scratch account; it is re-verified
    // server-side here.
    const hasScratch =
      typeof body?.scratchName === "string" && body.scratchName.length > 0;
    if (!hasScratch) {
      return json(400, { error: "no_task_name" });
    }
    // Ad gate AND Scratch task (2026-12-30): a live ad-gate pass
    // token (from /rx/adgate, sub "adgate") presented in the
    // x-rx-token header. check reports it as adGate; claim refuses
    // without it (adgate_required).
    let adGate = false;
    const adGateToken = request.headers.get("x-rx-token") || "";
    if (adGateToken) {
      const adPayload = await proTokenPayload(adGateToken);
      adGate = !!(adPayload && adPayload.k === "t" && adPayload.s === "adgate");
    }
    // One-time code (2026-12-13): a claim REQUIRES it, a check
    // uses it when present. The code record is consulted first —
    // a dead code (unknown / expired / already redeemed) settles
    // the answer without spending upstream calls.
    const hasCode =
      typeof body?.code === "string" && body.code.trim().length > 0;
    const code = hasCode ? proNormalizeCode(body.code) : null;
    if (hasCode && !code) {
      return json(400, { error: "bad_code" });
    }
    if (sub === "claim" && !code) {
      return json(400, { error: "code_required" });
    }
    let codeState = null;
    if (code) {
      codeState = (await proCodeLookup(env, code)).state;
      if (codeState === "unavailable") {
        return json(503, { error: "code_unavailable" });
      }
      if (codeState !== "ok") {
        if (sub === "check") {
          return json(200, { codeState, x: null, scratch: null, ok: false });
        }
        return json(403, { error: `code_${codeState}` });
      }
    }
    const x = null;
    let scratch = null;
    {
      const scratchName = String(body.scratchName);
      if (!SCRATCH_NAME_RE.test(scratchName)) {
        return json(400, { error: "bad_scratch_name" });
      }
      // With a code, the Scratch gate is the coded comment AND the
      // favorite / love / studio target; the legacy check stays for
      // code-less checks (display only — claims require a code).
      scratch = code
        ? await proCheckScratchCode(env, scratchName, code)
        : await proCheckScratch(env, scratchName);
      if (!scratch) {
        return json(502, { error: "scratch_unreachable" });
      }
    }
    const ok = (scratch?.ok ?? false) && adGate;
    if (sub === "check") {
      // The Scratch fields are also spread at the top level so a
      // client built against the pre-OR shape keeps reading them.
      return json(200, {
        ...(scratch ?? {}),
        x,
        scratch,
        ok,
        adGate,
        ...(codeState ? { codeState } : {}),
      });
    }
    if (!adGate) {
      return json(403, { error: "adgate_required", x, scratch, adGate });
    }
    if (!scratch?.ok) {
      return json(403, { error: "tasks_incomplete", x, scratch, adGate });
    }
    // Redeem the code before signing; if signing then fails, the
    // code is restored so the user is not left with a dead code
    // and no token.
    if (code && !(await proCodeConsume(env, code))) {
      return json(403, { error: "code_used", x, scratch });
    }
    const issued = await proIssueToken(
      env,
      "tasks",
      String(body.scratchName),
    );
    if (!issued) {
      if (code) await proCodeRestore(env, code);
      return json(503, { error: "signing_unavailable" });
    }
    return json(200, { token: issued.token, exp: issued.exp });
  }

  if (sub === "owner") {
    if (request.method !== "POST") {
      return new Response("method not allowed", { status: 405, headers: cors });
    }
    if (!syncStore(env)) {
      return json(503, { error: "sync_not_configured" });
    }
    const sess = await accountSession(env, request);
    if (!sess) {
      return json(401, { error: "session_required" });
    }
    if (sess.accountId.toLowerCase() !== PRO_RESERVED_ACCOUNT_LOWER) {
      return json(403, { error: "not_owner" });
    }
    const issued = await proIssueToken(env, "owner", sess.accountId);
    if (!issued) return json(503, { error: "signing_unavailable" });
    return json(200, { token: issued.token, exp: issued.exp });
  }

  return new Response("not found", { status: 404, headers: cors });
}

/**
 * Read the whole feedback inbox (fb/ notes + rating/ records) from
 * FEEDBACK_KV, newest first. Shared by the key-gated GET /feedback
 * (agent tooling) and the owner-token POST /feedback/inbox (the
 * Settings developer page on the owner's own device).
 */
async function readFeedbackInbox(kv) {
  const parseAll = (rows) => {
    const out = [];
    for (const r of rows) {
      try { out.push({ id: r.name, ...JSON.parse(r.value) }); } catch { /* skip corrupt */ }
    }
    out.sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0));
    return out;
  };
  const [fbRows, ratingRows] = await Promise.all([
    storeListValues(kv, "fb/", 200),
    storeListValues(kv, "rating/", 500),
  ]);
  return { items: parseAll(fbRows), ratings: parseAll(ratingRows) };
}

/* ------------------------------------------------------------------ */
/* Activity analytics (2026-12-29, owner request)                     */
/*                                                                    */
/* POST /activity receives anonymous dwell time + action counts      */
/* from lib/activityAnalytics (sid random per tab, hostname-only     */
/* url_open, no text/query/IP/UA). Records live under "act/" in      */
/* ACTIVITY_KV (falls back to FEEDBACK_KV); /activity/stats returns  */
/* the owner-only aggregation (same x-rx-token kind "o" gate as      */
/* /feedback/inbox). Purely additive: /visit & /feedback are unchanged. */
/* ------------------------------------------------------------------ */

const ACTIVITY_EVENT_TYPES = [
  "app_open",
  "url_open",
  "app_download",
  "video_view",
  "share_click",
  "app_close",
  "app_minimize",
  "window_focus",
  "spotlight_search",
  "theme_change",
  "skin_change",
  "wallpaper_change",
  "settings_change",
  "file_action",
  "ai_prompt",
  "game_play",
  "support_view",
  "ad_gate_open",
  "feedback_open",
  "feedback_submit",
  "oobe_step",
  "oobe_complete",
  "tour_step",
  "tour_complete",
  "entry_gate",
  // 2026-12-30 analytics gaps batch
  "boot_result",
  "gate_issue",
  "proxy_ready",
  "web_search",
  "share_done",
  "ad_gate_intro",
  "ad_gate_pass",
  "pro_activate",
  "app_load_retry",
  "app_load_fail",
  "error",
];
const MAX_ACTIVITY_EVENTS = 200;
const ACT_RETURN_INTERVALS = ["first", "lt1h", "same_day", "1to3d", "4to7d", "8to30d", "31d_plus"];
const ACT_VISIT_BUCKETS = ["v1", "v2_3", "v4_10", "v11_30", "v31_100", "v100_plus"];

/* 2026-12-30 analytics gaps batch: closed whitelists for the session
 * context + boot/proxy/gate/error blocks (coarse class labels only). */
const ACT_DEVICE_CLASSES = ["desktop", "mobile", "tablet"];
const ACT_SCREEN_CLASSES = ["small", "medium", "large", "xlarge"];
const ACT_BROWSERS = ["Chrome", "Edge", "Safari", "Firefox", "Opera", "other"];
const ACT_OSES = ["Windows", "macOS", "Android", "iOS", "ChromeOS", "Linux", "other"];
const ACT_PRO_STATES = ["pro", "adgate", "free"];
const ACT_BOOT_STAGES = ["core", "settings", "session", "apps", "storage", "cache", "network", "desktop"];
const ACT_PROXY_EP = ["primary", "fallback", "same", "none"];
const ACT_PROXY_ENG = ["epoxy", "libcurl"];
const ACT_PROXY_MODES = ["auto", "wisp", "relay"];
const ACT_PROXY_LEGS = ["wisp", "browse", "fetch", "hedge", "other"];

function actAppKey(v) {
  return typeof v === "string" && /^[A-Za-z0-9_.:-]{1,64}$/.test(v) ? v : "";
}

function actPhaseKey(v) {
  return typeof v === "string" && /^[A-Za-z0-9_.:-]{1,48}$/.test(v) ? v : "";
}

/** Sanitize the optional "ret" (return-interval) block of an activity record. */
export function actSanitizeRet(raw) {
  if (!raw || typeof raw !== "object") return null;
  const interval = typeof raw.interval === "string" && ACT_RETURN_INTERVALS.includes(raw.interval) ? raw.interval : "";
  if (!interval) return null;
  const out = { interval };
  if (typeof raw.bucket === "string" && ACT_VISIT_BUCKETS.includes(raw.bucket)) out.bucket = raw.bucket;
  out.visitCount = actNum(raw.visitCount, 100000) || 1;
  return out;
}

/** Sanitize the optional "exit" (drop-off context) block of an activity record. */
export function actSanitizeExit(raw) {
  if (!raw || typeof raw !== "object") return null;
  const phase = actPhaseKey(raw.phase);
  if (!phase) return null;
  const out = { phase };
  const app = actAppKey(raw.app);
  if (app) out.app = app;
  out.booted = raw.booted === true;
  out.bootMs = actNum(raw.bootMs, 3600000);
  if (typeof raw.oobeStep === "number" && Number.isFinite(raw.oobeStep)) {
    out.oobeStep = Math.max(0, Math.min(99, Math.round(raw.oobeStep)));
  }
  if (raw.entryGate === "locked" || raw.entryGate === "passed") out.entryGate = raw.entryGate;
  return out;
}

/** Sanitize the optional "appDwellMs" (per-app dwell delta) block. */
export function actSanitizeDwell(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  let cnt = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (cnt >= 32) break;
    const app = actAppKey(k);
    const ms = actNum(v, 6 * 3600000);
    if (app && ms > 0) {
      out[app] = ms;
      cnt += 1;
    }
  }
  return out;
}

function actNum(v, max) {
  return typeof v === "number" && Number.isFinite(v) && v >= 0
    ? Math.min(max, Math.round(v))
    : 0;
}

function actEnum(v, list) {
  return typeof v === "string" && list.includes(v) ? v : "";
}

function actLangKey(v) {
  return typeof v === "string" && /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(v) ? v : "";
}

function actRefKey(v) {
  return typeof v === "string" && /^[a-z0-9-]{1,32}$/.test(v) ? v : "";
}

function actRefHost(v) {
  return typeof v === "string" && /^[a-z0-9](?:[a-z0-9.-]{0,118}[a-z0-9])?$/.test(v) ? v : "";
}

/** Sanitize the optional "boot" block (boot outcome + deferred stages). */
export function actSanitizeBoot(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = { ok: raw.ok === true };
  const stages = [];
  if (Array.isArray(raw.stages)) {
    for (const s of raw.stages.slice(0, 12)) {
      const v = actEnum(s, ACT_BOOT_STAGES);
      if (v && !stages.includes(v)) stages.push(v);
    }
  }
  const stage = actEnum(raw.stage, ACT_BOOT_STAGES) || stages[0] || "";
  if (stage) out.stage = stage;
  if (stages.length) out.stages = stages;
  if (typeof raw.ms === "number" && Number.isFinite(raw.ms) && raw.ms >= 0) out.ms = actNum(raw.ms, 3600000);
  return out;
}

/** Sanitize the optional "proxy" block (route labels, timings, leg counts). */
export function actSanitizeProxy(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  const ep = actEnum(raw.ep, ACT_PROXY_EP);
  if (ep) out.ep = ep;
  const eng = actEnum(raw.eng, ACT_PROXY_ENG);
  if (eng) out.eng = eng;
  const mode = actEnum(raw.mode, ACT_PROXY_MODES);
  if (mode) out.mode = mode;
  if (typeof raw.ok === "boolean") out.ok = raw.ok;
  if (typeof raw.ms === "number" && Number.isFinite(raw.ms)) out.ms = actNum(raw.ms, 120000);
  if (typeof raw.hok === "boolean") out.hok = raw.hok;
  if (typeof raw.hms === "number" && Number.isFinite(raw.hms)) out.hms = actNum(raw.hms, 120000);
  if (raw.legs && typeof raw.legs === "object" && !Array.isArray(raw.legs)) {
    const legs = {};
    for (const k of ACT_PROXY_LEGS) {
      const v = actNum(raw.legs[k], 100000);
      if (v > 0) legs[k] = v;
    }
    if (Object.keys(legs).length) out.legs = legs;
  }
  if (typeof raw.fails === "number") out.fails = actNum(raw.fails, 100000);
  if (typeof raw.reselect === "number") out.reselect = actNum(raw.reselect, 10000);
  return Object.keys(out).length ? out : null;
}

/** Sanitize the optional "gate" block (gate issuance counters). */
export function actSanitizeGate(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {
    ok: actNum(raw.ok, 10000),
    fail: actNum(raw.fail, 10000),
    ms: actNum(raw.ms, 3600000),
    n: actNum(raw.n, 10000),
    retry: actNum(raw.retry, 10000),
  };
  const stage = actAppKey(raw.stage);
  if (stage) out.stage = stage;
  if (!out.ok && !out.fail && !out.retry && !out.n) return null;
  return out;
}

/** Sanitize the optional "errs" block (classified error counts). */
export function actSanitizeErrs(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  let cnt = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (cnt >= 24) break;
    const cat = actAppKey(k);
    const n = actNum(v, 100000);
    if (cat && n > 0) {
      out[cat] = n;
      cnt += 1;
    }
  }
  return cnt ? out : null;
}

/** Context fields of one /activity body → sanitized record fields. */
export function actSanitizeContext(data) {
  const out = {};
  const lang = actLangKey(data?.lang);
  if (lang) out.lang = lang;
  const dev = actEnum(data?.dev, ACT_DEVICE_CLASSES);
  if (dev) out.dev = dev;
  const scr = actEnum(data?.scr, ACT_SCREEN_CLASSES);
  if (scr) out.scr = scr;
  const br = actEnum(data?.br, ACT_BROWSERS);
  if (br) out.br = br;
  const os = actEnum(data?.os, ACT_OSES);
  if (os) out.os = os;
  const ref = actRefKey(data?.ref);
  if (ref) out.ref = ref;
  if (ref === "external") {
    const refd = actRefHost(data?.refd);
    if (refd) out.refd = refd;
  }
  const ent = actEnum(data?.ent, ACT_PRO_STATES);
  if (ent) out.ent = ent;
  if (data?.bp === 1 || data?.bp === true) out.bp = 1;
  return out;
}

function actJstDateKey(ts) {
  const n = typeof ts === "number" && Number.isFinite(ts) ? ts : Date.now();
  const d = new Date(n + 9 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function topEntries(rec, limit, valueFn) {
  const entries = Object.entries(rec)
    .map(([k, v]) => [k, valueFn(v)])
    .filter(([, v]) => typeof v === "number" && v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit);
  const out = {};
  for (const [k, v] of entries) out[k] = v;
  return out;
}

export async function readActivityStats(kv) {
  const rows = await storeListValues(kv, "act/", 1000);
  const records = [];
  for (const r of rows) {
    try {
      records.push(JSON.parse(r.value));
    } catch {
      /* skip corrupt record */
    }
  }
  records.sort((a, b) => (Number(a.ts) || 0) - (Number(b.ts) || 0));

  const sessionMs = new Map();
  const daySessionSets = new Map();
  const actions = {};
  for (const t of ACTIVITY_EVENT_TYPES) actions[t] = 0;
  const appTotals = {}; // type -> { appKey: n }
  const hostTotals = {};
  const daily = {};
  let totalActiveMs = 0;
  let totalWallMs = 0;

  // 2026-12-29 「解析全部入り」aggregation state
  const sessionReturn = new Map(); // sid -> { interval, bucket }
  const sessionExit = new Map(); // sid -> latest exit context
  const bootMsValues = [];
  const appDwellTotals = {}; // app -> ms
  const appDwellSessionSets = new Map(); // app -> Set(sid)
  const oobeStepSets = new Map(); // step key -> Set(sid)
  const tourStepSets = new Map(); // step key -> Set(sid)
  const oobeComplete = {}; // kind -> count
  const entryGateShow = new Set();
  const entryGatePass = new Set();
  // 2026-12-30: theme usage — distinct sessions per shell theme id.
  const themeSessionSets = new Map(); // theme -> Set(sid)
  // 2026-12-30 analytics gaps batch aggregation state.
  const sessionCtx = new Map(); // sid -> { lang?, dev?, scr?, br?, os?, ref?, ent? } (latest wins)
  const bpSessions = new Set();
  const sessionBoot = new Map(); // sid -> latest boot block
  const sessionProxy = new Map(); // sid -> merged proxy route/timing labels
  const proxyLegTotals = {}; // leg -> requests
  let proxyFails = 0;
  let proxyReselect = 0;
  const gateTotals = { ok: 0, fail: 0, ms: 0, n: 0, retry: 0 };
  const gateSessions = new Set();
  const gateOkSessions = new Set();
  const gateFailSessions = new Set();
  const gateFailStages = {};
  const errorTotals = {}; // category -> count
  const appOpenSessionSets = new Map(); // app -> Set(sid)

  for (const r of records) {
    const sid = typeof r.sid === "string" && r.sid ? r.sid : "unknown";
    const active = actNum(r.activeMs, 86400000);
    const recTheme = actAppKey(r.theme);
    if (recTheme) {
      let tset = themeSessionSets.get(recTheme);
      if (!tset) {
        tset = new Set();
        themeSessionSets.set(recTheme, tset);
      }
      tset.add(sid);
    }
    // 2026-12-30 analytics gaps: session context + boot/proxy/gate/error blocks.
    {
      const rc = actSanitizeContext(r);
      if (Object.keys(rc).length) {
        if (rc.bp) bpSessions.add(sid);
        delete rc.bp;
        const cur = sessionCtx.get(sid) ?? {};
        Object.assign(cur, rc);
        sessionCtx.set(sid, cur);
      }
      const boot = actSanitizeBoot(r.boot);
      if (boot) sessionBoot.set(sid, boot);
      const px = actSanitizeProxy(r.proxy);
      if (px) {
        const sp = sessionProxy.get(sid) ?? {};
        if (px.ep) sp.ep = px.ep;
        if (px.eng) sp.eng = px.eng;
        if (px.mode) sp.mode = px.mode;
        if (typeof px.ok === "boolean") {
          sp.initOk = px.ok;
          if (typeof px.ms === "number") sp.initMs = px.ms;
        }
        if (typeof px.hok === "boolean") {
          sp.hostOk = px.hok;
          if (typeof px.hms === "number") sp.hostMs = px.hms;
        }
        sessionProxy.set(sid, sp);
        if (px.legs) {
          for (const [k, v] of Object.entries(px.legs)) {
            proxyLegTotals[k] = (proxyLegTotals[k] ?? 0) + v;
          }
        }
        if (typeof px.fails === "number") proxyFails += px.fails;
        if (typeof px.reselect === "number") proxyReselect += px.reselect;
      }
      const gt = actSanitizeGate(r.gate);
      if (gt) {
        gateTotals.ok += gt.ok;
        gateTotals.fail += gt.fail;
        gateTotals.ms += gt.ms;
        gateTotals.n += gt.n;
        gateTotals.retry += gt.retry;
        gateSessions.add(sid);
        if (gt.ok > 0) gateOkSessions.add(sid);
        if (gt.fail > 0) {
          gateFailSessions.add(sid);
          const st = gt.stage || "other";
          gateFailStages[st] = (gateFailStages[st] ?? 0) + 1;
        }
      }
      const er = actSanitizeErrs(r.errs);
      if (er) {
        for (const [k, v] of Object.entries(er)) errorTotals[k] = (errorTotals[k] ?? 0) + v;
      }
    }
    const wall = actNum(r.wallMs, 86400000);
    const ts = Number(r.ts) || Date.now();
    const dayKey = actJstDateKey(ts);
    const day = daily[dayKey] ?? { activeMs: 0, actions: 0, sessions: 0 };

    totalActiveMs += active;
    totalWallMs += wall;
    sessionMs.set(sid, (sessionMs.get(sid) ?? 0) + active);
    let daySet = daySessionSets.get(dayKey);
    if (!daySet) {
      daySet = new Set();
      daySessionSets.set(dayKey, daySet);
    }
    daySet.add(sid);
    day.activeMs += active;

    // Return interval: first non-empty one per session.
    const ret = actSanitizeRet(r.ret);
    if (ret && !sessionReturn.has(sid)) sessionReturn.set(sid, ret);

    // Exit context: the latest record wins (records are time-ordered).
    const exit = actSanitizeExit(r.exit);
    if (exit) sessionExit.set(sid, exit);

    // Per-app dwell deltas (sum across batches; sessions counted once per app).
    if (r.appDwellMs && typeof r.appDwellMs === "object") {
      for (const [app, v] of Object.entries(r.appDwellMs)) {
        const key = actAppKey(app);
        const ms = actNum(v, 6 * 3600000);
        if (!key || ms <= 0) continue;
        appDwellTotals[key] = (appDwellTotals[key] ?? 0) + ms;
        let set = appDwellSessionSets.get(key);
        if (!set) {
          set = new Set();
          appDwellSessionSets.set(key, set);
        }
        set.add(sid);
      }
    }

    const events = Array.isArray(r.events) ? r.events : [];
    for (const e of events) {
      if (!e || typeof e !== "object") continue;
      const t = typeof e.t === "string" ? e.t : "";
      if (!ACTIVITY_EVENT_TYPES.includes(t)) continue;
      const n = Math.max(1, Math.min(1000, Math.round(Number(e.n) || 1)));
      actions[t] += n;
      day.actions += n;
      if (typeof e.appId === "string" && e.appId) {
        const bucket = appTotals[t] ?? (appTotals[t] = {});
        bucket[e.appId] = (bucket[e.appId] ?? 0) + n;
        if (t === "app_open") {
          let set = appOpenSessionSets.get(e.appId);
          if (!set) {
            set = new Set();
            appOpenSessionSets.set(e.appId, set);
          }
          set.add(sid);
        }
      }
      if (typeof e.host === "string" && e.host) {
        hostTotals[e.host] = (hostTotals[e.host] ?? 0) + n;
      }
      // Funnel sets (distinct sessions).
      if (t === "oobe_step" && typeof e.appId === "string" && e.appId) {
        let set = oobeStepSets.get(e.appId);
        if (!set) {
          set = new Set();
          oobeStepSets.set(e.appId, set);
        }
        set.add(sid);
      } else if (t === "tour_step" && typeof e.appId === "string" && e.appId) {
        let set = tourStepSets.get(e.appId);
        if (!set) {
          set = new Set();
          tourStepSets.set(e.appId, set);
        }
        set.add(sid);
      } else if (t === "oobe_complete") {
        const kind = typeof e.appId === "string" && e.appId ? e.appId : "done";
        oobeComplete[kind] = (oobeComplete[kind] ?? 0) + n;
      } else if (t === "entry_gate") {
        if (e.appId === "show") entryGateShow.add(sid);
        else if (e.appId === "pass") entryGatePass.add(sid);
      }
    }
    daily[dayKey] = day;
  }

  for (const [k, set] of daySessionSets) {
    if (daily[k]) daily[k].sessions = set.size;
  }
  const dayKeys = Object.keys(daily).sort().slice(-31);
  const dailyOut = {};
  for (const k of dayKeys) dailyOut[k] = daily[k];

  const sessions = sessionMs.size;
  const sessionActives = [...sessionMs.values()].sort((a, b) => a - b);
  const totalActive = sessionActives.reduce((s, v) => s + v, 0);
  const avgActiveMs = sessions ? Math.round(totalActive / sessions) : 0;
  const medianActiveMs = sessions ? sessionActives[Math.floor(sessions / 2)] : 0;
  const distribution = { under1m: 0, "1to3m": 0, "3to10m": 0, "10to30m": 0, over30m: 0 };
  for (const ms of sessionActives) {
    if (ms < 60000) distribution.under1m += 1;
    else if (ms < 180000) distribution["1to3m"] += 1;
    else if (ms < 600000) distribution["3to10m"] += 1;
    else if (ms < 1800000) distribution["10to30m"] += 1;
    else distribution.over30m += 1;
  }

  const byApp = {};
  for (const t of Object.keys(appTotals)) byApp[t] = topEntries(appTotals[t], 20, (v) => v);

  // Return-interval distribution + visit-count buckets (per session).
  const returnIntervals = {};
  for (const k of ACT_RETURN_INTERVALS) returnIntervals[k] = 0;
  const visitBuckets = {};
  for (const k of ACT_VISIT_BUCKETS) visitBuckets[k] = 0;
  for (const ret of sessionReturn.values()) {
    if (ret.interval in returnIntervals) returnIntervals[ret.interval] += 1;
    if (ret.bucket && ret.bucket in visitBuckets) visitBuckets[ret.bucket] += 1;
  }

  // Drop-off ranking: latest exit context per session.
  const exitPhases = {};
  const exitApps = {};
  let exitBeforeBoot = 0;
  let exitAfterBoot = 0;
  for (const [sid, ex] of sessionExit) {
    exitPhases[ex.phase] = (exitPhases[ex.phase] ?? 0) + 1;
    if (ex.app) exitApps[ex.app] = (exitApps[ex.app] ?? 0) + 1;
    if (ex.booted) {
      exitAfterBoot += 1;
      if (ex.bootMs > 0) bootMsValues.push(ex.bootMs);
    } else {
      exitBeforeBoot += 1;
    }
    const m = /^oobe_step_(\d+)$/.exec(ex.phase);
    if (m) {
      const key = `step_${m[1]}`;
      let set = oobeStepSets.get(key);
      if (!set) {
        set = new Set();
        oobeStepSets.set(key, set);
      }
      set.add(sid);
    }
  }
  const avgBootMs = bootMsValues.length
    ? Math.round(bootMsValues.reduce((s, v) => s + v, 0) / bootMsValues.length)
    : 0;
  const bootMsBuckets = { under1s: 0, "1to3s": 0, "3to10s": 0, "10sPlus": 0 };
  for (const ms of bootMsValues) {
    if (ms < 1000) bootMsBuckets.under1s += 1;
    else if (ms < 3000) bootMsBuckets["1to3s"] += 1;
    else if (ms < 10000) bootMsBuckets["3to10s"] += 1;
    else bootMsBuckets["10sPlus"] += 1;
  }

  // OOBE / tour funnels (sessions that reached each step).
  const oobeFunnel = {};
  for (const [k, set] of oobeStepSets) oobeFunnel[k] = set.size;
  const tourFunnel = {};
  for (const [k, set] of tourStepSets) tourFunnel[k] = set.size;

  // Theme usage: sessions per theme, most used first.
  const themeTotals = {};
  for (const [th, set] of themeSessionSets) themeTotals[th] = set.size;
  const themes = topEntries(themeTotals, 20, (v) => v);

  // Per-app dwell totals / average per session using the app.
  const appDwellMs = topEntries(appDwellTotals, 30, (v) => v);
  const appDwellAvgMs = {};
  const appDwellSessions = {};
  for (const app of Object.keys(appDwellMs)) {
    const n = appDwellSessionSets.get(app)?.size ?? 0;
    appDwellSessions[app] = n;
    appDwellAvgMs[app] = n > 0 ? Math.round(appDwellTotals[app] / n) : 0;
  }

  // 2026-12-30 analytics gaps batch outputs.
  const ctxCounts = { lang: {}, dev: {}, scr: {}, br: {}, os: {}, ref: {}, ent: {} };
  for (const c of sessionCtx.values()) {
    for (const dim of Object.keys(ctxCounts)) {
      const val = c[dim];
      if (val) ctxCounts[dim][val] = (ctxCounts[dim][val] ?? 0) + 1;
    }
  }
  const langs = topEntries(ctxCounts.lang, 20, (v) => v);
  const devices = topEntries(ctxCounts.dev, 10, (v) => v);
  const screens = topEntries(ctxCounts.scr, 10, (v) => v);
  const browsers = topEntries(ctxCounts.br, 12, (v) => v);
  const oses = topEntries(ctxCounts.os, 12, (v) => v);
  const refs = topEntries(ctxCounts.ref, 20, (v) => v);
  const proStates = topEntries(ctxCounts.ent, 10, (v) => v);

  const bootDeferred = {};
  let bootOkSessions = 0;
  let bootFailSessions = 0;
  let bootSumMs = 0;
  let bootNMs = 0;
  for (const b of sessionBoot.values()) {
    if (b.ok) {
      bootOkSessions += 1;
    } else {
      bootFailSessions += 1;
      const stages = Array.isArray(b.stages) && b.stages.length ? b.stages : b.stage ? [b.stage] : ["unknown"];
      for (const st of stages) bootDeferred[st] = (bootDeferred[st] ?? 0) + 1;
    }
    if (typeof b.ms === "number" && b.ms > 0) {
      bootSumMs += b.ms;
      bootNMs += 1;
    }
  }
  const bootStats = {
    sessions: sessionBoot.size,
    ok: bootOkSessions,
    fail: bootFailSessions,
    avgMs: bootNMs > 0 ? Math.round(bootSumMs / bootNMs) : 0,
    deferred: topEntries(bootDeferred, 12, (v) => v),
  };

  const epCounts = {};
  const engCounts = {};
  const modeCounts = {};
  const initStats = { ok: 0, fail: 0, msSum: 0, msN: 0 };
  const hostStats = { ok: 0, fail: 0, msSum: 0, msN: 0 };
  for (const sp of sessionProxy.values()) {
    if (sp.ep) epCounts[sp.ep] = (epCounts[sp.ep] ?? 0) + 1;
    if (sp.eng) engCounts[sp.eng] = (engCounts[sp.eng] ?? 0) + 1;
    if (sp.mode) modeCounts[sp.mode] = (modeCounts[sp.mode] ?? 0) + 1;
    if (typeof sp.initOk === "boolean") {
      if (sp.initOk) initStats.ok += 1;
      else initStats.fail += 1;
      if (typeof sp.initMs === "number") {
        initStats.msSum += sp.initMs;
        initStats.msN += 1;
      }
    }
    if (typeof sp.hostOk === "boolean") {
      if (sp.hostOk) hostStats.ok += 1;
      else hostStats.fail += 1;
      if (typeof sp.hostMs === "number") {
        hostStats.msSum += sp.hostMs;
        hostStats.msN += 1;
      }
    }
  }
  const proxyStats = {
    endpoints: topEntries(epCounts, 8, (v) => v),
    engines: topEntries(engCounts, 8, (v) => v),
    modes: topEntries(modeCounts, 8, (v) => v),
    initOk: initStats.ok,
    initFail: initStats.fail,
    avgInitMs: initStats.msN > 0 ? Math.round(initStats.msSum / initStats.msN) : 0,
    hostOk: hostStats.ok,
    hostFail: hostStats.fail,
    avgHostMs: hostStats.msN > 0 ? Math.round(hostStats.msSum / hostStats.msN) : 0,
    legs: topEntries(proxyLegTotals, 8, (v) => v),
    fails: proxyFails,
    reselect: proxyReselect,
  };

  const gateStats = {
    ok: gateTotals.ok,
    fail: gateTotals.fail,
    retry: gateTotals.retry,
    avgMs: gateTotals.n > 0 ? Math.round(gateTotals.ms / gateTotals.n) : 0,
    sessions: gateSessions.size,
    okSessions: gateOkSessions.size,
    failSessions: gateFailSessions.size,
    failStages: topEntries(gateFailStages, 8, (v) => v),
  };

  const appOpenSessionTotals = {};
  for (const [app, set] of appOpenSessionSets) appOpenSessionTotals[app] = set.size;

  // Funnels (2026-12-30): share + ad-gate → Pro, built from the action
  // counts already aggregated (intro → open → pass → claim).
  const funnels = {
    adGate: {
      intro: actions.ad_gate_intro ?? 0,
      open: actions.ad_gate_open ?? 0,
      pass: byApp.ad_gate_pass?.pass ?? 0,
      invalid: byApp.ad_gate_pass?.invalid ?? 0,
      claim: byApp.pro_activate?.claim ?? 0,
    },
    share: {
      click: actions.share_click ?? 0,
      done: actions.share_done ?? 0,
    },
    boot: {
      ok: byApp.boot_result?.ok ?? 0,
    },
    search: {
      spotlight: actions.spotlight_search ?? 0,
      web: actions.web_search ?? 0,
    },
  };

  return {
    sessions,
    batches: records.length,
    totalActiveMs,
    totalWallMs,
    avgActiveMs,
    medianActiveMs,
    distribution,
    actions,
    byApp,
    byHost: topEntries(hostTotals, 20, (v) => v),
    daily: dailyOut,
    exitPhases: topEntries(exitPhases, 30, (v) => v),
    exitApps: topEntries(exitApps, 20, (v) => v),
    exitBeforeBoot,
    exitAfterBoot,
    avgBootMs,
    bootMsBuckets,
    returnIntervals,
    visitBuckets,
    appDwellMs,
    appDwellAvgMs,
    appDwellSessions,
    oobeFunnel,
    tourFunnel,
    oobeComplete,
    entryGate: { show: entryGateShow.size, pass: entryGatePass.size },
    themes,
    /* 2026-12-30 analytics gaps batch */
    langs,
    devices,
    screens,
    browsers,
    oses,
    refs,
    proStates,
    browsePassSessions: bpSessions.size,
    boot: bootStats,
    proxy: proxyStats,
    gate: gateStats,
    errors: topEntries(errorTotals, 24, (v) => v),
    appOpenSessions: topEntries(appOpenSessionTotals, 30, (v) => v),
    funnels,
  };
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin") || "";
    const allowedOrigins = String(env.ALLOWED_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const originOk = allowedOrigins.includes(origin);
    const cors = {
      "Access-Control-Allow-Origin": originOk ? origin : "null",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type, x-proxy-token, x-gate-unlock, x-account-token, x-rx-token",
      "Access-Control-Expose-Headers": "x-relay-meta, x-relay-error",
      Vary: "Origin",
    };

    const url = new URL(request.url);

    // Entry-gate verification (2026-11-28): own origin list and CORS
    // (the InstaBox-only origin is deliberately not in the global
    // ALLOWED_ORIGINS), so it is routed before the generic OPTIONS
    // short-circuit. See handleGateVerify above.
    if (url.pathname === "/gate-verify") {
      return handleGateVerify(request, env);
    }

    // Dynamic unlock token revocation (2026-12-13, Wave 7):
    // operator-only route, authenticated by its own handler.
    if (url.pathname === "/gate-unlock/revoke") {
      return handleGateUnlockRevoke(request, env);
    }

    // Manifest decryption key (2026-12-01): own origin list and
    // CORS like /gate-verify, routed before the generic OPTIONS
    // short-circuit. See handleManifestKey above.
    if (url.pathname === "/manifest-key") {
      return handleManifestKey(request, env);
    }
    if (url.pathname === "/manifest-key/challenge") {
      return handleManifestKeyChallenge(request, env);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    // Proxy gate issuance: challenge + token + the caller's
    // endpoint map, under deploy-rotated path segments. See the
    // gate section above.
    const gateKind = gateRouteKind(url.pathname, env);
    if (gateKind) {
      return handleGateRoute(request, env, cors, originOk, gateKind);
    }

    // Anonymous session / repeat-visit counting (2026-12-25,
    // owner instruction). The client keeps a random visitor id
    // on-device and sends only its SHA-256 hex digest plus a
    // local visit counter, first-visit day, flavor and a coarse
    // UA class. Storage moved from SYNC_KV to D1 (webos-visits,
    // 2026-12-25 owner instruction) so per-boot beacons no
    // longer consume the KV daily write quota (D1 free tier:
    // 100,000 rows written/day vs KV 1,000 writes/day).
    // Tables: visits(h, f, l, c, fl, ua),
    // visit_days(h, day, n). Existing KV visit/* records were
    // migrated; the KV copies are left in place untouched.
    // 2026-12-26 owner instruction: also keep one row per
    // session in visit_sessions(id, h, ts, day, hour, ip, fl,
    // ua, c) — ts is JST server time, ip is the connecting IP
    // taken server-side (CF-Connecting-IP), never client-claimed.
    // Session rows are pruned after 90 days. Still no UA string.
    if (url.pathname === "/visit" || url.pathname === "/visit/stats") {
      if (request.method !== "POST") {
        return new Response("method not allowed", { status: 405, headers: cors });
      }
      if (!originOk) {
        return new Response("forbidden origin", { status: 403, headers: cors });
      }
      if (!(await gateAccessOk(request, env))) {
        return new Response("unauthorized", { status: 401, headers: cors });
      }
      const db = env.VISIT_DB;
      if (!db) {
        return new Response("visit storage not configured", {
          status: 503,
          headers: cors,
        });
      }
      if (url.pathname === "/visit/stats") {
        // Owner-only read, same authorisation as /feedback/inbox.
        const rxPayload = await proTokenPayload(
          request.headers.get("x-rx-token") || "",
        );
        if (!rxPayload || rxPayload.k !== "o") {
          return new Response(JSON.stringify({ error: "not_owner" }), {
            status: 403,
            headers: { "content-type": "application/json", ...cors },
          });
        }
        await db
          .prepare(
            "CREATE TABLE IF NOT EXISTS visit_sessions (" +
              "id INTEGER PRIMARY KEY AUTOINCREMENT, h TEXT, ts TEXT, " +
              "day TEXT, hour INTEGER, ip TEXT, fl TEXT, ua TEXT, c INTEGER, " +
              "country TEXT, region TEXT, city TEXT, asn TEXT, org TEXT, " +
              "ref TEXT, browser TEXT, os TEXT, lang TEXT, screen TEXT)",
          )
          .run();
        for (const col of ["country","region","city","asn","org","ref","browser","os","lang","screen"]) {
          try { await db.prepare("ALTER TABLE visit_sessions ADD COLUMN " + col + " TEXT").run(); } catch {}
        }
        const [totals, buckets, dailyRows, flavorRows, hourlyRows, recentRows, ipRows, countryRows, regionRows, refRows, browserRows, osRows, langRows, screenRows, orgRows, newRepeatRows] = await db.batch([
          db.prepare(
            "SELECT COUNT(*) AS u, COALESCE(SUM(c >= 2), 0) AS r, " +
              "COALESCE(SUM(c), 0) AS t FROM visits",
          ),
          db.prepare(
            "SELECT CASE WHEN c <= 1 THEN '1' WHEN c = 2 THEN '2' " +
              "WHEN c <= 5 THEN '3-5' WHEN c <= 10 THEN '6-10' " +
              "ELSE '11+' END AS b, COUNT(*) AS n FROM visits GROUP BY b",
          ),
          db.prepare(
            "SELECT day, SUM(n) AS n FROM visit_days GROUP BY day " +
              "ORDER BY day DESC LIMIT 60",
          ),
          db.prepare(
            "SELECT fl, COUNT(*) AS n FROM visits WHERE fl <> '' GROUP BY fl",
          ),
          db.prepare(
            "SELECT hour, COUNT(*) AS n FROM visit_sessions " +
              "WHERE day >= date('now', '+9 hours', '-6 days') GROUP BY hour",
          ),
          db.prepare(
            "SELECT ts, ip, fl, ua, c, country, region, city, org, ref, browser, os, lang, screen FROM visit_sessions " +
              "ORDER BY id DESC LIMIT 50",
          ),
          db.prepare(
            "SELECT ip, COUNT(*) AS n, COUNT(DISTINCT h) AS u " +
              "FROM visit_sessions WHERE ip <> '' GROUP BY ip " +
              "ORDER BY n DESC LIMIT 30",
          ),
          db.prepare("SELECT country AS k, COUNT(*) AS n FROM visit_sessions WHERE country <> '' GROUP BY country ORDER BY n DESC LIMIT 20"),
          db.prepare("SELECT (country || ' ' || region) AS k, COUNT(*) AS n FROM visit_sessions WHERE region <> '' GROUP BY country, region ORDER BY n DESC LIMIT 20"),
          db.prepare("SELECT ref AS k, COUNT(*) AS n FROM visit_sessions WHERE ref <> '' GROUP BY ref ORDER BY n DESC LIMIT 20"),
          db.prepare("SELECT browser AS k, COUNT(*) AS n FROM visit_sessions WHERE browser <> '' GROUP BY browser ORDER BY n DESC"),
          db.prepare("SELECT os AS k, COUNT(*) AS n FROM visit_sessions WHERE os <> '' GROUP BY os ORDER BY n DESC"),
          db.prepare("SELECT lang AS k, COUNT(*) AS n FROM visit_sessions WHERE lang <> '' GROUP BY lang ORDER BY n DESC LIMIT 10"),
          db.prepare("SELECT screen AS k, COUNT(*) AS n FROM visit_sessions WHERE screen <> '' GROUP BY screen ORDER BY n DESC"),
          db.prepare("SELECT org AS k, COUNT(*) AS n FROM visit_sessions WHERE org <> '' GROUP BY org ORDER BY n DESC LIMIT 15"),
          db.prepare(
            "SELECT day, COALESCE(SUM(c <= 1), 0) AS nw, COALESCE(SUM(c > 1), 0) AS rp " +
              "FROM visit_sessions GROUP BY day ORDER BY day DESC LIMIT 14",
          ),
        ]);
        const t = totals.results[0] || { u: 0, r: 0, t: 0 };
        const distribution = { "1": 0, "2": 0, "3-5": 0, "6-10": 0, "11+": 0 };
        for (const row of buckets.results) distribution[row.b] = row.n;
        const daily = {};
        for (const row of [...dailyRows.results].reverse()) {
          daily[row.day] = row.n;
        }
        const flavors = {};
        for (const row of flavorRows.results) flavors[row.fl] = row.n;
        const hourly = {};
        for (const row of hourlyRows.results) hourly[row.hour] = row.n;
        return new Response(
          JSON.stringify({
            uniqueVisitors: t.u,
            repeatVisitors: t.r,
            totalSessions: t.t,
            distribution,
            daily,
            flavors,
            hourly,
            recent: recentRows.results,
            ips: ipRows.results,
            countries: Object.fromEntries(countryRows.results.map((r) => [r.k, r.n])),
            regions: Object.fromEntries(regionRows.results.map((r) => [r.k, r.n])),
            refs: Object.fromEntries(refRows.results.map((r) => [r.k, r.n])),
            browsers: Object.fromEntries(browserRows.results.map((r) => [r.k, r.n])),
            oses: Object.fromEntries(osRows.results.map((r) => [r.k, r.n])),
            langs: Object.fromEntries(langRows.results.map((r) => [r.k, r.n])),
            screens: Object.fromEntries(screenRows.results.map((r) => [r.k, r.n])),
            orgs: Object.fromEntries(orgRows.results.map((r) => [r.k, r.n])),
            newRepeat: Object.fromEntries(
              [...newRepeatRows.results].reverse().map((r) => [r.day, { new: r.nw, repeat: r.rp }]),
            ),
          }),
          { headers: { "content-type": "application/json", ...cors } },
        );
      }
      let data;
      try {
        const text = await request.text();
        if (text.length > 1024) throw new Error("too large");
        data = JSON.parse(text);
      } catch {
        return new Response("bad visit body", { status: 400, headers: cors });
      }
      const h = String(data?.h ?? "");
      if (!/^[0-9a-f]{64}$/.test(h)) {
        return new Response("bad visit id", { status: 400, headers: cors });
      }
      const jst = new Date(Date.now() + 9 * 3600 * 1000);
      const day = jst.toISOString().slice(0, 10); // JST day (owner instruction 2026-12-26; was UTC)
      const ts = jst.toISOString().slice(0, 19).replace("T", " "); // JST timestamp
      const hour = jst.getUTCHours();
      const ip = String(
        request.headers.get("cf-connecting-ip") ||
          (request.headers.get("x-forwarded-for") || "").split(",")[0] ||
          "",
      ).trim().slice(0, 64);
      const cf = request.cf || {};
      const clean = (v, n) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
      const country = clean(cf.country, 8);
      const region = clean(cf.region, 64);
      const city = clean(cf.city, 64);
      const asn = cf.asn ? String(cf.asn).slice(0, 16) : "";
      const org = clean(cf.asOrganization, 96);
      const ref = clean(data?.ref, 128).toLowerCase();
      const browser = clean(data?.browser, 24);
      const osName = clean(data?.os, 24);
      const lang = clean(data?.lang, 16);
      const screen = clean(data?.screen, 24);
      const rec = await db
        .prepare("SELECT f, c, fl, ua FROM visits WHERE h = ?")
        .bind(h)
        .first();
      const clientCount = Number(data?.count);
      const first = /^\d{4}-\d{2}-\d{2}$/.test(String(data?.first ?? ""))
        ? String(data.first)
        : day;
      const prevC = rec && typeof rec.c === "number" ? rec.c : 0;
      // Idempotent retry: the client counter only advances on a
      // genuinely new session, so a beacon whose count is
      // already recorded is a retry / duplicate delivery.
      if (
        Number.isInteger(clientCount) &&
        clientCount > 0 &&
        clientCount <= prevC
      ) {
        return new Response(JSON.stringify({ ok: true, deduped: true }), {
          headers: { "content-type": "application/json", ...cors },
        });
      }
      // The client counter is authoritative for the total (it
      // survives dropped beacons); never let it go backwards.
      const c = Math.max(
        prevC + 1,
        Number.isInteger(clientCount) && clientCount > 0 ? clientCount : 0,
      );
      const f = rec?.f && rec.f < first ? rec.f : first;
      const flIn = String(data?.flavor ?? "").slice(0, 16);
      const fl = /^[a-z]+$/.test(flIn) ? flIn : rec?.fl || "";
      const uaIn = String(data?.ua ?? "");
      const ua =
        uaIn === "desktop" || uaIn === "mobile" || uaIn === "tablet"
          ? uaIn
          : rec?.ua || "";
      await db
        .prepare(
          "CREATE TABLE IF NOT EXISTS visit_sessions (" +
            "id INTEGER PRIMARY KEY AUTOINCREMENT, h TEXT, ts TEXT, " +
            "day TEXT, hour INTEGER, ip TEXT, fl TEXT, ua TEXT, c INTEGER, " +
            "country TEXT, region TEXT, city TEXT, asn TEXT, org TEXT, " +
            "ref TEXT, browser TEXT, os TEXT, lang TEXT, screen TEXT)",
        )
        .run();
      for (const col of ["country","region","city","asn","org","ref","browser","os","lang","screen"]) {
        try { await db.prepare("ALTER TABLE visit_sessions ADD COLUMN " + col + " TEXT").run(); } catch {}
      }
      await db.batch([
        db
          .prepare(
            "INSERT INTO visit_sessions (h, ts, day, hour, ip, fl, ua, c, country, region, city, asn, org, ref, browser, os, lang, screen) " +
              "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(h, ts, day, hour, ip, fl, ua, c, country, region, city, asn, org, ref, browser, osName, lang, screen),
        db.prepare(
          "DELETE FROM visit_sessions WHERE day < date('now', '+9 hours', '-90 days')",
        ),
        db
          .prepare(
            "INSERT INTO visits (h, f, l, c, fl, ua) VALUES (?, ?, ?, ?, ?, ?) " +
              "ON CONFLICT(h) DO UPDATE SET f = excluded.f, l = excluded.l, " +
              "c = excluded.c, fl = excluded.fl, ua = excluded.ua",
          )
          .bind(h, f, day, c, fl, ua),
        db
          .prepare(
            "INSERT INTO visit_days (h, day, n) VALUES (?, ?, 1) " +
              "ON CONFLICT(h, day) DO UPDATE SET n = n + 1",
          )
          .bind(h, day),
        // Keep the day map bounded (most recent 90 days).
        db
          .prepare(
            "DELETE FROM visit_days WHERE h = ? AND day < date('now', '+9 hours', '-90 days')",
          )
          .bind(h),
      ]);
      return new Response(JSON.stringify({ ok: true }), {
        headers: { "content-type": "application/json", ...cors },
      });
    }

    // Feedback inbox read for the owner (2026-12-21, owner
    // instruction): the Settings developer page on the owner's own
    // device reads feedback + ratings here, so the owner can check
    // the inbox inside Web OS while developer mode is on. Auth is
    // the rx owner token (kind "o" — issued only to the reserved
    // owner account via the signed-in /rx/owner claim) on top of
    // the usual gate token. The FEEDBACK_READ_KEY never ships in
    // the client bundle. Read-only: deletes stay on the key-gated
    // GET/DELETE route below.
    // Feedback reply notification (2026-12-31): owner replies to a
    // feedback/rating record; the sender device (dh = SHA-256 of its
    // deviceId, never the raw id) fetches replies on next access.
    if (url.pathname === "/feedback/reply" || url.pathname === "/feedback/replies") {
      if (request.method !== "POST") return new Response("method not allowed", { status: 405, headers: cors });
      if (!originOk) return new Response("forbidden origin", { status: 403, headers: cors });
      if (!(await gateAccessOk(request, env))) return new Response("unauthorized", { status: 401, headers: cors });
      const kv = feedbackStore(env);
      if (!kv) return new Response("feedback storage not configured", { status: 503, headers: cors });
      let body = {};
      try { body = JSON.parse((await request.text()).slice(0, 8192)); } catch { return new Response("bad body", { status: 400, headers: cors }); }
      if (url.pathname === "/feedback/reply") {
        const rxPayload = await proTokenPayload(request.headers.get("x-rx-token") || "");
        if (!rxPayload || rxPayload.k !== "o") return new Response(JSON.stringify({ error: "not_owner" }), { status: 403, headers: { "content-type": "application/json", ...cors } });
        const target = String(body?.id ?? "");
        const text = String(body?.text ?? "").trim().slice(0, 1000);
        if (!/^(fb|rating)\/[A-Za-z0-9-]+$/.test(target) || !text) return new Response("bad reply", { status: 400, headers: cors });
        let rec = null;
        try { rec = JSON.parse((await kv.get(target)) || "null"); } catch {}
        if (!rec) return new Response("not found", { status: 404, headers: cors });
        const reply = { id: `reply/${Date.now()}-${Math.random().toString(36).slice(2, 10)}`, target, dh: typeof rec.dh === "string" ? rec.dh : "", text, ts: Date.now() };
        await kv.put(reply.id, JSON.stringify(reply));
        return new Response(JSON.stringify({ ok: true, id: reply.id, deliverable: !!reply.dh }), { headers: { "content-type": "application/json", ...cors } });
      }
      const dh = String(body?.dh ?? "");
      if (!/^[0-9a-f]{64}$/.test(dh)) return new Response("bad dh", { status: 400, headers: cors });
      const replies = [];
      for (const row of await storeListValues(kv, "reply/", 1000)) {
        try { const r = JSON.parse(row.value || "null"); if (r && r.dh === dh) replies.push({ id: r.id, target: r.target, text: r.text, ts: r.ts }); } catch {}
      }
      replies.sort((a, b) => b.ts - a.ts);
      return new Response(JSON.stringify({ replies: replies.slice(0, 20) }), { headers: { "content-type": "application/json", ...cors } });
    }
    if (url.pathname === "/feedback/inbox") {
      if (request.method !== "POST") {
        return new Response("method not allowed", { status: 405, headers: cors });
      }
      if (!originOk) {
        return new Response("forbidden origin", { status: 403, headers: cors });
      }
      if (!(await gateAccessOk(request, env))) {
        return new Response("unauthorized", { status: 401, headers: cors });
      }
      const rxPayload = await proTokenPayload(
        request.headers.get("x-rx-token") || "",
      );
      if (!rxPayload || rxPayload.k !== "o") {
        return new Response(JSON.stringify({ error: "not_owner" }), {
          status: 403,
          headers: { "content-type": "application/json", ...cors },
        });
      }
      const kv = feedbackStore(env);
      if (!kv) {
        return new Response("feedback storage not configured", {
          status: 503,
          headers: cors,
        });
      }
      const { items, ratings } = await readFeedbackInbox(kv);
      return new Response(JSON.stringify({ items, ratings }), {
        headers: { "content-type": "application/json", ...cors },
      });
    }

    // Feedback inbox (2026-11-26): the Web OS Feedback app POSTs
    // improvement notes here; they land in the FEEDBACK_KV namespace
    // so Muse (the agent maintaining Web OS) can read them back out
    // and act on them. Reads/deletes require the FEEDBACK_READ_KEY
    // header — that side is agent tooling, not browser code.
    // App ratings (2026-12-01) share this route with kind:"rating"
    // but are stored under the "rating/" KV prefix and returned in
    // a separate `ratings` array — see the POST branch below.
    if (url.pathname === "/feedback") {
      const kv = feedbackStore(env);
      if (!kv) {
        return new Response("feedback storage not configured", {
          status: 503,
          headers: cors,
        });
      }
      if (request.method === "POST") {
        if (!originOk) {
          return new Response("forbidden origin", { status: 403, headers: cors });
        }
        // Gate (2026-11-28): feedback writes also require a gate
        // token, so the KV inbox cannot be spammed by scripts with
        // a spoofed Origin. GET/DELETE keep the read-key gate.
        if (!(await gateAccessOk(request, env))) {
          return new Response("unauthorized", { status: 401, headers: cors });
        }
        let data;
        try {
          const text = await request.text();
          data = JSON.parse(text);
          // Feedback image attachment: the larger body limit applies
          // only when data.image is present; otherwise the plain
          // 16384 limit stays.
          const limit = data?.image ? 1600000 : 16384;
          if (text.length > limit) throw new Error("too large");
        } catch (err) {
          return new Response(`bad feedback body: ${err}`, {
            status: 400,
            headers: cors,
          });
        }
        // App ratings (2026-12-01): the shell's rating prompt sends
        // {kind:"rating", id, appId, score, appVersion, at} here.
        // Ratings are stored under a separate KV prefix ("rating/")
        // with kind:"rating" on the record, so the feedback inbox
        // (fb/ prefix, read back by the maintenance jobs) never sees
        // them and the auto-fix cycle cannot mistake a rating for an
        // improvement note. The client-generated id doubles as the
        // KV key suffix, which makes re-sends idempotent (a retry
        // after a lost response overwrites the same record instead
        // of duplicating it). No UA / device info is stored for
        // ratings — just app, score, version and timestamps.
        if (data?.kind === "rating") {
          const appId = String(data?.appId ?? "").slice(0, 64);
          const score = data?.score;
          if (!appId || !Number.isInteger(score) || score < 1 || score > 5) {
            return new Response("bad rating", { status: 400, headers: cors });
          }
          const rawId = String(data?.id ?? "");
          const suffix = /^[A-Za-z0-9-]{8,80}$/.test(rawId)
            ? rawId
            : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
          const id = `rating/${suffix}`;
          const at = Number(data?.at);
          const record = {
            kind: "rating",
            ts: Date.now(),
            at: Number.isFinite(at) && at > 0 ? at : Date.now(),
            appId,
            score,
            appVersion: String(data?.appVersion ?? "").slice(0, 16),
            buildId: String(data?.buildId ?? "").slice(0, 128),
            ...(typeof data?.dh === "string" && /^[0-9a-f]{64}$/.test(data.dh) ? { dh: data.dh } : {}),
          };
          // Optional low-rating reason (2026-12-02): the prompt only
          // offers the field at score 1–2 and the client only sends
          // it then; enforce the same rule here, cap the length like
          // the client (1000), and store nothing when empty.
          if (score <= 2 && typeof data?.comment === "string") {
            const comment = data.comment.trim().slice(0, 1000);
            if (comment) record.comment = comment;
          }
          // KV write reduction (2026-12-25): an identical re-send
          // (retry after a lost response) overwrites the same
          // record; skip the put when nothing but ts would change.
          // A changed comment/score still writes, as before.
          try {
            const existing = JSON.parse((await kv.get(id)) || "null");
            if (
              existing &&
              existing.appId === record.appId &&
              existing.score === record.score &&
              existing.at === record.at &&
              (existing.comment || "") === (record.comment || "")
            ) {
              return new Response(JSON.stringify({ ok: true, id, deduped: true }), {
                headers: { "content-type": "application/json", ...cors },
              });
            }
          } catch {
            /* unreadable existing record: fall through and write */
          }
          await kv.put(id, JSON.stringify(record));
          return new Response(JSON.stringify({ ok: true, id }), {
            headers: { "content-type": "application/json", ...cors },
          });
        }
        const note = String(data?.text ?? "").trim();
        if (!note) {
          return new Response("empty feedback", { status: 400, headers: cors });
        }
        const id = `fb/${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        const record = {
          ts: Date.now(),
          appId: String(data?.appId ?? "general").slice(0, 64),
          text: note.slice(0, 4000),
          // 2026-12-29: the Feedback app now sends the category
          // (bug/wish/slow/other) and priority (high/normal/low) the
          // user picked; keep them when present so the developer
          // inbox shows the same fields the sender saw.
          ...(typeof data?.category === "string" && data.category
            ? { category: data.category.slice(0, 16) }
            : {}),
          ...(typeof data?.priority === "string" && data.priority
            ? { priority: data.priority.slice(0, 16) }
            : {}),
          buildId: String(data?.buildId ?? "").slice(0, 128),
          ...(typeof data?.dh === "string" && /^[0-9a-f]{64}$/.test(data.dh) ? { dh: data.dh } : {}),
          ua: (request.headers.get("user-agent") || "").slice(0, 200),
        };
        // Optional image attachment (feedback): store only a valid
        // jpeg/png/webp data URL up to 1,200,000 chars; an invalid
        // image is ignored without rejecting the feedback itself.
        if (
          typeof data?.image === "string" &&
          /^data:image\/(jpeg|png|webp);base64,/.test(data.image) &&
          data.image.length <= 1200000
        ) {
          record.image = data.image;
        }
        await kv.put(id, JSON.stringify(record));
        return new Response(JSON.stringify({ ok: true, id }), {
          headers: { "content-type": "application/json", ...cors },
        });
      }
      if (request.method === "GET" || request.method === "DELETE") {
        const key = request.headers.get("x-feedback-key") || "";
        if (
          !env.FEEDBACK_READ_KEY ||
          !timingSafeEqualStr(key, env.FEEDBACK_READ_KEY)
        ) {
          return new Response("unauthorized", { status: 401, headers: cors });
        }
        if (request.method === "DELETE") {
          const target = url.searchParams.get("id") || "";
          if (!target.startsWith("fb/") && !target.startsWith("rating/")) {
            return new Response("bad id", { status: 400, headers: cors });
          }
          await kv.delete(target);
          return new Response(JSON.stringify({ ok: true }), {
            headers: { "content-type": "application/json", ...cors },
          });
        }
        // App ratings live under their own prefix and are returned
        // in a separate array: existing readers of `items` (the
        // feedback check / auto-fix jobs) are unaffected.
        const { items, ratings } = await readFeedbackInbox(kv);
        return new Response(JSON.stringify({ items, ratings }), {
          headers: { "content-type": "application/json", ...cors },
        });
      }
      return new Response("method not allowed", { status: 405, headers: cors });
    }
    // Activity analytics ingest (2026-12-29): anonymous dwell time +
    // action counts from lib/activityAnalytics. Origin + gate token
    // like /feedback; stored under act/ — never stores IP or UA.
    if (url.pathname === "/activity") {
      if (request.method !== "POST") {
        return new Response("method not allowed", { status: 405, headers: cors });
      }
      if (!originOk) {
        return new Response("forbidden origin", { status: 403, headers: cors });
      }
      if (!(await gateAccessOk(request, env))) {
        return new Response("unauthorized", { status: 401, headers: cors });
      }
      const kv = activityStore(env);
      if (!kv) {
        return new Response("activity storage not configured", { status: 503, headers: cors });
      }
      let data;
      try {
        const text = await request.text();
        if (text.length > 16384) throw new Error("too large");
        data = JSON.parse(text);
      } catch (err) {
        return new Response(`bad activity body: ${err}`, { status: 400, headers: cors });
      }
      const sid = typeof data?.sid === "string" && /^[A-Za-z0-9-]{8,64}$/.test(data.sid) ? data.sid : "";
      if (!sid) return new Response("bad activity sid", { status: 400, headers: cors });
      const activeMs = actNum(data?.activeMs, 86400000);
      const wallMs = actNum(data?.wallMs, 86400000);
      const flavor = typeof data?.flavor === "string"
        ? data.flavor.slice(0, 16).replace(/[^a-z0-9_-]/gi, "")
        : "";
      const events = [];
      if (Array.isArray(data?.events)) {
        for (const e of data.events.slice(0, MAX_ACTIVITY_EVENTS)) {
          if (!e || typeof e !== "object") continue;
          const t = typeof e.t === "string" && /^[a-z_]{1,24}$/.test(e.t) ? e.t : "";
          if (!t) continue;
          const out = { t };
          if (typeof e.appId === "string" && /^[A-Za-z0-9_.:-]{1,64}$/.test(e.appId)) out.appId = e.appId;
          if (typeof e.host === "string" && /^[a-z0-9.-]{1,120}$/.test(e.host)) out.host = e.host.toLowerCase();
          if (typeof e.n === "number" && Number.isFinite(e.n)) {
            out.n = Math.max(1, Math.min(1000, Math.round(e.n)));
          }
          events.push(out);
        }
      }
      // 2026-12-30: active shell theme id (win10, macos, cyber, …).
      const theme = actAppKey(data?.theme);
      // 2026-12-29 「解析全部入り」: optional anonymous extras.
      const ret = actSanitizeRet(data?.ret);
      const exit = actSanitizeExit(data?.exit);
      const appDwellMs = actSanitizeDwell(data?.appDwellMs);
      const hasDwell = Object.keys(appDwellMs).length > 0;
      // 2026-12-30 analytics gaps batch: context fields + boot/proxy/gate/errs.
      const ctxFields = actSanitizeContext(data);
      const hasCtx = Object.keys(ctxFields).length > 0;
      const boot = actSanitizeBoot(data?.boot);
      const proxy = actSanitizeProxy(data?.proxy);
      const gate = actSanitizeGate(data?.gate);
      const errs = actSanitizeErrs(data?.errs);
      if (
        events.length === 0 &&
        activeMs <= 0 &&
        !ret &&
        !exit &&
        !hasDwell &&
        !theme &&
        !hasCtx &&
        !boot &&
        !proxy &&
        !gate &&
        !errs
      ) {
        return new Response(JSON.stringify({ ok: true, stored: false }), {
          headers: { "content-type": "application/json", ...cors },
        });
      }
      const ts = Date.now();
      const id = `act/${ts}-${Math.random().toString(36).slice(2, 10)}`;
      const record = { ts, sid, flavor, activeMs, wallMs, events };
      if (theme) record.theme = theme;
      if (ret) record.ret = ret;
      if (exit) record.exit = exit;
      if (hasDwell) record.appDwellMs = appDwellMs;
      if (hasCtx) Object.assign(record, ctxFields);
      if (boot) record.boot = boot;
      if (proxy) record.proxy = proxy;
      if (gate) record.gate = gate;
      if (errs) record.errs = errs;
      try {
        await kv.put(id, JSON.stringify(record), { expirationTtl: 90 * 24 * 60 * 60 });
      } catch {
        try {
          await kv.put(id, JSON.stringify(record));
        } catch {
          // Store-outage hardening (2026-12-31): analytics is
          // best-effort — a failed save (e.g. KV write quota
          // exhausted) must not surface as a 500 to the client.
          return new Response(JSON.stringify({ ok: true, stored: false }), {
            headers: { "content-type": "application/json", ...cors },
          });
        }
      }
      return new Response(JSON.stringify({ ok: true, id }), {
        headers: { "content-type": "application/json", ...cors },
      });
    }

    // Activity stats for the owner panel (2026-12-29): same owner-token
    // gate as /feedback/inbox — the rx token kind "o" plus the normal
    // gate token. Read-only aggregation; no IP/UA is stored to return.
    if (url.pathname === "/activity/stats") {
      if (request.method !== "POST") {
        return new Response("method not allowed", { status: 405, headers: cors });
      }
      if (!originOk) {
        return new Response("forbidden origin", { status: 403, headers: cors });
      }
      if (!(await gateAccessOk(request, env))) {
        return new Response("unauthorized", { status: 401, headers: cors });
      }
      const rxPayload = await proTokenPayload(request.headers.get("x-rx-token") || "");
      if (!rxPayload || rxPayload.k !== "o") {
        return new Response(JSON.stringify({ error: "not_owner" }), {
          status: 403,
          headers: { "content-type": "application/json", ...cors },
        });
      }
      const kv = activityStore(env);
      if (!kv) {
        return new Response("activity storage not configured", { status: 503, headers: cors });
      }
      const summary = await readActivityStats(kv);
      return new Response(JSON.stringify(summary), {
        headers: { "content-type": "application/json", ...cors },
      });
    }

    // Diagnostics: recent relay hits, recorded via the Cache API
    // (per-PoP, best-effort). Lets us prove from outside whether the
    // browser transport actually reaches this Worker.
    if (request.method === "GET" && url.pathname === "/__stats") {
      // Gate (2026-11-28): the hit log names the hosts users relay
      // to — it is data, so it requires a gate token like the rest.
      if (!(await gateAccessOk(request, env))) {
        return new Response("unauthorized", { status: 401, headers: cors });
      }
      let entries = [];
      try {
        const hit = await caches.default.match("https://relay-stats.internal/log");
        if (hit) entries = await hit.json();
      } catch {
        /* no stats yet */
      }
      return new Response(JSON.stringify({ mem: memLog, cache: entries }), {
        headers: { "content-type": "application/json", ...cors },
      });
    }
    // EnsembleData gateway (2026-11-28): the TikTok app's new
    // primary feed circuit rides EnsembleData's keyword search,
    // but the API token must never ship in the client bundle —
    // the bundle is public JS, so anyone could extract the token
    // and burn the account's daily unit budget (50/day on the
    // free trial). The token lives here as the ENSEMBLE_TOKEN
    // secret binding and this route builds the upstream URL
    // server-side; the browser sends only search parameters.
    // Actions (POST JSON body):
    //   { action: "search", name, period, cursor, country }
    //     -> GET /apis/tt/keyword/search (1 unit per call)
    //   { action: "units", date }
    //     -> GET /apis/customer/get-used-units (0 units)
    // Anything else is rejected, so this route cannot be turned
    // into a general EnsembleData proxy. The upstream status and
    // body pass through verbatim so the client can classify
    // errors (unit exhaustion / trial expiry -> fall back to the
    // keyless circuits).
    if (url.pathname === "/ensemble") {
      if (request.method !== "POST") {
        return new Response("method not allowed", { status: 405, headers: cors });
      }
      if (!originOk) {
        return new Response("forbidden origin", { status: 403, headers: cors });
      }
      // Gate (2026-11-28): this route spends a metered upstream
      // budget; the measured curl+Origin bypass hit exactly here.
      if (!(await gateAccessOk(request, env))) {
        return new Response("unauthorized", { status: 401, headers: cors });
      }
      if (!env.ENSEMBLE_TOKEN) {
        return new Response(
          JSON.stringify({ error: "ensemble_not_configured" }),
          { status: 503, headers: { "content-type": "application/json", ...cors } },
        );
      }
      let body;
      try {
        const text = await request.text();
        if (text.length > 4096) throw new Error("too large");
        body = JSON.parse(text);
      } catch (err) {
        return new Response(`bad ensemble body: ${err}`, {
          status: 400,
          headers: cors,
        });
      }
      const token = encodeURIComponent(env.ENSEMBLE_TOKEN);
      let upstreamUrl = null;
      if (body?.action === "search") {
        const name = String(body.name ?? "").slice(0, 100);
        const period = String(body.period ?? "30");
        const cursor = Number(body.cursor ?? 0);
        const country = String(body.country ?? "");
        if (
          !name ||
          !["0", "1", "7", "30", "90", "180"].includes(period) ||
          !Number.isInteger(cursor) ||
          cursor < 0 ||
          cursor > 100000 ||
          (country !== "" && !/^[A-Z]{2}$/.test(country))
        ) {
          return new Response("bad search params", { status: 400, headers: cors });
        }
        upstreamUrl =
          "https://ensembledata.com/apis/tt/keyword/search" +
          `?name=${encodeURIComponent(name)}&period=${period}&cursor=${cursor}` +
          (country ? `&country=${country}` : "") +
          `&token=${token}`;
      } else if (body?.action === "units") {
        const date = String(body.date ?? "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          return new Response("bad date", { status: 400, headers: cors });
        }
        upstreamUrl =
          "https://ensembledata.com/apis/customer/get-used-units" +
          `?date=${date}&token=${token}`;
      } else {
        return new Response("unknown action", { status: 400, headers: cors });
      }
      let upstream;
      try {
        upstream = await fetch(upstreamUrl, { method: "GET" });
      } catch (err) {
        return new Response(`ensemble upstream failed: ${err}`, {
          status: 502,
          headers: cors,
        });
      }
      const respHeaders = new Headers(cors);
      respHeaders.set(
        "content-type",
        upstream.headers.get("content-type") || "application/json",
      );
      // Search responses are ~1.2MB of raw aweme objects, of
      // which the TikTok client reads a small field subset
      // (see lib/tiktokEnsemble.ts parseAweme). Slimming here
      // cuts the client transfer to ~40KB (~97%) and with it
      // the cold-start stall on slow links. The emitted shape
      // is a strict subset of the upstream shape, so the
      // client's parser is unchanged. Any parse surprise falls
      // back to the verbatim body.
      if (body?.action === "search" && upstream.ok) {
        try {
          const j = await upstream.json();
          const slim = slimEnsembleSearch(j);
          if (slim) {
            return new Response(JSON.stringify(slim), {
              status: 200,
              headers: respHeaders,
            });
          }
        } catch {
          /* fall through to verbatim */
        }
        // upstream.json() consumed the body; re-fetch is not
        // possible, so on slim failure return an error the
        // client treats as transient (it falls back to the
        // keyless circuits for this round).
        return new Response(
          JSON.stringify({ error: "ensemble_slim_failed" }),
          { status: 502, headers: respHeaders },
        );
      }
      return new Response(upstream.body, {
        status: upstream.status,
        headers: respHeaders,
      });
    }
    // TikTok offline download (2026-12-01, TikTok 3.17): the
    // TikTok CDN sends no CORS headers, so the browser cannot
    // read video bytes itself (measured: no ACAO header on
    // tiktokcdn media, and a no-cors fetch yields an empty
    // blob). This route streams one video file from a TikTok
    // CDN host to the app, which stores it in IndexedDB for
    // offline playback. Host-restricted to TikTok CDN families
    // so it cannot become a general proxy; gate token required
    // like the other app routes.
    if (url.pathname === "/ttdl") {
      if (request.method !== "POST") {
        return new Response("method not allowed", { status: 405, headers: cors });
      }
      if (!originOk) {
        return new Response("forbidden origin", { status: 403, headers: cors });
      }
      if (!(await gateAccessOk(request, env))) {
        return new Response("unauthorized", { status: 401, headers: cors });
      }
      let body;
      try {
        const text = await request.text();
        if (text.length > 4096) throw new Error("too large");
        body = JSON.parse(text);
      } catch (err) {
        return new Response(`bad ttdl body: ${err}`, {
          status: 400,
          headers: cors,
        });
      }
      let target;
      try {
        target = new URL(String(body?.url ?? ""));
      } catch {
        return new Response("bad url", { status: 400, headers: cors });
      }
      const host = target.hostname;
      const hostOk =
        target.protocol === "https:" &&
        (host === "tiktokcdn.com" ||
          host.endsWith(".tiktokcdn.com") ||
          host === "tiktokcdn-us.com" ||
          host.endsWith(".tiktokcdn-us.com") ||
          host === "tokcdn.com" ||
          host.endsWith(".tokcdn.com") ||
          host === "muscdn.com" ||
          host.endsWith(".muscdn.com"));
      if (!hostOk) {
        return new Response("host not allowed", { status: 400, headers: cors });
      }
      let upstream;
      try {
        upstream = await fetch(target.toString(), { method: "GET" });
      } catch (err) {
        return new Response(`ttdl upstream failed: ${err}`, {
          status: 502,
          headers: cors,
        });
      }
      if (!upstream.ok || !upstream.body) {
        return new Response(`ttdl upstream ${upstream.status}`, {
          status: 502,
          headers: cors,
        });
      }
      const respHeaders = new Headers(cors);
      respHeaders.set(
        "content-type",
        upstream.headers.get("content-type") || "video/mp4",
      );
      const len = upstream.headers.get("content-length");
      if (len) respHeaders.set("content-length", len);
      return new Response(upstream.body, { status: 200, headers: respHeaders });
    }
    // X API gateway (2026-11-29, X app 2.2; upstream chain
    // re-ordered 2026-12-03 to TwitterAPIs -> GetXAPI, TwittrAPI
    // and twitterapi.io parked): see the gateway section above
    // slimXapiTweet for the design. Same gate treatment as
    // /ensemble — this route spends a metered upstream budget,
    // so the access token is required.
    if (url.pathname === "/xapi") {
      const json = (status, obj, extra = {}) =>
        new Response(JSON.stringify(obj), {
          status,
          headers: { "content-type": "application/json", ...cors, ...extra },
        });
      if (request.method !== "POST") {
        return new Response("method not allowed", { status: 405, headers: cors });
      }
      if (!originOk) {
        return new Response("forbidden origin", { status: 403, headers: cors });
      }
      if (!(await gateAccessOk(request, env))) {
        return new Response("unauthorized", { status: 401, headers: cors });
      }
      let body;
      try {
        const text = await request.text();
        if (text.length > 4096) throw new Error("too large");
        body = JSON.parse(text);
      } catch (err) {
        return new Response(`bad xapi body: ${err}`, { status: 400, headers: cors });
      }
      // Upstream attempts, primary first (2026-12-03 re-order):
      // TwitterAPIs.com, then GetXAPI. Measured on 2026-12-03 the
      // previous chain no longer produced a feed in production
      // (X app "おすすめ" rendered 0 cards): twitterapi.io's free
      // credit is exhausted (provider alert 2026-12-02) and
      // TwittrAPI — healthy on 2026-12-02 — no longer served, so
      // both are PARKED: their slim functions and secret bindings
      // stay in place for reversibility, but they are not
      // attempted. An upstream whose key is not configured is
      // skipped.
      let attempts = null;
      let cacheKey = null;
      if (body?.action === "trends") {
        cacheKey = "https://xapi-cache.internal/trends/jp";
        attempts = [
          ...(env.TWITTERAPIS_KEY
            ? [
                {
                  provider: "twitterapis",
                  url: TAPIS_TRENDS_URL,
                  headers: { Authorization: `Bearer ${env.TWITTERAPIS_KEY}` },
                  gapMs: XAPI_GAP_TAPIS_MS,
                  slim: slimTapisTrends,
                },
              ]
            : []),
          ...(env.GETXAPI_KEY
            ? [
                {
                  provider: "getxapi",
                  url: GETX_TRENDS_URL,
                  headers: { Authorization: `Bearer ${env.GETXAPI_KEY}` },
                  gapMs: XAPI_GAP_GETX_MS,
                  slim: slimGetxTrends,
                },
              ]
            : []),
        ];
      } else if (body?.action === "search") {
        const query = String(body.query ?? "").trim();
        if (!query || query.length > 100) {
          return new Response("bad search query", { status: 400, headers: cors });
        }
        const digest = await sha256Gate(new TextEncoder().encode(query));
        const hex = [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
        cacheKey = `https://xapi-cache.internal/search/${hex}`;
        attempts = [
          ...(env.TWITTERAPIS_KEY
            ? [
                {
                  provider: "twitterapis",
                  url:
                    `${TAPIS_SEARCH_BASE}?query=${encodeURIComponent(query)}` +
                    `&product=${encodeURIComponent("Top")}`,
                  headers: { Authorization: `Bearer ${env.TWITTERAPIS_KEY}` },
                  gapMs: XAPI_GAP_TAPIS_MS,
                  slim: slimTapisSearch,
                },
              ]
            : []),
          ...(env.GETXAPI_KEY
            ? [
                {
                  provider: "getxapi",
                  url:
                    `${GETX_SEARCH_BASE}?q=${encodeURIComponent(query)}` +
                    `&product=${encodeURIComponent("Top")}`,
                  headers: { Authorization: `Bearer ${env.GETXAPI_KEY}` },
                  gapMs: XAPI_GAP_GETX_MS,
                  slim: slimGetxSearch,
                },
              ]
            : []),
        ];
      } else {
        return new Response("unknown action", { status: 400, headers: cors });
      }
      if (attempts.length === 0) {
        return json(503, { error: "xapi_not_configured" });
      }
      const cachedText = await xapiCacheGet(cacheKey);
      if (cachedText !== null) {
        return new Response(cachedText, {
          status: 200,
          headers: {
            "content-type": "application/json",
            "x-xapi-cache": "hit",
            ...cors,
          },
        });
      }
      // One full pass over the attempt chain, as a closure so the
      // background cache-warmer below can re-run the identical
      // pass after a throttled failure.
      const runAttempts = async () => {
        let outText = null;
        let servedBy = null;
        let lastStatus = 0;
        let sawThrottle = false;
        // Shared across the whole chain: the sum of throttle
        // waits in one pass never exceeds the budget, so a
        // request stays fast even when every provider is
        // throttling (the background warmer does the waiting).
        let waitBudgetMs = XAPI_THROTTLE_BUDGET_MS;
        for (const att of attempts) {
          let upstream;
          try {
            upstream = await xapiSerialize(async () => {
              // Throttle retry (2026-12-08, see
              // XAPI_THROTTLE_WAIT_CAP_MS): a 429/503 is retried
              // in place — still inside the serialized section,
              // so no other upstream call slips into the window —
              // honouring the provider's own retry hint
              // (retry_after / retry_after_seconds, in seconds)
              // when it sends one.
              let res = null;
              for (let i = 0; ; i++) {
                if (i > 0) xapiLastAt = Date.now();
                res = await fetch(att.url, {
                  method: "GET",
                  headers: att.headers,
                  signal: AbortSignal.timeout(XAPI_UPSTREAM_TIMEOUT_MS),
                });
                if (res.ok || (res.status !== 429 && res.status !== 503)) break;
                sawThrottle = true;
                let hintMs = null;
                try {
                  const errText = await res.text();
                  const m = /"retry_after(?:_seconds)?"\s*:\s*(\d+(?:\.\d+)?)/.exec(errText);
                  if (m) hintMs = Math.ceil(parseFloat(m[1]) * 1000);
                } catch {
                  /* body unreadable: use the default wait */
                }
                const waitMs = Math.min(
                  hintMs ??
                    XAPI_THROTTLE_DEFAULT_WAITS_MS[i] ??
                    XAPI_THROTTLE_WAIT_CAP_MS,
                  waitBudgetMs,
                );
                if (waitMs <= 0) break;
                waitBudgetMs -= waitMs;
                await new Promise((r) => setTimeout(r, waitMs));
              }
              return res;
            }, att.gapMs);
          } catch {
            // Network error / timeout: fall through to the next
            // upstream instead of failing the request.
            continue;
          }
          if (!upstream.ok) {
            // Any failure — including balance exhaustion — falls
            // through to the fallback. The upstream body is
            // dropped: it is not part of the client contract and
            // may carry account detail. Only the last failure's
            // status is reported if every upstream fails.
            lastStatus = upstream.status;
            continue;
          }
          let slimmed = null;
          try {
            slimmed = att.slim(await upstream.json());
          } catch {
            slimmed = null;
          }
          if (!slimmed) {
            lastStatus = 502;
            continue;
          }
          outText = JSON.stringify(slimmed);
          servedBy = att.provider;
          break;
        }
        return { outText, servedBy, lastStatus, sawThrottle };
      };
      const first = await runAttempts();
      if (first.outText === null) {
        // Throttled everywhere: leave a background retry running
        // (best effort) so the shared cache is warm for the next
        // caller once the providers' capacity window refills.
        if (first.sawThrottle && ctx && typeof ctx.waitUntil === "function") {
          ctx.waitUntil(
            (async () => {
              // Two patient cycles (best effort — the platform
              // may cut background work short): each waits out
              // part of a provider capacity window and re-runs
              // the identical pass; a success fills the cache
              // the failed requester could not wait for.
              for (let cycle = 0; cycle < 2; cycle++) {
                await new Promise((r) => setTimeout(r, 25000));
                const retry = await runAttempts();
                if (retry.outText !== null) {
                  await xapiCachePut(cacheKey, retry.outText);
                  return;
                }
                if (!retry.sawThrottle) return;
              }
            })(),
          );
        }
        return json(first.lastStatus || 502, {
          error: "xapi_upstream",
          ...(first.lastStatus ? { status: first.lastStatus } : {}),
        });
      }
      await xapiCachePut(cacheKey, first.outText);
      return new Response(first.outText, {
        status: 200,
        headers: {
          "content-type": "application/json",
          "x-xapi-cache": "miss",
          "x-xapi-upstream": first.servedBy ?? "",
          ...cors,
        },
      });
    }
    // Account sync (2026-11-30): optional cloud accounts sharing the
    // user profile + OS settings across devices. See the account
    // section above for the design. All sub-routes are POST JSON.
    // Pro entitlement (2026-12-05): config / Scratch task check /
    // token claim / owner grant. See handleProRoute above.
    if (url.pathname.startsWith("/rx/")) {
      return handleProRoute(
        request,
        env,
        cors,
        originOk,
        url.pathname.slice("/rx/".length),
      );
    }

    // Web Push (2026-12-13): subscription registry + operator
    // broadcast. See handlePushRoute above.
    if (url.pathname.startsWith("/push/")) {
      return handlePushRoute(
        request,
        env,
        cors,
        originOk,
        url.pathname.slice("/push/".length),
      );
    }

    // AirDrop presence + signaling (2026-12-16): the relay only
    // brokers introductions between a user's own devices (and
    // 5-digit room guests); transfer payloads stay peer-to-peer.
    // See handleDropRoute above.
    if (url.pathname.startsWith("/drop/")) {
      return handleDropRoute(
        request,
        env,
        cors,
        originOk,
        url.pathname.slice("/drop/".length),
      );
    }

    if (url.pathname.startsWith("/account/")) {
      const json = (status, obj) =>
        new Response(JSON.stringify(obj), {
          status,
          headers: { "content-type": "application/json", ...cors },
        });
      if (request.method !== "POST") {
        return new Response("method not allowed", { status: 405, headers: cors });
      }
      if (!originOk) {
        return json(403, { error: "forbidden_origin" });
      }
      if (!(await gateAccessOk(request, env))) {
        return json(401, { error: "gate_unauthorized" });
      }
      if (!syncStore(env)) {
        return json(503, { error: "sync_not_configured" });
      }
      const kv = syncStore(env);
      const sub = url.pathname.slice("/account/".length);
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const isSyncPut = sub === "sync-put";
      let body;
      try {
        const text = await request.text();
        if (text.length > (isSyncPut ? 8 * 1024 * 1024 : 16384)) {
          throw new Error("too large");
        }
        body = JSON.parse(text);
      } catch (err) {
        return new Response(`bad account body: ${err}`, { status: 400, headers: cors });
      }
      const accountId = String(body?.accountId ?? "");
      const verifier = String(body?.verifier ?? "");

      if (sub === "create") {
        // Account creation: burst 5, refill 5 / 10 min per IP.
        if (!gateTake("acctcreate", ip, 5, 5 / 600000, Date.now())) {
          return json(429, { error: "too_many_attempts" });
        }
        const salt = String(body?.salt ?? "");
        const iter = Number(body?.iter);
        // Sync E2EE (2026-12-15): the client may register a second,
        // independent PBKDF2 salt used ONLY to derive the sync-blob
        // encryption key on the device. The relay stores the salt
        // (salts are not secret) and never sees the key or the
        // plaintext. Optional: pre-E2EE clients create without it
        // and register it later via /account/sync-key-setup.
        const syncSalt = typeof body?.syncSalt === "string" ? body.syncSalt : "";
        if (
          !ACCOUNT_ID_RE.test(accountId) ||
          !salt ||
          salt.length > 64 ||
          syncSalt.length > 64 ||
          !verifier ||
          verifier.length > 128 ||
          !Number.isInteger(iter) ||
          // PBKDF2 floor raised 1,000 -> 100,000 (Wave 7,
          // 2026-12-13). Compatibility verified in the code:
          // this floor applies ONLY at create. Login never
          // re-derives with a hard-coded count — the client
          // fetches the account's stored salt+iter from
          // /account/salt and derives with exactly those, so
          // accounts created under the old floor keep logging
          // in with their original iter. The current client
          // already creates at 100,000 (lib/cloudSync
          // PBKDF2_ITER), so no legitimate create is refused.
          iter < 100000 ||
          iter > 1000000
        ) {
          return json(400, { error: "bad_account_fields" });
        }
        // Reserved owner name (2026-12-05): never registrable via
        // the API in any casing; the owner account is provisioned
        // directly in KV by the maintainer.
        if (accountId.toLowerCase() === PRO_RESERVED_ACCOUNT_LOWER) {
          return json(409, { error: "reserved_name" });
        }
        // Case-insensitive uniqueness: store under the lowercased
        // key, and refuse when any casing of this name is already
        // taken (including legacy exact-case records).
        const key = `acct/${accountId.toLowerCase()}`;
        if (await accountNameTaken(kv, accountId)) {
          return json(409, { error: "account_exists" });
        }
        await kv.put(
          key,
          JSON.stringify({
            accountId,
            salt,
            iter,
            verifierHash: await accountSha256Hex(verifier),
            createdAt: Date.now(),
            ...(syncSalt ? { syncSalt } : {}),
          }),
        );
        return json(200, { ok: true });
      }

      if (sub === "salt") {
        if (!ACCOUNT_ID_RE.test(accountId)) {
          return json(400, { error: "bad_account_fields" });
        }
        const raw = await accountRecordGet(kv, accountId);
        if (!raw) return json(404, { error: "no_such_account" });
        try {
          const rec = JSON.parse(raw);
          // syncSalt rides along (null for pre-E2EE accounts): the
          // login flow needs it to derive the sync encryption key.
          return json(200, {
            salt: rec.salt,
            iter: rec.iter,
            syncSalt: typeof rec.syncSalt === "string" ? rec.syncSalt : null,
          });
        } catch {
          return json(500, { error: "account_record_corrupt" });
        }
      }

      if (sub === "login") {
        // Login attempts: burst 10, refill 10 / 10 min per IP (the
        // same budget shape as the entry-gate verify).
        if (!gateTake("acctlogin", ip, 10, 10 / 600000, Date.now())) {
          return json(429, { error: "too_many_attempts" });
        }
        if (!ACCOUNT_ID_RE.test(accountId) || !verifier || verifier.length > 128) {
          return json(400, { error: "bad_account_fields" });
        }
        const raw = await accountRecordGet(kv, accountId);
        if (!raw) return json(401, { error: "bad_credentials" });
        let rec;
        try {
          rec = JSON.parse(raw);
        } catch {
          return json(500, { error: "account_record_corrupt" });
        }
        const presented = await accountSha256Hex(verifier);
        if (!timingSafeEqualStr(presented, String(rec.verifierHash || ""))) {
          return json(401, { error: "bad_credentials" });
        }
        const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
        const token = [...tokenBytes]
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
        const exp = Date.now() + ACCOUNT_SESSION_TTL_MS;
        await kv.put(
          `sess/${await accountSha256Hex(token)}`,
          JSON.stringify({ accountId, exp }),
          { expirationTtl: Math.floor(ACCOUNT_SESSION_TTL_MS / 1000) },
        );
        return json(200, { ok: true, token, expiresAt: exp });
      }

      // Everything below requires a live session.
      const sess = await accountSession(env, request);
      if (!sess) {
        return json(401, { error: "session_required" });
      }

      if (sub === "logout") {
        await kv.delete(sess.key);
        return json(200, { ok: true });
      }

      if (sub === "sync-key-setup") {
        // Register the sync-E2EE salt on a pre-E2EE account
        // (2026-12-15). First writer wins: once a salt exists it is
        // never overwritten — every device derives the same key
        // from it, and silently swapping it would strand the
        // already-encrypted sync blob. Returns the salt in effect.
        const wanted = typeof body?.syncSalt === "string" ? body.syncSalt : "";
        if (!wanted || wanted.length > 64) {
          return json(400, { error: "bad_sync_fields" });
        }
        const raw = await accountRecordGet(kv, sess.accountId);
        if (!raw) return json(404, { error: "no_such_account" });
        let rec;
        try {
          rec = JSON.parse(raw);
        } catch {
          return json(500, { error: "account_record_corrupt" });
        }
        if (typeof rec.syncSalt === "string" && rec.syncSalt) {
          return json(200, { ok: true, syncSalt: rec.syncSalt, existing: true });
        }
        rec.syncSalt = wanted;
        await kv.put(`acct/${sess.accountId.toLowerCase()}`, JSON.stringify(rec));
        return json(200, { ok: true, syncSalt: wanted, existing: false });
      }

      if (sub === "sync-get") {
        const raw = await kv.get(`sync/${sess.accountId}`);
        if (!raw) return json(200, { ok: true, data: null });
        try {
          return json(200, { ok: true, data: JSON.parse(raw) });
        } catch {
          return json(200, { ok: true, data: null });
        }
      }

      if (sub === "sync-put") {
        const data = body?.data;
        const updatedAt = Number(body?.updatedAt);
        if (!data || typeof data !== "object" || !Number.isFinite(updatedAt)) {
          return json(400, { error: "bad_sync_fields" });
        }
        // Two blob forms (2026-12-15, sync E2EE): the legacy
        // plaintext form { profile, settings } and the encrypted
        // form { enc: "e2ee-v1", iv, ct }, where ct is the AES-GCM
        // ciphertext of the JSON plaintext form, produced and
        // consumed only on the client. The relay stores the
        // encrypted form verbatim — it cannot read it, and the
        // field validation below is shape-only. updatedAt stays
        // outside the ciphertext so the conflict rule keeps
        // working for both forms.
        let blob;
        if (data.enc === "e2ee-v1") {
          if (
            typeof data.iv !== "string" ||
            data.iv.length > 64 ||
            typeof data.ct !== "string" ||
            data.ct.length > 12 * 1024 * 1024
          ) {
            return json(400, { error: "bad_sync_fields" });
          }
          blob = { enc: "e2ee-v1", iv: data.iv, ct: data.ct, updatedAt };
        } else {
          if (
            !data.profile ||
            typeof data.profile !== "object" ||
            !data.settings ||
            typeof data.settings !== "object"
          ) {
            return json(400, { error: "bad_sync_fields" });
          }
          blob = {
            profile: {
              name: String(data.profile.name ?? "").slice(0, 64),
              icon: String(data.profile.icon ?? "").slice(0, 16),
            },
            settings: data.settings,
            updatedAt,
          };
        }
        if (JSON.stringify(blob).length > 8 * 1024 * 1024) {
          return json(413, { error: "sync_too_large" });
        }
        const key = `sync/${sess.accountId}`;
        const existingRaw = await kv.get(key);
        if (existingRaw) {
          try {
            const existing = JSON.parse(existingRaw);
            // KV write reduction (2026-12-25): identical content
            // (everything except updatedAt) needs no put. The
            // stored blob already holds exactly this data; only
            // its timestamp would move, and last-write-wins
            // comparisons keep working off the stored value.
            const { updatedAt: _e, ...existingContent } = existing;
            const { updatedAt: _b, ...blobContent } = blob;
            if (JSON.stringify(existingContent) === JSON.stringify(blobContent)) {
              return json(200, {
                ok: true,
                updatedAt:
                  typeof existing.updatedAt === "number"
                    ? existing.updatedAt
                    : updatedAt,
                deduped: true,
              });
            }
            if (typeof existing.updatedAt === "number" && existing.updatedAt > updatedAt) {
              return json(409, { ok: false, error: "conflict", current: existing });
            }
          } catch {
            /* corrupt existing blob: overwrite */
          }
        }
        await kv.put(key, JSON.stringify(blob));
        return json(200, { ok: true, updatedAt });
      }

      return new Response("not found", { status: 404, headers: cors });
    }
    const isBrowse = url.pathname === "/browse";
    if (request.method !== "POST" || (url.pathname !== "/fetch" && !isBrowse)) {
      return new Response("not found", { status: 404, headers: cors });
    }
    if (!originOk) {
      return new Response("forbidden origin", { status: 403, headers: cors });
    }
    // /browse needs the gate payload itself (the Pro-claim policy
    // below reads it), so it runs the same access check as
    // gateAccessOk but keeps the payload. /fetch keeps the plain
    // boolean check.
    let gatePayload = null;
    if (isBrowse) {
      gatePayload = await gateTokenPayload(request, env);
      if (!gatePayload || (GATE_VERIFY_ORIGINS.includes(origin) && gatePayload.g !== 1)) {
        return new Response("unauthorized", {
          status: 401,
          headers: { ...cors, "x-relay-error": "gate-token-required" },
        });
      }
    } else if (!(await gateAccessOk(request, env))) {
      return new Response("unauthorized", {
        status: 401,
        headers: { ...cors, "x-relay-error": "gate-token-required" },
      });
    }

    let meta;
    let bodyBytes;
    try {
      const buf = new Uint8Array(await request.arrayBuffer());
      if (buf.length < 4) throw new Error("short frame");
      const metaLen = new DataView(buf.buffer, buf.byteOffset, 4).getUint32(0);
      if (4 + metaLen > buf.length) throw new Error("bad meta length");
      meta = JSON.parse(
        new TextDecoder().decode(buf.subarray(4, 4 + metaLen)),
      );
      bodyBytes = buf.subarray(4 + metaLen);
    } catch (err) {
      return new Response(`bad request frame: ${err}`, {
        status: 400,
        headers: { ...cors, "x-relay-error": "bad-frame" },
      });
    }

    let target;
    try {
      target = new URL(meta.url);
    } catch {
      return new Response("bad target url", {
        status: 400,
        headers: { ...cors, "x-relay-error": "bad-url" },
      });
    }
    if (target.protocol !== "https:" && target.protocol !== "http:") {
      return new Response("unsupported scheme", {
        status: 400,
        headers: { ...cors, "x-relay-error": "bad-scheme" },
      });
    }
    if (isBrowse) {
      const policyError = browsePolicyError(target.hostname, gatePayload);
      if (policyError) {
        return new Response(`browse refused: ${policyError}`, {
          status: 403,
          headers: { ...cors, "x-relay-error": policyError },
        });
      }
    } else if (!hostAllowed(target.hostname)) {
      return new Response("host not on relay allowlist", {
        status: 403,
        headers: { ...cors, "x-relay-error": "host-not-allowed" },
      });
    }

    const headers = new Headers();
    for (const pair of meta.headers || []) {
      if (!Array.isArray(pair) || pair.length < 2) continue;
      const name = String(pair[0]).toLowerCase();
      if (SKIP_REQUEST_HEADERS.has(name)) continue;
      headers.append(name, String(pair[1]));
    }

    const method = String(meta.method || "GET").toUpperCase();
    // /browse only (Wave 7 + dl-stream2 + browse-stream): the
    // upstream timeout is an AbortController so it can be RELEASED
    // once the response headers are in — every /browse response
    // streams straight through (see the /browse branch below) and
    // must not be cut at 20s; the timer still bounds connect +
    // headers. /fetch keeps its previous unbounded behaviour.
    let browseAbort = null;
    let browseTimer = null;
    if (isBrowse) {
      browseAbort = new AbortController();
      browseTimer = setTimeout(() => {
        try {
          browseAbort.abort(
            new DOMException("browse upstream timeout", "TimeoutError"),
          );
        } catch {
          browseAbort.abort();
        }
      }, BROWSE_TIMEOUT_MS);
    }
    let upstream;
    try {
      upstream = await fetch(target.toString(), {
        method,
        headers,
        body:
          method === "GET" || method === "HEAD" || bodyBytes.length === 0
            ? undefined
            : bodyBytes,
        redirect: "manual",
        ...(isBrowse ? { signal: browseAbort.signal } : {}),
      });
    } catch (err) {
      if (browseTimer) clearTimeout(browseTimer);
      if (
        isBrowse &&
        (err?.name === "TimeoutError" || err?.name === "AbortError")
      ) {
        return new Response("upstream fetch timed out", {
          status: 504,
          headers: { ...cors, "x-relay-error": "upstream-timeout" },
        });
      }
      return new Response(`upstream fetch failed: ${err}`, {
        status: 502,
        headers: { ...cors, "x-relay-error": "fetch-failed" },
      });
    }

    const respHeaders = [];
    const setCookies =
      typeof upstream.headers.getSetCookie === "function"
        ? upstream.headers.getSetCookie()
        : [];
    let setCookiePushed = false;
    upstream.headers.forEach((value, key) => {
      const name = key.toLowerCase();
      if (SKIP_RESPONSE_HEADERS.has(name)) return;
      if (name === "set-cookie") {
        if (!setCookiePushed) {
          setCookiePushed = true;
          if (setCookies.length > 0) {
            for (const sc of setCookies) respHeaders.push(["set-cookie", sc]);
          } else {
            respHeaders.push(["set-cookie", value]);
          }
        }
        return;
      }
      respHeaders.push([name, value]);
    });
    if (!setCookiePushed && setCookies.length > 0) {
      for (const sc of setCookies) respHeaders.push(["set-cookie", sc]);
    }

    // Record the hit for /__stats (best-effort; never blocks the reply
    // path beyond a small cache write).
    memLog.push({
      ts: new Date().toISOString(),
      host: target.hostname,
      method,
      status: upstream.status,
      origin,
      route: isBrowse ? "browse" : "fetch",
    });
    if (memLog.length > 30) memLog.splice(0, memLog.length - 30);
    // Persist off the reply path: the cache read-modify-write is
    // diagnostics only, so let waitUntil carry it after the
    // response has been returned.
    ctx.waitUntil(
      (async () => {
        try {
          const key = "https://relay-stats.internal/log";
          let entries = [];
          const prev = await caches.default.match(key);
          if (prev) entries = await prev.json();
          entries.push({
            ts: new Date().toISOString(),
            host: target.hostname,
            method,
            status: upstream.status,
            origin,
            route: isBrowse ? "browse" : "fetch",
          });
          entries = entries.slice(-30);
          await caches.default.put(
            key,
            new Response(JSON.stringify(entries), {
              headers: { "content-type": "application/json" },
            }),
          );
        } catch {
          /* diagnostics only */
        }
      })(),
    );

    // dl-stream2: decide download-ness before the meta frame is
    // built — for a download response the (truthful) content-length
    // is restored into the relayed headers so the client knows the
    // total (progress + size verification). It is only restored
    // when the Worker did not transcode the body (no
    // content-encoding), which is exactly the case where the
    // declared length describes the streamed bytes.
    const browseDownload =
      isBrowse && browseResponseIsDownload(upstream.headers, target.toString());
    if (browseDownload) {
      const len = upstream.headers.get("content-length");
      if (len && !upstream.headers.get("content-encoding")) {
        respHeaders.push(["content-length", len]);
      }
    }

    const metaObj = {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: respHeaders,
    };
    const outHeaders = new Headers(cors);
    outHeaders.set(
      "x-relay-meta",
      b64urlEncode(new TextEncoder().encode(JSON.stringify(metaObj))),
    );
    outHeaders.set("content-type", "application/octet-stream");
    if (isBrowse) {
      if (browseDownload) {
        // dl-stream2: file downloads stream straight through (the
        // /fetch behaviour) — no page cap, and the upstream timer
        // is released now that headers are in; the byte ceiling in
        // capStreamBytes is the remaining bound.
        if (browseTimer) clearTimeout(browseTimer);
        return new Response(
          capStreamBytes(upstream.body, BROWSE_DOWNLOAD_MAX_BYTES),
          { status: 200, headers: outHeaders },
        );
      }
      // browse-stream (2026-12-16): ordinary responses stream
      // straight through too, generalizing dl-stream2. The Wave 7
      // buffered read cut long-flowing responses twice over: the
      // 20s timer kept running across the whole body read, and no
      // byte reached the client until the last one had arrived —
      // a streamed response that pauses while the server works
      // (the reported case: Google AI Mode's answer stream, after
      // which the follow-up composer never rendered) died at 20s
      // or sat invisible until it completed. Now the timer is
      // released once the headers are in (it still bounds connect
      // + headers, so a silent upstream still 504s), and the body
      // streams with the page ceiling enforced WHILE streaming via
      // capStreamBytes: a body that outgrows the ceiling errors
      // the stream, so the client sees a failed load, never a
      // silently truncated page. One Wave 7 behaviour is kept
      // verbatim: a truthful declared content-length over the
      // ceiling is refused up front with the clean 413, without
      // reading a byte.
      const declared = Number(upstream.headers.get("content-length"));
      if (Number.isFinite(declared) && declared > BROWSE_MAX_RESPONSE_BYTES) {
        if (browseTimer) clearTimeout(browseTimer);
        try {
          await upstream.body?.cancel();
        } catch {
          /* already gone */
        }
        return new Response("upstream response too large", {
          status: 413,
          headers: { ...cors, "x-relay-error": "response-too-large" },
        });
      }
      if (browseTimer) clearTimeout(browseTimer);
      return new Response(
        capStreamBytes(upstream.body, BROWSE_MAX_RESPONSE_BYTES),
        { status: 200, headers: outHeaders },
      );
    }
    return new Response(upstream.body, { status: 200, headers: outHeaders });
  },
};
