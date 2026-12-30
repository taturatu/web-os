import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, getAudioCtx, useLocal, AppHeader, Tabs, Switch, SEL } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

import { t } from "../../lib/i18n";
import "../i18n/pack-music";
import { I18nText } from "../../components/I18nText";
/** AudioContext を取得し、suspended なら resume する（自動再生制限対策）。 */
function audio(): AudioContext {
  const ctx = getAudioCtx();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}
/* ---------- B05 共通部品 ---------- */
function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3">
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-0.5 text-lg font-bold leading-tight">{value}</div>
      {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
    </div>
  );
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
      <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">{title}</div>
      {children}
    </div>
  );
}

/* ---------------- メトロノーム ----------------
 * B05: テンポ名、±ボタン、拍子2〜8、サブディビジョン、カウントイン、
 * 練習タイマー、自動加速、フラッシュ、音量、アクセント、振動を追加。 */
const TEMPO_NAMES: [number, string][] = [
  [40, "Largo"], [60, "Larghetto"], [66, "Adagio"], [76, "Andante"], [108, "Moderato"], [120, "Allegro"], [168, "Presto"],
];
function tempoName(bpm: number): string {
  let name = "Grave";
  for (const [limit, n] of TEMPO_NAMES) if (bpm >= limit) name = n;
  return name;
}
export function MetronomeApp() {
  const [bpm, setBpm] = useLocal("webos.metronome.bpm", 100);
  const [beatsPerBar, setBeatsPerBar] = useLocal("webos.metronome.beats", 4);
  const [subdiv, setSubdiv] = useLocal("webos.metronome.subdiv.v1", 1);
  const [accentMode, setAccentMode] = useLocal<"first" | "all" | "none">("webos.metronome.accent.v1", "first");
  const [volume, setVolume] = useLocal("webos.metronome.vol.v1", 0.25);
  const [flash, setFlash] = useLocal("webos.metronome.flash.v1", true);
  const [vibrate, setVibrate] = useLocal("webos.metronome.vib.v1", false);
  const [countIn, setCountIn] = useLocal("webos.metronome.countin.v1", false);
  const [timerMin, setTimerMin] = useLocal("webos.metronome.timer.v1", 0);
  const [accel, setAccel] = useLocal("webos.metronome.accel.v1", 0);
  const [metroPresets, setMetroPresets] = useLocal<{ name: string; bpm: number; beats: number; subdiv: number }[]>("webos.metronome.presets.v1", []);
  const [metroPresetName, setMetroPresetName] = useState("");
  const [playing, setPlaying] = useState(false);
  const [beat, setBeat] = useState(0);
  const [flashOn, setFlashOn] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const tapRef = useRef<number[]>([]);
  const cfg = useRef({ bpm, beatsPerBar, subdiv, accentMode, volume, countIn, timerMin, accel, flash, vibrate });
  cfg.current = { bpm, beatsPerBar, subdiv, accentMode, volume, countIn, timerMin, accel, flash, vibrate };
  const stepRef = useRef(0);
  const startAtRef = useRef(0);
  const lastAccelRef = useRef(-1);

  const tapTempo = () => {
    const now = performance.now();
    const taps = [...tapRef.current.filter((x) => now - x < 2500), now];
    tapRef.current = taps;
    if (taps.length >= 2) {
      const avg = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
      setBpm(Math.max(30, Math.min(240, Math.round(60000 / avg))));
    }
  };
  const stop = () => { setPlaying(false); setFlashOn(false); };
  const start = () => {
    stepRef.current = 0;
    lastAccelRef.current = -1;
    startAtRef.current = Date.now();
    setElapsed(0);
    setPlaying(true);
  };
  // スケジューラ：BPM/細分化が変わったら間隔を張り直す
  useEffect(() => {
    if (!playing) return;
    const tick = () => {
      const c = cfg.current;
      const step = stepRef.current;
      const beatIndex = Math.floor(step / c.subdiv);
      const beatInBar = beatIndex % c.beatsPerBar;
      const bar = Math.floor(beatIndex / c.beatsPerBar);
      const inCountIn = c.countIn && bar === 0;
      const isBeat = step % c.subdiv === 0;
      const ctx = audio();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      if (isBeat) {
        const accent = c.accentMode === "all" || (c.accentMode === "first" && beatInBar === 0);
        o.frequency.value = accent || inCountIn ? 1560 : 1040;
        g.gain.setValueAtTime(c.volume, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
        setBeat(beatInBar);
        if (c.flash) { setFlashOn(true); window.setTimeout(() => setFlashOn(false), 90); }
        if (c.vibrate && !inCountIn) { try { navigator.vibrate?.(15); } catch { /* unsupported */ } }
        if (c.accel > 0 && !inCountIn && beatIndex > 0 && beatIndex % (c.beatsPerBar * 4) === 0 && lastAccelRef.current !== beatIndex) {
          lastAccelRef.current = beatIndex;
          setBpm((b) => Math.min(240, b + c.accel));
        }
      } else {
        o.frequency.value = 780;
        g.gain.setValueAtTime(c.volume * 0.5, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.04);
      }
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.07);
      stepRef.current = step + 1;
      if (c.timerMin > 0 && Date.now() - startAtRef.current >= c.timerMin * 60000) setPlaying(false);
    };
    tick();
    const iv = window.setInterval(tick, (60 / bpm / subdiv) * 1000);
    const elIv = window.setInterval(() => setElapsed(Math.floor((Date.now() - startAtRef.current) / 1000)), 500);
    return () => { window.clearInterval(iv); window.clearInterval(elIv); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, bpm, subdiv]);
  return (
    <div className={ROOT}>
      <AppHeader title={t("メトロノーム")} />
      <div className={`rounded-2xl p-4 text-center transition-colors ${flashOn ? "bg-amber-500/40" : "bg-slate-100 dark:bg-slate-800/60"}`}>
        <div className="font-mono text-7xl font-bold">{bpm}</div>
        <div className="text-slate-500 dark:text-slate-400">BPM ・ {tempoName(bpm)}</div>
        <div className="mt-2 flex justify-center gap-1.5">
          {Array.from({ length: beatsPerBar }, (_, i) => (
            <span key={i} className={`h-4 w-4 rounded-full ${playing && beat === i ? "bg-amber-400" : "bg-slate-300 dark:bg-slate-700"}`} />
          ))}
        </div>
        {playing && <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("経過")} {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}{timerMin > 0 ? ` / ${timerMin}${t("分")}` : ""}</div>}
      </div>
      <input type="range" min={30} max={240} value={bpm} onChange={(e) => setBpm(parseInt(e.target.value))} className="w-full" />
      <div className="flex flex-wrap justify-center gap-1">
        {[-5, -1, 1, 5].map((d) => (
          <button key={d} className={BTN2} onClick={() => setBpm((b) => Math.max(30, Math.min(240, b + d)))}>{d > 0 ? `+${d}` : d}</button>
        ))}
        <button className={BTN2} onClick={() => setBpm((b) => Math.max(30, Math.round(b / 2)))}>÷2</button>
        <button className={BTN2} onClick={() => setBpm((b) => Math.min(240, b * 2))}>×2</button>
        <Tabs value={String(bpm)} onChange={(v) => setBpm(Number(v))} items={[60, 72, 96, 120, 144, 180].map((p) => ({ value: String(p), label: String(p) }))} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className={LBL}>{t("拍子")}
          <select className={SEL} value={beatsPerBar} onChange={(e) => setBeatsPerBar(parseInt(e.target.value))}>
            {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}/4</option>)}
          </select></label>
        <label className={LBL}>{t("細分化")}
          <select className={SEL} value={subdiv} onChange={(e) => setSubdiv(parseInt(e.target.value))}>
            <option value={1}>{t("4分音符")}</option><option value={2}>{t("8分音符")}</option><option value={3}>{t("3連符")}</option><option value={4}>{t("16分音符")}</option>
          </select></label>
        <label className={LBL}>{t("アクセント")}
          <select className={SEL} value={accentMode} onChange={(e) => setAccentMode(e.target.value as "first" | "all" | "none")}>
            <option value="first">{t("1拍目のみ")}</option><option value="all">{t("全ての拍")}</option><option value="none">{t("なし")}</option>
          </select></label>
        <label className={LBL}>{t("自動停止")}
          <select className={SEL} value={timerMin} onChange={(e) => setTimerMin(parseInt(e.target.value))}>
            <option value={0}>{t("しない")}</option><option value={1}>1{t("分")}</option><option value={3}>3{t("分")}</option><option value={5}>5{t("分")}</option><option value={10}>10{t("分")}</option>
          </select></label>
        <label className={LBL}>{t("4小節ごとの加速")}
          <select className={SEL} value={accel} onChange={(e) => setAccel(parseInt(e.target.value))}>
            <option value={0}>{t("なし")}</option><option value={1}>+1 BPM</option><option value={2}>+2 BPM</option><option value={5}>+5 BPM</option>
          </select></label>
        <label className={LBL}>{t("音量")}
          <input type="range" min={0} max={60} value={Math.round(volume * 100)} onChange={(e) => setVolume(parseInt(e.target.value) / 100)} /></label>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <input className={IN} value={metroPresetName} onChange={(e) => setMetroPresetName(e.target.value)} placeholder={t("設定の名前（例：練習曲A）")} />
        <button className={BTN2} onClick={() => {
          const name = metroPresetName.trim();
          if (!name) return;
          setMetroPresets((p) => [...p.filter((x) => x.name !== name), { name, bpm, beats: beatsPerBar, subdiv }]);
          setMetroPresetName("");
        }}>{t("今の設定を保存")}</button>
        {metroPresets.map((p) => (
          <span key={p.name} className="flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-900 px-2 py-1 text-sm">
            <button className="rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => { setBpm(p.bpm); setBeatsPerBar(p.beats); setSubdiv(p.subdiv); }}>{p.name}（{p.bpm}）</button>
            <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={t("削除")} onClick={() => setMetroPresets((x) => x.filter((y) => y.name !== p.name))}><LucideGlyph name="x" size={13} /></button>
          </span>
        ))}
      </div>
      <div className="flex flex-wrap justify-center gap-3 text-sm text-slate-600 dark:text-slate-300">
        <label className="flex items-center gap-1"><Switch checked={countIn} onChange={(v) => setCountIn(v)} label={t("カウントイン（1小節）")} />{t("カウントイン（1小節）")}</label>
        <label className="flex items-center gap-1"><Switch checked={flash} onChange={(v) => setFlash(v)} label={t("拍で光る")} />{t("拍で光る")}</label>
        <label className="flex items-center gap-1"><Switch checked={vibrate} onChange={(v) => setVibrate(v)} label={t("振動（対応端末のみ）")} />{t("振動（対応端末のみ）")}</label>
      </div>
      <div className="flex justify-center gap-2">
        {playing ? <button className={BTN2} onClick={stop}>{<I18nText jp={"停止"} />}</button> : <button className={BTN} onClick={start}>{<I18nText jp={"再生"} />}</button>}
        <button className={BTN2} onClick={tapTempo}>{<I18nText jp={"タップテンポ"} />}</button>
      </div>
      <p className="text-center text-xs text-slate-500">{t("タップテンポ：拍に合わせて数回タップすると BPM が合います。BPM と拍子は自動保存されます。")}</p>
    </div>
  );
}

/* ---------------- ピアノ ----------------
 * B05: 録音・再生、音色、音量、サステイン、コード、ドレミ表示、
 * スケールハイライト、デモ曲、履歴コピーを追加。 */
const NOTES: { name: string; freq: number; black?: boolean }[] = [
  { name: "C", freq: 261.63 }, { name: "C#", freq: 277.18, black: true }, { name: "D", freq: 293.66 },
  { name: "D#", freq: 311.13, black: true }, { name: "E", freq: 329.63 }, { name: "F", freq: 349.23 },
  { name: "F#", freq: 369.99, black: true }, { name: "G", freq: 392.0 }, { name: "G#", freq: 415.3, black: true },
  { name: "A", freq: 440.0 }, { name: "A#", freq: 466.16, black: true }, { name: "B", freq: 493.88 },
  { name: "C", freq: 523.25 }, { name: "C#", freq: 554.37, black: true }, { name: "D", freq: 587.33 },
  { name: "D#", freq: 622.25, black: true }, { name: "E", freq: 659.25 },
];
const DOREMI: Record<string, string> = { C: "ド", "C#": "ド#", D: "レ", "D#": "レ#", E: "ミ", F: "ファ", "F#": "ファ#", G: "ソ", "G#": "ソ#", A: "ラ", "A#": "ラ#", B: "シ" };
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
interface RecNote { name: string; freq: number; at: number }
const CHORDS: { name: string; notes: number[] }[] = [
  { name: "C", notes: [261.63, 329.63, 392.0] },
  { name: "Dm", notes: [293.66, 349.23, 440.0] },
  { name: "Em", notes: [329.63, 392.0, 493.88] },
  { name: "F", notes: [349.23, 440.0, 523.25] },
  { name: "G", notes: [392.0, 493.88, 587.33] },
  { name: "Am", notes: [440.0, 523.25, 659.25] },
];
const DEMO: [number, number][] = [
  [261.63, 400], [261.63, 400], [392.0, 400], [392.0, 400], [440.0, 400], [440.0, 400], [392.0, 800],
  [349.23, 400], [349.23, 400], [329.63, 400], [329.63, 400], [293.66, 400], [293.66, 400], [261.63, 800],
];
export function PianoApp() {
  const phone = usePhoneLayout();
  const [last, setLast] = useState("");
  const [octave, setOctave] = useLocal("webos.piano.octave", 0);
  const [timbre, setTimbre] = useLocal<OscillatorType>("webos.piano.timbre.v1", "triangle");
  const [pianoVol, setPianoVol] = useLocal("webos.piano.vol.v1", 0.22);
  const [sustain, setSustain] = useLocal("webos.piano.sustain.v1", 0.7);
  const [doremi, setDoremi] = useLocal("webos.piano.doremi.v1", false);
  const [scaleHl, setScaleHl] = useLocal("webos.piano.scale.v1", false);
  const [history, setHistory] = useState<string[]>([]);
  const [rec, setRec] = useState<RecNote[]>([]);
  const [recording, setRecording] = useState(false);
  const [recMsg, setRecMsg] = useState("");
  const [copied, setCopied] = useState("");
  const recStart = useRef(0);
  const timers = useRef<number[]>([]);
  const dispName = (n: string) => (doremi ? DOREMI[n] ?? n : n);
  const play = (name: string, freq: number) => {
    const f = freq * Math.pow(2, octave);
    playTone(f, sustain, timbre, pianoVol);
    setLast(name);
    setHistory((h) => [...h.slice(-23), name]);
    if (recording) setRec((r) => [...r, { name, freq: f, at: Date.now() - recStart.current }]);
  };
  const playChord = (c: { name: string; notes: number[] }) => {
    c.notes.forEach((f) => playTone(f * Math.pow(2, octave), sustain + 0.3, timbre, pianoVol * 0.8));
    setLast(c.name);
    setHistory((h) => [...h.slice(-23), c.name]);
  };
  const playRec = () => {
    if (rec.length === 0) return;
    rec.forEach((n) => {
      const id = window.setTimeout(() => { playTone(n.freq, sustain, timbre, pianoVol); setLast(n.name); }, n.at);
      timers.current.push(id);
    });
  };
  const playDemo = () => {
    let at = 0;
    DEMO.forEach(([f, d]) => {
      const id = window.setTimeout(() => playTone(f * Math.pow(2, octave), d / 1000 + 0.15, timbre, pianoVol), at);
      timers.current.push(id);
      at += d;
    });
  };
  useEffect(() => () => { timers.current.forEach((id) => window.clearTimeout(id)); }, []);
  const notes = phone ? NOTES.slice(0, 13) : NOTES;
  const whites = notes.filter((n) => !n.black);
  const inScale = (name: string) => ["C", "D", "E", "F", "G", "A", "B"].includes(name);
  return (
    <div className={ROOT}>
      <AppHeader title={t("ピアノ")} />
      <div className="relative mx-auto flex h-48 w-full max-w-lg select-none">
        {whites.map((n, i) => (
          <button key={i} onPointerDown={() => play(n.name, n.freq)}
            className={`relative flex-1 rounded-b border border-slate-400 text-slate-800 active:bg-sky-200 ${scaleHl && inScale(n.name) ? "bg-amber-100" : "bg-white"}`}>
            <span className="absolute bottom-1 left-1/2 -translate-x-1/2 text-xs">{dispName(n.name)}</span>
          </button>
        ))}
        {notes.map((n, i) => {
          if (!n.black) return null;
          const whiteIdx = notes.slice(0, i).filter((x) => !x.black).length;
          return (
            <button key={i} onPointerDown={() => play(n.name, n.freq)}
              className={`absolute top-0 z-10 h-28 -translate-x-1/2 rounded-b bg-slate-100 dark:bg-slate-900 active:bg-slate-600 ${phone ? "w-9" : "w-8"}`}
              style={{ left: `${((whiteIdx + 1) / whites.length) * 100}%` }} />
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
        <span className="text-slate-500 dark:text-slate-400">{t("オクターブ")}</span>
        <button className={BTN2} onClick={() => setOctave((o) => Math.max(-1, o - 1))}>{t("▼ 低く")}</button>
        <span className="w-10 text-center">{octave > 0 ? `+${octave}` : octave}</span>
        <button className={BTN2} onClick={() => setOctave((o) => Math.min(1, o + 1))}>{t("▲ 高く")}</button>
        <label className={LBL}>{t("音色")}
          <select className={SEL} value={timbre} onChange={(e) => setTimbre(e.target.value as OscillatorType)}>
            <option value="triangle">{t("やわらかい")}</option><option value="sine">{t("まるい")}</option><option value="square">{t("しかくい")}</option><option value="sawtooth">{t("するどい")}</option>
          </select></label>
        <label className={LBL}>{t("余韻")}
          <select className={SEL} value={sustain} onChange={(e) => setSustain(parseFloat(e.target.value))}>
            <option value={0.3}>{t("短い")}</option><option value={0.7}>{t("普通")}</option><option value={1.5}>{t("長い")}</option>
          </select></label>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 text-sm text-slate-600 dark:text-slate-300">
        <label className="flex items-center gap-1"><Switch checked={doremi} onChange={(v) => setDoremi(v)} label={t("ドレミ表示")} />{t("ドレミ表示")}</label>
        <label className="flex items-center gap-1"><Switch checked={scaleHl} onChange={(v) => setScaleHl(v)} label={t("ハ長調の音を色付け")} />{t("ハ長調の音を色付け")}</label>
        <label className="flex items-center gap-2">{t("音量")}<input type="range" min={2} max={50} value={Math.round(pianoVol * 100)} onChange={(e) => setPianoVol(parseInt(e.target.value) / 100)} /></label>
      </div>
      <Section title={t("コード（和音）")}>
        <div className="flex flex-wrap gap-2">
          {CHORDS.map((c) => <button key={c.name} className={BTN2} onClick={() => playChord(c)}>{c.name}</button>)}
          <button className={BTN2} onClick={playDemo}>{<I18nText jp={"デモ曲（きらきら星）"} />}</button>
        </div>
      </Section>
      <Section title={t("録音")}>
        <div className="flex flex-wrap items-center gap-2">
          {!recording ? (
            <button className={BTN} onClick={() => { setRec([]); recStart.current = Date.now(); setRecording(true); setRecMsg(t("録音中… 弾いた音を記録しています")); }}>{<I18nText jp={"録音開始"} />}</button>
          ) : (
            <button className={BTN2} onClick={() => { setRecording(false); setRecMsg(t("{n} 音を記録しました", { "n": rec.length })); }}>{<I18nText jp={"録音停止"} />}</button>
          )}
          {!recording && rec.length > 0 && <button className={BTN2} onClick={playRec}>{<I18nText jp={"録音を再生"} />}</button>}
          {!recording && rec.length > 0 && <button className={BTN2} onClick={() => {
            const text = rec.map((n) => n.name).join(" ");
            if (navigator.clipboard) void navigator.clipboard.writeText(text).then(() => setRecMsg(t("コピーしました"))).catch(() => setRecMsg(t("コピーに失敗しました")));
          }}>{<I18nText jp={"コピー"} />}</button>}
          {rec.length > 0 && !recording && <button className={BTN2} onClick={() => { setRec([]); setRecMsg(""); }}>{t("消去")}</button>}
          <span className="text-sm text-slate-500 dark:text-slate-400">{recMsg}</span>
          {!recording && rec.length > 0 && (
            <span className="w-full text-sm text-slate-500 dark:text-slate-400">
              {rec.map((n) => n.name).join(" → ")}（{rec.length} {t("音")} / {((rec[rec.length - 1].at) / 1000).toFixed(1)} {t("秒")}）
            </span>
          )}
        </div>
      </Section>
      <div className="text-center text-sm text-slate-500 dark:text-slate-400">{t("最後に弾いた音：")}{last || "—"}{phone ? t("（タップで演奏）") : t("（キーボード A〜K でも演奏可）")}</div>
      {history.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <span>{t("演奏履歴：")}{history.join(" → ")}</span>
          <button className={BTN2} onClick={() => {
            const text = history.join(" ");
            if (navigator.clipboard) void navigator.clipboard.writeText(text).then(() => setCopied(t("コピーしました"))).catch(() => setCopied(t("コピーに失敗しました")));
          }}>{<I18nText jp={"コピー"} />}</button>
          <button className={BTN2} onClick={() => setHistory([])}>{t("履歴を消す")}</button>
          <button className={BTN2} onClick={() => setHistory((h) => h.slice(0, -1))}>{t("最後の音を消す")}</button>
          {copied && <span className="text-emerald-300">{copied}</span>}
          {(() => {
            const counts = new Map<string, number>();
            history.forEach((n) => counts.set(n, (counts.get(n) ?? 0) + 1));
            const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
            return top.length > 0 ? <span className="w-full text-center">{t("よく弾いた音")}: {top.map(([n, c]) => `${dispName(n)}×${c}`).join("、")}</span> : null;
          })()}
        </div>
      )}
      <KeyListener onNote={setLast} />
    </div>
  );
}
function KeyListener({ onNote }: { onNote: (name: string) => void }) {
  useEffect(() => {
    const map: Record<string, [number, string]> = { a: [261.63, "C"], w: [277.18, "C#"], s: [293.66, "D"], e: [311.13, "D#"], d: [329.63, "E"], f: [349.23, "F"], t: [369.99, "F#"], g: [392.0, "G"], y: [415.3, "G#"], h: [440.0, "A"], u: [466.16, "A#"], j: [493.88, "B"], k: [523.25, "C"] };
    const h = (e: KeyboardEvent) => { if (typeof e.key !== "string") return; const hit = map[e.key.toLowerCase()]; if (hit) { playTone(hit[0]); onNote(hit[1]); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onNote]);
  return null;
}

/* ---------------- ドラムパッド ----------------
 * B05: 8パッド化、16ステップシーケンサー、パターン保存、ランダム生成、
 * スウィング、音量、タップテンポ、キーボード演奏を追加。 */
function drum(kind: string, vol = 1) {
  const ctx = audio();
  const t0 = ctx.currentTime;
  if (kind === "kick" || kind === "tom") {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(kind === "kick" ? 150 : 220, t0);
    o.frequency.exponentialRampToValueAtTime(kind === "kick" ? 40 : 90, t0 + 0.12);
    g.gain.setValueAtTime(0.6 * vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.15);
    o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + 0.16);
    return;
  }
  if (kind === "cowbell") {
    [540, 800].forEach((f) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "square"; o.frequency.value = f;
      g.gain.setValueAtTime(0.12 * vol, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12);
      o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + 0.13);
    });
    return;
  }
  const dur = kind === "openhat" || kind === "cymbal" ? 0.4 : kind === "clap" ? 0.18 : 0.08;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = kind === "snare" || kind === "clap" ? "bandpass" : "highpass";
  f.frequency.value = kind === "snare" ? 1800 : kind === "clap" ? 1200 : 7000;
  const g = ctx.createGain();
  g.gain.setValueAtTime((kind === "snare" ? 0.4 : kind === "clap" ? 0.35 : 0.22) * vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t0);
}
const PADS = [
  { id: "kick", label: t("キック"), color: "bg-rose-600" }, { id: "snare", label: t("スネア"), color: "bg-amber-600" },
  { id: "hihat", label: t("ハイハット"), color: "bg-sky-600" }, { id: "openhat", label: t("オープンハット"), color: "bg-violet-600" },
  { id: "clap", label: t("クラップ"), color: "bg-emerald-600" }, { id: "tom", label: t("タム"), color: "bg-orange-600" },
  { id: "cymbal", label: t("シンバル"), color: "bg-indigo-600" }, { id: "cowbell", label: t("カウベル"), color: "bg-pink-600" },
];
type StepMap = Record<string, boolean[]>;
const emptySteps = (): StepMap => Object.fromEntries(PADS.map((p) => [p.id, Array(16).fill(false)]));
const demoSteps = (): StepMap => {
  const s = emptySteps();
  [0, 4, 8, 12].forEach((i) => { s.kick[i] = true; s.hihat[i] = true; });
  [4, 12].forEach((i) => { s.snare[i] = true; });
  [2, 6, 10, 14].forEach((i) => { s.hihat[i] = true; });
  return s;
};
/* ジャンル別ビルトインパターン（デモ／ランダムとは別枠で追加） */
const GENRE_PATTERNS: { id: string; label: string; build: () => StepMap }[] = [
  {
    id: "rock", label: "ロック",
    build: () => {
      const s = emptySteps();
      [0, 8].forEach((i) => { s.kick[i] = true; });
      [4, 12].forEach((i) => { s.snare[i] = true; });
      [0, 2, 4, 6, 8, 10, 12].forEach((i) => { s.hihat[i] = true; });
      s.openhat[14] = true;
      s.cymbal[0] = true;
      return s;
    },
  },
  {
    id: "funk", label: "ファンク",
    build: () => {
      const s = emptySteps();
      [0, 7, 10].forEach((i) => { s.kick[i] = true; });
      [4, 12].forEach((i) => { s.snare[i] = true; s.clap[i] = true; });
      for (let i = 0; i < 16; i++) s.hihat[i] = true;
      s.openhat[15] = true;
      return s;
    },
  },
  {
    id: "hiphop", label: "ヒップホップ",
    build: () => {
      const s = emptySteps();
      [0, 10].forEach((i) => { s.kick[i] = true; });
      [4, 12].forEach((i) => { s.snare[i] = true; });
      [0, 2, 4, 6, 8, 10, 12, 14].forEach((i) => { s.hihat[i] = true; });
      s.tom[7] = true;
      return s;
    },
  },
];
export function DrumPadApp() {
  const [steps, setSteps] = useLocal<StepMap>("webos.drumpad.steps.v1", demoSteps());
  const [saved, setSaved] = useLocal<{ name: string; steps: StepMap }[]>("webos.drumpad.saved.v1", []);
  const [tempo, setTempo] = useLocal("webos.drumpad.tempo", 120);
  const [vol, setVol] = useLocal("webos.drumpad.vol.v1", 0.9);
  const [swing, setSwing] = useLocal("webos.drumpad.swing.v1", 0);
  const [playing, setPlaying] = useState(false);
  const [curStep, setCurStep] = useState(-1);
  const [saveName, setSaveName] = useState("");
  const [msg, setMsg] = useState("");
  const cfg = useRef({ tempo, swing, vol });
  cfg.current = { tempo, swing, vol };
  const stepsRef = useRef(steps);
  stepsRef.current = steps;
  const timer = useRef<number | null>(null);
  const tapRef = useRef<number[]>([]);

  const stopSeq = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setPlaying(false);
    setCurStep(-1);
  };
  const startSeq = () => {
    stopSeq();
    setPlaying(true);
    let i = 0;
    const stepFn = () => {
      const s = stepsRef.current;
      PADS.forEach((p) => { if (s[p.id]?.[i % 16]) drum(p.id, cfg.current.vol); });
      setCurStep(i % 16);
      const base = 15000 / cfg.current.tempo;
      const delay = i % 2 === 1 ? base * (1 + cfg.current.swing) : base * (1 - cfg.current.swing * 0.5);
      i++;
      timer.current = window.setTimeout(stepFn, Math.max(40, delay));
    };
    stepFn();
  };
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const n = parseInt(e.key);
      if (n >= 1 && n <= 8) drum(PADS[n - 1].id, vol);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [vol]);
  const tapTempo = () => {
    const now = performance.now();
    const taps = [...tapRef.current.filter((x) => now - x < 2500), now];
    tapRef.current = taps;
    if (taps.length >= 2) {
      const avg = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
      setTempo(Math.max(60, Math.min(200, Math.round(60000 / avg))));
    }
  };
  const randomPattern = () => {
    const s = emptySteps();
    for (let i = 0; i < 16; i++) {
      if (i % 4 === 0) s.kick[i] = Math.random() < 0.9;
      if (i === 4 || i === 12) s.snare[i] = true;
      s.hihat[i] = Math.random() < 0.55;
      if (Math.random() < 0.12) s.clap[i] = true;
      if (Math.random() < 0.1) s.tom[i] = true;
      if (i === 0) s.cymbal[i] = Math.random() < 0.5;
    }
    setSteps(s);
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("ドラムパッド")} />
      <div className="grid grid-cols-4 gap-2">
        {PADS.map((p, i) => (
          <button key={p.id} onPointerDown={() => drum(p.id, vol)} className={`${p.color} rounded-xl px-1 py-4 text-sm font-bold active:scale-95`}>
            {p.label}<span className="block text-[10px] opacity-75">{i + 1}</span>
          </button>
        ))}
      </div>
      <Section title={t("ステップシーケンサー")}>
        <div className="flex flex-col gap-1 overflow-x-auto phone-scroll-x">
          {PADS.map((p) => (
            <div key={p.id} className="flex items-center gap-1">
              <span className="w-16 shrink-0 text-xs text-slate-500 dark:text-slate-400">{p.label}</span>
              {(steps[p.id] ?? Array(16).fill(false)).map((on, i) => (
                <button key={i}
                  className={`h-6 w-6 shrink-0 rounded ${on ? p.color : i % 4 === 0 ? "bg-slate-600" : "bg-slate-100 dark:bg-slate-800"} ${playing && curStep === i ? "ring-2 ring-white" : ""} transition active:scale-[0.98]`}
                  onClick={() => setSteps((s) => ({ ...s, [p.id]: (s[p.id] ?? Array(16).fill(false)).map((v, x) => (x === i ? !v : v)) }))} />
              ))}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {playing ? <button className={BTN2} onClick={stopSeq}>{<I18nText jp={"停止"} />}</button> : <button className={BTN} onClick={startSeq}>{<I18nText jp={"再生"} />}</button>}
          <button className={BTN2} onClick={() => setSteps(demoSteps())}>{t("デモパターン")}</button>
          {GENRE_PATTERNS.map((g) => (
            <button key={g.id} className={BTN2} onClick={() => setSteps(g.build())}>{t(g.label)}</button>
          ))}
          <button className={BTN2} onClick={randomPattern}>{<I18nText jp={"ランダム生成"} />}</button>
          <button className={BTN2} onClick={() => setSteps((s) => Object.fromEntries(PADS.map((p) => [p.id, [...(s[p.id] ?? Array(16).fill(false))].reverse()])))}>{t("⇋ 前後反転")}</button>
          <button className={BTN2} onClick={() => setSteps(emptySteps())}>{t("全て消す")}</button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <label className={LBL}>{t("テンポ")} {tempo} BPM
            <input type="range" min={60} max={200} value={tempo} onChange={(e) => setTempo(parseInt(e.target.value))} /></label>
          <label className={LBL}>{t("スウィング")} {Math.round(swing * 100)}%
            <input type="range" min={0} max={50} value={Math.round(swing * 100)} onChange={(e) => setSwing(parseInt(e.target.value) / 100)} /></label>
          <label className={LBL}>{t("音量")} {Math.round(vol * 100)}%
            <input type="range" min={0} max={100} value={Math.round(vol * 100)} onChange={(e) => setVol(parseInt(e.target.value) / 100)} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className={BTN2} onClick={tapTempo}>{<I18nText jp={"タップテンポ"} />}</button>
          <input className={IN} value={saveName} onChange={(e) => setSaveName(e.target.value)} placeholder={t("パターン名")} />
          <button className={BTN2} onClick={() => {
            if (!saveName.trim()) return;
            setSaved((s) => [...s.filter((x) => x.name !== saveName.trim()), { name: saveName.trim(), steps }]);
            setSaveName("");
            setMsg(t("保存しました"));
          }}>{t("パターンを保存")}</button>
          {msg && <span className="text-sm text-emerald-300">{msg}</span>}
        </div>
        {saved.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {saved.map((s) => (
              <span key={s.name} className="flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-900 px-2 py-1 text-sm">
                <button className="rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setSteps(s.steps)}>{s.name}</button>
                <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setSaved((x) => x.filter((y) => y.name !== s.name))}><LucideGlyph name="x" size={13} /></button>
              </span>
            ))}
          </div>
        )}
      </Section>
      <p className="text-xs text-slate-500">{t("キーボードの 1〜8 でもパッドを叩けます。")}</p>
    </div>
  );
}

/* ---------------- チューナー ----------------
 * B05: cents ゲージ、基準ピッチ調整、目標音、ギター弦プリセット、
 * 入力レベル、平滑化＋合致判定、検出履歴、精度モード、検出音の再生を追加。 */
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const GUITAR: { label: string; midi: number }[] = [
  { label: t("6弦 E"), midi: 40 }, { label: t("5弦 A"), midi: 45 }, { label: t("4弦 D"), midi: 50 },
  { label: t("3弦 G"), midi: 55 }, { label: t("2弦 B"), midi: 59 }, { label: t("1弦 E"), midi: 64 },
];
export function TunerApp() {
  const [on, setOn] = useState(false);
  const [refA, setRefA] = useLocal("webos.tuner.refA.v1", 440);
  const [fftSize, setFftSize] = useLocal("webos.tuner.fft.v1", 2048);
  const [targetMidi, setTargetMidi] = useState<number | null>(null);
  const [info, setInfo] = useState(t("マイクを使って音程を測定します"));
  const [cents, setCents] = useState<number | null>(null);
  const [noteName, setNoteName] = useState("");
  const [, setFreq] = useState(0);
  const [level, setLevel] = useState(0);
  const [history, setHistory] = useState<string[]>([]);
  const [histCopied, setHistCopied] = useState("");
  const raf = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const smoothRef = useRef(0);
  const refARef = useRef(refA);
  refARef.current = refA;
  const stop = () => {
    if (raf.current) cancelAnimationFrame(raf.current);
    streamRef.current?.getTracks().forEach((x) => x.stop());
    setOn(false);
    setCents(null);
    setLevel(0);
  };
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const ctx = audio();
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = fftSize;
      src.connect(an);
      const buf = new Float32Array(an.fftSize);
      setOn(true);
      const loop = () => {
        an.getFloatTimeDomainData(buf);
        let rms = 0;
        for (let i = 0; i < buf.length; i += 4) rms += buf[i] * buf[i];
        setLevel(Math.min(1, Math.sqrt(rms / (buf.length / 4)) * 4));
        let best = -1, bestCorr = 0;
        const maxLag = Math.min(1200, Math.floor(an.fftSize / 2));
        for (let lag = 20; lag < maxLag; lag++) {
          let corr = 0;
          for (let i = 0; i < 600; i++) corr += buf[i] * buf[i + lag];
          if (corr > bestCorr) { bestCorr = corr; best = lag; }
        }
        if (best > 0 && bestCorr > 60) {
          const rawFreq = ctx.sampleRate / best;
          smoothRef.current = smoothRef.current ? smoothRef.current * 0.6 + rawFreq * 0.4 : rawFreq;
          const f = smoothRef.current;
          const midiFloat = 69 + 12 * Math.log2(f / refARef.current);
          const midi = Math.round(midiFloat);
          const name = NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
          const c = Math.round((midiFloat - midi) * 100);
          setFreq(f);
          setNoteName(name);
          setCents(c);
          setInfo(`${name} ／ ${f.toFixed(1)} Hz ／ ${c >= 0 ? "+" : ""}${c} cents`);
          setHistory((h) => (h[0] === name ? h : [name, ...h].slice(0, 8)));
        } else {
          setCents(null);
          setInfo(t("音を検出中…（楽器を鳴らしてください）"));
        }
        raf.current = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      setInfo(t("マイクが使えませんでした（権限や対応ブラウザを確認してください）"));
    }
  };
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); streamRef.current?.getTracks().forEach((x) => x.stop()); }, []);
  const targetName = targetMidi !== null ? NOTE_NAMES[targetMidi % 12] + (Math.floor(targetMidi / 12) - 1) : null;
  const inTune = cents !== null && Math.abs(cents) <= 6 && (targetMidi === null || noteName === targetName);
  const needleDeg = cents !== null ? Math.max(-45, Math.min(45, cents * 0.9)) : 0;
  return (
    <div className={ROOT}>
      <AppHeader title={t("チューナー")} />
      <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-4">
        <div className="relative mx-auto h-28 w-64 max-w-full">
          <div className="absolute bottom-0 left-1/2 h-24 w-0.5 bg-slate-600" />
          <div className={`absolute bottom-0 left-1/2 h-24 w-1 origin-bottom rounded ${inTune ? "bg-emerald-400" : "bg-amber-400"}`} style={{ transform: `translateX(-50%) rotate(${needleDeg}deg)` }} />
          <div className="absolute bottom-0 left-1/2 h-3 w-3 -translate-x-1/2 translate-y-1 rounded-full bg-slate-300" />
          <span className="absolute bottom-0 left-2 text-xs text-slate-500">-50</span>
          <span className="absolute bottom-0 right-2 text-xs text-slate-500">+50</span>
        </div>
        <div className="mt-2 text-center font-mono text-2xl">{noteName || "—"}</div>
        <div className="text-center text-sm text-slate-500 dark:text-slate-400">{info}</div>
        {inTune && <div className="mt-1 text-center font-bold text-emerald-300">{<I18nText jp={"合っています"} />}</div>}
        {targetName && <div className="text-center text-xs text-slate-500 dark:text-slate-400">{t("目標の音")}: {targetName}</div>}
        <div className="mx-auto mt-2 h-2 w-64 max-w-full overflow-hidden rounded-full bg-slate-300 dark:bg-slate-700">
          <div className="h-full bg-sky-400 transition-all" style={{ width: `${Math.round(level * 100)}%` }} />
        </div>
        <div className="text-center text-[11px] text-slate-500">{t("入力レベル")}</div>
      </div>
      {on ? <button className={BTN2} onClick={stop}>{t("停止")}</button> : <button className={BTN} onClick={start}>{<I18nText jp={"測定開始"} />}</button>}
      <Section title={t("ギターの弦（タップで目標に設定）")}>
        <div className="flex flex-wrap gap-2">
          {GUITAR.map((g) => (
            <button key={g.label} className={targetMidi === g.midi ? BTN : BTN2} onClick={() => {
              setTargetMidi(g.midi);
              playTone(refA * Math.pow(2, (g.midi - 69) / 12), 1.2);
            }}>{g.label}</button>
          ))}
          {targetMidi !== null && <button className={BTN2} onClick={() => setTargetMidi(null)}>{t("目標を解除")}</button>}
        </div>
      </Section>
      <div className="grid grid-cols-2 gap-2">
        <label className={LBL}>{t("基準ピッチ A4")}
          <select className={SEL} value={refA} onChange={(e) => setRefA(parseInt(e.target.value))}>
            {[435, 438, 440, 442, 445].map((v) => <option key={v} value={v}>{v} Hz</option>)}
          </select></label>
        <label className={LBL}>{t("検出の精度")}
          <select className={SEL} value={fftSize} onChange={(e) => setFftSize(parseInt(e.target.value))}>
            <option value={2048}>{t("標準")}</option><option value={4096}>{t("高精度（低音向き）")}</option>
          </select></label>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button className={BTN2} onClick={() => playTone(refA, 1.2)}>{<I18nText jp={"基準音 A を鳴らす"} />}</button>
        {noteName && <button className={BTN2} onClick={() => {
          const midi = NOTE_NAMES.indexOf(noteName.replace(/[0-9-]/g, "")) + (parseInt(noteName.replace(/[^0-9-]/g, "") || "4") + 1) * 12;
          playTone(refA * Math.pow(2, (midi - 69) / 12), 1.0);
        }}>{<I18nText jp={"検出した音を鳴らす"} />}</button>}
      </div>
      {history.length > 0 && (
        <div className="flex flex-col items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center justify-center gap-1">
            <span>{t("検出の履歴")}:</span>
            {history.map((name, i) => (
              <button key={`${name}-${i}`} className={BTN2} title={t("目標の音")} onClick={() => {
                const m = /^([A-G]#?)(-?\d+)$/.exec(name);
                if (!m) return;
                const idx = NOTE_NAMES.indexOf(m[1]);
                if (idx < 0) return;
                const midi = idx + (parseInt(m[2]) + 1) * 12;
                setTargetMidi(midi);
                playTone(refA * Math.pow(2, (midi - 69) / 12), 1.2);
              }}>{name}</button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button className={BTN2} onClick={() => {
              if (navigator.clipboard) void navigator.clipboard.writeText(history.join(" ")).then(() => setHistCopied(t("コピーしました"))).catch(() => setHistCopied(t("コピーに失敗しました")));
            }}>{<I18nText jp={"コピー"} />}</button>
            <button className={BTN2} onClick={() => { setHistory([]); setHistCopied(""); }}>{t("履歴を消す")}</button>
            {histCopied && <span className="text-emerald-300">{histCopied}</span>}
          </div>
          <span className="text-xs">{t("目標の音")}: {t("履歴の音を押すと目標に設定して鳴らします")}</span>
        </div>
      )}
    </div>
  );
}

/* ---------------- 音感トレーニング ----------------
 * B05: 音程当て・和音当てモード、出題範囲、音色、苦手な音の集計、
 * 直近20問の正答率、平均回答時間、レベル表示、リプレイ回数、リセットを追加。 */
const INTERVALS: { semis: number; label: string }[] = [
  { semis: 2, label: t("長2度") }, { semis: 3, label: t("短3度") }, { semis: 4, label: t("長3度") },
  { semis: 5, label: t("完全4度") }, { semis: 7, label: t("完全5度") }, { semis: 9, label: t("長6度") },
  { semis: 12, label: t("オクターブ") },
];
const CHORD_KINDS: { id: string; label: string; semis: number[] }[] = [
  { id: "maj", label: t("メジャー"), semis: [0, 4, 7] },
  { id: "min", label: t("マイナー"), semis: [0, 3, 7] },
  { id: "dim", label: t("ディミニッシュ"), semis: [0, 3, 6] },
  { id: "aug", label: t("オーグメント"), semis: [0, 4, 8] },
];
function pitchTitle(score: number): string {
  if (score >= 100) return t("マエストロ");
  if (score >= 60) return t("上級者");
  if (score >= 30) return t("中級者");
  if (score >= 10) return t("初級者");
  return t("ビギナー");
}
export function PitchTrainingApp() {
  const [mode, setMode] = useState<"note" | "interval" | "chord">("note");
  const [score, setScore] = useLocal("webos.pitch.score", 0);
  const [total, setTotal] = useLocal("webos.pitch.total", 0);
  const [streak, setStreak] = useLocal("webos.pitch.streak", 0);
  const [whiteOnly, setWhiteOnly] = useLocal("webos.pitch.whiteOnly", false);
  const [weakOnly, setWeakOnly] = useLocal("webos.pitch.weakOnly.v1", false);
  const [weak, setWeak] = useLocal<Record<string, number>>("webos.pitch.weak.v1", {});
  const [hist, setHist] = useLocal<boolean[]>("webos.pitch.history.v1", []);
  const [range2, setRange2] = useLocal("webos.pitch.range2.v1", false);
  const [timbre, setTimbre] = useLocal<OscillatorType>("webos.pitch.timbre.v1", "triangle");
  const [q, setQ] = useState<{ kind: "note"; label: string; freq: number } | { kind: "interval"; root: number; semis: number } | { kind: "chord"; root: number; chordId: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [replays, setReplays] = useState(0);
  const [respTimes, setRespTimes] = useState<number[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);
  const qAt = useRef(0);
  const basePool = NOTES.slice(0, 12).filter((n) => !whiteOnly || !n.black);
  const pool = range2
    ? [...basePool.map((n) => ({ label: n.name, freq: n.freq })), ...basePool.map((n) => ({ label: `${n.name}↑`, freq: n.freq * 2 }))]
    : basePool.map((n) => ({ label: n.name, freq: n.freq }));
  const playQ = (qq: NonNullable<typeof q>, countReplay: boolean) => {
    if (countReplay) setReplays((r) => r + 1);
    if (qq.kind === "note") playTone(qq.freq, 1.0, timbre);
    else if (qq.kind === "interval") {
      playTone(qq.root, 0.7, timbre);
      window.setTimeout(() => playTone(qq.root * Math.pow(2, qq.semis / 12), 0.9, timbre), 650);
    } else {
      const kind = CHORD_KINDS.find((c) => c.id === qq.chordId) ?? CHORD_KINDS[0];
      kind.semis.forEach((s) => playTone(qq.root * Math.pow(2, s / 12), 1.1, timbre));
    }
  };
  const next = () => {
    setReplays(0);
    qAt.current = Date.now();
    if (mode === "note") {
      const weakPool = weakOnly ? pool.filter((x) => (weak[x.label] ?? 0) > 0) : pool;
      const srcPool = weakPool.length > 0 ? weakPool : pool;
      const p = srcPool[Math.floor(Math.random() * srcPool.length)];
      const qq = { kind: "note" as const, label: p.label, freq: p.freq };
      setQ(qq);
      playQ(qq, false);
      setMsg(t("どの音でしょう？"));
    } else if (mode === "interval") {
      const root = NOTES[Math.floor(Math.random() * 8)].freq;
      const iv = INTERVALS[Math.floor(Math.random() * INTERVALS.length)];
      const qq = { kind: "interval" as const, root, semis: iv.semis };
      setQ(qq);
      playQ(qq, false);
      setMsg(t("2つの音の間隔は？"));
    } else {
      const root = NOTES[Math.floor(Math.random() * 8)].freq;
      const kind = CHORD_KINDS[Math.floor(Math.random() * CHORD_KINDS.length)];
      const qq = { kind: "chord" as const, root, chordId: kind.id };
      setQ(qq);
      playQ(qq, false);
      setMsg(t("どんな和音でしょう？"));
    }
  };
  const judge = (correct: boolean, correctLabel: string, weakKey?: string) => {
    setTotal((v) => v + 1);
    setHist((h) => [...h.slice(-19), correct]);
    setRespTimes((r) => [...r.slice(-19), (Date.now() - qAt.current) / 1000]);
    if (correct) {
      setScore((v) => v + 1);
      setStreak((v) => v + 1);
      setMsg(t("正解！"));
    } else {
      setStreak(0);
      if (weakKey) setWeak((w) => ({ ...w, [weakKey]: (w[weakKey] ?? 0) + 1 }));
      setMsg(t("正解は {answer} でした", { "answer": correctLabel }));
    }
    setQ(null);
  };
  const recent = hist.slice(-20);
  const recentAcc = recent.length ? Math.round((recent.filter(Boolean).length / recent.length) * 100) : null;
  const avgResp = respTimes.length ? (respTimes.reduce((a, b) => a + b, 0) / respTimes.length).toFixed(1) : null;
  const weakTop = Object.entries(weak).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return (
    <div className={ROOT}>
      <AppHeader title={t("音感トレーニング")} />
      <div className="grid grid-cols-3 gap-2">
        <Stat label={t("スコア")} value={`${score} / ${total}`} sub={total ? `${Math.round((score / total) * 100)}%` : undefined} />
        <Stat label={t("直近20問")} value={recentAcc !== null ? `${recentAcc}%` : "—"} sub={avgResp ? t("平均回答 {s} 秒", { "s": avgResp }) : undefined} />
        <Stat label={t("レベル")} value={pitchTitle(score)} sub={t("連続正解 {n}", { "n": streak })} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Tabs value={mode} onChange={(v) => { setMode(v as typeof mode); setQ(null); setMsg(""); }} items={(["note", "interval", "chord"] as const).map((m) => ({ value: m, label: m === "note" ? t("単音当て") : m === "interval" ? t("音程当て") : t("和音当て") }))} />
      </div>
      {mode === "note" && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
          <label className="flex items-center gap-1"><Switch checked={whiteOnly} onChange={(v) => setWhiteOnly(v)} label={t("白鍵のみで出題（やさしい）")} />{t("白鍵のみで出題（やさしい）")}</label>
          <label className="flex items-center gap-1"><Switch checked={range2} onChange={(v) => setRange2(v)} label={t("2オクターブ範囲")} />{t("2オクターブ範囲")}</label>
          <label className="flex items-center gap-1"><Switch checked={weakOnly} onChange={(v) => setWeakOnly(v)} label={t("苦手な音だけ出題")} disabled={Object.keys(weak).length === 0} />{t("苦手な音だけ出題")}</label>
          <label className="flex items-center gap-1">{t("音色")}
            <select className={SEL} value={timbre} onChange={(e) => setTimbre(e.target.value as OscillatorType)}>
              <option value="triangle">{t("やわらかい")}</option><option value="sine">{t("まるい")}</option><option value="square">{t("しかくい")}</option>
            </select></label>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN} onClick={next}>{<I18nText jp={"問題を出す（音が鳴ります）"} />}</button>
        {q !== null && <button className={BTN2} onClick={() => playQ(q, true)}>{t("もう一度聴く")}{replays > 0 ? `（${replays}）` : ""}</button>}
      </div>
      <div className="text-lg">{msg}</div>
      {mode === "note" && (
        <div className={`grid gap-2 ${range2 ? "grid-cols-6" : "grid-cols-4"}`}>
          {pool.map((p) => (
            <button key={p.label} className={BTN2} disabled={q === null || q.kind !== "note"} onClick={() => q && q.kind === "note" && judge(p.label === q.label, q.label, q.label)}>{p.label}</button>
          ))}
        </div>
      )}
      {mode === "interval" && (
        <div className="grid grid-cols-3 gap-2">
          {INTERVALS.map((iv) => (
            <button key={iv.semis} className={BTN2} disabled={q === null || q.kind !== "interval"} onClick={() => q && q.kind === "interval" && judge(iv.semis === q.semis, (INTERVALS.find((x) => x.semis === q.semis) ?? iv).label)}>{iv.label}</button>
          ))}
        </div>
      )}
      {mode === "chord" && (
        <div className="grid grid-cols-2 gap-2">
          {CHORD_KINDS.map((c) => (
            <button key={c.id} className={BTN2} disabled={q === null || q.kind !== "chord"} onClick={() => q && q.kind === "chord" && judge(c.id === q.chordId, (CHORD_KINDS.find((x) => x.id === q.chordId) ?? c).label)}>{c.label}</button>
          ))}
        </div>
      )}
      {weakTop.length > 0 && <p className="text-sm text-amber-300">{t("苦手な音")}: {weakTop.map(([n, c]) => `${n}×${c}`).join("、")}</p>}
      {confirmReset ? (
        <div className="flex items-center gap-2">
          <span className="text-sm text-amber-300">{t("スコアと記録を全て消しますか？")}</span>
          <button className="rounded bg-red-600 px-3 py-1.5 text-sm text-white transition active:scale-[0.98]" onClick={() => { setScore(0); setTotal(0); setStreak(0); setWeak({}); setHist([]); setConfirmReset(false); }}>{t("消す")}</button>
          <button className={BTN2} onClick={() => setConfirmReset(false)}>{t("キャンセル")}</button>
        </div>
      ) : (
        <button className={BTN2} onClick={() => setConfirmReset(true)}>{t("スコアをリセット")}</button>
      )}
    </div>
  );
}

/* ---------------- 環境音 ----------------
 * B05: 音を9種に拡張（風・川・鳥・雷雨・ホワイトノイズ追加）、
 * スリープタイマー、ミックスの保存/呼出、マスター音量、
 * おまかせミックス、フェードインを追加。
 * Wave 4 (2026-12-13): 焚き火（パチパチ合成）とカフェ雑音を追加し11種に。
 * 名前付きビルトインプリセット（雨の夜／海辺／森／カフェ）も追加。
 * 既に複数同時再生＋個別音量＋マスター音量＋スリープタイマーを備えた
 * ミキサーだったため、作り替えず不足分のみ足した。 */
interface AmbientNode { gain: GainNode; stop: () => void }
function noiseBuffer(ctx: AudioContext, brown = false): AudioBuffer {
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    if (brown) { last = (last + 0.02 * white) / 1.02; d[i] = last * 3.5; }
    else if (i % 3 === 0) { d[i] = white; last = white; }
    else d[i] = last * 0.5 + white * 0.5;
  }
  return buf;
}
function startAmbient(kind: string, ctx: AudioContext, dest: AudioNode): AmbientNode {
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(dest);
  const stops: (() => void)[] = [() => { try { gain.disconnect(); } catch { /* noop */ } }];
  const loopSrc = (buf: AudioBuffer) => {
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    stops.push(() => { try { src.stop(); } catch { /* noop */ } });
    return src;
  };
  const chain = (src: AudioNode, filterType: BiquadFilterType | null, freq: number) => {
    if (filterType) {
      const f = ctx.createBiquadFilter();
      f.type = filterType; f.frequency.value = freq;
      src.connect(f); f.connect(gain);
      return f;
    }
    src.connect(gain);
    return null;
  };
  const lfo = (target: AudioParam, rate: number, depth: number) => {
    const o = ctx.createOscillator();
    o.frequency.value = rate;
    const g = ctx.createGain();
    g.gain.value = depth;
    o.connect(g); g.connect(target);
    o.start();
    stops.push(() => { try { o.stop(); } catch { /* noop */ } });
  };
  if (kind === "rain" || kind === "thunder") {
    const src = loopSrc(noiseBuffer(ctx));
    chain(src, "lowpass", 1200);
    src.start();
    if (kind === "thunder") {
      let alive = true;
      const rumble = () => {
        if (!alive) return;
        const len = Math.floor(ctx.sampleRate * 1.8);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.03 * w) / 1.03; d[i] = last * 4; }
        const s2 = ctx.createBufferSource(); s2.buffer = buf;
        const f2 = ctx.createBiquadFilter(); f2.type = "lowpass"; f2.frequency.value = 110;
        const g2 = ctx.createGain();
        const t0 = ctx.currentTime;
        g2.gain.setValueAtTime(0.001, t0);
        g2.gain.exponentialRampToValueAtTime(0.9, t0 + 0.25);
        g2.gain.exponentialRampToValueAtTime(0.001, t0 + 1.8);
        s2.connect(f2); f2.connect(g2); g2.connect(gain);
        s2.start();
        stops.push(() => { try { s2.stop(); } catch { /* noop */ } });
        timerId = window.setTimeout(rumble, 5000 + Math.random() * 8000);
      };
      let timerId = window.setTimeout(rumble, 2500);
      stops.push(() => { alive = false; window.clearTimeout(timerId); });
    }
  } else if (kind === "waves") {
    const src = loopSrc(noiseBuffer(ctx, true));
    chain(src, "lowpass", 500);
    src.start();
    gain.gain.value = 0;
    lfo(gain.gain, 0.09, 0.35);
  } else if (kind === "pink") {
    const src = loopSrc(noiseBuffer(ctx));
    chain(src, "lowpass", 3800);
    src.start();
  } else if (kind === "brown") {
    const src = loopSrc(noiseBuffer(ctx, true));
    chain(src, "lowpass", 420);
    src.start();
  } else if (kind === "white") {
    const src = loopSrc(noiseBuffer(ctx));
    chain(src, "highpass", 900);
    src.start();
  } else if (kind === "wind") {
    const src = loopSrc(noiseBuffer(ctx));
    const f = chain(src, "bandpass", 600);
    if (f) { f.Q.value = 0.8; lfo(f.frequency, 0.07, 320); }
    src.start();
  } else if (kind === "stream") {
    const src = loopSrc(noiseBuffer(ctx));
    const f = chain(src, "lowpass", 1700);
    if (f) lfo(f.frequency, 0.23, 260);
    src.start();
  } else if (kind === "birds") {
    let alive = true;
    let timerId = 0;
    const chirp = () => {
      if (!alive) return;
      const t0 = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = "sine";
      const base = 2300 + Math.random() * 900;
      o.frequency.setValueAtTime(base, t0);
      o.frequency.exponentialRampToValueAtTime(base * (1.15 + Math.random() * 0.2), t0 + 0.09);
      o.frequency.exponentialRampToValueAtTime(base * 0.92, t0 + 0.18);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
      o.connect(g); g.connect(gain);
      o.start(t0); o.stop(t0 + 0.22);
      timerId = window.setTimeout(chirp, 1300 + Math.random() * 2600);
    };
    timerId = window.setTimeout(chirp, 400);
    stops.push(() => { alive = false; window.clearTimeout(timerId); });
  } else if (kind === "fire") {
    // Wave 4 (2026-12-13): 本物の焚き火 = 低いブラウンノイズの土台 + 不規則なパチパチ音。
    const src = loopSrc(noiseBuffer(ctx, true));
    const base = ctx.createGain();
    base.gain.value = 0.45;
    src.connect(base);
    const f = ctx.createBiquadFilter();
    f.type = "lowpass"; f.frequency.value = 320;
    base.connect(f); f.connect(gain);
    src.start();
    let alive = true;
    let timerId = 0;
    const pop = () => {
      if (!alive) return;
      const dur = 0.02 + Math.random() * 0.06;
      const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const s2 = ctx.createBufferSource(); s2.buffer = buf;
      const f2 = ctx.createBiquadFilter();
      f2.type = "bandpass"; f2.frequency.value = 1400 + Math.random() * 1600; f2.Q.value = 0.9;
      const g2 = ctx.createGain();
      g2.gain.value = 0.25 + Math.random() * 0.65;
      s2.connect(f2); f2.connect(g2); g2.connect(gain);
      s2.start();
      timerId = window.setTimeout(pop, 50 + Math.random() * 380);
    };
    timerId = window.setTimeout(pop, 200);
    stops.push(() => { alive = false; window.clearTimeout(timerId); });
  } else if (kind === "cafe") {
    // Wave 4 (2026-12-13): カフェ雑音 = 声のざわめき風バンドノイズ + 時折の食器の音。
    const src = loopSrc(noiseBuffer(ctx));
    const murmur = ctx.createGain();
    murmur.gain.value = 0.55;
    const f = chain(src, "bandpass", 750);
    if (f) {
      f.Q.value = 0.45;
      lfo(f.frequency, 0.11, 190);
      src.disconnect();
      src.connect(f);
      f.disconnect();
      f.connect(murmur); murmur.connect(gain);
      lfo(murmur.gain, 0.07, 0.22);
    }
    src.start();
    let alive = true;
    let timerId = 0;
    const clink = () => {
      if (!alive) return;
      const t0 = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = 2900 + Math.random() * 2200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.05 + Math.random() * 0.05, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
      o.connect(g); g.connect(gain);
      o.start(t0); o.stop(t0 + 0.3);
      timerId = window.setTimeout(clink, 3500 + Math.random() * 8000);
    };
    timerId = window.setTimeout(clink, 1800);
    stops.push(() => { alive = false; window.clearTimeout(timerId); });
  }
  return { gain, stop: () => stops.forEach((s) => s()) };
}
const AMBIENT_SOUNDS = [
  { id: "rain", label: t("雨"), vol: 0.25 }, { id: "waves", label: t("波"), vol: 0.5 },
  { id: "pink", label: t("集中ノイズ"), vol: 0.18 }, { id: "brown", label: t("焚き火風（低音）"), vol: 0.5 },
  { id: "wind", label: t("風"), vol: 0.3 }, { id: "stream", label: t("川のせせらぎ"), vol: 0.3 },
  { id: "birds", label: t("鳥のさえずり"), vol: 0.5 }, { id: "thunder", label: t("雷雨"), vol: 0.3 },
  { id: "white", label: t("ホワイトノイズ"), vol: 0.12 },
  { id: "fire", label: t("焚き火"), vol: 0.45 }, { id: "cafe", label: t("カフェ雑音"), vol: 0.35 },
];
const BUILTIN_AMBIENT_PRESETS: { name: string; mix: Record<string, number> }[] = [
  { name: t("雨の夜"), mix: { rain: 0.3, thunder: 0.25 } },
  { name: t("海辺"), mix: { waves: 0.55, wind: 0.2 } },
  { name: t("森"), mix: { birds: 0.5, stream: 0.3, wind: 0.15 } },
  { name: t("カフェ"), mix: { cafe: 0.4, rain: 0.12 } },
];
export function AmbientApp() {
  const [active, setActive] = useState<Record<string, number>>({});
  const [master, setMaster] = useLocal("webos.ambient.master.v1", 0.9);
  const [presets, setPresets] = useLocal<{ name: string; mix: Record<string, number> }[]>("webos.ambient.presets.v1", []);
  const [presetName, setPresetName] = useState("");
  const [presetQuery, setPresetQuery] = useState("");
  const [presetSort, setPresetSort] = useState<"new" | "name">("new");
  const [sleepMin, setSleepMin] = useState(0);
  const [sleepLeft, setSleepLeft] = useState(0);
  const nodes = useRef<Record<string, AmbientNode>>({});
  const masterRef = useRef(master);
  masterRef.current = master;
  const sleepEndRef = useRef(0);

  const startOne = (kind: string, vol: number) => {
    const ctx = audio();
    const node = startAmbient(kind, ctx, ctx.destination);
    nodes.current[kind] = node;
    const target = vol * masterRef.current;
    node.gain.gain.setValueAtTime(kind === "waves" ? target * 0.55 : 0.0001, ctx.currentTime);
    if (kind !== "waves") node.gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, target), ctx.currentTime + 1.5);
    else node.gain.gain.value = target * 0.55;
    setActive((p) => ({ ...p, [kind]: vol }));
  };
  const stopOne = (kind: string) => {
    const n = nodes.current[kind];
    if (n) { n.stop(); delete nodes.current[kind]; }
    setActive((p) => { const nx = { ...p }; delete nx[kind]; return nx; });
  };
  const stopAll = () => {
    Object.values(nodes.current).forEach((n) => n.stop());
    nodes.current = {};
    setActive({});
  };
  const toggle = (kind: string, defVol: number) => {
    if (nodes.current[kind]) stopOne(kind);
    else startOne(kind, active[kind] ?? defVol);
  };
  const setVol = (kind: string, vol: number) => {
    const n = nodes.current[kind];
    if (n) n.gain.gain.value = vol * masterRef.current * (kind === "waves" ? 0.55 : 1);
    setActive((p) => ({ ...p, [kind]: vol }));
  };
  useEffect(() => {
    Object.entries(nodes.current).forEach(([kind, n]) => {
      const v = active[kind];
      if (v !== undefined) n.gain.gain.value = v * master * (kind === "waves" ? 0.55 : 1);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [master]);
  useEffect(() => () => { Object.values(nodes.current).forEach((n) => n.stop()); nodes.current = {}; }, []);
  useEffect(() => {
    if (sleepMin <= 0) { setSleepLeft(0); return; }
    sleepEndRef.current = Date.now() + sleepMin * 60000;
    const iv = window.setInterval(() => {
      const left = Math.max(0, Math.round((sleepEndRef.current - Date.now()) / 1000));
      setSleepLeft(left);
      if (left <= 0) {
        window.clearInterval(iv);
        const ctx = getAudioCtx();
        Object.values(nodes.current).forEach((n) => {
          try {
            n.gain.gain.cancelScheduledValues(ctx.currentTime);
            n.gain.gain.setValueAtTime(n.gain.gain.value, ctx.currentTime);
            n.gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 2);
          } catch { /* noop */ }
        });
        window.setTimeout(stopAll, 2100);
        setSleepMin(0);
      }
    }, 500);
    return () => window.clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sleepMin]);

  const applyPreset = (mix: Record<string, number>) => {
    stopAll();
    Object.entries(mix).forEach(([kind, vol]) => startOne(kind, vol));
  };
  const randomMix = () => {
    stopAll();
    const shuffled = [...AMBIENT_SOUNDS].sort(() => Math.random() - 0.5).slice(0, 2 + Math.floor(Math.random() * 2));
    shuffled.forEach((s) => startOne(s.id, s.vol));
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("環境音ジェネレータ")} />
      <p className="text-sm text-slate-500 dark:text-slate-400">{t("音はその場で合成しています。同時に鳴らしてミックスできます。")}</p>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        {AMBIENT_SOUNDS.map((s) => (
          <button key={s.id} onClick={() => toggle(s.id, s.vol)}
            className={`rounded-xl p-4 text-base ${active[s.id] !== undefined ? "bg-sky-600" : "bg-slate-300 dark:bg-slate-700"} transition active:scale-[0.98]`}>
            {s.label} {active[s.id] !== undefined ? t("（再生中）") : ""}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN2} onClick={randomMix}>{<I18nText jp={"おまかせミックス"} />}</button>
        {BUILTIN_AMBIENT_PRESETS.map((p) => (
          <button key={p.name} className={BTN2} onClick={() => applyPreset(p.mix)}>{p.name}</button>
        ))}
        {Object.keys(active).length > 0 && <button className={BTN2} onClick={stopAll}>{<I18nText jp={"全部止める"} />}</button>}
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">{t("全体の音量")}
          <input type="range" min={0} max={100} value={Math.round(master * 100)} onChange={(e) => setMaster(parseInt(e.target.value) / 100)} /></label>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">{t("スリープタイマー")}
          <select className={SEL} value={sleepMin} onChange={(e) => setSleepMin(parseInt(e.target.value))}>
            <option value={0}>{t("オフ")}</option><option value={10}>10{t("分")}</option><option value={20}>20{t("分")}</option><option value={30}>30{t("分")}</option><option value={60}>60{t("分")}</option>
          </select></label>
        {sleepLeft > 0 && <span className="text-sm text-slate-500 dark:text-slate-400">{t("あと")} {Math.floor(sleepLeft / 60)}:{String(sleepLeft % 60).padStart(2, "0")}</span>}
      </div>
      {Object.keys(active).length > 0 && (
        <Section title={t("ミックス調整")}>
          {AMBIENT_SOUNDS.filter((s) => active[s.id] !== undefined).map((s) => (
            <label key={s.id} className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="w-32">{s.label} {t("の音量")}</span>
              <input type="range" min={0} max={100} value={Math.round((active[s.id] ?? 0) * 100)} onChange={(e) => setVol(s.id, parseInt(e.target.value) / 100)} className="flex-1" />
            </label>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <input className={IN} value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder={t("ミックスの名前")} />
            <button className={BTN2} onClick={() => {
              if (!presetName.trim()) return;
              setPresets((p) => [...p.filter((x) => x.name !== presetName.trim()), { name: presetName.trim(), mix: { ...active } }]);
              setPresetName("");
            }}>{t("今のミックスを保存")}</button>
          </div>
        </Section>
      )}
      {presets.length > 0 && (
        <div className="flex flex-col gap-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500 dark:text-slate-400">{t("保存したミックス")}:</span>
            <input className={IN} value={presetQuery} onChange={(e) => setPresetQuery(e.target.value)} placeholder={t("ミックス名で絞り込み")} />
            <select className={SEL} value={presetSort} onChange={(e) => setPresetSort(e.target.value as "new" | "name")} aria-label={t("並び替え")}>
              <option value="new">{t("新しい順")}</option>
              <option value="name">{t("名前順")}</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(presetSort === "name"
              ? presets.filter((p) => !presetQuery.trim() || p.name.includes(presetQuery.trim())).slice().sort((a, b) => a.name.localeCompare(b.name))
              : presets.filter((p) => !presetQuery.trim() || p.name.includes(presetQuery.trim())).slice().reverse()
            ).map((p) => {
                const names = Object.keys(p.mix).map((id) => AMBIENT_SOUNDS.find((s) => s.id === id)?.label ?? id);
                return (
                  <span key={p.name} className="flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1">
                    <button className="rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => applyPreset(p.mix)} title={names.join("、")}>{p.name}
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">{names.join("、")}</span>
                    </button>
                    <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={t("削除")} onClick={() => setPresets((x) => x.filter((y) => y.name !== p.name))}><LucideGlyph name="x" size={13} /></button>
                  </span>
                );
              })}
            {presets.filter((p) => !presetQuery.trim() || p.name.includes(presetQuery.trim())).length === 0 && (
              <span className="text-slate-500 dark:text-slate-400">{t("該当するミックスがありません")}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
