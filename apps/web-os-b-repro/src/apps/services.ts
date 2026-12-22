/**
 * Service apps — real web services opened inside a Web OS window
 * through the Ultraviolet/Wisp proxy (the same stack the Browser,
 * Scratch and おちゃに話す apps use). One generic component
 * (ServiceApp) renders every entry here; this file is the catalogue.
 *
 * Reachability of every entry was measured through the production
 * proxy on 2026-11-25 (see ~/workspace/web-os-test/service-apps-probe-*.log):
 * each service at least renders its page through the proxy. Login,
 * posting and DRM-protected playback are NOT guaranteed — the `note`
 * field states the honest scope per service.
 *
 * Candidate dropped during measurement: Discord (discord.com/app and
 * /login both timed out through the proxy across repeated fresh
 * sessions) — replaced by Mercari. ChatGPT also failed to load.
 * NHK and ABEMA were measured reachable as alternates.
 *
 * Phone layout (standing rule): when the OS is in the phone layout
 * (≤480px), services with a `mobileUrl` start from their smartphone
 * site; the rest are width-responsive services whose mobile UI
 * follows the frame width. Exceptions with no true mobile web UI
 * (Spotify's player, Discord-class apps) are stated in the report.
 */
export interface ServiceDef {
  /** App id (also used in the registry / installed list). */
  id: string;
  title: string;
  icon: string;
  /** Start URL loaded through the proxy. */
  url: string;
  /**
   * Mobile start URL for services that keep a separate smartphone
   * site. Used when the OS is in the phone layout (≤480px, see
   * lib/useIsMobile) so the service renders its real mobile UI
   * instead of the desktop site squeezed into a narrow frame.
   * Services without a separate mobile host are width-responsive
   * (or UA-responsive on the user's phone) and omit this.
   */
  mobileUrl?: string;
  description: string;
  /** Short caveat shown in the app header (login / DRM scope). */
  note?: string;
  /** CSS selectors whose presence means the page has booted. */
  bootSelectors?: string[];
  /** Body-text fragments whose presence means the page has booted. */
  bootText?: string[];
}

const svc = (d: ServiceDef): ServiceDef => d;

export const SERVICES: ServiceDef[] = [
  svc({
    id: "youtube",
    title: "YouTube",
    icon: "▶️",
    url: "https://www.youtube.com/",
    mobileUrl: "https://m.youtube.com/",
    description: "YouTubeをこのウィンドウ内で開く（プロキシ経由、視聴可）",
    bootSelectors: ["ytd-app", "ytm-app"],
    bootText: ["YouTube"],
  }),
  svc({
    id: "youtubemusic",
    title: "YouTube Music",
    icon: "🎶",
    url: "https://music.youtube.com/",
    description: "YouTube Musicをこのウィンドウ内で開く（プロキシ経由）",
    note: "再生はプレビュー中心で、フル再生はログインが必要な場合があります",
    bootSelectors: ["ytmusic-app"],
    bootText: ["YouTube Music"],
  }),
  svc({
    id: "x",
    title: "X",
    icon: "✖️",
    url: "https://x.com/",
    description: "X（旧Twitter）をこのウィンドウ内で開く（プロキシ経由）",
    note: "閲覧中心です。ログイン／投稿は保証しません",
    bootText: ["Happening now", "今起きていること", "Xにログイン"],
  }),
  svc({
    id: "instagram",
    title: "Instagram",
    icon: "📸",
    url: "https://www.instagram.com/",
    description: "Instagramをこのウィンドウ内で開く（プロキシ経由）",
    note: "ログイン画面／公開ページの閲覧までです",
    bootText: ["Instagram", "ログイン"],
  }),
  // TikTok graduated from this catalogue on 2026-11-26 (policy
  // change: real apps over web wrappers). TikTok has no public
  // feed/search API, but its official oEmbed endpoint is CORS-open
  // and keyless, so it is now a native player app (paste a video URL
  // → official embed player) — see apps/TikTokApp.tsx, delivered via
  // the "realapps" dynamic pack. Its id/icon/genre stay.
  svc({
    id: "twitch",
    title: "Twitch",
    icon: "🎥",
    url: "https://www.twitch.tv/",
    mobileUrl: "https://m.twitch.tv/",
    description: "Twitchをこのウィンドウ内で開く（プロキシ経由、配信の視聴可）",
    bootText: ["Twitch"],
  }),
  svc({
    id: "mercari",
    title: "メルカリ",
    icon: "🏪",
    url: "https://jp.mercari.com/",
    description: "メルカリをこのウィンドウ内で開く（プロキシ経由、閲覧中心）",
    note: "閲覧中心です。ログイン／購入は保証しません",
    bootText: ["メルカリ", "Mercari"],
  }),
  svc({
    id: "spotify",
    title: "Spotify",
    icon: "🟢",
    url: "https://open.spotify.com/",
    description: "SpotifyのWebプレイヤーをこのウィンドウ内で開く（プロキシ経由）",
    note: "閲覧と試聴まで。フル再生はDRMのため不可、ログインも保証しません",
    bootText: ["Spotify"],
  }),
  svc({
    id: "googlemaps",
    title: "Google マップ",
    icon: "🗺️",
    url: "https://www.google.com/maps",
    description: "Google マップをこのウィンドウ内で開く（プロキシ経由、地図表示・検索可）",
    bootText: ["Google マップ", "Google Maps"],
  }),
  svc({
    id: "gmail",
    title: "Gmail",
    icon: "✉️",
    url: "https://mail.google.com/",
    description: "Gmailをこのウィンドウ内で開く（プロキシ経由）",
    note: "Googleのログイン画面までです。ログイン完了は保証しません",
    bootText: ["Gmail", "ログイン", "Google"],
  }),
  svc({
    id: "googledrive",
    title: "Google ドライブ",
    icon: "☁️",
    url: "https://drive.google.com/",
    description: "Google ドライブをこのウィンドウ内で開く（プロキシ経由）",
    note: "Googleのログイン画面までです。ログイン完了は保証しません",
    bootText: ["Google ドライブ", "ログイン", "Google"],
  }),
  // Wikipedia graduated from this catalogue on 2026-11-26 (policy
  // change: real apps over web wrappers). It is now a native app
  // built on the MediaWiki API — see apps/WikipediaApp.tsx,
  // delivered via the "realapps" dynamic pack. Its id/icon/genre
  // stay.
  // GitHub graduated from this catalogue on 2026-11-26 (policy
  // change: real apps over web wrappers). It is now a native app
  // built on the official REST API — see apps/GitHubApp.tsx, wired
  // as the "github" case in Desktop.tsx. Its id/icon/genre stay.
  svc({
    id: "amazon",
    title: "Amazon.co.jp",
    icon: "📦",
    url: "https://www.amazon.co.jp/",
    description: "Amazon.co.jpをこのウィンドウ内で開く（プロキシ経由）",
    note: "表示できる時とできない時があります（Amazon側の判定次第）。購入手続きは保証しません",
    bootText: ["Amazon"],
  }),
  svc({
    id: "niconico",
    title: "ニコニコ動画",
    icon: "📺",
    url: "https://www.nicovideo.jp/",
    // No mobileUrl on purpose (measured 2026-11-25): sp.nicovideo.jp
    // no longer serves a smartphone top page through this proxy — on
    // the main egress it 302-redirects to www.nicovideo.jp after a
    // ~15s blank intermediate document, and on the Cloudflare egress
    // it serves a region-block page ("お住いの国・地域ではご利用
    // できません"). www renders on both versions and both engines
    // (top ~20-30s, watch/live slower), which is also the
    // configuration that worked via the Browser app. The www top
    // page itself ships a fixed ~1024px layout, so on phones it
    // stays a wide page in a narrow frame — that part is the
    // service's own design, not something the wrapper can change.
    description: "ニコニコ動画をこのウィンドウ内で開く（プロキシ経由、視聴可）",
    note: "読み込みに時間がかかることがあります",
    // Boot = real top-page content, not the header: the global header
    // alone renders ~10s before the body and satisfies a plain
    // "ニコニコ" match, which hid the loading overlay over a still
    // blank page (the "真っ白" users reported).
    bootText: ["ニコニコ運営のおすすめ", "もっと見る"],
  }),
  svc({
    id: "pixiv",
    title: "pixiv",
    icon: "🖌️",
    url: "https://www.pixiv.net/",
    description: "pixivをこのウィンドウ内で開く（プロキシ経由）",
    note: "閲覧中心です。ログインは保証しません",
    bootText: ["pixiv"],
  }),
  svc({
    id: "note",
    title: "note",
    icon: "📓",
    url: "https://note.com/",
    description: "noteをこのウィンドウ内で開く（プロキシ経由、閲覧可）",
    bootText: ["note"],
  }),
  svc({
    id: "yahoo",
    title: "Yahoo! JAPAN",
    icon: "📰",
    url: "https://www.yahoo.co.jp/",
    description: "Yahoo! JAPANをこのウィンドウ内で開く（プロキシ経由、閲覧可）",
    bootText: ["Yahoo! JAPAN", "ヤフー"],
  }),
  svc({
    id: "reddit",
    title: "Reddit",
    icon: "👽",
    url: "https://www.reddit.com/",
    description: "Redditをこのウィンドウ内で開く（プロキシ経由、閲覧可）",
    note: "閲覧中心です。ログイン／投稿は保証しません",
    bootText: ["Reddit"],
  }),
  // Bluesky graduated from this catalogue on 2026-11-26 (policy
  // change: real apps over web wrappers). It is now a native app
  // built on the public AT Protocol appview API (feeds / search /
  // profiles, reading only) — see apps/BlueskyApp.tsx, delivered via
  // the "realapps" dynamic pack. Its id/icon/genre stay.
];

export const SERVICE_BY_ID: Record<string, ServiceDef> = Object.fromEntries(
  SERVICES.map((s) => [s.id, s]),
);
