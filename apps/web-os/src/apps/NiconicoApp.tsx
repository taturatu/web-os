import { useCallback, useEffect, useRef, useState } from "react";
import { usePhoneLayout } from "../lib/phoneLayout";
import { relayFetch } from "../lib/relayFetch";
import {
  getTransportEngine,
  hasManualEngineChoice,
  type TransportEngine,
} from "../lib/proxy";
import ProxyFrame, {
  type ProxyFrameHandle,
  type ProxyProbe,
} from "../components/ProxyFrame";
import ProxyProgressBar from "../components/ProxyProgress";
import { t } from "../lib/i18n";
import "./i18n/NiconicoApp";
import { I18nText } from "../components/I18nText";

/**
 * ニコニコ動画 — real app (2026-11-28, graduated from the proxy
 * wrapper in the service real-app round).
 *
 * What is possible WITHOUT any registration (measured 2026-11-28):
 * niconico's official Snapshot search API
 * (snapshot.search.nicovideo.jp/api/v2/snapshot/…) is public and
 * keyless and returns full metadata (title / description / counters /
 * thumbnail / duration). It sends no CORS headers, so the app reads
 * it through the Web OS relay (the host is on the relay allowlist).
 * Playback uses the official embed player (embed.nicovideo.jp/watch/…,
 * no framing block measured). How the player is loaded depends on
 * the User-Agent (hybrid, 2026-11-30, user decision):
 *  - Non-mobile UA: the player is loaded through the Web OS proxy
 *    (ProxyFrame, the ServiceApp pattern). Measured to play fully
 *    through the proxy on desktop agents.
 *  - Mobile UA: the direct iframe with the COEP credentialless
 *    pattern, unchanged. The embed player's own script redirects
 *    smartphone agents to the smartphone site when it decides the
 *    page is not inside an iframe, and inside the proxy that
 *    decision misfires (the proxy rewrites the frame topology the
 *    script checks), so the proxied player can never play on a
 *    smartphone agent — the direct player can and does.
 *
 * Scope honesty: search covers public videos indexed by the Snapshot
 * API (updated in batches, so brand-new uploads can lag). Comments
 * (danmaku), posting and login-only videos are not available without
 * signing in on niconico itself.
 */

interface NicoVideo {
  contentId: string;
  title: string;
  description: string;
  viewCounter: number;
  commentCounter: number;
  likeCounter: number;
  startTime: string;
  thumbnailUrl: string;
  lengthSeconds: number;
  userId: string;
}

type SortKey = "-viewCounter" | "-commentCounter" | "-likeCounter" | "-startTime" | "+startTime" | "+viewCounter";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "-viewCounter", label: "再生数が多い順" },
  { key: "-commentCounter", label: "コメントが多い順" },
  { key: "-likeCounter", label: "いいねが多い順" },
  { key: "-startTime", label: "新しい順" },
  { key: "+startTime", label: "古い順" },
  { key: "+viewCounter", label: "再生数が少ない順" },
];

/** Literal t() calls so the sort labels are census-visible. */
function sortLabel(key: SortKey): string {
  switch (key) {
    case "-viewCounter":
      return t("再生数が多い順");
    case "-commentCounter":
      return t("コメントが多い順");
    case "-likeCounter":
      return t("いいねが多い順");
    case "-startTime":
      return t("新しい順");
    case "+startTime":
      return t("古い順");
    case "+viewCounter":
      return t("再生数が少ない順");
  }
}

/* B11: on-device lists (mylist / history / searches / memos / filters). */
const MYLIST_KEY = "webos.niconico.mylist.v1";
const NHIST_KEY = "webos.niconico.history.v1";
const NSEARCH_KEY = "webos.niconico.searches.v1";
const NMEMO_KEY = "webos.niconico.memos.v1";
const NTAGS_KEY = "webos.niconico.tags.v1";
const NDENSITY_KEY = "webos.niconico.density.v1";

function loadVideos(key: string): NicoVideo[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]") as NicoVideo[];
    return Array.isArray(v) ? v.filter((x) => x && x.contentId) : [];
  } catch {
    return [];
  }
}
function saveVideos(key: string, items: NicoVideo[]) {
  try {
    localStorage.setItem(key, JSON.stringify(items.slice(0, 100)));
  } catch {
    /* ignore */
  }
}

const CHIPS: { label: string; q: string }[] = [
  { label: "人気の動画", q: "" },
  { label: "ボーカロイド", q: "ボーカロイド" },
  { label: "歌ってみた", q: "歌ってみた" },
  { label: "ゲーム実況", q: "ゲーム実況" },
  { label: "アニメ", q: "アニメ" },
  { label: "料理", q: "料理" },
];

const PAGE = 24;
const API = "https://snapshot.search.nicovideo.jp/api/v2/snapshot/video/contents/search";

async function searchNico(q: string, sort: SortKey, offset: number): Promise<{ items: NicoVideo[]; total: number }> {
  const params = new URLSearchParams({
    q,
    targets: q ? "title,description,tags" : "title",
    fields: "contentId,title,description,viewCounter,commentCounter,likeCounter,startTime,thumbnailUrl,lengthSeconds,userId",
    _sort: sort,
    _limit: String(PAGE),
    _offset: String(offset),
    _context: "webos-niconico-app",
  });
  const res = await relayFetch(`${API}?${params.toString()}`, { timeoutMs: 30000 });
  if (res.status !== 200) throw new Error(`snapshot ${res.status}`);
  const json = JSON.parse(res.bodyText) as {
    meta?: { totalCount?: number };
    data?: Record<string, unknown>[];
  };
  const items: NicoVideo[] = (json.data ?? []).map((d) => ({
    contentId: String(d.contentId ?? ""),
    title: String(d.title ?? ""),
    description: String(d.description ?? ""),
    viewCounter: Number(d.viewCounter ?? 0),
    commentCounter: Number(d.commentCounter ?? 0),
    likeCounter: Number(d.likeCounter ?? 0),
    startTime: String(d.startTime ?? ""),
    thumbnailUrl: String(d.thumbnailUrl ?? ""),
    lengthSeconds: Number(d.lengthSeconds ?? 0),
    userId: String(d.userId ?? ""),
  }));
  return { items: items.filter((v) => v.contentId), total: Number(json.meta?.totalCount ?? items.length) };
}

function fmtCount(n: number): string {
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1)}億`;
  if (n >= 10_000) return `${(n / 10_000).toFixed(1)}万`;
  return String(n);
}

function fmtDuration(sec: number): string {
  if (!sec) return "";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

/**
 * Mobile User-Agent judgment, aligned with the embed player's own
 * smartphone determination — which niconico makes server-side from
 * the User-Agent header. Android / iPhone / iPad / iPod and other
 * mobile agents count as mobile. The viewport width is deliberately
 * NOT used: a desktop browser in a narrow window still sends a
 * desktop UA (the player will not treat it as a smartphone, so the
 * proxied player is safe there), while a phone in a wide window
 * still sends a mobile UA (and must stay on the direct player).
 * Evaluated once per app session so the player never flips
 * mid-playback.
 */
function isMobileUserAgent(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/Android|iPhone|iPad|iPod|webOS|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
    return true;
  }
  const uad = (
    navigator as Navigator & { userAgentData?: { mobile?: boolean } }
  ).userAgentData;
  return !!uad?.mobile;
}

/**
 * The embed player loaded through the Web OS proxy — the ServiceApp
 * pattern (remembered engine, probe-based boot detection, a 90s
 * watchdog that switches to the other engine once, and an error
 * panel with retry). Used only for non-mobile user agents; see the
 * file header for why mobile agents keep the direct player.
 */
function NicoProxyPlayer({ videoId }: { videoId: string }) {
  const engineKey = "webos.serviceEngine.niconico";
  const [proxyState, setProxyState] = useState<"starting" | "ready" | "error">("starting");
  const [mountKey, setMountKey] = useState(0);
  const [booted, setBooted] = useState(false);
  const [slow, setSlow] = useState(false);
  const frameRef = useRef<ProxyFrameHandle>(null);
  /** 0 = default engine, 1 = watchdog switched to the other engine. */
  const attemptRef = useRef(0);
  const bootedRef = useRef(false);
  /** Engine explicitly applied by this player (remembered / watchdog). */
  const appliedEngineRef = useRef<TransportEngine | null>(null);
  const startedAtRef = useRef(Date.now());

  // The engine this frame should start on: a remembered engine from
  // a previous session wins over the current applied one (unless the
  // user pinned an engine manually).
  const [initialEngine] = useState<TransportEngine>(() => {
    try {
      const remembered = localStorage.getItem(engineKey) as TransportEngine | null;
      if (!hasManualEngineChoice() && remembered && remembered !== getTransportEngine()) {
        attemptRef.current = 1;
        appliedEngineRef.current = remembered;
        return remembered;
      }
    } catch { /* ignore */ }
    return getTransportEngine();
  });

  const retryProxy = useCallback(() => {
    attemptRef.current = 0;
    appliedEngineRef.current = null;
    bootedRef.current = false;
    startedAtRef.current = Date.now();
    setBooted(false);
    setSlow(false);
    setProxyState("starting");
    setMountKey((k) => k + 1);
  }, []);

  // Boot detection + the 90s engine watchdog, driven by host probes.
  // The player has booted when its <video> element exists in the
  // proxied document, or by the generic fallback (document complete
  // with a reasonable amount of text).
  const handleProbe = useCallback(
    (probe: ProxyProbe) => {
      if (bootedRef.current) return;
      const bySelector = !!probe.selectors["video"];
      const byGeneric = probe.readyState === "complete" && probe.textLen >= 150;
      if (bySelector || byGeneric) {
        bootedRef.current = true;
        setBooted(true);
        if (appliedEngineRef.current) {
          try { localStorage.setItem(engineKey, appliedEngineRef.current); } catch { /* ignore */ }
        }
        return;
      }
      // Watchdog: if the player has not booted in 90s on this
      // engine, switch to the other engine once and reload.
      if (
        !hasManualEngineChoice() &&
        attemptRef.current === 0 &&
        Date.now() - startedAtRef.current > 90000
      ) {
        attemptRef.current = 1;
        const other: TransportEngine =
          (appliedEngineRef.current ?? getTransportEngine()) === "libcurl" ? "epoxy" : "libcurl";
        appliedEngineRef.current = other;
        frameRef.current?.setEngine(other);
        frameRef.current?.reloadFrame();
        startedAtRef.current = Date.now();
      }
    },
    [engineKey],
  );

  // "Slow" hint after 30 s without a boot (reset per mount).
  useEffect(() => {
    if (proxyState !== "ready" || booted) return;
    setSlow(false);
    const timer = window.setTimeout(() => setSlow(true), 30000);
    return () => window.clearTimeout(timer);
  }, [proxyState, booted, mountKey]);

  return (
    <div className="relative aspect-video w-full bg-black">
      {proxyState === "error" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950 px-6 text-center">
          <p className="text-sm text-neutral-300">{t("読み込みに失敗しました。")}</p>
          <button
            onClick={retryProxy}
            className="rounded bg-neutral-100 px-4 py-1.5 text-sm font-medium text-neutral-900 hover:bg-white"
          >
            {t("再試行")}
          </button>
        </div>
      ) : (
        <>
          {!booted && (
            <>
              <ProxyProgressBar />
              <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex max-w-[88%] flex-col items-start gap-1.5">
                <div className="rounded-full bg-black/75 px-3 py-1.5 text-xs text-neutral-200 shadow-lg">
                  {t("読み込んでいます…")}
                </div>
                {slow && proxyState === "ready" && (
                  <p className="max-w-sm rounded-xl bg-black/75 px-3 py-1.5 text-[11px] leading-relaxed text-neutral-400 shadow-lg">
                    {t("読み込みに時間がかかることがあります。そのままお待ちください。")}
                  </p>
                )}
              </div>
            </>
          )}
          <ProxyFrame
            key={mountKey}
            ref={frameRef}
            initialUrl={`https://embed.nicovideo.jp/watch/${videoId}`}
            initialEngine={initialEngine}
            bridge="service"
            autoHeal
            probeSelectors={["video"]}
            probeIntervalMs={3000}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            title="niconico embed player"
            className="absolute inset-0 h-full w-full border-0"
            onState={(phase) => {
              setProxyState(phase);
              if (phase === "ready") startedAtRef.current = Date.now();
            }}
            onProbe={handleProbe}
          />
        </>
      )}
    </div>
  );
}

export default function NiconicoApp() {
  const phone = usePhoneLayout();
  // Player loading path (direct vs proxied), fixed for the session.
  const [uaMobile] = useState(isMobileUserAgent);
  const [query, setQuery] = useState("");
  const [input, setInput] = useState("");
  const [sort, setSort] = useState<SortKey>("-viewCounter");
  const [items, setItems] = useState<NicoVideo[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState<NicoVideo | null>(null);
  const reqRef = useRef(0);
  /* B11 state. */
  const [view, setView] = useState<"search" | "mylist" | "history">("search");
  const [mylist, setMylist] = useState<NicoVideo[]>(() => loadVideos(MYLIST_KEY));
  const [playHist, setPlayHist] = useState<NicoVideo[]>(() => loadVideos(NHIST_KEY));
  const [searches, setSearches] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(NSEARCH_KEY) ?? "[]") as string[];
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  });
  const [favTags, setFavTags] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(NTAGS_KEY) ?? "[]") as string[];
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  });
  const [tagInput, setTagInput] = useState("");
  const [memos, setMemos] = useState<Record<string, string>>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(NMEMO_KEY) ?? "{}") as Record<string, string>;
      return v && typeof v === "object" ? v : {};
    } catch {
      return {};
    }
  });
  const [excludeWord, setExcludeWord] = useState("");
  const [minViews, setMinViews] = useState(0);
  const [uploaderFilter, setUploaderFilter] = useState("");
  const [density, setDensity] = useState<"list" | "grid">(() => {
    try {
      return localStorage.getItem(NDENSITY_KEY) === "grid" ? "grid" : "list";
    } catch {
      return "list";
    }
  });
  const [linkCopied, setLinkCopied] = useState(false);

  const inMylist = useCallback(
    (id: string) => mylist.some((v) => v.contentId === id),
    [mylist],
  );
  const toggleMylist = useCallback((v: NicoVideo) => {
    setMylist((prev) => {
      const has = prev.some((x) => x.contentId === v.contentId);
      const next = has ? prev.filter((x) => x.contentId !== v.contentId) : [v, ...prev];
      saveVideos(MYLIST_KEY, next);
      return next;
    });
  }, []);
  const play = useCallback((v: NicoVideo) => {
    setCurrent(v);
    setPlayHist((prev) => {
      const next = [v, ...prev.filter((x) => x.contentId !== v.contentId)];
      saveVideos(NHIST_KEY, next);
      return next;
    });
  }, []);

  const shownItems = items.filter((v) => {
    if (excludeWord.trim() && v.title.includes(excludeWord.trim())) return false;
    if (minViews > 0 && v.viewCounter < minViews) return false;
    if (uploaderFilter.trim() && v.userId !== uploaderFilter.trim()) return false;
    return true;
  });


  const load = useCallback(async (q: string, s: SortKey, offset: number, append: boolean) => {
    const req = ++reqRef.current;
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError(null);
    try {
      const r = await searchNico(q, s, offset);
      if (reqRef.current !== req) return;
      setTotal(r.total);
      setItems((prev) => {
        if (!append) return r.items;
        const seen = new Set(prev.map((v) => v.contentId));
        return [...prev, ...r.items.filter((v) => !seen.has(v.contentId))];
      });
    } catch {
      if (reqRef.current !== req) return;
      if (!append) setItems([]);
      setError(t("動画を取得できませんでした。時間をおいて再試行してください。"));
    } finally {
      if (reqRef.current === req) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => {
    void load("", "-viewCounter", 0, false);
  }, [load]);

  const submit = useCallback(() => {
    const q = input.trim();
    setQuery(q);
    setCurrent(null);
    setView("search");
    if (q) {
      setSearches((prev) => {
        const next = [q, ...prev.filter((x) => x !== q)].slice(0, 15);
        try {
          localStorage.setItem(NSEARCH_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    }
    void load(q, sort, 0, false);
  }, [input, sort, load]);

  const pickChip = useCallback(
    (q: string) => {
      setInput(q);
      setQuery(q);
      setCurrent(null);
      void load(q, sort, 0, false);
    },
    [sort, load],
  );

  const changeSort = useCallback(
    (s: SortKey) => {
      setSort(s);
      void load(query, s, 0, false);
    },
    [query, load],
  );

  const embedSrc = current ? `https://embed.nicovideo.jp/watch/${current.contentId}` : "";

  return (
    <div className="flex h-full flex-col bg-neutral-950 text-neutral-100">
      <div className="border-b border-neutral-800 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-base">📺</span>
          <span className="text-sm font-semibold">{t("ニコニコ動画")}</span>
          <span className="rounded bg-neutral-800 px-2 py-0.5 text-[11px] text-neutral-300">
            {t("公式検索API＋公式埋め込みプレイヤー")}
          </span>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">
          {t("登録なしで使える公式の検索APIで動画を探し、公式の埋め込みプレイヤーで再生します。コメント表示や投稿にはニコニコへのログインが必要です。")}
        </p>
        <div className={`mt-2 flex gap-2 ${phone ? "flex-col" : "flex-row"}`}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
            }}
            placeholder={t("動画を検索（例：ボーカロイド）")}
            aria-label={t("動画を検索（例：ボーカロイド）")}
            className="min-w-0 flex-1 rounded bg-neutral-900 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 outline-none ring-neutral-600 focus:ring-2"
          />
          <select
            value={sort}
            onChange={(e) => changeSort(e.target.value as SortKey)}
            aria-label={t("並び順")}
            className="rounded bg-neutral-900 px-2 py-2 text-sm text-neutral-200 outline-none ring-neutral-600 focus:ring-2"
          >
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {sortLabel(s.key)}
              </option>
            ))}
          </select>
          <button
            onClick={submit}
            className="rounded bg-neutral-100 px-4 py-2 text-sm font-medium text-neutral-900 hover:bg-white"
          >
            {t("検索")}
          </button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {CHIPS.map((c) => (
            <button
              key={c.label}
              onClick={() => pickChip(c.q)}
              className={`rounded-full px-3 py-1 text-xs ${
                query === c.q && !current
                  ? "bg-neutral-100 text-neutral-900"
                  : "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"
              }`}
            >
              {t(c.label)}
            </button>
          ))}
          {favTags.map((tag) => (
            <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-rose-950 px-2.5 py-1 text-xs text-rose-200">
              <button onClick={() => pickChip(tag)}>{tag}</button>
              <button
                aria-label={t("削除")}
                onClick={() => {
                  const next = favTags.filter((x) => x !== tag);
                  setFavTags(next);
                  try {
                    localStorage.setItem(NTAGS_KEY, JSON.stringify(next));
                  } catch {
                    /* ignore */
                  }
                }}
              >
                ×
              </button>
            </span>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              ["search", t("検索")],
              ["mylist", t("マイリスト")],
              ["history", t("再生履歴")],
            ] as ["search" | "mylist" | "history", string][]
          ).map(([v, label]) => (
            <button
              key={v}
              onClick={() => {
                setView(v);
                setCurrent(null);
              }}
              className={`rounded-full px-3 py-1 ${view === v ? "bg-neutral-100 text-neutral-900" : "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"}`}
            >
              {label}
              {v === "mylist" && mylist.length > 0 ? ` (${mylist.length})` : ""}
            </button>
          ))}
          <span className="flex-1" />
          <button
            onClick={() => {
              const next = density === "list" ? "grid" : "list";
              setDensity(next);
              try {
                localStorage.setItem(NDENSITY_KEY, next);
              } catch {
                /* ignore */
              }
            }}
            className="rounded-full bg-neutral-800 px-3 py-1 text-neutral-300 hover:bg-neutral-700"
          >
            {density === "list" ? t("表示：リスト") : t("表示：グリッド")}
          </button>
        </div>
        {view === "search" && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <input
              value={excludeWord}
              onChange={(e) => setExcludeWord(e.target.value)}
              placeholder={t("除外ワード")}
              aria-label={t("除外ワード")}
              className="w-28 rounded-full bg-neutral-900 px-2.5 py-1 text-neutral-100 placeholder:text-neutral-500 outline-none ring-neutral-600 focus:ring-1"
            />
            <select
              value={minViews}
              onChange={(e) => setMinViews(Number(e.target.value))}
              aria-label={t("再生数の下限")}
              className="rounded-full bg-neutral-900 px-2 py-1 text-neutral-200 outline-none"
            >
              <option value={0}>{t("再生数すべて")}</option>
              <option value={1000}>{t("1,000回以上")}</option>
              <option value={10000}>{t("1万回以上")}</option>
              <option value={100000}>{t("10万回以上")}</option>
              <option value={1000000}>{t("100万回以上")}</option>
            </select>
            <input
              value={uploaderFilter}
              onChange={(e) => setUploaderFilter(e.target.value)}
              placeholder={t("投稿者IDで絞る")}
              aria-label={t("投稿者IDで絞る")}
              className="w-32 rounded-full bg-neutral-900 px-2.5 py-1 text-neutral-100 placeholder:text-neutral-500 outline-none ring-neutral-600 focus:ring-1"
            />
            <input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && tagInput.trim()) {
                  const next = [...new Set([...favTags, tagInput.trim()])].slice(0, 10);
                  setFavTags(next);
                  try {
                    localStorage.setItem(NTAGS_KEY, JSON.stringify(next));
                  } catch {
                    /* ignore */
                  }
                  setTagInput("");
                }
              }}
              placeholder={t("お気に入りタグを追加")}
              aria-label={t("お気に入りタグを追加")}
              className="w-36 rounded-full bg-neutral-900 px-2.5 py-1 text-neutral-100 placeholder:text-neutral-500 outline-none ring-neutral-600 focus:ring-1"
            />
            {searches.length > 0 && (
              <>
                <span className="text-neutral-500">{t("検索履歴")}</span>
                {searches.slice(0, 5).map((s) => (
                  <button
                    key={s}
                    onClick={() => {
                      setInput(s);
                      setQuery(s);
                      setCurrent(null);
                      void load(s, sort, 0, false);
                    }}
                    className="rounded-full bg-neutral-800/60 px-2.5 py-1 text-neutral-400 hover:bg-neutral-700"
                  >
                    {s}
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {current ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="bg-black">
            {uaMobile ? (
              <iframe
                key={embedSrc}
                ref={(el) => {
                  if (!el) return;
                  el.setAttribute("credentialless", "");
                  if (el.getAttribute("src") !== embedSrc) el.src = embedSrc;
                }}
                title="niconico embed player"
                className="aspect-video w-full"
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <NicoProxyPlayer key={current.contentId} videoId={current.contentId} />
            )}
          </div>
          <div className="px-3 py-3">
            <button
              onClick={() => setCurrent(null)}
              className="mb-2 rounded bg-neutral-800 px-3 py-1.5 text-xs text-neutral-200 hover:bg-neutral-700"
            >
              {t("一覧に戻る")}
            </button>
            <h2 className="text-base font-semibold leading-snug">{current.title}</h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                onClick={() => toggleMylist(current)}
                className={`rounded-full px-3 py-1.5 text-xs ${inMylist(current.contentId) ? "bg-rose-600 text-white" : "bg-neutral-800 text-neutral-200 hover:bg-neutral-700"}`}
              >
                {inMylist(current.contentId) ? <I18nText jp={"マイリスト済み"} /> : <I18nText jp={"マイリスト"} />}
              </button>
              <button
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(`https://www.nicovideo.jp/watch/${current.contentId}`)
                    .then(() => {
                      setLinkCopied(true);
                      window.setTimeout(() => setLinkCopied(false), 1500);
                    })
                    .catch(() => {});
                }}
                className="rounded-full bg-neutral-800 px-3 py-1.5 text-xs text-neutral-200 hover:bg-neutral-700"
              >
                {linkCopied ? t("コピーしました") : t("リンクをコピー")}
              </button>
            </div>
            <input
              value={memos[current.contentId] ?? ""}
              onChange={(e) => {
                const next = { ...memos, [current.contentId]: e.target.value };
                setMemos(next);
                try {
                  localStorage.setItem(NMEMO_KEY, JSON.stringify(next));
                } catch {
                  /* ignore */
                }
              }}
              placeholder={t("この動画のメモ")}
              aria-label={t("この動画のメモ")}
              className="mt-2 w-full rounded-full bg-neutral-900 px-3 py-1.5 text-xs text-neutral-100 placeholder:text-neutral-500 outline-none ring-neutral-600 focus:ring-1"
            />
            <p className="mt-1 text-xs text-neutral-400">
              {t("再生")} {fmtCount(current.viewCounter)} ／ {t("コメント")} {fmtCount(current.commentCounter)} ／{" "}
              {t("いいね")} {fmtCount(current.likeCounter)} ／ {fmtDate(current.startTime)}
            </p>
            {current.description && (
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-neutral-300">{current.description}</p>
            )}
            <div className="mt-3 text-right">
              <a
                href={`https://www.nicovideo.jp/watch/${current.contentId}`}
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-neutral-400 underline hover:text-neutral-200"
              >
                {t("ニコニコ動画で開く")}
              </a>
            </div>
          </div>
        </div>
      ) : view === "mylist" || view === "history" ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {view === "history" && playHist.length > 0 && (
            <button
              onClick={() => {
                setPlayHist([]);
                saveVideos(NHIST_KEY, []);
              }}
              className="mb-2 rounded-full bg-neutral-800 px-3 py-1 text-xs text-neutral-200 hover:bg-neutral-700"
            >
              {t("履歴をすべて消す")}
            </button>
          )}
          {(view === "mylist" ? mylist : playHist).length === 0 && (
            <p className="text-sm text-neutral-400">
              {view === "mylist" ? t("マイリストはまだ空です。") : t("再生履歴はまだありません。")}
            </p>
          )}
          <div className={`grid gap-3 ${phone ? "grid-cols-1" : "grid-cols-2"}`}>
            {(view === "mylist" ? mylist : playHist).map((v) => (
              <div key={v.contentId} className="flex gap-3 rounded-2xl bg-neutral-900 p-2 hover:bg-neutral-800">
                <button onClick={() => play(v)} className="relative block w-32 shrink-0">
                  <img src={v.thumbnailUrl} alt="" loading="lazy" className="aspect-video w-32 rounded object-cover" />
                  {v.lengthSeconds > 0 && (
                    <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 text-[10px] text-white">
                      {fmtDuration(v.lengthSeconds)}
                    </span>
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <button onClick={() => play(v)} className="block text-left">
                    <span className="line-clamp-2 block text-sm font-medium leading-snug">{v.title}</span>
                    <span className="mt-1 block text-[11px] text-neutral-400">
                      {t("再生")} {fmtCount(v.viewCounter)}
                    </span>
                  </button>
                  <button
                    onClick={() => toggleMylist(v)}
                    className={`mt-1.5 rounded-full px-2.5 py-0.5 text-[11px] ${inMylist(v.contentId) ? "bg-rose-600 text-white" : "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"}`}
                  >
                    {inMylist(v.contentId) ? <I18nText jp={"マイリスト済み"} /> : <I18nText jp={"マイリスト"} />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {loading && <p className="text-sm text-neutral-400">{t("読み込んでいます…")}</p>}
          {error && (
            <div>
              <p className="text-sm text-red-300">{error}</p>
              <button
                onClick={() => void load(query, sort, 0, false)}
                className="mt-2 rounded bg-neutral-800 px-3 py-1.5 text-xs text-neutral-200 hover:bg-neutral-700"
              >
                {t("再試行")}
              </button>
            </div>
          )}
          {!loading && !error && shownItems.length === 0 && (
            <p className="text-sm text-neutral-400">{t("動画が見つかりませんでした。")}</p>
          )}
          <div className={`grid gap-3 ${density === "grid" && !phone ? "grid-cols-3" : phone ? "grid-cols-1" : "grid-cols-2"}`}>
            {shownItems.map((v) => (
              <div key={v.contentId} className="flex gap-3 rounded-2xl bg-neutral-900 p-2 hover:bg-neutral-800">
                <button onClick={() => play(v)} className="relative block w-32 shrink-0">
                  <img src={v.thumbnailUrl} alt="" loading="lazy" className="aspect-video w-32 rounded object-cover" />
                  {v.lengthSeconds > 0 && (
                    <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 text-[10px] text-white">
                      {fmtDuration(v.lengthSeconds)}
                    </span>
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <button onClick={() => play(v)} className="block text-left">
                    <span className="line-clamp-2 block text-sm font-medium leading-snug">{v.title}</span>
                    <span className="mt-1 block text-[11px] text-neutral-400">
                      {t("再生")} {fmtCount(v.viewCounter)} ／ {t("コメント")} {fmtCount(v.commentCounter)}
                    </span>
                    <span className="block text-[11px] text-neutral-500">{fmtDate(v.startTime)}</span>
                  </button>
                  <button
                    onClick={() => toggleMylist(v)}
                    className={`mt-1.5 rounded-full px-2.5 py-0.5 text-[11px] ${inMylist(v.contentId) ? "bg-rose-600 text-white" : "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"}`}
                  >
                    {inMylist(v.contentId) ? <I18nText jp={"マイリスト済み"} /> : <I18nText jp={"マイリスト"} />}
                  </button>
                </div>
              </div>
            ))}
          </div>
          {!loading && items.length > 0 && items.length < total && (
            <div className="py-3 text-center">
              <button
                onClick={() => void load(query, sort, items.length, true)}
                disabled={loadingMore}
                className="rounded bg-neutral-800 px-4 py-2 text-sm text-neutral-200 hover:bg-neutral-700 disabled:opacity-50"
              >
                {loadingMore ? t("読み込んでいます…") : t("もっと見る")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
