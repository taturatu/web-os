/**
 * What's New — user-facing release notes bundled with each build.
 *
 * The build embeds this into /app-manifest.json (see vite.config.ts).
 * Running tabs poll that manifest, so after a silent OS update the
 * App Store's 「新機能」 section can show what changed — without any
 * reload prompt. The section is dismissible per release (the build id
 * is remembered in localStorage by lib/appUpdates.ts).
 *
 * HOW TO UPDATE (part of every feature deploy):
 *   1. Set `release` to a short label for the new build (date is fine).
 *   2. Replace `notes` with the new build's user-facing changes
 *      (one line each, plain language, no internal jargon).
 *   3. If an app changed, also bump its version in appVersions.ts.
 * Older notes stay visible in the store from the manifest history
 * kept on the device (last few builds), so write each release as a
 * complete note for that build, not a cumulative changelog.
 */
export interface WhatsNew {
  release: string;
  notes: string[];
}

export const WHATS_NEW: WhatsNew = {
  release: "2026-11-26",
  notes: [
    "TikTok が「おすすめフィード」になりました：ログインなしで、動画を縦スクロールして次々見られます",
    "フィードの動画は最初は音なしで再生されます。右下のスピーカーボタンで音が出ます。タップで一時停止／再開もできます",
    "今までどおり、動画URLを貼って再生する「URLで再生」タブも残っています",
  ],
};
