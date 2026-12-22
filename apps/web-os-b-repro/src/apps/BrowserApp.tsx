import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyTransportEngine,
  getRememberedEngine,
  getTransportEngine,
  initProxy,
  proxiedUrl,
  refreshTransport,
  rememberEngineForHost,
  resetProxyInit,
  setTransportEngine,
  unproxiedUrl,
  type TransportEngine,
} from "../lib/proxy";
import {
  fetchProxiedBlob,
  formatBytes,
  isFileUrl,
  prepareDownloadDirPermission,
  saveDownloadedBlob,
  type SaveOutcome,
} from "../lib/download";
import {
  ensureDirWritePermission,
  fsAccessSupported,
  loadDownloadDirHandle,
  pickAndSaveDownloadDir,
} from "../lib/fsHandles";
import {
  WISP_ONLY,
  getActiveWispEndpoint,
  getWispUrl,
  onWispEndpointChange,
  type WispEndpoint,
} from "../lib/wisp";
import { usePhoneLayout } from "../lib/phoneLayout";

interface DownloadRecord {
  id: number;
  filename: string;
  size: number;
  time: string;
  url: string;
  /** Where the file actually landed (shared folder name, or the fallback). */
  dest: string;
  status: "done" | "error";
  error?: string;
}

type DownloadStatus =
  | { kind: "idle" }
  | { kind: "working"; url: string; loaded: number; total: number | null }
  | { kind: "done"; filename: string; size: number; dest: string }
  | { kind: "error"; message: string };

/**
 * UV error texts that mean the bare-mux transport layer itself is dead
 * (not just one request): the mux worker lost its transport ("there
 * are no bare clients") or — in the dedicated-worker fallback used on
 * Android — the service worker could not obtain a single valid
 * MessagePort from any client ("All clients returned an invalid
 * MessagePort"). Engine switching cannot help either case: both
 * engines share the same mux worker and port supply. The only cure is
 * rebuilding the page-side machinery, i.e. a full Web OS reload.
 */
const TRANSPORT_DEATH_RE = /no bare clients|invalid MessagePort/i;

const PORT_DEATH_RELOAD_KEY = "webos.portDeathReloadLog";
const PORT_DEATH_RELOAD_WINDOW_MS = 10 * 60 * 1000;

/**
 * Allow ONE automatic full-page reload per 10 minutes for a
 * transport-death episode (sessionStorage survives the reload, so a
 * state that even a reload cannot fix falls through to the manual
 * recovery banner instead of looping).
 */
function tryGuardedPortDeathReload(): boolean {
  try {
    const now = Date.now();
    const raw = sessionStorage.getItem(PORT_DEATH_RELOAD_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    const stamps = Array.isArray(parsed) ? parsed.filter((t) => typeof t === "number") : [];
    const recent = stamps.filter((t) => now - t < PORT_DEATH_RELOAD_WINDOW_MS);
    if (recent.length >= 1) return false;
    recent.push(now);
    sessionStorage.setItem(PORT_DEATH_RELOAD_KEY, JSON.stringify(recent));
    return true;
  } catch {
    return false; // no storage → never reload unguarded
  }
}

/**
 * Last-resort recovery: reload the page AND drop the service worker
 * registration first. A plain reload keeps the incumbent SW alive —
 * including its bare-mux MessagePort cache, which is exactly the
 * component that wedges in the "invalid MessagePort" state (and the
 * one most likely to be build-mixed after a day of deploys: old page
 * + new SW or vice versa). Unregistering makes the reloaded page
 * register a virgin SW that re-requests a fresh port from the
 * current build's responder.
 */
function resetServiceWorkerAndReload(): void {
  // The reload must never wait on the SW: in exactly the state this
  // recovery exists for, the SW is wedged (e.g. a proxied fetch that
  // never settles on a dead MessagePort) and unregister() can block
  // until it idles — which may be never. Race it: if the unregister
  // lands within 3 s we get the full reset; otherwise reload anyway
  // (a plain reload still rebuilds the page-side machinery).
  const reload = () => window.location.reload();
  const timer = window.setTimeout(reload, 3000);
  void (async () => {
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration("/");
        if (reg) await reg.unregister();
      }
    } catch {
      /* reload regardless */
    }
    window.clearTimeout(timer);
    window.setTimeout(reload, 250);
  })();
}

/** Human label for where a download was saved, from the save outcome. */
function destLabel(outcome: SaveOutcome): string {
  let base: string;
  if (outcome.method === "folder") {
    base = `📁 ${outcome.dirName}`;
  } else {
    switch (outcome.reason) {
      case "no-dir":
        base = "通常のダウンロード（保存先フォルダ未設定）";
        break;
      case "no-permission":
        base = "通常のダウンロード（フォルダの書き込み権限なし）";
        break;
      case "write-failed":
        base = "通常のダウンロード（フォルダへの書き込みに失敗）";
        break;
      case "unsupported":
        base = "通常のダウンロード（このブラウザはフォルダ保存未対応）";
        break;
    }
  }
  if (outcome.vfs.imported) return `${base} ＋ 📂 仮想ファイル「ダウンロード」にも保存`;
  if (outcome.vfs.quota) {
    return `${base}（仮想ファイルへは容量不足で保存できませんでした）`;
  }
  return `${base}（仮想ファイルへの保存に失敗しました）`;
}

interface Tab {
  id: number;
  /** history stack of real (un-proxied) URLs */
  history: string[];
  index: number;
  input: string;
  reloadKey: number;
  /** Page title reported by the iframe document ("" until first sync). */
  title: string;
  /**
   * The URL the iframe was last *commanded* to load (address bar, back /
   * forward, tab switch). In-page navigations update history/title/input
   * via sync but deliberately do NOT touch srcUrl, so React never rewrites
   * the iframe's src attribute for a page it is already showing (assigning
   * src — even to the same URL — would force a full reload).
   */
  srcUrl: string;
  /** Pinned tabs are narrower and cannot be closed until unpinned. */
  pinned?: boolean;
  /**
   * Private tabs are never written to the global history. Note the honest
   * limit: cookies/site data live at the shared proxy (UV) layer, so they
   * are NOT fully isolated from normal tabs — the UI says so.
   */
  private?: boolean;
}

export type SearchEngineId = "duckduckgo" | "brave" | "bing" | "google";

export const SEARCH_ENGINES: { id: SearchEngineId; label: string; buildUrl: (q: string) => string; note?: string }[] = [
  {
    id: "duckduckgo",
    label: "DuckDuckGo",
    // HTML variant: lightweight and works well through the proxy (no CAPTCHA wall).
    buildUrl: (q) => `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`,
  },
  {
    id: "brave",
    label: "Brave Search",
    buildUrl: (q) => `https://search.brave.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    id: "bing",
    label: "Bing",
    buildUrl: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    id: "google",
    label: "Google",
    buildUrl: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
    note: "Google may show a CAPTCHA through the proxy",
  },
];

export interface Bookmark {
  title: string;
  url: string;
}

const BOOKMARKS_STORAGE_KEY = "webos.bookmarks";

/**
 * URL of the seeded YouTube bookmark. Originally the mobile site
 * (m.youtube.com) because that was the one that opened through the
 * proxy. USER POLICY: once www.youtube.com became playable — verified
 * in production on 2026-11-25 — the seed switched to the desktop site
 * below. Changing this single constant is all a future switch needs.
 */
const DEFAULT_YOUTUBE_BOOKMARK_URL = "https://www.youtube.com/";

/** Seeded on first run only; once the user saves anything (even an empty list) their list wins. */
const DEFAULT_BOOKMARKS: Bookmark[] = [{ title: "YouTube", url: DEFAULT_YOUTUBE_BOOKMARK_URL }];

/**
 * One-time migration (user-approved 2026-11-25): profiles seeded before the
 * www.youtube.com switch still hold the old mobile seed. If — and only if —
 * the saved list is exactly the untouched old seed (a single YouTube entry
 * pointing at m.youtube.com, strict match on both title and URL), rewrite
 * its URL to the current seed and persist. Any customized list (added,
 * removed or edited entries) is left completely alone.
 */
const LEGACY_YOUTUBE_BOOKMARK_URL = "https://m.youtube.com/";

function migrateLegacySeed(list: Bookmark[]): Bookmark[] {
  if (
    list.length === 1 &&
    list[0].title === "YouTube" &&
    list[0].url === LEGACY_YOUTUBE_BOOKMARK_URL
  ) {
    const migrated: Bookmark[] = [{ title: list[0].title, url: DEFAULT_YOUTUBE_BOOKMARK_URL }];
    saveBookmarks(migrated);
    return migrated;
  }
  return list;
}

export function loadBookmarks(): Bookmark[] {
  try {
    const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
    if (raw === null) return [...DEFAULT_BOOKMARKS];
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return migrateLegacySeed(
        parsed.filter(
          (b): b is Bookmark =>
            typeof b === "object" &&
            b !== null &&
            typeof (b as Bookmark).url === "string" &&
            typeof (b as Bookmark).title === "string",
        ),
      );
    }
  } catch { /* corrupted storage — fall back to the seed */ }
  return [...DEFAULT_BOOKMARKS];
}

function saveBookmarks(list: Bookmark[]): void {
  try { localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(list)); } catch { /* ignore */ }
}

export interface HistoryEntry {
  url: string;
  title: string;
  /** Epoch ms of the visit. */
  time: number;
}

const HISTORY_STORAGE_KEY = "webos.browserHistory";
const HISTORY_LIMIT = 300;

export function loadHistoryEntries(): HistoryEntry[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) ?? "[]");
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (e): e is HistoryEntry =>
          typeof e === "object" &&
          e !== null &&
          typeof (e as HistoryEntry).url === "string" &&
          typeof (e as HistoryEntry).time === "number",
      );
    }
  } catch { /* corrupted storage */ }
  return [];
}

function saveHistoryEntries(list: HistoryEntry[]): void {
  try { localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(list)); } catch { /* ignore */ }
}

const HOMEPAGE_STORAGE_KEY = "webos.homepage";

export function loadHomepage(): string {
  try { return localStorage.getItem(HOMEPAGE_STORAGE_KEY) ?? ""; } catch { return ""; }
}

const ZOOM_STORAGE_KEY = "webos.browserZoom";

export function loadZoom(): number {
  try {
    const v = Number.parseFloat(localStorage.getItem(ZOOM_STORAGE_KEY) ?? "");
    if (Number.isFinite(v) && v >= 0.5 && v <= 2) return v;
  } catch { /* ignore */ }
  return 1;
}

export type ViewMode = "desktop" | "mobile";

const VIEW_MODE_STORAGE_KEY = "webos.viewMode";

export function loadViewMode(): ViewMode {
  try { return localStorage.getItem(VIEW_MODE_STORAGE_KEY) === "mobile" ? "mobile" : "desktop"; }
  catch { return "desktop"; }
}

const ENGINE_STORAGE_KEY = "webos.searchEngine";
export const START_PAGE_URL = "about:newtab";

export function loadSearchEngine(): SearchEngineId {
  try {
    const v = localStorage.getItem(ENGINE_STORAGE_KEY);
    if (v === "duckduckgo" || v === "brave" || v === "bing" || v === "google") return v;
  } catch { /* storage unavailable */ }
  return "duckduckgo";
}

let tabCounter = 0;
function newTab(url = START_PAGE_URL): Tab {
  return {
    id: ++tabCounter,
    history: [url],
    index: 0,
    input: url === START_PAGE_URL ? "" : url,
    reloadKey: 0,
    title: "",
    srcUrl: url,
  };
}

/** Turn whatever the user typed into a real URL (or a search via the chosen engine). */
/** Hostname of an http(s) URL, or null for anything else (start page, about:, …). */
function hostOf(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.hostname : null;
  } catch {
    return null;
  }
}

export function normalizeInput(raw: string, engine: SearchEngineId = "duckduckgo"): string {
  const input = raw.trim();
  if (!input) return START_PAGE_URL;
  if (/^https?:\/\//i.test(input)) return input;
  // Looks like a domain / URL: has a dot, no spaces, plausible TLD.
  if (!/\s/.test(input) && /^[^\s]+\.[a-z]{2,}([/?#].*)?$/i.test(input)) {
    return `https://${input}`;
  }
  // Otherwise treat it as a search query with the selected engine.
  // Default is DuckDuckGo (HTML): Google Search throws a reCAPTCHA wall when
  // reached through the proxy's datacenter IPs, DDG does not.
  const eng = SEARCH_ENGINES.find((e) => e.id === engine) ?? SEARCH_ENGINES[0];
  return eng.buildUrl(input);
}

export default function BrowserApp() {
  // Phone layout: single-row toolbar (back / forward / reload / URL /
  // menu); everything else moves into the ⋯ menu (mobile-Chrome style).
  const phone = usePhoneLayout();
  const [tabs, setTabs] = useState<Tab[]>(() => [newTab(loadHomepage() || START_PAGE_URL)]);
  const [activeTabId, setActiveTabId] = useState<number>(tabs[0].id);
  const [proxyState, setProxyState] = useState<"starting" | "ready" | "error">("starting");
  const [proxyError, setProxyError] = useState<string>("");
  const [engine, setEngine] = useState<SearchEngineId>(() => loadSearchEngine());
  const [transport, setTransportState] = useState<TransportEngine>(() => getTransportEngine());
  const [wispEndpoint, setWispEndpoint] = useState<WispEndpoint>(() => getActiveWispEndpoint());
  useEffect(() => onWispEndpointChange(setWispEndpoint), []);
  const [switchingTransport, setSwitchingTransport] = useState(false);
  const [transportMsg, setTransportMsg] = useState<string>("");
  const [startQuery, setStartQuery] = useState("");
  const [dlOpen, setDlOpen] = useState(false);
  const [dlUrl, setDlUrl] = useState("");
  const [dlStatus, setDlStatus] = useState<DownloadStatus>({ kind: "idle" });
  const [dlHistory, setDlHistory] = useState<DownloadRecord[]>([]);
  /** Name of the shared save folder (from IndexedDB), null when unset. */
  const [dlDirName, setDlDirName] = useState<string | null>(null);
  const [dlDirWritable, setDlDirWritable] = useState(false);
  /**
   * True when the active tab's document has been stuck in "loading" for
   * over 45 s. Proxied pages can stall indefinitely when a subresource
   * request never completes inside the transport (the service worker now
   * errors such requests out, but belt-and-braces: surface it in the UI
   * with a way out instead of leaving a silent white page).
   */
  const [loadStuck, setLoadStuck] = useState(false);
  // True while the active tab shows a UV error page and the automatic
  // recovery sequence (heal → engine fallback) is exhausted. Without
  // this the dead transport leaves Ultraviolet's raw error page on
  // screen forever ("there are no bare clients") with no way forward
  // but a manual reload the user has no reason to try.
  const [transportStuck, setTransportStuck] = useState(false);
  const forceReconnectAttemptsRef = useRef(0);
  const loadSinceRef = useRef(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const dlCounter = useRef(0);

  /** Re-read the shared download folder from IndexedDB (set by the File Manager or the picker below). */
  const refreshDlDir = useCallback(async () => {
    if (!fsAccessSupported) return;
    const dir = await loadDownloadDirHandle();
    setDlDirName(dir ? dir.name : null);
    setDlDirWritable(dir ? await ensureDirWritePermission(dir, false) : false);
  }, []);

  useEffect(() => {
    void refreshDlDir();
  }, [refreshDlDir]);

  /** "Choose save folder" — picker runs in this click's user gesture, then the handle is shared via IndexedDB. */
  const chooseDlDir = async () => {
    try {
      const dir = await pickAndSaveDownloadDir();
      setDlDirName(dir.name);
      setDlDirWritable(await ensureDirWritePermission(dir, false));
      setDlStatus({ kind: "idle" });
    } catch {
      // Picker cancelled — leave the previous state untouched.
    }
  };

  const changeEngine = (id: SearchEngineId) => {
    setEngine(id);
    try { localStorage.setItem(ENGINE_STORAGE_KEY, id); } catch { /* ignore */ }
  };
  const inputRef = useRef<HTMLInputElement>(null);

  /** Bumped on every (re)start so the "starting" watchdog gets a fresh window per attempt. */
  const [startEpoch, setStartEpoch] = useState(0);

  const startProxy = useCallback(() => {
    setProxyState("starting");
    setStartEpoch((n) => n + 1);
    initProxy()
      .then(() => setProxyState("ready"))
      .catch((err: unknown) => {
        setProxyState("error");
        setProxyError(err instanceof Error ? err.message : String(err));
      });
  }, []);

  useEffect(() => {
    startProxy();
  }, [startProxy]);

  const retryProxy = useCallback(() => {
    resetProxyInit();
    startProxy();
  }, [startProxy]);

  /** Last time the transport was re-applied for healing (ms epoch). */
  const healRef = useRef(0);
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  /** Mirrors for use inside interval/timeout callbacks. */
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const transportRef = useRef(transport);
  transportRef.current = transport;
  const proxyReadyRef = useRef(false);
  proxyReadyRef.current = proxyState === "ready";

  /**
   * Per-navigation recovery state for the heal → engine-fallback
   * sequence, keyed by `${tabId}|${url}`:
   *  1. heal: rebuild the transport (fresh engine session) and retry
   *     the SAME engine — fixes dropped Wisp sockets and libcurl.js
   *     sessions that degrade after a hung/aborted request starts
   *     failing every subsequent request.
   *  2. fallback: if the page still fails right after a heal, switch
   *     to the OTHER engine and retry; on success the host is
   *     remembered (lib/proxy.ts) so it opens on that engine directly
   *     next time.
   */
  interface NavRecovery {
    healedAt: number;
    fallbackTried: boolean;
    /** The error carried a transport-death signature (see TRANSPORT_DEATH_RE). */
    portDeath?: boolean;
  }
  const navRecoveryRef = useRef<Map<string, NavRecovery>>(new Map());
  /** Serializes automatic engine switches (domain memory / fallback). */
  const autoSwitchRef = useRef(false);
  /** Latest handleLoadStuck, called from the loading watchdog interval. */
  const stuckRecoveryRef = useRef<() => boolean>(() => false);

  // Epoxy does not reconnect a dropped Wisp WebSocket: after the tab has
  // been backgrounded (mobile browsers freeze/suspend aggressively, and the
  // box on the other end suspends too), the registered transport is a dead
  // shell and fetches fail with "MuxTaskEnded". Re-apply the transport when
  // the OS window becomes visible again, throttled to once per 30s.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - healRef.current < 30000) return;
      healRef.current = now;
      void refreshTransport().catch(() => {
        /* a later navigation's error-page heal will retry */
      });
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  /**
   * "starting" watchdog. If proxy init neither resolves nor rejects
   * (a service-worker / mux-worker state the internal timeouts did not
   * anticipate), the toolbar used to sit in "starting" forever with the
   * engine select disabled and no way out — the silent half of the
   * 2026-11-25 incident. Retry once automatically per session; if the
   * second attempt also stalls, surface the error state, whose Retry
   * button is the visible way out.
   */
  const startWatchdogRef = useRef(0);
  useEffect(() => {
    if (proxyState !== "starting") return;
    const timer = window.setTimeout(() => {
      if (startWatchdogRef.current < 1) {
        startWatchdogRef.current += 1;
        retryProxy();
      } else {
        setProxyError(
          "プロキシの起動がタイムアウトしました。「再試行」でもう一度試してください。",
        );
        setProxyState("error");
      }
    }, 60000);
    return () => window.clearTimeout(timer);
  }, [proxyState, startEpoch, retryProxy]);

  /**
   * Engine-switch latch watchdog. changeTransport / switchAppliedEngine
   * hold `switchingTransport` while the transport is re-applied; the
   * apply is timeout-bounded in lib/proxy.ts, but as a last resort a
   * switch that still has not finished after 150 s releases the latch
   * and says so, instead of leaving the select disabled in silence.
   */
  useEffect(() => {
    if (!switchingTransport) return;
    const timer = window.setTimeout(() => {
      setSwitchingTransport(false);
      setTransportMsg(
        "⚠️ エンジン切替がタイムアウトしました。もう一度お試しください。",
      );
    }, 150000);
    return () => window.clearTimeout(timer);
  }, [switchingTransport]);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const currentUrl = activeTab ? activeTab.history[activeTab.index] : "";

  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() => loadBookmarks());
  const currentBookmarked = !!currentUrl && bookmarks.some((b) => b.url === currentUrl);

  /** Star button: add the current page, or remove it when already bookmarked. */
  const toggleBookmark = () => {
    if (!currentUrl || currentUrl === START_PAGE_URL) return;
    setBookmarks((list) => {
      const next = list.some((b) => b.url === currentUrl)
        ? list.filter((b) => b.url !== currentUrl)
        : [
            ...list,
            {
              title: activeTab?.title || currentUrl.replace(/^https?:\/\//, ""),
              url: currentUrl,
            },
          ];
      saveBookmarks(next);
      return next;
    });
  };

  const removeBookmark = (url: string) => {
    setBookmarks((list) => {
      const next = list.filter((b) => b.url !== url);
      saveBookmarks(next);
      return next;
    });
  };

  /* ---------------- browser extras (history / find / zoom / view / reader) ---------------- */

  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>(() => loadHistoryEntries());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tabMenuId, setTabMenuId] = useState<number | null>(null);
  const [homepage, setHomepage] = useState<string>(() => loadHomepage());
  const [homepageDraft, setHomepageDraft] = useState("");
  const [zoom, setZoom] = useState<number>(() => loadZoom());
  const [viewMode, setViewMode] = useState<ViewMode>(() => loadViewMode());
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findMsg, setFindMsg] = useState("");
  const [reader, setReader] = useState<{ title: string; text: string } | null>(null);
  const [shotMsg, setShotMsg] = useState("");

  const changeZoom = (next: number) => {
    const clamped = Math.min(2, Math.max(0.5, Math.round(next * 10) / 10));
    setZoom(clamped);
    try { localStorage.setItem(ZOOM_STORAGE_KEY, String(clamped)); } catch { /* ignore */ }
  };

  const changeViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    try { localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode); } catch { /* ignore */ }
  };

  const applyHomepage = (raw: string) => {
    const value = raw.trim();
    const url = value ? normalizeInput(value, engine) : "";
    setHomepage(url);
    setHomepageDraft("");
    try {
      if (url) localStorage.setItem(HOMEPAGE_STORAGE_KEY, url);
      else localStorage.removeItem(HOMEPAGE_STORAGE_KEY);
    } catch { /* ignore */ }
  };

  const goHome = () => {
    if (homepage) navigate(homepage);
    else {
      expectingRef.current.add(activeTabId);
      updateTab(activeTabId, (t) => ({
        ...t,
        history: [...t.history.slice(0, t.index + 1), START_PAGE_URL],
        index: t.index + 1,
        input: "",
        title: "",
        srcUrl: START_PAGE_URL,
      }));
    }
  };

  // Record settled navigations into the global history. Private tabs are
  // excluded; consecutive duplicates only refresh the title.
  const activeTabPrivate = activeTab?.private ?? false;
  const activeTabTitle = activeTab?.title ?? "";
  useEffect(() => {
    if (!currentUrl || currentUrl === START_PAGE_URL || activeTabPrivate) return;
    if (!/^https?:\/\//.test(currentUrl)) return;
    setHistoryEntries((list) => {
      let next: HistoryEntry[];
      if (list[0]?.url === currentUrl) {
        if (!activeTabTitle || list[0].title === activeTabTitle) return list;
        next = [{ ...list[0], title: activeTabTitle }, ...list.slice(1)];
      } else {
        next = [
          { url: currentUrl, title: activeTabTitle || currentUrl, time: Date.now() },
          ...list,
        ].slice(0, HISTORY_LIMIT);
      }
      saveHistoryEntries(next);
      return next;
    });
  }, [currentUrl, activeTabTitle, activeTabPrivate]);

  const clearHistory = () => {
    setHistoryEntries([]);
    saveHistoryEntries([]);
  };

  /** Find in the proxied page via the iframe window's native find(). */
  const runFind = (backwards: boolean) => {
    const q = findQuery.trim();
    if (!q) return;
    const win = iframeRef.current?.contentWindow as
      | (Window & { find?: (...args: unknown[]) => boolean })
      | null
      | undefined;
    if (!win?.find) {
      setFindMsg("このページでは検索できません");
      return;
    }
    try {
      const found = win.find(q, false, backwards, true, false, true, false);
      setFindMsg(found ? "" : "見つかりませんでした");
    } catch {
      setFindMsg("このページでは検索できません");
    }
  };

  /**
   * Reader mode: strip the proxied document down to its main text.
   * Heuristic only — prefer <article>/<main>, drop chrome elements
   * (nav/header/footer/aside/forms/scripts), then take innerText.
   */
  const openReader = () => {
    setMenuOpen(false);
    const doc = iframeRef.current?.contentDocument;
    if (!doc?.body) {
      setReader({ title: activeTab?.title || "リーダーモード", text: "ページを読み取れませんでした。" });
      return;
    }
    try {
      const root = (doc.querySelector("article") ?? doc.querySelector("main") ?? doc.body).cloneNode(true) as HTMLElement;
      root
        .querySelectorAll("script, style, nav, header, footer, aside, form, button, svg, img, iframe, noscript")
        .forEach((el) => el.remove());
      const text = (root.innerText ?? "").replace(/\n{3,}/g, "\n\n").trim();
      setReader({
        title: doc.title || activeTab?.title || "リーダーモード",
        text: text || "本文を抽出できませんでした。",
      });
    } catch {
      setReader({ title: activeTab?.title || "リーダーモード", text: "ページを読み取れませんでした。" });
    }
  };

  /**
   * Screenshot the proxied page by serializing its document into an SVG
   * foreignObject and rasterizing to PNG. Same-origin (UV) documents are
   * readable, but images loaded from external URLs often do NOT render
   * inside an SVG image — the UI note says so.
   */
  const captureScreenshot = async () => {
    setMenuOpen(false);
    // Same gesture-freshness concern as downloads: the render below is
    // async, so secure the save-folder permission up front.
    void prepareDownloadDirPermission();
    const doc = iframeRef.current?.contentDocument;
    if (!doc?.documentElement) {
      setShotMsg("⚠️ スクリーンショットを撮れませんでした");
      return;
    }
    try {
      const w = Math.max(doc.documentElement.scrollWidth, 320);
      const h = Math.min(Math.max(doc.documentElement.scrollHeight, 240), 16384);
      const clone = doc.documentElement.cloneNode(true) as HTMLElement;
      clone.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
      clone.setAttribute("width", String(w));
      clone.setAttribute("height", String(h));
      const html = new XMLSerializer().serializeToString(clone);
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
        `<foreignObject width="100%" height="100%">${html}</foreignObject></svg>`;
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("render failed"));
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      });
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
      if (!blob) throw new Error("toBlob failed");
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const outcome = await saveDownloadedBlob(blob, `screenshot-${stamp}.png`, {
        requestPermission: true,
      });
      setShotMsg(`📸 スクリーンショットを保存しました → ${destLabel(outcome)}（外部画像は写らない場合があります）`);
    } catch {
      setShotMsg("⚠️ スクリーンショットを撮れませんでした");
    }
  };

  const updateTab = useCallback((id: number, fn: (t: Tab) => Tab) => {
    setTabs((ts) => ts.map((t) => (t.id === id ? fn(t) : t)));
  }, []);

  /**
   * Tabs whose next iframe load was commanded by us (address bar, back /
   * forward, reload, tab switch). For those loads, a URL that differs from
   * the history entry (e.g. a redirect) REPLACES the entry; loads we did
   * not command are in-page navigations and PUSH a new entry.
   */
  const expectingRef = useRef<Set<number>>(new Set());
  /** True while the user is editing the address bar (sync must not clobber). */
  const inputFocusedRef = useRef(false);

  /**
   * Switch the APPLIED engine without changing the user's persisted
   * global preference (lib/proxy.ts applyTransportEngine). Used by the
   * per-domain memory and the automatic fallback. Optionally reloads a
   * tab so it retries on the new engine. Returns false (and restores
   * the previous engine) when the new engine fails to start.
   */
  const switchAppliedEngine = useCallback(
    async (next: TransportEngine, reloadTabId?: number): Promise<boolean> => {
      const prev = transportRef.current;
      if (next === prev) {
        if (reloadTabId != null) {
          expectingRef.current.add(reloadTabId);
          updateTab(reloadTabId, (t) => ({ ...t, reloadKey: t.reloadKey + 1 }));
        }
        return true;
      }
      if (autoSwitchRef.current) return false;
      autoSwitchRef.current = true;
      setSwitchingTransport(true);
      try {
        await applyTransportEngine(next);
        setTransportState(next);
        if (reloadTabId != null) {
          expectingRef.current.add(reloadTabId);
          updateTab(reloadTabId, (t) => ({ ...t, reloadKey: t.reloadKey + 1 }));
        }
        return true;
      } catch {
        try {
          await applyTransportEngine(prev);
        } catch {
          /* the status line / next navigation will surface the failure */
        }
        return false;
      } finally {
        autoSwitchRef.current = false;
        setSwitchingTransport(false);
      }
    },
    [updateTab],
  );

  /**
   * Advance the recovery sequence for one navigation (see
   * navRecoveryRef): heal first, engine fallback second. Returns true
   * when an action was taken and the tab is being retried; false when
   * the sequence is exhausted or an action is already in flight.
   */
  const advanceRecovery = useCallback(
    (tabId: number, url: string, portDeath = false): boolean => {
      const key = `${tabId}|${url}`;
      const now = Date.now();
      const rec = navRecoveryRef.current.get(key) ?? {
        healedAt: 0,
        fallbackTried: false,
      };
      if (portDeath) rec.portDeath = true;
      // No time-based re-entry guard is needed: each step flips state
      // (healedAt / fallbackTried), so consecutive error loads walk the
      // sequence forward exactly once per step and then stop.
      if (!rec.healedAt || now - rec.healedAt > 60000) {
        rec.healedAt = now;
        navRecoveryRef.current.set(key, rec);
        healRef.current = now;
        void refreshTransport()
          .then(() => {
            expectingRef.current.add(tabId);
            updateTab(tabId, (t) => ({ ...t, reloadKey: t.reloadKey + 1 }));
          })
          .catch(() => {
            /* stay on the error page; the user can reload manually */
          });
        return true;
      }
      if (rec.portDeath) {
        // Transport-death signature: the mux worker / MessagePort
        // supply itself is broken, so switching engines (same worker,
        // same ports) is pointless. Escalate to ONE guarded full-page
        // reload, which rebuilds the dedicated worker, the SW port
        // responder and the transport from the current deployment —
        // and re-checks the service worker on the way. If even that
        // already happened within the guard window, report exhaustion
        // so the manual recovery banner takes over.
        navRecoveryRef.current.set(key, rec);
        if (!tryGuardedPortDeathReload()) return false;
        setTransportMsg("🔌 接続基盤が壊れているため、Web OS を再読み込みして復旧します…");
        resetServiceWorkerAndReload();
        return true;
      }
      if (!rec.fallbackTried) {
        rec.fallbackTried = true;
        navRecoveryRef.current.set(key, rec);
        const other: TransportEngine = transportRef.current === "libcurl" ? "epoxy" : "libcurl";
        setTransportMsg(
          `🔁 このページは ${other === "libcurl" ? "Libcurl" : "Epoxy"} に切り替えて再試行しています…`,
        );
        void switchAppliedEngine(other, tabId);
        return true;
      }
      // Final step for every episode: ONE guarded last-resort reload
      // that also drops the SW registration. This covers wedges that
      // never render a readable error page — a load that hangs forever
      // on a dead SW port reaches this step via the stuck-load
      // watchdog (handleLoadStuck) instead of sitting there silently.
      navRecoveryRef.current.set(key, rec);
      if (!tryGuardedPortDeathReload()) return false;
      setTransportMsg("🔌 復旧のため Web OS を再読み込みします…");
      resetServiceWorkerAndReload();
      return true;
    },
    [updateTab, switchAppliedEngine],
  );

  /**
   * Run `act` (a tab-state change that starts a load of `url`) after
   * aligning the applied engine with the per-domain memory for url's
   * host, when a memory exists. Without a memory the action runs
   * immediately on the current engine.
   */
  const alignEngineThen = useCallback(
    (url: string, act: () => void) => {
      const host = hostOf(url);
      const remembered = host ? getRememberedEngine(host) : null;
      if (remembered && remembered !== transportRef.current && proxyReadyRef.current) {
        void switchAppliedEngine(remembered).then(act, act);
      } else {
        act();
      }
    },
    [switchAppliedEngine],
  );

  const navigate = useCallback(
    (raw: string) => {
      const url = normalizeInput(raw, engine);
      alignEngineThen(url, () => {
        expectingRef.current.add(activeTabId);
        updateTab(activeTabId, (t) => ({
          ...t,
          history: [...t.history.slice(0, t.index + 1), url],
          index: t.index + 1,
          input: url,
          title: "",
          srcUrl: url,
        }));
      });
    },
    [activeTabId, updateTab, engine, alignEngineThen],
  );

  const goBack = () => {
    const target = activeTab && activeTab.index > 0 ? activeTab.history[activeTab.index - 1] : null;
    if (!target) return;
    alignEngineThen(target, () => {
      expectingRef.current.add(activeTabId);
      updateTab(activeTabId, (t) =>
        t.index > 0
          ? { ...t, index: t.index - 1, input: t.history[t.index - 1], srcUrl: t.history[t.index - 1] }
          : t,
      );
    });
  };
  const goForward = () => {
    const target =
      activeTab && activeTab.index < activeTab.history.length - 1
        ? activeTab.history[activeTab.index + 1]
        : null;
    if (!target) return;
    alignEngineThen(target, () => {
      expectingRef.current.add(activeTabId);
      updateTab(activeTabId, (t) =>
        t.index < t.history.length - 1
          ? {
              ...t,
              index: t.index + 1,
              input: t.history[t.index + 1],
              srcUrl: t.history[t.index + 1],
            }
          : t,
      );
    });
  };
  const reload = () => {
    expectingRef.current.add(activeTabId);
    updateTab(activeTabId, (t) => ({ ...t, reloadKey: t.reloadKey + 1 }));
  };

  /**
   * MANUAL proxy engine switch (the toolbar select). libcurl's real
   * curl HTTP/2 stack can open YouTube, which epoxy's hyper stack
   * cannot, so libcurl is the default; the manual choice persists in
   * localStorage (lib/proxy.ts) as the global preference and the
   * transport is re-applied through the same mechanism as the
   * MuxTaskEnded self-heal. On failure we fall back to the previous
   * engine rather than leaving a dead transport. Automatic per-domain
   * switching (switchAppliedEngine) does NOT touch this preference.
   */
  const changeTransport = async (next: TransportEngine) => {
    if (next === transport || switchingTransport) return;
    const prev = transport;
    setSwitchingTransport(true);
    setTransportMsg("");
    try {
      await setTransportEngine(next);
      setTransportState(next);
      if (currentUrl && currentUrl !== START_PAGE_URL) reload();
    } catch {
      try {
        await setTransportEngine(prev);
      } catch {
        /* the status line / next navigation will surface the failure */
      }
      setTransportState(prev);
      setTransportMsg(
        next === "libcurl"
          ? "⚠️ Libcurl エンジンの起動に失敗したため、Epoxy に戻しました。"
          : "⚠️ Epoxy エンジンの起動に失敗したため、Libcurl に戻しました。",
      );
    } finally {
      setSwitchingTransport(false);
    }
  };

  /**
   * Sync tab state from the iframe's actual location. The iframe is
   * same-origin (UV serves it from our own /service/ prefix), so we can
   * read its location and title directly — this is how link clicks,
   * redirects and in-page history navigations become visible to the
   * address bar, the tab title and the back/forward buttons.
   *
   * mode "replace": the load was commanded by us — a differing URL is a
   *   redirect target and replaces the current history entry.
   * mode "push": in-page navigation — append a new history entry
   *   (truncating the forward stack), like a real browser.
   */
  const syncFromIframe = useCallback((mode: "push" | "replace") => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    let href: string | null = null;
    let title = "";
    try {
      href = iframe.contentWindow?.location.href ?? null;
      title = iframe.contentDocument?.title ?? "";
    } catch {
      return; // not readable (shouldn't happen for UV pages)
    }
    if (!href) return;
    const real = unproxiedUrl(href);
    if (!real) return;
    const tabId = activeTabIdRef.current;
    setTabs((ts) =>
      ts.map((t) => {
        if (t.id !== tabId) return t;
        let next = t;
        if (title && title !== t.title) next = { ...next, title };
        if (real === t.history[t.index]) {
          // Same URL — only the address bar text may need healing (e.g.
          // after a reload), and only when the user isn't typing in it.
          if (!inputFocusedRef.current && next.input !== real && real !== START_PAGE_URL) {
            next = { ...next, input: real };
          }
          return next;
        }
        if (mode === "replace") {
          const history = [...t.history];
          history[t.index] = real;
          next = { ...next, history };
        } else {
          const history = [...t.history.slice(0, t.index + 1), real];
          next = { ...next, history, index: history.length - 1 };
        }
        if (!inputFocusedRef.current) next = { ...next, input: real };
        return next;
      }),
    );
  }, []);

  // In-page SPA navigations (history.pushState inside the proxied page)
  // fire neither iframe load nor popstate in the parent — poll for them.
  useEffect(() => {
    if (proxyState !== "ready") return;
    const timer = setInterval(() => {
      if (expectingRef.current.has(activeTabIdRef.current)) return;
      syncFromIframe("push");
    }, 1200);
    return () => clearInterval(timer);
  }, [proxyState, syncFromIframe]);

  /**
   * Watchdog recovery for a load stuck in "loading" for over 45 s. A
   * page that already shows real content is usable — leave it alone and
   * let the banner offer a manual reload. An EMPTY stuck page runs the
   * same heal → engine-fallback sequence as the UV error page.
   * Returns true when a recovery action was taken (the reload it
   * triggers resets the watchdog clock via the reloadKey effect).
   */
  const handleLoadStuck = useCallback((): boolean => {
    const tabId = activeTabIdRef.current;
    const tab = tabsRef.current.find((t) => t.id === tabId);
    const url = tab?.history[tab.index];
    if (!url || !/^https?:\/\//.test(url)) return false;
    let textLen = 0;
    let title = "";
    try {
      const doc = iframeRef.current?.contentDocument;
      textLen = doc?.body?.innerText.length ?? 0;
      title = doc?.title ?? "";
    } catch {
      /* unreadable — treat as empty */
    }
    if (textLen > 50 || title) return false;
    return advanceRecovery(tabId, url);
  }, [advanceRecovery]);
  stuckRecoveryRef.current = handleLoadStuck;

  /**
   * Error-page rescan. UV error page detection normally runs on the
   * iframe load event, but once the recovery sequence is exhausted no
   * further load events arrive — the error page just sits there (the
   * "there are no bare clients" dead end seen on long-lived tabs).
   * Re-scan the active tab every 20 s while it shows an error page:
   * the heal step re-arms after 60 s, so the tab keeps retrying and
   * recovers on its own once the transport is back; while the
   * sequence is exhausted the transportStuck banner offers a manual
   * reconnect (and, on a second attempt, a full Web OS reload, which
   * also rebuilds the service worker's mux port supply).
   */
  const rescanForUvError = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    let doc: Document | null = null;
    try {
      doc = iframe.contentDocument;
    } catch {
      doc = null;
    }
    if (!doc) return;
    let isError = false;
    let portDeath = false;
    try {
      const text = doc.body?.innerText ?? "";
      portDeath = TRANSPORT_DEATH_RE.test(text);
      isError =
        doc.title === "Error" || text.includes("Error processing your request") || portDeath;
    } catch {
      return;
    }
    if (!isError) {
      setTransportStuck(false);
      forceReconnectAttemptsRef.current = 0;
      return;
    }
    const tabId = activeTabIdRef.current;
    const tab = tabsRef.current.find((t) => t.id === tabId);
    const url = tab?.history[tab.index];
    if (!url || !/^https?:\/\//.test(url)) return;
    setTransportStuck(!advanceRecovery(tabId, url, portDeath));
  }, [advanceRecovery]);

  useEffect(() => {
    if (proxyState !== "ready") return;
    const timer = setInterval(rescanForUvError, 20000);
    const onVisible = () => {
      if (!document.hidden) rescanForUvError();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [proxyState, rescanForUvError]);

  /** Manual reconnect from the transport-stuck banner. */
  const forceReconnect = useCallback(() => {
    forceReconnectAttemptsRef.current += 1;
    if (forceReconnectAttemptsRef.current >= 2) {
      // A tab-level heal already failed once: reload the whole OS and
      // drop the SW registration, so the mux worker, the SW port
      // supply and the transport are all rebuilt from scratch.
      resetServiceWorkerAndReload();
      return;
    }
    const tabId = activeTabIdRef.current;
    const tab = tabsRef.current.find((t) => t.id === tabId);
    const url = tab?.history[tab.index];
    if (url) navRecoveryRef.current.delete(`${tabId}|${url}`);
    setTransportMsg("🔌 transport を再接続しています…");
    void refreshTransport()
      .then(() => {
        expectingRef.current.add(tabId);
        updateTab(tabId, (t) => ({ ...t, reloadKey: t.reloadKey + 1 }));
      })
      .catch(() => {
        setTransportMsg("⚠️ 再接続できませんでした。もう一度押すと Web OS を再読み込みします。");
      });
  }, [updateTab]);

  // Loading watchdog: a new commanded load starts the clock; the poll
  // below flags the tab as stuck when its document is still "loading"
  // after 45 s (a stalled proxied request can otherwise sit on a white
  // page forever with no feedback at all). Before flagging, the stuck
  // handler gets a chance to heal / fall back to the other engine.
  const activeSrcUrl = activeTab?.srcUrl;
  const activeReloadKey = activeTab?.reloadKey;
  useEffect(() => {
    loadSinceRef.current = Date.now();
    setLoadStuck(false);
  }, [activeTabId, activeSrcUrl, activeReloadKey]);
  useEffect(() => {
    if (proxyState !== "ready") return;
    const timer = setInterval(() => {
      const iframe = iframeRef.current;
      if (!iframe) return;
      let readyState: string | null = null;
      try {
        readyState = iframe.contentDocument?.readyState ?? null;
      } catch {
        readyState = null;
      }
      if (readyState === "complete" || readyState === "interactive") {
        setLoadStuck(false);
        loadSinceRef.current = Date.now();
      } else if (readyState === "loading" && Date.now() - loadSinceRef.current > 45000) {
        if (!stuckRecoveryRef.current()) setLoadStuck(true);
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [proxyState]);

  /** Give up on a stuck load: return the active tab to the start page. */
  const stopLoading = useCallback(() => {
    setLoadStuck(false);
    loadSinceRef.current = Date.now();
    expectingRef.current.add(activeTabIdRef.current);
    updateTab(activeTabIdRef.current, (t) => ({
      ...t,
      history: [...t.history.slice(0, t.index + 1), START_PAGE_URL],
      index: t.index + 1,
      input: "",
      title: "",
      srcUrl: START_PAGE_URL,
    }));
  }, [updateTab]);

  /**
   * Download a file through the proxy: fetch it as a Blob via the Bare-Mux
   * transport (fallback: service worker), then save it into the shared
   * folder picked in the File Manager (IndexedDB-persisted directory
   * handle, written via the File System Access API). When no folder is
   * configured or permission can't be obtained, fall back to a normal
   * <a download> save and say so in the panel/history.
   */
  const startDownload = useCallback(async (raw: string) => {
    let target = raw.trim();
    if (!target) return;
    if (!/^https?:\/\//i.test(target)) target = `https://${target}`;
    setDlOpen(true);
    setDlStatus({ kind: "working", url: target, loaded: 0, total: null });
    // Secure the save-folder permission while this click's transient
    // activation lasts — the fetch below can take minutes, and by save
    // time the gesture would be gone (see prepareDownloadDirPermission).
    await prepareDownloadDirPermission();
    try {
      const dl = await fetchProxiedBlob(target, (loaded, total) =>
        setDlStatus({ kind: "working", url: target, loaded, total }),
      );
      // requestPermission=true: when invoked from a click this runs inside
      // a user gesture, so a "prompt" permission can be granted in place.
      const outcome = await saveDownloadedBlob(dl.blob, dl.filename, {
        requestPermission: true,
      });
      const dest = destLabel(outcome);
      setDlStatus({ kind: "done", filename: dl.filename, size: dl.blob.size, dest });
      setDlHistory((h) => [
        {
          id: ++dlCounter.current,
          filename: dl.filename,
          size: dl.blob.size,
          time: new Date().toLocaleTimeString(),
          url: dl.finalUrl,
          dest,
          status: "done" as const,
        },
        ...h,
      ]);
      void refreshDlDir();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setDlStatus({ kind: "error", message });
      setDlHistory((h) => [
        {
          id: ++dlCounter.current,
          filename: target.split("/").pop() || target,
          size: 0,
          time: new Date().toLocaleTimeString(),
          url: target,
          dest: "",
          status: "error" as const,
          error: message,
        },
        ...h,
      ]);
    }
  }, [refreshDlDir]);

  const toggleDownloadPanel = () => {
    setDlOpen((open) => {
      if (!open) {
        if (currentUrl && currentUrl !== START_PAGE_URL) setDlUrl(currentUrl);
        void refreshDlDir();
      }
      return !open;
    });
  };

  /**
   * Intercept file links inside the proxied page. The iframe is same-origin
   * (it serves /service/… from our own origin), so we can listen on its
   * document: clicks on <a download> or on links whose path ends in a file
   * extension are turned into Blob downloads instead of navigations.
   */
  const hookIframeDownloads = useCallback((): boolean => {
    const iframe = iframeRef.current;
    if (!iframe) return false;
    let doc: Document | null = null;
    try {
      doc = iframe.contentDocument;
    } catch {
      doc = null; // cross-origin (shouldn't happen for UV pages) — button only
    }
    if (!doc) return false;
    // Recovery: Ultraviolet renders its error page (same-origin, readable)
    // when the transport fails — e.g. "there are no bare clients" after a
    // SharedWorker restart, "MuxTaskEnded" after the Wisp WebSocket
    // dropped, a libcurl.js session degraded by a hung request, or a site
    // that genuinely only works on the other engine (YouTube vs epoxy).
    // advanceRecovery runs heal (fresh transport, same engine) first and
    // the engine fallback second, so a transient failure does not pin the
    // host to the wrong engine in the per-domain memory.
    try {
      const text = doc.body?.innerText ?? "";
      if (
        doc.title === "Error" ||
        text.includes("Error processing your request") ||
        TRANSPORT_DEATH_RE.test(text)
      ) {
        const tabId = activeTabIdRef.current;
        const tab = tabsRef.current.find((t) => t.id === tabId);
        const url = tab?.history[tab.index];
        if (url && /^https?:\/\//.test(url)) {
          // advanceRecovery returns false once heal + fallback are
          // spent; surface the in-browser recovery banner instead of
          // leaving UV's error page as a dead end.
          setTransportStuck(!advanceRecovery(tabId, url, TRANSPORT_DEATH_RE.test(text)));
        }
        return true;
      }
    } catch {
      /* unreadable document — fall through to the download hook */
    }
    // A readable document that is not a UV error page: any transport
    // outage is over.
    setTransportStuck(false);
    forceReconnectAttemptsRef.current = 0;
    if ((doc as Document & { __webosDlHooked?: boolean }).__webosDlHooked) return false;
    (doc as Document & { __webosDlHooked?: boolean }).__webosDlHooked = true;
    doc.addEventListener(
      "click",
      (e) => {
        const anchor = (e.target as HTMLElement | null)?.closest?.("a");
        if (!anchor) return;
        const href = anchor.href;
        if (!href || href.startsWith("blob:") || href.startsWith("javascript:")) return;
        const real = unproxiedUrl(href) ?? href;
        if (anchor.hasAttribute("download") || isFileUrl(real)) {
          e.preventDefault();
          e.stopPropagation();
          void startDownload(real);
        }
      },
      true,
    );
    return false;
  }, [startDownload, advanceRecovery]);

  /**
   * A document load settled without a UV error page. When this
   * navigation went through recovery, or the host's remembered engine
   * disagrees with the engine that just demonstrably rendered the page,
   * update the per-domain memory to the applied engine and clear the
   * navigation's recovery state.
   */
  const noteNavSuccess = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    let href: string | null = null;
    let title = "";
    let textLen = 0;
    try {
      href = iframe.contentWindow?.location.href ?? null;
      const doc = iframe.contentDocument;
      title = doc?.title ?? "";
      textLen = doc?.body?.innerText.length ?? 0;
    } catch {
      return; // unreadable — no evidence either way
    }
    if (!href) return;
    const real = unproxiedUrl(href);
    if (!real) return;
    const host = hostOf(real);
    if (!host) return;
    if (!title && textLen === 0) return; // nothing rendered — not a success signal
    const tabId = activeTabIdRef.current;
    const tab = tabsRef.current.find((t) => t.id === tabId);
    const navUrl = tab?.history[tab.index];
    const key = navUrl ? `${tabId}|${navUrl}` : null;
    const rec = key ? navRecoveryRef.current.get(key) : undefined;
    const remembered = getRememberedEngine(host);
    if (rec || (remembered && remembered !== transportRef.current)) {
      rememberEngineForHost(host, transportRef.current);
    }
    if (rec && key) {
      navRecoveryRef.current.delete(key);
      setTransportMsg("");
    }
  }, []);

  /** Iframe load: download hook + URL/title sync + in-page nav listeners. */
  const handleIframeLoad = useCallback(() => {
    const isErrorPage = hookIframeDownloads();
    if (!isErrorPage) noteNavSuccess();
    const tabId = activeTabIdRef.current;
    const wasCommanded = expectingRef.current.has(tabId);
    if (wasCommanded) expectingRef.current.delete(tabId);
    syncFromIframe(wasCommanded ? "replace" : "push");
    // Same-document navigations inside the page (its own back/forward,
    // hash changes) don't reload the document — hear them on the iframe
    // window itself (same-origin, so listeners are allowed).
    try {
      const win = iframeRef.current?.contentWindow as
        | (Window & { __webosSyncHooked?: boolean })
        | null;
      if (win && !win.__webosSyncHooked) {
        win.__webosSyncHooked = true;
        const onNav = () => syncFromIframe("push");
        win.addEventListener("popstate", onNav);
        win.addEventListener("hashchange", onNav);
      }
    } catch {
      /* unreadable window — the polling sync still covers us */
    }
  }, [hookIframeDownloads, noteNavSuccess, syncFromIframe]);

  const switchTab = (id: number) => {
    // The single iframe remounts on tab switch, so the tab's page loads
    // again — align the applied engine with that tab's host memory first.
    const tab = tabsRef.current.find((t) => t.id === id);
    const url = tab?.history[tab.index];
    const act = () => {
      expectingRef.current.add(id);
      setActiveTabId(id);
    };
    if (url) alignEngineThen(url, act);
    else act();
  };
  const addTab = () => {
    const t = newTab(homepage || START_PAGE_URL);
    setTabs((ts) => [...ts, t]);
    switchTab(t.id);
  };
  const addPrivateTab = () => {
    const t = { ...newTab(START_PAGE_URL), private: true };
    setTabs((ts) => [...ts, t]);
    switchTab(t.id);
    setMenuOpen(false);
  };
  /** Duplicate: same history stack and position, inserted right after the source tab. */
  const duplicateTab = (id: number) => {
    const src = tabs.find((t) => t.id === id);
    if (!src) return;
    const copy: Tab = {
      ...src,
      id: ++tabCounter,
      history: [...src.history],
      reloadKey: src.reloadKey + 1,
    };
    setTabs((ts) => {
      const at = ts.findIndex((t) => t.id === id);
      return [...ts.slice(0, at + 1), copy, ...ts.slice(at + 1)];
    });
    switchTab(copy.id);
    setTabMenuId(null);
  };
  const togglePinTab = (id: number) => {
    updateTab(id, (t) => ({ ...t, pinned: !t.pinned }));
    setTabMenuId(null);
  };
  const closeTab = (id: number) => {
    const target = tabs.find((t) => t.id === id);
    if (target?.pinned) return; // pinned tabs must be unpinned first
    setTabs((ts) => {
      const next = ts.filter((t) => t.id !== id);
      if (next.length === 0) {
        const t = newTab(homepage || START_PAGE_URL);
        switchTab(t.id);
        return [t];
      }
      if (id === activeTabId) switchTab(next[next.length - 1].id);
      return next;
    });
  };

  return (
    <div className="flex h-full flex-col bg-slate-800">
      {/* tab strip */}
      <div className="flex items-end gap-1 bg-slate-900 px-2 pt-1.5">
        {tabs.map((t) => (
          <div key={t.id} className="relative">
            <button
              onClick={() => switchTab(t.id)}
              className={`group flex items-center gap-1.5 rounded-t-lg py-1.5 pl-3 pr-1.5 text-xs ${
                t.pinned ? "max-w-28" : "max-w-44"
              } ${
                t.id === activeTabId
                  ? "bg-slate-800 text-white"
                  : t.private
                    ? "bg-violet-900/60 text-violet-200 hover:bg-violet-900"
                    : "bg-slate-700/60 text-slate-300 hover:bg-slate-700"
              }`}
              title={t.history[t.index]}
            >
              {t.private && <span title="プライベートタブ">🕶</span>}
              {t.pinned && <span title="ピン留め中">📌</span>}
              <span className="truncate">
                {t.title || t.history[t.index].replace(/^https?:\/\//, "")}
              </span>
              <span
                className="rounded px-1 hover:bg-white/20"
                title="タブのメニュー"
                onClick={(e) => {
                  e.stopPropagation();
                  setTabMenuId((cur) => (cur === t.id ? null : t.id));
                }}
              >
                ▾
              </span>
              {!t.pinned && (
                <span
                  className="rounded px-1 hover:bg-white/20"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(t.id);
                  }}
                >
                  ✕
                </span>
              )}
            </button>
            {tabMenuId === t.id && (
              <div className="absolute left-0 top-full z-30 mt-0.5 w-40 overflow-hidden rounded-lg bg-slate-900 py-1 shadow-xl ring-1 ring-white/15">
                <button
                  className="block w-full px-3 py-1.5 text-left text-xs text-slate-200 hover:bg-white/10"
                  onClick={() => duplicateTab(t.id)}
                >
                  ⧉ タブを複製
                </button>
                <button
                  className="block w-full px-3 py-1.5 text-left text-xs text-slate-200 hover:bg-white/10"
                  onClick={() => togglePinTab(t.id)}
                >
                  {t.pinned ? "📌 ピン留めを解除" : "📌 ピン留めする"}
                </button>
                <button
                  className="block w-full px-3 py-1.5 text-left text-xs text-slate-200 hover:bg-white/10 disabled:opacity-40"
                  disabled={!!t.pinned}
                  onClick={() => {
                    setTabMenuId(null);
                    closeTab(t.id);
                  }}
                >
                  ✕ タブを閉じる{t.pinned ? "（ピン留め中は不可）" : ""}
                </button>
              </div>
            )}
          </div>
        ))}
        <button
          onClick={addTab}
          className="mb-0.5 rounded px-2 py-1 text-sm text-slate-300 hover:bg-white/10"
          title="New tab"
        >
          ＋
        </button>
        <button
          onClick={addPrivateTab}
          className="mb-0.5 rounded px-2 py-1 text-sm text-slate-300 hover:bg-white/10"
          title="プライベートタブを開く（履歴に残りません）"
        >
          🕶
        </button>
      </div>

      {/* toolbar */}
      <div className="flex items-center gap-1.5 bg-slate-800 px-2 py-2">
        <button
          onClick={goBack}
          disabled={!activeTab || activeTab.index === 0}
          className="rounded px-2 py-1 text-slate-200 hover:bg-white/10 disabled:opacity-30"
          title="Back"
        >
          ←
        </button>
        <button
          onClick={goForward}
          disabled={!activeTab || activeTab.index >= activeTab.history.length - 1}
          className="rounded px-2 py-1 text-slate-200 hover:bg-white/10 disabled:opacity-30"
          title="Forward"
        >
          →
        </button>
        <button
          onClick={reload}
          className="rounded px-2 py-1 text-slate-200 hover:bg-white/10"
          title="Reload"
        >
          ⟳
        </button>
        <form
          className="flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            navigate(activeTab?.input ?? "");
          }}
        >
          <input
            ref={inputRef}
            value={activeTab?.input ?? ""}
            onChange={(e) =>
              updateTab(activeTabId, (t) => ({ ...t, input: e.target.value }))
            }
            onFocus={(e) => {
              inputFocusedRef.current = true;
              e.target.select();
            }}
            onBlur={() => {
              inputFocusedRef.current = false;
            }}
            placeholder="Enter a URL or search…"
            className="w-full rounded-full bg-slate-900 px-4 py-1.5 text-sm text-white outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2"
          />
        </form>
        {!phone && (
        <select
          value={engine}
          onChange={(e) => changeEngine(e.target.value as SearchEngineId)}
          className="rounded-full bg-slate-900 px-2 py-1.5 text-xs text-white outline-none ring-sky-500 focus:ring-2"
          title={SEARCH_ENGINES.find((e) => e.id === engine)?.note ?? "Search engine"}
          aria-label="Search engine"
        >
          {SEARCH_ENGINES.map((e) => (
            <option key={e.id} value={e.id}>{e.label}</option>
          ))}
        </select>
        )}
        {!phone && (
        <select
          value={transport}
          onChange={(e) => void changeTransport(e.target.value as TransportEngine)}
          disabled={switchingTransport || proxyState !== "ready"}
          className="rounded-full bg-slate-900 px-2 py-1.5 text-xs text-white outline-none ring-sky-500 focus:ring-2 disabled:opacity-40"
          title="Proxy engine — 既定は Libcurl（YouTube 可）。開けないページでは自動で切替を試し、サイトごとに合うエンジンを記憶します"
          aria-label="Proxy engine"
        >
          <option value="epoxy">Epoxy</option>
          <option value="libcurl">Libcurl (YouTube可)</option>
        </select>
        )}
        {!phone && (
        <button
          onClick={toggleDownloadPanel}
          className={`rounded-full px-3 py-1.5 text-xs text-white ${
            dlOpen ? "bg-sky-600" : "bg-slate-900 hover:bg-slate-700"
          }`}
          title="Download a file through the proxy"
        >
          ⬇ Download
        </button>
        )}
        {!phone && (
        <button
          onClick={toggleBookmark}
          disabled={!currentUrl || currentUrl === START_PAGE_URL}
          className={`rounded-full px-2.5 py-1.5 text-sm leading-none ${
            currentBookmarked ? "text-amber-400" : "text-slate-300"
          } bg-slate-900 hover:bg-slate-700 disabled:opacity-30`}
          title={currentBookmarked ? "ブックマークを削除" : "このページをブックマーク"}
          aria-label={currentBookmarked ? "ブックマークを削除" : "このページをブックマーク"}
        >
          {currentBookmarked ? "★" : "☆"}
        </button>
        )}
        {!phone && (
        <button
          onClick={goHome}
          className="rounded-full bg-slate-900 px-2.5 py-1.5 text-sm leading-none text-slate-300 hover:bg-slate-700"
          title={homepage ? `ホームページ: ${homepage}` : "ホーム（新しいタブ）"}
          aria-label="ホーム"
        >
          🏠
        </button>
        )}
        {!phone && (
        <button
          onClick={() => { setHistoryOpen((o) => !o); setMenuOpen(false); }}
          className={`rounded-full px-2.5 py-1.5 text-sm leading-none text-slate-300 ${
            historyOpen ? "bg-sky-600" : "bg-slate-900 hover:bg-slate-700"
          }`}
          title="履歴"
          aria-label="履歴"
        >
          🕘
        </button>
        )}
        <button
          onClick={() => { setMenuOpen((o) => !o); setHistoryOpen(false); }}
          className={`rounded-full px-2.5 py-1.5 text-sm leading-none text-slate-300 ${
            menuOpen ? "bg-sky-600" : "bg-slate-900 hover:bg-slate-700"
          }`}
          title="ブラウザメニュー"
          aria-label="ブラウザメニュー"
        >
          ⋯
        </button>
      </div>
      {engine === "google" && (
        <div className="bg-slate-800 px-3 pb-1 text-[11px] text-amber-400">
          ⚠️ Google may show a CAPTCHA when used through the proxy.
        </div>
      )}

      {/* status line */}
      <div className="bg-slate-800 px-3 pb-1.5 text-[11px] text-slate-400">
        {proxyState === "starting" && "⏳ Starting proxy (service worker + Wisp transport)…"}
        {proxyState === "ready" && (
          <>
            ✅ Proxy ready · Engine: {transport === "libcurl" ? "Libcurl" : "Epoxy"} · Wisp: {getWispUrl()}
            {switchingTransport && " · ⏳ エンジン切替中…"}
            {transportMsg && <span className="text-amber-400"> {transportMsg}</span>}
            {WISP_ONLY === "cloudflare" ? (
              <span className="mt-0.5 block font-medium text-sky-300">
                📌 このバージョンは Cloudflare Worker 専用です — Wisp は Cloudflare Worker のみを
                使用します（通常経路 self-hosted には接続しません）。
                制約：Cloudflare 配下のサイト（a-rchi-v.jp 等）は開けません／UDP は使えません。
              </span>
            ) : (
              wispEndpoint.id === "fallback" && (
                <span className="mt-0.5 block font-medium text-amber-400">
                  ⚠️ 予備経路（Cloudflare Worker）で接続中 — 通常経路が停止しています。
                  Cloudflare 配下のサイト（a-rchi-v.jp 等）はこの経路では開けません。
                </span>
              )
            )}
          </>
        )}
        {proxyState === "error" && (
          <span className="text-red-400">
            ⚠️ Proxy failed to start: {proxyError}{" "}
            <button
              type="button"
              onClick={retryProxy}
              className="rounded bg-red-500/20 px-1.5 py-0.5 text-red-300 underline hover:bg-red-500/30"
            >
              Retry
            </button>
          </span>
        )}
      </div>

      {/* bookmarks bar */}
      {bookmarks.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto bg-slate-800 px-2 pb-2">
          <span className="shrink-0 text-[11px] text-slate-500" title="ブックマーク">🔖</span>
          {bookmarks.map((b) => (
            <span
              key={b.url}
              className="flex shrink-0 items-center gap-0.5 rounded-full bg-slate-900 py-1 pl-3 pr-1 text-xs text-slate-200"
            >
              <button
                onClick={() => navigate(b.url)}
                className="max-w-44 truncate hover:text-white"
                title={b.url}
              >
                {b.title}
              </button>
              <button
                onClick={() => removeBookmark(b.url)}
                className="rounded-full px-1.5 text-slate-500 hover:bg-white/10 hover:text-slate-200"
                title="このブックマークを削除"
                aria-label={`${b.title} を削除`}
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}

      {/* private tab notice */}
      {activeTab?.private && (
        <div className="bg-violet-950 px-3 py-1.5 text-[11px] text-violet-300">
          🕶 プライベートタブ — このタブの閲覧は履歴に残りません。
          ただし Cookie 等のサイトデータはプロキシ（UV）の仕組み上、通常タブと完全には分離できません。
        </div>
      )}

      {/* find bar */}
      {findOpen && (
        <form
          className="flex items-center gap-1.5 border-t border-white/10 bg-slate-900 px-2 py-1.5"
          onSubmit={(e) => { e.preventDefault(); runFind(false); }}
        >
          <input
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            placeholder="ページ内検索…"
            autoFocus
            className="min-w-0 flex-1 rounded-full bg-slate-800 px-3 py-1 text-xs text-white outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2"
          />
          {findMsg && <span className="shrink-0 text-[11px] text-amber-400">{findMsg}</span>}
          <button type="submit" className="rounded px-2 py-1 text-xs text-slate-200 hover:bg-white/10" title="次を検索">↓</button>
          <button type="button" onClick={() => runFind(true)} className="rounded px-2 py-1 text-xs text-slate-200 hover:bg-white/10" title="前を検索">↑</button>
          <button
            type="button"
            onClick={() => { setFindOpen(false); setFindMsg(""); }}
            className="rounded px-2 py-1 text-xs text-slate-400 hover:bg-white/10"
            title="閉じる"
          >
            ✕
          </button>
        </form>
      )}

      {/* browser menu */}
      {menuOpen && (
        <div className="max-h-80 overflow-y-auto border-t border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-slate-200">
          <div className="grid gap-1 sm:grid-cols-2">
            <button
              className="rounded-lg bg-white/5 px-3 py-2 text-left hover:bg-white/10"
              onClick={() => { setMenuOpen(false); setFindOpen(true); }}
            >
              🔍 ページ内検索
            </button>
            <button
              className="rounded-lg bg-white/5 px-3 py-2 text-left hover:bg-white/10"
              onClick={() => { setMenuOpen(false); setHistoryOpen(true); }}
            >
              🕘 履歴を表示
            </button>
            <button
              className="rounded-lg bg-white/5 px-3 py-2 text-left hover:bg-white/10"
              onClick={openReader}
            >
              📖 リーダーモード
            </button>
            <button
              className="rounded-lg bg-white/5 px-3 py-2 text-left hover:bg-white/10"
              onClick={() => void captureScreenshot()}
            >
              📸 ページのスクリーンショット
            </button>
            <button
              className="rounded-lg bg-white/5 px-3 py-2 text-left hover:bg-white/10"
              onClick={addPrivateTab}
            >
              🕶 プライベートタブを開く
            </button>
            <button
              className="rounded-lg bg-white/5 px-3 py-2 text-left hover:bg-white/10"
              onClick={() => { setMenuOpen(false); toggleDownloadPanel(); }}
            >
              ⬇ ダウンロード
            </button>
          </div>
          {phone && (
            <>
              <div className="mt-1 grid gap-1">
                <button
                  className="rounded-lg bg-white/5 px-3 py-2 text-left hover:bg-white/10 disabled:opacity-40"
                  disabled={!currentUrl || currentUrl === START_PAGE_URL}
                  onClick={toggleBookmark}
                >
                  {currentBookmarked ? "★ ブックマークを削除" : "☆ このページをブックマーク"}
                </button>
                <button
                  className="rounded-lg bg-white/5 px-3 py-2 text-left hover:bg-white/10"
                  onClick={() => { setMenuOpen(false); goHome(); }}
                >
                  🏠 ホームへ
                </button>
              </div>
              <div className="mt-3 flex flex-col gap-2 border-t border-white/5 pt-3 text-xs">
                <label className="flex items-center gap-2">
                  <span className="w-28 shrink-0 text-slate-400">検索エンジン</span>
                  <select
                    value={engine}
                    onChange={(e) => changeEngine(e.target.value as SearchEngineId)}
                    className="min-w-0 flex-1 rounded-full bg-slate-800 px-3 py-1.5 text-xs text-white outline-none ring-sky-500 focus:ring-2"
                    aria-label="Search engine"
                  >
                    {SEARCH_ENGINES.map((e) => (
                      <option key={e.id} value={e.id}>{e.label}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2">
                  <span className="w-28 shrink-0 text-slate-400">プロキシエンジン</span>
                  <select
                    value={transport}
                    onChange={(e) => void changeTransport(e.target.value as TransportEngine)}
                    disabled={switchingTransport || proxyState !== "ready"}
                    className="min-w-0 flex-1 rounded-full bg-slate-800 px-3 py-1.5 text-xs text-white outline-none ring-sky-500 focus:ring-2 disabled:opacity-40"
                    aria-label="Proxy engine"
                  >
                    <option value="epoxy">Epoxy</option>
                    <option value="libcurl">Libcurl (YouTube可)</option>
                  </select>
                </label>
              </div>
            </>
          )}
          {shotMsg && <p className="mt-2 text-[11px] text-slate-400">{shotMsg}</p>}

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/5 pt-3 text-xs">
            <span className="text-slate-400">ズーム</span>
            <button className="rounded bg-white/5 px-2.5 py-1 hover:bg-white/10" onClick={() => changeZoom(zoom - 0.1)}>−</button>
            <span className="w-12 text-center">{Math.round(zoom * 100)}%</span>
            <button className="rounded bg-white/5 px-2.5 py-1 hover:bg-white/10" onClick={() => changeZoom(zoom + 0.1)}>＋</button>
            <button className="rounded bg-white/5 px-2.5 py-1 hover:bg-white/10" onClick={() => changeZoom(1)}>リセット</button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/5 pt-3 text-xs">
            <span className="text-slate-400">表示モード</span>
            <button
              className={`rounded px-2.5 py-1 ${viewMode === "desktop" ? "bg-sky-600 text-white" : "bg-white/5 hover:bg-white/10"}`}
              onClick={() => changeViewMode("desktop")}
            >
              🖥 PC表示
            </button>
            <button
              className={`rounded px-2.5 py-1 ${viewMode === "mobile" ? "bg-sky-600 text-white" : "bg-white/5 hover:bg-white/10"}`}
              onClick={() => changeViewMode("mobile")}
            >
              📱 スマホ表示
            </button>
            <span className="text-[11px] text-slate-500">
              ※ 表示幅の切替です。User-Agent 自体はプロキシの仕組み上変更できません（UA 判定のサイトでは見た目が変わらない場合があります）。
            </span>
          </div>

          <form
            className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/5 pt-3 text-xs"
            onSubmit={(e) => { e.preventDefault(); applyHomepage(homepageDraft); }}
          >
            <span className="text-slate-400">ホームページ</span>
            <input
              value={homepageDraft}
              onChange={(e) => setHomepageDraft(e.target.value)}
              placeholder={homepage || "未設定（新しいタブ画面）"}
              className="min-w-0 flex-1 rounded-full bg-slate-800 px-3 py-1.5 text-xs text-white outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2"
            />
            <button type="submit" className="rounded bg-sky-600 px-3 py-1.5 text-white hover:bg-sky-500">設定</button>
            <button
              type="button"
              className="rounded bg-white/5 px-3 py-1.5 hover:bg-white/10"
              onClick={() => { if (currentUrl && currentUrl !== START_PAGE_URL) applyHomepage(currentUrl); }}
            >
              現在のページにする
            </button>
            {homepage && (
              <button
                type="button"
                className="rounded bg-white/5 px-3 py-1.5 hover:bg-white/10"
                onClick={() => applyHomepage("")}
              >
                解除
              </button>
            )}
          </form>
          <p className="mt-1.5 text-[11px] text-slate-500">
            検索エンジンはアドレスバー右のセレクタで切り替えます（DuckDuckGo / Brave / Bing / Google）。
          </p>
        </div>
      )}

      {/* history panel */}
      {historyOpen && (
        <div className="max-h-72 overflow-y-auto border-t border-white/10 bg-slate-900 px-3 py-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">🕘 履歴（新しい順）</span>
            <button
              className="rounded bg-white/5 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-white/10 disabled:opacity-40"
              disabled={historyEntries.length === 0}
              onClick={clearHistory}
            >
              履歴を消去
            </button>
          </div>
          {historyEntries.length === 0 ? (
            <p className="text-[11px] text-slate-500">履歴はまだありません（プライベートタブは記録されません）。</p>
          ) : (
            <ul className="space-y-0.5">
              {historyEntries.map((e, i) => (
                <li key={`${e.time}-${i}`}>
                  <button
                    className="flex w-full items-baseline gap-2 rounded px-2 py-1 text-left hover:bg-white/5"
                    onClick={() => { setHistoryOpen(false); navigate(e.url); }}
                    title={e.url}
                  >
                    <span className="min-w-0 flex-1 truncate text-xs text-slate-200">{e.title || e.url}</span>
                    <span className="shrink-0 text-[10px] text-slate-500">
                      {new Date(e.time).toLocaleString()}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 border-t border-white/5 pt-2">
            <span className="text-[11px] text-slate-500">
              このタブの戻る/進む履歴（← → ボタン）: {activeTab ? `${activeTab.index + 1} / ${activeTab.history.length} ページ` : "-"}
            </span>
            {activeTab && (
              <ul className="mt-1 space-y-0.5">
                {activeTab.history.map((u, i) => (
                  <li
                    key={i}
                    className={`truncate px-2 text-[11px] ${i === activeTab.index ? "text-sky-300" : "text-slate-500"}`}
                    title={u}
                  >
                    {i === activeTab.index ? "▶ " : "　"}{u}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* download panel */}
      {dlOpen && (
        <div className="max-h-56 overflow-y-auto border-t border-white/10 bg-slate-900 px-3 py-2.5">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void startDownload(dlUrl);
            }}
          >
            <input
              value={dlUrl}
              onChange={(e) => setDlUrl(e.target.value)}
              placeholder="File URL to download…"
              className="flex-1 rounded-full bg-slate-800 px-4 py-1.5 text-sm text-white outline-none ring-sky-500 placeholder:text-slate-500 focus:ring-2"
            />
            <button
              type="submit"
              disabled={dlStatus.kind === "working" || !dlUrl.trim()}
              className="rounded-full bg-sky-600 px-4 py-1.5 text-sm text-white hover:bg-sky-500 disabled:opacity-40"
            >
              ⬇ Download
            </button>
          </form>

          {/* save destination (shared folder from the File Manager) */}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
            {!fsAccessSupported ? (
              <span>保存先: 通常のダウンロード（このブラウザはフォルダ保存に未対応です）</span>
            ) : dlDirName ? (
              <>
                <span>
                  保存先フォルダ: <span className="text-slate-200">📁 {dlDirName}</span>
                  {dlDirWritable ? "（書き込み可）" : "（ダウンロード時に権限を確認します）"}
                </span>
                <button
                  onClick={() => void chooseDlDir()}
                  className="rounded-full bg-slate-800 px-2.5 py-0.5 text-slate-200 hover:bg-slate-700"
                >
                  フォルダを変更
                </button>
              </>
            ) : (
              <>
                <span className="text-amber-400">
                  ⚠️ 保存先フォルダが未設定です。ファイルマネージャーで選んだフォルダが保存先になります。
                </span>
                <button
                  onClick={() => void chooseDlDir()}
                  className="rounded-full bg-sky-600 px-2.5 py-0.5 text-white hover:bg-sky-500"
                >
                  保存先フォルダを選ぶ
                </button>
              </>
            )}
          </div>

          {/* status + notes */}
          <div className="mt-1.5 text-[11px]">
            {dlStatus.kind === "working" && (
              <span className="text-slate-300">
                ⏳ 取得中… {dlStatus.url} — {formatBytes(dlStatus.loaded)}
                {dlStatus.total
                  ? ` / ${formatBytes(dlStatus.total)}（${Math.min(100, Math.round((dlStatus.loaded / dlStatus.total) * 100))}%）`
                  : ""}
              </span>
            )}
            {dlStatus.kind === "done" && (
              <span className="text-emerald-400">
                ✅ {dlStatus.filename}（{formatBytes(dlStatus.size)}）を保存しました → {dlStatus.dest}
              </span>
            )}
            {dlStatus.kind === "error" && (
              <span className="text-red-400">⚠️ ダウンロード失敗: {dlStatus.message}</span>
            )}
          </div>
          <div className="mt-1 text-[10px] text-slate-500">
            ファイル全体をメモリに載せてから保存するため、数百MB級の大きなファイルは失敗することがあります。
          </div>

          {/* session history */}
          {dlHistory.length > 0 && (
            <ul className="mt-2 space-y-0.5 border-t border-white/5 pt-2 text-[11px] text-slate-400">
              {dlHistory.map((h) =>
                h.status === "error" ? (
                  <li key={h.id} className="flex flex-wrap gap-x-2 text-red-400" title={h.url}>
                    <span>❌ {h.filename}</span>
                    <span>{h.time}</span>
                    <span>失敗: {h.error}</span>
                  </li>
                ) : (
                  <li key={h.id} className="flex flex-wrap gap-x-2" title={h.url}>
                    <span className="text-slate-200">✅ {h.filename}</span>
                    <span>{formatBytes(h.size)}</span>
                    <span>{h.time}</span>
                    <span>→ {h.dest}</span>
                  </li>
                ),
              )}
            </ul>
          )}
        </div>
      )}

      {/* stuck-load banner */}
      {loadStuck && proxyState === "ready" && currentUrl !== START_PAGE_URL && (
        <div className="flex flex-wrap items-center gap-2 bg-amber-500/15 px-3 py-1.5 text-[11px] text-amber-300">
          <span>
            ⏳ ページの読み込みが45秒以上止まっています。プロキシ側で応答がないリクエストがある可能性があります。
          </span>
          <button
            type="button"
            onClick={reload}
            className="rounded bg-amber-500/25 px-2 py-0.5 font-medium text-amber-200 hover:bg-amber-500/40"
          >
            再読み込み
          </button>
          <button
            type="button"
            onClick={stopLoading}
            className="rounded bg-white/10 px-2 py-0.5 text-slate-200 hover:bg-white/20"
          >
            読み込みを止める
          </button>
        </div>
      )}

      {/* transport-stuck banner: UV error page + exhausted recovery */}
      {transportStuck && proxyState === "ready" && currentUrl !== START_PAGE_URL && (
        <div className="flex flex-wrap items-center gap-2 bg-rose-500/15 px-3 py-1.5 text-[11px] text-rose-300">
          <span>
            ⚠️ プロキシ接続（transport）が切れていて、ページを表示できません。自動回復を試しましたが復旧しませんでした。
          </span>
          <button
            type="button"
            onClick={forceReconnect}
            className="rounded bg-rose-500/25 px-2 py-0.5 font-medium text-rose-200 hover:bg-rose-500/40"
          >
            再接続する
          </button>
        </div>
      )}

      {/* page view */}
      <div className="relative min-h-0 flex-1 bg-white">
        {proxyState === "ready" && activeTab && currentUrl === START_PAGE_URL && (
          <div className="flex h-full flex-col items-center justify-center gap-5 bg-slate-100 px-6">
            <div className="text-4xl">🌐</div>
            <div className="text-lg font-semibold text-slate-700">New Tab</div>
            <form
              className={`flex w-full max-w-xl gap-2 ${phone ? "flex-col" : ""}`}
              onSubmit={(e) => { e.preventDefault(); navigate(startQuery); setStartQuery(""); }}
            >
              <input
                value={startQuery}
                onChange={(e) => setStartQuery(e.target.value)}
                placeholder="Search or enter a URL…"
                className="min-w-0 flex-1 rounded-full bg-white px-4 py-2.5 text-sm text-slate-800 shadow outline-none ring-sky-500 focus:ring-2"
              />
              <div className={phone ? "flex gap-2" : "contents"}>
                <select
                  value={engine}
                  onChange={(e) => changeEngine(e.target.value as SearchEngineId)}
                  className={`rounded-full bg-white px-2 py-2.5 text-xs text-slate-800 shadow outline-none ring-sky-500 focus:ring-2 ${phone ? "min-w-0 flex-1" : ""}`}
                  title={SEARCH_ENGINES.find((e) => e.id === engine)?.note ?? "Search engine"}
                  aria-label="Search engine"
                >
                  {SEARCH_ENGINES.map((e) => (
                    <option key={e.id} value={e.id}>{e.label}</option>
                  ))}
                </select>
                <button type="submit" className="rounded-full bg-sky-600 px-4 py-2.5 text-sm text-white hover:bg-sky-500">Search</button>
              </div>
            </form>
            {engine === "google" && (
              <div className="text-[11px] text-amber-600">⚠️ Google may show a CAPTCHA when used through the proxy.</div>
            )}
            <div className="flex flex-wrap justify-center gap-2 text-xs">
              {[
                ["DuckDuckGo", "https://html.duckduckgo.com/html/"],
                ["Brave Search", "https://search.brave.com/"],
                ["Bing", "https://www.bing.com/"],
                ["Wikipedia", "https://en.wikipedia.org/"],
              ].map(([label, url]) => (
                <button key={url} onClick={() => navigate(url)} className="rounded-full bg-white px-3 py-1.5 text-slate-600 shadow hover:bg-sky-50">{label}</button>
              ))}
            </div>
          </div>
        )}
        {proxyState === "ready" && activeTab && activeTab.srcUrl !== START_PAGE_URL && (
          <div
            className={
              viewMode === "mobile"
                ? "flex h-full items-stretch justify-center bg-slate-400/40"
                : "h-full"
            }
          >
            <iframe
              key={`${activeTab.id}-${activeTab.reloadKey}`}
              ref={iframeRef}
              onLoad={handleIframeLoad}
              src={proxiedUrl(activeTab.srcUrl)}
              title="browser"
              style={{
                zoom,
                ...(viewMode === "mobile"
                  ? { width: 390, maxWidth: "100%" }
                  : { width: "100%" }),
              } as React.CSSProperties}
              className={
                viewMode === "mobile"
                  ? "h-full border-0 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
                  : "h-full border-0"
              }
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals"
            />
          </div>
        )}
        {reader && (
          <div className="absolute inset-0 z-20 overflow-y-auto bg-[#faf7f2]">
            <div className="mx-auto max-w-2xl px-5 py-6">
              <div className="mb-4 flex items-start justify-between gap-3">
                <h2 className="text-lg font-bold leading-snug text-slate-800">{reader.title}</h2>
                <button
                  onClick={() => setReader(null)}
                  className="shrink-0 rounded-full bg-slate-800 px-3 py-1.5 text-xs text-white hover:bg-slate-700"
                >
                  ✕ 閉じる
                </button>
              </div>
              <div className="whitespace-pre-wrap text-[15px] leading-8 text-slate-700">
                {reader.text}
              </div>
            </div>
          </div>
        )}
        {proxyState !== "ready" && (
          <div className="flex h-full items-center justify-center bg-slate-100 text-sm text-slate-500">
            {proxyState === "error" ? "Proxy unavailable — press Retry in the status bar above, or reload the window." : "Loading proxy…"}
          </div>
        )}
      </div>
    </div>
  );
}
