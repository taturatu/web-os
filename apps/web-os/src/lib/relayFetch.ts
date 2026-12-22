/**
 * relayFetch — fetch a URL through the Web OS native-TLS relay
 * (Cloudflare Worker "web-os-relay") instead of going direct from the
 * browser. Used by apps whose API access should ride the proxy
 * (user request, 2026-11-26: TikTok oEmbed via proxy).
 *
 * Protocol (see apps/relay-worker/src/index.js):
 *   POST /fetch  body = [uint32 BE meta length][meta JSON][raw body]
 *   meta = { url, method, headers: [[name, value], ...] }
 *   reply = HTTP 200 + "x-relay-meta" header (base64url JSON
 *           { status, statusText, headers: [[name, value], ...] }),
 *           body = the upstream body verbatim.
 * The Worker gates on the caller's Origin and a host allowlist, and
 * does NOT follow redirects — a 3xx status and its Location header
 * come back in the meta, so callers can walk redirect chains
 * themselves (used for vm.tiktok.com short links).
 */

import { gateFetch, relayEndpoint } from "./proxyGate";

/** The relay host is the proxy-gate issuer (lib/proxyGate). */
const RELAY_URL = relayEndpoint("/fetch");

export interface RelayResponse {
  status: number;
  statusText: string;
  /** Response headers, names lower-cased. */
  headers: Map<string, string>;
  bodyText: string;
}

function b64urlDecodeToString(s: string): string {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export async function relayFetch(
  url: string,
  init: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
  } = {},
): Promise<RelayResponse> {
  // All flavors use the relay for app API transports: the Worker
  // authorizes caller Origins and requires a proxy-gate token, and
  // the service apps' data routes (Instagram / TikTok / YouTube /
  // X / Niconico / Yahoo / Amazon) are built on it — including in
  // the InstaBox-only (public) edition, whose apps must work
  // standalone (owner instruction, 2026-11-29: the edition's
  // first routes must function there). The flavor's Wisp-only
  // rule applies to proxied *browsing* (lib/proxy, ProxyFrame),
  // which stays pinned to the direct Wisp route — not to these
  // app transports. (An earlier design disabled the relay here;
  // that predated the relay-based app generation and left the
  // public edition's apps unable to load at all.)
  const method = (init.method ?? "GET").toUpperCase();
  const headerPairs: [string, string][] = Object.entries(init.headers ?? {});
  const meta = new TextEncoder().encode(
    JSON.stringify({ url, method, headers: headerPairs }),
  );
  const bodyBytes = init.body
    ? new TextEncoder().encode(init.body)
    : new Uint8Array(0);
  const buf = new ArrayBuffer(4 + meta.length + bodyBytes.length);
  const frame = new Uint8Array(buf);
  new DataView(buf).setUint32(0, meta.length);
  frame.set(meta, 4);
  frame.set(bodyBytes, 4 + meta.length);

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), init.timeoutMs ?? 25000);
  try {
    const res = await gateFetch(RELAY_URL, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: buf,
      signal: ctl.signal,
    });
    const metaHeader = res.headers.get("x-relay-meta");
    if (!res.ok || !metaHeader) {
      const err = res.headers.get("x-relay-error");
      throw new Error(`relay ${res.status}${err ? ` (${err})` : ""}`);
    }
    const parsed = JSON.parse(b64urlDecodeToString(metaHeader)) as {
      status: number;
      statusText?: string;
      headers?: [string, string][];
    };
    const headerMap = new Map<string, string>();
    for (const [k, v] of parsed.headers ?? []) {
      headerMap.set(String(k).toLowerCase(), String(v));
    }
    // The abort timer stays armed until the body is fully read:
    // it used to be cleared as soon as the headers landed, so a
    // response whose body stalled (slow-drip upstream) left
    // `res.text()` pending forever. In TikTok's feed pool that
    // meant a load-more round that never settled — the footer
    // stuck on "次の動画を読み込んでいます…" and busyRef stayed
    // latched, so no batch ever loaded again (user report
    // 2026-11-27). Regression test:
    // web-os-test/scripts/relayfetch-timeout-test.mjs.
    return {
      status: parsed.status,
      statusText: parsed.statusText ?? "",
      headers: headerMap,
      bodyText: await res.text(),
    };
  } finally {
    clearTimeout(timer);
  }
}
