/**
 * Per-app versions + the dynamic (hot-swappable) app table.
 *
 * App-store update model (2026-11-26): every app carries a version.
 * Apps not listed here are version "1.0". When an app's code changes
 * meaningfully (e.g. a wrapper is replaced by a real API app), bump
 * its version here — installed users then see an update in the App
 * Store (auto-update is the default; see lib/appUpdates.ts).
 *
 * DYNAMIC_APPS lists apps whose code is delivered as a separately
 * loadable pack chunk (see lib/appUpdates.ts + the build-time
 * /app-manifest.json). Those apps can be updated INSIDE a running tab:
 * the loader resolves the pack file for the wanted version from the
 * manifest history, so no page reload is ever needed. All other apps
 * ride the (silent) OS build update and take effect on the next
 * natural reload.
 *
 * How to ship an app update:
 *   1. Change the app code.
 *   2. Bump its version below.
 *   3. Add a What's New note in apps/whatsnew.ts.
 *   4. Deploy both editions as usual (deploy-both.sh).
 */

export const DEFAULT_APP_VERSION = "1.0";

export const APP_VERSIONS: Record<string, string> = {
  // Graduated from proxy wrappers to real API apps on 2026-11-26.
  github: "2.0",
  wikipedia: "2.2",
  bluesky: "2.3",
  // 2.1: oEmbed via the native-TLS relay + credentialless player
  // iframe (COEP blocked the plain embed) + short-link resolution.
  // 3.0: scrollable no-login "For You" feed (tikwm feed API +
  // direct CDN mp4 playback); the URL player stays as a tab.
  tiktok: "3.0.1-repro",
  // Fixed offline rates replaced by live rates (open.er-api.com).
  currency: "2.0",
  // Local-app upgrades (2026-11-26): canvas samples -> real photos
  // (picsum.photos); synth-only player -> Audius streaming + search.
  photos: "2.0",
  music: "2.0",
};

export function appVersion(id: string): string {
  return APP_VERSIONS[id] ?? DEFAULT_APP_VERSION;
}

/** Numeric dotted-version compare: >0 if a>b, <0 if a<b, 0 if equal. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export interface DynamicAppDef {
  /** Pack module key used in /app-manifest.json (matches the pack's
   *  source file base name under src/apps/packs/). */
  pack: string;
  /** Named export inside the pack module. */
  exportName: string;
}

/**
 * Apps loaded through the version-aware dynamic loader instead of a
 * build-time lazy() import. The pack file for a given version comes
 * from the build manifest; the running build's own pack is the
 * fallback when no manifest has been fetched yet.
 */
export const DYNAMIC_APPS: Record<string, DynamicAppDef> = {
  github: { pack: "realapps", exportName: "GitHubApp" },
  wikipedia: { pack: "realapps", exportName: "WikipediaApp" },
  bluesky: { pack: "realapps", exportName: "BlueskyApp" },
  tiktok: { pack: "realapps", exportName: "TikTokApp" },
  currency: { pack: "money", exportName: "CurrencyApp" },
};
