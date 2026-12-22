/**
 * Retro game emulator (レトロゲーム) — Wave 4 (2026-12-13).
 *
 * A real NES emulator powered by jsnes@1.2.1
 * (https://github.com/bfirsh/jsnes, Apache-2.0 — see the license field of
 * the jsnes package). This file only calls its public API
 * (NES / Controller) and bundles no ROM data.
 *
 * The user loads their own .nes ROM from this device. ROM bytes are read
 * locally with the File API and are never sent anywhere. Rendering is a
 * 256x240 Canvas fed by jsnes onFrame; sound is a Web Audio ring buffer
 * fed by onAudioSample (the audio callback drives emulation, like the
 * official jsnes example; when audio is unavailable a rAF loop drives it
 * instead). Input: keyboard (arrows / Z / X / Enter / Shift), on-screen
 * buttons, and the Gamepad API. Save states use jsnes toJSON/fromJSON,
 * Base64-encoded into localStorage (they embed the ROM data, so the UI
 * warns about their size).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { Controller, NES } from "jsnes";

import { t } from "../lib/i18n";
import "./i18n/EmulatorApp";
import { I18nText } from "../components/I18nText";

const SCREEN_W = 256;
const SCREEN_H = 240;
const FRAMEBUFFER_SIZE = SCREEN_W * SCREEN_H;
const AUDIO_BUFFERING = 512;
const SAMPLE_COUNT = 4 * 1024;
const SAMPLE_MASK = SAMPLE_COUNT - 1;
const MAX_ROM_BYTES = 16 * 1024 * 1024;
const STATE_SLOTS = [1, 2, 3] as const;

type StoredState = {
  v: 1;
  romName: string;
  savedAt: number;
  /** Base64 of the UTF-8 JSON produced by NES.toJSON(). */
  data: string;
};

type SlotInfo = { slot: number; savedAt: number; bytes: number } | null;

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function stateKey(romName: string, slot: number): string {
  return `webos.emulator.state.${romName}.${slot}`;
}

function readSlots(romName: string): SlotInfo[] {
  return STATE_SLOTS.map((slot) => {
    try {
      const raw = localStorage.getItem(stateKey(romName, slot));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as StoredState;
      if (parsed.v !== 1 || typeof parsed.data !== "string") return null;
      return { slot, savedAt: parsed.savedAt, bytes: Math.floor((parsed.data.length * 3) / 4) };
    } catch {
      return null;
    }
  });
}

function bytesToBinaryString(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return out;
}

function encodeState(json: string): string {
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function decodeState(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

const KEY_MAP: Record<string, number> = {
  ArrowUp: Controller.BUTTON_UP,
  ArrowDown: Controller.BUTTON_DOWN,
  ArrowLeft: Controller.BUTTON_LEFT,
  ArrowRight: Controller.BUTTON_RIGHT,
  KeyX: Controller.BUTTON_A,
  KeyZ: Controller.BUTTON_B,
  KeyA: Controller.BUTTON_A,
  KeyS: Controller.BUTTON_B,
  Enter: Controller.BUTTON_START,
  ShiftLeft: Controller.BUTTON_SELECT,
  ShiftRight: Controller.BUTTON_SELECT,
};

/** Standard-mapping gamepad layout -> NES button. */
const PAD_MAP: { index: number; button: number }[] = [
  { index: 12, button: Controller.BUTTON_UP },
  { index: 13, button: Controller.BUTTON_DOWN },
  { index: 14, button: Controller.BUTTON_LEFT },
  { index: 15, button: Controller.BUTTON_RIGHT },
  { index: 1, button: Controller.BUTTON_A },
  { index: 0, button: Controller.BUTTON_B },
  { index: 2, button: Controller.BUTTON_B },
  { index: 3, button: Controller.BUTTON_A },
  { index: 8, button: Controller.BUTTON_SELECT },
  { index: 9, button: Controller.BUTTON_START },
];

export default function EmulatorApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const screenWrapRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const nesRef = useRef<NES | null>(null);
  const pausedRef = useRef(false);
  const runningRef = useRef(false);
  const fbU8Ref = useRef<Uint8ClampedArray | null>(null);
  const fbU32Ref = useRef<Uint32Array | null>(null);
  const imageRef = useRef<ImageData | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const scriptRef = useRef<ScriptProcessorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const samplesLRef = useRef(new Float32Array(SAMPLE_COUNT));
  const samplesRRef = useRef(new Float32Array(SAMPLE_COUNT));
  const writeCursorRef = useRef(0);
  const readCursorRef = useRef(0);
  const padPrevRef = useRef<boolean[]>([]);
  const padNameRef = useRef<string>("");

  const [romName, setRomName] = useState<string>("");
  const [paused, setPaused] = useState(false);
  const [scale, setScale] = useState(2);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [status, setStatus] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [slots, setSlots] = useState<SlotInfo[]>([]);
  const [padConnected, setPadConnected] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [smooth, setSmooth] = useState<boolean>(() => {
    try { return localStorage.getItem("webos.emulator.smooth") === "1"; } catch { return false; }
  });
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    try { localStorage.setItem("webos.emulator.smooth", smooth ? "1" : "0"); } catch { /* ignore */ }
  }, [smooth]);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = screenWrapRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void el.requestFullscreen();
    } catch { /* fullscreen unavailable */ }
  }, []);

  const captureScreenshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !romName) return;
    try {
      const out = document.createElement("canvas");
      const factor = Math.max(1, scale);
      out.width = SCREEN_W * factor;
      out.height = SCREEN_H * factor;
      const ctx = out.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingEnabled = smooth;
      ctx.drawImage(canvas, 0, 0, out.width, out.height);
      out.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const base = romName.replace(/\.[^.]+$/, "").replace(/[^\w\- ]+/g, "_") || "nes";
        a.href = url;
        a.download = `${base}-${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        setStatus(t("スクリーンショットを保存しました"));
        setError("");
      }, "image/png");
    } catch {
      setError(t("スクリーンショットの保存に失敗しました"));
    }
  }, [romName, scale, smooth]);

  const setPausedBoth = useCallback((p: boolean) => {
    pausedRef.current = p;
    setPaused(p);
  }, []);

  /* ---------- audio ---------- */
  const ensureAudio = useCallback(() => {
    if (audioCtxRef.current) {
      if (audioCtxRef.current.state === "suspended") void audioCtxRef.current.resume();
      return;
    }
    try {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      const gain = ctx.createGain();
      gain.gain.value = muted ? 0 : volume;
      gain.connect(ctx.destination);
      const script = ctx.createScriptProcessor(AUDIO_BUFFERING, 0, 2);
      script.onaudioprocess = (event) => {
        const nes = nesRef.current;
        if (!nes) return;
        const remain = () =>
          (writeCursorRef.current - readCursorRef.current) & SAMPLE_MASK;
        if (runningRef.current && !pausedRef.current && remain() < AUDIO_BUFFERING) {
          nes.frame();
        }
        const dst = event.outputBuffer;
        const len = dst.length;
        const dstL = dst.getChannelData(0);
        const dstR = dst.getChannelData(1);
        const sL = samplesLRef.current;
        const sR = samplesRRef.current;
        for (let i = 0; i < len; i++) {
          const idx = (readCursorRef.current + i) & SAMPLE_MASK;
          dstL[i] = sL[idx];
          dstR[i] = sR[idx];
        }
        readCursorRef.current = (readCursorRef.current + len) & SAMPLE_MASK;
      };
      script.connect(gain);
      audioCtxRef.current = ctx;
      scriptRef.current = script;
      gainRef.current = gain;
    } catch {
      /* audio unavailable — the rAF loop still drives emulation silently */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (gainRef.current) gainRef.current.gain.value = muted ? 0 : volume;
  }, [volume, muted]);

  /* ---------- emulation / render loop ---------- */
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = window.requestAnimationFrame(loop);
      const nes = nesRef.current;
      if (!nes || !runningRef.current) return;
      // When Web Audio is live its callback drives frames; otherwise we do.
      const audioLive =
        audioCtxRef.current !== null && audioCtxRef.current.state === "running";
      if (!pausedRef.current && !audioLive) nes.frame();

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx && imageRef.current && fbU8Ref.current) {
        imageRef.current.data.set(fbU8Ref.current);
        ctx.putImageData(imageRef.current, 0, 0);
      }

      // Gamepad polling (diff against previous frame).
      try {
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        let pad: Gamepad | null = null;
        for (const p of pads) if (p) { pad = p; break; }
        if (pad) {
          if (padNameRef.current !== pad.id) {
            padNameRef.current = pad.id;
            setPadConnected(true);
          }
          const prev = padPrevRef.current;
          for (const m of PAD_MAP) {
            const pressed = !!pad.buttons[m.index]?.pressed;
            const was = !!prev[m.index];
            if (pressed && !was) nes.buttonDown(1, m.button);
            if (!pressed && was) nes.buttonUp(1, m.button);
            prev[m.index] = pressed;
          }
          // Left stick as a fallback D-pad (indices 100..103 in prev[]).
          const ax = pad.axes[0] ?? 0;
          const ay = pad.axes[1] ?? 0;
          const stick: [number, number, boolean][] = [
            [100, Controller.BUTTON_LEFT, ax < -0.5],
            [101, Controller.BUTTON_RIGHT, ax > 0.5],
            [102, Controller.BUTTON_UP, ay < -0.5],
            [103, Controller.BUTTON_DOWN, ay > 0.5],
          ];
          for (const [slot, button, pressed] of stick) {
            const was = !!prev[slot];
            if (pressed && !was) nes.buttonDown(1, button);
            if (!pressed && was) nes.buttonUp(1, button);
            prev[slot] = pressed;
          }
        } else if (padNameRef.current) {
          padNameRef.current = "";
          setPadConnected(false);
        }
      } catch {
        /* Gamepad API unavailable */
      }
    };
    raf = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(raf);
  }, []);

  /* ---------- cleanup ---------- */
  useEffect(() => {
    return () => {
      runningRef.current = false;
      try {
        scriptRef.current?.disconnect();
        gainRef.current?.disconnect();
        void audioCtxRef.current?.close();
      } catch {
        /* ignore */
      }
      audioCtxRef.current = null;
      nesRef.current = null;
    };
  }, []);

  /* ---------- ROM loading ---------- */
  const loadFile = useCallback(
    async (file: File) => {
      setError("");
      if (file.size > MAX_ROM_BYTES) {
        setError(t("ファイルサイズが大きすぎます（上限 16MB）"));
        return;
      }
      setLoading(true);
      try {
        const buf = await file.arrayBuffer();
        const data = bytesToBinaryString(buf);
        ensureAudio();
        if (!nesRef.current) {
          const buffer = new ArrayBuffer(FRAMEBUFFER_SIZE * 4);
          fbU8Ref.current = new Uint8ClampedArray(buffer);
          fbU32Ref.current = new Uint32Array(buffer);
          const canvas = canvasRef.current;
          const ctx = canvas?.getContext("2d");
          imageRef.current = ctx
            ? ctx.createImageData(SCREEN_W, SCREEN_H)
            : new ImageData(SCREEN_W, SCREEN_H);
          nesRef.current = new NES({
            sampleRate: audioCtxRef.current?.sampleRate ?? 48000,
            onFrame: (framebuffer24: number[]) => {
              const fb = fbU32Ref.current;
              if (!fb) return;
              for (let i = 0; i < FRAMEBUFFER_SIZE; i++) {
                fb[i] = 0xff000000 | framebuffer24[i];
              }
            },
            onAudioSample: (l: number, r: number) => {
              samplesLRef.current[writeCursorRef.current] = l;
              samplesRRef.current[writeCursorRef.current] = r;
              writeCursorRef.current = (writeCursorRef.current + 1) & SAMPLE_MASK;
            },
          });
        }
        nesRef.current.loadROM(data);
        writeCursorRef.current = 0;
        readCursorRef.current = 0;
        runningRef.current = true;
        setPausedBoth(false);
        setRomName(file.name);
        setSlots(readSlots(file.name));
        setStatus(t("{name} を読み込みました（{size}）", { name: file.name, size: formatBytes(file.size) }));
        screenWrapRef.current?.focus();
      } catch {
        setError(t("ROM の読み込みに失敗しました。対応形式は .nes（iNES）です。"));
      } finally {
        setLoading(false);
      }
    },
    [ensureAudio, setPausedBoth],
  );

  /* ---------- save states ---------- */
  const saveState = (slot: number) => {
    const nes = nesRef.current;
    if (!nes || !romName) return;
    try {
      const json = JSON.stringify(nes.toJSON());
      const stored: StoredState = {
        v: 1,
        romName,
        savedAt: Date.now(),
        data: encodeState(json),
      };
      const raw = JSON.stringify(stored);
      localStorage.setItem(stateKey(romName, slot), raw);
      setSlots(readSlots(romName));
      setStatus(t("ステートを保存しました（{size}）", { size: formatBytes(raw.length) }));
      setError("");
    } catch {
      setError(t("ステートの保存に失敗しました。ブラウザの保存容量が不足している可能性があります。"));
    }
  };

  const loadState = (slot: number) => {
    const nes = nesRef.current;
    if (!nes || !romName) return;
    try {
      const raw = localStorage.getItem(stateKey(romName, slot));
      if (!raw) return;
      const stored = JSON.parse(raw) as StoredState;
      const state = JSON.parse(decodeState(stored.data)) as Record<string, unknown>;
      nes.fromJSON(state);
      setPausedBoth(false);
      setStatus(t("ステートを読み込みました"));
      setError("");
    } catch {
      setError(t("ステートの読み込みに失敗しました。先に同じ ROM を読み込んでください。"));
    }
  };

  const deleteState = (slot: number) => {
    if (!romName) return;
    try {
      localStorage.removeItem(stateKey(romName, slot));
    } catch {
      /* ignore */
    }
    setSlots(readSlots(romName));
  };

  /* ---------- input ---------- */
  const onKey = (down: boolean) => (e: React.KeyboardEvent) => {
    if (down && !e.repeat) {
      if (e.code === "KeyP" && runningRef.current) { e.preventDefault(); setPausedBoth(!pausedRef.current); return; }
      if (e.code === "KeyM") { e.preventDefault(); setMuted((m) => !m); return; }
      if (e.code === "KeyF") { e.preventDefault(); toggleFullscreen(); return; }
    }
    const button = KEY_MAP[e.code];
    if (button === undefined) return;
    e.preventDefault();
    const nes = nesRef.current;
    if (!nes || !runningRef.current) return;
    if (down) nes.buttonDown(1, button);
    else nes.buttonUp(1, button);
  };

  const padButton = (button: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      nesRef.current?.buttonDown(1, button);
    },
    onPointerUp: () => nesRef.current?.buttonUp(1, button),
    onPointerLeave: () => nesRef.current?.buttonUp(1, button),
    onPointerCancel: () => nesRef.current?.buttonUp(1, button),
  });

  const btnCls =
    "rounded-lg bg-slate-200 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-300 disabled:opacity-40 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/20";
  const padBtnCls =
    "flex items-center justify-center rounded-full bg-slate-200 text-slate-800 select-none touch-none hover:bg-slate-300 active:bg-slate-400 dark:bg-white/10 dark:text-slate-100 dark:active:bg-white/30";

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto bg-slate-50 p-4 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <header>
        <h1 className="text-lg font-bold">{<I18nText jp={"レトロゲーム"} />}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          {t("自分の NES ROM（.nes）を読み込んで遊べます。ROM は同梱していません。")}
        </p>
        <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">
          {t("ROM データはこの端末の外に送られません。読み込みも再生も、すべてこのブラウザの中で完結します。")}
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500" onClick={() => fileRef.current?.click()}>
          {t("ROM ファイルを選ぶ")}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".nes,application/octet-stream"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void loadFile(f);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          className={btnCls}
          disabled={!romName}
          onClick={() => setPausedBoth(!paused)}
        >
          {paused ? t("再開") : t("一時停止")}
        </button>
        <button
          type="button"
          className={btnCls}
          disabled={!romName}
          onClick={() => {
            nesRef.current?.reset();
            setPausedBoth(false);
          }}
        >
          {t("リセット")}
        </button>
        <label className="flex items-center gap-2 text-sm">
          {t("画面の大きさ")}
          <select
            value={scale}
            onChange={(e) => setScale(Number(e.target.value))}
            className="rounded-lg bg-slate-200 px-2 py-1.5 text-sm dark:bg-white/10"
          >
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {t("{n}倍", { n })}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          {t("音量")}
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            className="w-24"
          />
        </label>
        <button type="button" className={btnCls} onClick={() => setMuted(!muted)}>
          {muted ? t("ミュート解除") : t("ミュート")}
        </button>
        <button type="button" className={btnCls} disabled={!romName} onClick={captureScreenshot}>
          {t("スクリーンショットを保存")}
        </button>
        <button type="button" className={btnCls} onClick={toggleFullscreen}>
          {isFullscreen ? t("フルスクリーンを終了") : t("フルスクリーン")}
        </button>
        <label className="flex items-center gap-2 text-sm">
          {t("描画")}
          <select
            value={smooth ? "smooth" : "pixel"}
            onChange={(e) => setSmooth(e.target.value === "smooth")}
            className="rounded-lg bg-slate-200 px-2 py-1.5 text-sm dark:bg-white/10"
          >
            <option value="pixel">{t("ドット絵")}</option>
            <option value="smooth">{t("なめらか")}</option>
          </select>
        </label>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {romName ? (paused ? t("停止中") : t("再生中")) : t("まず ROM ファイルを選んでください")}
          {padConnected && ` ・ ${t("ゲームパッド接続中")}`}
        </span>
      </div>

      {loading && <p className="text-sm text-slate-500">{t("読み込み中…")}</p>}
      {status && !error && <p className="text-sm text-emerald-700 dark:text-emerald-300">{status}</p>}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      <div
        ref={screenWrapRef}
        tabIndex={0}
        role="application"
        aria-label="NES screen"
        onKeyDown={onKey(true)}
        onKeyUp={onKey(false)}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void loadFile(f);
        }}
        className={`flex flex-col items-center gap-2 self-center rounded-xl bg-black p-3 outline-none ring-sky-500 focus:ring-2 ${
          dragOver ? "ring-4 ring-sky-400" : ""
        }`}
      >
        <canvas
          ref={canvasRef}
          width={SCREEN_W}
          height={SCREEN_H}
          style={{
            width: SCREEN_W * scale,
            height: SCREEN_H * scale,
            maxWidth: "100%",
            imageRendering: smooth ? "auto" : "pixelated",
          }}
          className="bg-black"
        />
        {!romName && (
          <p className="text-xs text-slate-400">{t("ここに .nes ファイルをドロップしても読み込めます")}</p>
        )}
      </div>

      {/* On-screen controller (also handy with a mouse). */}
      <div className="flex items-center justify-between gap-4 self-center" style={{ width: Math.min(SCREEN_W * scale, 560) }}>
        <div className="grid grid-cols-3 gap-1" style={{ width: 120 }}>
          <span />
          <button type="button" aria-label="Up" className={`${padBtnCls} h-10`} {...padButton(Controller.BUTTON_UP)}>▲</button>
          <span />
          <button type="button" aria-label="Left" className={`${padBtnCls} h-10`} {...padButton(Controller.BUTTON_LEFT)}>◀</button>
          <span />
          <button type="button" aria-label="Right" className={`${padBtnCls} h-10`} {...padButton(Controller.BUTTON_RIGHT)}><LucideGlyph name="play" size={14} /></button>
          <span />
          <button type="button" aria-label="Down" className={`${padBtnCls} h-10`} {...padButton(Controller.BUTTON_DOWN)}>▼</button>
          <span />
        </div>
        <div className="flex flex-col items-center gap-2">
          <div className="flex gap-2">
            <button type="button" className="rounded-full bg-slate-200 px-3 py-1 text-xs select-none touch-none dark:bg-white/10" {...padButton(Controller.BUTTON_SELECT)}>
              {t("セレクト")}
            </button>
            <button type="button" className="rounded-full bg-slate-200 px-3 py-1 text-xs select-none touch-none dark:bg-white/10" {...padButton(Controller.BUTTON_START)}>
              {t("スタート")}
            </button>
          </div>
        </div>
        <div className="flex items-end gap-2">
          <button type="button" aria-label="B" className={`${padBtnCls} h-12 w-12 font-bold`} {...padButton(Controller.BUTTON_B)}>B</button>
          <button type="button" aria-label="A" className={`${padBtnCls} mb-3 h-12 w-12 font-bold`} {...padButton(Controller.BUTTON_A)}>A</button>
        </div>
      </div>

      <section className="rounded-xl border border-black/10 bg-white/70 p-4 dark:border-white/10 dark:bg-white/5">
        <h2 className="text-sm font-semibold">{t("セーブステート")}</h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {t("保存容量の注意：ステートには ROM データも含まれるため、1件あたり数百KB〜数MBになります。ブラウザの保存上限を超えると保存できません。")}
        </p>
        <div className="mt-3 flex flex-col gap-2">
          {STATE_SLOTS.map((slot, i) => {
            const info = slots[i];
            return (
              <div key={slot} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-20 font-medium">{t("スロット {n}", { n: slot })}</span>
                {info ? (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {t("{date} ・ {size}", {
                      date: new Date(info.savedAt).toLocaleString(),
                      size: formatBytes(info.bytes),
                    })}
                  </span>
                ) : (
                  <span className="text-xs text-slate-400">{t("保存済みステートはありません")}</span>
                )}
                <button type="button" className={btnCls} disabled={!romName} onClick={() => saveState(slot)}>
                  {t("ステートを保存")}
                </button>
                <button type="button" className={btnCls} disabled={!info} onClick={() => loadState(slot)}>
                  {t("ステートを読み込む")}
                </button>
                <button type="button" className={btnCls} disabled={!info} onClick={() => deleteState(slot)}>
                  {t("ステートを削除")}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-black/10 bg-white/70 p-4 text-sm dark:border-white/10 dark:bg-white/5">
        <h2 className="font-semibold">{t("操作方法")}</h2>
        <ul className="mt-2 list-inside list-disc space-y-1 text-slate-600 dark:text-slate-300">
          <li>{t("方向キー：十字キー")}</li>
          <li>{t("Z キー：B ボタン")}</li>
          <li>{t("X キー：A ボタン")}</li>
          <li>{t("Enter：スタート")}</li>
          <li>{t("Shift：セレクト")}</li>
          <li>{t("ゲームパッド対応：接続したゲームパッドでも操作できます")}</li>
          <li>{t("P キー：一時停止／再開、M キー：ミュート切替、F キー：フルスクリーン切替")}</li>
        </ul>
      </section>
    </div>
  );
}
