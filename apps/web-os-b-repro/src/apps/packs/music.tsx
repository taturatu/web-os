import { useEffect, useRef, useState } from "react";
import { BTN, BTN2, H, IN, LBL, ROOT, getAudioCtx, useLocal } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

/** AudioContext を取得し、suspended なら resume する（自動再生制限対策）。 */
function audio(): AudioContext {
  const ctx = getAudioCtx();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/* ---------------- メトロノーム ---------------- */
export function MetronomeApp() {
  const [bpm, setBpm] = useState(100);
  const [playing, setPlaying] = useState(false);
  const [beat, setBeat] = useState(0);
  const [beatsPerBar, setBeatsPerBar] = useState(4);
  const timer = useRef<number | null>(null);
  const stop = () => { if (timer.current) clearInterval(timer.current); timer.current = null; setPlaying(false); };
  const start = () => {
    stop();
    setPlaying(true);
    let b = 0;
    const tick = () => {
      const accent = b % beatsPerBar === 0;
      const ctx = audio();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = accent ? 1560 : 1040;
      g.gain.setValueAtTime(0.25, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.07);
      setBeat(b % beatsPerBar);
      b++;
    };
    tick();
    timer.current = window.setInterval(tick, (60 / bpm) * 1000);
  };
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);
  useEffect(() => { if (playing) start(); }, [bpm, beatsPerBar]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={ROOT}>
      <div className={H}>🎵 メトロノーム</div>
      <div className="text-center">
        <div className="font-mono text-7xl font-bold">{bpm}</div>
        <div className="text-slate-400">BPM</div>
      </div>
      <input type="range" min={30} max={220} value={bpm} onChange={(e) => setBpm(parseInt(e.target.value))} className="w-full" />
      <div className="flex justify-center gap-1">
        {Array.from({ length: beatsPerBar }, (_, i) => (
          <span key={i} className={`h-4 w-4 rounded-full ${playing && beat === i ? "bg-amber-400" : "bg-slate-700"}`} />
        ))}
      </div>
      <div className="flex justify-center gap-2">
        <label className={LBL}>拍子<select className={IN} value={beatsPerBar} onChange={(e) => setBeatsPerBar(parseInt(e.target.value))}>{[2, 3, 4, 6].map((n) => <option key={n} value={n}>{n}/4</option>)}</select></label>
        {playing ? <button className={BTN2} onClick={stop}>⏹ 停止</button> : <button className={BTN} onClick={start}>▶ 再生</button>}
      </div>
    </div>
  );
}

/* ---------------- ピアノ ---------------- */
const NOTES: { name: string; freq: number; black?: boolean }[] = [
  { name: "C", freq: 261.63 }, { name: "C#", freq: 277.18, black: true }, { name: "D", freq: 293.66 },
  { name: "D#", freq: 311.13, black: true }, { name: "E", freq: 329.63 }, { name: "F", freq: 349.23 },
  { name: "F#", freq: 369.99, black: true }, { name: "G", freq: 392.0 }, { name: "G#", freq: 415.3, black: true },
  { name: "A", freq: 440.0 }, { name: "A#", freq: 466.16, black: true }, { name: "B", freq: 493.88 },
  { name: "C", freq: 523.25 }, { name: "C#", freq: 554.37, black: true }, { name: "D", freq: 587.33 },
  { name: "D#", freq: 622.25, black: true }, { name: "E", freq: 659.25 },
];
export function playTone(freq: number, dur = 0.7, type: OscillatorType = "triangle", vol = 0.22) {
  const ctx = audio();
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(vol, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g).connect(ctx.destination);
  o.start();
  o.stop(ctx.currentTime + dur + 0.02);
}
export function PianoApp() {
  const phone = usePhoneLayout();
  const [last, setLast] = useState("");
  // Phone: one octave (C–C, 8 white keys) so each key stays finger-wide
  // (~44px at 390px). PC keeps the full 17-note range.
  const notes = phone ? NOTES.slice(0, 13) : NOTES;
  const whites = notes.filter((n) => !n.black);
  return (
    <div className={ROOT}>
      <div className={H}>🎹 ピアノ</div>
      <div className="relative mx-auto flex h-48 w-full max-w-lg select-none">
        {whites.map((n, i) => (
          <button key={i} onPointerDown={() => { playTone(n.freq); setLast(n.name); }}
            className="relative flex-1 rounded-b border border-slate-400 bg-white text-slate-800 active:bg-sky-200">
            <span className="absolute bottom-1 left-1/2 -translate-x-1/2 text-xs">{n.name}</span>
          </button>
        ))}
        {notes.map((n, i) => {
          if (!n.black) return null;
          const whiteIdx = notes.slice(0, i).filter((x) => !x.black).length;
          return (
            <button key={i} onPointerDown={() => { playTone(n.freq); setLast(n.name); }}
              className={`absolute top-0 z-10 h-28 -translate-x-1/2 rounded-b bg-slate-900 active:bg-slate-600 ${phone ? "w-9" : "w-8"}`}
              style={{ left: `${((whiteIdx + 1) / whites.length) * 100}%` }} />
          );
        })}
      </div>
      <div className="text-center text-sm text-slate-400">最後に弾いた音：{last || "—"}{phone ? "（タップで演奏）" : "（キーボード A〜K でも演奏可）"}</div>
      <KeyListener onNote={setLast} />
    </div>
  );
}
function KeyListener({ onNote }: { onNote: (name: string) => void }) {
  useEffect(() => {
    const map: Record<string, [number, string]> = { a: [261.63, "C"], w: [277.18, "C#"], s: [293.66, "D"], e: [311.13, "D#"], d: [329.63, "E"], f: [349.23, "F"], t: [369.99, "F#"], g: [392.0, "G"], y: [415.3, "G#"], h: [440.0, "A"], u: [466.16, "A#"], j: [493.88, "B"], k: [523.25, "C"] };
    const h = (e: KeyboardEvent) => { const hit = map[e.key.toLowerCase()]; if (hit) { playTone(hit[0]); onNote(hit[1]); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onNote]);
  return null;
}

/* ---------------- ドラムパッド ---------------- */
function drum(kind: string) {
  const ctx = audio();
  const t = ctx.currentTime;
  if (kind === "kick") {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(0.6, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.16);
  } else {
    const len = ctx.sampleRate * (kind === "openhat" ? 0.3 : 0.08);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = kind === "snare" ? "bandpass" : "highpass";
    f.frequency.value = kind === "snare" ? 1800 : 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(kind === "snare" ? 0.4 : 0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (kind === "openhat" ? 0.3 : 0.08));
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t);
  }
}
const PADS = [
  { id: "kick", label: "キック", color: "bg-rose-600" }, { id: "snare", label: "スネア", color: "bg-amber-600" },
  { id: "hihat", label: "ハイハット", color: "bg-sky-600" }, { id: "openhat", label: "オープンハット", color: "bg-violet-600" },
];
export function DrumPadApp() {
  const [seq, setSeq] = useState(false);
  const timer = useRef<number | null>(null);
  const toggleSeq = () => {
    if (seq) { if (timer.current) clearInterval(timer.current); setSeq(false); return; }
    setSeq(true);
    const pattern = ["kick", "hihat", "snare", "hihat"];
    let i = 0;
    timer.current = window.setInterval(() => { drum(pattern[i % 4]); i++; }, 300);
  };
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);
  return (
    <div className={ROOT}>
      <div className={H}>🥁 ドラムパッド</div>
      <div className="grid flex-1 grid-cols-2 gap-2">
        {PADS.map((p) => (
          <button key={p.id} onPointerDown={() => drum(p.id)} className={`${p.color} rounded-xl text-xl font-bold active:scale-95`}>{p.label}</button>
        ))}
      </div>
      <button className={seq ? BTN2 : BTN} onClick={toggleSeq}>{seq ? "⏹ デモビート停止" : "▶ デモビート再生"}</button>
    </div>
  );
}

/* ---------------- チューナー ---------------- */
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export function TunerApp() {
  const [on, setOn] = useState(false);
  const [info, setInfo] = useState("マイクを使って音程を測定します");
  const raf = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const stop = () => {
    if (raf.current) cancelAnimationFrame(raf.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    setOn(false);
  };
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const ctx = audio();
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 2048;
      src.connect(an);
      const buf = new Float32Array(an.fftSize);
      setOn(true);
      const loop = () => {
        an.getFloatTimeDomainData(buf);
        // autocorrelation
        let best = -1, bestCorr = 0;
        for (let lag = 20; lag < 1000; lag++) {
          let corr = 0;
          for (let i = 0; i < 500; i++) corr += buf[i] * buf[i + lag];
          if (corr > bestCorr) { bestCorr = corr; best = lag; }
        }
        if (best > 0 && bestCorr > 50) {
          const freq = ctx.sampleRate / best;
          const midi = Math.round(69 + 12 * Math.log2(freq / 440));
          const name = NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
          const cents = Math.round(100 * (69 + 12 * Math.log2(freq / 440) - midi));
          setInfo(`${name} ／ ${freq.toFixed(1)} Hz ／ ${cents >= 0 ? "+" : ""}${cents} cents`);
        } else setInfo("音を検出中…（楽器を鳴らしてください）");
        raf.current = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      setInfo("マイクが使えませんでした（権限や対応ブラウザを確認してください）");
    }
  };
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); streamRef.current?.getTracks().forEach((t) => t.stop()); }, []);
  return (
    <div className={ROOT}>
      <div className={H}>🎻 チューナー</div>
      <div className="py-8 text-center font-mono text-2xl">{info}</div>
      {on ? <button className={BTN2} onClick={stop}>停止</button> : <button className={BTN} onClick={start}>🎤 測定開始</button>}
    </div>
  );
}

/* ---------------- 音感トレーニング ---------------- */
export function PitchTrainingApp() {
  const [q, setQ] = useState<number | null>(null);
  const [score, setScore] = useLocal("webos.pitch.score", 0);
  const [total, setTotal] = useLocal("webos.pitch.total", 0);
  const [msg, setMsg] = useState("");
  const next = () => {
    const i = Math.floor(Math.random() * 12);
    setQ(i);
    playTone(NOTES[i].freq, 1.0);
    setMsg("どの音でしょう？");
  };
  const answer = (i: number) => {
    if (q === null) return;
    setTotal((t) => t + 1);
    if (i === q) { setScore((s) => s + 1); setMsg("⭕ 正解！"); }
    else setMsg(`❌ 正解は ${NOTES[q].name} でした`);
    setQ(null);
  };
  return (
    <div className={ROOT}>
      <div className={H}>👂 音感トレーニング</div>
      <div className="text-sm text-slate-400">スコア {score} / {total}</div>
      <div className="flex gap-2">
        <button className={BTN} onClick={next}>▶ 問題を出す（音が鳴ります）</button>
        {q !== null && <button className={BTN2} onClick={() => playTone(NOTES[q].freq, 1.0)}>もう一度聴く</button>}
      </div>
      <div className="text-lg">{msg}</div>
      <div className="grid grid-cols-4 gap-2">
        {NOTES.slice(0, 12).map((n, i) => (
          <button key={i} className={BTN2} disabled={q === null} onClick={() => answer(i)}>{n.name}</button>
        ))}
      </div>
    </div>
  );
}

/* ---------------- 環境音 ---------------- */
export function AmbientApp() {
  const [active, setActive] = useState<Record<string, number>>({});
  const nodes = useRef<Record<string, { src: AudioBufferSourceNode; gain: GainNode }>>({});
  const toggle = (kind: string, vol: number) => {
    const ctx = audio();
    if (nodes.current[kind]) {
      nodes.current[kind].src.stop();
      delete nodes.current[kind];
      setActive((p) => { const n = { ...p }; delete n[kind]; return n; });
      return;
    }
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === "brown" || kind === "waves") { last = (last + 0.02 * white) / 1.02; d[i] = last * 3.5; }
      else if (kind === "pink") { last = last * 0.94 + white * 0.06; d[i] = (white * 0.3 + last * 2.2) * 0.7; }
      else d[i] = white;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = kind === "rain" ? "lowpass" : kind === "waves" ? "lowpass" : "bandpass";
    f.frequency.value = kind === "rain" ? 1200 : kind === "waves" ? 500 : 3000;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(ctx.destination);
    src.start();
    nodes.current[kind] = { src, gain: g };
    setActive((p) => ({ ...p, [kind]: vol }));
  };
  useEffect(() => () => { Object.values(nodes.current).forEach((n) => { try { n.src.stop(); } catch { /* noop */ } }); }, []);
  const SOUNDS = [
    { id: "rain", label: "🌧️ 雨", vol: 0.25 }, { id: "waves", label: "🌊 波", vol: 0.5 },
    { id: "pink", label: "🎧 集中ノイズ", vol: 0.18 }, { id: "brown", label: "🔥 焚き火風（低音）", vol: 0.5 },
  ];
  return (
    <div className={ROOT}>
      <div className={H}>🎶 環境音ジェネレータ</div>
      <p className="text-sm text-slate-400">音はその場で合成しています。同時に鳴らしてミックスできます。</p>
      <div className="grid grid-cols-2 gap-2">
        {SOUNDS.map((s) => (
          <button key={s.id} onClick={() => toggle(s.id, s.vol)}
            className={`rounded-xl p-5 text-lg ${active[s.id] ? "bg-sky-600" : "bg-slate-700"}`}>
            {s.label} {active[s.id] ? "（再生中）" : ""}
          </button>
        ))}
      </div>
    </div>
  );
}
