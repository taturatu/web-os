/**
 * PUBLIC-flavour stand-in for whatsnewData.ts (2026-12-02,
 * security fix). vite.config.ts swaps this module in for
 * ./whatsnewData in every non-main build (Cloudflare-only, Lite,
 * Lite Direct, InstaBox-only), so the detailed release-note
 * strings never enter a public build's bundle — not merely hidden
 * at display time, absent from the shipped bytes.
 *
 * Public flavours display only the generic line anyway
 * (whatsnew.ts simplifyWhatsNew / WHATS_NEW_PUBLIC_NOTES), and
 * lib/appUpdates falls back to that same line for any past release
 * missing from the table, so an empty past table changes nothing
 * a public-flavour user sees. Keep the generic line below in sync
 * with WHATS_NEW_PUBLIC_NOTES in whatsnew.ts.
 */
export const WHATS_NEW_NOTES: string[] = [
  "Web OS を更新しました。アプリの改善や不具合の修正が含まれます。",
];

export const WHATS_NEW_PAST: Readonly<Record<string, string[]>> = {};
