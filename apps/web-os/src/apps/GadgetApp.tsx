import { useEffect, useRef, useState } from "react";

import { t } from "../lib/i18n";
import "./i18n/GadgetApp";
import { I18nText } from "../components/I18nText";

/**
 * Gadget Workbench Monitor (ガジェット工作モニター) — Wave 5 (2026-12-13).
 *
 * Talks to real maker hardware from the browser:
 *
 * - Web Serial API: connect to a serial device (Arduino etc.) from a
 *   user-gesture button, pick a baud rate, stream received lines into a
 *   log, parse the numbers out of each line and plot them as live
 *   multi-series graphs on a canvas, send text commands back, and save
 *   the received log as a .txt file.
 * - Web Bluetooth API: connect to a GATT device from a user-gesture
 *   button using generic UUID inputs (16-bit hex, 128-bit UUID or a
 *   well-known name), read a characteristic value and subscribe to its
 *   notifications.
 *
 * Both APIs are only ever requested from button clicks, as the browser
 * specs require. On unsupported browsers / OSes the panels explain that
 * and stay inert instead of crashing.
 *
 * Settings persist in localStorage under webos.gadget.*.
 * The Web Serial / Web Bluetooth types below are minimal local
 * declarations: neither API is part of the TS DOM lib used here.
 */

// --- Minimal Web Serial / Web Bluetooth typings ---------------------------

interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
}
interface SerialApiLike {
  requestPort(): Promise<SerialPortLike>;
}

interface GattCharacteristicLike extends EventTarget {
  uuid: string;
  value?: DataView;
  properties: {
    read: boolean;
    write: boolean;
    writeWithoutResponse: boolean;
    notify: boolean;
    indicate: boolean;
  };
  readValue(): Promise<DataView>;
  startNotifications(): Promise<GattCharacteristicLike>;
  stopNotifications(): Promise<GattCharacteristicLike>;
}
interface GattServiceLike {
  getCharacteristic(uuid: string | number): Promise<GattCharacteristicLike>;
}
interface GattServerLike {
  readonly connected: boolean;
  connect(): Promise<GattServerLike>;
  disconnect(): void;
  getPrimaryService(uuid: string | number): Promise<GattServiceLike>;
}
interface BluetoothDeviceLike extends EventTarget {
  name?: string;
  gatt?: GattServerLike;
}
interface BluetoothApiLike {
  requestDevice(options: {
    acceptAllDevices: boolean;
    optionalServices: (string | number)[];
  }): Promise<BluetoothDeviceLike>;
}

const nav = navigator as unknown as { serial?: SerialApiLike; bluetooth?: BluetoothApiLike };
const serialApi = nav.serial;
const bluetoothApi = nav.bluetooth;

// --- Constants / storage ----------------------------------------------------

const LS = {
  baudRate: "webos.gadget.baudRate",
  serviceUuid: "webos.gadget.serviceUuid",
  charUuid: "webos.gadget.charUuid",
  graphWindow: "webos.gadget.graphWindow",
} as const;

function lsGet(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
function lsSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

const BAUD_RATES = [1200, 2400, 4800, 9600, 14400, 19200, 28800, 38400, 57600, 115200, 230400];
const MAX_POINTS = 300;
const GRAPH_WINDOWS = [50, 100, 300];
const MAX_SERIES = 8;
const MAX_LOG_LINES = 1000;
const SERIES_COLORS = ["#38bdf8", "#f472b6", "#a3e635", "#fbbf24", "#c084fc", "#f87171", "#2dd4bf", "#e879f9"];

/** Accepts "180f", "0x180f", a 128-bit UUID, or a well-known name. */
function parseUuid(input: string): string | number {
  const s = input.trim();
  if (/^(0x)?[0-9a-fA-F]{4}$/.test(s) || /^(0x)?[0-9a-fA-F]{8}$/.test(s)) {
    return parseInt(s.replace(/^0x/i, ""), 16);
  }
  return s;
}

function formatValue(v: DataView): string {
  const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join(" ");
  let text = "";
  try {
    text = new TextDecoder().decode(bytes).replace(/[^\x20-\x7e]/g, "");
  } catch {
    /* not decodable — hex only */
  }
  return text ? `HEX: ${hex} / TEXT: ${text}` : `HEX: ${hex}`;
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// --- Component ----------------------------------------------------------------

export default function GadgetApp() {
  // Serial state
  const [baudRate, setBaudRate] = useState(() => Number(lsGet(LS.baudRate, "9600")) || 9600);
  const [serialConnected, setSerialConnected] = useState(false);
  const [serialError, setSerialError] = useState<string | null>(null);
  const [sendText, setSendText] = useState("");
  const [appendNewline, setAppendNewline] = useState(true);
  const [graphWindow, setGraphWindow] = useState(() => {
    const saved = Number(lsGet(LS.graphWindow, "300")) || 300;
    return GRAPH_WINDOWS.includes(saved) ? saved : 300;
  });
  const [, setTick] = useState(0);

  const portRef = useRef<SerialPortLike | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const readPromiseRef = useRef<Promise<void> | null>(null);
  const readingRef = useRef(false);
  const logRef = useRef<string[]>([]);
  const seriesRef = useRef<number[][]>([]);
  const logViewRef = useRef<HTMLPreElement>(null);
  const graphRef = useRef<HTMLCanvasElement>(null);

  // Bluetooth state
  const [serviceUuid, setServiceUuid] = useState(() => lsGet(LS.serviceUuid, "battery_service"));
  const [charUuid, setCharUuid] = useState(() => lsGet(LS.charUuid, "battery_level"));
  const [bleConnected, setBleConnected] = useState(false);
  const [bleReady, setBleReady] = useState(false);
  const [bleName, setBleName] = useState("");
  const [bleError, setBleError] = useState<string | null>(null);
  const [bleProps, setBleProps] = useState<{ read: boolean; write: boolean; notify: boolean } | null>(null);
  const [bleNotifying, setBleNotifying] = useState(false);
  const [bleLog, setBleLog] = useState<string[]>([]);

  const deviceRef = useRef<BluetoothDeviceLike | null>(null);
  const charRef = useRef<GattCharacteristicLike | null>(null);
  const notifyHandlerRef = useRef<((ev: Event) => void) | null>(null);

  // --- Persistence -----------------------------------------------------------
  useEffect(() => lsSet(LS.baudRate, String(baudRate)), [baudRate]);
  useEffect(() => lsSet(LS.graphWindow, String(graphWindow)), [graphWindow]);
  useEffect(() => lsSet(LS.serviceUuid, serviceUuid), [serviceUuid]);
  useEffect(() => lsSet(LS.charUuid, charUuid), [charUuid]);

  // --- Serial: read loop ------------------------------------------------------
  const handleLine = (line: string) => {
    logRef.current.push(line);
    if (logRef.current.length > MAX_LOG_LINES) {
      logRef.current.splice(0, logRef.current.length - MAX_LOG_LINES);
    }
    const nums = (line.match(/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g) ?? [])
      .map(Number)
      .filter((n) => Number.isFinite(n));
    if (nums.length > 0) {
      const wanted = Math.min(Math.max(seriesRef.current.length, nums.length), MAX_SERIES);
      while (seriesRef.current.length < wanted) seriesRef.current.push([]);
      nums.slice(0, MAX_SERIES).forEach((n, i) => {
        const s = seriesRef.current[i];
        s.push(n);
        if (s.length > MAX_POINTS) s.splice(0, s.length - MAX_POINTS);
      });
    }
  };

  const readLoop = async (port: SerialPortLike) => {
    const decoder = new TextDecoder();
    let buffer = "";
    while (port.readable && readingRef.current) {
      const reader = port.readable.getReader();
      readerRef.current = reader;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value && value.length > 0) {
            buffer += decoder.decode(value, { stream: true });
            let idx = buffer.indexOf("\n");
            while (idx >= 0) {
              const line = buffer.slice(0, idx).replace(/\r$/, "");
              buffer = buffer.slice(idx + 1);
              if (line.length > 0) handleLine(line);
              idx = buffer.indexOf("\n");
            }
          }
        }
      } catch {
        /* reader cancelled or port closed — fall through to cleanup */
      } finally {
        try {
          reader.releaseLock();
        } catch {
          /* already released */
        }
        readerRef.current = null;
      }
    }
  };

  const connectSerial = async () => {
    if (!serialApi) return;
    setSerialError(null);
    try {
      const port = await serialApi.requestPort();
      await port.open({ baudRate });
      portRef.current = port;
      readingRef.current = true;
      setSerialConnected(true);
      readPromiseRef.current = readLoop(port);
    } catch (e) {
      setSerialError(errText(e));
    }
  };

  const disconnectSerial = async () => {
    readingRef.current = false;
    try {
      await readerRef.current?.cancel();
    } catch {
      /* ignore */
    }
    try {
      await readPromiseRef.current;
    } catch {
      /* ignore */
    }
    try {
      await portRef.current?.close();
    } catch {
      /* ignore */
    }
    portRef.current = null;
    setSerialConnected(false);
  };

  const sendSerial = async () => {
    const port = portRef.current;
    if (!port?.writable || sendText.length === 0) return;
    setSerialError(null);
    const writer = port.writable.getWriter();
    try {
      await writer.write(new TextEncoder().encode(sendText + (appendNewline ? "\n" : "")));
      setSendText("");
    } catch (e) {
      setSerialError(errText(e));
    } finally {
      writer.releaseLock();
    }
  };

  const clearLog = () => {
    logRef.current = [];
    setTick((x) => x + 1);
  };

  const clearGraph = () => {
    seriesRef.current = [];
    setTick((x) => x + 1);
  };

  const saveLog = () => {
    const blob = new Blob([logRef.current.join("\n") + "\n"], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "gadget-serial-log.txt";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  /** Export the plotted numeric series as CSV (one column per series). */
  const saveCsv = () => {
    const series = seriesRef.current;
    if (series.length === 0) return;
    const rows = Math.max(...series.map((s) => s.length));
    const lines = [["index", ...series.map((_, i) => `series${i + 1}`)].join(",")];
    for (let r = 0; r < rows; r++) {
      lines.push([String(r), ...series.map((s) => (r < s.length ? String(s[r]) : ""))].join(","));
    }
    const blob = new Blob([lines.join("\n") + "\n"], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "gadget-series.csv";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  // Flush received data to the screen ~4x/sec while connected, and clean
  // up both transports on unmount.
  useEffect(() => {
    if (!serialConnected) return;
    const id = window.setInterval(() => setTick((x) => x + 1), 250);
    return () => window.clearInterval(id);
  }, [serialConnected]);

  useEffect(() => {
    const el = logViewRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  });

  useEffect(() => {
    return () => {
      readingRef.current = false;
      void readerRef.current?.cancel().catch(() => undefined);
      void portRef.current?.close().catch(() => undefined);
      const ch = charRef.current;
      if (ch && notifyHandlerRef.current) {
        ch.removeEventListener("characteristicvaluechanged", notifyHandlerRef.current);
      }
      deviceRef.current?.gatt?.disconnect();
    };
  }, []);

  // --- Live graph ---------------------------------------------------------------
  const drawGraph = () => {
    const canvas = graphRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const series = seriesRef.current.map((s) => s.slice(-graphWindow));
    let min = Infinity;
    let max = -Infinity;
    series.forEach((s) =>
      s.forEach((v) => {
        if (v < min) min = v;
        if (v > max) max = v;
      }),
    );
    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      min = 0;
      max = 1;
    }
    if (max - min < 1e-9) max = min + 1;
    const pad = (max - min) * 0.1;
    min -= pad;
    max += pad;

    ctx.strokeStyle = "rgba(128,128,128,0.3)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const y = (h / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(128,128,128,0.95)";
    ctx.font = "10px sans-serif";
    ctx.fillText(max.toFixed(2), 4, 12);
    ctx.fillText(min.toFixed(2), 4, h - 4);

    series.forEach((s, si) => {
      if (s.length === 0) return;
      ctx.strokeStyle = SERIES_COLORS[si % SERIES_COLORS.length];
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      s.forEach((v, i) => {
        const x = s.length === 1 ? w : ((graphWindow - s.length + i) / (graphWindow - 1)) * w;
        const y = h - ((v - min) / (max - min)) * h;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });
  };

  useEffect(() => {
    drawGraph();
  });

  // --- Bluetooth ------------------------------------------------------------------
  const pushBleLog = (line: string) => {
    const stamp = new Date().toLocaleTimeString();
    setBleLog((prev) => [...prev.slice(-199), `${stamp}  ${line}`]);
  };

  const connectBle = async () => {
    if (!bluetoothApi) return;
    setBleError(null);
    try {
      const device = await bluetoothApi.requestDevice({
        acceptAllDevices: true,
        optionalServices: [parseUuid(serviceUuid)],
      });
      deviceRef.current = device;
      setBleName(device.name ?? "");
      device.addEventListener("gattserverdisconnected", () => {
        setBleConnected(false);
        setBleReady(false);
        setBleNotifying(false);
        charRef.current = null;
      });
      if (!device.gatt) throw new Error("GATT unavailable");
      const server = await device.gatt.connect();
      setBleConnected(true);
      const service = await server.getPrimaryService(parseUuid(serviceUuid));
      const ch = await service.getCharacteristic(parseUuid(charUuid));
      charRef.current = ch;
      setBleProps({ read: ch.properties.read, write: ch.properties.write, notify: ch.properties.notify });
      setBleReady(true);
    } catch (e) {
      setBleError(errText(e));
    }
  };

  const disconnectBle = () => {
    const ch = charRef.current;
    if (ch && notifyHandlerRef.current) {
      ch.removeEventListener("characteristicvaluechanged", notifyHandlerRef.current);
      notifyHandlerRef.current = null;
    }
    deviceRef.current?.gatt?.disconnect();
    charRef.current = null;
    setBleConnected(false);
    setBleReady(false);
    setBleNotifying(false);
  };

  const readBle = async () => {
    const ch = charRef.current;
    if (!ch) return;
    setBleError(null);
    try {
      const value = await ch.readValue();
      pushBleLog(`${t("読み取り")}: ${formatValue(value)}`);
    } catch (e) {
      setBleError(errText(e));
    }
  };

  const toggleNotifications = async () => {
    const ch = charRef.current;
    if (!ch) return;
    setBleError(null);
    try {
      if (bleNotifying) {
        await ch.stopNotifications();
        if (notifyHandlerRef.current) {
          ch.removeEventListener("characteristicvaluechanged", notifyHandlerRef.current);
          notifyHandlerRef.current = null;
        }
        setBleNotifying(false);
      } else {
        const handler = (ev: Event) => {
          const target = ev.target as unknown as GattCharacteristicLike;
          if (target.value) pushBleLog(`${t("通知")}: ${formatValue(target.value)}`);
        };
        notifyHandlerRef.current = handler;
        ch.addEventListener("characteristicvaluechanged", handler);
        await ch.startNotifications();
        setBleNotifying(true);
      }
    } catch (e) {
      setBleError(errText(e));
    }
  };

  // --- UI ---------------------------------------------------------------------------
  const panelCls =
    "rounded-xl border border-black/10 bg-white/70 p-4 shadow-sm dark:border-white/10 dark:bg-white/5";
  const btnCls =
    "rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50";
  const ghostBtnCls =
    "rounded-lg border border-emerald-600 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-white/5 disabled:opacity-50";
  const inputCls =
    "rounded-lg border border-black/15 bg-white px-2 py-1.5 text-sm dark:border-white/20 dark:bg-white/10";
  const statusCls = (on: boolean) =>
    `inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${
      on
        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
        : "bg-black/5 text-slate-500 dark:bg-white/10 dark:text-slate-300"
    }`;

  const visibleLog = logRef.current.slice(-200).join("\n");

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <header className="border-b border-black/10 px-4 py-3 dark:border-white/10">
        <h1 className="text-lg font-bold">{<I18nText jp={"ガジェット工作モニター"} />}</h1>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 lg:flex-row">
        {/* Web Serial */}
        <section className={`${panelCls} flex min-w-0 flex-1 flex-col gap-3`}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">Web Serial</h2>
            <span className={statusCls(serialConnected)}>{serialConnected ? t("接続済み") : t("未接続")}</span>
          </div>

          {!serialApi ? (
            <p className="text-sm leading-relaxed text-amber-700 dark:text-amber-300">
              {t("このブラウザは Web Serial API に対応していません（Chrome / Edge などの対応ブラウザで開いてください）。")}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-sm" htmlFor="gadget-baud">
                  {t("ボーレート")}
                </label>
                <select
                  id="gadget-baud"
                  className={inputCls}
                  value={baudRate}
                  disabled={serialConnected}
                  onChange={(e) => setBaudRate(Number(e.target.value))}
                >
                  {BAUD_RATES.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
                {serialConnected ? (
                  <button type="button" className={ghostBtnCls} onClick={() => void disconnectSerial()}>
                    {t("切断")}
                  </button>
                ) : (
                  <button type="button" className={btnCls} onClick={() => void connectSerial()}>
                    {t("接続")}
                  </button>
                )}
              </div>

              {serialError && (
                <p className="rounded-lg bg-red-600/90 px-3 py-2 text-sm text-white">
                  {t("接続に失敗しました：{error}", { error: serialError })}
                </p>
              )}

              <div>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">{t("ライブグラフ")}</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1 text-sm" htmlFor="gadget-graph-window">
                      {t("表示点数")}
                      <select
                        id="gadget-graph-window"
                        className={inputCls}
                        value={graphWindow}
                        onChange={(e) => setGraphWindow(Number(e.target.value))}
                      >
                        {GRAPH_WINDOWS.map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className={ghostBtnCls}
                      onClick={saveCsv}
                      disabled={seriesRef.current.every((s) => s.length === 0)}
                    >
                      {t("CSVで保存")}
                    </button>
                    <button type="button" className={ghostBtnCls} onClick={clearGraph}>
                      {t("グラフをクリア")}
                    </button>
                  </div>
                </div>
                <canvas
                  ref={graphRef}
                  className="h-40 w-full rounded-lg border border-black/10 bg-white dark:border-white/10 dark:bg-black/30"
                />
                {seriesRef.current.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-2 text-xs">
                    {seriesRef.current.map((s, i) => {
                      if (s.length === 0) {
                        return (
                          <span key={i} className="inline-flex items-center gap-1">
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: SERIES_COLORS[i % SERIES_COLORS.length] }}
                            />
                            {t("系列 {n}", { n: i + 1 })}: —
                          </span>
                        );
                      }
                      const latest = s[s.length - 1];
                      const sMin = Math.min(...s);
                      const sMax = Math.max(...s);
                      const sAvg = s.reduce((a, b) => a + b, 0) / s.length;
                      return (
                        <span key={i} className="inline-flex items-center gap-1">
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: SERIES_COLORS[i % SERIES_COLORS.length] }}
                          />
                          {t("系列 {n}", { n: i + 1 })}: {latest} ({t("最小")} {sMin} / {t("最大")} {sMax} /{" "}
                          {t("平均")} {sAvg.toFixed(2)})
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex min-h-0 flex-1 flex-col">
                <div className="mb-1 flex items-center justify-between">
                  <h3 className="text-sm font-semibold">{t("受信ログ")}</h3>
                  <div className="flex gap-2">
                    <button type="button" className={ghostBtnCls} onClick={clearLog}>
                      {t("ログをクリア")}
                    </button>
                    <button type="button" className={ghostBtnCls} onClick={saveLog} disabled={logRef.current.length === 0}>
                      {t("ログを保存")}
                    </button>
                  </div>
                </div>
                <pre
                  ref={logViewRef}
                  className="min-h-32 flex-1 overflow-y-auto whitespace-pre-wrap break-all rounded-lg border border-black/10 bg-white p-2 font-mono text-xs dark:border-white/10 dark:bg-black/30"
                >
                  {visibleLog}
                </pre>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  className={`${inputCls} min-w-0 flex-1 font-mono`}
                  value={sendText}
                  onChange={(e) => setSendText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void sendSerial();
                  }}
                  placeholder={t("送信コマンド")}
                  disabled={!serialConnected}
                />
                <label className="flex items-center gap-1 text-sm">
                  <input type="checkbox" checked={appendNewline} onChange={(e) => setAppendNewline(e.target.checked)} />
                  {t("改行を付ける")}
                </label>
                <button type="button" className={btnCls} onClick={() => void sendSerial()} disabled={!serialConnected || sendText.length === 0}>
                  {t("送信")}
                </button>
              </div>
            </>
          )}
        </section>

        {/* Web Bluetooth */}
        <section className={`${panelCls} flex w-full shrink-0 flex-col gap-3 lg:w-96`}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">Web Bluetooth</h2>
            <span className={statusCls(bleConnected)}>{bleConnected ? t("接続済み") : t("未接続")}</span>
          </div>

          {!bluetoothApi ? (
            <p className="text-sm leading-relaxed text-amber-700 dark:text-amber-300">
              {t("この環境は Web Bluetooth API に対応していません（Chrome / Edge などの対応ブラウザ・対応 OS で開いてください）。")}
            </p>
          ) : (
            <>
              <label className="block text-sm">
                {t("サービス UUID")}
                <input
                  className={`${inputCls} mt-1 w-full font-mono`}
                  value={serviceUuid}
                  onChange={(e) => setServiceUuid(e.target.value)}
                  disabled={bleConnected}
                />
              </label>
              <label className="block text-sm">
                {t("キャラクタリスティクス UUID")}
                <input
                  className={`${inputCls} mt-1 w-full font-mono`}
                  value={charUuid}
                  onChange={(e) => setCharUuid(e.target.value)}
                  disabled={bleConnected}
                />
              </label>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {t("UUID は 16bit 形式（例：180f や 0x180f）、128bit 形式、または battery_service のような名前で指定できます。")}
              </p>

              {bleConnected ? (
                <button type="button" className={ghostBtnCls} onClick={disconnectBle}>
                  {t("切断")}
                </button>
              ) : (
                <button type="button" className={btnCls} onClick={() => void connectBle()}>
                  {t("接続")}
                </button>
              )}

              {bleError && (
                <p className="rounded-lg bg-red-600/90 px-3 py-2 text-sm text-white">
                  {t("操作に失敗しました：{error}", { error: bleError })}
                </p>
              )}

              {bleConnected && (
                <p className="text-sm">
                  <span className="text-slate-500 dark:text-slate-400">{t("デバイス名")}: </span>
                  {bleName || "—"}
                </p>
              )}

              {bleProps && (
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {bleProps.read && <span className={statusCls(true)}>{t("読み取り可")}</span>}
                  {bleProps.write && <span className={statusCls(true)}>{t("書き込み可")}</span>}
                  {bleProps.notify && <span className={statusCls(true)}>{t("通知可")}</span>}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button type="button" className={btnCls} onClick={() => void readBle()} disabled={!bleReady || !bleProps?.read}>
                  {t("読み取り")}
                </button>
                <button
                  type="button"
                  className={bleNotifying ? ghostBtnCls : btnCls}
                  onClick={() => void toggleNotifications()}
                  disabled={!bleReady || !bleProps?.notify}
                >
                  {bleNotifying ? t("通知を停止") : t("通知を開始")}
                </button>
              </div>

              <div className="flex min-h-0 flex-1 flex-col">
                <h3 className="mb-1 text-sm font-semibold">{t("通知と読み取り結果")}</h3>
                <pre className="min-h-24 flex-1 overflow-y-auto whitespace-pre-wrap break-all rounded-lg border border-black/10 bg-white p-2 font-mono text-xs dark:border-white/10 dark:bg-black/30">
                  {bleLog.join("\n")}
                </pre>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
