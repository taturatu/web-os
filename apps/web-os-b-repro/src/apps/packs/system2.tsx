import { useEffect, useRef, useState } from "react";
import { BTN, BTN2, H, ROOT, beep, getAudioCtx } from "./shared";
import { useWindowManager } from "../../wm/WindowManager";
import { listCurrentUserKeys, rawGetItem } from "../../lib/users";

/* ---------- 共通ヘルパー ---------- */

function fmtBytes(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "取得できません";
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
  return `${h}時間 ${m}分 ${sec}秒`;
}

function fmtDurSec(sec: number): string {
  if (!Number.isFinite(sec)) return "—";
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h > 0) return `約${h}時間${m}分`;
  if (m > 0) return `約${m}分`;
  return `約${total}秒`;
}

function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "取得できません";
  return v.toFixed(digits);
}

function Bar({ pct, color = "bg-sky-500" }: { pct: number; color?: string }) {
  const p = Math.max(0, Math.min(100, pct));
  return (
    <div className="h-2.5 w-full overflow-hidden rounded bg-slate-800">
      <div className={`h-full ${color} transition-all duration-300`} style={{ width: `${p}%` }} />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-3 border-b border-slate-800 py-1.5 text-sm">
      <span className="shrink-0 text-slate-400">{label}</span>
      <span className="min-w-0 break-all text-right font-medium text-slate-100">{value}</span>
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
    <div className="rounded bg-slate-800 px-3 py-2 text-sm text-slate-300">{msg}</div>
  );
}

/* ================= 1. システムモニタ ================= */

type StorageEst = { usage: number; quota: number } | null;

export function SysMonitorApp() {
  const wm = useWindowManager();
  const [fps, setFps] = useState<number | null>(null);
  const [mem, setMem] = useState<{ used: number; total: number; limit: number } | null>(null);
  const [memAvail, setMemAvail] = useState<boolean | null>(null);
  const [uptimeMs, setUptimeMs] = useState(0);
  const [est, setEst] = useState<StorageEst>(null);
  const [estErr, setEstErr] = useState("");

  // FPS: rAF で実測（1秒ごとのフレーム数）
  useEffect(() => {
    let raf = 0;
    let frames = 0;
    let last = performance.now();
    const loop = (t: number) => {
      frames++;
      if (t - last >= 1000) {
        setFps(Math.round((frames * 1000) / (t - last)));
        frames = 0;
        last = t;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // メモリ・稼働時間・ストレージ推定を毎秒更新
  useEffect(() => {
    const tick = () => {
      setUptimeMs(performance.now());
      const m = (performance as unknown as { memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
      if (m) {
        setMemAvail(true);
        setMem({ used: m.usedJSHeapSize, total: m.totalJSHeapSize, limit: m.jsHeapSizeLimit });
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
          .catch(() => setEstErr("ストレージ使用量を取得できませんでした"));
      } else {
        setEstErr("このブラウザは StorageManager.estimate() に対応していません");
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const nav = navigator as unknown as { hardwareConcurrency?: number; deviceMemory?: number };
  const memPct = mem ? (mem.used / mem.limit) * 100 : 0;
  const estPct = est && est.quota > 0 ? (est.usage / est.quota) * 100 : 0;

  return (
    <div className={ROOT}>
      <div className={H}>🖥️ システムモニタ</div>
      <p className="text-sm text-slate-300">
        すべてブラウザ API から取得した実測値です。取得できない項目はその旨を表示します。
      </p>

      <div className="rounded bg-slate-800/60 p-3">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span className="font-semibold">JSヒープメモリ</span>
          {mem ? (
            <span className="tabular-nums">
              {fmtBytes(mem.used)} / 上限 {fmtBytes(mem.limit)}（{memPct.toFixed(1)}%）
            </span>
          ) : (
            <span className="text-slate-400">{memAvail === false ? "取得できません" : "計測中…"}</span>
          )}
        </div>
        {mem ? (
          <>
            <Bar pct={memPct} color={memPct > 85 ? "bg-red-500" : memPct > 60 ? "bg-amber-500" : "bg-emerald-500"} />
            <div className="mt-1 text-xs text-slate-400">
              確保済みヒープ総量: {fmtBytes(mem.total)}
            </div>
          </>
        ) : (
          memAvail === false && (
            <p className="text-xs text-slate-400">
              performance.memory はこのブラウザで利用できません（主に Chromium 系のみ対応）。
            </p>
          )
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded bg-slate-800/60 p-3">
          <div className="text-xs text-slate-400">FPS（実測）</div>
          <div className="text-2xl font-bold tabular-nums">{fps === null ? "計測中…" : fps}</div>
        </div>
        <div className="rounded bg-slate-800/60 p-3">
          <div className="text-xs text-slate-400">開いているウィンドウ</div>
          <div className="text-2xl font-bold tabular-nums">{wm.windows.length}</div>
        </div>
        <div className="rounded bg-slate-800/60 p-3">
          <div className="text-xs text-slate-400">セッション稼働時間</div>
          <div className="text-base font-bold tabular-nums">{fmtUptime(uptimeMs)}</div>
        </div>
      </div>

      <div>
        <Row label="論理CPUコア数 (hardwareConcurrency)" value={nav.hardwareConcurrency ? String(nav.hardwareConcurrency) : "取得できません"} />
        <Row label="デバイスメモリ概算 (deviceMemory)" value={nav.deviceMemory ? `約 ${nav.deviceMemory} GB` : "取得できません"} />
        <Row
          label="ストレージ使用量 (StorageManager)"
          value={est ? `${fmtBytes(est.usage)} / ${fmtBytes(est.quota)}（${estPct.toFixed(2)}%）` : "取得できません"}
        />
      </div>
      {est && <Bar pct={estPct} />}
      {estErr && <NoteBox msg={estErr} />}
    </div>
  );
}

/* ================= 2. ストレージ情報 ================= */

type KeySize = { key: string; bytes: number };

export function StorageInfoApp() {
  const [est, setEst] = useState<StorageEst>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [keys, setKeys] = useState<KeySize[]>([]);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    setErr("");
    if (navigator.storage && typeof navigator.storage.estimate === "function") {
      navigator.storage
        .estimate()
        .then((e) => {
          if (alive) setEst({ usage: e.usage ?? 0, quota: e.quota ?? 0 });
        })
        .catch(() => {
          if (alive) setErr("ストレージ使用量を取得できませんでした");
        });
    } else if (alive) {
      setErr("このブラウザは StorageManager.estimate() に対応していません");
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
    // localStorage キー別サイズ（現ユーザー分）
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
      setErr("localStorage のキー一覧を取得できませんでした");
    }
    return () => {
      alive = false;
    };
  }, [tick]);

  const requestPersist = async () => {
    setMsg("");
    if (!navigator.storage || typeof navigator.storage.persist !== "function") {
      setMsg("このブラウザは storage.persist() に対応していません");
      return;
    }
    try {
      const ok = await navigator.storage.persist();
      setPersisted(ok);
      setMsg(ok ? "永続化が許可されました" : "永続化は許可されませんでした（ブラウザの判断によります）");
    } catch {
      setMsg("永続化リクエストに失敗しました");
    }
  };

  const total = keys.reduce((s, k) => s + k.bytes, 0);
  const maxBytes = keys.length ? keys[0].bytes : 0;
  const estPct = est && est.quota > 0 ? (est.usage / est.quota) * 100 : 0;

  return (
    <div className={ROOT}>
      <div className={H}>💾 ストレージ</div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={() => setTick((t) => t + 1)}>更新</button>
        <button className={BTN2} onClick={requestPersist}>永続化をリクエスト</button>
      </div>
      {err && <ErrBox msg={err} />}
      {msg && <NoteBox msg={msg} />}

      <div className="rounded bg-slate-800/60 p-3">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span className="font-semibold">このオリジンの使用量</span>
          <span className="tabular-nums">
            {est ? `${fmtBytes(est.usage)} / ${fmtBytes(est.quota)}（${estPct.toFixed(2)}%）` : "取得できません"}
          </span>
        </div>
        {est && <Bar pct={estPct} />}
        <div className="mt-2 text-sm">
          永続化（persisted）:{" "}
          <b>{persisted === null ? "取得できません" : persisted ? "有効（自動削除されにくい）" : "無効"}</b>
        </div>
      </div>

      <div>
        <div className="mb-1 text-sm font-semibold">
          localStorage（現ユーザー）キー別サイズ ― 合計 {fmtBytes(total)} / {keys.length}件
        </div>
        {keys.length === 0 ? (
          <p className="text-sm text-slate-400">キーがありません</p>
        ) : (
          <div className="flex flex-col gap-2">
            {keys.map((k) => (
              <div key={k.key} className="min-w-0">
                <div className="flex min-w-0 items-baseline justify-between gap-3 text-xs">
                  <span className="min-w-0 break-all text-slate-300">{k.key}</span>
                  <span className="shrink-0 tabular-nums text-slate-400">{fmtBytes(k.bytes)}</span>
                </div>
                <Bar pct={maxBytes > 0 ? (k.bytes / maxBytes) * 100 : 0} color="bg-violet-500" />
              </div>
            ))}
          </div>
        )}
        <p className="mt-2 text-xs text-slate-500">サイズはキー名＋値の UTF-8 バイト数の概算です。</p>
      </div>
    </div>
  );
}

/* ================= 3. デバイス情報 ================= */

function getWebGLRenderer(): string {
  try {
    const canvas = document.createElement("canvas");
    const gl = (canvas.getContext("webgl") || canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (!gl) return "取得できません（WebGL 非対応）";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (!ext) return "取得できません（デバッグ拡張なし）";
    const renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as unknown;
    const vendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) as unknown;
    const lose = gl.getExtension("WEBGL_lose_context");
    if (lose) lose.loseContext();
    if (typeof renderer === "string" && renderer) {
      return typeof vendor === "string" && vendor ? `${renderer}（${vendor}）` : renderer;
    }
    return "取得できません";
  } catch {
    return "取得できません";
  }
}

export function DeviceInfoApp() {
  const [online, setOnline] = useState(navigator.onLine);
  const [copied, setCopied] = useState(false);
  const [copyErr, setCopyErr] = useState("");
  const [, setResizeTick] = useState(0);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    const rs = () => setResizeTick((t) => t + 1);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    window.addEventListener("resize", rs);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      window.removeEventListener("resize", rs);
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
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "取得できません";
    } catch {
      return "取得できません";
    }
  })();
  const orient =
    window.screen.orientation && window.screen.orientation.type
      ? window.screen.orientation.type
      : window.innerWidth >= window.innerHeight
        ? "landscape（推定）"
        : "portrait（推定）";

  const items: [string, string][] = [
    ["ユーザーエージェント", navigator.userAgent || "取得できません"],
    ["プラットフォーム", nav.platform || "取得できません"],
    ["言語", navigator.language || "取得できません"],
    ["言語一覧", navigator.languages && navigator.languages.length ? navigator.languages.join(", ") : "取得できません"],
    ["タイムゾーン", tz],
    ["画面サイズ", `${window.screen.width} × ${window.screen.height} px`],
    ["表示領域（利用可能）", `${window.screen.availWidth} × ${window.screen.availHeight} px`],
    ["ウィンドウ内側", `${window.innerWidth} × ${window.innerHeight} px`],
    ["色深度", `${window.screen.colorDepth} bit`],
    ["デバイスピクセル比 (DPR)", String(window.devicePixelRatio || "取得できません")],
    ["画面の向き", orient],
    ["最大タッチポイント", String(navigator.maxTouchPoints ?? "取得できません")],
    ["論理CPUコア数", nav.hardwareConcurrency ? String(nav.hardwareConcurrency) : "取得できません"],
    ["デバイスメモリ概算", nav.deviceMemory ? `約 ${nav.deviceMemory} GB` : "取得できません"],
    ["WebGL レンダラ", getWebGLRenderer()],
    ["オンライン状態", online ? "オンライン" : "オフライン"],
    ["Cookie 有効", navigator.cookieEnabled ? "有効" : "無効"],
    ["PDFビューア", typeof nav.pdfViewerEnabled === "boolean" ? (nav.pdfViewerEnabled ? "有効" : "無効") : "取得できません"],
  ];

  const copyAll = async () => {
    setCopyErr("");
    const text = items.map(([k, v]) => `${k}: ${v}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      beep(880, 0.08, "sine", 0.1);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard API が拒否された場合は textarea 経由を試す
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } else {
          setCopyErr("コピーに失敗しました（クリップボード権限が拒否された可能性があります）");
        }
      } catch {
        setCopyErr("コピーに失敗しました（クリップボード権限が拒否された可能性があります）");
      }
    }
  };

  return (
    <div className={ROOT}>
      <div className={H}>📱 デバイス情報</div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN} onClick={copyAll}>{copied ? "✓ コピーしました" : "全項目をコピー"}</button>
        <span className={`text-sm ${online ? "text-emerald-300" : "text-red-300"}`}>
          ● {online ? "オンライン" : "オフライン"}
        </span>
      </div>
      {copyErr && <ErrBox msg={copyErr} />}
      <div>
        {items.map(([k, v]) => (
          <Row key={k} label={k} value={v} />
        ))}
      </div>
    </div>
  );
}

/* ================= 4. バッテリー ================= */

type BatteryManagerLike = EventTarget & {
  level: number;
  charging: boolean;
  chargingTime: number;
  dischargingTime: number;
};

export function BatteryApp() {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [level, setLevel] = useState<number | null>(null);
  const [charging, setCharging] = useState<boolean | null>(null);
  const [chargingTime, setChargingTime] = useState<number | null>(null);
  const [dischargingTime, setDischargingTime] = useState<number | null>(null);
  const [history, setHistory] = useState<number[]>([]);
  const batteryRef = useRef<BatteryManagerLike | null>(null);
  const levelRef = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    const nav = navigator as unknown as { getBattery?: () => Promise<BatteryManagerLike> };
    if (typeof nav.getBattery !== "function") {
      setSupported(false);
      return;
    }
    nav
      .getBattery()
      .then((b) => {
        if (!alive) return;
        setSupported(true);
        batteryRef.current = b;
        const update = () => {
          setLevel(b.level);
          levelRef.current = b.level;
          setCharging(b.charging);
          setChargingTime(b.chargingTime);
          setDischargingTime(b.dischargingTime);
        };
        update();
        b.addEventListener("levelchange", update);
        b.addEventListener("chargingchange", update);
        b.addEventListener("chargingtimechange", update);
        b.addEventListener("dischargingtimechange", update);
        (b as unknown as { __update?: () => void }).__update = update;
      })
      .catch(() => {
        if (alive) setSupported(false);
      });
    // 残量履歴: 5秒ごとにサンプル
    const id = setInterval(() => {
      if (levelRef.current !== null) {
        const lv = Math.round(levelRef.current * 100);
        setHistory((h) => (h.length && h[h.length - 1] === lv ? h : [...h.slice(-59), lv]));
      }
    }, 5000);
    return () => {
      alive = false;
      clearInterval(id);
      const b = batteryRef.current;
      const upd = (b as unknown as { __update?: () => void } | null)?.__update;
      if (b && upd) {
        b.removeEventListener("levelchange", upd);
        b.removeEventListener("chargingchange", upd);
        b.removeEventListener("chargingtimechange", upd);
        b.removeEventListener("dischargingtimechange", upd);
      }
    };
  }, []);

  const pct = level !== null ? Math.round(level * 100) : null;
  const sparkMax = 100;
  const sparkMin = 0;

  return (
    <div className={ROOT}>
      <div className={H}>🔋 バッテリー</div>
      {supported === null && <p className="text-sm text-slate-400">取得中…</p>}
      {supported === false && (
        <NoteBox msg="このブラウザは Battery Status API（navigator.getBattery）に対応していないため、バッテリー情報を取得できません。主に Chromium 系ブラウザで利用できます。" />
      )}
      {supported && (
        <>
          <div className="flex flex-wrap items-center gap-4">
            <div className="text-5xl font-bold tabular-nums">{pct !== null ? `${pct}%` : "取得できません"}</div>
            <div className="text-sm">
              <div>{charging === null ? "充電状態: 取得できません" : charging ? "⚡ 充電中" : "🔌 放電中（未接続）"}</div>
              <div>充電完了まで: {chargingTime === null ? "取得できません" : fmtDurSec(chargingTime)}</div>
              <div>放電完了まで: {dischargingTime === null ? "取得できません" : fmtDurSec(dischargingTime)}</div>
            </div>
          </div>
          <Bar
            pct={pct ?? 0}
            color={pct !== null && pct <= 20 ? "bg-red-500" : pct !== null && pct <= 50 ? "bg-amber-500" : "bg-emerald-500"}
          />
          <div>
            <div className="mb-1 text-sm font-semibold">残量履歴（この画面を開いている間・5秒サンプル）</div>
            {history.length < 2 ? (
              <p className="text-xs text-slate-400">サンプル収集中…（{history.length}件）</p>
            ) : (
              <svg viewBox={`0 0 ${Math.max(history.length - 1, 1) * 6} 40`} className="h-12 w-full max-w-md rounded bg-slate-800" preserveAspectRatio="none" aria-label="バッテリー残量履歴">
                <polyline
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="1.5"
                  points={history
                    .map((v, i) => `${i * 6},${40 - ((v - sparkMin) / (sparkMax - sparkMin)) * 36 - 2}`)
                    .join(" ")}
                />
              </svg>
            )}
            {history.length >= 2 && (
              <p className="mt-1 text-xs text-slate-400">
                最低 {Math.min(...history)}% / 最高 {Math.max(...history)}% / 現在 {history[history.length - 1]}%
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/* ================= 5. ネットワーク情報 ================= */

type ConnInfo = { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean } | null;
type PingResult = { avg: number; min: number; max: number; samples: number[] } | null;

export function NetworkApp() {
  const [online, setOnline] = useState(navigator.onLine);
  const [log, setLog] = useState<{ time: string; text: string }[]>([]);
  const [conn, setConn] = useState<ConnInfo>(null);
  const [ping, setPing] = useState<PingResult>(null);
  const [pingBusy, setPingBusy] = useState(false);
  const [pingErr, setPingErr] = useState("");
  const [speed, setSpeed] = useState<string>("");
  const [speedBusy, setSpeedBusy] = useState(false);
  const [ip, setIp] = useState("");
  const [ipBusy, setIpBusy] = useState(false);
  const [ipErr, setIpErr] = useState("");

  useEffect(() => {
    const push = (text: string) => {
      setLog((l) => [{ time: new Date().toLocaleTimeString("ja-JP"), text }, ...l].slice(0, 20));
    };
    push(navigator.onLine ? "オンライン（初期状態）" : "オフライン（初期状態）");
    const on = () => {
      setOnline(true);
      push("オンラインになりました");
    };
    const off = () => {
      setOnline(false);
      push("オフラインになりました");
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
    const readConn = () => {
      if (c) {
        setConn({
          effectiveType: c.effectiveType,
          downlink: c.downlink,
          rtt: c.rtt,
          saveData: c.saveData,
        });
      } else {
        setConn(null);
      }
    };
    readConn();
    if (c && c.addEventListener) c.addEventListener("change", readConn);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      if (c && c.removeEventListener) c.removeEventListener("change", readConn);
    };
  }, []);

  const measurePing = async () => {
    setPingBusy(true);
    setPingErr("");
    setPing(null);
    const samples: number[] = [];
    try {
      for (let i = 0; i < 5; i++) {
        const url = `${window.location.origin}/?__ping=${Date.now()}_${i}`;
        const t0 = performance.now();
        const res = await fetch(url, { method: "GET", cache: "no-store" });
        // 本文を読み切ってから計測終了（小さな応答を想定）
        await res.text().catch(() => "");
        samples.push(performance.now() - t0);
      }
      const avg = samples.reduce((s, v) => s + v, 0) / samples.length;
      setPing({ avg, min: Math.min(...samples), max: Math.max(...samples), samples });
    } catch {
      setPingErr("応答時間の測定に失敗しました（ネットワークエラーの可能性があります）");
    } finally {
      setPingBusy(false);
    }
  };

  const measureSpeed = async () => {
    setSpeedBusy(true);
    setSpeed("測定中… /v86/v86.wasm をダウンロードしています");
    try {
      const url = `${window.location.origin}/v86/v86.wasm`;
      const t0 = performance.now();
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      const sec = (performance.now() - t0) / 1000;
      if (sec <= 0 || buf.byteLength === 0) throw new Error("empty");
      const mbps = (buf.byteLength * 8) / sec / 1_000_000;
      setSpeed(
        `ダウンロード速度: 約 ${mbps.toFixed(2)} Mbps（${fmtBytes(buf.byteLength)} を ${sec.toFixed(2)} 秒で取得）`,
      );
    } catch (e) {
      setSpeed(`測定に失敗しました: ${e instanceof Error ? e.message : "不明なエラー"}`);
    } finally {
      setSpeedBusy(false);
    }
  };

  const fetchIp = async () => {
    setIpBusy(true);
    setIpErr("");
    setIp("");
    try {
      const res = await fetch("https://api.ipify.org?format=json");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { ip?: string };
      if (data.ip) setIp(data.ip);
      else setIpErr("IPアドレスを取得できませんでした（応答形式が想定外です）");
    } catch {
      setIpErr("公開IPの取得に失敗しました（外部サービスへ接続できませんでした）");
    } finally {
      setIpBusy(false);
    }
  };

  return (
    <div className={ROOT}>
      <div className={H}>🌐 ネットワーク情報</div>
      <div className={`rounded px-3 py-2 text-sm font-semibold ${online ? "bg-emerald-900/60 text-emerald-200" : "bg-red-900/60 text-red-200"}`}>
        現在: {online ? "オンライン" : "オフライン"}
      </div>

      <div>
        <div className="mb-1 text-sm font-semibold">接続情報（Network Information API）</div>
        {conn ? (
          <>
            <Row label="実効タイプ (effectiveType)" value={conn.effectiveType ?? "取得できません"} />
            <Row label="下り帯域推定 (downlink)" value={conn.downlink !== undefined ? `${conn.downlink} Mbps` : "取得できません"} />
            <Row label="RTT 推定" value={conn.rtt !== undefined ? `${conn.rtt} ms` : "取得できません"} />
            <Row label="データセーバー (saveData)" value={conn.saveData === undefined ? "取得できません" : conn.saveData ? "オン" : "オフ"} />
          </>
        ) : (
          <NoteBox msg="navigator.connection はこのブラウザで利用できないため、接続種別などは取得できません。" />
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button className={BTN} onClick={measurePing} disabled={pingBusy}>
            {pingBusy ? "測定中…" : "応答時間を測定（5回）"}
          </button>
          <span className="text-xs text-slate-400">このサイト（自オリジン）への応答時間です</span>
        </div>
        {pingErr && <ErrBox msg={pingErr} />}
        {ping && (
          <div className="text-sm">
            平均 <b>{ping.avg.toFixed(1)} ms</b> / 最小 <b>{ping.min.toFixed(1)} ms</b> / 最大{" "}
            <b>{ping.max.toFixed(1)} ms</b>
            <div className="text-xs text-slate-400">各回: {ping.samples.map((s) => s.toFixed(0)).join(" / ")} ms</div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button className={BTN} onClick={measureSpeed} disabled={speedBusy}>
            {speedBusy ? "測定中…" : "ダウンロード速度を測定"}
          </button>
          <span className="text-xs text-slate-400">自オリジンの /v86/v86.wasm を取得して算出します</span>
        </div>
        {speed && <div className="text-sm">{speed}</div>}
        <div className="flex flex-wrap items-center gap-2">
          <button className={BTN} onClick={fetchIp} disabled={ipBusy}>
            {ipBusy ? "取得中…" : "公開IPを取得"}
          </button>
          {ip && <span className="text-sm">公開IP: <b>{ip}</b></span>}
        </div>
        {ipErr && <ErrBox msg={ipErr} />}
      </div>

      <div>
        <div className="mb-1 text-sm font-semibold">online / offline イベントログ（最大20件）</div>
        {log.length === 0 ? (
          <p className="text-sm text-slate-400">ログはまだありません</p>
        ) : (
          <div className="flex flex-col gap-0.5 text-xs text-slate-300">
            {log.map((l, i) => (
              <div key={i} className="flex gap-2">
                <span className="shrink-0 tabular-nums text-slate-500">{l.time}</span>
                <span>{l.text}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ================= 6. 権限マネージャ ================= */

type PermName = "notifications" | "camera" | "microphone" | "geolocation" | "clipboard-read" | "clipboard-write";
const PERM_DEFS: { name: PermName; label: string }[] = [
  { name: "notifications", label: "通知" },
  { name: "camera", label: "カメラ" },
  { name: "microphone", label: "マイク" },
  { name: "geolocation", label: "位置情報" },
  { name: "clipboard-read", label: "クリップボード読み取り" },
  { name: "clipboard-write", label: "クリップボード書き込み" },
];

export function PermissionsApp() {
  const [states, setStates] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, string>>({});
  const statusRefs = useRef<PermissionStatus[]>([]);

  useEffect(() => {
    let alive = true;
    statusRefs.current = [];
    const handlers: { status: PermissionStatus; fn: () => void }[] = [];
    const load = async () => {
      if (!navigator.permissions || typeof navigator.permissions.query !== "function") {
        const m: Record<string, string> = {};
        for (const d of PERM_DEFS) m[d.name] = "不明（Permissions API 非対応）";
        if (alive) setStates(m);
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
          if (alive) setStates((s) => ({ ...s, [d.name]: "不明" }));
        }
      }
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

  const setResult = (name: string, text: string) => setResults((r) => ({ ...r, [name]: text }));

  const refreshOne = async (name: PermName) => {
    try {
      const st = await navigator.permissions.query({ name: name as PermissionName });
      setStates((s) => ({ ...s, [name]: st.state }));
    } catch {
      /* 状態はそのまま */
    }
  };

  const request = async (name: PermName) => {
    setResult(name, "リクエスト中…");
    try {
      if (name === "notifications") {
        if (typeof Notification === "undefined") {
          setResult(name, "このブラウザは通知に対応していません");
          return;
        }
        const p = await Notification.requestPermission();
        setResult(name, `結果: ${p}`);
      } else if (name === "camera") {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        stream.getTracks().forEach((t) => t.stop());
        setResult(name, "許可されました（取得後すぐに停止しました）");
      } else if (name === "microphone") {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        setResult(name, "許可されました（取得後すぐに停止しました）");
      } else if (name === "geolocation") {
        await new Promise<void>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            () => resolve(),
            (e) => reject(e),
            { timeout: 10000 },
          );
        });
        setResult(name, "許可されました（位置を取得できました）");
      } else if (name === "clipboard-read") {
        const text = await navigator.clipboard.readText();
        setResult(name, `読み取り成功（${text.length}文字）。内容は表示しません`);
      } else if (name === "clipboard-write") {
        await navigator.clipboard.writeText("");
        setResult(name, "書き込みAPIの呼び出しに成功しました");
      }
    } catch (e) {
      const msg =
        e instanceof DOMException
          ? `${e.name}: ${e.message}`
          : e && typeof e === "object" && "message" in e
            ? String((e as { message: unknown }).message)
            : "拒否またはエラー";
      setResult(name, `失敗: ${msg}`);
    } finally {
      void refreshOne(name);
    }
  };

  const stateColor = (s: string | undefined) =>
    s === "granted" ? "text-emerald-300" : s === "denied" ? "text-red-300" : s === "prompt" ? "text-amber-300" : "text-slate-400";
  const stateLabel = (s: string | undefined) =>
    s === "granted" ? "許可" : s === "denied" ? "拒否" : s === "prompt" ? "未決定（要求可能）" : s ?? "確認中…";

  return (
    <div className={ROOT}>
      <div className={H}>🔐 権限マネージャ</div>
      <p className="text-sm text-slate-300">
        ブラウザ権限の現在の状態です。状態は変更されると自動で更新されます。「リクエスト」を押すと実際にブラウザの許可ダイアログが出ます。
      </p>
      <div className="flex flex-col gap-3">
        {PERM_DEFS.map((d) => (
          <div key={d.name} className="rounded bg-slate-800/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">{d.label}</span>
              <span className={`text-sm font-bold ${stateColor(states[d.name])}`}>{stateLabel(states[d.name])}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button className={BTN2} onClick={() => void request(d.name)}>リクエスト</button>
              {results[d.name] && <span className="min-w-0 break-all text-xs text-slate-300">{results[d.name]}</span>}
            </div>
          </div>
        ))}
      </div>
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

export function SensorsApp() {
  const [orientOn, setOrientOn] = useState(false);
  const [orient, setOrient] = useState<OrientState>(null);
  const [orientMsg, setOrientMsg] = useState("");
  const [motionOn, setMotionOn] = useState(false);
  const [motion, setMotion] = useState<MotionState>(null);
  const [motionMsg, setMotionMsg] = useState("");
  const [pos, setPos] = useState<PosState>(null);
  const [posErr, setPosErr] = useState("");
  const [watching, setWatching] = useState(false);
  const watchIdRef = useRef<number | null>(null);

  // 向きセンサー
  useEffect(() => {
    if (!orientOn) return;
    const handler = (e: DeviceOrientationEvent) => {
      setOrient({ alpha: e.alpha, beta: e.beta, gamma: e.gamma });
    };
    window.addEventListener("deviceorientation", handler);
    return () => window.removeEventListener("deviceorientation", handler);
  }, [orientOn]);

  // モーションセンサー
  useEffect(() => {
    if (!motionOn) return;
    const handler = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      const g = e.acceleration;
      const r = e.rotationRate;
      setMotion({
        ax: a?.x ?? null, ay: a?.y ?? null, az: a?.z ?? null,
        gx: g?.x ?? null, gy: g?.y ?? null, gz: g?.z ?? null,
        rx: r?.alpha ?? null, ry: r?.beta ?? null, rz: r?.gamma ?? null,
      });
    };
    window.addEventListener("devicemotion", handler);
    return () => window.removeEventListener("devicemotion", handler);
  }, [motionOn]);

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
          setOrientMsg("向きセンサーの許可が得られませんでした");
          return;
        }
      } catch {
        setOrientMsg("向きセンサーの許可リクエストに失敗しました");
        return;
      }
    }
    if (typeof DeviceOrientationEvent === "undefined") {
      setOrientMsg("このブラウザは DeviceOrientation に対応していません");
      return;
    }
    setOrientOn(true);
    setOrientMsg("取得中…（値が変わらない場合は端末にセンサーがないか、ブラウザが値を返していません）");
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
          setMotionMsg("モーションセンサーの許可が得られませんでした");
          return;
        }
      } catch {
        setMotionMsg("モーションセンサーの許可リクエストに失敗しました");
        return;
      }
    }
    if (typeof DeviceMotionEvent === "undefined") {
      setMotionMsg("このブラウザは DeviceMotion に対応していません");
      return;
    }
    setMotionOn(true);
    setMotionMsg("取得中…（端末を動かすと値が変わります）");
  };

  const applyPos = (p: GeolocationPosition) => {
    setPosErr("");
    setPos({
      lat: p.coords.latitude,
      lon: p.coords.longitude,
      acc: p.coords.accuracy,
      alt: p.coords.altitude,
      speed: p.coords.speed,
      heading: p.coords.heading,
      time: new Date(p.timestamp).toLocaleTimeString("ja-JP"),
    });
  };
  const applyPosErr = (e: GeolocationPositionError) => {
    setPosErr(`位置情報を取得できません: ${e.message}（コード ${e.code}）`);
  };

  const getOnce = () => {
    setPosErr("");
    if (!("geolocation" in navigator)) {
      setPosErr("このブラウザは位置情報に対応していません");
      return;
    }
    navigator.geolocation.getCurrentPosition(applyPos, applyPosErr, { timeout: 15000, enableHighAccuracy: true });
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
      setPosErr("このブラウザは位置情報に対応していません");
      return;
    }
    watchIdRef.current = navigator.geolocation.watchPosition(applyPos, applyPosErr, {
      timeout: 15000,
      enableHighAccuracy: true,
    });
    setWatching(true);
  };

  return (
    <div className={ROOT}>
      <div className={H}>🧭 センサーと位置情報</div>

      <div className="rounded bg-slate-800/60 p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">向き（DeviceOrientation）</span>
          <button className={orientOn ? BTN2 : BTN} onClick={() => void toggleOrient()}>
            {orientOn ? "停止" : "開始"}
          </button>
        </div>
        {orientMsg && <p className="mb-1 text-xs text-slate-400">{orientMsg}</p>}
        {orientOn && (
          <div className="grid grid-cols-3 gap-2 text-center">
            {(
              [
                ["alpha（方位）", orient?.alpha],
                ["beta（前後傾き）", orient?.beta],
                ["gamma（左右傾き）", orient?.gamma],
              ] as [string, number | null | undefined][]
            ).map(([label, v]) => (
              <div key={label} className="rounded bg-slate-900 p-2">
                <div className="text-lg font-bold tabular-nums">{v === null || v === undefined ? "—" : v.toFixed(1)}</div>
                <div className="text-[11px] text-slate-400">{label}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded bg-slate-800/60 p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">動き（DeviceMotion）</span>
          <button className={motionOn ? BTN2 : BTN} onClick={() => void toggleMotion()}>
            {motionOn ? "停止" : "開始"}
          </button>
        </div>
        {motionMsg && <p className="mb-1 text-xs text-slate-400">{motionMsg}</p>}
        {motionOn && (
          <div className="text-sm">
            <Row label="加速度（重力込み）x/y/z" value={`${fmtNum(motion?.ax, 2)} / ${fmtNum(motion?.ay, 2)} / ${fmtNum(motion?.az, 2)}`} />
            <Row label="加速度（重力なし）x/y/z" value={`${fmtNum(motion?.gx, 2)} / ${fmtNum(motion?.gy, 2)} / ${fmtNum(motion?.gz, 2)}`} />
            <Row label="回転速度 α/β/γ" value={`${fmtNum(motion?.rx, 1)} / ${fmtNum(motion?.ry, 1)} / ${fmtNum(motion?.rz, 1)}`} />
          </div>
        )}
      </div>

      <div className="rounded bg-slate-800/60 p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">位置情報</span>
          <button className={BTN} onClick={getOnce}>現在地を取得</button>
          <button className={watching ? BTN2 : BTN} onClick={toggleWatch}>
            {watching ? "追跡を停止" : "継続追跡（watch）"}
          </button>
          {watching && <span className="text-xs text-emerald-300">追跡中…</span>}
        </div>
        {posErr && <ErrBox msg={posErr} />}
        {pos ? (
          <div className="text-sm">
            <Row label="緯度 / 経度" value={`${pos.lat.toFixed(6)} / ${pos.lon.toFixed(6)}`} />
            <Row label="精度" value={pos.acc !== null ? `約 ${Math.round(pos.acc)} m` : "取得できません"} />
            <Row label="高度" value={pos.alt !== null ? `${pos.alt.toFixed(1)} m` : "取得できません"} />
            <Row label="速度" value={pos.speed !== null ? `${pos.speed.toFixed(1)} m/s` : "取得できません"} />
            <Row label="方角" value={pos.heading !== null ? `${pos.heading.toFixed(0)}°` : "取得できません"} />
            <Row label="取得時刻" value={pos.time} />
          </div>
        ) : (
          !posErr && <p className="text-sm text-slate-400">まだ取得していません</p>
        )}
      </div>
    </div>
  );
}

/* ================= 8. カメラ・マイクチェック ================= */

type DevItem = { deviceId: string; kind: string; label: string };

export function AvCheckApp() {
  const [devices, setDevices] = useState<DevItem[]>([]);
  const [listErr, setListErr] = useState("");
  const [camId, setCamId] = useState("");
  const [camOn, setCamOn] = useState(false);
  const [camErr, setCamErr] = useState("");
  const [micOn, setMicOn] = useState(false);
  const [micErr, setMicErr] = useState("");
  const [micLevel, setMicLevel] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef(0);

  const loadDevices = async () => {
    setListErr("");
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== "function") {
      setListErr("このブラウザは enumerateDevices に対応していません");
      setDevices([]);
      return;
    }
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(
        list.map((d) => ({
          deviceId: d.deviceId,
          kind: d.kind,
          label: d.label || "（ラベルなし：許可後に表示される場合があります）",
        })),
      );
    } catch {
      setListErr("デバイス一覧を取得できませんでした");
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

  const stopCam = () => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamOn(false);
  };

  const stopMic = () => {
    cancelAnimationFrame(micRafRef.current);
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (micCtxRef.current) {
      void micCtxRef.current.close().catch(() => undefined);
      micCtxRef.current = null;
    }
    setMicLevel(0);
    setMicOn(false);
  };

  // アンマウント時は全停止
  useEffect(
    () => () => {
      if (camStreamRef.current) camStreamRef.current.getTracks().forEach((t) => t.stop());
      if (micStreamRef.current) micStreamRef.current.getTracks().forEach((t) => t.stop());
      cancelAnimationFrame(micRafRef.current);
      if (micCtxRef.current) void micCtxRef.current.close().catch(() => undefined);
    },
    [],
  );

  const startCam = async () => {
    setCamErr("");
    stopCam();
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      setCamErr("このブラウザは getUserMedia に対応していません");
      return;
    }
    try {
      const constraints: MediaStreamConstraints = {
        video: camId ? { deviceId: { exact: camId } } : true,
        audio: false,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      camStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCamOn(true);
      void loadDevices();
    } catch (e) {
      setCamErr(
        `カメラを開始できませんでした: ${e instanceof DOMException ? `${e.name}（許可が拒否されたか、デバイスが見つかりません）` : "不明なエラー"}`,
      );
    }
  };

  const startMic = async () => {
    setMicErr("");
    stopMic();
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      setMicErr("このブラウザは getUserMedia に対応していません");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      micStreamRef.current = stream;
      const ctx = getAudioCtx();
      micCtxRef.current = ctx;
      if (ctx.state === "suspended") await ctx.resume().catch(() => undefined);
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const loop = () => {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs(data[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        setMicLevel(Math.min(1, peak));
        micRafRef.current = requestAnimationFrame(loop);
      };
      loop();
      setMicOn(true);
      void loadDevices();
    } catch (e) {
      setMicErr(
        `マイクを開始できませんでした: ${e instanceof DOMException ? `${e.name}（許可が拒否されたか、デバイスが見つかりません）` : "不明なエラー"}`,
      );
    }
  };

  const speakerTest = () => {
    beep(523, 0.15, "sine", 0.18);
    beep(659, 0.15, "sine", 0.18, 0.18);
    beep(784, 0.25, "sine", 0.18, 0.36);
  };

  const cams = devices.filter((d) => d.kind === "videoinput");
  const kindLabel = (k: string) =>
    k === "videoinput" ? "🎥 カメラ" : k === "audioinput" ? "🎙️ マイク" : k === "audiooutput" ? "🔊 スピーカー" : k;
  const shortId = (id: string) => (id ? `${id.slice(0, 8)}…` : "（IDなし）");

  return (
    <div className={ROOT}>
      <div className={H}>🎥 カメラ・マイクチェック</div>
      {listErr && <ErrBox msg={listErr} />}

      <div>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">接続デバイス（{devices.length}件）</span>
          <button className={BTN2} onClick={() => void loadDevices()}>再取得</button>
        </div>
        {devices.length === 0 ? (
          <p className="text-sm text-slate-400">デバイスが見つかりません</p>
        ) : (
          <div className="flex flex-col gap-1 text-sm">
            {devices.map((d, i) => (
              <div key={`${d.kind}-${d.deviceId}-${i}`} className="flex min-w-0 flex-wrap gap-x-3 rounded bg-slate-800/60 px-2 py-1.5">
                <span className="shrink-0">{kindLabel(d.kind)}</span>
                <span className="min-w-0 break-all">{d.label}</span>
                <span className="shrink-0 text-xs text-slate-500">ID: {shortId(d.deviceId)}</span>
              </div>
            ))}
          </div>
        )}
        <p className="mt-1 text-xs text-slate-500">ラベルはカメラ/マイクの許可後に表示されることがあります。</p>
      </div>

      <div className="rounded bg-slate-800/60 p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">カメラプレビュー</span>
          <select
            className="min-w-0 max-w-full rounded bg-slate-900 px-2 py-1.5 text-sm text-slate-100 ring-1 ring-slate-700"
            value={camId}
            onChange={(e) => setCamId(e.target.value)}
            aria-label="カメラ選択"
          >
            <option value="">既定のカメラ</option>
            {cams.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label}
              </option>
            ))}
          </select>
          {camOn ? (
            <button className={BTN2} onClick={stopCam}>カメラ停止</button>
          ) : (
            <button className={BTN} onClick={() => void startCam()}>カメラ開始</button>
          )}
        </div>
        {camErr && <ErrBox msg={camErr} />}
        <div className="overflow-hidden rounded bg-black">
          <video ref={videoRef} playsInline muted className="aspect-video w-full max-w-md object-cover" />
        </div>
        {!camOn && <p className="mt-1 text-xs text-slate-400">開始するとここに映像が映ります。</p>}
      </div>

      <div className="rounded bg-slate-800/60 p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">マイク音量メーター</span>
          {micOn ? (
            <button className={BTN2} onClick={stopMic}>マイク停止</button>
          ) : (
            <button className={BTN} onClick={() => void startMic()}>マイク開始</button>
          )}
        </div>
        {micErr && <ErrBox msg={micErr} />}
        <div className="h-4 w-full max-w-md overflow-hidden rounded bg-slate-900">
          <div
            className={`h-full transition-[width] duration-75 ${micLevel > 0.85 ? "bg-red-500" : micLevel > 0.5 ? "bg-amber-400" : "bg-emerald-500"}`}
            style={{ width: `${Math.round(micLevel * 100)}%` }}
          />
        </div>
        <div className="mt-1 text-xs tabular-nums text-slate-400">レベル: {Math.round(micLevel * 100)}%</div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">スピーカーテスト</span>
        <button className={BTN} onClick={speakerTest}>テスト音を鳴らす（ド・ミ・ソ）</button>
      </div>
    </div>
  );
}
