import { useEffect, useRef, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, CHIP, H, IN, ROOT, SEL, beep, getAudioCtx, useLocal, AppHeader, Tabs, Switch } from "./shared";
import { useWindowManager } from "../../wm/WindowManager";
import { listCurrentUserKeys, rawGetItem, rawRemoveItem, rawSetItem } from "../../lib/users";
import { trackShareClick } from "../../lib/activityAnalytics";
import { getBatteryState, readBatteryOnce, subscribeBattery, useAppVisible, type BatteryState } from "../../lib/power";

import { t } from "../../lib/i18n";
import "../i18n/pack-system2";
import { I18nText } from "../../components/I18nText";
/* ---------- 共通ヘルパー ---------- */

function fmtBytes(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return t("取得できません");
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v >= 100 ? 0 : 2)} ${units[i]}`;
}

function fmtUptime(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return t("{h}時間 {m}分 {sec}秒", { "h": h, "m": m, "sec": sec });
}

function fmtDurSec(sec: number): string {
  if (!Number.isFinite(sec)) return "—";
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h > 0) return t("約{h}時間{m}分", { "h": h, "m": m });
  if (m > 0) return t("約{m}分", { "m": m });
  return t("約{total}秒", { "total": total });
}

function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return t("取得できません");
  return v.toFixed(digits);
}

function Bar({ pct, color = "bg-sky-500" }: { pct: number; color?: string }) {
  const p = Math.max(0, Math.min(100, pct));
  return (
    <div className="h-2.5 w-full overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
      <div className={`h-full ${color} transition-all duration-300`} style={{ width: `${p}%` }} />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 py-1.5 text-sm">
      <span className="shrink-0 text-slate-500 dark:text-slate-400">{label}</span>
      <span className="min-w-0 break-all text-right font-medium text-slate-900 dark:text-slate-100">{value}</span>
    </div>
  );
}

function ErrBox({ msg }: { msg: string }) {
  return (
    <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-200">{msg}</div>
  );
}

function NoteBox({ msg }: { msg: string }) {
  return (
    <div className="rounded bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm text-slate-600 dark:text-slate-300">{msg}</div>
  );
}

/* ---------- B09 共通ヘルパー（2026-12-01） ---------- */

function downloadTextFile(name: string, text: string, mime = "text/plain") {
  try {
    const blob = new Blob([text], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch {
    /* download unavailable */
  }
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/60">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/60">
      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-0.5 break-words text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50">{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{sub}</div>}
    </div>
  );
}

function Spark({ values, color = "#38bdf8", min, max, height = 44 }: { values: number[]; color?: string; min?: number; max?: number; height?: number }) {
  if (values.length < 2) return null;
  const lo = min ?? Math.min(...values);
  const hi = max ?? Math.max(...values);
  const range = hi - lo || 1;
  const w = Math.max(values.length - 1, 1) * 6;
  const points = values.map((v, i) => `${i * 6},${height - 4 - ((v - lo) / range) * (height - 8)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="w-full max-w-lg rounded bg-slate-100 dark:bg-slate-900" style={{ height }} preserveAspectRatio="none" aria-hidden="true">
      <polyline fill="none" stroke={color} strokeWidth="1.5" points={points} />
    </svg>
  );
}

/* ================= 1. システムモニタ ================= */

type StorageEst = { usage: number; quota: number } | null;
type SysSnapshot = { at: string; fps: number | null; heapUsed: number | null; heapPct: number | null; windows: number; uptimeSec: number };

export function SysMonitorApp() {
  const wm = useWindowManager();
  const [fps, setFps] = useState<number | null>(null);
  const [mem, setMem] = useState<{ used: number; total: number; limit: number } | null>(null);
  const [memAvail, setMemAvail] = useState<boolean | null>(null);
  const [uptimeMs, setUptimeMs] = useState(0);
  const [est, setEst] = useState<StorageEst>(null);
  const [estErr, setEstErr] = useState("");
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [intervalSec, setIntervalSec] = useLocal<number>("webos.sysmonitor.intervalSec", 1);
  const [fpsTarget, setFpsTarget] = useLocal<number>("webos.sysmonitor.fpsTarget", 60);
  const [heapAlertPct, setHeapAlertPct] = useLocal<number>("webos.sysmonitor.heapAlertPct", 85);
  const [fpsHist, setFpsHist] = useState<number[]>([]);
  const [heapHist, setHeapHist] = useState<number[]>([]);
  const [heapPeak, setHeapPeak] = useState(0);
  const [longTasks, setLongTasks] = useState<{ count: number; totalMs: number; supported: boolean | null }>({ count: 0, totalMs: 0, supported: null });
  const [snapshots, setSnapshots] = useLocal<SysSnapshot[]>("webos.sysmonitor.snapshots", []);
  const [sessionBase, setSessionBase] = useState(0);
  const [alerted, setAlerted] = useState(false);
  const [copied, setCopied] = useState(false);

  // FPS: rAF で実測（1秒ごとのフレーム数）。一時停止中はサンプルを積まない
  useEffect(() => {
    let raf = 0;
    let frames = 0;
    let last = performance.now();
    const loop = (t: number) => {
      frames++;
      if (t - last >= 1000) {
        if (!pausedRef.current) {
          const v = Math.round((frames * 1000) / (t - last));
          setFps(v);
          setFpsHist((h) => [...h.slice(-59), v]);
        }
        frames = 0;
        last = t;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Long Task 監視（PerformanceObserver、対応ブラウザのみ）
  useEffect(() => {
    try {
      const PO = window.PerformanceObserver as unknown as { supportedEntryTypes?: string[] } & typeof PerformanceObserver;
      if (!PO || !(PO.supportedEntryTypes ?? []).includes("longtask")) {
        setLongTasks((s) => ({ ...s, supported: false }));
        return;
      }
      const obs = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        setLongTasks((s) => ({
          count: s.count + entries.length,
          totalMs: s.totalMs + entries.reduce((sum, e) => sum + e.duration, 0),
          supported: true,
        }));
      });
      obs.observe({ entryTypes: ["longtask"] });
      setLongTasks((s) => ({ ...s, supported: true }));
      return () => obs.disconnect();
    } catch {
      setLongTasks((s) => ({ ...s, supported: false }));
    }
  }, []);

  // メモリ・稼働時間・ストレージ推定を更新間隔ごとに取得
  useEffect(() => {
    if (paused) return;
    const tick = () => {
      setUptimeMs(performance.now());
      const m = (performance as unknown as { memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
      if (m) {
        setMemAvail(true);
        setMem({ used: m.usedJSHeapSize, total: m.totalJSHeapSize, limit: m.jsHeapSizeLimit });
        setHeapHist((h) => [...h.slice(-59), (m.usedJSHeapSize / m.jsHeapSizeLimit) * 100]);
        setHeapPeak((p) => Math.max(p, m.usedJSHeapSize));
      } else {
        setMemAvail(false);
      }
      if (navigator.storage && typeof navigator.storage.estimate === "function") {
        navigator.storage
          .estimate()
          .then((e) => {
            setEst({ usage: e.usage ?? 0, quota: e.quota ?? 0 });
            setEstErr("");
          })
          .catch(() => setEstErr(t("ストレージ使用量を取得できませんでした")));
      } else {
        setEstErr(t("このブラウザは StorageManager.estimate() に対応していません"));
      }
    };
    tick();
    const id = setInterval(tick, Math.max(500, intervalSec * 1000));
    return () => clearInterval(id);
  }, [paused, intervalSec]);

  const nav = navigator as unknown as { hardwareConcurrency?: number; deviceMemory?: number };
  const memPct = mem ? (mem.used / mem.limit) * 100 : 0;
  const estPct = est && est.quota > 0 ? (est.usage / est.quota) * 100 : 0;
  const fpsAvg = fpsHist.length ? fpsHist.reduce((s, v) => s + v, 0) / fpsHist.length : null;
  const heapAvg = heapHist.length ? heapHist.reduce((s, v) => s + v, 0) / heapHist.length : null;
  const overAlert = mem !== null && heapAlertPct > 0 && memPct >= heapAlertPct;

  useEffect(() => {
    if (overAlert && !alerted) {
      setAlerted(true);
      beep(660, 0.15, "square", 0.08);
      beep(660, 0.15, "square", 0.08, 0.2);
    }
    if (!overAlert) setAlerted(false);
  }, [overAlert, alerted]);

  const togglePause = () => {
    pausedRef.current = !paused;
    setPaused(!paused);
  };

  const saveSnapshot = () => {
    const snap: SysSnapshot = {
      at: new Date().toLocaleString("ja-JP"),
      fps,
      heapUsed: mem ? mem.used : null,
      heapPct: mem ? Math.round(memPct * 10) / 10 : null,
      windows: wm.windows.length,
      uptimeSec: Math.floor((uptimeMs - sessionBase) / 1000),
    };
    setSnapshots((s) => [snap, ...s].slice(0, 30));
  };

  const copyInfo = async () => {
    const lines = [
      `FPS: ${fps ?? t("計測中")}`,
      t("JSヒープ: {heapText}", { heapText: mem ? t("{used} / 上限 {limit}", { used: fmtBytes(mem.used), limit: fmtBytes(mem.limit) }) : t("取得できません") }),
      t("開いているウィンドウ: {count}", { count: wm.windows.length }),
      t("セッション稼働時間: {uptime}", { uptime: fmtUptime(uptimeMs - sessionBase) }),
      t("論理CPUコア数: {cores}", { cores: nav.hardwareConcurrency ?? t("取得できません") }),
      t("デバイスメモリ概算: {memText}", { memText: nav.deviceMemory ? t("約 {value} GB", { value: nav.deviceMemory }) : t("取得できません") }),
      t("ストレージ使用量: {storageText}", { storageText: est ? `${fmtBytes(est.usage)} / ${fmtBytes(est.quota)}` : t("取得できません") }),
      t("ロングタスク: {count}件 / 累計 {ms} ms", { count: longTasks.count, ms: Math.round(longTasks.totalMs) }),
    ].join("\n");
    if (await copyTextSafe(lines)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("システムモニタ")} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("すべてブラウザ API から取得した実測値です。取得できない項目はその旨を表示します。")}</p>

      <div className="flex flex-wrap items-center gap-2">
        <button className={paused ? BTN : BTN2} onClick={togglePause}>{paused ? <I18nText jp={"再開"} /> : <I18nText jp={"一時停止"} />}</button>
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
          {t("更新間隔")}
          <select className={SEL} value={intervalSec} onChange={(e) => setIntervalSec(Number(e.target.value))} aria-label={t("更新間隔")}>
            {[0.5, 1, 2, 5].map((v) => (
              <option key={v} value={v}>{t("{value}秒", { value: v })}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
          {t("FPS目標")}
          <select className={SEL} value={fpsTarget} onChange={(e) => setFpsTarget(Number(e.target.value))} aria-label={t("FPS目標")}>
            {[30, 60, 90, 120, 144].map((v) => (
              <option key={v} value={v}>{v} FPS</option>
            ))}
          </select>
        </label>
        <button className={BTN2} onClick={() => void copyInfo()}>{copied ? <I18nText jp={"コピーしました"} iconPos="pre" /> : t("表示中の情報をコピー")}</button>
        <button className={BTN2} onClick={saveSnapshot}>{t("スナップショットを保存")}</button>
        <button className={BTN2} onClick={() => { setSessionBase(performance.now()); setUptimeMs(performance.now()); }}>{t("稼働タイマーをリセット")}</button>
        {paused && <span className={CHIP}>{t("一時停止中")}</span>}
      </div>

      {overAlert && (
        <div className="rounded-2xl bg-red-900/70 px-3 py-2 text-sm font-semibold text-red-100">
          {<I18nText jp={"JSヒープ使用率がしきい値 {pct}% に達しました（現在 {now}%）"} params={{ pct: heapAlertPct, now: memPct.toFixed(1) }} />}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("FPS（実測）")} value={fps === null ? t("計測中…") : String(fps)} sub={fpsAvg !== null ? t("平均 {avg} / 目標達成率 {rate}%", { avg: fpsAvg.toFixed(1), rate: Math.min(100, Math.round((fpsAvg / fpsTarget) * 100)) }) : undefined} />
        <Kpi label={t("JSヒープ使用率")} value={mem ? `${memPct.toFixed(1)}%` : t("取得できません")} sub={mem ? t("ピーク {peak}", { peak: fmtBytes(heapPeak) }) : undefined} />
        <Kpi label={t("開いているウィンドウ")} value={String(wm.windows.length)} />
        <Kpi label={t("セッション稼働時間")} value={fmtUptime(uptimeMs - sessionBase)} />
      </div>

      <Section title={t("JSヒープメモリ")}>
        {mem ? (
          <>
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span className="tabular-nums">{fmtBytes(mem.used)} {t("/ 上限")} {fmtBytes(mem.limit)}（{memPct.toFixed(1)}%）</span>
              <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
                {t("警告しきい値")}
                <select className={SEL} value={heapAlertPct} onChange={(e) => setHeapAlertPct(Number(e.target.value))} aria-label={t("警告しきい値")}>
                  {[0, 50, 60, 70, 80, 85, 90, 95].map((v) => (
                    <option key={v} value={v}>{v === 0 ? t("オフ") : `${v}%`}</option>
                  ))}
                </select>
              </label>
            </div>
            <Bar pct={memPct} color={memPct > 85 ? "bg-red-500" : memPct > 60 ? "bg-amber-500" : "bg-emerald-500"} />
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("確保済みヒープ総量:")} {fmtBytes(mem.total)}</div>
            {heapHist.length >= 2 && (
              <div className="mt-2">
                <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("使用率の推移（直近60サンプル）")}</div>
                <Spark values={heapHist} color="#34d399" min={0} max={100} />
                <div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span className={CHIP}>{t("平均 {value}", { value: heapAvg !== null ? `${heapAvg.toFixed(1)}%` : "—" })}</span>
                  <span className={CHIP}>{t("最低 {value}%", { value: Math.min(...heapHist).toFixed(1) })}</span>
                  <span className={CHIP}>{t("最高 {value}%", { value: Math.max(...heapHist).toFixed(1) })}</span>
                  <button className={BTN2} onClick={() => { setHeapHist([]); setHeapPeak(mem.used); }}>{t("履歴を消す")}</button>
                </div>
              </div>
            )}
          </>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {memAvail === false ? t("performance.memory はこのブラウザで利用できません（主に Chromium 系のみ対応）。") : t("計測中…")}
          </p>
        )}
      </Section>

      <Section title={t("FPSの推移")}>
        {fpsHist.length >= 2 ? (
          <>
            <Spark values={fpsHist} color="#38bdf8" min={0} />
            <div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span className={CHIP}>{t("平均 {value}", { value: fpsAvg !== null ? fpsAvg.toFixed(1) : "—" })}</span>
              <span className={CHIP}>{t("最低 {value}", { value: Math.min(...fpsHist) })}</span>
              <span className={CHIP}>{t("最高 {value}", { value: Math.max(...fpsHist) })}</span>
              <button className={BTN2} onClick={() => setFpsHist([])}>{t("履歴を消す")}</button>
            </div>
          </>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">{t("サンプル収集中…")}</p>
        )}
      </Section>

      <div className="grid gap-3 lg:grid-cols-2">
        <Section title={t("ハードウェアと応答性")}>
          <Row label={t("論理CPUコア数 (hardwareConcurrency)")} value={nav.hardwareConcurrency ? String(nav.hardwareConcurrency) : t("取得できません")} />
          <Row label={t("デバイスメモリ概算 (deviceMemory)")} value={nav.deviceMemory ? t("約 {value} GB", { value: nav.deviceMemory }) : t("取得できません")} />
          <Row label={t("ストレージ使用量 (StorageManager)")} value={est ? `${fmtBytes(est.usage)} / ${fmtBytes(est.quota)}（${estPct.toFixed(2)}%）` : t("取得できません")} />
          <Row label={t("ロングタスク件数（50ms超の処理）")} value={longTasks.supported ? t("{count}件", { count: longTasks.count }) : t("取得できません（PerformanceObserver 非対応）")} />
          <Row label={t("ロングタスク累計時間")} value={longTasks.supported ? `${Math.round(longTasks.totalMs)} ms` : t("取得できません")} />
          {est && <div className="mt-2"><Bar pct={estPct} /></div>}
          {estErr && <div className="mt-2"><NoteBox msg={estErr} /></div>}
          {longTasks.count > 0 && (
            <button className={`${BTN2} mt-2`} onClick={() => setLongTasks((s) => ({ ...s, count: 0, totalMs: 0 }))}>{t("ロングタスク集計をリセット")}</button>
          )}
        </Section>

        <Section title={t("開いているウィンドウ")}>
          {wm.windows.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t("ウィンドウがありません")}</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {wm.windows.map((w) => (
                <div key={w.id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-900/70 px-2 py-1.5 text-sm">
                  <span className="min-w-0 flex-1 break-all"><NamedIcon name={w.icon} size={14} /> {w.title}{w.minimized ? t("（最小化中）") : ""}</span>
                  <button className={BTN2} onClick={() => wm.focusWindow(w.id)}>{t("前面へ")}</button>
                  <button className={BTN2} onClick={() => wm.minimizeWindow(w.id)}>{t("最小化")}</button>
                  <button className={BTN2} onClick={() => wm.closeWindow(w.id)}>{t("閉じる")}</button>
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>

      <Section
        title={t("スナップショット")}
        action={snapshots.length > 0 ? (
          <span className="flex gap-2">
            <button className={BTN2} onClick={() => downloadTextFile("sysmonitor-snapshots.json", JSON.stringify(snapshots, null, 2), "application/json")}>{t("JSONで書き出し")}</button>
            <button className={BTN2} onClick={() => setSnapshots([])}>{t("全て消す")}</button>
          </span>
        ) : undefined}
      >
        {snapshots.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだ保存していません。「スナップショットを保存」で今の状態を記録できます。")}</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {snapshots.map((s, i) => (
              <div key={`${s.at}-${i}`} className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-900/70 px-2 py-1.5 text-xs text-slate-200">
                <span className="font-semibold">{s.at}</span>
                <span>FPS: {s.fps ?? "—"}</span>
                <span>{t("ヒープ:")} {s.heapUsed !== null ? fmtBytes(s.heapUsed) : "—"}{s.heapPct !== null ? ` (${s.heapPct}%)` : ""}</span>
                <span>{t("ウィンドウ:")} {s.windows}</span>
                <button className={BTN2} onClick={() => setSnapshots((list) => list.filter((_, j) => j !== i))}>{t("削除")}</button>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

/* ================= 2. ストレージ情報 ================= */

type KeySize = { key: string; bytes: number };
type UsageSample = { at: string; usage: number; quota: number };

export function StorageInfoApp() {
  const [est, setEst] = useState<StorageEst>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [keys, setKeys] = useState<KeySize[]>([]);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);
  const [filter, setFilter] = useState("");
  const [valueFilter, setValueFilter] = useState("");
  const [sortMode, setSortMode] = useLocal<"size" | "name">("webos.storageinfo.sort", "size");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [usageHistory, setUsageHistory] = useLocal<UsageSample[]>("webos.storageinfo.history", []);
  const [testKb, setTestKb] = useState(256);
  const [testInfo, setTestInfo] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let alive = true;
    setErr("");
    if (navigator.storage && typeof navigator.storage.estimate === "function") {
      navigator.storage
        .estimate()
        .then((e) => {
          if (!alive) return;
          const u = e.usage ?? 0;
          const q = e.quota ?? 0;
          setEst({ usage: u, quota: q });
          setUsageHistory((h) => {
            const last = h[h.length - 1];
            if (last && last.usage === u && last.quota === q) return h;
            return [...h.slice(-29), { at: new Date().toLocaleString("ja-JP"), usage: u, quota: q }];
          });
        })
        .catch(() => {
          if (alive) setErr(t("ストレージ使用量を取得できませんでした"));
        });
    } else if (alive) {
      setErr(t("このブラウザは StorageManager.estimate() に対応していません"));
    }
    if (navigator.storage && typeof navigator.storage.persisted === "function") {
      navigator.storage
        .persisted()
        .then((p) => {
          if (alive) setPersisted(p);
        })
        .catch(() => {
          if (alive) setPersisted(null);
        });
    }
    try {
      const list: KeySize[] = listCurrentUserKeys().map((k) => {
        const v = rawGetItem(k) ?? "";
        const bytes = new Blob([k + v]).size;
        return { key: k, bytes };
      });
      list.sort((a, b) => b.bytes - a.bytes);
      setKeys(list);
    } catch {
      setKeys([]);
      setErr(t("localStorage のキー一覧を取得できませんでした"));
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  const requestPersist = async () => {
    setMsg("");
    if (!navigator.storage || typeof navigator.storage.persist !== "function") {
      setMsg(t("このブラウザは storage.persist() に対応していません"));
      return;
    }
    try {
      const ok = await navigator.storage.persist();
      setPersisted(ok);
      setMsg(ok ? t("永続化が許可されました") : t("永続化は許可されませんでした（ブラウザの判断によります）"));
    } catch {
      setMsg(t("永続化リクエストに失敗しました"));
    }
  };

  const recheckPersisted = async () => {
    if (!navigator.storage || typeof navigator.storage.persisted !== "function") {
      setMsg(t("このブラウザは storage.persisted() に対応していません"));
      return;
    }
    try {
      setPersisted(await navigator.storage.persisted());
      setMsg(t("永続化の状態を再確認しました"));
    } catch {
      setMsg(t("永続化の状態を確認できませんでした"));
    }
  };

  const deleteKey = (k: string) => {
    try {
      rawRemoveItem(k);
      setMsg(t("キー「{name}」を削除しました", { name: k }));
    } catch {
      setMsg(t("キーの削除に失敗しました"));
    }
    setConfirmKey(null);
    setTick((v) => v + 1);
  };

  const exportCsv = () => {
    const rows = ["key,bytes", ...keys.map((k) => `"${k.key.replace(/"/g, '""')}",${k.bytes}`)];
    downloadTextFile("storage-keys.csv", rows.join("\n"), "text/csv");
  };

  const exportJson = () => {
    const obj: Record<string, string | null> = {};
    for (const k of keys) obj[k.key] = rawGetItem(k.key);
    downloadTextFile("storage-backup.json", JSON.stringify(obj, null, 2), "application/json");
  };

  const importJson = async (file: File) => {
    try {
      const text = await file.text();
      const obj = JSON.parse(text) as Record<string, unknown>;
      let count = 0;
      for (const [k, v] of Object.entries(obj)) {
        if (typeof v === "string") {
          rawSetItem(k, v);
          count++;
        }
      }
      setMsg(t("{count}件のキーを復元しました", { count }));
      setTick((v) => v + 1);
    } catch {
      setMsg(t("復元に失敗しました（JSON形式を確認してください）"));
    }
  };

  const writeTestData = () => {
    try {
      const payload = "x".repeat(Math.max(1, testKb) * 1024);
      rawSetItem("webos.storageinfo.testdata", payload);
      setTestInfo(t("テストデータを {size} 書き込みました", { size: fmtBytes(new Blob([payload]).size) }));
      setTick((v) => v + 1);
    } catch {
      setTestInfo(t("テストデータの書き込みに失敗しました（容量上限の可能性があります）"));
    }
  };

  const removeTestData = () => {
    try {
      rawRemoveItem("webos.storageinfo.testdata");
      setTestInfo(t("テストデータを削除しました"));
      setTick((v) => v + 1);
    } catch {
      setTestInfo(t("テストデータの削除に失敗しました"));
    }
  };

  const total = keys.reduce((s, k) => s + k.bytes, 0);
  const maxBytes = keys.length ? Math.max(...keys.map((k) => k.bytes)) : 0;
  const estPct = est && est.quota > 0 ? (est.usage / est.quota) * 100 : 0;
  const freeBytes = est ? Math.max(0, est.quota - est.usage) : null;
  const lowSpace = est !== null && est.quota > 0 && estPct >= 90;

  const groups = (() => {
    const map = new Map<string, { bytes: number; count: number }>();
    for (const k of keys) {
      const parts = k.key.split(".");
      const g = parts.length >= 2 ? `${parts[0]}.${parts[1]}` : parts[0];
      const cur = map.get(g) ?? { bytes: 0, count: 0 };
      cur.bytes += k.bytes;
      cur.count++;
      map.set(g, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].bytes - a[1].bytes);
  })();

  const shown = keys
    .filter((k) => !filter || k.key.toLowerCase().includes(filter.toLowerCase()))
    .filter((k) => !valueFilter || (rawGetItem(k.key) ?? "").toLowerCase().includes(valueFilter.toLowerCase()))
    .sort((a, b) => (sortMode === "size" ? b.bytes - a.bytes : a.key.localeCompare(b.key)));

  const usageDelta = usageHistory.length >= 2 ? usageHistory[usageHistory.length - 1].usage - usageHistory[0].usage : null;

  return (
    <div className={ROOT}>
      <AppHeader title={t("ストレージ")} />
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={() => setTick((v) => v + 1)}>{t("更新")}</button>
        <button className={BTN2} onClick={requestPersist}>{t("永続化をリクエスト")}</button>
        <button className={BTN2} onClick={() => void recheckPersisted()}>{t("永続化の状態を再確認")}</button>
      </div>
      {err && <ErrBox msg={err} />}
      {msg && <NoteBox msg={msg} />}
      {lowSpace && (
        <div className="rounded-2xl bg-red-900/70 px-3 py-2 text-sm font-semibold text-red-100">
          {<I18nText jp={"ストレージ使用率が {pct}% です。空き容量が少なくなっています"} params={{ pct: estPct.toFixed(1) }} />}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("このオリジンの使用量")} value={est ? fmtBytes(est.usage) : t("取得できません")} sub={est ? t("上限 {value}", { value: fmtBytes(est.quota) }) : undefined} />
        <Kpi label={t("使用率")} value={est ? `${estPct.toFixed(2)}%` : "—"} />
        <Kpi label={t("空き容量（推定）")} value={freeBytes !== null ? fmtBytes(freeBytes) : "—"} />
        <Kpi label={t("永続化（persisted）")} value={persisted === null ? t("取得できません") : persisted ? t("有効") : t("無効")} sub={persisted ? t("自動削除されにくい状態です") : undefined} />
      </div>
      {est && <Bar pct={estPct} color={lowSpace ? "bg-red-500" : "bg-sky-500"} />}

      <div className="grid gap-3 lg:grid-cols-2">
        <Section title={t("グループ別集計（キーの接頭辞）")}>
          {groups.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t("キーがありません")}</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {groups.slice(0, 12).map(([g, v]) => (
                <div key={g} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-3 text-xs">
                    <span className="min-w-0 break-all text-slate-600 dark:text-slate-300">{g}（{v.count}{t("件")}）</span>
                    <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">{fmtBytes(v.bytes)}</span>
                  </div>
                  <Bar pct={maxBytes > 0 && total > 0 ? (v.bytes / total) * 100 : 0} color="bg-teal-500" />
                  <button className={`${BTN2} mt-1`} onClick={() => setFilter(filter === g ? "" : g)}>
                    {filter === g ? t("絞り込みを解除") : t("このグループで絞り込む")}
                  </button>
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section title={t("使用量の履歴")}>
          {usageHistory.length >= 2 ? (
            <>
              <Spark values={usageHistory.map((s) => s.usage)} color="#2dd4bf" />
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t("最古の記録から {delta} 変化しました", { delta: usageDelta !== null ? `${usageDelta >= 0 ? "+" : "-"}${fmtBytes(Math.abs(usageDelta))}` : "—" })}
              </p>
              <div className="mt-1 max-h-28 overflow-auto text-xs text-slate-500 dark:text-slate-400">
                {[...usageHistory].reverse().slice(0, 8).map((s, i) => (
                  <div key={i} className="flex justify-between gap-2"><span>{s.at}</span><span className="tabular-nums">{fmtBytes(s.usage)}</span></div>
                ))}
              </div>
              <button className={`${BTN2} mt-2`} onClick={() => setUsageHistory([])}>{t("履歴を消す")}</button>
            </>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t("更新を押すたびに使用量を記録します（変化があった時だけ追加）。")}</p>
          )}
        </Section>
      </div>

      <Section title={t("容量テスト（テストデータの書き込み）")}>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
            {t("サイズ")}
            <select className={SEL} value={testKb} onChange={(e) => setTestKb(Number(e.target.value))} aria-label={t("サイズ")}>
              {[64, 256, 1024, 4096].map((v) => (
                <option key={v} value={v}>{v >= 1024 ? `${v / 1024} MB` : `${v} KB`}</option>
              ))}
            </select>
          </label>
          <button className={BTN} onClick={writeTestData}>{t("書き込む")}</button>
          <button className={BTN2} onClick={removeTestData}>{t("テストデータを削除")}</button>
        </div>
        {testInfo && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{testInfo}</p>}
        <p className="mt-1 text-xs text-slate-900 dark:text-slate-500">{t("専用キー webos.storageinfo.testdata にだけ書きます。他のデータには触りません。")}</p>
      </Section>

      <Section
        title={t("localStorage（現ユーザー）キー別サイズ")}
        action={
          <span className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={exportCsv}>{t("CSVで書き出し")}</button>
            <button className={BTN2} onClick={exportJson}>{t("JSONバックアップ")}</button>
            <button className={BTN2} onClick={() => fileRef.current?.click()}>{t("JSONから復元")}</button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ""; }} />
          </span>
        }
      >
        <div className="mb-1 text-sm text-slate-600 dark:text-slate-300">{t("合計")} {fmtBytes(total)} / {keys.length}{t("件")}（{t("表示")} {shown.length}{t("件")}）</div>
        <div className="mb-2 flex flex-wrap gap-2">
          <input className={IN} placeholder={t("キー名で絞り込み")} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t("キー名で絞り込み")} />
          <input className={IN} placeholder={t("値の内容で絞り込み")} value={valueFilter} onChange={(e) => setValueFilter(e.target.value)} aria-label={t("値の内容で絞り込み")} />
          <select className={SEL} value={sortMode} onChange={(e) => setSortMode(e.target.value as "size" | "name")} aria-label={t("並び順")}>
            <option value="size">{t("サイズの大きい順")}</option>
            <option value="name">{t("キー名順")}</option>
          </select>
        </div>
        {shown.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合うキーがありません")}</p>
        ) : (
          <div className="flex flex-col gap-2">
            {shown.map((k) => {
              const val = rawGetItem(k.key) ?? "";
              const isOpen = expanded === k.key;
              return (
                <div key={k.key} className="rounded-xl bg-slate-100 dark:bg-slate-900/70 p-2">
                  <div className="flex min-w-0 items-baseline justify-between gap-3 text-xs">
                    <span className="min-w-0 break-all text-slate-700 dark:text-slate-200">{k.key}</span>
                    <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">{fmtBytes(k.bytes)}</span>
                  </div>
                  <Bar pct={maxBytes > 0 ? (k.bytes / maxBytes) * 100 : 0} color="bg-violet-500" />
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    <button className={BTN2} onClick={() => setExpanded(isOpen ? null : k.key)}>{isOpen ? t("詳細を閉じる") : t("詳細（値を表示）")}</button>
                    <button className={BTN2} onClick={() => void copyTextSafe(val)}>{t("値をコピー")}</button>
                    {confirmKey === k.key ? (
                      <>
                        <button className={BTN} onClick={() => deleteKey(k.key)}>{t("本当に削除する")}</button>
                        <button className={BTN2} onClick={() => setConfirmKey(null)}>{t("やめる")}</button>
                      </>
                    ) : (
                      <button className={BTN2} onClick={() => setConfirmKey(k.key)}>{t("このキーを削除")}</button>
                    )}
                  </div>
                  {isOpen && (
                    <div className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-950 p-2 text-[11px] text-slate-600 dark:text-slate-300">
                      {val.slice(0, 4000)}{val.length > 4000 ? t("…（先頭4000文字まで表示）") : ""}
                      <div className="mt-1 text-slate-900 dark:text-slate-500">{t("値の長さ: {len} 文字", { len: val.length })}</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <p className="mt-2 text-xs text-slate-900 dark:text-slate-500">{t("サイズはキー名＋値の UTF-8 バイト数の概算です。削除したキーは元に戻せません。心配な場合は先にJSONバックアップを取ってください。")}</p>
      </Section>
    </div>
  );
}

/* ================= 3. デバイス情報 ================= */

function getWebGLRenderer(): string {
  try {
    const canvas = document.createElement("canvas");
    const gl = (canvas.getContext("webgl") || canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (!gl) return t("取得できません（WebGL 非対応）");
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (!ext) return t("取得できません（デバッグ拡張なし）");
    const renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as unknown;
    const vendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) as unknown;
    const lose = gl.getExtension("WEBGL_lose_context");
    if (lose) lose.loseContext();
    if (typeof renderer === "string" && renderer) {
      return typeof vendor === "string" && vendor ? `${renderer}（${vendor}）` : renderer;
    }
    return t("取得できません");
  } catch {
    return t("取得できません");
  }
}

type ApiCheck = { name: string; ok: boolean | null; detail: string };

export function DeviceInfoApp() {
  const [online, setOnline] = useState(navigator.onLine);
  const [copied, setCopied] = useState(false);
  const [copyErr, setCopyErr] = useState("");
  const [, setResizeTick] = useState(0);
  const [batteryText, setBatteryText] = useState<string>(t("取得中…"));
  const [itemFilter, setItemFilter] = useState("");
  const [copiedKey, setCopiedKey] = useState("");
  const [apiChecks, setApiChecks] = useState<ApiCheck[]>([]);
  const [copiedApi, setCopiedApi] = useState(false);
  const [checking, setChecking] = useState(false);
  const [mediaCount, setMediaCount] = useState<string>("");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [orientAngle, setOrientAngle] = useState<number | null>(null);
  const [nowText, setNowText] = useState("");
  const [shareMsg, setShareMsg] = useState("");

  useEffect(() => {
    let alive = true;
    // Shared battery read (lib/power, 2026-12-18 A-2) instead of a
    // private getBattery fetch.
    readBatteryOnce().then((b) => {
      if (!alive) return;
      setBatteryText(b ? `${Math.round(b.level * 100)}%${b.charging ? t("（充電中）") : ""}` : t("取得できません"));
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    const rs = () => setResizeTick((v) => v + 1);
    const fs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const oc = () => setOrientAngle(window.screen.orientation ? window.screen.orientation.angle : null);
    oc();
    const clock = window.setInterval(() => setNowText(new Date().toLocaleString("ja-JP")), 1000);
    setNowText(new Date().toLocaleString("ja-JP"));
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    window.addEventListener("resize", rs);
    document.addEventListener("fullscreenchange", fs);
    if (window.screen.orientation) window.screen.orientation.addEventListener("change", oc);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      window.removeEventListener("resize", rs);
      document.removeEventListener("fullscreenchange", fs);
      if (window.screen.orientation) window.screen.orientation.removeEventListener("change", oc);
      window.clearInterval(clock);
    };
  }, []);

  const nav = navigator as unknown as {
    hardwareConcurrency?: number;
    deviceMemory?: number;
    platform?: string;
    pdfViewerEnabled?: boolean;
  };
  const tz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || t("取得できません");
    } catch {
      return t("取得できません");
    }
  })();
  const orient =
    window.screen.orientation && window.screen.orientation.type
      ? window.screen.orientation.type
      : window.innerWidth >= window.innerHeight
        ? t("landscape（推定）")
        : t("portrait（推定）");

  const groups: { title: string; items: [string, string][] }[] = [
    {
      title: t("ブラウザ"),
      items: [
        [t("ユーザーエージェント"), navigator.userAgent || t("取得できません")],
        [t("プラットフォーム"), nav.platform || t("取得できません")],
        [t("言語"), navigator.language || t("取得できません")],
        [t("言語一覧"), navigator.languages && navigator.languages.length ? navigator.languages.join(", ") : t("取得できません")],
        [t("Cookie 有効"), navigator.cookieEnabled ? t("有効") : t("無効")],
        [t("PDFビューア"), typeof nav.pdfViewerEnabled === "boolean" ? (nav.pdfViewerEnabled ? t("有効") : t("無効")) : t("取得できません")],
        [t("現在時刻"), nowText],
      ],
    },
    {
      title: t("画面"),
      items: [
        [t("画面サイズ"), `${window.screen.width} × ${window.screen.height} px`],
        [t("表示領域（利用可能）"), `${window.screen.availWidth} × ${window.screen.availHeight} px`],
        [t("ウィンドウ内側"), `${window.innerWidth} × ${window.innerHeight} px`],
        [t("色深度"), `${window.screen.colorDepth} bit`],
        [t("デバイスピクセル比 (DPR)"), String(window.devicePixelRatio || t("取得できません"))],
        [t("画面の向き"), orient],
        [t("画面の角度"), orientAngle !== null ? `${orientAngle}°` : t("取得できません")],
        [t("画面解像度（物理ピクセル）"), `${Math.round(window.screen.width * (window.devicePixelRatio || 1))} × ${Math.round(window.screen.height * (window.devicePixelRatio || 1))} px`],
        [t("フルスクリーン中"), isFullscreen ? t("はい") : t("いいえ")],
      ],
    },
    {
      title: t("ハードウェア"),
      items: [
        [t("最大タッチポイント"), String(navigator.maxTouchPoints ?? t("取得できません"))],
        [t("タッチ対応"), (navigator.maxTouchPoints ?? 0) > 0 || "ontouchstart" in window ? t("対応") : t("非対応")],
        [t("論理CPUコア数"), nav.hardwareConcurrency ? String(nav.hardwareConcurrency) : t("取得できません")],
        [t("デバイスメモリ概算"), nav.deviceMemory ? t("約 {value} GB", { value: nav.deviceMemory }) : t("取得できません")],
        [t("WebGL レンダラ"), getWebGLRenderer()],
        [t("バッテリー残量"), batteryText],
        [t("タイムゾーン"), tz],
      ],
    },
    {
      title: t("ネットワーク"),
      items: [
        [t("オンライン状態"), online ? t("オンライン") : t("オフライン")],
        [t("ネットワーク種別"), (() => {
          const c = (navigator as unknown as { connection?: { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean } }).connection;
          if (!c) return t("取得できません");
          const parts: string[] = [];
          if (c.effectiveType) parts.push(c.effectiveType);
          if (typeof c.downlink === "number") parts.push(`↓約${c.downlink}Mbps`);
          if (typeof c.rtt === "number") parts.push(`RTT約${c.rtt}ms`);
          if (c.saveData) parts.push(t("データセーバー有効"));
          return parts.length ? parts.join("／") : t("取得できません");
        })()],
      ],
    },
  ];
  const allItems = groups.flatMap((g) => g.items);

  const copyAll = async () => {
    setCopyErr("");
    const text = allItems.map(([k, v]) => `${k}: ${v}`).join("\n");
    if (await copyTextSafe(text)) {
      setCopied(true);
      beep(880, 0.08, "sine", 0.1);
      setTimeout(() => setCopied(false), 2000);
    } else {
      setCopyErr(t("コピーに失敗しました（クリップボード権限が拒否された可能性があります）"));
    }
  };

  const copyOne = async (k: string, v: string) => {
    if (await copyTextSafe(`${k}: ${v}`)) {
      setCopiedKey(k);
      window.setTimeout(() => setCopiedKey(""), 1500);
    }
  };

  const runApiChecks = async () => {
    setChecking(true);
    const n = navigator as unknown as Record<string, unknown>;
    const checks: ApiCheck[] = [];
    const has = (name: string, ok: boolean, detail = "") => checks.push({ name, ok, detail });
    has("WebGL", (() => { try { return Boolean(document.createElement("canvas").getContext("webgl")); } catch { return false; } })());
    has("WebAssembly", typeof WebAssembly !== "undefined");
    has(t("位置情報 (Geolocation)"), "geolocation" in navigator);
    has(t("通知 (Notification)"), typeof Notification !== "undefined", typeof Notification !== "undefined" ? Notification.permission : "");
    has(t("クリップボード (Clipboard)"), Boolean(n.clipboard));
    has("Service Worker", "serviceWorker" in navigator);
    has(t("振動 (Vibration)"), typeof navigator.vibrate === "function");
    has(t("共有 (Web Share)"), typeof navigator.share === "function");
    has(t("ゲームパッド (Gamepad)"), typeof navigator.getGamepads === "function");
    has("Bluetooth", Boolean(n.bluetooth));
    has(t("画面の向きロック"), Boolean(window.screen.orientation && typeof (window.screen.orientation as unknown as { lock?: unknown }).lock === "function"));
    // WebGPU はアダプタ取得まで実際に試す
    const gpu = (navigator as unknown as { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    if (gpu) {
      try {
        const adapter = await gpu.requestAdapter();
        checks.push({ name: "WebGPU", ok: Boolean(adapter), detail: adapter ? t("アダプタ取得成功") : t("アダプタなし") });
      } catch {
        checks.push({ name: "WebGPU", ok: false, detail: t("アダプタ取得に失敗") });
      }
    } else {
      checks.push({ name: "WebGPU", ok: false, detail: t("navigator.gpu なし") });
    }
    setApiChecks(checks);
    setChecking(false);
  };

  const copyApiChecks = async () => {
    const text = apiChecks.map((c) => `${c.name}: ${c.ok ? t("対応") : t("非対応")}${c.detail ? `（${c.detail}）` : ""}`).join("\n");
    if (await copyTextSafe(text)) {
      setCopiedApi(true);
      window.setTimeout(() => setCopiedApi(false), 1500);
    }
  };

  const countMediaDevices = async () => {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== "function") {
      setMediaCount(t("このブラウザは enumerateDevices に対応していません"));
      return;
    }
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const cam = list.filter((d) => d.kind === "videoinput").length;
      const mic = list.filter((d) => d.kind === "audioinput").length;
      const spk = list.filter((d) => d.kind === "audiooutput").length;
      setMediaCount(t("カメラ {cam}件 / マイク {mic}件 / スピーカー {spk}件", { cam, mic, spk }));
    } catch {
      setMediaCount(t("デバイス一覧を取得できませんでした"));
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setCopyErr(t("フルスクリーンの切り替えに失敗しました"));
    }
  };

  const shareInfo = async () => {
    setShareMsg("");
    if (typeof navigator.share !== "function") {
      setShareMsg(t("このブラウザは Web Share に対応していません"));
      return;
    }
    try {
      await navigator.share({ title: t("デバイス情報"), text: allItems.map(([k, v]) => `${k}: ${v}`).join("\n") });
      trackShareClick("native_share");
      setShareMsg(t("共有シートを開きました"));
    } catch {
      setShareMsg(t("共有がキャンセルされたか失敗しました"));
    }
  };

  const shownGroups = groups
    .map((g) => ({ ...g, items: g.items.filter(([k, v]) => !itemFilter || `${k} ${v}`.toLowerCase().includes(itemFilter.toLowerCase())) }))
    .filter((g) => g.items.length > 0);

  const copyJson = async () => {
    const obj: Record<string, string> = {};
    for (const [k, v] of allItems) obj[k] = v;
    if (await copyTextSafe(JSON.stringify(obj, null, 2))) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const vibrateTest = () => {
    if (typeof navigator.vibrate === "function") {
      const ok = navigator.vibrate(200);
      setShareMsg(ok ? t("振動を実行しました（対応端末のみ体感できます）") : t("振動は実行されませんでした"));
    } else {
      setShareMsg(t("このブラウザは振動 API に対応していません"));
    }
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("デバイス情報")} />
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN} onClick={() => void copyAll()}>{copied ? <I18nText jp={"コピーしました"} iconPos="pre" /> : t("全項目をコピー")}</button>
        <button className={BTN2} onClick={() => void copyJson()}>{t("JSON形式でコピー")}</button>
        <button className={BTN2} onClick={() => downloadTextFile("device-info.txt", allItems.map(([k, v]) => `${k}: ${v}`).join("\n"))}>{t("テキストで書き出し")}</button>
        <button className={BTN2} onClick={() => void shareInfo()}>{t("共有")}</button>
        <button className={BTN2} onClick={() => void toggleFullscreen()}>{isFullscreen ? t("フルスクリーンを終了") : t("フルスクリーンにする")}</button>
        <button className={BTN2} onClick={vibrateTest}>{t("振動テスト")}</button>
        <span className={`text-sm ${online ? "text-emerald-300" : "text-red-300"}`}><LucideGlyph name="circle" size={9} /> {online ? t("オンライン") : t("オフライン")}</span>
      </div>
      {copyErr && <ErrBox msg={copyErr} />}
      {shareMsg && <NoteBox msg={shareMsg} />}
      <input className={IN} placeholder={t("項目を検索（名前・値）")} value={itemFilter} onChange={(e) => setItemFilter(e.target.value)} aria-label={t("項目を検索")} />

      {shownGroups.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う項目がありません")}</p>
      ) : (
        shownGroups.map((g) => (
          <Section key={g.title} title={g.title}>
            <div>
              {g.items.map(([k, v]) => (
                <div key={k} className="flex min-w-0 items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 py-1.5 text-sm">
                  <span className="shrink-0 text-slate-500 dark:text-slate-400">{k}</span>
                  <span className="flex min-w-0 items-start gap-2">
                    <span className="min-w-0 break-all text-right font-medium text-slate-900 dark:text-slate-100">{v}</span>
                    <button className={BTN2} onClick={() => void copyOne(k, v)} aria-label={t("この項目をコピー")}>{copiedKey === k ? <LucideGlyph name="check" size={12} /> : t("コピー")}</button>
                  </span>
                </div>
              ))}
            </div>
          </Section>
        ))
      )}

      <Section
        title={t("ブラウザ API 対応チェック")}
        action={
          <span className="flex flex-wrap gap-2">
            <button className={BTN} onClick={() => void runApiChecks()} disabled={checking}>{checking ? t("チェック中…") : t("チェックを実行")}</button>
            <button className={BTN2} onClick={() => void countMediaDevices()}>{t("メディアデバイス数を数える")}</button>
          </span>
        }
      >
        {mediaCount && <p className="mb-2 text-sm text-slate-700 dark:text-slate-200">{mediaCount}</p>}
        {apiChecks.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("「チェックを実行」で、このブラウザが各 API に対応しているか実際に確認します。WebGPU はアダプタ取得まで試します。")}</p>
        ) : (
          <>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className={CHIP}>{t("対応 {ok}件 / 全{total}件", { ok: apiChecks.filter((c) => c.ok).length, total: apiChecks.length })}</span>
            <button className={BTN2} onClick={() => void copyApiChecks()}>{copiedApi ? <I18nText jp={"コピーしました"} iconPos="pre" /> : t("結果をコピー")}</button>
          </div>
          <div className="flex flex-wrap gap-2">
            {apiChecks.map((c) => (
              <span key={c.name} className={`rounded-full px-2.5 py-1 text-xs font-medium ${c.ok ? "bg-emerald-900/70 text-emerald-200" : "bg-slate-700 text-slate-600 dark:text-slate-300"}`}>
                {c.ok ? <LucideGlyph name="check" size={11} /> : <LucideGlyph name="x" size={11} />} {c.name}{c.detail ? `（${c.detail}）` : ""}
              </span>
            ))}
          </div>
          </>
        )}
      </Section>
    </div>
  );
}

/* ================= 4. バッテリー ================= */

type BatteryEvent = { at: string; text: string; kind?: string };
type TimedSample = { t: number; lv: number };

export function BatteryApp() {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [level, setLevel] = useState<number | null>(null);
  const [charging, setCharging] = useState<boolean | null>(null);
  const [chargingTime, setChargingTime] = useState<number | null>(null);
  const [dischargingTime, setDischargingTime] = useState<number | null>(null);
  const [history, setHistory] = useLocal<number[]>("webos.battery.history", []);
  const [samples, setSamples] = useLocal<TimedSample[]>("webos.battery.samples", []);
  const [events, setEvents] = useLocal<BatteryEvent[]>("webos.battery.events", []);
  const [alertPct, setAlertPct] = useLocal<number>("webos.battery.alertPct", 20);
  const [sampleSec, setSampleSec] = useLocal<number>("webos.battery.sampleSec", 5);
  const [lastSeen, setLastSeen] = useLocal<{ lv: number; at: string } | null>("webos.battery.lastSeen", null);
  const [graphRange, setGraphRange] = useState(60);
  const [alertOn, setAlertOn] = useState(false);
  const levelRef = useRef<number | null>(null);
  const chargingRef = useRef<boolean | null>(null);
  const alertedRef = useRef(false);
  const seenInitRef = useRef(false);

  useEffect(() => {
    let alive = true;
    // Battery updates come from the shared subscription in
    // lib/power (2026-12-18, A-2): one getBattery fetch for the
    // whole OS instead of this app's own manager + listeners.
    const apply = (b: BatteryState) => {
      const prevCharging = chargingRef.current;
      setLevel(b.level);
      levelRef.current = b.level;
      setCharging(b.charging);
      chargingRef.current = b.charging;
      setChargingTime(b.chargingTime);
      setDischargingTime(b.dischargingTime);
      if (!seenInitRef.current) {
        seenInitRef.current = true;
      } else if (prevCharging !== null && prevCharging !== b.charging) {
        const text = b.charging ? t("充電を開始しました") : t("充電を終了しました（放電に切り替え）");
        setEvents((ev) => [{ at: new Date().toLocaleString("ja-JP"), text, kind: b.charging ? "start" : "end" }, ...ev].slice(0, 50));
      }
      // 低残量アラート（放電中のみ、しきい値以下で一度だけ発報）
      const pctNow = Math.round(b.level * 100);
      if (!b.charging && alertPct > 0 && pctNow <= alertPct) {
        if (!alertedRef.current) {
          alertedRef.current = true;
          setAlertOn(true);
          beep(520, 0.2, "square", 0.1);
          beep(520, 0.2, "square", 0.1, 0.3);
        }
      } else {
        alertedRef.current = false;
        setAlertOn(false);
      }
    };
    readBatteryOnce().then((b) => {
      if (!alive) return;
      if (!b) {
        setSupported(false);
        return;
      }
      setSupported(true);
      apply(b);
    });
    const unsub = subscribeBattery(() => {
      const b = getBatteryState();
      if (b && alive) {
        setSupported(true);
        apply(b);
      }
    });
    return () => {
      alive = false;
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertPct]);

  // 残量サンプル: 間隔ごとに記録（従来キー webos.battery.history の形式は維持）
  // 実行ポリシー（2026-12-18, A-2）: このアプリは opt-in 済みで、
  // ウィンドウが見えていない間はサンプリングを止める（サンプルは
  // Date.now 基準なので、止まっていた時間はそのまま空白になる）。
  const batteryWinVisible = useAppVisible("battery");
  useEffect(() => {
    if (!batteryWinVisible) return;
    const id = setInterval(() => {
      if (levelRef.current !== null) {
        const lv = Math.round(levelRef.current * 100);
        setHistory((h) => (h.length && h[h.length - 1] === lv ? h : [...h.slice(-119), lv]));
        setSamples((s) => [...s.slice(-199), { t: Date.now(), lv }]);
        setLastSeen({ lv, at: new Date().toLocaleString("ja-JP") });
      }
    }, Math.max(2, sampleSec) * 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sampleSec, batteryWinVisible]);

  const pct = level !== null ? Math.round(level * 100) : null;
  const shownHistory = history.slice(-graphRange);
  const chargeStarts = events.filter((e) => e.kind === "start" || (e.kind === undefined && e.text.includes("開始"))).length;

  const pace = (() => {
    if (samples.length < 2) return null;
    const first = samples[0];
    const last = samples[samples.length - 1];
    const hours = (last.t - first.t) / 3600000;
    if (hours <= 0) return null;
    return (last.lv - first.lv) / hours; // %/時（マイナス=消費）
  })();

  // ペース換算の残り時間: 放電中は空まで、充電中は満充電までの秒数（サンプル不足・変化なしは null）
  const predictedSec = (() => {
    if (pace === null || pct === null || pace === 0) return null;
    if (pace < 0) return (pct / Math.abs(pace)) * 3600;
    return ((100 - pct) / pace) * 3600;
  })();

  const exportCsv = () => {
    const rows = ["index,level_percent", ...history.map((v, i) => `${i + 1},${v}`)];
    downloadTextFile("battery-history.csv", rows.join("\n"), "text/csv");
  };
  const exportEventsCsv = () => {
    const rows = ["at,event", ...events.map((e) => `"${e.at}","${e.text.replace(/"/g, '""')}"`)];
    downloadTextFile("battery-events.csv", rows.join("\n"), "text/csv");
  };
  const copyJson = () => {
    void copyTextSafe(JSON.stringify({ history, samples, events }, null, 2));
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("バッテリー")} />
      {supported === null && <p className="text-sm text-slate-500 dark:text-slate-400">{t("取得中…")}</p>}
      {supported === false && (
        <NoteBox msg={t("このブラウザは Battery Status API（navigator.getBattery）に対応していないため、バッテリー情報を取得できません。主に Chromium 系ブラウザで利用できます。")} />
      )}
      {supported && (
        <>
          {alertOn && (
            <div className="rounded-2xl bg-red-900/70 px-3 py-2 text-sm font-semibold text-red-100">
              {<I18nText jp={"バッテリー残量がしきい値 {pct}% 以下になりました（現在 {now}%）"} params={{ pct: alertPct, now: pct ?? 0 }} />}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label={t("現在の残量")} value={pct !== null ? `${pct}%` : t("取得できません")} sub={charging === null ? undefined : charging ? t("充電中") : t("放電中（未接続）")} />
            <Kpi label={t("充電完了まで")} value={chargingTime === null ? t("取得できません") : fmtDurSec(chargingTime)} />
            <Kpi label={t("放電完了まで")} value={dischargingTime === null ? t("取得できません") : fmtDurSec(dischargingTime)} />
            <Kpi label={t("前回開いた時の残量")} value={lastSeen ? `${lastSeen.lv}%` : "—"} sub={lastSeen && pct !== null ? t("前回比 {diff}%（{at} 時点）", { diff: pct - lastSeen.lv >= 0 ? `+${pct - lastSeen.lv}` : String(pct - lastSeen.lv), at: lastSeen.at }) : undefined} />
          </div>
          <Bar
            pct={pct ?? 0}
            color={pct !== null && pct <= 20 ? "bg-red-500" : pct !== null && pct <= 50 ? "bg-amber-500" : "bg-emerald-500"}
          />

          <Section title={t("アラートと記録の設定")}>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
                {t("低残量アラート（放電中）")}
                <select className={SEL} value={alertPct} onChange={(e) => setAlertPct(Number(e.target.value))} aria-label={t("低残量アラート")}>
                  {[0, 10, 20, 30, 50].map((v) => (
                    <option key={v} value={v}>{v === 0 ? t("オフ") : t("{value}%以下", { value: v })}</option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
                {t("サンプル間隔")}
                <select className={SEL} value={sampleSec} onChange={(e) => setSampleSec(Number(e.target.value))} aria-label={t("サンプル間隔")}>
                  {[5, 10, 30, 60].map((v) => (
                    <option key={v} value={v}>{t("{value}秒", { value: v })}</option>
                  ))}
                </select>
              </label>
              <button className={BTN2} onClick={() => { beep(520, 0.2, "square", 0.1); beep(520, 0.2, "square", 0.1, 0.3); }}>{t("アラート音をテスト")}</button>
            </div>
            <p className="mt-1 text-xs text-slate-900 dark:text-slate-500">{t("アラートは このアプリを開いている間だけ 働きます（ブラウザの仕様上、閉じている間の通知はできません）。")}</p>
          </Section>

          <Section
            title={t("残量履歴（保存されます）")}
            action={history.length > 0 ? (
              <span className="flex flex-wrap gap-2">
                <select className={SEL} value={graphRange} onChange={(e) => setGraphRange(Number(e.target.value))} aria-label={t("グラフ表示件数")}>
                  {[20, 60, 120].map((v) => (
                    <option key={v} value={v}>{t("直近{value}件", { value: v })}</option>
                  ))}
                </select>
                <button className={BTN2} onClick={exportCsv}>{t("CSVで書き出し")}</button>
                <button className={BTN2} onClick={copyJson}>{t("JSONをコピー")}</button>
                <button className={BTN2} onClick={() => { setHistory([]); setSamples([]); }}>{t("履歴を消す")}</button>
              </span>
            ) : undefined}
          >
            {history.length < 2 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">{t("サンプル収集中…（{count}件）", { count: history.length })}</p>
            ) : (
              <>
                <Spark values={shownHistory} color="#34d399" min={0} max={100} height={48} />
                <div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span className={CHIP}>{t("最低 {value}%", { value: Math.min(...history) })}</span>
                  <span className={CHIP}>{t("最高 {value}%", { value: Math.max(...history) })}</span>
                  <span className={CHIP}>{t("変化 {value}%", { value: history[history.length - 1] - history[0] })}</span>
                  <span className={CHIP}>
                    {pace === null ? t("ペース: サンプル不足") : pace < 0 ? t("消費ペース 約 {value}%/時", { value: Math.abs(pace).toFixed(1) }) : pace > 0 ? t("充電ペース 約 {value}%/時", { value: pace.toFixed(1) }) : t("ペース: 変化なし")}
                  </span>
                  {predictedSec !== null && pace !== null && (
                    <span className={CHIP}>
                      {pace < 0 ? t("ペース換算では空まで {dur}", { dur: fmtDurSec(predictedSec) }) : t("ペース換算では満充電まで {dur}", { dur: fmtDurSec(predictedSec) })}
                    </span>
                  )}
                </div>
              </>
            )}
          </Section>

          <Section
            title={t("充電イベントログ")}
            action={events.length > 0 ? (
              <span className="flex flex-wrap gap-2">
                <button className={BTN2} onClick={exportEventsCsv}>{t("CSVで書き出し")}</button>
                <button className={BTN2} onClick={() => setEvents([])}>{t("ログを消す")}</button>
              </span>
            ) : undefined}
          >
            <p className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("記録された充電開始は {count}回です（このアプリを開いている間に起きた切り替えだけを記録します）", { count: chargeStarts })}</p>
            {events.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだイベントはありません")}</p>
            ) : (
              <div className="flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-300">
                {events.slice(0, 20).map((e, i) => (
                  <div key={i} className="flex gap-2"><span className="shrink-0 tabular-nums text-slate-900 dark:text-slate-500">{e.at}</span><span>{e.text}</span></div>
                ))}
              </div>
            )}
          </Section>
        </>
      )}
    </div>
  );
}

/* ================= 5. ネットワーク情報 ================= */

type ConnInfo = { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean } | null;
type PingResult = { avg: number; min: number; max: number; samples: number[]; jitter: number } | null;
type NetHistoryEntry = { at: string; kind: string; detail: string };
type ReachResult = { name: string; url: string; ok: boolean | null; ms: number | null };

/* ---- speed test (2.0, 2026-11-27 — accuracy rework) ----
 * The 1.x measurement fetched one fixed ~2MB file once: on any
 * modern line the transfer ends inside TCP slow-start, so the
 * number mostly measured latency, not throughput (same-network
 * comparison: the old way read ~6.6 Mbps where a large-payload
 * method read ~15-18 Mbps). The rework follows the standard
 * recipe, against Cloudflare's public speed-test endpoints
 * (free, no key, CORS `*` — the same endpoints Cloudflare's own
 * web test uses):
 *   1. a 1MB probe sizes the main runs adaptively (target ~3s
 *      per run, clamped 5-50MB), split across 2 parallel streams;
 *   2. each run is read as a stream and rated over its steady
 *      window (the first 300ms of ramp-up is excluded);
 *   3. 3 runs, median wins — single-run spikes/discards are out;
 *   4. upload is measured the same spirit (sized POSTs, median).
 * If the Cloudflare endpoints are unreachable, the fallback keeps
 * the same method (streamed, steady window, 3-run median) against
 * the same-origin v86.wasm payload and says so in the result. */
const CF_DOWN_URL = "https://speed.cloudflare.com/__down";
const CF_UP_URL = "https://speed.cloudflare.com/__up";

interface StreamSample {
  t: number;
  bytes: number;
}

async function timedDownload(url: string, allowPartial = false): Promise<StreamSample[]> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.getReader();
  const samples: StreamSample[] = [{ t: 0, bytes: 0 }];
  let total = 0;
  const t0 = performance.now();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      samples.push({ t: performance.now() - t0, bytes: total });
    }
  } catch (e) {
    if (allowPartial && total >= 500_000) return samples;
    throw e;
  }
  return samples;
}

function steadyRateBps(samples: StreamSample[], skipMs = 300): number {
  if (samples.length < 2) return 0;
  const end = samples[samples.length - 1];
  let start = samples[0];
  for (const s of samples) {
    if (s.t >= skipMs) {
      start = s;
      break;
    }
  }
  const dt = (end.t - start.t) / 1000;
  if (dt <= 0.05) {
    const total = end.t / 1000;
    return total > 0 ? (end.bytes * 8) / total : 0;
  }
  return ((end.bytes - start.bytes) * 8) / dt;
}

function medianOf(nums: number[]): number {
  if (nums.length === 0) return 0;
  const a = [...nums].sort((x, y) => x - y);
  return a[Math.floor(a.length / 2)];
}

async function timedUpload(bytes: number): Promise<number> {
  const body = new Blob([new Uint8Array(bytes)], { type: "application/octet-stream" });
  const t0 = performance.now();
  const res = await fetch(CF_UP_URL, { method: "POST", body, cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  await res.text().catch(() => "");
  const sec = (performance.now() - t0) / 1000;
  return sec > 0 ? (bytes * 8) / sec : 0;
}

const REACH_TARGETS: { name: string; url: string }[] = [
  { name: "Google", url: "https://www.google.com/favicon.ico" },
  { name: "Cloudflare", url: "https://www.cloudflare.com/favicon.ico" },
  { name: "Wikipedia", url: "https://www.wikipedia.org/favicon.ico" },
  { name: "GitHub", url: "https://github.com/favicon.ico" },
];

export function NetworkApp() {
  const [online, setOnline] = useState(navigator.onLine);
  const [log, setLog] = useState<{ time: string; text: string }[]>([]);
  const [conn, setConn] = useState<ConnInfo>(null);
  const [ping, setPing] = useState<PingResult>(null);
  const [pingBusy, setPingBusy] = useState(false);
  const [pingErr, setPingErr] = useState("");
  const [pingCount, setPingCount] = useLocal<number>("webos.network.pingCount", 5);
  const [speed, setSpeed] = useState<string>("");
  const [speedBusy, setSpeedBusy] = useState(false);
  const [ip, setIp] = useState("");
  const [ipBusy, setIpBusy] = useState(false);
  const [ipErr, setIpErr] = useState("");
  const [ipDetail, setIpDetail] = useState<string>("");
  const [lastResults, setLastResults] = useLocal<{ pingAvg?: number; speed?: string; ip?: string; at?: string }>("webos.network.last", {});
  const [history, setHistory] = useLocal<NetHistoryEntry[]>("webos.network.history", []);
  const [customUrl, setCustomUrl] = useLocal<string>("webos.network.customUrl", "https://example.com/");
  const [customResult, setCustomResult] = useState<string>("");
  const [customBusy, setCustomBusy] = useState(false);
  const [reach, setReach] = useState<ReachResult[]>([]);
  const [reachBusy, setReachBusy] = useState(false);
  const [autoPing, setAutoPing] = useState(false);
  const autoPingRef = useRef(false);
  const pingBusyRef = useRef(false);

  const pushLog = (text: string) => {
    setLog((l) => [{ time: new Date().toLocaleTimeString("ja-JP"), text }, ...l].slice(0, 50));
  };
  const pushHistory = (kind: string, detail: string) => {
    setHistory((h) => [{ at: new Date().toLocaleString("ja-JP"), kind, detail }, ...h].slice(0, 30));
  };

  useEffect(() => {
    pushLog(navigator.onLine ? t("オンライン（初期状態）") : t("オフライン（初期状態）"));
    const on = () => {
      setOnline(true);
      pushLog(t("オンラインになりました"));
    };
    const off = () => {
      setOnline(false);
      pushLog(t("オフラインになりました"));
    };
    window.addEventListener("online", on);
    window.addEventListener("offline", off);

    const nav = navigator as unknown as {
      connection?: {
        effectiveType?: string;
        downlink?: number;
        rtt?: number;
        saveData?: boolean;
        addEventListener?: (t: string, f: () => void) => void;
        removeEventListener?: (t: string, f: () => void) => void;
      };
    };
    const c = nav.connection;
    let first = true;
    const readConn = () => {
      if (c) {
        setConn({
          effectiveType: c.effectiveType,
          downlink: c.downlink,
          rtt: c.rtt,
          saveData: c.saveData,
        });
        if (!first) pushLog(t("接続情報が変化しました: {type} / RTT {rtt} ms", { type: c.effectiveType ?? "?", rtt: c.rtt ?? "?" }));
      } else {
        setConn(null);
      }
      first = false;
    };
    readConn();
    if (c && c.addEventListener) c.addEventListener("change", readConn);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      if (c && c.removeEventListener) c.removeEventListener("change", readConn);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const measurePing = async () => {
    if (pingBusyRef.current) return;
    pingBusyRef.current = true;
    setPingBusy(true);
    setPingErr("");
    const samples: number[] = [];
    try {
      const n = Math.max(3, Math.min(20, pingCount));
      for (let i = 0; i < n; i++) {
        const url = `${window.location.origin}/?__ping=${Date.now()}_${i}`;
        const t0 = performance.now();
        const res = await fetch(url, { method: "GET", cache: "no-store" });
        await res.text().catch(() => "");
        samples.push(performance.now() - t0);
      }
      const avg = samples.reduce((s, v) => s + v, 0) / samples.length;
      const variance = samples.reduce((s, v) => s + (v - avg) * (v - avg), 0) / samples.length;
      const jitter = Math.sqrt(variance);
      setPing({ avg, min: Math.min(...samples), max: Math.max(...samples), samples, jitter });
      setLastResults((p) => ({ ...p, pingAvg: Math.round(avg * 10) / 10, at: new Date().toLocaleString("ja-JP") }));
      pushHistory(t("応答時間"), t("平均 {avg} ms / ジッター {jitter} ms（{count}回）", { avg: avg.toFixed(1), jitter: jitter.toFixed(1), count: n }));
    } catch {
      setPingErr(t("応答時間の測定に失敗しました（ネットワークエラーの可能性があります）"));
    } finally {
      pingBusyRef.current = false;
      setPingBusy(false);
    }
  };

  // 自動Ping: 10秒ごとに繰り返し
  useEffect(() => {
    autoPingRef.current = autoPing;
    if (!autoPing) return;
    const id = setInterval(() => {
      if (autoPingRef.current) void measurePing();
    }, 10000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPing, pingCount]);

  const measureSpeed = async () => {
    setSpeedBusy(true);
    setSpeed(t("測定中…（接続を確認しています）"));
    try {
      let probeBps = 0;
      let colo = "";
      try {
        const head = await fetch(`${CF_DOWN_URL}?bytes=0&h=${Date.now()}`, {
          cache: "no-store",
        });
        colo = head.headers.get("cf-meta-colo") ?? "";
        const probe = await timedDownload(`${CF_DOWN_URL}?bytes=1000000&p=${Date.now()}`);
        probeBps = steadyRateBps(probe, 150);
      } catch {
        probeBps = 0;
      }

      if (probeBps > 0) {
        const targetBytes = Math.min(
          50_000_000,
          Math.max(5_000_000, Math.round((probeBps / 8) * 3)),
        );
        const perStream = Math.floor(targetBytes / 2);
        const downRuns: number[] = [];
        for (let r = 0; r < 3; r++) {
          setSpeed(t("測定中…（ダウンロード {attempt}/3）", { attempt: r + 1 }));
          try {
            const pair = await Promise.all([
              timedDownload(`${CF_DOWN_URL}?bytes=${perStream}&r=${r}a`, true).catch(() => null),
              timedDownload(`${CF_DOWN_URL}?bytes=${perStream}&r=${r}b`, true).catch(() => null),
            ]);
            const rate = pair.reduce((s, smp) => s + (smp ? steadyRateBps(smp) : 0), 0);
            if (rate > 0) downRuns.push(rate);
          } catch {
            /* a dead run is dropped; the median uses the rest */
          }
        }
        const downMbps = medianOf(downRuns) / 1_000_000;
        if (!(downMbps > 0)) throw new Error(t("download測定が成立しませんでした"));

        let upMbps = 0;
        try {
          setSpeed(t("測定中…（アップロード）"));
          const upProbe = await timedUpload(1_000_000);
          const upBytes = Math.min(
            20_000_000,
            Math.max(1_000_000, Math.round((upProbe / 8) * 2)),
          );
          const upRuns: number[] = [];
          for (let r = 0; r < 2; r++) {
            const v = await timedUpload(upBytes);
            if (v > 0) upRuns.push(v);
          }
          upMbps = medianOf(upRuns) / 1_000_000;
        } catch {
          upMbps = 0;
        }

        const speedText =
          t("ダウンロード: 約 {down} Mbps", { down: downMbps.toFixed(1) }) +
          (upMbps > 0 ? t(" ／ アップロード: 約 {up} Mbps", { up: upMbps.toFixed(1) }) : t(" ／ アップロード: 測定不可")) +
          t("（Cloudflare 測定サーバー{coloSuffix}・1回 {size} ×3回の中央値、立ち上がりを除いた定常区間で計測）", { coloSuffix: colo ? ` ${colo}` : "", size: fmtBytes(targetBytes) });
        setSpeed(speedText);
        setLastResults((p) => ({ ...p, speed: speedText, at: new Date().toLocaleString("ja-JP") }));
        pushHistory(t("速度"), speedText);
        return;
      }

      setSpeed(t("測定中…（予備の測定方法に切り替えました）"));
      const rates: number[] = [];
      for (let r = 0; r < 3; r++) {
        const smp = await timedDownload(`${window.location.origin}/v86/v86.wasm?sp=${Date.now()}_${r}`);
        const v = steadyRateBps(smp, 150);
        if (v > 0) rates.push(v);
      }
      const fbMbps = medianOf(rates) / 1_000_000;
      if (!(fbMbps > 0)) throw new Error("empty");
      const speedText = t("ダウンロード: 約 {speed} Mbps（予備測定：このサイト自身のファイルで3回計測した中央値。Cloudflare 測定サーバーに届かなかったため参考値です）", { speed: fbMbps.toFixed(1) });
      setSpeed(speedText);
      setLastResults((p) => ({ ...p, speed: speedText, at: new Date().toLocaleString("ja-JP") }));
      pushHistory(t("速度（予備）"), speedText);
    } catch (e) {
      setSpeed(t("測定に失敗しました: {detail}", { detail: e instanceof Error ? e.message : t("不明なエラー") }));
    } finally {
      setSpeedBusy(false);
    }
  };

  const fetchIp = async () => {
    setIpBusy(true);
    setIpErr("");
    setIp("");
    setIpDetail("");
    try {
      const res = await fetch("https://api.ipify.org?format=json");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { ip?: string };
      if (data.ip) {
        setIp(data.ip);
        setLastResults((p) => ({ ...p, ip: data.ip, at: new Date().toLocaleString("ja-JP") }));
        pushHistory(t("公開IP"), data.ip);
        // 詳細情報（国・都市・ISP）は別サービスで取得を試みる
        try {
          const dres = await fetch(`https://ipapi.co/${data.ip}/json/`);
          if (dres.ok) {
            const d = (await dres.json()) as { country_name?: string; city?: string; org?: string; timezone?: string };
            const parts = [d.country_name, d.city, d.org, d.timezone].filter(Boolean);
            if (parts.length) setIpDetail(parts.join(" / "));
          }
        } catch {
          /* 詳細は任意情報なので失敗しても無言でよい */
        }
      }
      else setIpErr(t("IPアドレスを取得できませんでした（応答形式が想定外です）"));
    } catch {
      setIpErr(t("公開IPの取得に失敗しました（外部サービスへ接続できませんでした）"));
    } finally {
      setIpBusy(false);
    }
  };

  const checkCustomUrl = async () => {
    setCustomBusy(true);
    setCustomResult("");
    let url = customUrl.trim();
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
    try {
      new URL(url);
    } catch {
      setCustomResult(t("URLの形式が正しくありません"));
      setCustomBusy(false);
      return;
    }
    const t0 = performance.now();
    try {
      const res = await fetch(url, { method: "GET", cache: "no-store" });
      const ms = Math.round(performance.now() - t0);
      await res.text().catch(() => "");
      const text = t("HTTP {status} / {ms} ms で応答しました", { status: res.status, ms });
      setCustomResult(text);
      pushHistory(t("URLチェック"), `${url} — ${text}`);
    } catch {
      const ms = Math.round(performance.now() - t0);
      const text = t("{ms} ms で失敗しました（到達不可、または CORS で読み取りが拒否されました。ブラウザからは区別できません）", { ms });
      setCustomResult(text);
      pushHistory(t("URLチェック"), `${url} — ${text}`);
    } finally {
      setCustomBusy(false);
    }
  };

  const checkReach = async () => {
    setReachBusy(true);
    setReach(REACH_TARGETS.map((tg) => ({ ...tg, ok: null, ms: null })));
    const results = await Promise.all(
      REACH_TARGETS.map(async (tg) => {
        const t0 = performance.now();
        try {
          await fetch(tg.url, { method: "GET", mode: "no-cors", cache: "no-store" });
          return { ...tg, ok: true, ms: Math.round(performance.now() - t0) };
        } catch {
          return { ...tg, ok: false, ms: null };
        }
      }),
    );
    setReach(results);
    setReachBusy(false);
    pushHistory(t("到達チェック"), results.map((r) => `${r.name}:${r.ok ? `${r.ms}ms` : t("失敗")}`).join(" / "));
  };

  const exportHistoryCsv = () => {
    const rows = ["at,kind,detail", ...history.map((h) => `"${h.at}","${h.kind.replace(/"/g, '""')}","${h.detail.replace(/"/g, '""')}"`)];
    downloadTextFile("network-history.csv", rows.join("\n"), "text/csv");
  };
  const exportPingCsv = () => {
    if (!ping) return;
    const rows = ["index,ms", ...ping.samples.map((s, i) => `${i + 1},${s.toFixed(1)}`)];
    downloadTextFile("ping-samples.csv", rows.join("\n"), "text/csv");
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("ネットワーク情報")} />
      <div className={`rounded-2xl px-3 py-2 text-sm font-semibold ${online ? "bg-emerald-900/60 text-emerald-200" : "bg-red-900/60 text-red-200"}`}>
        {t("現在:")} {online ? t("オンライン") : t("オフライン")}
        {conn?.effectiveType ? ` — ${conn.effectiveType}` : ""}
      </div>
      {(lastResults.pingAvg !== undefined || lastResults.speed || lastResults.ip) && (
        <NoteBox msg={t("前回の測定（{at}）: {summary}", { at: lastResults.at ?? "", summary: [lastResults.pingAvg !== undefined ? t("応答 平均 {value} ms", { value: lastResults.pingAvg }) : "", lastResults.speed ?? "", lastResults.ip ? t("公開IP {value}", { value: lastResults.ip }) : ""].filter(Boolean).join(" ／ ") })} />
      )}

      <Section title={t("接続情報（Network Information API）")}>
        {conn ? (
          <>
            <Row label={t("実効タイプ (effectiveType)")} value={conn.effectiveType ?? t("取得できません")} />
            <Row label={t("下り帯域推定 (downlink)")} value={conn.downlink !== undefined ? `${conn.downlink} Mbps` : t("取得できません")} />
            <Row label={t("RTT 推定")} value={conn.rtt !== undefined ? `${conn.rtt} ms` : t("取得できません")} />
            <Row label={t("データセーバー (saveData)")} value={conn.saveData === undefined ? t("取得できません") : conn.saveData ? t("オン") : t("オフ")} />
          </>
        ) : (
          <NoteBox msg={t("navigator.connection はこのブラウザで利用できないため、接続種別などは取得できません。")} />
        )}
      </Section>

      <Section title={t("応答時間（Ping）")}>
        <div className="flex flex-wrap items-center gap-2">
          <button className={BTN} onClick={() => void measurePing()} disabled={pingBusy}>
            {pingBusy ? t("測定中…") : t("応答時間を測定")}
          </button>
          <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
            {t("回数")}
            <select className={SEL} value={pingCount} onChange={(e) => setPingCount(Number(e.target.value))} aria-label={t("Ping回数")}>
              {[3, 5, 10, 20].map((v) => (
                <option key={v} value={v}>{t("{value}回", { value: v })}</option>
              ))}
            </select>
          </label>
          <button className={autoPing ? BTN : BTN2} onClick={() => setAutoPing((v) => !v)}>{autoPing ? t("自動Pingを停止") : t("自動Ping（10秒ごと）")}</button>
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("このサイト（自オリジン）への応答時間です")}</span>
        </div>
        {pingErr && <div className="mt-2"><ErrBox msg={pingErr} /></div>}
        {ping && (
          <div className="mt-2 text-sm">
            <div className="flex flex-wrap gap-2">
              <span className={CHIP}>{t("平均 {value} ms", { value: ping.avg.toFixed(1) })}</span>
              <span className={CHIP}>{t("最小 {value} ms", { value: ping.min.toFixed(1) })}</span>
              <span className={CHIP}>{t("最大 {value} ms", { value: ping.max.toFixed(1) })}</span>
              <span className={CHIP}>{t("ジッター（ばらつき） {value} ms", { value: ping.jitter.toFixed(1) })}</span>
              <button className={BTN2} onClick={exportPingCsv}>{t("サンプルをCSVで書き出し")}</button>
            </div>
            <Spark values={ping.samples} color="#38bdf8" height={36} />
            <div className="text-xs text-slate-500 dark:text-slate-400">{t("各回:")} {ping.samples.map((s) => s.toFixed(0)).join(" / ")} ms</div>
          </div>
        )}
      </Section>

      <Section title={t("速度と公開IP")}>
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button className={BTN} onClick={() => void measureSpeed()} disabled={speedBusy}>
              {speedBusy ? t("測定中…") : t("速度を測定（ダウンロード／アップロード）")}
            </button>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("Cloudflare測定サーバーで計測し、届かない場合は自オリジンのファイルで予備測定します")}</span>
          </div>
          {speed && <div className="text-sm">{speed}</div>}
          <div className="flex flex-wrap items-center gap-2">
            <button className={BTN} onClick={() => void fetchIp()} disabled={ipBusy}>
              {ipBusy ? t("取得中…") : t("公開IPを取得")}
            </button>
            {ip && <span className="text-sm">{t("公開IP:")} <b>{ip}</b></span>}
            {ipDetail && <span className={CHIP}>{ipDetail}</span>}
          </div>
          {ipErr && <ErrBox msg={ipErr} />}
        </div>
      </Section>

      <Section title={t("任意URLの応答チェック")}>
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${IN} min-w-0 flex-1`} value={customUrl} onChange={(e) => setCustomUrl(e.target.value)} placeholder="https://example.com/" aria-label={t("チェックするURL")} />
          <button className={BTN} onClick={() => void checkCustomUrl()} disabled={customBusy}>{customBusy ? t("確認中…") : t("チェック")}</button>
        </div>
        {customResult && <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">{customResult}</p>}
        <p className="mt-1 text-xs text-slate-900 dark:text-slate-500">{t("対象サイトが CORS を許可していない場合、応答があっても読み取りは失敗します。その場合はその旨を表示します。")}</p>
      </Section>

      <Section
        title={t("主要サイトへの到達チェック")}
        action={<button className={BTN} onClick={() => void checkReach()} disabled={reachBusy}>{reachBusy ? t("確認中…") : t("一括チェック")}</button>}
      >
        {reach.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("4つの主要サイトへ実際にリクエストし、到達可否と所要時間を測ります（no-cors のため内容は読みません）。")}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {reach.map((r) => (
              <span key={r.name} className={`rounded-full px-2.5 py-1 text-xs font-medium ${r.ok === null ? "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300" : r.ok ? "bg-emerald-900/70 text-emerald-200" : "bg-red-900/70 text-red-200"}`}>
                {r.name}: {r.ok === null ? t("確認中…") : r.ok ? `${r.ms} ms` : t("到達不可")}
              </span>
            ))}
          </div>
        )}
      </Section>

      <Section
        title={t("測定履歴")}
        action={history.length > 0 ? (
          <span className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={exportHistoryCsv}>{t("CSVで書き出し")}</button>
            <button className={BTN2} onClick={() => setHistory([])}>{t("履歴を消す")}</button>
          </span>
        ) : undefined}
      >
        {history.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだ測定履歴がありません")}</p>
        ) : (
          <div className="flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-300">
            {history.slice(0, 15).map((h, i) => (
              <div key={i} className="flex min-w-0 items-start gap-2">
                <span className="shrink-0 tabular-nums text-slate-900 dark:text-slate-500">{h.at}</span>
                <span className="shrink-0 font-semibold">{h.kind}</span>
                <span className="min-w-0 flex-1 break-all">{h.detail}</span>
                <button className={`${BTN2} shrink-0`} onClick={() => setHistory((list) => list.filter((_, j) => j !== i))}>{t("削除")}</button>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section
        title={t("online / offline イベントログ（最大50件）")}
        action={log.length > 0 ? (
          <span className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => void copyTextSafe(log.map((l) => `${l.time} ${l.text}`).join("\n"))}>{t("ログをコピー")}</button>
            <button className={BTN2} onClick={() => setLog([])}>{t("ログを消す")}</button>
          </span>
        ) : undefined}
      >
        {log.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("ログはまだありません")}</p>
        ) : (
          <div className="flex flex-col gap-0.5 text-xs text-slate-600 dark:text-slate-300">
            {log.map((l, i) => (
              <div key={i} className="flex gap-2">
                <span className="shrink-0 tabular-nums text-slate-900 dark:text-slate-500">{l.time}</span>
                <span>{l.text}</span>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

/* ================= 6. 権限マネージャ ================= */

type PermName = "notifications" | "camera" | "microphone" | "geolocation" | "clipboard-read" | "clipboard-write";
const PERM_DEFS: { name: PermName; label: string; icon: string; guide: string }[] = [
  { name: "notifications", label: t("通知"), icon: "bell", guide: t("ブラウザ通知を表示するための権限です。テスト通知はボタンを押した時だけ送ります。") },
  { name: "camera", label: t("カメラ"), icon: "camera", guide: t("カメラ映像を使うための権限です。リクエスト時は取得後すぐに停止し、映像は保存しません。") },
  { name: "microphone", label: t("マイク"), icon: "mic", guide: t("マイク音声を使うための権限です。リクエスト時は取得後すぐに停止し、録音はしません。") },
  { name: "geolocation", label: t("位置情報"), icon: "map-pin", guide: t("現在地を取得するための権限です。クイックテストでは座標と精度だけを表示します。") },
  { name: "clipboard-read", label: t("クリップボード読み取り"), icon: "clipboard-list", guide: t("コピーしたテキストを読み取るための権限です。プレビューは専用ボタンを押した時だけ表示します。") },
  { name: "clipboard-write", label: t("クリップボード書き込み"), icon: "notebook-pen", guide: t("テキストをクリップボードへ書き込むための権限です。検証では書いた文字列を読み戻して一致するか確認します。") },
];

type PermLogEntry = { at: string; name: string; from: string; to: string };
type PermSnap = { at: string; states: Record<string, string> };

export function PermissionsApp() {
  const [states, setStates] = useState<Record<string, string>>({});
  const [results, setResults] = useLocal<Record<string, string>>("webos.permissions.results", {});
  const [log, setLog] = useLocal<PermLogEntry[]>("webos.permissions.log", []);
  const [snaps, setSnaps] = useLocal<PermSnap[]>("webos.permissions.snapshots", []);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [openGuide, setOpenGuide] = useState<string | null>(null);
  const [lastChecked, setLastChecked] = useState("");
  const [notice, setNotice] = useState("");
  const [clipPreview, setClipPreview] = useState<{ text: string; len: number } | null>(null);
  const [clipInput, setClipInput] = useState("");
  const [clipVerify, setClipVerify] = useState("");
  const [geoText, setGeoText] = useState("");
  const [copiedAll, setCopiedAll] = useState(false);
  const statusRefs = useRef<PermissionStatus[]>([]);
  const prevStatesRef = useRef<Record<string, string>>({});

  const stateColor = (s: string | undefined) =>
    s === "granted" ? "text-emerald-300" : s === "denied" ? "text-red-300" : s === "prompt" ? "text-amber-300" : "text-slate-500 dark:text-slate-400";
  const stateBadge = (s: string | undefined) =>
    s === "granted"
      ? "bg-emerald-900/70 text-emerald-200"
      : s === "denied"
        ? "bg-red-900/70 text-red-200"
        : s === "prompt"
          ? "bg-amber-900/70 text-amber-200"
          : "bg-slate-700 text-slate-600 dark:text-slate-300";
  const stateLabel = (s: string | undefined) =>
    s === "granted" ? t("許可") : s === "denied" ? t("拒否") : s === "prompt" ? t("未決定（要求可能）") : s ?? t("確認中…");

  // 状態が変わったら変化ログへ自動記録（初回読み込み時は記録しない）
  useEffect(() => {
    const prev = prevStatesRef.current;
    const entries: PermLogEntry[] = [];
    for (const d of PERM_DEFS) {
      const now = states[d.name];
      const before = prev[d.name];
      if (now && before && now !== before) {
        entries.push({ at: new Date().toLocaleString("ja-JP"), name: d.label, from: stateLabel(before), to: stateLabel(now) });
      }
    }
    if (entries.length > 0) setLog((l) => [...entries, ...l].slice(0, 50));
    prevStatesRef.current = { ...prev, ...states };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [states]);

  useEffect(() => {
    let alive = true;
    statusRefs.current = [];
    const handlers: { status: PermissionStatus; fn: () => void }[] = [];
    const load = async () => {
      if (!navigator.permissions || typeof navigator.permissions.query !== "function") {
        const m: Record<string, string> = {};
        for (const d of PERM_DEFS) m[d.name] = t("不明（Permissions API 非対応）");
        if (alive) {
          setStates(m);
          setLastChecked(new Date().toLocaleTimeString("ja-JP"));
        }
        return;
      }
      for (const d of PERM_DEFS) {
        try {
          const st = await navigator.permissions.query({ name: d.name as PermissionName });
          if (!alive) return;
          statusRefs.current.push(st);
          setStates((s) => ({ ...s, [d.name]: st.state }));
          const fn = () => {
            if (alive) setStates((s) => ({ ...s, [d.name]: st.state }));
          };
          st.addEventListener("change", fn);
          handlers.push({ status: st, fn });
        } catch {
          if (alive) setStates((s) => ({ ...s, [d.name]: t("不明") }));
        }
      }
      if (alive) setLastChecked(new Date().toLocaleTimeString("ja-JP"));
    };
    void load();
    return () => {
      alive = false;
      for (const h of handlers) {
        try {
          h.status.removeEventListener("change", h.fn);
        } catch {
          /* noop */
        }
      }
    };
  }, []);

  const setResult = (name: string, text: string) =>
    setResults((r) => ({ ...r, [name]: `${text}（${new Date().toLocaleTimeString("ja-JP")}）` }));

  const refreshOne = async (name: PermName) => {
    try {
      const st = await navigator.permissions.query({ name: name as PermissionName });
      setStates((s) => ({ ...s, [name]: st.state }));
    } catch {
      /* 状態はそのまま */
    }
  };

  const refreshAll = async () => {
    if (!navigator.permissions || typeof navigator.permissions.query !== "function") {
      setNotice(t("このブラウザは Permissions API に対応していません"));
      return;
    }
    for (const d of PERM_DEFS) {
      try {
        const st = await navigator.permissions.query({ name: d.name as PermissionName });
        setStates((s) => ({ ...s, [d.name]: st.state }));
      } catch {
        /* 個別の失敗は無視して続行 */
      }
    }
    setLastChecked(new Date().toLocaleTimeString("ja-JP"));
    setNotice(t("全ての権限を再チェックしました"));
  };

  const request = async (name: PermName) => {
    setResult(name, t("リクエスト中…"));
    try {
      if (name === "notifications") {
        if (typeof Notification === "undefined") {
          setResult(name, t("このブラウザは通知に対応していません"));
          return;
        }
        const p = await Notification.requestPermission();
        setResult(name, t("結果: {p}", { "p": p }));
      } else if (name === "camera") {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        stream.getTracks().forEach((tr) => tr.stop());
        setResult(name, t("許可されました（取得後すぐに停止しました）"));
      } else if (name === "microphone") {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((tr) => tr.stop());
        setResult(name, t("許可されました（取得後すぐに停止しました）"));
      } else if (name === "geolocation") {
        await new Promise<void>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            () => resolve(),
            (e) => reject(e),
            { timeout: 10000 },
          );
        });
        setResult(name, t("許可されました（位置を取得できました）"));
      } else if (name === "clipboard-read") {
        const text = await navigator.clipboard.readText();
        setResult(name, t("読み取り成功（{len}文字）。内容は表示しません", { "len": text.length }));
      } else if (name === "clipboard-write") {
        await navigator.clipboard.writeText("");
        setResult(name, t("書き込みAPIの呼び出しに成功しました"));
      }
    } catch (e) {
      const msg =
        e instanceof DOMException
          ? `${e.name}: ${e.message}`
          : e && typeof e === "object" && "message" in e
            ? String((e as { message: unknown }).message)
            : t("拒否またはエラー");
      setResult(name, t("失敗: {msg}", { "msg": msg }));
    } finally {
      void refreshOne(name);
    }
  };

  const testNotification = () => {
    if (typeof Notification === "undefined") {
      setResult("notifications", t("このブラウザは通知に対応していません"));
      return;
    }
    if (Notification.permission !== "granted") {
      setResult("notifications", t("通知が許可されていません。先に「リクエスト」で許可してください"));
      return;
    }
    try {
      new Notification(t("テスト通知"), { body: t("権限マネージャからのテスト通知です。表示されれば通知は正常に動いています。") });
      setResult("notifications", t("テスト通知を送信しました"));
    } catch {
      setResult("notifications", t("テスト通知の送信に失敗しました"));
    }
  };

  const previewClipboard = async () => {
    setNotice("");
    try {
      const text = await navigator.clipboard.readText();
      setClipPreview({ text: text.slice(0, 100), len: text.length });
    } catch {
      setClipPreview(null);
      setNotice(t("クリップボードを読み取れませんでした（許可が必要です）"));
    }
  };

  const verifyClipboard = async () => {
    const text = clipInput.trim() ? clipInput : t("権限テスト");
    try {
      await navigator.clipboard.writeText(text);
      const back = await navigator.clipboard.readText();
      setClipVerify(back === text ? t("一致しました（書き込みと読み取りが正常です）") : t("読み戻した内容が一致しませんでした"));
    } catch {
      setClipVerify(t("検証に失敗しました（許可が必要です）"));
    }
    void refreshOne("clipboard-write");
  };

  const quickGeo = () => {
    setGeoText(t("取得中…"));
    if (!("geolocation" in navigator)) {
      setGeoText(t("このブラウザは位置情報に対応していません"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => setGeoText(t("{lat}, {lon}（精度 約{acc} m）", { "lat": p.coords.latitude.toFixed(6), "lon": p.coords.longitude.toFixed(6), "acc": Math.round(p.coords.accuracy) })),
      (e) => setGeoText(t("取得できません: {msg}", { "msg": e.message })),
      { timeout: 10000 },
    );
  };

  const saveSnap = () => {
    setSnaps((s) => [{ at: new Date().toLocaleString("ja-JP"), states: { ...states } }, ...s].slice(0, 10));
    setNotice(t("現在の状態をスナップショットに保存しました"));
  };

  const copyAll = async () => {
    const lines = PERM_DEFS.map((d) => `${d.label}: ${stateLabel(states[d.name])}${results[d.name] ? ` / ${results[d.name]}` : ""}`);
    if (await copyTextSafe(lines.join("\n"))) {
      setCopiedAll(true);
      window.setTimeout(() => setCopiedAll(false), 1500);
    }
  };

  const exportJson = () => {
    downloadTextFile("permissions.json", JSON.stringify({ states, results, log }, null, 2), "application/json");
  };

  const exportLogCsv = () => {
    const rows = ["at,name,from,to", ...log.map((e) => `"${e.at}","${e.name.replace(/"/g, '""')}","${e.from}","${e.to}"`)];
    downloadTextFile("permissions-log.csv", rows.join("\n"), "text/csv");
  };

  const grantedCount = PERM_DEFS.filter((d) => states[d.name] === "granted").length;
  const deniedCount = PERM_DEFS.filter((d) => states[d.name] === "denied").length;
  const promptCount = PERM_DEFS.filter((d) => states[d.name] === "prompt").length;
  const unknownCount = PERM_DEFS.length - grantedCount - deniedCount - promptCount;

  const shown = PERM_DEFS.filter((d) => {
    const s = states[d.name];
    const byFilter =
      filter === "all" ||
      (filter === "other" ? s !== "granted" && s !== "denied" && s !== "prompt" : s === filter);
    const byQuery = !query || d.label.toLowerCase().includes(query.toLowerCase());
    return byFilter && byQuery;
  });

  const latestSnap = snaps[0];
  const snapDiffs = latestSnap
    ? PERM_DEFS.filter((d) => (latestSnap.states[d.name] ?? "") !== (states[d.name] ?? "")).map((d) =>
        t("{label}: {from} → {to}", { "label": d.label, "from": stateLabel(latestSnap.states[d.name]), "to": stateLabel(states[d.name]) }),
      )
    : [];

  const supports: [string, boolean][] = [
    ["Permissions API", Boolean(navigator.permissions && typeof navigator.permissions.query === "function")],
    [t("通知 (Notification)"), typeof Notification !== "undefined"],
    [t("クリップボード (Clipboard)"), Boolean(navigator.clipboard)],
    [t("位置情報 (Geolocation)"), "geolocation" in navigator],
    [t("メディアデバイス"), Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === "function")],
  ];

  return (
    <div className={ROOT}>
      <AppHeader title={t("権限マネージャ")} />
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {t("ブラウザ権限の現在の状態です。状態は変更されると自動で更新されます。「リクエスト」を押すと実際にブラウザの許可ダイアログが出ます。")}
      </p>
      {notice && <NoteBox msg={notice} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("許可")} value={String(grantedCount)} sub={t("全{total}件中", { "total": PERM_DEFS.length })} />
        <Kpi label={t("拒否")} value={String(deniedCount)} />
        <Kpi label={t("未決定（要求可能）")} value={String(promptCount)} />
        <Kpi label={t("不明")} value={String(unknownCount)} sub={lastChecked ? t("最終確認 {time}", { "time": lastChecked }) : undefined} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN} onClick={() => void refreshAll()}>{t("全て再チェック")}</button>
        <select className={SEL} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t("状態で絞り込み")}>
          <option value="all">{t("全ての状態")}</option>
          <option value="granted">{t("許可のみ")}</option>
          <option value="denied">{t("拒否のみ")}</option>
          <option value="prompt">{t("未決定のみ")}</option>
          <option value="other">{t("不明のみ")}</option>
        </select>
        <input className={IN} placeholder={t("権限名で検索")} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t("権限名で検索")} />
        <button className={BTN2} onClick={() => void copyAll()}>{copiedAll ? <I18nText jp={"コピーしました"} iconPos="pre" /> : t("状態をまとめてコピー")}</button>
        <button className={BTN2} onClick={exportJson}>{t("JSONで書き出し")}</button>
        <button className={BTN2} onClick={saveSnap}>{t("スナップショットを保存")}</button>
      </div>

      <div className="flex flex-wrap gap-2">
        {supports.map(([name, ok]) => (
          <span key={name} className={`rounded-full px-2.5 py-1 text-xs font-medium ${ok ? "bg-emerald-900/70 text-emerald-200" : "bg-slate-700 text-slate-600 dark:text-slate-300"}`}>
            {ok ? <LucideGlyph name="check" size={11} /> : <LucideGlyph name="x" size={11} />} {name}
          </span>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う権限がありません")}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {shown.map((d) => (
            <div key={d.name} className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold"><NamedIcon name={d.icon} size={15} /> {d.label}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${stateBadge(states[d.name])}`}>{stateLabel(states[d.name])}</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button className={BTN2} onClick={() => void request(d.name)}>{t("リクエスト")}</button>
                {d.name === "notifications" && (
                  <button className={BTN2} onClick={testNotification}>{t("テスト通知を送る")}</button>
                )}
                {d.name === "geolocation" && (
                  <button className={BTN2} onClick={quickGeo}>{t("クイックテスト")}</button>
                )}
                <button className={BTN2} onClick={() => setOpenGuide(openGuide === d.name ? null : d.name)}>
                  {openGuide === d.name ? t("ガイドを閉じる") : t("ガイド")}
                </button>
              </div>
              {results[d.name] && <p className="mt-1.5 min-w-0 break-all text-xs text-slate-600 dark:text-slate-300">{results[d.name]}</p>}
              {d.name === "geolocation" && geoText && <p className="mt-1 min-w-0 break-all text-xs text-emerald-200">{geoText}</p>}
              {openGuide === d.name && <p className="mt-2 rounded-xl bg-slate-100 dark:bg-slate-900/70 p-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{d.guide}</p>}
              <p className={`mt-1 text-[11px] ${stateColor(states[d.name])}`}>{d.name}</p>
            </div>
          ))}
        </div>
      )}

      <Section title={t("クリップボードテスト")}>
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button className={BTN} onClick={() => void previewClipboard()}>{t("読み取りプレビュー")}</button>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("押した時だけ、中身の先頭100文字を表示します")}</span>
          </div>
          {clipPreview && (
            <div className="rounded-xl bg-slate-100 dark:bg-slate-900/70 p-2 text-xs text-slate-200">
              <div className="mb-1 text-slate-500 dark:text-slate-400">{t("全{len}文字", { "len": clipPreview.len })}</div>
              <div className="whitespace-pre-wrap break-all">{clipPreview.text || t("（空です）")}</div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <input className={`${IN} min-w-0 flex-1`} value={clipInput} onChange={(e) => setClipInput(e.target.value)} placeholder={t("書き込む文字列（空欄なら「権限テスト」）")} aria-label={t("書き込む文字列")} />
            <button className={BTN} onClick={() => void verifyClipboard()}>{t("書いて読み戻して検証")}</button>
          </div>
          {clipVerify && <p className="text-sm text-slate-700 dark:text-slate-200">{clipVerify}</p>}
        </div>
      </Section>

      <Section
        title={t("スナップショットと比較")}
        action={snaps.length > 0 ? <button className={BTN2} onClick={() => setSnaps([])}>{t("全て消す")}</button> : undefined}
      >
        {snaps.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだ保存していません。「スナップショットを保存」で今の状態を記録し、後から変化を比べられます。")}</p>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-slate-700 dark:text-slate-200">
              {t("最新のスナップショット（{at}）との差分:", { "at": latestSnap.at })}{" "}
              {snapDiffs.length === 0 ? t("変化なし") : ""}
            </p>
            {snapDiffs.map((line) => (
              <p key={line} className="text-xs text-amber-200">{line}</p>
            ))}
            <div className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">
              {snaps.map((s, i) => (
                <div key={`${s.at}-${i}`} className="flex flex-wrap items-center gap-2">
                  <span className="tabular-nums">{s.at}</span>
                  <span>{PERM_DEFS.map((d) => `${d.label}:${stateLabel(s.states[d.name])}`).join(" / ")}</span>
                  <button className={BTN2} onClick={() => setSnaps((list) => list.filter((_, j) => j !== i))}>{t("削除")}</button>
                </div>
              ))}
            </div>
          </div>
        )}
      </Section>

      <Section
        title={t("状態の変化ログ")}
        action={log.length > 0 ? (
          <span className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={exportLogCsv}>{t("CSVで書き出し")}</button>
            <button className={BTN2} onClick={() => setLog([])}>{t("ログを消す")}</button>
          </span>
        ) : undefined}
      >
        {log.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだ変化は記録されていません。権限の状態が変わると自動で記録されます。")}</p>
        ) : (
          <div className="flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-300">
            {log.slice(0, 20).map((e, i) => (
              <div key={i} className="flex min-w-0 flex-wrap gap-2">
                <span className="shrink-0 tabular-nums text-slate-900 dark:text-slate-500">{e.at}</span>
                <span className="font-semibold">{e.name}</span>
                <span>{e.from} → {e.to}</span>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

/* ================= 7. センサーと位置情報 ================= */

type OrientState = { alpha: number | null; beta: number | null; gamma: number | null } | null;
type MotionState = {
  ax: number | null; ay: number | null; az: number | null;
  gx: number | null; gy: number | null; gz: number | null;
  rx: number | null; ry: number | null; rz: number | null;
} | null;
type PosState = {
  lat: number; lon: number; acc: number | null; alt: number | null;
  speed: number | null; heading: number | null; time: string;
} | null;
type PosHistEntry = { lat: number; lon: number; acc: number | null; time: string };
type SensorSample = { at: string; alpha: number | null; beta: number | null; gamma: number | null; mag: number | null };

function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function toDms(v: number, posMark: string, negMark: string): string {
  const dir = v >= 0 ? posMark : negMark;
  const a = Math.abs(v);
  const d = Math.floor(a);
  const m = Math.floor((a - d) * 60);
  const s = ((a - d) * 60 - m) * 60;
  return `${dir} ${d}° ${m}′ ${s.toFixed(1)}″`;
}

function fmtDist(m: number): string {
  if (!Number.isFinite(m)) return "—";
  if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
  return `${Math.round(m)} m`;
}

export function SensorsApp() {
  const [orientOn, setOrientOn] = useState(false);
  const [orient, setOrient] = useState<OrientState>(null);
  const [orientAbs, setOrientAbs] = useState<boolean | null>(null);
  const [orientMsg, setOrientMsg] = useState("");
  const [motionOn, setMotionOn] = useState(false);
  const [motion, setMotion] = useState<MotionState>(null);
  const [motionMsg, setMotionMsg] = useState("");
  const [magHist, setMagHist] = useState<number[]>([]);
  const [shakeCount, setShakeCount] = useLocal<number>("webos.sensors.shakeCount", 0);
  const [shakeThreshold, setShakeThreshold] = useLocal<number>("webos.sensors.shakeThreshold", 25);
  const [recOn, setRecOn] = useState(false);
  const [samples, setSamples] = useLocal<SensorSample[]>("webos.sensors.samples", []);
  const [pos, setPos] = useLocal<PosState>("webos.sensors.lastPos", null);
  const [posHistory, setPosHistory] = useLocal<PosHistEntry[]>("webos.sensors.posHistory", []);
  const [posErr, setPosErr] = useState("");
  const [posCopied, setPosCopied] = useState(false);
  const [histCopiedIdx, setHistCopiedIdx] = useState(-1);
  const [valuesCopied, setValuesCopied] = useState(false);
  const [watching, setWatching] = useState(false);
  const [posUpdates, setPosUpdates] = useState(0);
  const [highAcc, setHighAcc] = useLocal<boolean>("webos.sensors.highAccuracy", true);
  const [coordMode, setCoordMode] = useState<"deg" | "dms">("deg");
  const watchIdRef = useRef<number | null>(null);
  const orientRef = useRef<OrientState>(null);
  const motionRef = useRef<MotionState>(null);
  const lastShakeRef = useRef(0);
  const shakeThresholdRef = useRef(shakeThreshold);
  shakeThresholdRef.current = shakeThreshold;

  // 向きセンサー
  useEffect(() => {
    if (!orientOn) return;
    const handler = (e: DeviceOrientationEvent) => {
      const v = { alpha: e.alpha, beta: e.beta, gamma: e.gamma };
      orientRef.current = v;
      setOrient(v);
      setOrientAbs(e.absolute);
    };
    window.addEventListener("deviceorientation", handler);
    return () => window.removeEventListener("deviceorientation", handler);
  }, [orientOn]);

  // モーションセンサー（大きさの履歴とシェイク検知もここで行う）
  useEffect(() => {
    if (!motionOn) return;
    const handler = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      const g = e.acceleration;
      const r = e.rotationRate;
      const v: MotionState = {
        ax: a?.x ?? null, ay: a?.y ?? null, az: a?.z ?? null,
        gx: g?.x ?? null, gy: g?.y ?? null, gz: g?.z ?? null,
        rx: r?.alpha ?? null, ry: r?.beta ?? null, rz: r?.gamma ?? null,
      };
      motionRef.current = v;
      setMotion(v);
      if (v && v.ax !== null && v.ay !== null && v.az !== null) {
        const mag = Math.sqrt(v.ax * v.ax + v.ay * v.ay + v.az * v.az);
        setMagHist((h) => [...h.slice(-59), Math.round(mag * 10) / 10]);
        const now = Date.now();
        if (mag >= shakeThresholdRef.current && now - lastShakeRef.current > 600) {
          lastShakeRef.current = now;
          setShakeCount((c) => c + 1);
        }
      }
    };
    window.addEventListener("devicemotion", handler);
    return () => window.removeEventListener("devicemotion", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motionOn]);

  // センサー記録: 記録中は0.5秒ごとに最新値をサンプルとして保存
  useEffect(() => {
    if (!recOn) return;
    const id = setInterval(() => {
      const o = orientRef.current;
      const m = motionRef.current;
      const mag =
        m && m.ax !== null && m.ay !== null && m.az !== null
          ? Math.round(Math.sqrt(m.ax * m.ax + m.ay * m.ay + m.az * m.az) * 100) / 100
          : null;
      setSamples((s) => [
        ...s.slice(-599),
        { at: new Date().toLocaleTimeString("ja-JP"), alpha: o?.alpha ?? null, beta: o?.beta ?? null, gamma: o?.gamma ?? null, mag },
      ]);
    }, 500);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recOn]);

  // 位置情報ウォッチの後片付け
  useEffect(
    () => () => {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
    },
    [],
  );

  const toggleOrient = async () => {
    if (orientOn) {
      setOrientOn(false);
      return;
    }
    setOrientMsg("");
    const DOE = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof DOE.requestPermission === "function") {
      try {
        const res = await DOE.requestPermission();
        if (res !== "granted") {
          setOrientMsg(t("向きセンサーの許可が得られませんでした"));
          return;
        }
      } catch {
        setOrientMsg(t("向きセンサーの許可リクエストに失敗しました"));
        return;
      }
    }
    if (typeof DeviceOrientationEvent === "undefined") {
      setOrientMsg(t("このブラウザは DeviceOrientation に対応していません"));
      return;
    }
    setOrientOn(true);
    setOrientMsg(t("取得中…（値が変わらない場合は端末にセンサーがないか、ブラウザが値を返していません）"));
  };

  const toggleMotion = async () => {
    if (motionOn) {
      setMotionOn(false);
      return;
    }
    setMotionMsg("");
    const DME = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof DME.requestPermission === "function") {
      try {
        const res = await DME.requestPermission();
        if (res !== "granted") {
          setMotionMsg(t("モーションセンサーの許可が得られませんでした"));
          return;
        }
      } catch {
        setMotionMsg(t("モーションセンサーの許可リクエストに失敗しました"));
        return;
      }
    }
    if (typeof DeviceMotionEvent === "undefined") {
      setMotionMsg(t("このブラウザは DeviceMotion に対応していません"));
      return;
    }
    setMotionOn(true);
    setMotionMsg(t("取得中…（端末を動かすと値が変わります）"));
  };

  const applyPos = (p: GeolocationPosition) => {
    setPosErr("");
    const entry: PosHistEntry = {
      lat: p.coords.latitude,
      lon: p.coords.longitude,
      acc: p.coords.accuracy,
      time: new Date(p.timestamp).toLocaleTimeString("ja-JP"),
    };
    setPos({
      lat: p.coords.latitude,
      lon: p.coords.longitude,
      acc: p.coords.accuracy,
      alt: p.coords.altitude,
      speed: p.coords.speed,
      heading: p.coords.heading,
      time: entry.time,
    });
    setPosHistory((h) => {
      const last = h[h.length - 1];
      if (last && last.lat === entry.lat && last.lon === entry.lon) return h;
      return [...h.slice(-99), entry];
    });
    setPosUpdates((c) => c + 1);
  };
  const applyPosErr = (e: GeolocationPositionError) => {
    setPosErr(t("位置情報を取得できません: {msg}（コード {code}）", { "msg": e.message, "code": e.code }));
  };

  const getOnce = () => {
    setPosErr("");
    if (!("geolocation" in navigator)) {
      setPosErr(t("このブラウザは位置情報に対応していません"));
      return;
    }
    navigator.geolocation.getCurrentPosition(applyPos, applyPosErr, { timeout: 15000, enableHighAccuracy: highAcc });
  };

  const toggleWatch = () => {
    if (watching) {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
      setWatching(false);
      return;
    }
    setPosErr("");
    if (!("geolocation" in navigator)) {
      setPosErr(t("このブラウザは位置情報に対応していません"));
      return;
    }
    watchIdRef.current = navigator.geolocation.watchPosition(applyPos, applyPosErr, {
      timeout: 15000,
      enableHighAccuracy: highAcc,
    });
    setWatching(true);
  };

  const copyValues = async () => {
    const lines = [
      t("向き: alpha {alpha} / beta {beta} / gamma {gamma}", { "alpha": fmtNum(orient?.alpha, 1), "beta": fmtNum(orient?.beta, 1), "gamma": fmtNum(orient?.gamma, 1) }),
      t("加速度（重力込み）: {ax} / {ay} / {az}", { "ax": fmtNum(motion?.ax, 2), "ay": fmtNum(motion?.ay, 2), "az": fmtNum(motion?.az, 2) }),
      pos ? t("位置: {lat}, {lon}（精度 約{acc} m）", { "lat": pos.lat.toFixed(6), "lon": pos.lon.toFixed(6), "acc": pos.acc !== null ? Math.round(pos.acc) : "—" }) : t("位置: 未取得"),
    ];
    if (await copyTextSafe(lines.join("\n"))) {
      setValuesCopied(true);
      window.setTimeout(() => setValuesCopied(false), 1500);
    }
  };

  const exportSamplesCsv = () => {
    const rows = ["at,alpha,beta,gamma,accel_magnitude", ...samples.map((s) => `${s.at},${s.alpha ?? ""},${s.beta ?? ""},${s.gamma ?? ""},${s.mag ?? ""}`)];
    downloadTextFile("sensor-samples.csv", rows.join("\n"), "text/csv");
  };

  const exportPosCsv = () => {
    const rows = ["time,lat,lon,accuracy_m", ...posHistory.map((p) => `${p.time},${p.lat},${p.lon},${p.acc ?? ""}`)];
    downloadTextFile("position-history.csv", rows.join("\n"), "text/csv");
  };

  const magNow =
    motion && motion.ax !== null && motion.ay !== null && motion.az !== null
      ? Math.sqrt(motion.ax * motion.ax + motion.ay * motion.ay + motion.az * motion.az)
      : null;

  const heading = orient?.alpha ?? null;
  const headingDirs = [t("北"), t("北東"), t("東"), t("南東"), t("南"), t("南西"), t("西"), t("北西")];
  const headingLabel = heading !== null ? headingDirs[Math.round(heading / 45) % 8] : null;

  const bubbleX = Math.max(-40, Math.min(40, ((orient?.gamma ?? 0) / 45) * 40));
  const bubbleY = Math.max(-40, Math.min(40, ((orient?.beta ?? 0) / 45) * 40));
  const isLevel = orient !== null && Math.abs(orient.beta ?? 99) < 3 && Math.abs(orient.gamma ?? 99) < 3;

  const totalDist = (() => {
    let sum = 0;
    for (let i = 1; i < posHistory.length; i++) {
      sum += haversineM(posHistory[i - 1].lat, posHistory[i - 1].lon, posHistory[i].lat, posHistory[i].lon);
    }
    return sum;
  })();
  const straightDist =
    posHistory.length >= 2
      ? haversineM(posHistory[0].lat, posHistory[0].lon, posHistory[posHistory.length - 1].lat, posHistory[posHistory.length - 1].lon)
      : 0;

  const sampleMags = samples.map((s) => s.mag).filter((v): v is number => v !== null && Number.isFinite(v));
  const magMax = sampleMags.length ? Math.max(...sampleMags) : null;
  const magAvg = sampleMags.length ? sampleMags.reduce((a, b) => a + b, 0) / sampleMags.length : null;

  const supports: [string, boolean][] = [
    ["DeviceOrientation", typeof DeviceOrientationEvent !== "undefined"],
    ["DeviceMotion", typeof DeviceMotionEvent !== "undefined"],
    [t("位置情報 (Geolocation)"), "geolocation" in navigator],
    [t("絶対方位センサー"), orientAbs === true],
  ];

  const coordText = (lat: number, lon: number) =>
    coordMode === "dms"
      ? `${toDms(lat, t("北緯"), t("南緯"))} / ${toDms(lon, t("東経"), t("西経"))}`
      : `${lat.toFixed(6)} / ${lon.toFixed(6)}`;

  return (
    <div className={ROOT}>
      <AppHeader title={t("センサーと位置情報")} />

      <div className="flex flex-wrap items-center gap-2">
        {supports.map(([name, ok]) => (
          <span key={name} className={`rounded-full px-2.5 py-1 text-xs font-medium ${ok ? "bg-emerald-900/70 text-emerald-200" : "bg-slate-700 text-slate-600 dark:text-slate-300"}`}>
            {ok ? <LucideGlyph name="check" size={11} /> : <LucideGlyph name="x" size={11} />} {name}
          </span>
        ))}
        <button className={BTN2} onClick={() => void copyValues()}>{valuesCopied ? <I18nText jp={"コピーしました"} iconPos="pre" /> : t("現在値をコピー")}</button>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Section
          title={t("向き（DeviceOrientation）")}
          action={
            <button className={orientOn ? BTN2 : BTN} onClick={() => void toggleOrient()}>
              {orientOn ? t("停止") : t("開始")}
            </button>
          }
        >
          {orientMsg && <p className="mb-1 text-xs text-slate-500 dark:text-slate-400">{orientMsg}</p>}
          {orientOn ? (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-3 gap-2 text-center">
                {(
                  [
                    [t("alpha（方位）"), orient?.alpha],
                    [t("beta（前後傾き）"), orient?.beta],
                    [t("gamma（左右傾き）"), orient?.gamma],
                  ] as [string, number | null | undefined][]
                ).map(([label, v]) => (
                  <div key={label} className="rounded-xl bg-slate-100 dark:bg-slate-900 p-2">
                    <div className="text-lg font-bold tabular-nums">{v === null || v === undefined ? "—" : v.toFixed(1)}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-start gap-3">
                <div className="relative h-28 w-28 shrink-0 rounded-full bg-slate-100 dark:bg-slate-900 ring-1 ring-slate-300 dark:ring-slate-700">
                  <div
                    className="absolute inset-0 transition-transform duration-150"
                    style={{ transform: `rotate(${heading !== null ? -heading : 0}deg)` }}
                  >
                    <span className="absolute left-1/2 top-1 -translate-x-1/2 text-xs font-bold text-red-400">N</span>
                    <span className="absolute bottom-1 left-1/2 -translate-x-1/2 text-xs text-slate-500 dark:text-slate-400">S</span>
                    <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-xs text-slate-500 dark:text-slate-400">E</span>
                    <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-xs text-slate-500 dark:text-slate-400">W</span>
                    <span className="absolute left-1/2 top-4 h-8 w-0.5 -translate-x-1/2 bg-red-400" />
                  </div>
                  <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-300" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-slate-700 dark:text-slate-200">
                    {heading !== null ? t("方位: {deg}°（{dir}）", { "deg": heading.toFixed(0), "dir": headingLabel ?? "" }) : t("方位: 取得できていません")}
                  </div>
                  <div className="mt-2">
                    <div className="mb-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{t("水準器（傾き）")}</span>
                      {isLevel ? <span className={CHIP}>{t("水平です")}</span> : <span className={CHIP}>{t("傾いています")}</span>}
                    </div>
                    <div className="relative h-24 overflow-hidden rounded-2xl bg-slate-100 dark:bg-slate-900 ring-1 ring-slate-300 dark:ring-slate-700">
                      <span className="absolute left-1/2 top-0 h-full w-px bg-slate-700" />
                      <span className="absolute left-0 top-1/2 h-px w-full bg-slate-700" />
                      <span
                        className="absolute left-1/2 top-1/2 h-7 w-7 rounded-full bg-sky-400/70 ring-2 ring-sky-200/60 transition-transform duration-100"
                        style={{ transform: `translate(calc(-50% + ${bubbleX}px), calc(-50% + ${bubbleY}px))` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t("開始すると方位コンパスと水準器が動きます。センサーが無い端末では値が返りません。")}</p>
          )}
        </Section>

        <Section
          title={t("動き（DeviceMotion）")}
          action={
            <button className={motionOn ? BTN2 : BTN} onClick={() => void toggleMotion()}>
              {motionOn ? t("停止") : t("開始")}
            </button>
          }
        >
          {motionMsg && <p className="mb-1 text-xs text-slate-500 dark:text-slate-400">{motionMsg}</p>}
          {motionOn ? (
            <div className="flex flex-col gap-2">
              <div className="text-sm">
                <Row label={t("加速度（重力込み）x/y/z")} value={`${fmtNum(motion?.ax, 2)} / ${fmtNum(motion?.ay, 2)} / ${fmtNum(motion?.az, 2)}`} />
                <Row label={t("加速度（重力なし）x/y/z")} value={`${fmtNum(motion?.gx, 2)} / ${fmtNum(motion?.gy, 2)} / ${fmtNum(motion?.gz, 2)}`} />
                <Row label={t("回転速度 α/β/γ")} value={`${fmtNum(motion?.rx, 1)} / ${fmtNum(motion?.ry, 1)} / ${fmtNum(motion?.rz, 1)}`} />
                <Row label={t("加速度の大きさ")} value={magNow !== null ? `${magNow.toFixed(2)} m/s²` : t("取得できません")} />
              </div>
              {magHist.length >= 2 && (
                <div>
                  <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("加速度の大きさの推移")}</div>
                  <Spark values={magHist} color="#fbbf24" min={0} />
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <span className={CHIP}>{t("シェイク検知: {count}回", { "count": shakeCount })}</span>
                <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
                  {t("しきい値")}
                  <select className={SEL} value={shakeThreshold} onChange={(e) => setShakeThreshold(Number(e.target.value))} aria-label={t("シェイクしきい値")}>
                    {[15, 20, 25, 30, 40].map((v) => (
                      <option key={v} value={v}>{v} m/s²</option>
                    ))}
                  </select>
                </label>
                <button className={BTN2} onClick={() => setShakeCount(0)}>{t("回数をリセット")}</button>
              </div>
              <p className="text-xs text-slate-900 dark:text-slate-500">{t("端末を強く振ると、加速度の大きさがしきい値を超えた回数を数えます（0.6秒以内の連続検知は1回）。")}</p>
            </div>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t("開始すると加速度と回転速度を表示します。")}</p>
          )}
        </Section>
      </div>

      <Section
        title={t("センサー記録（0.5秒ごと）")}
        action={
          <span className="flex flex-wrap gap-2">
            <button className={recOn ? BTN2 : BTN} onClick={() => setRecOn((v) => !v)}>{recOn ? t("記録を停止") : t("記録を開始")}</button>
            {samples.length > 0 && (
              <>
                <button className={BTN2} onClick={exportSamplesCsv}>{t("CSVで書き出し")}</button>
                <button className={BTN2} onClick={() => setSamples([])}>{t("記録を消す")}</button>
              </>
            )}
          </span>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {t("記録中は向きと加速度の大きさを0.5秒ごとに保存します（最大600件）。現在の記録: {count}件", { "count": samples.length })}
          {recOn && <span className="text-emerald-300"> <LucideGlyph name="circle" size={9} /> {t("記録中…")}</span>}
        </p>
        {magMax !== null && magAvg !== null && (
          <div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className={CHIP}>{t("加速度の大きさ")} {t("最高 {value}", { "value": magMax.toFixed(2) })} m/s²</span>
            <span className={CHIP}>{t("加速度の大きさ")} {t("平均 {value}", { "value": magAvg.toFixed(2) })} m/s²</span>
          </div>
        )}
        {samples.length > 0 && (
          <div className="mt-1 max-h-28 overflow-auto text-xs text-slate-500 dark:text-slate-400">
            {[...samples].reverse().slice(0, 8).map((s, i) => (
              <div key={i} className="flex flex-wrap gap-x-3">
                <span className="tabular-nums">{s.at}</span>
                <span>α {fmtNum(s.alpha, 1)}</span>
                <span>β {fmtNum(s.beta, 1)}</span>
                <span>γ {fmtNum(s.gamma, 1)}</span>
                <span>{t("大きさ")} {fmtNum(s.mag, 2)}</span>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title={t("位置情報")}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <button className={BTN} onClick={getOnce}>{t("現在地を取得")}</button>
          <button className={watching ? BTN2 : BTN} onClick={toggleWatch}>
            {watching ? t("追跡を停止") : t("継続追跡（watch）")}
          </button>
          {watching && <span className="text-xs text-emerald-300">{t("追跡中…")}（{t("{count}回更新", { "count": posUpdates })}）</span>}
          <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
            <Switch checked={highAcc} onChange={(v) => setHighAcc(v)} />
            {t("高精度モード")}
          </label>
          <span className="flex overflow-hidden rounded-lg ring-1 ring-slate-300 dark:ring-slate-700">
            <Tabs value={coordMode} onChange={(v) => setCoordMode(v as typeof coordMode)} items={[{ value: "deg", label: t("10進数") }, { value: "dms", label: t("度分秒") }]} />
          </span>
          {pos && (
            <button
              className={BTN2}
              onClick={() => {
                void navigator.clipboard.writeText(`${pos.lat.toFixed(6)}, ${pos.lon.toFixed(6)}`).then(() => {
                  setPosCopied(true);
                  window.setTimeout(() => setPosCopied(false), 1500);
                }).catch(() => undefined);
              }}
            >
              {posCopied ? <I18nText jp={"コピーしました"} iconPos="pre" /> : t("座標をコピー")}
            </button>
          )}
        </div>
        {posErr && <ErrBox msg={posErr} />}
        {pos ? (
          <div className="text-sm">
            <Row label={t("緯度 / 経度")} value={coordText(pos.lat, pos.lon)} />
            <Row label={t("精度")} value={pos.acc !== null ? t("約 {acc} m", { "acc": Math.round(pos.acc) }) : t("取得できません")} />
            <Row label={t("高度")} value={pos.alt !== null ? `${pos.alt.toFixed(1)} m` : t("取得できません")} />
            <Row label={t("速度")} value={pos.speed !== null ? `${pos.speed.toFixed(1)} m/s（${(pos.speed * 3.6).toFixed(1)} km/h）` : t("取得できません")} />
            <Row label={t("方角")} value={pos.heading !== null ? `${pos.heading.toFixed(0)}°` : t("取得できません")} />
            <Row label={t("取得時刻")} value={pos.time} />
            <div className="mt-2 flex flex-wrap gap-2">
              <a className={BTN2} href={`https://www.google.com/maps?q=${pos.lat},${pos.lon}`} target="_blank" rel="noreferrer">{t("Googleマップで開く")}</a>
              <a className={BTN2} href={`https://www.openstreetmap.org/?mlat=${pos.lat}&mlon=${pos.lon}#map=16/${pos.lat}/${pos.lon}`} target="_blank" rel="noreferrer">{t("OpenStreetMapで開く")}</a>
            </div>
          </div>
        ) : (
          !posErr && <p className="text-sm text-slate-500 dark:text-slate-400">{t("まだ取得していません")}</p>
        )}
      </Section>

      <Section
        title={t("位置の履歴と移動距離")}
        action={posHistory.length > 0 ? (
          <span className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={exportPosCsv}>{t("CSVで書き出し")}</button>
            <button className={BTN2} onClick={() => setPosHistory([])}>{t("履歴を消す")}</button>
          </span>
        ) : undefined}
      >
        {posHistory.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("位置を取得するたびに履歴へ記録します。連続取得では移動距離も計算できます。")}</p>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <span className={CHIP}>{t("記録 {count}件", { "count": posHistory.length })}</span>
              <span className={CHIP}>{t("累計移動距離 約{dist}", { "dist": fmtDist(totalDist) })}</span>
              <span className={CHIP}>{t("最初→最新の直線距離 約{dist}", { "dist": fmtDist(straightDist) })}</span>
            </div>
            <div className="flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-300">
              {[...posHistory].reverse().slice(0, 10).map((p, i) => {
                const origIdx = posHistory.length - 1 - i;
                return (
                  <div key={i} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="shrink-0 tabular-nums text-slate-900 dark:text-slate-500">{p.time}</span>
                    <span className="min-w-0 flex-1 break-all">{coordText(p.lat, p.lon)}</span>
                    <span className="shrink-0 text-slate-900 dark:text-slate-500">{p.acc !== null ? t("精度 約{acc} m", { "acc": Math.round(p.acc) }) : ""}</span>
                    <button
                      className={BTN2}
                      onClick={() => {
                        void navigator.clipboard.writeText(`${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`).then(() => {
                          setHistCopiedIdx(origIdx);
                          window.setTimeout(() => setHistCopiedIdx(-1), 1500);
                        }).catch(() => undefined);
                      }}
                    >
                      {histCopiedIdx === origIdx ? <I18nText jp={"コピーしました"} iconPos="pre" /> : t("座標をコピー")}
                    </button>
                    <button className={BTN2} onClick={() => setPosHistory((h) => h.filter((_, j) => j !== origIdx))}>{t("削除")}</button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Section>
    </div>
  );
}

/* ================= 8. カメラ・マイクチェック ================= */

type DevItem = { deviceId: string; kind: string; label: string; hasLabel: boolean };
type CheckEntry = { at: string; kind: string; detail: string };
type CamInfo = { w?: number; h?: number; fps?: number; facing?: string; capText: string };

const AV_RES_OPTIONS: { key: string; label: string; w: number; h: number }[] = [
  { key: "default", label: "default", w: 0, h: 0 },
  { key: "640x480", label: "640 × 480", w: 640, h: 480 },
  { key: "1280x720", label: "1280 × 720", w: 1280, h: 720 },
  { key: "1920x1080", label: "1920 × 1080", w: 1920, h: 1080 },
];

export function AvCheckApp() {
  const [devices, setDevices] = useState<DevItem[]>([]);
  const [listErr, setListErr] = useState("");
  const [camId, setCamId] = useLocal("webos.avcheck.camId", "");
  const [micId, setMicId] = useLocal("webos.avcheck.micId", "");
  const [spkId, setSpkId] = useLocal("webos.avcheck.spkId", "");
  const [resKey, setResKey] = useLocal("webos.avcheck.res", "1280x720");
  const [mirror, setMirror] = useLocal<boolean>("webos.avcheck.mirror", false);
  const [checks, setChecks] = useLocal<CheckEntry[]>("webos.avcheck.history", []);
  const [checkQuery, setCheckQuery] = useState("");
  const [checksCopied, setChecksCopied] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [camErr, setCamErr] = useState("");
  const [camInfo, setCamInfo] = useState<CamInfo | null>(null);
  const [photo, setPhoto] = useState<{ url: string; w: number; h: number; size: number } | null>(null);
  const [photoErr, setPhotoErr] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [micErr, setMicErr] = useState("");
  const [micLevel, setMicLevel] = useState(0);
  const [micPeak, setMicPeak] = useState(0);
  const [micHist, setMicHist] = useState<number[]>([]);
  const [recOn, setRecOn] = useState(false);
  const [recErr, setRecErr] = useState("");
  const [recData, setRecData] = useState<{ url: string; size: number; dur: number } | null>(null);
  const [spkMsg, setSpkMsg] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camBoxRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef(0);
  const micPeakRef = useRef(0);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recStartRef = useRef(0);

  const pushCheck = (kind: string, detail: string) =>
    setChecks((c) => [{ at: new Date().toLocaleString("ja-JP"), kind, detail }, ...c].slice(0, 50));

  const loadDevices = async () => {
    setListErr("");
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== "function") {
      setListErr(t("このブラウザは enumerateDevices に対応していません"));
      setDevices([]);
      return;
    }
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(
        list.map((d) => ({
          deviceId: d.deviceId,
          kind: d.kind,
          label: d.label || t("（ラベルなし：許可後に表示される場合があります）"),
          hasLabel: Boolean(d.label),
        })),
      );
    } catch {
      setListErr(t("デバイス一覧を取得できませんでした"));
    }
  };

  useEffect(() => {
    void loadDevices();
    const md = navigator.mediaDevices as unknown as {
      addEventListener?: (t: string, f: () => void) => void;
      removeEventListener?: (t: string, f: () => void) => void;
    } | undefined;
    const onChange = () => void loadDevices();
    if (md && md.addEventListener) md.addEventListener("devicechange", onChange);
    return () => {
      if (md && md.removeEventListener) md.removeEventListener("devicechange", onChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const fs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", fs);
    return () => document.removeEventListener("fullscreenchange", fs);
  }, []);

  // 録音再生の出力先（スピーカー）を選択に追従させる
  useEffect(() => {
    const el = audioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!el || typeof el.setSinkId !== "function" || !recData) return;
    el.setSinkId(spkId).then(() => {
      setSpkMsg(spkId ? t("録音の再生先を選択したスピーカーに設定しました") : t("録音の再生先を既定に戻しました"));
    }).catch(() => {
      setSpkMsg(t("再生先の設定に失敗しました"));
    });
  }, [spkId, recData]);

  const stopCam = () => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((tr) => tr.stop());
      camStreamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamOn(false);
    setCamInfo(null);
  };

  const stopMic = () => {
    cancelAnimationFrame(micRafRef.current);
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((tr) => tr.stop());
      micStreamRef.current = null;
    }
    if (micCtxRef.current) {
      void micCtxRef.current.close().catch(() => undefined);
      micCtxRef.current = null;
    }
    if (micOn) pushCheck(t("マイク"), t("停止（ピーク {pct}%）", { "pct": Math.round(micPeakRef.current * 100) }));
    setMicLevel(0);
    setMicOn(false);
  };

  const stopRecStream = () => {
    if (recStreamRef.current) {
      recStreamRef.current.getTracks().forEach((tr) => tr.stop());
      recStreamRef.current = null;
    }
  };

  // アンマウント時は全停止
  useEffect(
    () => () => {
      if (camStreamRef.current) camStreamRef.current.getTracks().forEach((tr) => tr.stop());
      if (micStreamRef.current) micStreamRef.current.getTracks().forEach((tr) => tr.stop());
      stopRecStream();
      cancelAnimationFrame(micRafRef.current);
      if (micCtxRef.current) void micCtxRef.current.close().catch(() => undefined);
      if (photo) URL.revokeObjectURL(photo.url);
      if (recData) URL.revokeObjectURL(recData.url);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const startCam = async () => {
    setCamErr("");
    stopCam();
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      setCamErr(t("このブラウザは getUserMedia に対応していません"));
      return;
    }
    try {
      const resOpt = AV_RES_OPTIONS.find((o) => o.key === resKey);
      const video: MediaTrackConstraints = {
        ...(camId ? { deviceId: { exact: camId } } : {}),
        ...(resOpt && resOpt.w > 0 ? { width: { ideal: resOpt.w }, height: { ideal: resOpt.h } } : {}),
      };
      const stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
      camStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      const track = stream.getVideoTracks()[0];
      let info: CamInfo = { capText: "" };
      if (track) {
        try {
          const s = track.getSettings();
          info = { w: s.width, h: s.height, fps: s.frameRate, facing: s.facingMode, capText: "" };
        } catch {
          /* 設定が取れない環境では空のまま */
        }
        try {
          const caps = (track as unknown as { getCapabilities?: () => { width?: { max?: number }; height?: { max?: number } } }).getCapabilities?.();
          if (caps && caps.width && caps.height) {
            info.capText = t("対応最大 {w} × {h}", { "w": caps.width.max ?? "?", "h": caps.height.max ?? "?" });
          }
        } catch {
          /* 対応範囲が取れない環境では表示しない */
        }
      }
      setCamInfo(info);
      setCamOn(true);
      pushCheck(t("カメラ"), t("開始しました（実解像度 {w} × {h}）", { "w": info.w ?? "?", "h": info.h ?? "?" }));
      void loadDevices();
    } catch (e) {
      setCamErr(
        t("カメラを開始できませんでした: {detail}", { detail: e instanceof DOMException ? t("{name}（許可が拒否されたか、デバイスが見つかりません）", { "name": e.name }) : t("不明なエラー") }),
      );
    }
  };

  const takePhoto = () => {
    setPhotoErr("");
    const v = videoRef.current;
    if (!v || !v.videoWidth || !v.videoHeight) {
      setPhotoErr(t("映像がまだ届いていません。カメラ開始後に押してください"));
      return;
    }
    try {
      const canvas = document.createElement("canvas");
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        setPhotoErr(t("撮影に失敗しました"));
        return;
      }
      if (mirror) {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(v, 0, 0);
      canvas.toBlob((blob) => {
        if (!blob) {
          setPhotoErr(t("撮影に失敗しました"));
          return;
        }
        if (photo) URL.revokeObjectURL(photo.url);
        const url = URL.createObjectURL(blob);
        setPhoto({ url, w: canvas.width, h: canvas.height, size: blob.size });
        pushCheck(t("カメラ"), t("写真を撮影しました（{w} × {h}）", { "w": canvas.width, "h": canvas.height }));
      }, "image/png");
    } catch {
      setPhotoErr(t("撮影に失敗しました"));
    }
  };

  const downloadPhoto = () => {
    if (!photo) return;
    const a = document.createElement("a");
    a.href = photo.url;
    a.download = "avcheck-photo.png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const toggleCamFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (camBoxRef.current) await camBoxRef.current.requestFullscreen();
    } catch {
      setCamErr(t("フルスクリーンの切り替えに失敗しました"));
    }
  };

  const startMic = async () => {
    setMicErr("");
    stopMic();
    micPeakRef.current = 0;
    setMicPeak(0);
    setMicHist([]);
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      setMicErr(t("このブラウザは getUserMedia に対応していません"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: micId ? { deviceId: { exact: micId } } : true,
        video: false,
      });
      micStreamRef.current = stream;
      // 共有の AudioContext は閉じると他アプリの音まで止まるため、マイク専用に新規作成する
      const ctx = new AudioContext();
      micCtxRef.current = ctx;
      if (ctx.state === "suspended") await ctx.resume().catch(() => undefined);
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      let frame = 0;
      const loop = () => {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs(data[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        const lv = Math.min(1, peak);
        setMicLevel(lv);
        if (lv > micPeakRef.current) {
          micPeakRef.current = lv;
          setMicPeak(lv);
        }
        frame++;
        if (frame % 6 === 0) setMicHist((h) => [...h.slice(-89), Math.round(lv * 100)]);
        micRafRef.current = requestAnimationFrame(loop);
      };
      loop();
      setMicOn(true);
      pushCheck(t("マイク"), t("開始しました"));
      void loadDevices();
    } catch (e) {
      setMicErr(
        t("マイクを開始できませんでした: {detail}", { detail: e instanceof DOMException ? t("{name}（許可が拒否されたか、デバイスが見つかりません）", { "name": e.name }) : t("不明なエラー") }),
      );
    }
  };

  const startRec = async () => {
    setRecErr("");
    if (typeof MediaRecorder === "undefined") {
      setRecErr(t("このブラウザは MediaRecorder に対応していないため録音できません"));
      return;
    }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      setRecErr(t("このブラウザは getUserMedia に対応していません"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: micId ? { deviceId: { exact: micId } } : true,
        video: false,
      });
      recStreamRef.current = stream;
      const rec = new MediaRecorder(stream);
      recorderRef.current = rec;
      recChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(recChunksRef.current, { type: rec.mimeType || "audio/webm" });
        if (recData) URL.revokeObjectURL(recData.url);
        const url = URL.createObjectURL(blob);
        const dur = (Date.now() - recStartRef.current) / 1000;
        setRecData({ url, size: blob.size, dur });
        pushCheck(t("録音"), t("録音しました（{sec}秒 / {size}）", { "sec": dur.toFixed(1), "size": fmtBytes(blob.size) }));
        stopRecStream();
        setRecOn(false);
      };
      recStartRef.current = Date.now();
      rec.start();
      setRecOn(true);
    } catch (e) {
      setRecErr(
        t("録音を開始できませんでした: {detail}", { detail: e instanceof DOMException ? t("{name}（許可が拒否されたか、デバイスが見つかりません）", { "name": e.name }) : t("不明なエラー") }),
      );
      stopRecStream();
    }
  };

  const stopRec = () => {
    try {
      recorderRef.current?.stop();
    } catch {
      stopRecStream();
      setRecOn(false);
    }
  };

  const downloadRec = () => {
    if (!recData) return;
    const a = document.createElement("a");
    a.href = recData.url;
    a.download = "avcheck-recording.webm";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const speakerTest = () => {
    beep(523, 0.15, "sine", 0.18);
    beep(659, 0.15, "sine", 0.18, 0.18);
    beep(784, 0.25, "sine", 0.18, 0.36);
    pushCheck(t("スピーカー"), t("テスト音（ド・ミ・ソ）を鳴らしました"));
  };

  const panTest = (pan: number, label: string) => {
    try {
      const ctx = getAudioCtx();
      if (typeof ctx.createStereoPanner !== "function") {
        setSpkMsg(t("このブラウザは左右振り分け（StereoPanner）に対応していません"));
        return;
      }
      if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const panner = ctx.createStereoPanner();
      osc.type = "sine";
      osc.frequency.value = 660;
      panner.pan.value = pan;
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(panner).connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.5);
      setSpkMsg(t("{label}から音を鳴らしました", { "label": label }));
    } catch {
      setSpkMsg(t("テスト音の再生に失敗しました"));
    }
  };

  const exportChecksCsv = () => {
    const rows = ["at,kind,detail", ...checks.map((c) => `"${c.at}","${c.kind.replace(/"/g, '""')}","${c.detail.replace(/"/g, '""')}"`)];
    downloadTextFile("avcheck-history.csv", rows.join("\n"), "text/csv");
  };

  const copyChecks = async () => {
    const text = checks.map((c) => `${c.at} ${c.kind}: ${c.detail}`).join("\n");
    if (await copyTextSafe(text)) {
      setChecksCopied(true);
      window.setTimeout(() => setChecksCopied(false), 1500);
    }
  };

  const shownChecks = checks
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => !checkQuery || `${c.kind} ${c.detail}`.toLowerCase().includes(checkQuery.toLowerCase()));

  const cams = devices.filter((d) => d.kind === "videoinput");
  const mics = devices.filter((d) => d.kind === "audioinput");
  const spks = devices.filter((d) => d.kind === "audiooutput");
  const labeledCount = devices.filter((d) => d.hasLabel).length;
  const kindLabel = (k: string) =>
    k === "videoinput" ? t("カメラ") : k === "audioinput" ? t("マイク") : k === "audiooutput" ? t("スピーカー") : k;
  const shortId = (id: string) => (id ? `${id.slice(0, 8)}…` : t("（IDなし）"));
  const sinkSupported = typeof HTMLAudioElement !== "undefined" && "setSinkId" in HTMLAudioElement.prototype;
  const selectCls = "min-w-0 max-w-full rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-100 ring-1 ring-slate-300 dark:ring-slate-700";

  return (
    <div className={ROOT}>
      <AppHeader title={t("カメラ・マイクチェック")} />
      {listErr && <ErrBox msg={listErr} />}

      <div className="flex flex-wrap gap-2">
        <span className={CHIP}>{t("カメラ {count}件", { "count": cams.length })}</span>
        <span className={CHIP}>{t("マイク {count}件", { "count": mics.length })}</span>
        <span className={CHIP}>{t("スピーカー {count}件", { "count": spks.length })}</span>
        <span className={CHIP}>{t("ラベル表示 {shown}/{total}件", { "shown": labeledCount, "total": devices.length })}</span>
      </div>

      <Section
        title={t("接続デバイス（{count}件）", { "count": devices.length })}
        action={<button className={BTN2} onClick={() => void loadDevices()}>{t("再取得")}</button>}
      >
        {devices.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("デバイスが見つかりません")}</p>
        ) : (
          <div className="flex flex-col gap-1 text-sm">
            {devices.map((d, i) => (
              <div key={`${d.kind}-${d.deviceId}-${i}`} className="flex min-w-0 flex-wrap gap-x-3 rounded-xl bg-slate-100 dark:bg-slate-900/70 px-2 py-1.5">
                <span className="shrink-0">{kindLabel(d.kind)}</span>
                <span className="min-w-0 break-all">{d.label}</span>
                <span className="shrink-0 text-xs text-slate-900 dark:text-slate-500">ID: {shortId(d.deviceId)}</span>
              </div>
            ))}
          </div>
        )}
        <p className="mt-1 text-xs text-slate-900 dark:text-slate-500">{t("ラベルはカメラ/マイクの許可後に表示されることがあります。")}</p>
      </Section>

      <div className="grid gap-3 lg:grid-cols-2">
        <Section title={t("カメラプレビュー")}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <select className={selectCls} value={camId} onChange={(e) => setCamId(e.target.value)} aria-label={t("カメラ選択")}>
              <option value="">{t("既定のカメラ")}</option>
              {cams.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
            </select>
            <select className={SEL} value={resKey} onChange={(e) => setResKey(e.target.value)} aria-label={t("解像度")}>
              {AV_RES_OPTIONS.map((o) => (
                <option key={o.key} value={o.key}>{o.key === "default" ? t("既定（ブラウザ任せ）") : o.label}</option>
              ))}
            </select>
            {camOn ? (
              <button className={BTN2} onClick={stopCam}>{t("カメラ停止")}</button>
            ) : (
              <button className={BTN} onClick={() => void startCam()}>{t("カメラ開始")}</button>
            )}
            <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
              <Switch checked={mirror} onChange={(v) => setMirror(v)} />
              {t("ミラー表示")}
            </label>
            <button className={BTN2} onClick={() => void toggleCamFullscreen()}>{isFullscreen ? t("フルスクリーンを終了") : t("フルスクリーン")}</button>
            <button className={BTN2} onClick={takePhoto} disabled={!camOn}>{<I18nText jp={"写真を撮る"} />}</button>
          </div>
          {camErr && <ErrBox msg={camErr} />}
          {photoErr && <div className="mt-1"><ErrBox msg={photoErr} /></div>}
          <div ref={camBoxRef} className="overflow-hidden rounded-xl bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              className="aspect-video w-full object-cover"
              style={mirror ? { transform: "scaleX(-1)" } : undefined}
            />
          </div>
          {!camOn && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("開始するとここに映像が映ります。")}</p>}
          {camOn && camInfo && (
            <div className="mt-2 text-sm">
              <Row label={t("実際の解像度")} value={camInfo.w && camInfo.h ? `${camInfo.w} × ${camInfo.h}` : t("取得できません")} />
              <Row label={t("フレームレート")} value={camInfo.fps ? `${Math.round(camInfo.fps)} fps` : t("取得できません")} />
              <Row label={t("向き (facingMode)")} value={camInfo.facing || t("取得できません")} />
              {camInfo.capText && <Row label={t("対応範囲")} value={camInfo.capText} />}
            </div>
          )}
          {photo && (
            <div className="mt-2">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>{t("撮影した写真")}（{photo.w} × {photo.h} / {fmtBytes(photo.size)}）</span>
                <button className={BTN2} onClick={downloadPhoto}>{t("写真をダウンロード")}</button>
                <button className={BTN2} onClick={() => { URL.revokeObjectURL(photo.url); setPhoto(null); }}>{t("写真を消す")}</button>
              </div>
              <img src={photo.url} alt={t("撮影した写真")} className="w-full max-w-md rounded-xl" />
            </div>
          )}
        </Section>

        <div className="flex flex-col gap-3">
          <Section title={t("マイク音量メーター")}>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <select className={selectCls} value={micId} onChange={(e) => setMicId(e.target.value)} aria-label={t("マイク選択")}>
                <option value="">{t("既定のマイク")}</option>
                {mics.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
              {micOn ? (
                <button className={BTN2} onClick={stopMic}>{t("マイク停止")}</button>
              ) : (
                <button className={BTN} onClick={() => void startMic()}>{t("マイク開始")}</button>
              )}
              {micOn && (
                <button className={BTN2} onClick={() => { micPeakRef.current = 0; setMicPeak(0); setMicHist([]); }}>{t("ピークをリセット")}</button>
              )}
            </div>
            {micErr && <ErrBox msg={micErr} />}
            <div className="h-4 w-full overflow-hidden rounded bg-slate-100 dark:bg-slate-900">
              <div
                className={`h-full transition-[width] duration-75 ${micLevel > 0.85 ? "bg-red-500" : micLevel > 0.5 ? "bg-amber-400" : "bg-emerald-500"}`}
                style={{ width: `${Math.round(micLevel * 100)}%` }}
              />
            </div>
            <div className="mt-1 flex flex-wrap gap-2 text-xs tabular-nums text-slate-500 dark:text-slate-400">
              <span>{t("レベル:")} {Math.round(micLevel * 100)}%</span>
              <span>{t("ピーク:")} {Math.round(micPeak * 100)}%</span>
              {micLevel > 0.85 && <span className="text-red-300">{t("音が大きすぎます（歪みの目安）")}</span>}
            </div>
            {micHist.length >= 2 && (
              <div className="mt-2">
                <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("レベルの推移")}</div>
                <Spark values={micHist} color="#34d399" min={0} max={100} height={36} />
              </div>
            )}
          </Section>

          <Section title={t("録音テスト")}>
            <div className="flex flex-wrap items-center gap-2">
              {recOn ? (
                <button className={BTN2} onClick={stopRec}>{<I18nText jp={"録音を停止"} />}</button>
              ) : (
                <button className={BTN} onClick={() => void startRec()}>{<I18nText jp={"録音を開始"} />}</button>
              )}
              {recOn && <span className="text-xs text-red-300">{t("録音中…")}</span>}
              {recData && <button className={BTN2} onClick={downloadRec}>{t("録音をダウンロード")}</button>}
            </div>
            {recErr && <div className="mt-1"><ErrBox msg={recErr} /></div>}
            {recData ? (
              <div className="mt-2 flex flex-col gap-1">
                <audio ref={audioRef} controls src={recData.url} className="w-full" />
                <p className="text-xs text-slate-500 dark:text-slate-400">{t("{sec}秒 / {size}（このページを開いている間だけ再生できます）", { "sec": recData.dur.toFixed(1), "size": fmtBytes(recData.size) })}</p>
              </div>
            ) : (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("録音してすぐ再生し、マイクが実際に音を拾えているか確認できます。")}</p>
            )}
          </Section>

          <Section title={t("スピーカーテスト")}>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select className={selectCls} value={spkId} onChange={(e) => setSpkId(e.target.value)} aria-label={t("スピーカー選択")} disabled={!sinkSupported}>
                  <option value="">{t("既定のスピーカー")}</option>
                  {spks.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
                <button className={BTN} onClick={speakerTest}>{t("テスト音を鳴らす（ド・ミ・ソ）")}</button>
              </div>
              {!sinkSupported && <p className="text-xs text-slate-900 dark:text-slate-500">{t("このブラウザは出力先の切り替え（setSinkId）に対応していないため、選択は録音再生には反映されません。テスト音は既定の出力先から鳴ります。")}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">{t("左右チェック:")}</span>
                <button className={BTN2} onClick={() => panTest(-1, t("左"))}>{t("左")}</button>
                <button className={BTN2} onClick={() => panTest(0, t("中央"))}>{t("中央")}</button>
                <button className={BTN2} onClick={() => panTest(1, t("右"))}>{t("右")}</button>
              </div>
              {spkMsg && <p className="text-sm text-slate-700 dark:text-slate-200">{spkMsg}</p>}
            </div>
          </Section>
        </div>
      </div>

      <Section
        title={t("チェック結果ログ")}
        action={checks.length > 0 ? (
          <span className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => void copyChecks()}>{checksCopied ? <I18nText jp={"コピーしました"} iconPos="pre" /> : t("ログをコピー")}</button>
            <button className={BTN2} onClick={exportChecksCsv}>{t("CSVで書き出し")}</button>
            <button className={BTN2} onClick={() => setChecks([])}>{t("ログを消す")}</button>
          </span>
        ) : undefined}
      >
        {checks.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("カメラ開始・撮影・マイク開始・録音などの結果がここに記録されます。")}</p>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input className={IN} placeholder={t("項目を検索")} value={checkQuery} onChange={(e) => setCheckQuery(e.target.value)} aria-label={t("項目を検索")} />
              <span className={CHIP}>{t("記録 {count}件", { "count": shownChecks.length })}</span>
            </div>
            {shownChecks.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う項目がありません")}</p>
            ) : (
              <div className="flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-300">
                {shownChecks.slice(0, 20).map(({ c, i }) => (
                  <div key={i} className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="shrink-0 tabular-nums text-slate-900 dark:text-slate-500">{c.at}</span>
                    <span className="shrink-0 font-semibold">{c.kind}</span>
                    <span className="min-w-0 flex-1 break-all">{c.detail}</span>
                    <button className={BTN2} onClick={() => setChecks((list) => list.filter((_, j) => j !== i))}>{t("削除")}</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Section>
    </div>
  );
}
