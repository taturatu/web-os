/**
 * Web OS boot gateway (2026-12-08, owner instruction: the operator-
 * identifying relay hostname must not be readable in the shipped
 * client JS — "make it readable only when called from specific
 * domains, like the proxy").
 *
 * This file is SERVER-SIDE ONLY code: it is deployed as the
 * _worker.js of a dedicated, neutrally named Pages project and is
 * never served to a browser. The shell bundles contain nothing but
 * this project's own (non-identifying) pages.dev address.
 *
 * It forwards exactly the three bootstrap routes the shell needs
 * BEFORE any protected channel exists — the entry-gate password
 * check and the manifest/chunk key delivery:
 *
 *   POST /gate-verify
 *   POST /manifest-key
 *   POST /manifest-key/challenge
 *
 * and only for callers whose Origin is one of the Web OS editions
 * (anything else gets a plain 404, indistinguishable from a
 * missing file). The forward carries the real caller Origin and
 * the real client IP in x-boot-* headers, authenticated by a
 * shared secret (substituted at deploy time from
 * tools/pages-deploy/boot-bindings.json; the relay holds the same
 * value as its BOOT_SECRET binding and trusts the headers only
 * when the secret matches). The relay therefore keeps applying
 * its own per-route Origin allowlists and per-IP rate limits to
 * the real caller, exactly as on the direct path — the gateway
 * adds no trust of its own.
 *
 * Everything else on this project 404s. The data plane (gate
 * issuance, /fetch, /browse, ...) does NOT pass through here: it
 * keeps going straight to the relay from the obfuscated gate
 * module, as before.
 */

const RELAY_BASE = "https://web-os-relay.example.workers.dev";
const BOOT_SECRET = "__BOOT_SECRET__";

const ALLOWED_ORIGINS = new Set([
  "https://web-os-8z3.pages.dev",
  "https://iexp6066q94yj0cwbmnrtltay.pages.dev",
  "https://ty0sz5mlwa3s6402p1shyuqtq.pages.dev",
  "https://i8simgsy86wsncnng61o2v8pj.pages.dev",
  "https://qbr7z6h9vvop1415ojbox6k8k.pages.dev",
  "https://1ld6dxueab30cuj7zw0x67d8a.pages.dev",
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:8088",
]);

const ROUTES = new Set(["/gate-verify", "/manifest-key", "/manifest-key/challenge"]);

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    if (!ROUTES.has(url.pathname) || !ALLOWED_ORIGINS.has(origin)) {
      return new Response("not found", { status: 404 });
    }
    const cors = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type, x-gate-unlock",
      Vary: "Origin",
    };
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== "POST") {
      return new Response("not found", { status: 404 });
    }
    const headers = new Headers();
    headers.set("content-type", request.headers.get("content-type") || "application/json");
    const unlock = request.headers.get("x-gate-unlock");
    if (unlock) headers.set("x-gate-unlock", unlock);
    headers.set("x-boot-origin", origin);
    headers.set("x-boot-secret", BOOT_SECRET);
    const ip = request.headers.get("CF-Connecting-IP");
    if (ip) headers.set("x-boot-ip", ip);
    const body = await request.text();
    let res;
    try {
      res = await fetch(RELAY_BASE + url.pathname, { method: "POST", headers, body });
    } catch {
      return new Response(JSON.stringify({ ok: false, error: "gateway_upstream" }), {
        status: 502,
        headers: { "content-type": "application/json", ...cors },
      });
    }
    const out = new Headers(cors);
    out.set("content-type", res.headers.get("content-type") || "application/json");
    return new Response(res.body, { status: res.status, headers: out });
  },
};
