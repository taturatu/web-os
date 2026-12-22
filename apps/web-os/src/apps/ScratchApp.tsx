import { useCallback, useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { useLocal } from "./packs/shared";
import { getTransportEngine, hasManualEngineChoice, type TransportEngine } from "../lib/proxy";
import { useDevMode } from "../lib/devMode";
import { importDownloadBytesToVfs, importDownloadToVfs } from "../lib/download";
import ProxyFrame, { type ProxyFrameHandle, type ProxyProbe } from "../components/ProxyFrame";
import ProxyProgressBar from "../components/ProxyProgress";

import { t } from "../lib/i18n";
import "./i18n/ScratchApp";
import { I18nText } from "../components/I18nText";
/**
 * Scratch — the OFFICIAL Scratch editor (scratch.mit.edu), loaded
 * through the Web OS Ultraviolet/Wisp proxy (the same stack the
 * Browser app uses).
 *
 * Why the proxy: the official editor sends
 * `X-Frame-Options: SAMEORIGIN`, so it can never be framed directly.
 * Through the proxy the page is served from the proxy origin, the
 * framing block does not apply, and the full editor (block palette,
 * stage, sounds, costumes) runs inside this window.
 *
 * (A previous build embedded the third-party TurboWarp editor
 * instead; the user explicitly rejected that — this must be the real
 * Scratch.)
 *
 * Since the origin isolation (2026-11-27) the editor document lives
 * on the proxy origin inside a ProxyFrame: boot detection runs on
 * host probe events, UV error pages are healed by the host
 * (autoHeal), and the .sb3 save bridge is a host→shell Blob hand-off.
 *
 * Projects are NOT stored by Web OS and no Scratch account is used:
 * save/load via the editor's File menu （ファイル → コンピューターに
 * 保存する / 読み込む) as .sb3 files on the device.
 */
const EDITOR_URL = "https://scratch.mit.edu/projects/editor/";
/** Engine that last booted the editor successfully (either can be flaky
 * for this many-chunk app: libcurl sessions can degrade, epoxy is
 * HTTP/2-multiplexed but some hosts cut it). */
const ENGINE_KEY = "webos.scratchEngine";
const BOOT_SELECTORS = ["svg.blocklySvg", "canvas"];

type ProxyState = "starting" | "ready" | "error";

const BLOCK_GUIDE: { color: string; name: string; desc: string }[] = [
  { color: "bg-sky-600", name: t("動き"), desc: t("スプライトを動かす・回す・座標を指定する") },
  { color: "bg-purple-600", name: t("見た目"), desc: t("セリフを言う・コスチュームや大きさを変える") },
  { color: "bg-pink-600", name: t("音"), desc: t("音を鳴らす・録音した音を使う") },
  { color: "bg-amber-500", name: t("イベント"), desc: t("旗が押されたとき・キー入力などのきっかけ") },
  { color: "bg-orange-500", name: t("制御"), desc: t("繰り返し・もし〜なら・待つ") },
  { color: "bg-cyan-600", name: t("調べる"), desc: t("触れたかどうか・マウスの位置など") },
  { color: "bg-emerald-600", name: t("演算"), desc: t("計算・乱数・文字の操作") },
  { color: "bg-red-500", name: t("変数"), desc: t("変数とリストを作って値を覚える") },
  { color: "bg-rose-700", name: t("ブロック定義"), desc: t("自分だけのブロックを作る") },
];

export default function ScratchApp() {
  const dev = useDevMode();
  const rootRef = useRef<HTMLDivElement>(null);
  const [panel, setPanel] = useState<"guide" | "memo" | "projects" | null>(null);
  // Project-ID opener: URL of the editor document currently mounted
  // (blank editor by default, or a specific project's editor).
  const [editorUrl, setEditorUrl] = useState(EDITOR_URL);
  const [projectInput, setProjectInput] = useState("");
  const [projectError, setProjectError] = useState("");
  const [projectHistory, setProjectHistory] = useLocal<string[]>("webos.scratch.projectHistory.v1", []);
  const [saveLog, setSaveLog] = useLocal<{ name: string; at: number }[]>("webos.scratch.saveLog.v1", []);
  const [memo, setMemo] = useLocal("webos.scratch.memo.v1", "");
  const [visits, setVisits] = useLocal("webos.scratch.visits.v1", { count: 0, last: 0 });
  const [workStored, setWorkStored] = useLocal("webos.scratch.work.v1", { day: "", seconds: 0 });
  const [workSec, setWorkSec] = useState(0);
  const [workRunning, setWorkRunning] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [bootSec, setBootSec] = useState(0);
  const [proxyState, setProxyState] = useState<ProxyState>("starting");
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

  const [initialEngine] = useState<TransportEngine>(() => {
    try {
      const remembered = localStorage.getItem(ENGINE_KEY) as TransportEngine | null;
      if (!hasManualEngineChoice() && remembered && remembered !== getTransportEngine()) {
        attemptRef.current = 1;
        appliedEngineRef.current = remembered;
        return remembered;
      }
    } catch { /* ignore */ }
    return getTransportEngine();
  });

  // --- .sb3 save bridge -------------------------------------------------
  // The editor's "Save to your computer" creates a blob and clicks an
  // <a download> for it. The host (same origin as the editor) fetches
  // the blob in the frame's realm and posts it here; the shell then
  // re-issues the download from this top-level document, where a blob
  // download is handled natively, and mirrors the project into the
  // VFS 「ダウンロード」 folder. The host reads the bytes itself and
  // passes them along whenever it can: reading a cross-realm blob
  // from this document can stall indefinitely.
  const handleSaveBlob = useCallback((name: string, blob: Blob, bytes?: Uint8Array) => {
    const filename = name || "Scratch Project.sb3";
    setSaveLog((prev) => [{ name: filename, at: Date.now() }, ...prev].slice(0, 10));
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
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch { /* ignore */ }
  }, [setSaveLog]);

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

  // --- Project-ID opener (shell-side only; still the official editor) --
  const currentProjectId = editorUrl.match(/projects\/(\d+)\/editor/)?.[1] ?? "";
  const openProject = useCallback((raw: string) => {
    const trimmed = raw.trim();
    const fromUrl = trimmed.match(/projects\/(\d+)/)?.[1];
    const id = fromUrl ?? (/^\d{1,12}$/.test(trimmed) ? trimmed : "");
    if (!id) {
      setProjectError(t("作品IDが見つかりませんでした。数字のIDか作品ページのURLを入れてください"));
      return;
    }
    setProjectError("");
    setProjectHistory((h) => [id, ...h.filter((x) => x !== id)].slice(0, 8));
    setEditorUrl(`https://scratch.mit.edu/projects/${id}/editor/`);
    bootedRef.current = false;
    startedAtRef.current = Date.now();
    setBooted(false);
    setSlow(false);
    setMountKey((k) => k + 1);
  }, [setProjectHistory]);
  const openBlankEditor = useCallback(() => {
    setProjectError("");
    setEditorUrl(EDITOR_URL);
    bootedRef.current = false;
    startedAtRef.current = Date.now();
    setBooted(false);
    setSlow(false);
    setMountKey((k) => k + 1);
  }, []);

  // --- B05: 枠側の機能（エディタ本体には触らない） -----------------------
  useEffect(() => {
    setVisits((v) => ({ count: v.count + 1, last: Date.now() }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!workRunning) return;
    const iv = window.setInterval(() => setWorkSec((s) => s + 1), 1000);
    return () => window.clearInterval(iv);
  }, [workRunning]);
  useEffect(() => {
    if (booted) return;
    const iv = window.setInterval(() => setBootSec(Math.floor((Date.now() - startedAtRef.current) / 1000)), 1000);
    return () => window.clearInterval(iv);
  }, [booted, mountKey]);
  const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const toggleWork = () => {
    if (workRunning) {
      const day = todayStr();
      setWorkStored((w) => ({ day, seconds: (w.day === day ? w.seconds : 0) + workSec }));
      setWorkSec(0);
      setWorkRunning(false);
    } else {
      setWorkRunning(true);
    }
  };
  const workTodayTotal = (workStored.day === todayStr() ? workStored.seconds : 0) + workSec;
  const fmtClock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const toggleFullscreen = () => {
    try {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void rootRef.current?.requestFullscreen();
    } catch { /* fullscreen unavailable */ }
  };
  const switchEngine = () => {
    const other: TransportEngine =
      (appliedEngineRef.current ?? getTransportEngine()) === "libcurl" ? "epoxy" : "libcurl";
    appliedEngineRef.current = other;
    frameRef.current?.setEngine(other);
    frameRef.current?.reloadFrame();
    bootedRef.current = false;
    startedAtRef.current = Date.now();
    setBooted(false);
  };
  const reloadWithConfirm = () => {
    if (booted && !confirmReload) {
      setConfirmReload(true);
      window.setTimeout(() => setConfirmReload(false), 3000);
      return;
    }
    setConfirmReload(false);
    reload();
  };

  // Boot detection + 90s engine watchdog on host probes.
  const handleProbe = useCallback((probe: ProxyProbe) => {
    if (bootedRef.current) return;
    if (BOOT_SELECTORS.some((sel) => probe.selectors[sel])) {
      bootedRef.current = true;
      setBooted(true);
      // Remember which engine actually booted the editor.
      if (appliedEngineRef.current) {
        try { localStorage.setItem(ENGINE_KEY, appliedEngineRef.current); } catch { /* ignore */ }
      }
      return;
    }
    // Watchdog: the editor is ~100 requests; if it has not booted in
    // 90s on this engine (degraded session / stalled chunks), switch
    // to the other engine once and reload.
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
  }, []);

  useEffect(() => {
    if (proxyState !== "ready" || booted) return;
    setSlow(false);
    const t = window.setTimeout(() => setSlow(true), 30000);
    return () => window.clearTimeout(t);
  }, [proxyState, booted, mountKey]);

  return (
    <div ref={rootRef} className="flex h-full flex-col bg-slate-50 dark:bg-slate-900">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
        <span className="text-sm">🐱</span>
        <span className="font-semibold text-slate-800 dark:text-slate-100">Scratch</span>
        <span className="hidden text-slate-500 dark:text-slate-400 md:inline">
          {dev
            ? t("（公式 Scratch エディタ / プロキシ経由）")
            : t("（公式 Scratch エディタ）")}</span>
        <span className="flex-1" />
        <span className="hidden text-slate-500 lg:inline">
          {t("保存はエディタの「ファイル → コンピューターに保存する」（.sb3）")}</span>
        <button
          className={`rounded px-2 py-1 text-slate-800 dark:text-slate-100 ${panel === "guide" ? "bg-sky-600" : "bg-slate-700 hover:bg-slate-600"}`}
          onClick={() => setPanel((p) => (p === "guide" ? null : "guide"))}
        >
          {<I18nText jp={"ガイド"} />}</button>
        <button
          className={`rounded px-2 py-1 text-slate-800 dark:text-slate-100 ${panel === "memo" ? "bg-sky-600" : "bg-slate-700 hover:bg-slate-600"}`}
          onClick={() => setPanel((p) => (p === "memo" ? null : "memo"))}
        >
          {<I18nText jp={"メモ"} />}</button>
        <button
          className={`rounded px-2 py-1 text-slate-800 dark:text-slate-100 ${panel === "projects" ? "bg-sky-600" : "bg-slate-700 hover:bg-slate-600"}`}
          onClick={() => setPanel((p) => (p === "projects" ? null : "projects"))}
        >
          {<I18nText jp={"作品ID"} />}</button>
        {currentProjectId && (
          <span className="hidden rounded bg-sky-100 px-1.5 py-0.5 text-[11px] font-medium text-sky-800 dark:bg-sky-900/60 dark:text-sky-200 md:inline">
            {t("今開いている作品")}: {currentProjectId}
          </span>
        )}
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600"
          onClick={toggleWork}
          title={t("作業時間をはかる")}
        >
          {workRunning ? <span className="inline-flex items-center gap-1"><LucideGlyph name="timer" size={12} /> {fmtClock(workSec)}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="timer" size={12} /> {t("作業タイマー")}</span>}</button>
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600"
          onClick={toggleFullscreen}
        >
          {<I18nText jp={"全画面"} />}</button>
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600"
          onClick={switchEngine}
          title={t("読み込みが進まないときに切り替えます")}
        >
          {dev ? t("⇄ 回線切替") : t("⇄ 切替")}</button>
        <button
          className={`rounded px-2 py-1 text-slate-800 dark:text-slate-100 ${confirmReload ? "bg-red-600" : "bg-slate-700 hover:bg-slate-600"}`}
          onClick={reloadWithConfirm}
          title={t("エディタを再読み込み")}
        >
          {confirmReload ? t("本当に再読み込み？") : t("↻ 再読み込み")}</button>
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600"
          onClick={() => window.open(EDITOR_URL, "_blank", "noopener")}
          title={t("Scratch公式エディタを新しいタブで開く")}
        >
          {<I18nText jp={"公式サイト"} />}</button>
      </div>
      {panel === "guide" && (
        <div className="max-h-64 overflow-y-auto border-b border-slate-300 dark:border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
          <div className="mb-1 font-semibold text-slate-800 dark:text-slate-100">{t("ブロックの種類")}</div>
          <div className="grid grid-cols-1 gap-1 md:grid-cols-3">
            {BLOCK_GUIDE.map((b) => (
              <div key={b.name} className="flex items-start gap-2 rounded bg-slate-100 dark:bg-slate-900/60 px-2 py-1">
                <span className={`mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${b.color}`}>{b.name}</span>
                <span>{b.desc}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 font-semibold text-slate-800 dark:text-slate-100">{t("保存と読み込み")}</div>
          <p>{t("作った作品はエディタの「ファイル → コンピューターに保存する」で .sb3 ファイルとして保存されます（この端末のダウンロードにも残ります）。続きから作るときは「ファイル → コンピューターから読み込む」でそのファイルを選んでください。")}</p>
          <div className="mt-2 font-semibold text-slate-800 dark:text-slate-100">{t("よく使う操作")}</div>
          <p>{t("緑の旗＝スタート、赤いボタン＝止める。ブロックを右クリックすると複製や削除ができます。ステージ下のスプライト一覧でキャラクターを切り替えます。")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <a className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600" href="https://scratch.mit.edu/" target="_blank" rel="noreferrer">{t("Scratch 公式サイト")}</a>
            <a className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600" href="https://scratch.mit.edu/ideas" target="_blank" rel="noreferrer">{t("アイデア（作り方のヒント）")}</a>
            <a className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600" href="https://scratch.mit.edu/explore/projects/all" target="_blank" rel="noreferrer">{t("みんなの作品")}</a>
          </div>
          <p className="mt-2 text-slate-500">
            {t("開いた回数")}: {visits.count}{visits.last ? ` ／ ${t("前回")}: ${new Date(visits.last).toLocaleDateString()}` : ""} ／ {t("今日の作業時間")}: {fmtClock(workTodayTotal)}
          </p>
        </div>
      )}
      {panel === "memo" && (
        <div className="border-b border-slate-300 dark:border-slate-700 bg-slate-800/80 px-3 py-2">
          <div className="mb-1 text-xs font-semibold text-slate-700 dark:text-slate-200">{t("プロジェクトメモ（この端末に保存されます）")}</div>
          <textarea
            className="h-24 w-full rounded bg-slate-50 dark:bg-slate-900 p-2 text-sm text-slate-800 dark:text-slate-100 outline-none ring-1 ring-slate-300 dark:ring-slate-700 focus:ring-sky-500"
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            placeholder={t("作りたいもののアイデア、次にやることなど")}
          />
        </div>
      )}
      {panel === "projects" && (
        <div className="max-h-64 overflow-y-auto border-b border-slate-300 dark:border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
          <div className="mb-1 font-semibold text-slate-800 dark:text-slate-100">{t("作品IDで開く")}</div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="h-8 w-64 max-w-full rounded bg-slate-50 px-2 text-sm text-slate-800 outline-none ring-1 ring-slate-300 focus:ring-sky-500 dark:bg-slate-900 dark:text-slate-100 dark:ring-slate-700"
              value={projectInput}
              onChange={(e) => setProjectInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") openProject(projectInput); }}
              placeholder={t("作品ID または 作品ページのURL")}
              inputMode="numeric"
            />
            <button
              className="rounded bg-sky-600 px-2 py-1 text-white hover:bg-sky-500 disabled:opacity-50"
              onClick={() => openProject(projectInput)}
              disabled={!projectInput.trim()}
            >
              {t("開く")}</button>
            <button
              className="rounded bg-slate-700 px-2 py-1 text-slate-800 hover:bg-slate-600 dark:text-slate-100"
              onClick={openBlankEditor}
            >
              {t("新しい作品（空のエディタ）")}</button>
          </div>
          {projectError && <p className="mt-1 text-red-500 dark:text-red-400">{projectError}</p>}
          {projectHistory.length > 0 && (
            <>
              <div className="mt-2 flex items-center gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-100">{t("最近開いた作品")}</span>
                <button
                  className="rounded bg-slate-700 px-1.5 py-0.5 text-[11px] text-slate-800 hover:bg-slate-600 dark:text-slate-100"
                  onClick={() => setProjectHistory([])}
                >
                  {t("履歴を消す")}</button>
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {projectHistory.map((id) => (
                  <span key={id} className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${id === currentProjectId ? "bg-sky-600 text-white" : "bg-slate-100 text-slate-700 dark:bg-slate-900/60 dark:text-slate-200"}`}>
                    <button onClick={() => openProject(id)} title={id}>{id}</button>
                    <button
                      onClick={() => setProjectHistory((h) => h.filter((x) => x !== id))}
                      title={t("履歴から削除")}
                      aria-label={t("履歴から削除")}
                    >
                      ×</button>
                  </span>
                ))}
              </div>
            </>
          )}
          <div className="mt-2 font-semibold text-slate-800 dark:text-slate-100">{t("最近保存した .sb3")}</div>
          {saveLog.length === 0 ? (
            <p className="text-slate-500">{t("まだ保存の記録がありません（エディタで保存するとここに残ります）")}</p>
          ) : (
            <ul className="mt-0.5 space-y-0.5">
              {saveLog.map((s, i) => (
                <li key={`${s.at}-${i}`} className="flex flex-wrap gap-2">
                  <span>{s.name}</span>
                  <span className="text-slate-500">{new Date(s.at).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="relative flex-1">
        {proxyState === "error" ? (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-slate-900 px-6 text-center text-slate-600 dark:text-slate-300">
            <div className="text-4xl">🐱</div>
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
                  <div className="flex items-center gap-2 rounded-full bg-slate-900/85 py-1.5 pl-2.5 pr-3 text-slate-700 dark:text-slate-200 shadow-lg">
                    <span className="text-base leading-none">🐱</span>
                    <span className="text-xs">
                      {proxyState === "starting"
                        ? dev
                          ? t("プロキシを準備中…")
                          : t("読み込み中…")
                        : t("Scratch エディタを読み込み中…")}
                    </span>
                    {bootSec > 0 && <span className="text-[11px] text-slate-500 dark:text-slate-400">{bootSec}{t("秒経過")}</span>}
                  </div>
                  {slow && proxyState === "ready" && (
                    <div className="max-w-sm rounded-xl bg-slate-900/85 px-3 py-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 shadow-lg">
                      {dev
                        ? t("エディタは大きいため、プロキシ経由では起動に1〜2分かかることがあります。そのままお待ちください。")
                        : t("エディタは大きいため、起動に1〜2分かかることがあります。そのままお待ちください。")}
                    </div>
                  )}
                </div>
              </>
            )}
            <ProxyFrame
              key={mountKey}
              ref={frameRef}
              initialUrl={editorUrl}
              initialEngine={initialEngine}
              bridge="scratch"
              autoHeal
              probeSelectors={BOOT_SELECTORS}
              probeIntervalMs={3000}
              allow="autoplay; fullscreen; clipboard-write; microphone; camera"
              title="Scratch (official editor)"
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
      </div>
    </div>
  );
}
