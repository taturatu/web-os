/**
 * Deployment base path (2026-12-31, hub sub-path fix).
 *
 * The normal editions are served from the origin root ("/"), but the
 * tatu777 hub serves Web OS under the /webos/ prefix on its own
 * domain. A root-absolute asset URL ("/assets/x.js", "/sw.js") hits
 * the hub's SPA fallback (200 text/html) there, and a service worker
 * registered with scope "/" is rejected because it may not exceed the
 * script's own directory. The build therefore takes its base from the
 * VITE_BASE env (vite.config.ts → `base`), which Vite exposes here as
 * import.meta.env.BASE_URL ("/webos/" for the hub build, "/" for every
 * root-served build).
 *
 * Everything in the shell that builds a same-origin URL by hand goes
 * through `withBase()` so both kinds of build share one code path and
 * root builds stay byte-for-byte equivalent in behaviour.
 */

function normalizeBase(raw: unknown): string {
  let b = typeof raw === "string" && raw.trim() ? raw.trim() : "/";
  if (!b.startsWith("/")) b = "/" + b;
  if (!b.endsWith("/")) b = b + "/";
  return b;
}

/** "/" for root-served editions, "/webos/" for the hub sub-path build. */
export const BASE_URL: string = normalizeBase(
  (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL,
);

/** Without the trailing slash: "" for root builds, "/webos" for the hub. */
export const BASE_PATH_NO_SLASH: string = BASE_URL === "/" ? "" : BASE_URL.slice(0, -1);

/**
 * Prefix a same-origin app path with the deployment base.
 *  - withBase("/assets/x.js")  → "/assets/x.js"  (root) | "/webos/assets/x.js" (hub)
 *  - withBase("assets/x.js")   → same
 *  - already-prefixed paths, absolute URLs (https:, blob:, data:) are returned as-is.
 */
export function withBase(path: string): string {
  if (!path) return BASE_URL;
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(path)) return path;
  if (/^(?:blob|data|about|javascript):/i.test(path)) return path;
  if (BASE_URL === "/") {
    return path.startsWith("/") ? path : "/" + path;
  }
  if (path === BASE_PATH_NO_SLASH) return "/";
  if (path.startsWith(BASE_URL)) return path;
  return BASE_URL + path.replace(/^\.?\//, "");
}

/**
 * Match the hashed chunk path ("/assets/x.js") inside an error message
 * that carries a full URL — "/assets/x.js" on root builds,
 * "/webos/assets/x.js" on the hub build. Returns the path with the
 * deployment base included (what the service worker's cache keys and
 * `new URL(path, origin)` expect).
 */
export function assetPathFromMessage(message: string): string | null {
  if (!message) return null;
  const esc = BASE_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`${esc}assets\\/[^\\s"')]+`).exec(message);
  return m ? m[0] : null;
}
