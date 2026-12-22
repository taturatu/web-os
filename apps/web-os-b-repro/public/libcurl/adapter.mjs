// Adapter between Bare-Mux 2.1.x and @mercuryworkshop/libcurl-transport.
//
// Why this file exists:
// Bare-Mux 2.1.x hands request headers to the transport as a *plain
// object* (Object.fromEntries of the Headers — see bare-mux's client
// fetch/websocket code). libcurl-transport 2.x instead iterates them
// (`for (let [key, value] of headers)` in request()/connect()), which
// throws "TypeError: headers is not iterable" for a plain object — the
// same incompatibility that pins epoxy-transport to 2.1.29. This wrapper
// is the default export Bare-Mux instantiates; it converts plain-object
// headers to [key, value] entry arrays and delegates everything else to
// the real LibcurlClient in ./index.mjs (copied from node_modules by
// scripts/copy-assets.mjs).
//
// Why libcurl at all: epoxy's hyper-based HTTP/2 implementation gets
// RST_STREAM (PROTOCOL_ERROR) from YouTube's servers even over a healthy
// Wisp tunnel, while a standards-compliant h2 client (curl/nghttp2)
// succeeds. libcurl.js is real curl compiled to WASM, so its HTTP/2
// stack behaves like the latter.
import LibcurlClient from "./index.mjs";

function toHeaderEntries(headers) {
  if (headers == null) return [];
  // Already iterable (array of entries, Headers, Map, ...) — pass through.
  if (typeof headers[Symbol.iterator] === "function") return headers;
  if (typeof headers === "object") return Object.entries(headers);
  return headers;
}

// Convert RESPONSE headers to the plain-object shape Bare-Mux/Ultraviolet
// expect. libcurl returns `raw_headers` as an array of [name, value] pairs,
// but Bare-Mux copies it verbatim onto `response.rawHeaders`, and
// Ultraviolet's response wrapper reads it with `for (let key in rawHeaders)`
// — over an array that yields "0", "1", ... instead of header names, so
// `content-type` (and `location`, `set-cookie`, ...) are never found. The
// visible symptom: with the libcurl transport UV silently skips ALL HTML
// rewriting (no client injection, subresources escape the proxy, YouTube's
// root-relative player base.js 404s on the Pages origin and the player
// never initialises). Epoxy returns a plain object, which is why it was
// unaffected. Duplicate names collapse into an array of values, which
// Ultraviolet's getHeader explicitly handles.
function toHeaderObject(headers) {
  if (headers == null) return {};
  if (!Array.isArray(headers)) return headers;
  const obj = {};
  for (const pair of headers) {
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

export default class LibcurlTransportAdapter {
  constructor(options) {
    this.client = new LibcurlClient(options);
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
    const res = await this.client.request(remote, method, body, toHeaderEntries(headers), signal);
    if (res && typeof res === "object" && "headers" in res) {
      return { ...res, headers: toHeaderObject(res.headers) };
    }
    return res;
  }

  connect(url, protocols, requestHeaders, onopen, onmessage, onclose, onerror) {
    return this.client.connect(
      url,
      protocols,
      toHeaderEntries(requestHeaders),
      onopen,
      onmessage,
      onclose,
      onerror,
    );
  }
}
