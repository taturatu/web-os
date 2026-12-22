// web-os-linux-img — single-file, Range-capable view of the Web OS
// Linux distro images, for the unkernel SDK's worker mode.
//
// Why this exists (2026-12-05): the Debian 13 image is 77,791,232
// bytes, and Cloudflare Pages refuses files over 25 MiB, so the
// proxy origin serves it as 8 MiB parts (see the linux host's
// PartsDisk, which reassembles them for the inline kernel). The
// SDK's worker mode — required for SMP multicore — takes the distro
// only as a spec, and the http spec needs ONE URL with Range
// support. This Worker is that URL: it stitches the parts hosted on
// the proxy Pages origin back into a single logical file.
//
//   GET/HEAD /debian   the Debian 13 image (parts under
//                      /linux/distros/debian/ on the proxy origin)
//   GET/HEAD /alpine   the Alpine image (single part)
//
// Responses carry a stable ETag (the manifest's SHA-256 of the
// joined image) and Accept-Ranges, because the SDK's HttpBase is
// strict: every range is checked against the size / ETag first seen.
// Sizes and part lists come from the proxy origin's
// /linux/distros.json, fetched at runtime (cached for an hour), so a
// distro version bump needs no change here.
//
// CORS is wide open on purpose: the content is a public, checksummed
// OS image, and the kernel worker fetches it cross-origin.

const ORIGIN = "https://md6txy9qhkk6ygsna74zkik6s.pages.dev";
const MANIFEST_TTL_MS = 60 * 60 * 1000;

let manifestCache = null; // { at: number, data: object }

async function getManifest() {
  const now = Date.now();
  if (manifestCache && now - manifestCache.at < MANIFEST_TTL_MS) {
    return manifestCache.data;
  }
  const res = await fetch(`${ORIGIN}/linux/distros.json`, {
    cf: { cacheTtl: 3600, cacheEverything: true },
  });
  if (!res.ok) throw new Error(`distros.json: HTTP ${res.status}`);
  const data = await res.json();
  manifestCache = { at: now, data };
  return data;
}

function baseHeaders(entry) {
  return {
    "Content-Type": "application/octet-stream",
    "Accept-Ranges": "bytes",
    ETag: `"${entry.sha256}"`,
    "Cache-Control": "public, max-age=86400",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Expose-Headers":
      "Accept-Ranges, Content-Length, Content-Range, ETag",
  };
}

function corsPreflight(request) {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Max-Age": "86400",
  };
  const asked = request.headers.get("Access-Control-Request-Headers");
  if (asked) headers["Access-Control-Allow-Headers"] = asked;
  return new Response(null, { status: 204, headers });
}

// Parse a single byte range against `size`. Returns {start, end}
// (inclusive), "full" when the header should be ignored (If-Range
// mismatch is handled by the caller), or null for unsatisfiable.
function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return null; // multi-range or garbage: refuse, SDK uses singles
  const [, first, last] = m;
  if (first === "" && last === "") return null;
  let start;
  let end;
  if (first === "") {
    const suffix = Number(last);
    if (suffix <= 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(first);
    end = last === "" ? size - 1 : Math.min(Number(last), size - 1);
  }
  if (start > end || start >= size) return null;
  return { start, end };
}

async function fetchPart(name, partName) {
  const res = await fetch(`${ORIGIN}/linux/distros/${name}/${partName}`, {
    cf: { cacheTtl: 86400, cacheEverything: true },
  });
  if (!res.ok) throw new Error(`part ${partName}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

// The bytes of [start, end] (inclusive) assembled from the parts.
async function readRange(manifest, name, entry, start, end) {
  const partSize = manifest.partSize;
  const firstPart = Math.floor(start / partSize);
  const lastPart = Math.floor(end / partSize);
  // Fetch every part covering the range in parallel; the slicing
  // and assembly below still run in part order.
  const indices = [];
  for (let i = firstPart; i <= lastPart; i++) indices.push(i);
  const parts = await Promise.all(
    indices.map((i) => fetchPart(name, entry.parts[i])),
  );
  const chunks = [];
  let total = 0;
  for (let k = 0; k < indices.length; k++) {
    const i = indices[k];
    const part = parts[k];
    const partStart = i * partSize;
    const from = Math.max(0, start - partStart);
    const to = Math.min(part.byteLength, end - partStart + 1);
    const slice = part.subarray(from, to);
    chunks.push(slice);
    total += slice.byteLength;
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

// Stream the whole image part by part (the no-Range GET path; the
// SDK's prefetch reads a prefix of one streaming response).
function streamWhole(manifest, name, entry) {
  const partSize = manifest.partSize;
  let index = 0;
  const stream = new ReadableStream({
    async pull(controller) {
      if (index >= entry.parts.length) {
        controller.close();
        return;
      }
      const i = index++;
      const part = await fetchPart(name, entry.parts[i]);
      // The last part is short: trim it to the manifest size so the
      // stream is exactly `size` bytes even if a part ever pads.
      const limit = entry.size - i * partSize;
      controller.enqueue(part.byteLength > limit ? part.subarray(0, limit) : part);
    },
  });
  return stream;
}

export default {
  async fetch(request) {
    try {
      if (request.method === "OPTIONS") return corsPreflight(request);
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("method not allowed", { status: 405 });
      }
      const name = new URL(request.url).pathname.replace(/^\/+/, "");
      const manifest = await getManifest();
      const entry = manifest.distros?.[name];
      if (!entry) return new Response("no such distro", { status: 404 });
      const size = entry.size;
      const headers = baseHeaders(entry);
      const etag = headers.ETag;

      const inm = request.headers.get("If-None-Match");
      if (inm && (inm === etag || inm === "*")) {
        return new Response(null, { status: 304, headers });
      }

      let range = null;
      const rangeHeader = request.headers.get("Range");
      if (rangeHeader) {
        const ifRange = request.headers.get("If-Range");
        if (!ifRange || ifRange === etag) {
          range = parseRange(rangeHeader, size);
          if (!range) {
            return new Response("range not satisfiable", {
              status: 416,
              headers: { ...headers, "Content-Range": `bytes */${size}` },
            });
          }
        }
      }

      if (request.method === "HEAD") {
        const h = { ...headers, "Content-Length": String(range ? range.end - range.start + 1 : size) };
        if (range) h["Content-Range"] = `bytes ${range.start}-${range.end}/${size}`;
        return new Response(null, { status: range ? 206 : 200, headers: h });
      }

      if (range) {
        const body = await readRange(manifest, name, entry, range.start, range.end);
        return new Response(body, {
          status: 206,
          headers: {
            ...headers,
            "Content-Length": String(body.byteLength),
            "Content-Range": `bytes ${range.start}-${range.end}/${size}`,
          },
        });
      }

      return new Response(streamWhole(manifest, name, entry), {
        status: 200,
        headers: { ...headers, "Content-Length": String(size) },
      });
    } catch (err) {
      return new Response(`linux-img error: ${err?.message ?? err}`, {
        status: 502,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    }
  },
};
