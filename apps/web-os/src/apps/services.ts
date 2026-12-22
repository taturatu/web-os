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
 * sessions) — replaced by Mercari. NHK and ABEMA were measured
 * reachable as alternates.
 *
 * Discord re-measured on 2026-12-03 (user request to add the app):
 * on the main route the page shell and all ~380 script chunks now
 * come through the proxy with no UV error, but the login UI did not
 * finish rendering within ~3 minutes in the verification
 * environment, and the Discord gateway WebSocket was never reached.
 * On the Cloudflare-only route the initial load fails with a UV
 * Internal Server Error. The app therefore ships on the main-route
 * flavors with an honest slow-load note, and is excluded from the
 * CF flavor (same treatment as ChatGPT below). Login completion on
 * a real device remains for the user to confirm.
 *
 * ChatGPT failed to load in the 2026-11-25 probe (UV error page),
 * but was re-measured on 2026-11-27 after the proxy fixes that
 * landed in between: chatgpt.com now renders its full logged-out
 * chat UI through the production proxy, so it joins the catalogue
 * (user request via feedback, proxy-wrapper approach chosen by the
 * user over an API-key app). Login completion is NOT guaranteed —
 * see the entry's note.
 *
 * Phone layout (standing rule): when the OS is in the phone layout
 * (≤480px), services with a `mobileUrl` start from their smartphone
 * site; the rest are width-responsive services whose mobile UI
 * follows the frame width. Exceptions with no true mobile web UI
 * (Spotify's player, Discord-class apps) are stated in the report.
 */
import { IS_CF_FLAVOR } from "../lib/flavor";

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
  /**
   * B11: preset in-service pages offered in the companion panel's
   * quick-link list (labels are UI strings, translated at display).
   */
  quickLinks?: { label: string; url: string }[];
  /**
   * B11: in-service search URL template; `{q}` is replaced with the
   * encoded keyword when the user searches from the panel header.
   */
  searchUrl?: string;
  /**
   * Per-service transport path override, handed to ProxyFrame.
   * "relay" puts the server-side fetch leg first — for services
   * whose start page preloads hundreds of small files, where the
   * Wisp legs' per-request latency dominates (2026-12-11).
   */
  pathMode?: "auto" | "wisp" | "relay";
}

const svc = (d: ServiceDef): ServiceDef => d;

const SERVICES_ALL: ServiceDef[] = [
  // YouTube graduated from this catalogue on 2026-11-27 (policy
  // change: real apps over web wrappers; user request). It is now a
  // native app doing keyless search + MP4 playback via public Piped /
  // Invidious instances, with the youtube-nocookie embed as fallback
  // — see apps/YouTubeApp.tsx, delivered via the "realapps" dynamic
  // pack. Its id/icon/genre stay. (The old proxy wrapper remains
  // reachable through the Browser app.)
  svc({
    id: "youtubemusic",
    title: "YouTube Music",
    icon: "music",
    url: "https://music.youtube.com/",
    description: "YouTube Musicをこのウィンドウ内で開く",
    note: "再生はプレビュー中心で、フル再生はログインが必要な場合があります",
    bootSelectors: ["ytmusic-app"],
    bootText: ["YouTube Music"],
    quickLinks: [
      { label: "ホーム", url: "https://music.youtube.com/" },
      { label: "探す・見つける", url: "https://music.youtube.com/explore" },
      { label: "ライブラリ", url: "https://music.youtube.com/library" },
      { label: "チャート", url: "https://music.youtube.com/charts" },
    ],
    searchUrl: "https://music.youtube.com/search?q={q}",
  }),
  // X graduated from this catalogue on 2026-11-28 (deep-dive round,
  // user request "Xをもっと探して"). A measured probe found keyless
  // routes the earlier audit missed: X's public guest GraphQL flow
  // (profile + timeline + trends via the relay) and search-engine
  // discovery hydrated by the keyless FxTwitter API — see
  // apps/XApp.tsx, delivered via the "realapps" dynamic pack. Its
  // id/icon/genre stay.
  // Instagram graduated from this catalogue on 2026-11-26 (W6,
  // policy change: real apps over web wrappers). Public posts and
  // reels turned out to be readable without login via the native-TLS
  // relay (crawler-UA og/embed + Cobalt) with Yahoo! JAPAN search
  // for discovery — see apps/InstagramApp.tsx, delivered via the
  // "realapps" dynamic pack. Its id/icon/genre stay.
  // TikTok graduated from this catalogue on 2026-11-26 (policy
  // change: real apps over web wrappers). TikTok has no public
  // feed/search API, but its official oEmbed endpoint is CORS-open
  // and keyless, so it is now a native player app (paste a video URL
  // → official embed player) — see apps/TikTokApp.tsx, delivered via
  // the "realapps" dynamic pack. Its id/icon/genre stay.
  svc({
    id: "chatgpt",
    title: "ChatGPT",
    icon: "messages-square",
    url: "https://chatgpt.com/",
    description: "ChatGPTをこのウィンドウ内で開く",
    note: "ログインなしでも画面は開けますが、ログイン完了や、質問を送信して回答が返るかはChatGPT側の判定次第で、保証しません",
    bootText: ["ChatGPT", "Where should we begin", "Ask ChatGPT"],
    quickLinks: [
      { label: "新しいチャット", url: "https://chatgpt.com/" },
      { label: "チャット履歴の検索", url: "https://chatgpt.com/search" },
      { label: "ライブラリ", url: "https://chatgpt.com/library" },
      { label: "GPTを探す", url: "https://chatgpt.com/gpts" },
    ],
  }),
  // Twitch graduated from this catalogue on 2026-11-28 (user
  // request: make the key-waiting group usable without registration).
  // The Helix API needs a Client ID, but the official embed player
  // (player.twitch.tv / clips.twitch.tv/embed, gated by the `parent`
  // parameter, no key) covers live / VOD / clip viewing — see
  // apps/TwitchApp.tsx, delivered via the "realapps" dynamic pack.
  // Search and browsing stay Client-ID-pending. Its id/icon/genre stay.
  svc({
    id: "mercari",
    title: "メルカリ",
    icon: "shopping-bag",
    url: "https://jp.mercari.com/",
    description: "メルカリをこのウィンドウ内で開く（閲覧中心）",
    note: "閲覧中心です。ログイン／購入は保証しません",
    bootText: ["メルカリ", "Mercari"],
    quickLinks: [
      { label: "ホーム", url: "https://jp.mercari.com/" },
      { label: "カテゴリから探す", url: "https://jp.mercari.com/categories" },
      { label: "ブランドから探す", url: "https://jp.mercari.com/brands" },
      { label: "おすすめ商品", url: "https://jp.mercari.com/recommend" },
    ],
    searchUrl: "https://jp.mercari.com/search?keyword={q}",
  }),
  // Spotify graduated from this catalogue on 2026-11-28 (user
  // request: make the key-waiting group usable without registration).
  // The Web API needs a Client ID, but the official embed player
  // (open.spotify.com/embed/…, no key) plays tracks / albums /
  // playlists from pasted links — see apps/SpotifyApp.tsx, delivered
  // via the "realapps" dynamic pack. Search and the user's library
  // stay API-key-pending. Its id/icon/genre stay.
  // Google Maps graduated from this catalogue on 2026-11-28 (same
  // request). The JS API needs a key + billing, but the classic
  // keyless embed (maps.google.com/maps?q=…&output=embed, saddr/daddr
  // for routes) covers place display and routes — see
  // apps/MapsApp.tsx, delivered via the "realapps" dynamic pack.
  // Its id/icon/genre stay.
  svc({
    id: "gmail",
    title: "Gmail",
    icon: "mail",
    url: "https://mail.google.com/",
    description: "Gmailをこのウィンドウ内で開く",
    note: "Googleのログイン画面までです。ログイン完了は保証しません",
    bootText: ["Gmail", "ログイン", "Google"],
    quickLinks: [
      { label: "受信トレイ", url: "https://mail.google.com/mail/u/0/#inbox" },
      { label: "スター付き", url: "https://mail.google.com/mail/u/0/#starred" },
      { label: "送信済み", url: "https://mail.google.com/mail/u/0/#sent" },
      { label: "下書き", url: "https://mail.google.com/mail/u/0/#drafts" },
      { label: "すべてのメール", url: "https://mail.google.com/mail/u/0/#all" },
    ],
    searchUrl: "https://mail.google.com/mail/u/0/#search/{q}",
  }),
  svc({
    id: "googledrive",
    title: "Google ドライブ",
    icon: "hard-drive",
    url: "https://drive.google.com/",
    description: "Google ドライブをこのウィンドウ内で開く",
    note: "Googleのログイン画面までです。ログイン完了は保証しません",
    bootText: ["Google ドライブ", "ログイン", "Google"],
    quickLinks: [
      { label: "マイドライブ", url: "https://drive.google.com/drive/my-drive" },
      { label: "最近使用したアイテム", url: "https://drive.google.com/drive/recent" },
      { label: "スター付き", url: "https://drive.google.com/drive/starred" },
      { label: "共有アイテム", url: "https://drive.google.com/drive/shared-with-me" },
      { label: "ゴミ箱", url: "https://drive.google.com/drive/trash" },
    ],
    searchUrl: "https://drive.google.com/drive/search?q={q}",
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
  // Amazon graduated from this catalogue on 2026-11-28 (service
  // real-app round; the audit's "impossible" verdict was overturned
  // by measurement). The public search / product pages answer 200
  // with real results through the relay's native-TLS egress, so it
  // is now a native search + product-view app reading those pages
  // via the relay — see apps/AmazonApp.tsx, delivered via the
  // "realapps" dynamic pack. Checkout stays on Amazon itself.
  // Its id/icon/genre stay.
  // Niconico graduated from this catalogue on 2026-11-28 (same
  // round). The official Snapshot search API is public and keyless
  // (read via the relay; it sends no CORS headers) and playback
  // uses the official embed player — see apps/NiconicoApp.tsx,
  // delivered via the "realapps" dynamic pack. Its id/icon/genre
  // stay. (The old proxy wrapper remains reachable through the
  // Browser app.)
  svc({
    id: "pixiv",
    title: "pixiv",
    icon: "palette",
    url: "https://www.pixiv.net/",
    description: "pixivをこのウィンドウ内で開く",
    note: "閲覧中心です。ログインは保証しません",
    bootText: ["pixiv"],
    quickLinks: [
      { label: "ホーム", url: "https://www.pixiv.net/" },
      { label: "ランキング", url: "https://www.pixiv.net/ranking.php" },
      { label: "新着イラスト", url: "https://www.pixiv.net/new_illust.php" },
      { label: "おすすめ作品", url: "https://www.pixiv.net/discovery" },
    ],
    searchUrl: "https://www.pixiv.net/tags/{q}/artworks",
  }),
  svc({
    id: "note",
    title: "note",
    icon: "notebook-pen",
    url: "https://note.com/",
    description: "noteをこのウィンドウ内で開く（閲覧可）",
    bootText: ["note"],
    quickLinks: [
      { label: "ホーム", url: "https://note.com/" },
      { label: "おすすめ", url: "https://note.com/recommend" },
      { label: "人気の記事", url: "https://note.com/popular" },
      { label: "話題のキーワード", url: "https://note.com/topics" },
    ],
    searchUrl: "https://note.com/search?q={q}",
  }),
  // Yahoo! JAPAN graduated from this catalogue on 2026-11-28 (same
  // round) as a news app: the official keyless RSS topic feeds plus
  // in-app article reading from the article HTML, both read via the
  // relay — see apps/YahooApp.tsx, delivered via the "realapps"
  // dynamic pack. Yahoo! JAPAN ID services (メール等) stay wrapper-
  // only via the Browser app. Its id/icon/genre stay.
  svc({
    id: "reddit",
    title: "Reddit",
    icon: "messages-square",
    url: "https://www.reddit.com/",
    description: "Redditをこのウィンドウ内で開く（閲覧可）",
    note: "閲覧中心です。ログイン／投稿は保証しません",
    bootText: ["Reddit"],
    quickLinks: [
      { label: "ホーム", url: "https://www.reddit.com/" },
      { label: "人気の投稿", url: "https://www.reddit.com/r/popular/" },
      { label: "すべての投稿", url: "https://www.reddit.com/r/all/" },
      { label: "コミュニティを探す", url: "https://www.reddit.com/subreddits/" },
    ],
    searchUrl: "https://www.reddit.com/search/?q={q}",
  }),
  svc({
    id: "discord",
    title: "Discord",
    icon: "messages-square",
    url: "https://discord.com/app",
    description: "Discordをこのウィンドウ内で開く",
    note: "読み込みに時間がかかることがあります。ログイン完了や通話は保証しません",
    bootText: ["おかえりなさい", "Welcome back", "ログイン", "Log In"],
    quickLinks: [
      { label: "アプリ（ログイン）", url: "https://discord.com/app" },
      { label: "ログイン", url: "https://discord.com/login" },
      { label: "ダウンロード", url: "https://discord.com/download" },
      { label: "サポート", url: "https://support.discord.com/hc/ja" },
    ],
  }),
  // Bluesky graduated from this catalogue on 2026-11-26 (policy
  // change: real apps over web wrappers). It is now a native app
  // built on the public AT Protocol appview API (feeds / search /
  // profiles, reading only) — see apps/BlueskyApp.tsx, delivered via
  // the "realapps" dynamic pack. Its id/icon/genre stay.
  // 浮気した夫に全部吐かせる (2026-12-11, user request): a
  // single-page interrogation game on yoshitakeapp.com, opened
  // through the proxy. A standalone proxy-only site for the same
  // game ships alongside (see src/uwaki-site/).
  svc({
    id: "poki",
    title: "Poki",
    icon: "gamepad-2",
    url: "https://poki.com/jp",
    description: "Pokiをこのウィンドウ内で開く",
    note: "無料ブラウザゲームのサイトです。ゲーム内の広告表示や一部ゲームの読み込みはPoki側の仕様によります",
    bootText: ["Poki", "ポキ"],
    quickLinks: [
      { label: "ホーム", url: "https://poki.com/jp" },
    ],
  }),
  svc({
    id: "uwakijinmon",
    title: "浮気した夫に全部吐かせる",
    icon: "eye",
    url: "https://yoshitakeapp.com/games/uwaki-jinmon/",
    description: "尋問ゲーム「浮気した夫に全部吐かせる」をこのウィンドウ内で開く",
    note: "外部のゲームサイトをプロキシ経由で開きます",
    bootText: ["浮気した夫に全部吐かせる", "浮気は1回だけとは限らない"],
    // The game preloads ~390 voice clips (≈17MB, 6 at a time)
    // before its start button enables; on the Wisp legs that
    // took so long the button effectively never enabled
    // (user report 2026-12-11: 「押せない」). The relay leg
    // fetches them at datacenter speed instead.
    pathMode: "relay",
  }),
];

/**
 * Cloudflare-only flavor: Discord is dropped on 2026-12-03 — its
 * initial load fails with a UV Internal Server Error on the CF-only
 * route (measured), while the main route at least delivers the full
 * page shell. See also the matching filter in registry.ts.
 * ChatGPT was dropped the same way from 2026-11-27 (it never loaded
 * through the CF Worker egress: consistent UV error page while the
 * main build rendered it), but the user reversed that call on
 * 2026-12-08 and asked for the app back, so it ships on CF again.
 */
export const SERVICES: ServiceDef[] = IS_CF_FLAVOR
  ? SERVICES_ALL.filter((s) => s.id !== "discord")
  : SERVICES_ALL;

export const SERVICE_BY_ID: Record<string, ServiceDef> = Object.fromEntries(
  SERVICES.map((s) => [s.id, s]),
);
