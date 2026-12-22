/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Full ws(s):// URL of the Wisp relay, e.g. wss://web-os-wisp.<you>.workers.dev/wisp/ */
  readonly VITE_WISP_URL?: string;
  /** Optional fallback Wisp relay URL (Cloudflare Worker) used when the primary is unreachable. */
  readonly VITE_WISP_FALLBACK_URL?: string;
  /** Build flavor: "cloudflare" compiles the standalone Cloudflare-only build (no self-hosted endpoint). */
  readonly VITE_WISP_ONLY?: string;
  /** Optional shared token appended as ?token= to the Wisp URL. */
  readonly VITE_WISP_TOKEN?: string;
  /** YouTube Data API v3 key (referrer-restricted to the Web OS origins, API-restricted to YouTube Data API v3; injected via .env.local at build time). */
  readonly VITE_YOUTUBE_API_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
