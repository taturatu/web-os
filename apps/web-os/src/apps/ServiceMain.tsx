import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getTransportEngine, hasManualEngineChoice, type TransportEngine } from "../lib/proxy";
import { useDevMode } from "../lib/devMode";
import { formatBytes, saveDownloadedBlob } from "../lib/download";
import { postNotification } from "../lib/notify";
import { useIsMobile } from "../lib/useIsMobile";
import AppIcon, { LucideGlyph } from "../components/AppIcon";
import ProxyFrame, { type ProxyFrameHandle, type ProxyProbe } from "../components/ProxyFrame";
import ProxyProgressBar from "../components/ProxyProgress";
import type { ServiceDef } from "./services";
import { appTitleById } from "./registry";

import { t } from "../lib/i18n";
import { useRx } from "../lib/rx";
import { RxUnlockPanel } from "./RxPanel";
import "./i18n/ServiceApp";
import { I18nText } from "../components/I18nText";
/**
 * Generic "service app": a real web service (YouTube, X, Wikipedia, …)
 * opened INSIDE a Web OS window through the Ultraviolet/Wisp proxy —
 * the shared implementation behind every entry in services.ts.
 *
 * Since the origin isolation (2026-11-27) the proxied page lives on
 * the proxy origin inside a ProxyFrame; this component keeps the
 * policy it always had, now driven by host probe events instead of
 * same-origin document reads:
 *  - remembered engine: if a previous session learned the other
 *    transport engine reaches this service better, start there (the
 *    user's manual engine setting is not touched);
 *  - Ultraviolet error pages heal the transport automatically — the
 *    host watches for them for the frame's whole lifetime and heals
 *    in place (autoHeal);
 *  - a 90s watchdog switches to the other engine once when the page
 *    never boots (degraded libcurl session / stalled chunks);
 *  - blob downloads inside the frame are handed to the top-level
 *    document by the host (a download request for a proxy-wrapped
 *    blob URL would otherwise bypass the service worker and save an
 *    HTML error page), and mirrored into the VFS 「ダウンロード」
 *    folder.
 *
 * Boot detection is per-service (selectors / text fragments from
 * services.ts) with a generic fallback: document complete with a
 * reasonable amount of text counts as rendered.
 *
 * B11 renovation (2026-12-01): a per-service companion panel joins
 * the frame — quick links and keyword search from services.ts,
 * on-device favourites / visit history / memo, a start-page choice
 * (default / last visited / favourite), a PC / phone-site display
 * switch for services with a separate mobile site, a current-URL
 * copy action and a most-used list aggregated from the history.
 * Everything is stored per service on this device only; the proxy
 * transport behaviour above is unchanged.
 */

interface FavItem {
  url: string;
  label: string;
  at: number;
}
interface HistItem {
  url: string;
  at: number;
}

type PanelTab = "links" | "favs" | "history" | "memo" | "settings";
type StartMode = "default" | "last" | "custom";

/**
 * Restricted site routes (client-side gate, kept inside this
 * app on purpose): a service whose pages live on the YouTube /
 * TikTok web hosts (in services.ts today: YouTube Music on
 * music.youtube.com) may only be opened by entitled users
 * (lib/rx). The relay enforces the same rule server-side; this
 * keeps the frame from ever being mounted for the service.
 */
function rxSiteGate(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host === "youtu.be" ||
      host === "youtube.com" ||
      host.endsWith(".youtube.com") ||
      host === "youtube-nocookie.com" ||
      host.endsWith(".youtube-nocookie.com") ||
      host === "tiktok.com" ||
      host.endsWith(".tiktok.com")
    );
  } catch {
    return false;
  }
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const v = JSON.parse(raw) as T;
    return v ?? fallback;
  } catch {
    return fallback;
  }
}
function saveJson(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage full/blocked: convenience data only */
  }
}

export default function ServiceApp({ service }: { service: ServiceDef }) {
  const dev = useDevMode();
  // Restricted site route: this service's own home host decides
  // (the in-service navigations stay on the same host family).
  const { pro: rxPro, ready: rxReady } = useRx();
  const [rxPanelOpen, setRxPanelOpen] = useState(false);
  const svcGated = rxSiteGate(service.url);
  const svcBlocked = svcGated && !rxPro;
  const engineKey = `webos.serviceEngine.${service.id}`;
  const storeBase = `webos.svc.${service.id}`;
  // Phone layout (≤480px, shared useIsMobile foundation): services
  // with a dedicated smartphone site start from their mobile URL so
  // the phone shows the real mobile UI, not the desktop site squeezed
  // into a narrow frame. The choice is fixed at mount so rotating the
  // device does not reload a page the user is interacting with.
  const isMobile = useIsMobile();

  // --- B11 companion-panel state (per service, on-device) ----------
  const [displayMode, setDisplayMode] = useState<"pc" | "phone">(() => {
    const saved = loadJson<string>(`${storeBase}.mode`, "");
    if (saved === "pc" || saved === "phone") return saved;
    return isMobile ? "phone" : "pc";
  });
  const homeUrl = useCallback(
    (mode: "pc" | "phone") => (mode === "phone" && service.mobileUrl ? service.mobileUrl : service.url),
    [service],
  );
  const [startMode] = useState<StartMode>(() => {
    const v = loadJson<string>(`${storeBase}.startMode`, "default");
    return v === "last" || v === "custom" ? v : "default";
  });
  const [currentUrl, setCurrentUrl] = useState<string>(() => {
    if (startMode === "last") {
      const last = loadJson<string>(`${storeBase}.last`, "");
      if (last) return last;
    }
    if (startMode === "custom") {
      const custom = loadJson<string>(`${storeBase}.startCustom`, "");
      if (custom) return custom;
    }
    return homeUrl(isMobile ? "phone" : "pc");
  });
  const [favs, setFavs] = useState<FavItem[]>(() => {
    const v = loadJson<FavItem[]>(`${storeBase}.favs`, []);
    return Array.isArray(v) ? v.filter((x) => x && x.url) : [];
  });
  const [history, setHistory] = useState<HistItem[]>(() => {
    const v = loadJson<HistItem[]>(`${storeBase}.hist`, []);
    return Array.isArray(v) ? v.filter((x) => x && x.url) : [];
  });
  const [memo, setMemo] = useState<string>(() => loadJson<string>(`${storeBase}.memo`, ""));
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<PanelTab>("links");
  const [searchInput, setSearchInput] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [copied, setCopied] = useState(false);
  const [startSel, setStartSel] = useState<StartMode>(startMode);
  const [startCustom, setStartCustom] = useState<string>(() =>
    loadJson<string>(`${storeBase}.startCustom`, ""),
  );

  const [proxyState, setProxyState] = useState<"starting" | "ready" | "error">("starting");
  const [proxyError, setProxyError] = useState("");
  const [mountKey, setMountKey] = useState(0);
  const [booted, setBooted] = useState(false);
  const [slow, setSlow] = useState(false);
  const frameRef = useRef<ProxyFrameHandle>(null);
  /** 0 = default engine, 1 = watchdog switched to the other engine. */
  const attemptRef = useRef(0);
  const bootedRef = useRef(false);
  /** Engine explicitly applied by this app (remembered-path or watchdog). */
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

  // Record a visit (history + last-visited) — called for the initial
  // URL and every shell-commanded navigation.
  const recordVisit = useCallback(
    (url: string) => {
      saveJson(`${storeBase}.last`, url);
      setHistory((prev) => {
        const next = [{ url, at: Date.now() }, ...prev.filter((x) => x.url !== url)].slice(0, 50);
        saveJson(`${storeBase}.hist`, next);
        return next;
      });
    },
    [storeBase],
  );
  const recordedInitialRef = useRef(false);
  useEffect(() => {
    if (recordedInitialRef.current) return;
    recordedInitialRef.current = true;
    recordVisit(currentUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Navigate the frame to a URL inside this service (ProxyFrame
  // turns an initialUrl change into a navigate command).
  const navigate = useCallback(
    (url: string) => {
      const u = url.trim();
      if (!u) return;
      setCurrentUrl(u);
      recordVisit(u);
      bootedRef.current = false;
      startedAtRef.current = Date.now();
      setBooted(false);
      setSlow(false);
    },
    [recordVisit],
  );

  const submitSearch = useCallback(() => {
    if (!service.searchUrl) return;
    const q = searchInput.trim();
    if (!q) return;
    setSearchInput("");
    navigate(service.searchUrl.replace("{q}", encodeURIComponent(q)));
  }, [navigate, searchInput, service.searchUrl]);

  const submitUrl = useCallback(() => {
    let u = urlInput.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    setUrlInput("");
    navigate(u);
  }, [navigate, urlInput]);

  const addFav = useCallback(
    (url: string, label: string) => {
      setFavs((prev) => {
        if (prev.some((x) => x.url === url)) return prev;
        const next = [{ url, label: label || url, at: Date.now() }, ...prev].slice(0, 50);
        saveJson(`${storeBase}.favs`, next);
        return next;
      });
    },
    [storeBase],
  );
  const removeFav = useCallback(
    (url: string) => {
      setFavs((prev) => {
        const next = prev.filter((x) => x.url !== url);
        saveJson(`${storeBase}.favs`, next);
        return next;
      });
    },
    [storeBase],
  );

  const topUsed = useMemo(() => {
    const counts = new Map<string, number>();
    for (const h of history) counts.set(h.url, (counts.get(h.url) ?? 0) + 1);
    return [...counts.entries()]
      .filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [history]);

  const switchDisplayMode = useCallback(
    (mode: "pc" | "phone") => {
      setDisplayMode(mode);
      saveJson(`${storeBase}.mode`, mode);
      navigate(homeUrl(mode));
    },
    [homeUrl, navigate, storeBase],
  );

  const applyStartSettings = useCallback(() => {
    saveJson(`${storeBase}.startMode`, startSel);
    saveJson(`${storeBase}.startCustom`, startCustom);
  }, [startCustom, startSel, storeBase]);

  // --- blob download bridge (host fetches in the frame's realm and
  // posts the Blob here; the save pipeline is the unified one) ------
  const handleSaveBlob = useCallback((name: string, blob: Blob) => {
    const filename = name || "download";
    // dl-fix1: unified with the Browser app — saveDownloadedBlob
    // tries the user's shared folder first and mirrors into the
    // VFS either way. requestPermission stays false: the click
    // happened inside the frame, so this handler has no fresh
    // gesture to request with.
    void (async () => {
      try {
        const outcome = await saveDownloadedBlob(blob, filename, {
          requestPermission: false,
        });
        const dest =
          outcome.method === "folder"
            ? t("フォルダ「{outcome.dirName}」", { "outcome.dirName": outcome.dirName })
            : t("通常のダウンロード");
        const vfsNote = outcome.vfs.imported
          ? t("＋仮想ファイル「ダウンロード」にも保存")
          : t("（仮想ファイルへの保存は失敗しました）");
        postNotification(
          t("サービス"),
          t("ダウンロードを保存しました"),
          `${filename}（${formatBytes(blob.size)}）→ ${dest}${vfsNote}`,
        );
      } catch (err) {
        postNotification(
          t("サービス"),
          t("ダウンロードに失敗しました"),
          err instanceof Error ? err.message : String(err),
        );
      }
    })();
  }, []);

  const retryProxy = useCallback(() => {
    attemptRef.current = 0;
    appliedEngineRef.current = null;
    bootedRef.current = false;
    startedAtRef.current = Date.now();
    setBooted(false);
    setProxyState("starting");
    setProxyError("");
    setMountKey((k) => k + 1);
  }, []);

  const reload = useCallback(() => {
    bootedRef.current = false;
    startedAtRef.current = Date.now();
    setBooted(false);
    setSlow(false);
    setMountKey((k) => k + 1);
  }, []);

  // Boot detection + the 90s engine watchdog, driven by host probes
  // (the host probes the proxied document on its own origin and
  // reports selector/text matches — the shell never reads it).
  const handleProbe = useCallback(
    (probe: ProxyProbe) => {
      if (bootedRef.current) return;
      const bySelector = (service.bootSelectors ?? []).some(
        (sel) => probe.selectors[sel],
      );
      const byText = (service.bootText ?? []).some((t) => probe.texts[t]);
      const byGeneric = probe.readyState === "complete" && probe.textLen >= 150;
      if (bySelector || byText || byGeneric) {
        bootedRef.current = true;
        setBooted(true);
        if (appliedEngineRef.current) {
          try { localStorage.setItem(engineKey, appliedEngineRef.current); } catch { /* ignore */ }
        }
        return;
      }
      // Watchdog: if the page has not booted in 90s on this engine,
      // switch to the other engine once and reload.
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
    [engineKey, service],
  );

  // "Slow" hint after 30 s without a boot (reset per mount).
  useEffect(() => {
    if (proxyState !== "ready" || booted) return;
    setSlow(false);
    const t = window.setTimeout(() => setSlow(true), 30000);
    return () => window.clearTimeout(t);
  }, [proxyState, booted, mountKey]);

  const isFav = favs.some((x) => x.url === currentUrl);
  const panelTabs: { id: PanelTab; label: string }[] = [
    { id: "links", label: t("リンク集") },
    { id: "favs", label: t("お気に入り") },
    { id: "history", label: t("履歴") },
    { id: "memo", label: t("メモ") },
    { id: "settings", label: t("設定") },
  ];

  return (
    <div className="flex h-full flex-col bg-slate-900">
      <div className="flex items-center gap-2 border-b border-slate-700 px-3 py-1.5 text-xs text-slate-300">
        <AppIcon appId={service.id} size={17} />
        <span className="font-semibold text-slate-100">{appTitleById(service.id, service.title)}</span>
        {dev && <span className="hidden text-slate-400 md:inline">{t("（プロキシ経由）")}</span>}
        {service.note && (
          <span className="hidden truncate text-slate-500 lg:inline">{t(service.note)}</span>
        )}
        <span className="flex-1" />
        <button
          className={`rounded px-2 py-1 text-slate-100 ${panelOpen ? "bg-sky-600 hover:bg-sky-500" : "bg-slate-700 hover:bg-slate-600"}`}
          onClick={() => setPanelOpen((v) => !v)}
          title={t("リンク集・お気に入り・履歴・メモ・設定のパネルを開く")}
        >
          {<I18nText jp={"ツール"} />}</button>
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-100 hover:bg-slate-600"
          onClick={reload}
          title={t("再読み込み")}
        >
          {t("↻ 再読み込み")}</button>
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-100 hover:bg-slate-600"
          onClick={() => window.open(service.url, "_blank", "noopener")}
          title={t("通常のブラウザタブで開く")}
        >
          {<I18nText jp={"公式サイト"} />}</button>
      </div>
      {service.searchUrl && (
        <div className="flex items-center gap-2 border-b border-slate-800 bg-slate-900 px-3 py-1.5">
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitSearch();
            }}
            placeholder={t("このサービス内を検索")}
            aria-label={t("このサービス内を検索")}
            className="min-w-0 flex-1 rounded-full bg-slate-800 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 outline-none ring-sky-600 focus:ring-2"
          />
          <button
            onClick={submitSearch}
            className="rounded-full bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
          >
            {t("検索")}</button>
        </div>
      )}
      <div className="relative flex-1">
        {svcBlocked ? (
          <div className="absolute inset-0 z-10 flex flex-col items-center gap-3 overflow-y-auto bg-slate-900 px-6 py-10 text-center text-slate-300">
            {rxReady ? (
              <>
                <p className="text-sm">{t("このサイトは現在開けません")}</p>
                {rxPanelOpen ? (
                  <div className="w-full max-w-md text-left">
                    <RxUnlockPanel />
                  </div>
                ) : (
                  <button
                    className="rounded-full bg-slate-800 px-5 py-2.5 text-sm text-slate-100 hover:bg-slate-700"
                    onClick={() => setRxPanelOpen(true)}
                  >
                    {t("制限を解除する")}</button>
                )}
              </>
            ) : (
              <p className="text-sm text-slate-500">{t("読み込み中…")}</p>
            )}
          </div>
        ) : proxyState === "error" ? (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-900 px-6 text-center text-slate-300">
            <AppIcon appId={service.id} size={44} />
            <div className="text-sm">
              {dev ? t("プロキシの初期化に失敗しました。") : t("読み込みに失敗しました。")}{dev && proxyError && (
                <span className="mt-1 block text-xs text-slate-500">{proxyError}</span>
              )}
            </div>
            <button
              className="rounded bg-sky-600 px-3 py-1.5 text-sm text-white hover:bg-sky-500"
              onClick={retryProxy}
            >
              {t("再試行")}</button>
          </div>
        ) : (
          <>
            {!booted && (
              <>
                <ProxyProgressBar />
                <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex max-w-[88%] flex-col items-start gap-1.5">
                  <div className="flex items-center gap-2 rounded-full bg-slate-900/85 py-1.5 pl-2 pr-3 text-slate-200 shadow-lg">
                    <AppIcon appId={service.id} size={20} />
                    <span className="text-xs">
                      {proxyState === "starting"
                        ? dev
                          ? t("プロキシを準備中…")
                          : t("読み込み中…")
                        : t("{service.title} を読み込み中…", { "service.title": appTitleById(service.id, service.title) })}
                    </span>
                  </div>
                  {slow && proxyState === "ready" && (
                    <div className="max-w-sm rounded-xl bg-slate-900/85 px-3 py-1.5 text-[11px] leading-relaxed text-slate-400 shadow-lg">
                      {dev
                        ? t("プロキシ経由では読み込みに時間がかかることがあります。そのままお待ちください。")
                        : t("読み込みに時間がかかることがあります。そのままお待ちください。")}
                    </div>
                  )}
                </div>
              </>
            )}
            <ProxyFrame
              key={mountKey}
              ref={frameRef}
              initialUrl={currentUrl}
              initialEngine={initialEngine}
              pathMode={service.pathMode}
              bridge="service"
              autoHeal
              probeSelectors={service.bootSelectors ?? []}
              probeTexts={service.bootText ?? []}
              probeIntervalMs={3000}
              allow="autoplay; fullscreen; clipboard-write; microphone; camera; encrypted-media"
              title={appTitleById(service.id, service.title)}
              className="h-full w-full border-0"
              onState={(phase, error) => {
                setProxyState(phase);
                if (error) setProxyError(error);
                if (phase === "ready") startedAtRef.current = Date.now();
              }}
              onProbe={handleProbe}
              onSaveBlob={handleSaveBlob}
            />
          </>
        )}
        {panelOpen && (
          <div className="absolute inset-y-0 right-0 z-20 flex w-80 max-w-[92%] flex-col border-l border-slate-700 bg-slate-900/98 shadow-2xl">
            <div className="flex items-center gap-1 border-b border-slate-700 px-2 py-2">
              {panelTabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setPanelTab(tab.id)}
                  className={`rounded-full px-2.5 py-1 text-[11px] ${
                    panelTab === tab.id
                      ? "bg-sky-600 text-white"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              <span className="flex-1" />
              <button
                onClick={() => setPanelOpen(false)}
                className="rounded bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700"
                aria-label={t("パネルを閉じる")}
              >
                <LucideGlyph name="x" size={14} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3 text-xs text-slate-200">
              {panelTab === "links" && (
                <div className="space-y-4">
                  <div>
                    <div className="mb-1.5 font-semibold text-slate-300">{t("クイックリンク")}</div>
                    <div className="space-y-1.5">
                      {(service.quickLinks ?? []).map((l) => (
                        <div key={l.url} className="flex items-center gap-1.5">
                          <button
                            onClick={() => navigate(l.url)}
                            className="min-w-0 flex-1 truncate rounded-xl bg-slate-800 px-3 py-2 text-left hover:bg-slate-700"
                          >
                            {t(l.label)}
                          </button>
                          <button
                            onClick={() => addFav(l.url, t(l.label))}
                            className="rounded-lg bg-slate-800 px-2 py-2 text-slate-300 hover:bg-slate-700"
                            title={t("お気に入りに追加")}
                          >
                            <LucideGlyph name="star" size={14} color="#94a3b8" />
                          </button>
                        </div>
                      ))}
                      {(service.quickLinks ?? []).length === 0 && (
                        <p className="text-slate-500">{t("クイックリンクはまだありません。")}</p>
                      )}
                    </div>
                  </div>
                  {topUsed.length > 0 && (
                    <div>
                      <div className="mb-1.5 font-semibold text-slate-300">{t("よく使うページ")}</div>
                      <div className="space-y-1.5">
                        {topUsed.map(([url, n]) => (
                          <button
                            key={url}
                            onClick={() => navigate(url)}
                            className="block w-full truncate rounded-xl bg-slate-800 px-3 py-2 text-left hover:bg-slate-700"
                            title={url}
                          >
                            {url}
                            <span className="ml-1 text-slate-500">×{n}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="mb-1.5 font-semibold text-slate-300">{t("URLを直接開く")}</div>
                    <div className="flex gap-1.5">
                      <input
                        value={urlInput}
                        onChange={(e) => setUrlInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") submitUrl();
                        }}
                        placeholder="https://…"
                        aria-label={t("URLを直接開く")}
                        className="min-w-0 flex-1 rounded-lg bg-slate-800 px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 outline-none ring-sky-600 focus:ring-2"
                      />
                      <button
                        onClick={submitUrl}
                        className="rounded-lg bg-sky-600 px-3 py-2 font-medium text-white hover:bg-sky-500"
                      >
                        {t("開く")}</button>
                    </div>
                  </div>
                </div>
              )}
              {panelTab === "favs" && (
                <div className="space-y-2">
                  <button
                    onClick={() => addFav(currentUrl, currentUrl)}
                    disabled={isFav}
                    className="w-full rounded-xl bg-sky-600 px-3 py-2 font-medium text-white hover:bg-sky-500 disabled:bg-slate-700 disabled:text-slate-400"
                  >
                    {isFav ? t("このページは登録済みです") : t("今のページをお気に入りに追加")}</button>
                  {favs.length === 0 && (
                    <p className="text-slate-500">{t("お気に入りはまだありません。")}</p>
                  )}
                  {favs.map((f) => (
                    <div key={f.url} className="flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2">
                      <button
                        onClick={() => navigate(f.url)}
                        className="min-w-0 flex-1 truncate text-left hover:text-sky-300"
                        title={f.url}
                      >
                        {f.label}
                      </button>
                      <button
                        onClick={() => removeFav(f.url)}
                        className="shrink-0 rounded bg-slate-700 px-1.5 py-0.5 text-slate-300 hover:bg-slate-600"
                        title={t("削除")}
                      >
                        <LucideGlyph name="x" size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {panelTab === "history" && (
                <div className="space-y-2">
                  {history.length > 0 && (
                    <button
                      onClick={() => {
                        setHistory([]);
                        saveJson(`${storeBase}.hist`, []);
                      }}
                      className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-slate-300 hover:bg-slate-700"
                    >
                      {t("履歴をすべて消す")}</button>
                  )}
                  {history.length === 0 && (
                    <p className="text-slate-500">{t("履歴はまだありません。")}</p>
                  )}
                  {history.map((h, i) => (
                    <div key={`${h.url}-${i}`} className="flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2">
                      <button
                        onClick={() => navigate(h.url)}
                        className="min-w-0 flex-1 truncate text-left hover:text-sky-300"
                        title={h.url}
                      >
                        {h.url}
                      </button>
                      <span className="shrink-0 text-[10px] text-slate-500">
                        {new Date(h.at).toLocaleDateString()}
                      </span>
                      <button
                        onClick={() => {
                          const next = history.filter((_, j) => j !== i);
                          setHistory(next);
                          saveJson(`${storeBase}.hist`, next);
                        }}
                        className="shrink-0 rounded bg-slate-700 px-1.5 py-0.5 text-slate-300 hover:bg-slate-600"
                        title={t("削除")}
                      >
                        <LucideGlyph name="x" size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {panelTab === "memo" && (
                <div className="flex h-full flex-col gap-2">
                  <p className="text-slate-400">
                    {t("このサービス用のメモです。この端末の中だけに保存されます。")}</p>
                  <textarea
                    value={memo}
                    onChange={(e) => {
                      setMemo(e.target.value);
                      saveJson(`${storeBase}.memo`, e.target.value);
                    }}
                    className="min-h-40 flex-1 resize-none rounded-xl bg-slate-800 p-3 text-sm text-slate-100 outline-none ring-sky-600 focus:ring-2"
                    placeholder={t("メモを書く")}
                    aria-label={t("メモを書く")}
                  />
                </div>
              )}
              {panelTab === "settings" && (
                <div className="space-y-4">
                  <div>
                    <div className="mb-1.5 font-semibold text-slate-300">{t("今のページ")}</div>
                    <p className="break-all rounded-xl bg-slate-800 px-3 py-2 text-[11px] text-slate-300">{currentUrl}</p>
                    <div className="mt-1.5 flex gap-1.5">
                      <button
                        onClick={() => {
                          void navigator.clipboard
                            ?.writeText(currentUrl)
                            .then(() => {
                              setCopied(true);
                              window.setTimeout(() => setCopied(false), 1500);
                            })
                            .catch(() => {});
                        }}
                        className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-slate-200 hover:bg-slate-700"
                      >
                        {copied ? t("コピーしました") : t("URLをコピー")}</button>
                      <button
                        onClick={() => navigate(currentUrl)}
                        className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-slate-200 hover:bg-slate-700"
                      >
                        {t("前回のページを開く")}</button>
                    </div>
                  </div>
                  {service.mobileUrl && (
                    <div>
                      <div className="mb-1.5 font-semibold text-slate-300">{t("表示するサイト")}</div>
                      <div className="flex overflow-hidden rounded-lg bg-slate-800 text-xs">
                        <button
                          onClick={() => switchDisplayMode("pc")}
                          className={`flex-1 px-3 py-2 ${displayMode === "pc" ? "bg-sky-600 text-white" : "text-slate-300"}`}
                        >
                          {t("PCサイト")}</button>
                        <button
                          onClick={() => switchDisplayMode("phone")}
                          className={`flex-1 px-3 py-2 ${displayMode === "phone" ? "bg-sky-600 text-white" : "text-slate-300"}`}
                        >
                          {t("スマホサイト")}</button>
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="mb-1.5 font-semibold text-slate-300">{t("起動時に開くページ")}</div>
                    <div className="space-y-1.5">
                      {(
                        [
                          ["default", t("サービスのトップ")],
                          ["last", t("前回のページ")],
                          ["custom", t("指定したページ")],
                        ] as [StartMode, string][]
                      ).map(([v, label]) => (
                        <label key={v} className="flex items-center gap-2 rounded-xl bg-slate-800 px-3 py-2">
                          <input
                            type="radio"
                            name="svc-start"
                            checked={startSel === v}
                            onChange={() => setStartSel(v)}
                            className="accent-sky-500"
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                      {startSel === "custom" && (
                        <select
                          value={startCustom}
                          onChange={(e) => setStartCustom(e.target.value)}
                          className="w-full rounded-lg bg-slate-800 px-2.5 py-2 text-xs text-slate-100 outline-none ring-sky-600 focus:ring-2"
                          aria-label={t("指定したページ")}
                        >
                          <option value="">{t("選んでください")}</option>
                          {(service.quickLinks ?? []).map((l) => (
                            <option key={l.url} value={l.url}>
                              {t(l.label)}
                            </option>
                          ))}
                          {favs.map((f) => (
                            <option key={f.url} value={f.url}>
                              {f.label}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        onClick={applyStartSettings}
                        className="rounded-lg bg-sky-600 px-3 py-1.5 font-medium text-white hover:bg-sky-500"
                      >
                        {t("保存する")}</button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
