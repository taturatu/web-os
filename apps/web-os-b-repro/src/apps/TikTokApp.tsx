import { useCallback, useEffect, useRef, useState } from "react";
import { usePhoneLayout } from "../lib/phoneLayout";
import { relayFetch } from "../lib/relayFetch";

/**
 * TikTok — scrollable no-login feed + URL player (v3.1, 2026-11-26).
 *
 * The user asked for the real TikTok experience: open the app and
 * scroll through videos, no login. TikTok has NO official public
 * feed API, so the feed rides the free no-key tikwm.com API
 * (measured 2026-11-26):
 *   GET https://www.tikwm.com/api/feed/list?region=JP&count=10
 *   -> { code: 0, data: [ {video_id, title, cover, play, region,
 *      author, digg_count, ...} ] }, CORS is
 *   `Access-Control-Allow-Origin: *` and every call returns a
 *   fresh batch of trending videos, so "load more" = fetch again
 *   + dedupe by video_id.
 *
 * v3.1 — region + player controls (user requests, 2026-11-26):
 * the tikwm `region` parameter does NOT strictly filter (measured:
 * region=JP returned 13 items of which only 3 were JP — VN/QA/SA/
 * TW/NP/US/IT/PK/PH/BE made up the rest), so the feed filters
 * client-side on each item's own `region` field and keeps pulling
 * batches until enough matches are collected. The region defaults
 * to the device's location (timeZone, then language; JP fallback)
 * and can be switched in the feed's region selector (persisted).
 * The player gained a speed toggle (0.5/1/1.5/2x, carried across
 * slides) and a seekable progress bar (tap/drag, time labels).
 * The `play` field is a TikTok CDN mp4 (range GET measured 206
 * video/mp4 with no special headers) and plays in a plain <video>.
 * Direct fetch is the primary path; the Web OS relay is the
 * fallback (tikwm.com is on the relay allowlist).
 * The tikwm search endpoint is behind a Cloudflare challenge from
 * every egress we measured, so there is no keyword search — the
 * feed + the URL player below are what is honestly reachable.
 *
 * Playback design: vertical scroll-snap feed. Only the active slide
 * (and its neighbours) mount a <video>; everything else shows the
 * cover image, so scrolling stays light. Autoplay is muted (the
 * browser requires a gesture for sound); the speaker button — or
 * tapping the volume hint — unmutes. Tap toggles play/pause.
 * Like/comment/share counts are display-only: without a login
 * there is no way to act on them, and the UI says so.
 *
 * The URL player tab is the previous app kept intact: paste a
 * video URL -> official embed player via oEmbed. Access paths
 * (fixed 2026-11-26): oEmbed goes through the native-TLS relay,
 * vm./vt. share links are resolved through the relay's redirect
 * chain, and the player iframe needs the `credentialless`
 * attribute because the shell's COEP: credentialless otherwise
 * blocks it (ERR_BLOCKED_BY_RESPONSE — measured).
 */

/* ------------------------------------------------------------------ */
/* Feed (tikwm)                                                        */
/* ------------------------------------------------------------------ */

interface FeedVideo {
  video_id: string;
  title: string;
  cover: string;
  play: string;
  duration: number;
  region?: string;
  digg_count?: number;
  comment_count?: number;
  share_count?: number;
  play_count?: number;
  is_ad?: boolean;
  author?: { unique_id?: string; nickname?: string; avatar?: string };
  music_info?: { title?: string; author?: string };
}

const REGION_KEY = "webos.tiktok.region";
const RATE_KEY = "webos.tiktok.rate";

/** Regions offered in the feed's selector (code -> Japanese label). */
const REGION_OPTIONS: { code: string; label: string }[] = [
  { code: "JP", label: "日本" },
  { code: "US", label: "アメリカ" },
  { code: "KR", label: "韓国" },
  { code: "TW", label: "台湾" },
  { code: "TH", label: "タイ" },
  { code: "VN", label: "ベトナム" },
  { code: "ID", label: "インドネシア" },
  { code: "PH", label: "フィリピン" },
  { code: "IN", label: "インド" },
  { code: "GB", label: "イギリス" },
  { code: "FR", label: "フランス" },
  { code: "DE", label: "ドイツ" },
  { code: "ES", label: "スペイン" },
  { code: "IT", label: "イタリア" },
  { code: "TR", label: "トルコ" },
  { code: "BR", label: "ブラジル" },
  { code: "MX", label: "メキシコ" },
  { code: "CA", label: "カナダ" },
  { code: "AU", label: "オーストラリア" },
  { code: "RU", label: "ロシア" },
];

const TZ_REGION: Record<string, string> = {
  "Asia/Tokyo": "JP",
  "Asia/Seoul": "KR",
  "Asia/Taipei": "TW",
  "Asia/Bangkok": "TH",
  "Asia/Jakarta": "ID",
  "Asia/Manila": "PH",
  "Asia/Ho_Chi_Minh": "VN",
  "Asia/Kuala_Lumpur": "MY",
  "Asia/Singapore": "SG",
  "Asia/Kolkata": "IN",
  "Asia/Dubai": "AE",
  "America/New_York": "US",
  "America/Chicago": "US",
  "America/Denver": "US",
  "America/Los_Angeles": "US",
  "America/Toronto": "CA",
  "America/Mexico_City": "MX",
  "America/Sao_Paulo": "BR",
  "America/Bogota": "CO",
  "America/Santiago": "CL",
  "America/Argentina/Buenos_Aires": "AR",
  "America/Lima": "PE",
  "Europe/London": "GB",
  "Europe/Paris": "FR",
  "Europe/Berlin": "DE",
  "Europe/Madrid": "ES",
  "Europe/Rome": "IT",
  "Europe/Moscow": "RU",
  "Europe/Istanbul": "TR",
  "Europe/Warsaw": "PL",
  "Europe/Amsterdam": "NL",
  "Australia/Sydney": "AU",
  "Pacific/Auckland": "NZ",
};

const LANG_REGION: Record<string, string> = {
  ja: "JP",
  ko: "KR",
  th: "TH",
  vi: "VN",
  id: "ID",
  ms: "MY",
  hi: "IN",
  ar: "AE",
  pt: "BR",
  fr: "FR",
  de: "DE",
  it: "IT",
  ru: "RU",
  tr: "TR",
  en: "US",
};

/**
 * Best-effort region from the device itself: timeZone first (the
 * strongest location signal available without a permission prompt),
 * then the UI language. JP is the fallback — the user is in Japan,
 * and a wrong guess is one tap away in the selector.
 */
function detectRegion(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TZ_REGION[tz]) return TZ_REGION[tz];
  } catch {
    /* fall through to language */
  }
  try {
    const lang = navigator.language || "";
    if (lang.toLowerCase().startsWith("zh")) return "TW";
    const byLang = LANG_REGION[lang] ?? LANG_REGION[lang.split("-")[0]];
    if (byLang) return byLang;
    const suffix = lang.split("-")[1];
    if (suffix && /^[A-Za-z]{2}$/.test(suffix)) return suffix.toUpperCase();
  } catch {
    /* fall through to default */
  }
  return "JP";
}

function initialRegion(): string {
  try {
    const saved = localStorage.getItem(REGION_KEY);
    if (saved && /^[A-Z]{2}$/.test(saved)) return saved;
  } catch {
    /* ignore */
  }
  return detectRegion();
}

function feedUrl(region: string): string {
  return `https://www.tikwm.com/api/feed/list?region=${encodeURIComponent(region)}&count=10`;
}

function parseFeedJson(text: string): FeedVideo[] {
  const j = JSON.parse(text) as { code?: number; data?: unknown };
  if (j.code !== 0) throw new Error(`feed code ${j.code}`);
  const raw = Array.isArray(j.data)
    ? j.data
    : (j.data as { videos?: unknown })?.videos;
  if (!Array.isArray(raw)) throw new Error("feed shape");
  return raw.filter(
    (v): v is FeedVideo =>
      !!v &&
      typeof v === "object" &&
      typeof (v as FeedVideo).video_id === "string" &&
      typeof (v as FeedVideo).play === "string" &&
      typeof (v as FeedVideo).cover === "string" &&
      !(v as FeedVideo).is_ad,
  );
}

/**
 * One feed batch: direct fetch first (CORS is *), one retry, then
 * the relay as fallback. The free API (and the path to it) drops
 * requests often enough that a single attempt is visibly flaky —
 * measured in production verification: whole loads aborting with
 * net::ERR_ABORTED and load-more rounds silently dying.
 */
async function fetchFeedBatch(region: string): Promise<FeedVideo[]> {
  const url = feedUrl(region);
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 25000);
      try {
        const res = await fetch(url, { signal: ctl.signal });
        if (!res.ok) throw new Error(`feed ${res.status}`);
        return parseFeedJson(await res.text());
      } finally {
        clearTimeout(timer);
      }
    } catch (e) {
      lastErr = e;
    }
  }
  try {
    const r = await relayFetch(url, { timeoutMs: 25000 });
    if (r.status !== 200) throw new Error(`feed relay ${r.status}`);
    return parseFeedJson(r.bodyText);
  } catch (e) {
    throw lastErr instanceof Error ? lastErr : e;
  }
}

const compact = new Intl.NumberFormat("ja-JP", { notation: "compact" });
function fmtCount(n?: number): string {
  return typeof n === "number" && n > 0 ? compact.format(n) : "0";
}

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function FeedSlide({
  video,
  active,
  neighbour,
  muted,
  onToggleMute,
  rate,
  onCycleRate,
}: {
  video: FeedVideo;
  active: boolean;
  neighbour: boolean;
  muted: boolean;
  onToggleMute: () => void;
  rate: number;
  onCycleRate: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);
  const [paused, setPaused] = useState(false);
  const [failed, setFailed] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);
  const showVideo = active || neighbour;

  // Seek: jump the active video to the tapped/dragged position.
  // The track swallows its own pointer stream (touch-action: none
  // + pointer capture), so a drag on the bar never turns into a
  // feed scroll — the scroll-snap container only sees gestures
  // that start elsewhere.
  const seekFromClientX = useCallback((clientX: number) => {
    const track = trackRef.current;
    const el = videoRef.current;
    if (!track || !el || !(el.duration > 0)) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(
      1,
      Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)),
    );
    el.currentTime = ratio * el.duration;
    setCur(el.currentTime);
  }, []);

  const retryLoad = useCallback(() => {
    const el = videoRef.current;
    setFailed(false);
    if (!el) return;
    try {
      el.load();
      if (active) void el.play().catch(() => {});
    } catch {
      /* element gone — state reset is enough */
    }
  }, [active]);

  // Play only while active; keep the muted property in sync (React
  // does not reliably reflect the muted attribute). A slide whose
  // media errored (a timeout is enough — the CDN path is flaky)
  // retries its load when it becomes active again instead of
  // staying dead for the whole session (measured in verification).
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = muted;
    // Keep the chosen speed on this element (a fresh mount or a
    // slide change must not silently fall back to 1x).
    el.playbackRate = rate;
    if (active && failed) {
      retryLoad();
      return;
    }
    if (active && !paused) {
      void el.play().catch(() => {
        /* autoplay refusal: the poster + tap-to-play remain */
      });
    } else {
      el.pause();
    }
  }, [active, muted, paused, showVideo, failed, retryLoad, rate]);

  useEffect(() => {
    if (!active) setPaused(false);
  }, [active]);

  const author = video.author?.unique_id ?? "";
  const watchUrl = author
    ? `https://www.tiktok.com/@${author}/video/${video.video_id}`
    : `https://www.tiktok.com/video/${video.video_id}`;

  return (
    <section
      className="relative h-full w-full shrink-0 snap-start snap-always overflow-hidden bg-black"
      aria-label={video.title}
    >
      {showVideo ? (
        <video
          ref={(el) => {
            videoRef.current = el;
            // React's video typing has no referrerPolicy prop; set
            // it as an attribute (TikTok CDN signed URLs are happiest
            // with no Referer — measured via curl).
            if (el) el.setAttribute("referrerpolicy", "no-referrer");
          }}
          className="absolute inset-0 h-full w-full object-contain"
          src={video.play}
          poster={video.cover}
          loop
          playsInline
          muted={muted}
          preload={active ? "auto" : "metadata"}
          onError={() => setFailed(true)}
          onCanPlay={(e) => {
            setFailed(false);
            // Re-assert the speed: some browsers reset
            // playbackRate when a new source starts playing.
            e.currentTarget.playbackRate = rate;
          }}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            el.playbackRate = rate;
            if (el.duration > 0) setDur(el.duration);
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            setCur(el.currentTime);
            if (el.duration > 0) setDur(el.duration);
          }}
          onClick={() => {
            const el = videoRef.current;
            if (!el) return;
            if (el.paused) {
              void el.play().catch(() => {});
              setPaused(false);
            } else {
              el.pause();
              setPaused(true);
            }
          }}
        />
      ) : (
        <img
          src={video.cover}
          alt=""
          className="absolute inset-0 h-full w-full object-contain"
          loading="lazy"
          referrerPolicy="no-referrer"
          draggable={false}
        />
      )}

      {/* paused indicator */}
      {active && paused && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/50 text-3xl text-white">
            ▶
          </span>
        </div>
      )}

      {/* playback failure: the video stays mounted so it can
          recover — tap to reload it, or open the official page */}
      {failed && (
        <div className="absolute inset-x-0 top-16 mx-auto w-fit max-w-[85%] rounded-lg bg-black/70 px-3 py-2 text-center text-xs text-slate-200">
          読み込みに失敗しました
          <button
            type="button"
            onClick={retryLoad}
            className="ml-2 font-semibold text-sky-400 underline"
          >
            再試行
          </button>
          <a
            className="ml-2 text-sky-400 underline"
            href={watchUrl}
            target="_blank"
            rel="noreferrer"
          >
            TikTokで開く
          </a>
        </div>
      )}

      {/* right rail: counts are display-only without a login */}
      <div className="absolute right-2 bottom-24 flex flex-col items-center gap-4 text-white">
        {video.author?.avatar ? (
          <img
            src={video.author.avatar}
            alt=""
            className="h-11 w-11 rounded-full border-2 border-white/80 object-cover"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-700 text-lg">
            🎵
          </span>
        )}
        <span className="flex flex-col items-center text-[11px] font-semibold drop-shadow">
          <span className="text-2xl">❤️</span>
          {fmtCount(video.digg_count)}
        </span>
        <span className="flex flex-col items-center text-[11px] font-semibold drop-shadow">
          <span className="text-2xl">💬</span>
          {fmtCount(video.comment_count)}
        </span>
        <span className="flex flex-col items-center text-[11px] font-semibold drop-shadow">
          <span className="text-2xl">↗️</span>
          {fmtCount(video.share_count)}
        </span>
        <span className="flex flex-col items-center text-[11px] font-semibold drop-shadow">
          <span className="text-2xl">▶️</span>
          {fmtCount(video.play_count)}
        </span>
        <button
          type="button"
          onClick={onToggleMute}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-xl"
          aria-label={muted ? "音を出す" : "ミュートする"}
          title={muted ? "音を出す" : "ミュートする"}
        >
          {muted ? "🔇" : "🔊"}
        </button>
        <button
          type="button"
          onClick={onCycleRate}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-[13px] font-bold text-white"
          aria-label="再生速度を切り替える"
          title="再生速度（タップで切替：1→1.5→2→0.5倍）"
        >
          {rate}×
        </button>
      </div>

      {/* bottom meta (extra bottom padding clears the seek bar) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-3 pt-10 pb-10 pr-16">
        {author && (
          <p className="text-sm font-bold text-white drop-shadow">
            @{author}
            {video.author?.nickname && video.author.nickname !== author && (
              <span className="ml-2 text-xs font-normal text-slate-300">
                {video.author.nickname}
              </span>
            )}
          </p>
        )}
        <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-slate-100">
          {video.title}
        </p>
        {video.music_info?.title && (
          <p className="mt-1 truncate text-xs text-slate-300">
            🎵 {video.music_info.title}
            {video.music_info.author ? ` — ${video.music_info.author}` : ""}
          </p>
        )}
        <a
          className="pointer-events-auto mt-1.5 inline-block text-[11px] text-slate-400 underline"
          href={watchUrl}
          target="_blank"
          rel="noreferrer"
        >
          TikTokで開く
        </a>
      </div>

      {/* seek bar: tap / drag to jump. Only the active slide gets
          the interactive bar; its pointer stream is captured by
          the track itself (touch-action: none), so scrubbing can
          never scroll the snap feed underneath. */}
      {active && !failed && (
        <div className="absolute inset-x-0 bottom-0 z-10 flex items-center gap-2 px-3 pt-3 pb-1.5">
          <span className="shrink-0 text-[10px] font-medium text-white/90 tabular-nums drop-shadow">
            {fmtTime(cur)} / {fmtTime(dur)}
          </span>
          <div
            ref={trackRef}
            role="slider"
            aria-label="再生位置"
            aria-valuemin={0}
            aria-valuemax={Math.round(dur)}
            aria-valuenow={Math.round(cur)}
            className="relative h-5 flex-1 cursor-pointer"
            style={{ touchAction: "none" }}
            onPointerDown={(e) => {
              scrubbingRef.current = true;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                /* capture is a nicety, not a requirement */
              }
              seekFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (scrubbingRef.current) seekFromClientX(e.clientX);
            }}
            onPointerUp={() => {
              scrubbingRef.current = false;
            }}
            onPointerCancel={() => {
              scrubbingRef.current = false;
            }}
          >
            <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded bg-white/25">
              <div
                className="h-full rounded bg-rose-500"
                style={{ width: `${dur > 0 ? (cur / dur) * 100 : 0}%` }}
              />
            </div>
            <div
              className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-500 shadow"
              style={{ left: `${dur > 0 ? (cur / dur) * 100 : 0}%` }}
            />
          </div>
        </div>
      )}
    </section>
  );
}

/** Region picker shown over the feed (and on the error screen, so
 *  a region with no videos is never a dead end). */
function RegionSelector({
  region,
  onRegionChange,
}: {
  region: string;
  onRegionChange: (r: string) => void;
}) {
  const options = REGION_OPTIONS.some((o) => o.code === region)
    ? REGION_OPTIONS
    : [{ code: region, label: region }, ...REGION_OPTIONS];
  return (
    <label className="flex items-center gap-1 rounded-full bg-black/55 py-1 pr-2 pl-2.5">
      <span aria-hidden="true" className="text-[11px]">
        🌏
      </span>
      <select
        value={region}
        onChange={(e) => onRegionChange(e.target.value)}
        className="max-w-[7.5rem] bg-transparent text-[11px] font-semibold text-slate-100 outline-none [&>option]:bg-slate-900"
        aria-label="地域（おすすめ動画の対象地域）"
        title="おすすめ動画の地域"
      >
        {options.map((o) => (
          <option key={o.code} value={o.code}>
            {o.label}（{o.code}）
          </option>
        ))}
      </select>
    </label>
  );
}

const RATES = [1, 1.5, 2, 0.5];

function FeedView({
  region,
  onRegionChange,
}: {
  region: string;
  onRegionChange: (r: string) => void;
}) {
  const [videos, setVideos] = useState<FeedVideo[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [muted, setMuted] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [exhausted, setExhausted] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shortfall, setShortfall] = useState(false);
  const [rate, setRate] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem(RATE_KEY));
      return RATES.includes(v) ? v : 1;
    } catch {
      return 1;
    }
  });
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const seenRef = useRef<Set<string>>(new Set());
  const matchCountRef = useRef(0);
  const busyRef = useRef(false);
  const retryTimerRef = useRef<number | null>(null);
  const loadMoreRef = useRef<(initial?: boolean, isRetry?: boolean) => Promise<void>>(
    async () => {},
  );

  const cycleRate = useCallback(() => {
    setRate((r) => {
      const next = RATES[(RATES.indexOf(r) + 1) % RATES.length];
      try {
        localStorage.setItem(RATE_KEY, String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  useEffect(
    () => () => {
      if (retryTimerRef.current != null) window.clearTimeout(retryTimerRef.current);
    },
    [],
  );

  const loadMore = useCallback(async (initial = false, isRetry = false) => {
    if (busyRef.current) return;
    busyRef.current = true;
    if (initial) setLoading(true);
    else setLoadingMore(true);
    try {
      // Region filtering: the tikwm `region` parameter does NOT
      // strictly filter (measured: a region=JP request returned
      // only ~1/4 JP items), so matches are picked client-side
      // from each item's own `region` field. Batches keep coming
      // until the target count of MATCHES is collected or the
      // batch cap is hit; a single batch error doesn't kill the
      // round, it just counts toward the cap.
      const target = initial ? 10 : 6;
      const maxBatches = initial ? 12 : 8;
      const fresh: FeedVideo[] = [];
      let okBatches = 0;
      let lastErr: unknown = null;
      for (let i = 0; i < maxBatches && fresh.length < target; i++) {
        let batch: FeedVideo[];
        try {
          batch = await fetchFeedBatch(region);
          okBatches++;
        } catch (e) {
          lastErr = e;
          continue;
        }
        for (const v of batch) {
          if (seenRef.current.has(v.video_id)) continue;
          seenRef.current.add(v.video_id);
          if ((v.region ?? "").toUpperCase() === region) fresh.push(v);
        }
      }
      if (fresh.length === 0 && initial) {
        if (okBatches === 0) {
          throw lastErr instanceof Error
            ? lastErr
            : new Error("動画が取得できませんでした");
        }
        // The API answered, just not with this region's videos.
        setError(
          `選択中の地域（${region}）の動画が見つかりませんでした。地域を変えるか、時間をおいて再試行してください。`,
        );
        setShortfall(true);
        return;
      }
      if (fresh.length === 0 && !initial) setExhausted(true);
      if (fresh.length > 0) setLoadFailed(false);
      matchCountRef.current += fresh.length;
      if (initial) setShortfall(matchCountRef.current < target);
      setVideos((prev) => [...prev, ...fresh]);
      setError(null);
    } catch (e) {
      if (initial) {
        setError(
          e instanceof Error
            ? `フィードを取得できませんでした（${e.message}）`
            : "フィードを取得できませんでした",
        );
      } else {
        // Load-more failure used to be swallowed whole, which made
        // the feed look "finished" at ~8 videos whenever the free
        // API hiccuped. Surface it, and auto-retry once shortly
        // after; the footer stays tappable for manual retries.
        setLoadFailed(true);
        if (!isRetry && retryTimerRef.current == null) {
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null;
            void loadMoreRef.current(false, true);
          }, 4000);
        }
      }
    } finally {
      busyRef.current = false;
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    loadMoreRef.current = loadMore;
  }, [loadMore]);

  useEffect(() => {
    void loadMore(true);
  }, [loadMore]);

  // Track which slide is in view + prefetch the next batch early.
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const slides = root.querySelectorAll<HTMLElement>("[data-slide]");
    if (slides.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (en.isIntersecting) {
            const idx = Number(
              (en.target as HTMLElement).dataset.slide ?? 0,
            );
            setActiveIdx(idx);
          }
        }
      },
      { root, threshold: 0.55 },
    );
    slides.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [videos.length]);

  useEffect(() => {
    if (!exhausted && videos.length > 0 && activeIdx >= videos.length - 3) {
      void loadMore();
    }
  }, [activeIdx, videos.length, loadMore, exhausted]);

  if (loading && videos.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-black text-slate-300">
        <span className="text-4xl">🎵</span>
        <p className="text-sm">おすすめ動画を読み込んでいます…</p>
        <p className="text-xs text-slate-500">
          （無料API経由のため、数秒かかることがあります）
        </p>
      </div>
    );
  }

  if (error && videos.length === 0) {
    return (
      <div className="relative flex h-full flex-col items-center justify-center gap-3 bg-black px-6 text-center">
        <div className="absolute top-2 right-2">
          <RegionSelector region={region} onRegionChange={onRegionChange} />
        </div>
        <span className="text-4xl">😢</span>
        <p className="text-sm text-red-200">{error}</p>
        <p className="text-xs text-slate-500">
          時間をおいて再試行してください。URLを貼って見る方法は「URLで再生」タブから使えます。
        </p>
        <button
          type="button"
          onClick={() => void loadMore(true)}
          className="rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-500"
        >
          再試行
        </button>
      </div>
    );
  }

  return (
    <div className="relative h-full bg-black">
      <div
        ref={scrollRef}
        className="h-full snap-y snap-mandatory overflow-y-auto overscroll-contain"
      >
        {videos.map((v, i) => (
          <div key={v.video_id} data-slide={i} className="h-full w-full">
            <FeedSlide
              video={v}
              active={i === activeIdx}
              neighbour={Math.abs(i - activeIdx) === 1}
              muted={muted}
              onToggleMute={() => setMuted((m) => !m)}
              rate={rate}
              onCycleRate={cycleRate}
            />
          </div>
        ))}
        <button
          type="button"
          onClick={() => {
            if (loadFailed && !loadingMore) {
              setLoadFailed(false);
              void loadMore(false, true);
            }
          }}
          className="flex h-24 w-full snap-start items-center justify-center px-6 text-center text-xs text-slate-500"
        >
          {loadingMore
            ? "次の動画を読み込んでいます…"
            : loadFailed
              ? "次の動画の読み込みに失敗しました（タップで再試行）"
              : exhausted
                ? "いま取得できる新しい動画はここまでです（上の ↻ 更新で入れ替えられます）"
                : "スクロールで次の動画へ"}
        </button>
      </div>
      {muted && (
        <div className="pointer-events-none absolute top-2 left-2 rounded-full bg-black/50 px-3 py-1.5 text-[11px] text-slate-200">
          🔇 音なしで再生中（右下のボタンで音が出ます）
        </div>
      )}
      <div className="absolute top-2 right-2 z-20">
        <RegionSelector region={region} onRegionChange={onRegionChange} />
      </div>
      {shortfall && !loading && (
        <div className="absolute top-11 right-2 z-20 max-w-[75%] rounded-lg bg-black/60 px-2.5 py-1.5 text-right text-[11px] text-amber-200">
          この地域の動画は少なめです（{videos.length}本表示中）
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* URL player (oEmbed, previous app kept intact)                       */
/* ------------------------------------------------------------------ */

interface OEmbed {
  title?: string;
  author_name?: string;
  author_url?: string;
  thumbnail_url?: string;
  html?: string;
}

interface HistoryItem {
  url: string;
  id: string;
  title: string;
  author: string;
  thumb?: string;
  at: number;
}

const HISTORY_KEY = "webos.tiktok.history";

function loadHistory(): HistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) return parsed.filter((x): x is HistoryItem => !!x && typeof x === "object" && "id" in x);
    }
  } catch {
    /* ignore */
  }
  return [];
}

function videoIdFromUrl(url: string): string | null {
  const m = url.match(/video\/(\d+)/) || url.match(/player\/v1\/(\d+)/);
  return m ? m[1] : null;
}

function playerSrc(id: string): string {
  return `https://www.tiktok.com/player/v1/${id}?music_info=1&description=1`;
}

/** oEmbed via the relay (proxy); direct fetch as fallback. */
async function fetchOEmbed(videoUrl: string): Promise<OEmbed> {
  const oe = `https://www.tiktok.com/oembed?url=${encodeURIComponent(videoUrl)}`;
  try {
    const r = await relayFetch(oe, { timeoutMs: 25000 });
    if (r.status !== 200) throw new Error(`oEmbed ${r.status}`);
    return JSON.parse(r.bodyText) as OEmbed;
  } catch {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 25000);
    try {
      const res = await fetch(oe, { signal: ctl.signal });
      if (!res.ok) throw new Error(`oEmbed ${res.status}`);
      return (await res.json()) as OEmbed;
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Share links (vm.tiktok.com / vt.tiktok.com) carry no video id and
 * oEmbed rejects them. Walk the redirect chain through the relay
 * (which returns 3xx + Location instead of following) to land on
 * the canonical /video/<id> URL. Best-effort: any failure returns
 * the input unchanged.
 */
async function resolveShortUrl(url: string): Promise<string> {
  let cur = url;
  for (let i = 0; i < 4; i++) {
    if (videoIdFromUrl(cur)) return cur;
    try {
      const r = await relayFetch(cur, { timeoutMs: 15000 });
      if (r.status >= 300 && r.status < 400) {
        const loc = r.headers.get("location");
        if (!loc) break;
        cur = new URL(loc, cur).toString();
        continue;
      }
    } catch {
      /* fall through with what we have */
    }
    break;
  }
  return cur;
}

function UrlPlayer() {
  const phone = usePhoneLayout();
  const [input, setInput] = useState("");
  const [current, setCurrent] = useState<HistoryItem | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>(() => loadHistory());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const play = async (rawUrl: string) => {
    // Share sheets paste text around the link — keep just the URL.
    const found = rawUrl.match(/https?:\/\/[^\s]+/);
    const pasted = (found ? found[0] : rawUrl.trim()).replace(/[)）」』]+$/, "");
    if (!pasted) return;
    setBusy(true);
    setError(null);
    try {
      const url = videoIdFromUrl(pasted) ? pasted : await resolveShortUrl(pasted);
      const data = await fetchOEmbed(url);
      const id = videoIdFromUrl(data.html ?? "") ?? videoIdFromUrl(url);
      if (!id) throw new Error("動画IDを特定できませんでした（URLを確認してください）");
      const item: HistoryItem = {
        url,
        id,
        title: data.title || "(タイトルなし)",
        author: data.author_name || "",
        thumb: data.thumbnail_url,
        at: Date.now(),
      };
      setCurrent(item);
      setHistory((prev) => {
        const next = [item, ...prev.filter((h) => h.id !== id)].slice(0, 12);
        try {
          localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    } catch (e) {
      setError(
        e instanceof Error
          ? `読み込めませんでした（${e.message}）。非公開・削除済みの動画は読み込めません。`
          : "読み込めませんでした",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-950 text-slate-100">
      <div className="mx-auto w-full max-w-3xl px-3 py-3">
        <p className="text-xs leading-relaxed text-slate-500">
          動画のURLを貼ると公式プレイヤーで再生します。共有リンク（vm.tiktok.com の短縮URL）もそのまま貼れます。
        </p>

        <form
          className={`mt-3 flex gap-2 ${phone ? "flex-col" : "flex-row"}`}
          onSubmit={(e) => {
            e.preventDefault();
            void play(input);
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="https://www.tiktok.com/@user/video/…"
            className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-900 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
          />
          <button type="submit" disabled={busy} className="shrink-0 rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50">
            {busy ? "読み込み中…" : "再生"}
          </button>
        </form>

        {error && (
          <div className="mt-3 rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
        )}

        {current && (
          <div className="mt-4">
            <div className={`mx-auto ${phone ? "max-w-[340px]" : "max-w-[360px]"}`}>
              <div className="relative w-full overflow-hidden rounded-xl bg-black" style={{ aspectRatio: "325 / 578" }}>
                <iframe
                  key={current.id}
                  ref={(el) => {
                    if (!el) return;
                    // The shell's COEP: credentialless blocks this
                    // cross-origin frame (TikTok sends no CORP)
                    // unless the iframe opts into credentialless
                    // mode. The attribute must be set BEFORE the
                    // navigation starts, so src is assigned here —
                    // after the attribute — never as a JSX prop.
                    el.setAttribute("credentialless", "");
                    const want = playerSrc(current.id);
                    if (el.getAttribute("src") !== want) el.src = want;
                  }}
                  className="absolute inset-0 h-full w-full"
                  allow="fullscreen; encrypted-media; picture-in-picture"
                  allowFullScreen
                  title={current.title}
                />
              </div>
            </div>
            <p className="mt-2 line-clamp-2 text-center text-sm text-slate-300">{current.title}</p>
            {current.author && <p className="text-center text-xs text-slate-500">{current.author}</p>}
          </div>
        )}

        {history.length > 0 && (
          <div className="mt-6">
            <h2 className="mb-2 text-sm font-semibold text-slate-300">最近再生した動画</h2>
            <div className={`grid gap-2 ${phone ? "grid-cols-2" : "grid-cols-3"}`}>
              {history.map((h) => (
                <button
                  key={h.id}
                  className="overflow-hidden rounded-lg border border-slate-700/80 bg-slate-800/60 text-left hover:border-sky-700"
                  onClick={() => {
                    setInput(h.url);
                    setCurrent(h);
                    setError(null);
                  }}
                >
                  {h.thumb ? (
                    <img src={h.thumb} alt="" className="h-28 w-full object-cover" loading="lazy" />
                  ) : (
                    <span className="flex h-28 w-full items-center justify-center bg-slate-800 text-2xl">🎵</span>
                  )}
                  <span className="block px-2 py-1.5">
                    <span className="line-clamp-2 block text-xs leading-snug text-slate-200">{h.title}</span>
                    {h.author && <span className="mt-0.5 block truncate text-[11px] text-slate-500">{h.author}</span>}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* App shell: feed / URL player tabs                                   */
/* ------------------------------------------------------------------ */

export default function TikTokApp() {
  const phone = usePhoneLayout();
  const [tab, setTab] = useState<"feed" | "url">("feed");
  // Bumping feedKey remounts the feed = a fresh batch of videos.
  // The button lives in the header: a floating one inside the feed
  // overlapped the right rail (measured in the v3.0 screenshots).
  const [feedKey, setFeedKey] = useState(0);
  // Feed region: saved choice wins, else the device's location
  // (timeZone/language). Part of the FeedView key, so changing it
  // remounts the feed with a clean slate — no stale-region videos
  // or in-flight loads can leak across.
  const [region, setRegion] = useState<string>(() => initialRegion());
  const changeRegion = useCallback((r: string) => {
    try {
      localStorage.setItem(REGION_KEY, r);
    } catch {
      /* ignore */
    }
    setRegion(r);
  }, []);

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-800 px-3 py-2">
        <span className="text-xl">🎵</span>
        <h1 className="text-base font-bold">TikTok</h1>
        {!phone && (
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
            ログインなしで視聴
          </span>
        )}
        {tab === "feed" && (
          <button
            type="button"
            onClick={() => setFeedKey((k) => k + 1)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-200 hover:bg-slate-800"
            title="新しい動画に入れ替える"
          >
            ↻ 更新
          </button>
        )}
        <div className="ml-auto flex overflow-hidden rounded-lg border border-slate-700 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab("feed")}
            className={`px-3 py-1.5 whitespace-nowrap ${tab === "feed" ? "bg-rose-600 text-white" : "bg-slate-900 text-slate-300"}`}
          >
            おすすめ
          </button>
          <button
            type="button"
            onClick={() => setTab("url")}
            className={`px-3 py-1.5 whitespace-nowrap ${tab === "url" ? "bg-rose-600 text-white" : "bg-slate-900 text-slate-300"}`}
          >
            URLで再生
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        {tab === "feed" ? (
          // Desktop: a centred phone-width column, like TikTok web.
          // Phone: the column is the full width anyway.
          <div className="mx-auto h-full w-full max-w-[480px]">
            <FeedView
              key={`${feedKey}:${region}`}
              region={region}
              onRegionChange={changeRegion}
            />
          </div>
        ) : (
          <UrlPlayer />
        )}
      </div>
    </div>
  );
}
