/**
 * Pack: the "real" service apps (2026-11-26 policy change).
 *
 * These apps are API-based (no proxy) and are loaded through the
 * version-aware dynamic loader (lib/appUpdates.ts + components/
 * VersionedApp.tsx) instead of a build-time lazy() import, so an app
 * update can land inside a running tab without a page reload. The
 * build manifest (/app-manifest.json) maps this pack to its chunk
 * file per build; see apps/appVersions.ts (DYNAMIC_APPS).
 */
export { default as GitHubApp } from "../GitHubApp";
export { default as WikipediaApp } from "../WikipediaApp";
export { default as BlueskyApp } from "../BlueskyApp";
export { default as TikTokApp } from "../TikTokApp";
