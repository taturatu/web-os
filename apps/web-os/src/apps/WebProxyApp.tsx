import { useCallback, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import ProxyFrame, {
  type ProxyFrameHandle,
  type ProxyNav,
} from "../components/ProxyFrame";
import ProxyProgressBar from "../components/ProxyProgress";
import {
  browsePathAvailable,
  getPathMode,
  getTransportEngine,
  setPathMode as setPathModePref,
  type PathMode,
  type TransportEngine,
} from "../lib/proxy";
import { importDownloadBytesToVfs, importDownloadToVfs } from "../lib/download";
import { loadSearchEngine, normalizeInput } from "./browserShared";
import { useLocal } from "./packs/shared";
import { t } from "../lib/i18n";

/**
 * Webプロキシ — a dedicated "open this URL through the proxy" app
 * (owner request, 2026-12-22, modelled on the Opium proxy入口:
 * type a URL, get the page back through the relay instead of
 * direct).
 *
 * This is NOT a new proxy stack. It rides the exact machinery the
 * Browser app already uses — ProxyFrame (bridge "browser") over
 * the isolated proxy origin, Ultraviolet + Wisp (epoxy / libcurl
 * engines) with the relay /browse leg as the alternate path — so
 * every standing route policy applies unchanged and server-side:
 * youtube.com / tiktok.com over the site route still require Pro,
 * muse hosts still 403, and the relay keeps its Origin + gate
 * token checks and SSRF guard. The app only adds the explicit,
 * single-purpose entry point the Browser's general UI does not
 * advertise: a URL box whose one job is "プロキシで開く".
 *
 * Path mode is the Browser's shared preference (lib/proxy
 * webos.pathMode): auto / wisp / relay. On flavors where the
 * browsing relay is pinned off, the relay option is disabled.
 */

type ProxyState = "starting" | "ready" | "error";

interface HistItem {
  url: string;
  at: number;
}

const HISTORY_KEY = "webos.webproxy.history.v1";
const HISTORY_MAX = 30;

const QUICK_LINKS: { label: string; url: string }[] = [
  { label: "Wikipedia（日本語版）", url: "https://ja.wikipedia.org/" },
  { label: "DuckDuckGo", url: "https://html.duckduckgo.com/html/" },
  { label: "Yahoo! JAPAN", url: "https://www.yahoo.co.jp/" },
  { label: "Example Domain", url: "https://example.com/" },
];

export default function WebProxyApp() {
  const frameRef = useRef<ProxyFrameHandle>(null);
  /** URL the mounted frame was opened with (null = start panel). */
  const [target, setTarget] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const [proxyState, setProxyState] = useState<ProxyState>("starting");
  const [proxyError, setProxyError] = useState("");
  const [loading, setLoading] = useState(false);
  const [mountKey, setMountKey] = useState(0);
  const [pathMode, setPathModeState] = useState<PathMode>(() => getPathMode());
  const [switchingPath, setSwitchingPath] = useState(false);
  const [engine, setEngine] = useState<TransportEngine>(() => getTransportEngine());
  const [history, setHistory] = useLocal<HistItem[]>(HISTORY_KEY, []);

  // Own back/forward stack: ProxyFrame reports in-page navigations
  // via onNav (commanded=false); shell-commanded ones are managed
  // here so 戻る/進む never double-push.
  const stackRef = useRef<{ entries: string[]; index: number }>({ entries: [], index: -1 });
  const [canBack, setCanBack] = useState(false);
  const [canForward, setCanForward] = useState(false);
  const syncStackFlags = useCallback(() => {
    const s = stackRef.current;
    setCanBack(s.index > 0);
    setCanForward(s.index >= 0 && s.index < s.entries.length - 1);
  }, []);

  const recordVisit = useCallback(
    (url: string) => {
      if (!/^https?:\/\//i.test(url)) return;
      setHistory((prev) => {
        const next = [{ url, at: Date.now() }, ...prev.filter((h) => h.url !== url)];
        return next.slice(0, HISTORY_MAX);
      });
    },
    [setHistory],
  );

  const pushStack = useCallback(
    (url: string) => {
      const s = stackRef.current;
      if (s.entries[s.index] === url) return;
      s.entries = s.entries.slice(0, s.index + 1);
      s.entries.push(url);
      s.index = s.entries.length - 1;
      syncStackFlags();
    },
    [syncStackFlags],
  );

  const openUrl = useCallback(
    (raw: string) => {
      const url = normalizeInput(raw, loadSearchEngine());
      if (!url || url === "about:newtab") return;
      setAddress(url);
      pushStack(url);
      recordVisit(url);
      if (target === null) {
        setProxyState("starting");
        setProxyError("");
        setTarget(url);
      } else {
        setLoading(true);
        // Drive navigation by changing the frame's target URL —
        // ProxyFrame turns initialUrl changes into navigate
        // commands and defers them until the host is ready (the
        // same pattern the Browser app uses). Re-submitting the
        // URL already targeted goes through the handle instead,
        // since the prop would not change.
        if (url === target) {
          frameRef.current?.navigate(url);
        } else {
          setTarget(url);
        }
      }
    },
    [pushStack, recordVisit, target],
  );

  const goBack = useCallback(() => {
    const s = stackRef.current;
    if (s.index <= 0) return;
    s.index -= 1;
    const url = s.entries[s.index];
    setAddress(url);
    setLoading(true);
    if (url === target) frameRef.current?.navigate(url);
    else setTarget(url);
    syncStackFlags();
  }, [syncStackFlags, target]);

  const goForward = useCallback(() => {
    const s = stackRef.current;
    if (s.index >= s.entries.length - 1) return;
    s.index += 1;
    const url = s.entries[s.index];
    setAddress(url);
    setLoading(true);
    if (url === target) frameRef.current?.navigate(url);
    else setTarget(url);
    syncStackFlags();
  }, [syncStackFlags, target]);

  const reload = useCallback(() => {
    setLoading(true);
    frameRef.current?.reloadFrame();
  }, []);

  const goStart = useCallback(() => {
    setTarget(null);
    setAddress("");
    stackRef.current = { entries: [], index: -1 };
    syncStackFlags();
  }, [syncStackFlags]);

  const handleNav = useCallback(
    (nav: ProxyNav) => {
      setLoading(false);
      if (!nav.realUrl) return;
      setAddress(nav.realUrl);
      if (!nav.commanded) {
        pushStack(nav.realUrl);
        recordVisit(nav.realUrl);
      }
    },
    [pushStack, recordVisit],
  );

  const changePathMode = useCallback(
    async (next: PathMode) => {
      if (next === pathMode || switchingPath) return;
      const prev = pathMode;
      setSwitchingPath(true);
      try {
        await setPathModePref(next);
        await frameRef.current?.setPathMode(next);
        setPathModeState(next);
      } catch {
        try {
          await setPathModePref(prev);
          await frameRef.current?.setPathMode(prev);
        } catch { /* keep the previous mode label */ }
        setPathModeState(prev);
      } finally {
        setSwitchingPath(false);
      }
    },
    [pathMode, switchingPath],
  );

  const switchEngine = useCallback(() => {
    const other: TransportEngine = engine === "libcurl" ? "epoxy" : "libcurl";
    setEngine(other);
    void frameRef.current?.setEngine(other).catch(() => { /* host heals on reload */ });
    frameRef.current?.reloadFrame();
    setLoading(true);
  }, [engine]);

  const retryProxy = useCallback(() => {
    setProxyState("starting");
    setProxyError("");
    setMountKey((k) => k + 1);
  }, []);

  // Downloads raised inside the proxied page: mirror into the VFS
  // ダウンロード folder and re-issue the download from this
  // document (same hand-off the Scratch app uses).
  const handleSaveBlob = useCallback((name: string, blob: Blob, bytes?: Uint8Array) => {
    const filename = name || "download";
    if (bytes && bytes.byteLength > 0) {
      void importDownloadBytesToVfs(bytes, filename, blob.type || undefined);
    } else {
      void importDownloadToVfs(blob, filename);
    }
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch { /* VFS mirror above still keeps the file */ }
  }, []);

  const relayAvailable = browsePathAvailable();

  return (
    <div className="flex h-full flex-col bg-slate-50 dark:bg-slate-900">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-300 px-2.5 py-1.5 dark:border-slate-700">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
          <LucideGlyph name="shield" size={15} />
          {t("Webプロキシ")}
        </span>
        <button
          className="rounded p-1.5 text-slate-600 hover:bg-slate-200 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700"
          onClick={goBack}
          disabled={!canBack || target === null}
          title={t("戻る")}
          aria-label={t("戻る")}
        >
          <LucideGlyph name="chevron-left" size={15} />
        </button>
        <button
          className="rounded p-1.5 text-slate-600 hover:bg-slate-200 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700"
          onClick={goForward}
          disabled={!canForward || target === null}
          title={t("進む")}
          aria-label={t("進む")}
        >
          <LucideGlyph name="chevron-right" size={15} />
        </button>
        <button
          className="rounded p-1.5 text-slate-600 hover:bg-slate-200 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700"
          onClick={reload}
          disabled={target === null}
          title={t("再読み込み")}
          aria-label={t("再読み込み")}
        >
          <LucideGlyph name="rotate-cw" size={15} />
        </button>
        <button
          className="rounded p-1.5 text-slate-600 hover:bg-slate-200 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700"
          onClick={goStart}
          disabled={target === null}
          title={t("スタート画面に戻る")}
          aria-label={t("スタート画面に戻る")}
        >
          <LucideGlyph name="globe" size={15} />
        </button>
        <form
          className="flex min-w-40 flex-1 items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            openUrl(address);
          }}
        >
          <input
            className="h-8 min-w-0 flex-1 rounded-full bg-white px-3 text-sm text-slate-800 outline-none ring-1 ring-slate-300 focus:ring-sky-500 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-600"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder={t("URLを入力（例: example.com）")}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label={t("開きたいサイトのURL")}
          />
          <button
            type="submit"
            className="h-8 shrink-0 rounded-full bg-sky-600 px-3.5 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
            disabled={!address.trim()}
          >
            {t("プロキシで開く")}
          </button>
        </form>
        <label className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          {t("経路")}
          <select
            className="h-8 rounded bg-white px-1.5 text-xs text-slate-700 ring-1 ring-slate-300 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-600"
            value={pathMode}
            disabled={switchingPath}
            onChange={(e) => void changePathMode(e.target.value as PathMode)}
            aria-label={t("プロキシの経路")}
          >
            <option value="auto">{t("自動")}</option>
            <option value="wisp">Wisp</option>
            <option value="relay" disabled={!relayAvailable}>
              {t("リレー")}
            </option>
          </select>
        </label>
        <button
          className="h-8 rounded bg-slate-200 px-2.5 text-xs text-slate-700 hover:bg-slate-300 disabled:opacity-50 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600"
          onClick={switchEngine}
          disabled={target === null}
          title={t("読み込みが進まないときに切り替えます")}
        >
          {t("回線切替")}
        </button>
      </div>

      {/* Body */}
      {target === null ? (
        <div className="flex-1 overflow-y-auto px-4 py-5">
          <div className="mx-auto max-w-xl">
            <div className="flex items-center gap-2 text-lg font-bold text-slate-800 dark:text-slate-100">
              <LucideGlyph name="shield" size={20} />
              {t("URLをプロキシ経由で開く")}
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {t("開きたいサイトのURLを入れると、直接ではなく Web OS のプロキシを通して表示します。そのままでは開けないサイト（学校や職場の制限、フレーム表示の禁止など）を開けることがあります。")}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t("※ YouTube・TikTok をサイト経由で開く場合は Pro が必要です（従来どおり）。")}
            </p>

            <div className="mt-5 text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t("クイックリンク")}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {QUICK_LINKS.map((q) => (
                <button
                  key={q.url}
                  className="rounded-full bg-slate-200 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600"
                  onClick={() => openUrl(q.url)}
                >
                  {q.label}
                </button>
              ))}
            </div>

            <div className="mt-6 flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <LucideGlyph name="history" size={13} />
                {t("最近開いたサイト")}
              </span>
              {history.length > 0 && (
                <button
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-700"
                  onClick={() => setHistory([])}
                >
                  <LucideGlyph name="trash-2" size={11} />
                  {t("履歴を消す")}
                </button>
              )}
            </div>
            {history.length === 0 ? (
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                {t("まだ履歴がありません。URLを入れて開くとここに残ります（この端末のみ）。")}
              </p>
            ) : (
              <ul className="mt-1.5 divide-y divide-slate-200 rounded-lg bg-white ring-1 ring-slate-200 dark:divide-slate-700 dark:bg-slate-800 dark:ring-slate-700">
                {history.map((h) => (
                  <li key={h.url}>
                    <button
                      className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-700/60"
                      onClick={() => openUrl(h.url)}
                    >
                      <span className="min-w-0 flex-1 truncate text-sm text-slate-700 dark:text-slate-100">
                        {h.url}
                      </span>
                      <span className="shrink-0 text-[11px] text-slate-400">
                        {new Date(h.at).toLocaleDateString()}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <div className="relative flex-1">
          {proxyState === "error" ? (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-50 px-6 text-center text-slate-600 dark:bg-slate-900 dark:text-slate-300">
              <LucideGlyph name="shield" size={36} />
              <div className="text-sm">
                {t("プロキシの初期化に失敗しました。")}
                {proxyError && (
                  <span className="mt-1 block text-xs text-slate-500">{proxyError}</span>
                )}
              </div>
              <button
                className="rounded bg-sky-600 px-3 py-1.5 text-sm text-white hover:bg-sky-500"
                onClick={retryProxy}
              >
                {t("再試行")}
              </button>
              <button
                className="rounded bg-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600"
                onClick={goStart}
              >
                {t("スタート画面に戻る")}
              </button>
            </div>
          ) : (
            <>
              {(proxyState === "starting" || loading) && <ProxyProgressBar />}
              <ProxyFrame
                key={mountKey}
                ref={frameRef}
                initialUrl={target}
                bridge="browser"
                autoHeal
                allow="autoplay; fullscreen; clipboard-write; microphone; camera"
                title={t("Webプロキシ")}
                className="h-full w-full border-0"
                onState={(phase, error) => {
                  setProxyState(phase);
                  if (error) setProxyError(error);
                  if (phase === "ready") setLoading(false);
                }}
                onNav={handleNav}
                onOpenTab={(url) => openUrl(url)}
                onSaveBlob={handleSaveBlob}
                onDownloadBlob={(name, blob) => handleSaveBlob(name, blob)}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
