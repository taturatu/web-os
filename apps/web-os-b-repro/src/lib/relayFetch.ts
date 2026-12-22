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

const RELAY_URL = "https://web-os-relay.example.workers.dev/fetch";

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
  let res: Response;
  try {
    res = await fetch(RELAY_URL, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: buf,
      signal: ctl.signal,
    });
  } finally {
    clearTimeout(timer);
  }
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
  return {
    status: parsed.status,
    statusText: parsed.statusText ?? "",
    headers: headerMap,
    bodyText: await res.text(),
  };
}
