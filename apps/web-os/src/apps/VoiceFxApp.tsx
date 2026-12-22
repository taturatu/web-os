import { useCallback, useEffect, useRef, useState } from "react";
import { NamedIcon } from "../components/AppIcon";

import { t } from "../lib/i18n";
import "./i18n/VoiceFxApp";
import { I18nText } from "../components/I18nText";

/**
 * Voice changer & sound-effect pads — Wave 5 (2026-12-13).
 *
 * Loads a voice from the microphone (recorded first, then effected) or
 * from an audio file, and plays it back through a Web Audio effect
 * chain: pitch shift approximated with playbackRate resampling, robot
 * voice via ring modulation, echo via a feedback DelayNode and a
 * reverb-style ConvolverNode fed with a generated impulse response.
 * The effected result can be rendered offline to WAV or recorded in
 * real time to WebM. The pad grid plays fully synthesized built-in
 * sound effects (no external files) and can also be assigned the
 * user's own in-session recordings. Without microphone permission the
 * app keeps working with file input and says why.
 */

type FxSettings = {
  /** Semitones, -12..+12. Applied as playbackRate = 2^(n/12). */
  pitch: number;
  robot: boolean;
  echo: boolean;
  reverb: boolean;
  tremolo: boolean;
  volume: number;
};

type Recording = { id: string; name: string; url: string };

type PadDef = { id: string; label: string };

const PADS: PadDef[] = [
  { id: "applause", label: "👏" },
  { id: "drumroll", label: "drum" },
  { id: "fanfare", label: "🎺" },
  { id: "bubu", label: "x" },
  { id: "pinpon", label: "circle" },
  { id: "whistle", label: "music" },
  { id: "cymbal", label: "sparkles" },
  { id: "don", label: "volume-2" },
];

const PAD_NAMES: Record<string, string> = {
  applause: "拍手",
  drumroll: "ドラムロール",
  fanfare: "ジャジャーン",
  bubu: "ブブー",
  pinpon: "ピンポン",
  whistle: "ホイッスル",
  cymbal: "シンバル",
  don: "ドン",
};

const LS_FX = "webos.voicefx.settings.v1";
const LS_PADS = "webos.voicefx.pads.v1";

let uidCounter = 0;
function uid(): string {
  uidCounter += 1;
  return `${Date.now().toString(36)}-${uidCounter}`;
}

function loadFx(): FxSettings {
  try {
    const raw = localStorage.getItem(LS_FX);
    if (raw) {
      const p = JSON.parse(raw) as Partial<FxSettings>;
      return {
        pitch: typeof p.pitch === "number" ? Math.min(12, Math.max(-12, p.pitch)) : 0,
        robot: !!p.robot,
        echo: !!p.echo,
        reverb: !!p.reverb,
        tremolo: !!p.tremolo,
        volume: typeof p.volume === "number" ? Math.min(1, Math.max(0, p.volume)) : 0.9,
      };
    }
  } catch {
    /* fall through to defaults */
  }
  return { pitch: 0, robot: false, echo: false, reverb: false, tremolo: false, volume: 0.9 };
}

/** Pad assignment: "builtin:<id>" or "custom:<recording name>". */
function loadPads(): Record<string, string> {
  const defaults: Record<string, string> = {};
  for (const p of PADS) defaults[p.id] = `builtin:${p.id}`;
  try {
    const raw = localStorage.getItem(LS_PADS);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, string>;
      for (const p of PADS) {
        if (typeof parsed[p.id] === "string") defaults[p.id] = parsed[p.id];
      }
    }
  } catch {
    /* defaults */
  }
  return defaults;
}

function makeImpulse(ctx: BaseAudioContext, seconds: number, decay: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
  }
  return buf;
}

/**
 * Build the effect chain (robot ring-mod -> echo -> reverb -> master)
 * on any BaseAudioContext so the same graph works for live playback
 * and for OfflineAudioContext WAV rendering.
 */
function buildChain(ctx: BaseAudioContext, fx: FxSettings): { input: AudioNode; output: GainNode } {
  const input = ctx.createGain();
  let head: AudioNode = input;

  if (fx.tremolo) {
    // Tremolo: an LFO wobbling the gain (depth 0.3 around 0.7 at 6 Hz).
    const trem = ctx.createGain();
    trem.gain.value = 0.7;
    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 6;
    const depth = ctx.createGain();
    depth.gain.value = 0.3;
    lfo.connect(depth);
    depth.connect(trem.gain);
    head.connect(trem);
    lfo.start(0);
    head = trem;
  }

  if (fx.robot) {
    const modGain = ctx.createGain();
    modGain.gain.value = 0;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = 28;
    const oscGain = ctx.createGain();
    oscGain.gain.value = 1;
    osc.connect(oscGain);
    oscGain.connect(modGain.gain);
    head.connect(modGain);
    osc.start(0);
    head = modGain;
  }

  const dry = ctx.createGain();
  dry.gain.value = 1;
  head.connect(dry);
  let tail: AudioNode = dry;

  if (fx.echo) {
    const mix = ctx.createGain();
    dry.connect(mix);
    const delay = ctx.createDelay(2);
    delay.delayTime.value = 0.27;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.35;
    const wet = ctx.createGain();
    wet.gain.value = 0.4;
    head.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(mix);
    tail = mix;
  }

  const output = ctx.createGain();
  output.gain.value = fx.volume;
  if (fx.reverb) {
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    const conv = ctx.createConvolver();
    conv.buffer = makeImpulse(ctx, 1.8, 2.4);
    tail.connect(output);
    tail.connect(conv);
    conv.connect(wet);
    wet.connect(output);
  } else {
    tail.connect(output);
  }
  return { input, output };
}

function encodeWav(buffer: AudioBuffer): Blob {
  const numCh = Math.min(2, buffer.numberOfChannels);
  const rate = buffer.sampleRate;
  const frames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numCh * bytesPerSample;
  const dataSize = frames * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numCh; ch++) channels.push(buffer.getChannelData(ch));
  let off = 44;
  for (let i = 0; i < frames; i++) {
    for (let ch = 0; ch < numCh; ch++) {
      const s = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([ab], { type: "audio/wav" });
}

/* ---------- Built-in synthesized sound effects (no external files) ---------- */

function noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

function playBuiltin(ctx: AudioContext, dest: AudioNode, id: string) {
  const now = ctx.currentTime;
  const noise = noiseBuffer(ctx, 2);
  const burst = (at: number, dur: number, freq: number, gainVal: number, type: BiquadFilterType = "bandpass") => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gainVal, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(at);
    src.stop(at + dur + 0.05);
  };
  const tone = (
    at: number,
    dur: number,
    freqFrom: number,
    freqTo: number,
    type: OscillatorType,
    gainVal: number,
  ) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqFrom, at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqTo), at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  };

  switch (id) {
    case "applause":
      for (let i = 0; i < 26; i++) {
        burst(now + Math.random() * 1.1, 0.09 + Math.random() * 0.06, 900 + Math.random() * 900, 0.25);
      }
      break;
    case "drumroll": {
      for (let i = 0; i < 22; i++) burst(now + i * 0.055, 0.05, 500, 0.32, "lowpass");
      burst(now + 1.25, 0.35, 300, 0.5, "lowpass");
      tone(now + 1.25, 0.35, 140, 60, "sine", 0.5);
      break;
    }
    case "fanfare": {
      const chord = [261.6, 329.6, 392, 523.3];
      for (const at of [now, now + 0.16]) {
        for (const f of chord) tone(at, 0.14, f, f, "sawtooth", 0.12);
      }
      for (const f of chord) tone(now + 0.34, 0.8, f, f, "sawtooth", 0.12);
      break;
    }
    case "bubu":
      tone(now, 0.22, 150, 120, "square", 0.25);
      tone(now + 0.28, 0.4, 140, 100, "square", 0.25);
      break;
    case "pinpon":
      tone(now, 0.35, 880, 880, "sine", 0.4);
      tone(now + 0.22, 0.6, 1174.7, 1174.7, "sine", 0.4);
      break;
    case "whistle":
      tone(now, 0.5, 1800, 2600, "sine", 0.3);
      tone(now + 0.5, 0.4, 2600, 2000, "sine", 0.3);
      break;
    case "cymbal":
      burst(now, 1.3, 6000, 0.4, "highpass");
      break;
    case "don":
      tone(now, 0.5, 130, 45, "sine", 0.7);
      burst(now, 0.12, 400, 0.3, "lowpass");
      break;
    default:
      break;
  }
}

/* ---------------------------------- App ---------------------------------- */

export default function VoiceFxApp() {
  const [fx, setFx] = useState<FxSettings>(loadFx);
  const [pads, setPads] = useState<Record<string, string>>(loadPads);
  const [sourceName, setSourceName] = useState<string | null>(null);
  const [sourceDuration, setSourceDuration] = useState(0);
  const [micRecording, setMicRecording] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [exportUrl, setExportUrl] = useState<{ url: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const bufferRef = useRef<AudioBuffer | null>(null);
  const currentSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const padBlobsRef = useRef<Record<string, Blob>>({});
  const micRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const micSupported = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

  useEffect(() => {
    try {
      localStorage.setItem(LS_FX, JSON.stringify(fx));
    } catch {
      /* ignore */
    }
  }, [fx]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_PADS, JSON.stringify(pads));
    } catch {
      /* ignore */
    }
  }, [pads]);

  useEffect(() => {
    return () => {
      recordings.forEach((r) => URL.revokeObjectURL(r.url));
      micStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ensureCtx = useCallback((): AudioContext | null => {
    try {
      if (!ctxRef.current) {
        const AC: typeof AudioContext | undefined = window.AudioContext;
        if (!AC) return null;
        ctxRef.current = new AC();
      }
      if (ctxRef.current.state === "suspended") void ctxRef.current.resume();
      return ctxRef.current;
    } catch {
      return null;
    }
  }, []);

  const setSourceBuffer = (buf: AudioBuffer, name: string) => {
    bufferRef.current = buf;
    setSourceName(name);
    setSourceDuration(buf.duration);
    setExportUrl(null);
  };

  const loadFile = async (file: File | null) => {
    if (!file) return;
    setError(null);
    const ctx = ensureCtx();
    if (!ctx) {
      setError(t("この環境では音声を処理できません（Web Audio 非対応）"));
      return;
    }
    try {
      const buf = await ctx.decodeAudioData(await file.arrayBuffer());
      setSourceBuffer(buf, file.name);
    } catch {
      setError(t("音声ファイルを読み込めませんでした（対応していない形式の可能性があります）"));
    }
  };

  const toggleMicRecord = async () => {
    if (micRecording) {
      micRecorderRef.current?.stop();
      return;
    }
    setMicError(null);
    setError(null);
    if (!micSupported) {
      setMicError(t("この環境ではマイクが使えません（getUserMedia 非対応）。音声ファイルの読み込みは使えます。"));
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setMicError(t("マイクの許可が得られませんでした。音声ファイルの読み込みは使えます。"));
      return;
    }
    micStreamRef.current = stream;
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = async () => {
      stream.getTracks().forEach((tr) => tr.stop());
      micStreamRef.current = null;
      setMicRecording(false);
      const ctx = ensureCtx();
      if (!ctx) return;
      try {
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
        const name = `${t("マイク録音")} ${recordings.length + 1}`;
        setSourceBuffer(buf, name);
        setRecordings((prev) => [...prev, { id: uid(), name, url: URL.createObjectURL(blob) }]);
        // Keep the raw blob accessible for pad assignment via its URL;
        // decode a pad copy lazily from the same object URL on play.
        padBlobsRef.current[name] = blob;
      } catch {
        setError(t("録音データを読み込めませんでした"));
      }
    };
    micRecorderRef.current = rec;
    rec.start(200);
    setMicRecording(true);
  };

  const stopPlayback = () => {
    try {
      currentSrcRef.current?.stop();
    } catch {
      /* already stopped */
    }
    currentSrcRef.current = null;
    setPlaying(false);
  };

  /** Play the current source buffer through the effect chain. When
   *  recordDest is given, the effected output is also captured there. */
  const playSource = useCallback(
    (recordDest?: MediaStreamAudioDestinationNode, onEnded?: () => void) => {
      const ctx = ensureCtx();
      const buf = bufferRef.current;
      if (!ctx || !buf) return false;
      stopPlayback();
      const chain = buildChain(ctx, fx);
      chain.output.connect(ctx.destination);
      if (recordDest) chain.output.connect(recordDest);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = Math.pow(2, fx.pitch / 12);
      src.connect(chain.input);
      src.onended = () => {
        setPlaying(false);
        onEnded?.();
      };
      currentSrcRef.current = src;
      src.start(0);
      setPlaying(true);
      return true;
    },
    [ensureCtx, fx],
  );

  const exportWav = async () => {
    const buf = bufferRef.current;
    if (!buf) return;
    setBusy(true);
    setError(null);
    try {
      const rate = Math.pow(2, fx.pitch / 12);
      const len = Math.ceil((buf.duration / rate) * buf.sampleRate) + buf.sampleRate;
      const offline = new OfflineAudioContext(2, len, buf.sampleRate);
      const chain = buildChain(offline, fx);
      chain.output.connect(offline.destination);
      const src = offline.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      src.connect(chain.input);
      src.start(0);
      const rendered = await offline.startRendering();
      const blob = encodeWav(rendered);
      setExportUrl({ url: URL.createObjectURL(blob), name: "webos-voice.wav" });
    } catch {
      setError(t("WAVの書き出しに失敗しました"));
    }
    setBusy(false);
  };

  const exportWebm = () => {
    const ctx = ensureCtx();
    if (!ctx || !bufferRef.current) return;
    if (typeof MediaRecorder === "undefined") {
      setError(t("このブラウザは MediaRecorder に対応していないため WebM で保存できません"));
      return;
    }
    setError(null);
    const dest = ctx.createMediaStreamDestination();
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(dest.stream);
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
      if (blob.size > 0) setExportUrl({ url: URL.createObjectURL(blob), name: "webos-voice.webm" });
    };
    rec.start(200);
    const ok = playSource(dest, () => {
      try {
        rec.stop();
      } catch {
        /* already stopped */
      }
    });
    if (!ok) {
      try {
        rec.stop();
      } catch {
        /* ignore */
      }
    }
  };

  const playPad = async (padId: string) => {
    const ctx = ensureCtx();
    if (!ctx) {
      setError(t("この環境では音声を処理できません（Web Audio 非対応）"));
      return;
    }
    const assign = pads[padId] ?? `builtin:${padId}`;
    if (assign.startsWith("custom:")) {
      const name = assign.slice("custom:".length);
      const blob = padBlobsRef.current[name];
      if (blob) {
        try {
          const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(ctx.destination);
          src.start(0);
          return;
        } catch {
          /* fall through to the built-in sound */
        }
      } else {
        setError(t("割り当てた録音はこのセッションに無いため、内蔵音で代用しました（録音データは保存されません）"));
      }
    }
    playBuiltin(ctx, ctx.destination, padId);
  };

  /** Remove one in-session recording: revoke its object URL, drop the
   *  pad blob and reset any pad that was assigned to it back to built-in. */
  const deleteRecording = (rec: Recording) => {
    URL.revokeObjectURL(rec.url);
    delete padBlobsRef.current[rec.name];
    setRecordings((prev) => prev.filter((r) => r.id !== rec.id));
    setPads((prev) => {
      const next = { ...prev };
      for (const padId of Object.keys(next)) {
        if (next[padId] === `custom:${rec.name}`) next[padId] = `builtin:${padId}`;
      }
      return next;
    });
  };

  /** Load a stored recording back as the effect input source. */
  const useRecordingAsSource = async (rec: Recording) => {
    const blob = padBlobsRef.current[rec.name];
    const ctx = ensureCtx();
    if (!blob || !ctx) {
      setError(t("録音データを読み込めませんでした"));
      return;
    }
    setError(null);
    try {
      const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
      setSourceBuffer(buf, rec.name);
    } catch {
      setError(t("録音データを読み込めませんでした"));
    }
  };

  const applyPreset = (name: string) => {
    switch (name) {
      case "helium":
        setFx((p) => ({ ...p, pitch: 7, robot: false }));
        break;
      case "low":
        setFx((p) => ({ ...p, pitch: -7, robot: false }));
        break;
      case "robot":
        setFx((p) => ({ ...p, pitch: -2, robot: true }));
        break;
      case "echo":
        setFx((p) => ({ ...p, echo: true }));
        break;
      case "reverb":
        setFx((p) => ({ ...p, reverb: true }));
        break;
      case "tremolo":
        setFx((p) => ({ ...p, tremolo: true }));
        break;
      default:
        setFx((p) => ({ ...p, pitch: 0, robot: false, echo: false, reverb: false, tremolo: false }));
        break;
    }
  };

  const btnCls =
    "rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40";
  const subBtnCls =
    "rounded-lg border border-slate-300 px-2.5 py-1 text-sm hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-600 dark:hover:bg-white/10";
  const cardCls = "rounded-xl border border-black/10 bg-white/70 p-3 dark:border-white/10 dark:bg-white/5";

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto bg-slate-50 p-4 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <header>
        <h1 className="text-lg font-bold">{<I18nText jp={"ボイスチェンジャー＆効果音"} />}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t("声や音声ファイルにエフェクトをかけて再生・保存できます。効果音はすべて合成音で、外部ファイルは使いません。")}
        </p>
      </header>

      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
          {error}
        </div>
      )}
      {!micSupported && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          {t("この環境ではマイクが使えません（getUserMedia 非対応）。音声ファイルの読み込みは使えます。")}
        </div>
      )}
      {micError && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          {micError}
        </div>
      )}

      <section className={cardCls}>
        <h2 className="mb-2 font-semibold">{t("声の入力")}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={micRecording ? "rounded-lg bg-red-500 px-3 py-1.5 text-sm font-medium text-white" : btnCls} onClick={() => void toggleMicRecord()}>
            {micRecording ? t("録音を止める") : t("マイクで録音")}
          </button>
          <button type="button" className={subBtnCls} onClick={() => fileRef.current?.click()}>
            {t("音声ファイルを開く")}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              void loadFile(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
          {sourceName && (
            <span className="text-sm text-slate-500 dark:text-slate-400">
              {sourceName} ({sourceDuration.toFixed(1)} {t("秒")})
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {t("マイクの声は一度録音してからエフェクトをかけます。ピッチ変更は再生速度を変える方式の近似です。")}
        </p>
      </section>

      <section className={cardCls}>
        <h2 className="mb-2 font-semibold">{t("エフェクト")}</h2>
        <div className="mb-3 flex flex-wrap gap-2">
          <button type="button" className={subBtnCls} onClick={() => applyPreset("none")}>{t("そのまま")}</button>
          <button type="button" className={subBtnCls} onClick={() => applyPreset("helium")}>{t("ヘリウム声")}</button>
          <button type="button" className={subBtnCls} onClick={() => applyPreset("low")}>{t("低音声")}</button>
          <button type="button" className={subBtnCls} onClick={() => applyPreset("robot")}>{t("ロボット声")}</button>
          <button type="button" className={subBtnCls} onClick={() => applyPreset("echo")}>{t("エコー")}</button>
          <button type="button" className={subBtnCls} onClick={() => applyPreset("reverb")}>{t("リバーブ")}</button>
          <button type="button" className={subBtnCls} onClick={() => applyPreset("tremolo")}>{t("トレモロ")}</button>
        </div>
        <div className="flex flex-col gap-2 text-sm">
          <label className="flex flex-wrap items-center gap-2">
            {t("ピッチ（半音）")}
            <input
              type="range"
              min={-12}
              max={12}
              step={1}
              value={fx.pitch}
              onChange={(e) => setFx((p) => ({ ...p, pitch: Number(e.target.value) }))}
              className="flex-1"
            />
            <span className="w-8 text-right">{fx.pitch}</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={fx.robot} onChange={(e) => setFx((p) => ({ ...p, robot: e.target.checked }))} />
            {t("ロボット声（リング変調）")}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={fx.echo} onChange={(e) => setFx((p) => ({ ...p, echo: e.target.checked }))} />
            {t("エコー")}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={fx.reverb} onChange={(e) => setFx((p) => ({ ...p, reverb: e.target.checked }))} />
            {t("リバーブ")}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={fx.tremolo} onChange={(e) => setFx((p) => ({ ...p, tremolo: e.target.checked }))} />
            {t("トレモロ（音量の揺れ）")}
          </label>
          <label className="flex flex-wrap items-center gap-2">
            {t("音量")}
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={fx.volume}
              onChange={(e) => setFx((p) => ({ ...p, volume: Number(e.target.value) }))}
              className="flex-1"
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" className={btnCls} disabled={!sourceName || playing} onClick={() => playSource()}>
            {t("エフェクト付きで再生")}
          </button>
          <button type="button" className={subBtnCls} disabled={!playing} onClick={stopPlayback}>
            {t("停止")}
          </button>
          <button type="button" className={subBtnCls} disabled={!sourceName || busy} onClick={() => void exportWav()}>
            {t("WAVで保存")}
          </button>
          <button type="button" className={subBtnCls} disabled={!sourceName || playing} onClick={exportWebm}>
            {t("WebMで保存（再生しながら録音）")}
          </button>
          {exportUrl && (
            <a href={exportUrl.url} download={exportUrl.name} className={btnCls}>
              {t("書き出した音声をダウンロード")}
            </a>
          )}
        </div>
      </section>

      <section className={cardCls}>
        <h2 className="mb-1 font-semibold">{t("効果音ポン出し")}</h2>
        <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
          {t("ボタンを押すとすぐ鳴ります。各パッドには自分の録音も割り当てられます（録音データはこのセッション内だけ保持されます）。")}
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PADS.map((pad) => {
            const assign = pads[pad.id] ?? `builtin:${pad.id}`;
            const isCustom = assign.startsWith("custom:");
            return (
              <div key={pad.id} className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => void playPad(pad.id)}
                  className="flex flex-col items-center gap-1 rounded-xl border border-slate-300 bg-white px-2 py-3 text-2xl shadow-sm hover:bg-slate-100 active:scale-95 dark:border-slate-600 dark:bg-white/5 dark:hover:bg-white/10"
                >
                  <NamedIcon name={pad.label} size={22} />
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {isCustom ? assign.slice("custom:".length) : t(PAD_NAMES[pad.id])}
                  </span>
                </button>
                <select
                  value={assign}
                  onChange={(e) => setPads((prev) => ({ ...prev, [pad.id]: e.target.value }))}
                  className="w-full rounded border border-slate-300 bg-white px-1 py-0.5 text-xs dark:border-slate-600 dark:bg-slate-800"
                >
                  <option value={`builtin:${pad.id}`}>{t("内蔵音")}: {t(PAD_NAMES[pad.id])}</option>
                  {recordings.map((r) => (
                    <option key={r.id} value={`custom:${r.name}`}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
        {recordings.length > 0 && (
          <div className="mt-3 flex flex-col gap-1 border-t border-slate-200 pt-2 dark:border-slate-700">
            <span className="text-sm font-medium">{t("自分の録音")}</span>
            {recordings.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span>{r.name}</span>
                <audio src={r.url} controls className="h-8" />
                <button type="button" className={subBtnCls} onClick={() => void useRecordingAsSource(r)}>
                  {t("入力にする")}
                </button>
                <a href={r.url} download={`${r.name}.webm`} className={subBtnCls}>
                  {t("ダウンロード")}
                </a>
                <button type="button" className={subBtnCls} onClick={() => deleteRecording(r)}>
                  {t("削除")}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
