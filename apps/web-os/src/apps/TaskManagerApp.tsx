import { useEffect, useRef, useState } from "react";
import { useWindowManager } from "../wm/WindowManager";
import { usePhoneLayout } from "../lib/phoneLayout";
import AppIcon from "../components/AppIcon";

import { t } from "../lib/i18n";
import "./i18n/TaskManagerApp";
import {
  browsePathAvailable,
  getPathMode,
  getTransportEngine,
  hasManualEngineChoice,
} from "../lib/proxy";
import { usePowerPolicy, useVisibilitySnapshot } from "../lib/power";
import { I18nText } from "../components/I18nText";
/**
 * Task Manager (1.1, 2026-11-26): the old CPU/memory meters were
 * Math.random theatre and are gone. Everything shown now is measured:
 *  - FPS from requestAnimationFrame deltas in this tab;
 *  - JS heap from performance.memory (Chrome-family only — the row
 *    simply does not exist where the API is unavailable);
 *  - window list/count from the real window manager state;
 *  - uptime from performance.timeOrigin / performance.now().
 * Values that cannot be measured are not displayed at all.
 */

type HeapInfo = { usedMB: number; limitMB: number; pct: number } | null;

function readHeap(): HeapInfo {
  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
  if (!mem || !mem.jsHeapSizeLimit) return null;
  return {
    usedMB: mem.usedJSHeapSize / 1048576,
    limitMB: mem.jsHeapSizeLimit / 1048576,
    pct: Math.min(100, (mem.usedJSHeapSize / mem.jsHeapSizeLimit) * 100),
  };
}

function fmtDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return t("{h}時間 {m}分 {sec}秒", { "h": h, "m": m, "sec": sec });
  if (m > 0) return t("{m}分 {sec}秒", { "m": m, "sec": sec });
  return t("{sec}秒", { "sec": sec });
}

type TmSnap = { ts: number; fps: number | null; heapMB: number | null; windows: number };

function loadSnaps(): TmSnap[] {
  try {
    const parsed = JSON.parse(localStorage.getItem("webos.taskmanager.snapshots") ?? "[]") as TmSnap[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** B09: measured-history panel — FPS graph, snapshots, longtask
 * watch, resource/navigation timings and bulk window actions.
 * New key only: webos.taskmanager.snapshots */
function TaskManagerPlusPanel() {
  const wm = useWindowManager();
  const [fpsHist, setFpsHist] = useState<number[]>([]);
  const [intervalSec, setIntervalSec] = useState(1);
  const [snaps, setSnaps] = useState<TmSnap[]>(() => loadSnaps());
  const [longTasks, setLongTasks] = useState(0);
  const [resources, setResources] = useState<{ name: string; ms: number }[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [confirmClearSnaps, setConfirmClearSnaps] = useState(false);

  useEffect(() => {
    let raf = 0;
    let frames = 0;
    let last = performance.now();
    const loop = () => {
      frames += 1;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const timer = setInterval(() => {
      const now = performance.now();
      const fps = Math.round((frames * 1000) / Math.max(1, now - last));
      frames = 0;
      last = now;
      setFpsHist((h) => [...h.slice(-29), fps]);
    }, intervalSec * 1000);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(timer);
    };
  }, [intervalSec]);

  useEffect(() => {
    let obs: PerformanceObserver | null = null;
    try {
      obs = new PerformanceObserver((list) => setLongTasks((n) => n + list.getEntries().length));
      obs.observe({ entryTypes: ["longtask"] });
    } catch {
      obs = null;
    }
    return () => obs?.disconnect();
  }, []);

  const pushLog = (s: string) => setLog((l) => [`${new Date().toLocaleTimeString("ja-JP")} ${s}`, ...l].slice(0, 20));
  const curFps = fpsHist.length ? fpsHist[fpsHist.length - 1] : null;

  const saveSnap = () => {
    const heap = readHeap();
    const snap: TmSnap = { ts: Date.now(), fps: curFps, heapMB: heap ? Math.round(heap.usedMB) : null, windows: wm.windows.length };
    const next = [snap, ...snaps].slice(0, 50);
    setSnaps(next);
    try { localStorage.setItem("webos.taskmanager.snapshots", JSON.stringify(next)); } catch { /* ignore */ }
    pushLog(t("スナップショットを記録しました"));
  };

  const refreshResources = () => {
    const list = performance
      .getEntriesByType("resource")
      .map((e) => ({ name: e.name.split("/").slice(-1)[0] || e.name, ms: Math.round(e.duration) }))
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 8);
    setResources(list);
    pushLog(t("リソース一覧を更新しました"));
  };

  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const maxFps = Math.max(60, ...fpsHist);
  const btn = "rounded-full bg-white/10 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 hover:bg-white/20";
  const btnMain = "rounded-full bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500";

  return (
    <section className="mt-4 rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-bold">{<I18nText jp={"計測パネル"} />}</h2>
        <label className="ml-auto flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
          {t("サンプリング間隔")}
          <select value={intervalSec} onChange={(e) => setIntervalSec(Number(e.target.value))} className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-1 text-xs text-slate-800 dark:text-slate-100">
            <option value={1}>1{t("秒")}</option>
            <option value={2}>2{t("秒")}</option>
            <option value={5}>5{t("秒")}</option>
          </select>
        </label>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl bg-black/25 p-3">
          <div className="flex items-baseline justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t("FPS履歴（直近30サンプル）")}</span>
            <span className="font-mono text-sky-300">{curFps === null ? "—" : `${curFps} fps`}</span>
          </div>
          <div className="mt-2 flex h-16 items-end gap-[2px]">
            {fpsHist.map((v, i) => (
              <div key={i} className="min-w-[3px] flex-1 rounded-t bg-sky-400/80" style={{ height: `${Math.max(4, (v / maxFps) * 100)}%` }} title={`${v} fps`} />
            ))}
            {fpsHist.length === 0 && <p className="text-[11px] text-slate-500">{t("計測中…")}</p>}
          </div>
          <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            {t("ロングタスク検出数（50ms超の処理）")}: <span className="font-mono text-amber-300">{longTasks}</span>
          </p>
          {nav && (
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {t("ページ読込: 応答開始 {ttfb} ms / 読込完了 {load} ms", { ttfb: Math.round(nav.responseStart), load: Math.round(nav.loadEventEnd || nav.duration) })}
            </p>
          )}
        </div>

        <div className="rounded-xl bg-black/25 p-3">
          <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("読み込みが重いリソース")}</h3>
          {resources.length === 0 ? (
            <p className="mt-2 text-[11px] text-slate-500">{t("「更新」を押すと実測の一覧を出します")}</p>
          ) : (
            <ul className="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
              {resources.map((r, i) => (
                <li key={i} className="flex justify-between gap-2"><span className="min-w-0 truncate">{r.name}</span><span className="shrink-0 font-mono">{r.ms} ms</span></li>
              ))}
            </ul>
          )}
          <button type="button" className={`${btn} mt-2`} onClick={refreshResources}>{t("更新")}</button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <button type="button" className={btnMain} onClick={saveSnap}>{<I18nText jp={"今の状態を記録"} />}</button>
        <button type="button" className={btn} onClick={() => { wm.windows.forEach((w) => wm.minimizeWindow(w.id)); pushLog(t("全ウィンドウを最小化しました")); }}>{t("全ウィンドウを最小化")}</button>
        <button type="button" className={btn} onClick={() => { const others = wm.windows.filter((w) => w.id !== wm.activeId); others.forEach((w) => wm.closeWindow(w.id)); pushLog(t("アクティブ以外を {count} 件閉じました", { count: others.length })); }}>{t("アクティブ以外を閉じる")}</button>
        <button type="button" className={btn} onClick={() => { const s = JSON.stringify(snaps, null, 2); void navigator.clipboard?.writeText(s); setMsg(t("記録をコピーしました")); }}>{t("記録をコピー")}</button>
        <button type="button" className={btn} onClick={() => {
          const url = URL.createObjectURL(new Blob([JSON.stringify(snaps, null, 2)], { type: "application/json" }));
          const a = document.createElement("a");
          a.href = url;
          a.download = "webos-taskmanager-snapshots.json";
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
        }}>{t("JSONで保存")}</button>
        {!confirmClearSnaps ? (
          <button type="button" className={btn} disabled={snaps.length === 0} onClick={() => setConfirmClearSnaps(true)}>{t("記録を全削除")}</button>
        ) : (
          <>
            <span className="text-[11px] text-red-300">{t("保存済みの記録 {count} 件を全て削除します。", { count: snaps.length })}</span>
            <button type="button" className="rounded-full bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-600" onClick={() => { setSnaps([]); setConfirmClearSnaps(false); try { localStorage.removeItem("webos.taskmanager.snapshots"); } catch { /* ignore */ } pushLog(t("記録を全削除しました")); }}>{t("本当に全削除")}</button>
            <button type="button" className={btn} onClick={() => setConfirmClearSnaps(false)}>{t("やめる")}</button>
          </>
        )}
      </div>
      {msg && <p className="mt-1 text-[11px] text-emerald-300">{msg}</p>}

      {snaps.length > 0 && (
        <ul className="mt-3 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
          {snaps.slice(0, 10).map((s) => (
            <li key={s.ts} className="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1.5">
              <span>{new Date(s.ts).toLocaleString("ja-JP")}</span>
              <span className="font-mono">{s.fps === null ? "—" : `${s.fps} fps`}</span>
              <span className="font-mono">{s.heapMB === null ? "" : `${s.heapMB} MB`}</span>
              <span>{t("ウィンドウ {count} 個", { count: s.windows })}</span>
              <button type="button" className="ml-auto rounded bg-white/10 px-2 py-0.5 hover:bg-white/20" onClick={() => {
                const next = snaps.filter((x) => x.ts !== s.ts);
                setSnaps(next);
                try { localStorage.setItem("webos.taskmanager.snapshots", JSON.stringify(next)); } catch { /* ignore */ }
              }}>{t("削除")}</button>
            </li>
          ))}
        </ul>
      )}

      {log.length > 0 && (
        <div className="mt-3 rounded-xl bg-black/25 p-3">
          <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("操作ログ")}</h3>
          <ul className="mt-1 space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {log.map((l, i) => <li key={i}>{l}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}

/* ---------- Wave 5: system status (SW / Linux / route) ----------
 * Everything here is read from real browser/OS state at mount (and
 * on demand via 更新）:
 *  - Service Worker registrations via navigator.serviceWorker
 *    .getRegistrations() — scope and worker states are the browser's
 *    own bookkeeping.
 *  - Linux: the shell cannot see inside the isolated linux host, so
 *    the only honest "running" signal is whether a Linux window is
 *    open in the window manager. The distro / CPU / memory rows are
 *    the saved Linux settings (webos.linux.*), shown only when a
 *    value is actually stored.
 *  - Route: the proxy preference getters from lib/proxy plus
 *    navigator.onLine / navigator.connection where available.
 * Values that cannot be obtained are shown as 取得不可， never
 * guessed. */
interface SwRegInfo {
  scope: string;
  state: string;
  controlled: boolean;
  reg: ServiceWorkerRegistration;
}

function readStoredSetting(key: string): string | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null || raw === "") return null;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (typeof parsed === "string") return parsed;
      if (typeof parsed === "number" || typeof parsed === "boolean") return String(parsed);
      return raw;
    } catch {
      return raw;
    }
  } catch {
    return null;
  }
}

function SystemStatusPanel() {
  const wm = useWindowManager();
  const [swRegs, setSwRegs] = useState<SwRegInfo[] | null>(null);
  const [swMsg, setSwMsg] = useState("");
  const [confirmForceAll, setConfirmForceAll] = useState(false);

  const loadSw = async () => {
    if (!("serviceWorker" in navigator)) {
      setSwRegs([]);
      return;
    }
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      setSwRegs(
        regs.map((reg) => ({
          scope: reg.scope,
          state: reg.active
            ? t("有効")
            : reg.waiting
              ? t("待機中（更新待ち）")
              : reg.installing
                ? t("インストール中")
                : t("登録のみ"),
          controlled: !!navigator.serviceWorker.controller,
          reg,
        })),
      );
    } catch {
      setSwRegs([]);
    }
  };

  useEffect(() => {
    void loadSw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const linuxOpen = wm.windows.some((w) => w.appId === "linux");
  const distro = readStoredSetting("webos.linux.distro");
  const cpus = readStoredSetting("webos.linux.cpus");
  const memoryMiB = readStoredSetting("webos.linux.memoryMiB");
  const conn = (navigator as unknown as { connection?: { effectiveType?: string; downlink?: number } }).connection;
  const pathMode = getPathMode();
  const engine = getTransportEngine();

  const row = "flex flex-wrap items-baseline gap-x-2 py-1 text-[11px] text-slate-600 dark:text-slate-300";
  const lbl = "w-28 shrink-0 text-slate-500 dark:text-slate-400";
  const btn = "rounded-full bg-white/10 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 hover:bg-white/20";

  return (
    <section className="mt-4 rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
      <h2 className="text-sm font-bold">{t("🖥️ システム状態")}</h2>

      <h3 className="mt-3 text-xs font-bold text-slate-600 dark:text-slate-300">{t("Service Worker")}</h3>
      {"serviceWorker" in navigator ? (
        swRegs === null ? (
          <p className="py-1 text-[11px] text-slate-500">{t("取得中…")}</p>
        ) : swRegs.length === 0 ? (
          <p className="py-1 text-[11px] text-slate-500">{t("登録されている Service Worker はありません")}</p>
        ) : (
          <ul>
            {swRegs.map((r) => (
              <li key={r.scope} className={row}>
                <span className="min-w-0 flex-1 truncate font-mono" title={r.scope}>{r.scope}</span>
                <span>{r.state}</span>
                <span>{r.controlled ? t("このページを制御中") : t("このページは未制御")}</span>
                <button
                  type="button"
                  className="rounded bg-white/10 px-2 py-0.5 text-[11px] hover:bg-white/20"
                  onClick={() => {
                    void r.reg.update().then(() => {
                      setSwMsg(t("Service Worker の更新を確認しました"));
                      void loadSw();
                    }).catch(() => setSwMsg(t("更新の確認に失敗しました")));
                  }}
                >
                  {t("更新を確認")}</button>
              </li>
            ))}
          </ul>
        )
      ) : (
        <p className="py-1 text-[11px] text-slate-500">{t("取得不可（このブラウザは Service Worker に対応していません）")}</p>
      )}
      {swMsg && <p className="text-[11px] text-emerald-300">{swMsg}</p>}

      <h3 className="mt-3 text-xs font-bold text-slate-600 dark:text-slate-300">{t("Linux")}</h3>
      <div className={row}>
        <span className={lbl}>{t("ウィンドウ")}</span>
        <span>{linuxOpen ? t("開いている（起動状態の詳細はホスト内部のため取得不可）") : t("開いていない")}</span>
      </div>
      {distro && (
        <div className={row}>
          <span className={lbl}>{t("ディストリビューション設定")}</span>
          <span className="font-mono">{distro}</span>
        </div>
      )}
      {cpus && (
        <div className={row}>
          <span className={lbl}>{t("ゲストCPU設定")}</span>
          <span className="font-mono">{cpus}</span>
        </div>
      )}
      {memoryMiB && (
        <div className={row}>
          <span className={lbl}>{t("ゲストメモリ設定")}</span>
          <span className="font-mono">{memoryMiB} MiB</span>
        </div>
      )}

      <h3 className="mt-3 text-xs font-bold text-slate-600 dark:text-slate-300">{t("ブラウザ / 経路情報")}</h3>
      <div className={row}>
        <span className={lbl}>{t("プロキシ経路")}</span>
        <span>
          {pathMode === "auto" ? t("自動") : pathMode === "wisp" ? "Wisp" : t("リレー")}
          {" / "}
          {t("エンジン")}: {engine}
          {hasManualEngineChoice() ? t("（手動で固定）") : t("（自動選択）")}
          {" / "}
          {browsePathAvailable() ? t("リレー経路は利用可能") : t("リレー経路はこのビルドでは無効")}
        </span>
      </div>
      <div className={row}>
        <span className={lbl}>{t("ネットワーク")}</span>
        <span>
          {navigator.onLine ? t("オンライン") : t("オフライン")}
          {conn?.effectiveType ? ` / ${conn.effectiveType}` : ""}
          {typeof conn?.downlink === "number" ? ` / ${t("推定下り")} ${conn.downlink} Mbps` : ""}
        </span>
      </div>
      <div className={row}>
        <span className={lbl}>{t("表示言語")}</span>
        <span className="font-mono">{navigator.language}</span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {!confirmForceAll ? (
          <button
            type="button"
            className="rounded-full bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-600"
            disabled={wm.windows.length === 0}
            onClick={() => setConfirmForceAll(true)}
          >
            {t("全ウィンドウを強制終了")}</button>
        ) : (
          <>
            <span className="text-[11px] text-red-300">
              {t("開いている {count} 個のウィンドウ（このアプリ含む）を全て閉じます。", { count: wm.windows.length })}</span>
            <button
              type="button"
              className="rounded-full bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-600"
              onClick={() => {
                // Force close: the window manager's only removal path
                // is closeWindow (immediate except the macOS theme's
                // 190 ms close animation); there is no separate
                // kill API in the WM, so "force" here means closing
                // every window unconditionally, minimized or not.
                [...wm.windows].forEach((w) => wm.closeWindow(w.id));
                setConfirmForceAll(false);
              }}
            >
              {t("本当に全て強制終了")}</button>
            <button type="button" className={btn} onClick={() => setConfirmForceAll(false)}>
              {t("やめる")}</button>
          </>
        )}
      </div>
    </section>
  );
}

/** Execution policy panel (2026-12-18, A-2): makes the lib/power
 *  suspension state visible — which open windows are currently
 *  suspended because nobody can see them, and which apps are
 *  exempt (VMs / browser keep running by design). */
function PowerPolicyPanel() {
  const wm = useWindowManager();
  const snap = useVisibilitySnapshot();
  const pol = usePowerPolicy();
  const stateLabel = (w: (typeof snap.windows)[number]): string => {
    if (w.exempt) return t("休止の対象外（動き続ける）");
    if (w.suspended) return t("休止中");
    if (!snap.pageVisible) return t("タブが非表示");
    if (w.state === "minimized") return t("最小化（表示中扱い）");
    if (w.state === "otherdesk") return t("別のデスク（表示中扱い）");
    return t("表示中");
  };
  return (
    <section className="mt-4 rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="text-sm font-bold">{t("実行ポリシー")}</h2>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {pol.suspendHidden
            ? t("見えていないウィンドウは休止します（対応アプリのみ）")
            : t("休止はオフです（設定で変更できます）")}
        </span>
        <span className="ml-auto font-mono text-xs text-sky-300">
          {t("休止中 {n} 件", { n: snap.suspendedCount })}
        </span>
      </div>
      {snap.windows.length === 0 ? (
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t("開いているウィンドウはありません")}</p>
      ) : (
        <ul className="mt-2 divide-y divide-white/5">
          {snap.windows.map((w) => {
            const win = wm.windows.find((x) => x.id === w.id);
            return (
              <li key={w.id} className="flex items-center gap-2 py-1.5 text-xs">
                {win && <AppIcon appId={win.appId} size={16} fallback={win.icon} />}
                <span className="min-w-0 flex-1 truncate">{win?.title ?? w.appId}</span>
                <span className={w.suspended ? "text-amber-300" : "text-slate-500 dark:text-slate-400"}>
                  {stateLabel(w)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
        {t("休止はアプリ側が対応している場合だけ効きます（対応済み：ブロック崩し、スネーク、バッテリーの記録など）。Linux・Android・ブラウザなど、止めると意味が無いアプリは常に対象外です。")}
      </p>
    </section>
  );
}

export default function TaskManagerApp() {
  const wm = useWindowManager();
  const phone = usePhoneLayout();
  const [fps, setFps] = useState<number | null>(null);
  const [heap, setHeap] = useState<HeapInfo>(() => readHeap());
  const [nowMs, setNowMs] = useState(() => performance.now());
  const [winQuery, setWinQuery] = useState("");
  const [winSort, setWinSort] = useState<"front" | "title" | "app">("front");
  const framesRef = useRef(0);
  const lastRef = useRef(performance.now());

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      framesRef.current += 1;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const t = setInterval(() => {
      const now = performance.now();
      const elapsed = now - lastRef.current;
      if (elapsed > 0) setFps(Math.round((framesRef.current * 1000) / elapsed));
      framesRef.current = 0;
      lastRef.current = now;
      setHeap(readHeap());
      setNowMs(now);
    }, 1000);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(t);
    };
  }, []);

  const cores = navigator.hardwareConcurrency;
  const deviceMem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;

  // Window list view: text filter (title / app id) + ordering. "front"
  // is the real stacking order (z descending, active window first).
  const shownWindows = wm.windows
    .filter(
      (w) =>
        !winQuery.trim() ||
        w.title.toLowerCase().includes(winQuery.trim().toLowerCase()) ||
        w.appId.toLowerCase().includes(winQuery.trim().toLowerCase()),
    )
    .sort((a, b) => {
      if (winSort === "title") return a.title.localeCompare(b.title);
      if (winSort === "app") return a.appId.localeCompare(b.appId) || b.z - a.z;
      return b.z - a.z;
    });

  return (
    <div className="flex h-full flex-col bg-slate-50 dark:bg-slate-900 p-4 text-slate-800 dark:text-slate-100">
      <h1 className="mb-3 text-base font-bold">{<I18nText jp={"タスクマネージャ"} />}</h1>

      <div className="mb-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <div className="rounded-xl bg-white/5 p-3">
          <div className="text-slate-500 dark:text-slate-400">{t("描画 FPS（実測）")}</div>
          <div className="mt-1 font-mono text-lg text-sky-300">{fps === null ? t("計測中…") : `${fps} fps`}</div>
        </div>
        <div className="rounded-xl bg-white/5 p-3">
          <div className="text-slate-500 dark:text-slate-400">{t("開いているウィンドウ")}</div>
          <div className="mt-1 font-mono text-lg text-sky-300">{wm.windows.length} {t("個")}</div>
        </div>
        <div className="rounded-xl bg-white/5 p-3">
          <div className="text-slate-500 dark:text-slate-400">{t("OS 稼働時間（このタブ）")}</div>
          <div className="mt-1 font-mono text-lg text-sky-300">{fmtDuration(nowMs)}</div>
        </div>
        <div className="rounded-xl bg-white/5 p-3">
          <div className="text-slate-500 dark:text-slate-400">{t("起動時刻")}</div>
          <div className="mt-1 font-mono text-lg text-sky-300">
            {new Date(performance.timeOrigin).toLocaleTimeString("ja-JP")}
          </div>
        </div>
        {heap && (
          <div className="col-span-2 rounded-xl bg-white/5 p-3 sm:col-span-2">
            <div className="flex justify-between text-slate-500 dark:text-slate-400">
              <span>{t("JS ヒープ（実測・performance.memory）")}</span>
              <span className="font-mono text-slate-700 dark:text-slate-200">
                {heap.usedMB.toFixed(0)} MB / {heap.limitMB.toFixed(0)} MB（{heap.pct.toFixed(0)}%）
              </span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-violet-400 transition-all duration-500"
                style={{ width: `${heap.pct}%` }}
              />
            </div>
          </div>
        )}
        <div className="rounded-xl bg-white/5 p-3">
          <div className="text-slate-500 dark:text-slate-400">{t("論理コア数")}</div>
          <div className="mt-1 font-mono text-lg text-sky-300">{cores ?? t("不明")}</div>
        </div>
        <div className="rounded-xl bg-white/5 p-3">
          <div className="text-slate-500 dark:text-slate-400">{t("デバイスメモリ")}</div>
          <div className="mt-1 font-mono text-lg text-sky-300">
            {deviceMem ? t("約 {deviceMem} GB", { "deviceMem": deviceMem }) : t("取得不可")}
          </div>
        </div>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <input
          type="search"
          value={winQuery}
          onChange={(e) => setWinQuery(e.target.value)}
          placeholder={t("ウィンドウ名・アプリIDで絞り込み")}
          className="min-w-0 flex-1 rounded-full bg-white/10 px-3 py-1.5 text-slate-800 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400 placeholder:text-slate-500 dark:text-slate-100 sm:flex-none sm:w-56"
        />
        <label className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
          {t("並び順")}
          <select
            value={winSort}
            onChange={(e) => setWinSort(e.target.value as "front" | "title" | "app")}
            className="rounded bg-slate-100 px-1.5 py-1 text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="front">{t("前面順")}</option>
            <option value="title">{t("タイトル順")}</option>
            <option value="app">{t("アプリ順")}</option>
          </select>
        </label>
        <span className="text-slate-500 dark:text-slate-400">
          {t("{shown} / {total} 件表示", { shown: shownWindows.length, total: wm.windows.length })}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto phone-scroll-x">
        <table className={`w-full text-sm ${phone ? "min-w-[32rem]" : ""}`}>
          <thead>
            <tr className="text-left text-xs text-slate-500 dark:text-slate-400">
              <th className="pb-2 font-medium">{t("ウィンドウ")}</th>
              <th className="pb-2 font-medium">{t("アプリ")}</th>
              <th className="pb-2 font-medium">{t("サイズ")}</th>
              <th className="pb-2 font-medium">{t("状態")}</th>
              <th className="pb-2 text-right font-medium">{t("操作")}</th>
            </tr>
          </thead>
          <tbody>
            {shownWindows.map((w) => (
              <tr key={w.id} className="border-t border-white/5">
                <td className="py-2">
                  <span className="inline-flex items-center gap-2">
                    <AppIcon appId={w.appId} size={19} fallback={w.icon} />
                    {w.title}
                    {w.pinned && (
                      <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-600 dark:text-amber-300">
                        {t("常に前面")}</span>
                    )}
                  </span>
                </td>
                <td className="py-2 text-slate-500 dark:text-slate-400">{w.appId}</td>
                <td className="py-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                  {w.maximized ? t("最大化中") : `${Math.round(w.width)}×${Math.round(w.height)}`}
                </td>
                <td className="py-2 text-slate-500 dark:text-slate-400">
                  {w.closing
                    ? t("終了中")
                    : w.minimized
                      ? t("最小化")
                      : w.maximized
                        ? t("最大化")
                        : wm.activeId === w.id
                          ? t("アクティブ")
                          : t("開いている")}
                </td>
                <td className="py-2 text-right">
                  <button
                    className="mr-1 rounded bg-white/10 px-2 py-1 text-xs hover:bg-white/20"
                    onClick={() => wm.focusWindow(w.id)}
                  >
                    {t("フォーカス")}</button>
                  <button
                    className="mr-1 rounded bg-white/10 px-2 py-1 text-xs hover:bg-white/20"
                    onClick={() => wm.minimizeWindow(w.id)}
                  >
                    {t("最小化")}</button>
                  <button
                    className="rounded bg-red-600/80 px-2 py-1 text-xs hover:bg-red-500"
                    onClick={() => wm.closeWindow(w.id)}
                  >
                    {t("終了")}</button>
                </td>
              </tr>
            ))}
            {wm.windows.length === 0 && (
              <tr>
                <td colSpan={5} className="py-4 text-center text-slate-500">
                  {t("開いているウィンドウはありません")}</td>
              </tr>
            )}
            {wm.windows.length > 0 && shownWindows.length === 0 && (
              <tr>
                <td colSpan={5} className="py-4 text-center text-slate-500">
                  {t("「{query}」に合うウィンドウはありません", { query: winQuery })}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="min-h-0 shrink overflow-y-auto" style={{ maxHeight: "52%" }}>
        <PowerPolicyPanel />
        <TaskManagerPlusPanel />
        <SystemStatusPanel />
      </div>
      <p className="mt-2 text-[11px] text-slate-500">
        {t("※ ブラウザの中で動く OS のため、端末全体の CPU 使用率などブラウザから実測できない値は表示しません。")}</p>
    </div>
  );
}
