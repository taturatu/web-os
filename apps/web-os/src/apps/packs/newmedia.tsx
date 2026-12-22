import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { AppHeader, BTN, BTN2, CARD as KIT_CARD, H, IN, LBL, ROOT, SECT as KIT_SECT, SEL, Switch, Tabs, getAudioCtx, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-newmedia";

/* Media pack (2026-11-30, renovated 2026-12-01 / B20): 19 media/music/camera apps.
   All sound is synthesized with WebAudio, all camera work uses
   getUserMedia, and nothing leaves the device.
   B20 renovation: per-app accent header + KPI cards + sections, a shared
   sound-effects toggle, a per-app usage log with CSV export, and 7-10
   extra practical features per app. Existing storage keys keep their
   shape; additions use new keys under webos.newmedia.* only. */

/* D20: local CARD now aliases the shared WebUI kit (light/dark). */
const CARD = KIT_CARD;

/* ---------- shared renovation infrastructure ---------- */

function soundOn(): boolean {
  try {
    const v = localStorage.getItem("webos.newmedia.sound.v1");
    return v === null ? true : JSON.parse(v) !== false;
  } catch { return true; }
}

function SoundToggle() {
  const [on, setOn] = useLocal("webos.newmedia.sound.v1", true);
  return (
    <button className={BTN2} onClick={() => setOn(!on)} aria-label={t("効果音")}>
      {on ? <LucideGlyph name="volume-2" size={16} /> : <LucideGlyph name="volume-x" size={16} />} {t("効果音")}
    </button>
  );
}

/* D20: header is the kit AppHeader with the sound toggle kept as a
   header action (icon/accent kept in the signature so existing call
   sites stay untouched). */
function Head({ title }: { icon: string; title: string; accent: string }) {
  return <AppHeader title={title} actions={<SoundToggle />} />;
}

function Kpi({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-20 flex-1 rounded-2xl bg-white px-3 py-2 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-700">
      <div className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400 dark:text-slate-400">{k}</div>
      <div className="truncate font-mono text-base font-semibold tabular-nums">{v}</div>
    </div>
  );
}

function Sect({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={CARD}>
      <div className={"mb-2 " + KIT_SECT}>{title}</div>
      {children}
    </div>
  );
}

function saveTextFile(name: string, text: string, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

type LogEntry = { ts: number; label: string };
function useAppLog(appId: string) {
  const [log, setLog] = useLocal<LogEntry[]>(`webos.newmedia.${appId}.log.v1`, []);
  const addLog = (label: string) => setLog((l) => [{ ts: Date.now(), label }, ...l].slice(0, 50));
  return { log, addLog, clearLog: () => setLog([]) };
}

function dstr(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function LogPanel({ appId, log, onClear }: { appId: string; log: LogEntry[]; onClear: () => void }) {
  const csv = () => {
    const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
    saveTextFile(`${appId}-log.csv`, ["date,label", ...log.map((e) => `${q(dstr(e.ts))},${q(e.label)}`)].join("\n"), "text/csv");
  };
  return (
    <Sect title={t("利用履歴")}>
      {log.length === 0
        ? <div className="text-sm text-slate-500 dark:text-slate-400 dark:text-slate-400">{t("まだ履歴がありません")}</div>
        : <>
          <div className="flex flex-col gap-1">
            {log.slice(0, 8).map((e, i) => (
              <div key={i} className="flex items-baseline gap-2 text-sm">
                <span className="shrink-0 font-mono text-xs text-slate-500 dark:text-slate-400 dark:text-slate-400">{dstr(e.ts)}</span>
                <span className="min-w-0 flex-1 truncate">{e.label}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className={BTN2} onClick={csv}>{t("履歴をCSVで書き出す")}</button>
            <button className={BTN2} onClick={onClear}>{t("履歴を消す")}</button>
          </div>
        </>}
    </Sect>
  );
}

/* ---------- audio helpers (gated by the shared sound toggle) ---------- */

function audio(): AudioContext {
  const ctx = getAudioCtx();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}
const mf = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const noteName = (midi: number) => `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;

function tone(freq: number, dur = 0.6, type: OscillatorType = "sine", vol = 0.2, when = 0, slideTo?: number, gs = 1) {
  if (!soundOn()) return;
  try {
    const ctx = audio();
    const t0 = ctx.currentTime + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(vol * gs, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  } catch { /* audio unavailable */ }
}

function noiseSrc(kind: string, dur = 0.3, when = 0, vol = 0.3, freq = 6000, q = 0.8, type: BiquadFilterType = "highpass", gs = 1) {
  if (!soundOn()) return;
  try {
    const ctx = audio();
    const t0 = ctx.currentTime + when;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === "brown") { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
      else if (kind === "pink") { last = last * 0.94 + w * 0.06; d[i] = w * 0.3 + last * 2.0; }
      else d[i] = w;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol * gs, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t0);
  } catch { /* audio unavailable */ }
}

function drumHit(kind: string, when = 0, gs = 1) {
  if (!soundOn()) return;
  try {
    const ctx = audio();
    const t0 = ctx.currentTime + when;
    if (kind === "kick") {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(150, t0);
      o.frequency.exponentialRampToValueAtTime(40, t0 + 0.12);
      g.gain.setValueAtTime(0.6 * gs, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
      o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + 0.17);
    } else if (kind === "clap") {
      for (let i = 0; i < 3; i++) noiseSrc("white", 0.05, when + i * 0.03, 0.35, 1500, 1.5, "bandpass", gs);
      noiseSrc("white", 0.18, when + 0.09, 0.25, 1500, 1.5, "bandpass", gs);
    } else if (kind === "snare") {
      noiseSrc("white", 0.12, when, 0.4, 1800, 0.8, "bandpass", gs);
      tone(190, 0.08, "triangle", 0.2, when, undefined, gs);
    } else {
      noiseSrc("white", 0.05, when, 0.22, 7000, 0.8, "highpass", gs);
    }
  } catch { /* audio unavailable */ }
}

/** Shared camera hook: start/stop a video stream, switchable facing, never throws. */
function useCamera(videoRef: React.RefObject<HTMLVideoElement | null>, initialFacing: string) {
  const [on, setOn] = useState(false);
  const [err, setErr] = useState("");
  const [facing, setFacing] = useState(initialFacing);
  const streamRef = useRef<MediaStream | null>(null);
  const facingRef = useRef(initialFacing);
  const stop = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setOn(false);
  };
  const startWith = async (f: string) => {
    try {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: f }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => undefined); }
      setErr("");
      setOn(true);
    } catch {
      setErr(t("カメラが使えませんでした"));
    }
  };
  const start = () => startWith(facingRef.current);
  const switchFacing = () => {
    const next = facingRef.current === "user" ? "environment" : "user";
    facingRef.current = next;
    setFacing(next);
    if (on) void startWith(next);
  };
  useEffect(() => () => { streamRef.current?.getTracks().forEach((tr) => tr.stop()); }, []);
  return { on, err, start, stop, facing, switchFacing };
}

function useMicRecorder() {
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const [recording, setRecording] = useState(false);
  const [url, setUrl] = useState("");
  const [err, setErr] = useState("");
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunksRef.current = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        setUrl(URL.createObjectURL(new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" })));
        setRecording(false);
      };
      recRef.current = rec;
      rec.start();
      setErr("");
      setRecording(true);
    } catch { setErr(t("マイクが使えませんでした")); }
  };
  const stop = () => { try { recRef.current?.stop(); } catch { setRecording(false); } };
  return { recording, url, err, start, stop };
}

function saveCanvas(cv: HTMLCanvasElement | null, name: string) {
  if (!cv) return;
  const a = document.createElement("a");
  a.href = cv.toDataURL("image/png");
  a.download = name;
  a.click();
}
function downloadText(name: string, text: string) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/* ---------------- 1. Beat maker ---------------- */
const TRACKS = [
  { id: "kick", label: "Kick", color: "bg-rose-500" },
  { id: "snare", label: "Snare", color: "bg-amber-500" },
  { id: "hat", label: "Hat", color: "bg-sky-500" },
  { id: "clap", label: "Clap", color: "bg-violet-500" },
];
const emptyPattern = () => TRACKS.map(() => Array(16).fill(false) as boolean[]);
const PRESET_PATTERNS: { name: string; pattern: boolean[][] }[] = [
  { name: "ロック", pattern: [
    [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
    [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
    [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
    [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false],
  ] },
  { name: "ヒップホップ", pattern: [
    [true, false, false, true, false, false, true, false, false, true, false, false, true, false, false, false],
    [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, true],
    [true, true, false, true, true, false, true, true, false, true, true, false, true, true, false, true],
    [false, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false],
  ] },
  { name: "ハウス", pattern: [
    [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
    [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false],
    [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false],
    [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
  ] },
];
export function BeatmakerApp() {
  const { log, addLog, clearLog } = useAppLog("beatmaker");
  const [pattern, setPattern] = useLocal<boolean[][]>("webos.beatmaker.pattern.v1", [
    [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
    [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
    [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
    [false, false, false, false, false, false, false, false, false, false, false, false, true, false, false, true],
  ]);
  const [bpm, setBpm] = useLocal("webos.beatmaker.bpm.v1", 120);
  const [swing, setSwing] = useLocal("webos.newmedia.beatmaker.swing.v1", 0);
  const [vol, setVol] = useLocal("webos.newmedia.beatmaker.vol.v1", 80);
  const [density, setDensity] = useLocal("webos.newmedia.beatmaker.density.v1", 28);
  const [slots, setSlots] = useLocal<(boolean[][] | null)[]>("webos.newmedia.beatmaker.slots.v1", [null, null, null]);
  const [selTrack, setSelTrack] = useState(0);
  const [clipRow, setClipRow] = useState<boolean[] | null>(null);
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(-1);
  const [elapsed, setElapsed] = useState(0);
  const [plays, setPlays] = useState(0);
  const patRef = useRef(pattern); patRef.current = pattern;
  const bpmRef = useRef(bpm); bpmRef.current = bpm;
  const swingRef = useRef(swing); swingRef.current = swing;
  const volRef = useRef(vol); volRef.current = vol;
  const timer = useRef<number | null>(null);
  const tapRef = useRef<number[]>([]);
  const stop = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; setPlaying(false); setStep(-1); };
  const play = () => {
    stop();
    setPlaying(true);
    setElapsed(0);
    setPlays((p) => p + 1);
    addLog(t("再生"));
    let s = 0;
    const tick = () => {
      const cur = s % 16;
      setStep(cur);
      patRef.current.forEach((row, i) => { if (row[cur]) drumHit(TRACKS[i].id, 0, volRef.current / 100); });
      s++;
      const base = 15000 / bpmRef.current;
      const delay = cur % 2 === 1 ? base * (1 + swingRef.current / 100) : base * (1 - swingRef.current / 200);
      timer.current = window.setTimeout(tick, Math.max(30, delay));
    };
    tick();
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [playing]);
  const toggle = (r: number, c: number) => setPattern((p) => p.map((row, i) => i === r ? row.map((v, j) => j === c ? !v : v) : row));
  const tapTempo = () => {
    const now = performance.now();
    tapRef.current = [...tapRef.current.filter((x) => now - x < 2500), now];
    if (tapRef.current.length >= 2) {
      const diffs: number[] = [];
      for (let i = 1; i < tapRef.current.length; i++) diffs.push(tapRef.current[i] - tapRef.current[i - 1]);
      const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      setBpm(Math.min(200, Math.max(50, Math.round(60000 / avg))));
    }
  };
  const randomize = () => setPattern(TRACKS.map(() => Array.from({ length: 16 }, () => Math.random() * 100 < density)));
  const exportJson = () => saveTextFile("beat-pattern.json", JSON.stringify({ bpm, pattern }), "application/json");
  const importJson = (f: File | undefined) => {
    if (!f) return;
    void f.text().then((txt) => {
      try {
        const d = JSON.parse(txt) as { bpm?: number; pattern?: boolean[][] };
        if (Array.isArray(d.pattern) && d.pattern.length === 4 && d.pattern.every((r) => Array.isArray(r) && r.length === 16)) {
          setPattern(d.pattern.map((r) => r.map(Boolean)));
          if (typeof d.bpm === "number") setBpm(Math.min(200, Math.max(50, Math.round(d.bpm))));
          addLog(t("パターンを読み込んだ"));
        }
      } catch { /* ignore invalid file */ }
    });
  };
  const onCount = pattern.flat().filter(Boolean).length;
  return (
    <div className={ROOT}>
      <Head icon="drum" title={t("ビートメーカー")} accent="bg-rose-600" />
      <div className="flex gap-2">
        <Kpi k="BPM" v={String(bpm)} />
        <Kpi k={t("ステップ")} v={step >= 0 ? `${step + 1} / 16` : "—"} />
        <Kpi k={t("置いた音")} v={String(onCount)} />
        <Kpi k={t("再生時間")} v={`${elapsed}${t("秒")}`} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {playing ? <button className={BTN2} onClick={stop}><LucideGlyph name="square" size={12} /> {t("停止")}</button> : <button className={BTN} onClick={play}><LucideGlyph name="play" size={11} /> {t("再生")}</button>}
        <button className={BTN2} onClick={() => setPattern(emptyPattern())}>{t("クリア")}</button>
        <button className={BTN2} onClick={randomize}>{t("ランダム")}</button>
        <button className={BTN2} onClick={tapTempo}>👆 {t("タップテンポ")}</button>
      </div>
      <div className="flex flex-col gap-1">
        {TRACKS.map((tr, r) => (
          <div key={tr.id} className="flex items-center gap-1">
            <button className={(selTrack === r ? BTN : BTN2) + " w-16 shrink-0"} onClick={() => { setSelTrack(r); drumHit(tr.id, 0, vol / 100); }}>{tr.label}</button>
            <div className="grid flex-1 grid-cols-16 gap-1" style={{ gridTemplateColumns: "repeat(16,minmax(0,1fr))" }}>
              {(pattern[r] ?? []).map((v, c) => (
                <button key={c} aria-label={`${tr.label}-${c}`}
                  className={`h-8 rounded ${v ? tr.color : "bg-slate-200 dark:bg-slate-700"} ${step === c ? "ring-2 ring-slate-900 dark:ring-white" : ""} ${c % 4 === 0 ? "ring-1 ring-slate-400 dark:ring-slate-500" : ""}`}
                  onClick={() => toggle(r, c)} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <Sect title={`${t("行の編集")}：${TRACKS[selTrack].label}`}>
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={() => setClipRow([...(pattern[selTrack] ?? [])])}>{t("コピー")}</button>
          <button className={BTN2} disabled={!clipRow} onClick={() => clipRow && setPattern((p) => p.map((row, i) => i === selTrack ? [...clipRow] : row))}>{t("貼り付け")}</button>
          <button className={BTN2} onClick={() => setPattern((p) => p.map((row, i) => i === selTrack ? row.map(() => false) : row))}>{t("行をクリア")}</button>
          <button className={BTN2} onClick={() => setPattern((p) => p.map((row, i) => i === selTrack ? row.map((v) => !v) : row))}>{t("反転")}</button>
        </div>
      </Sect>
      <Sect title={t("プリセットと保存")}>
        <div className="mb-2 flex flex-wrap gap-2">
          {PRESET_PATTERNS.map((p) => (
            <button key={p.name} className={BTN2} onClick={() => { setPattern(p.pattern.map((r) => [...r])); addLog(`${t("プリセット")}：${t(p.name)}`); }}>{t(p.name)}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {slots.map((s, i) => (
            <span key={i} className="flex gap-1">
              <button className={BTN2} disabled={!s} onClick={() => { if (s) { setPattern(s.map((r) => [...r])); addLog(`${t("スロット")}${i + 1}`); } }}>{t("スロット")}{i + 1}</button>
              <button className={BTN2} onClick={() => setSlots((prev) => prev.map((x, j) => j === i ? pattern.map((r) => [...r]) : x))}>{t("保存")}</button>
              {s && <button className={BTN2} aria-label={`${t("スロット")}${i + 1} ${t("クリア")}`} onClick={() => setSlots((prev) => prev.map((x, j) => j === i ? null : x))}><LucideGlyph name="x" size={13} /></button>}
            </span>
          ))}
          <button className={BTN2} onClick={exportJson}>{t("書き出し")}</button>
          <label className={BTN2 + " cursor-pointer"}>{t("読み込み")}
            <input type="file" accept="application/json" className="hidden" onChange={(e) => importJson(e.target.files?.[0])} />
          </label>
        </div>
      </Sect>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("テンポ")} {bpm} BPM
          <input type="range" min={50} max={200} value={bpm} onChange={(e) => setBpm(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("音量")} {vol}
          <input type="range" min={0} max={100} value={vol} onChange={(e) => setVol(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("スウィング")} {swing}%
          <input type="range" min={0} max={60} value={swing} onChange={(e) => setSwing(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("ランダムの密度")} {density}%
          <input type="range" min={5} max={80} value={density} onChange={(e) => setDensity(parseInt(e.target.value))} />
        </label>
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("マスを押してパターンを作ります。トラック名を押すと音を確認できます。")}</div>
      <LogPanel appId="beatmaker" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 2. Chord player ---------------- */
const CHORDS: Record<string, number[]> = {
  C: [60, 64, 67], G: [55, 59, 62, 67], Am: [57, 60, 64], F: [53, 57, 60, 65],
  Dm: [50, 53, 57], Em: [52, 55, 59], D: [50, 54, 57], A: [57, 61, 64], E: [52, 56, 59], G7: [55, 59, 62, 65],
  Bm: [59, 62, 66], Cm: [60, 63, 67], "F#m": [54, 57, 61], Cmaj7: [60, 64, 67, 71], Am7: [57, 60, 64, 67],
  Dm7: [50, 53, 57, 60], E7: [52, 56, 59, 62], A7: [57, 61, 64, 67], D7: [50, 54, 57, 60], B7: [59, 63, 66, 69],
};
const PROGRESSIONS: { name: string; chords: string[] }[] = [
  { name: "C G Am F", chords: ["C", "G", "Am", "F"] },
  { name: "Am F C G", chords: ["Am", "F", "C", "G"] },
  { name: "C Am F G", chords: ["C", "Am", "F", "G"] },
  { name: "Dm G C Am", chords: ["Dm", "G", "C", "Am"] },
];
type Strum = "block" | "updown" | "arpeggio";
function playChord(name: string, when = 0, dur = 1.1, strum: Strum = "block", transpose = 0, wave: OscillatorType = "triangle") {
  const notes = (CHORDS[name] ?? []).map((m) => m + transpose);
  if (strum === "arpeggio") notes.forEach((m, i) => tone(mf(m), dur, wave, 0.16, when + i * 0.13));
  else if (strum === "updown") {
    notes.forEach((m, i) => tone(mf(m), dur, wave, 0.15, when + i * 0.05));
    [...notes].reverse().forEach((m, i) => tone(mf(m), dur * 0.8, wave, 0.12, when + 0.35 + i * 0.05));
  } else notes.forEach((m) => tone(mf(m), dur, wave, 0.16, when));
}
export function ChordplayApp() {
  const { log, addLog, clearLog } = useAppLog("chordplay");
  const [last, setLast] = useState("");
  const [playing, setPlaying] = useState(false);
  const [strum, setStrum] = useLocal<Strum>("webos.newmedia.chordplay.strum.v1", "block");
  const [wave, setWave] = useLocal<OscillatorType>("webos.newmedia.chordplay.wave.v1", "triangle");
  const [transpose, setTranspose] = useLocal("webos.newmedia.chordplay.transpose.v1", 0);
  const [beatSec, setBeatSec] = useLocal("webos.newmedia.chordplay.beatsec.v1", 1.4);
  const [favs, setFavs] = useLocal<string[]>("webos.newmedia.chordplay.favs.v1", []);
  const [builder, setBuilder] = useLocal<string[]>("webos.newmedia.chordplay.builder.v1", []);
  const [savedProg, setSavedProg] = useLocal<string[]>("webos.newmedia.chordplay.savedprog.v1", []);
  const [buildMode, setBuildMode] = useState(false);
  const [favOnly, setFavOnly] = useState(false);
  const timer = useRef<number | null>(null);
  const stateRef = useRef({ strum, transpose, wave, beatSec });
  stateRef.current = { strum, transpose, wave, beatSec };
  const stopProg = () => { if (timer.current) clearInterval(timer.current); timer.current = null; setPlaying(false); };
  const playProg = (chords: string[], label: string) => {
    if (!chords.length) return;
    stopProg();
    setPlaying(true);
    addLog(`${t("進行を再生")}：${label}`);
    let i = 0;
    const tick = () => {
      const c = chords[i % chords.length];
      setLast(c);
      playChord(c, 0, stateRef.current.beatSec * 1.05, stateRef.current.strum, stateRef.current.transpose, stateRef.current.wave);
      i++;
    };
    tick();
    timer.current = window.setInterval(tick, Math.max(400, stateRef.current.beatSec * 1000));
  };
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);
  const tapChord = (c: string) => {
    if (buildMode) { setBuilder((b) => [...b.slice(-15), c]); return; }
    setLast(c);
    playChord(c, 0, 1.1, strum, transpose, wave);
  };
  const lastNotes = last ? (CHORDS[last] ?? []).map((m) => noteName(m + transpose)).join(" ") : "—";
  return (
    <div className={ROOT}>
      <Head icon="music" title={t("コード演奏")} accent="bg-amber-600" />
      <div className="flex gap-2">
        <Kpi k={t("最後に鳴らしたコード")} v={last || "—"} />
        <Kpi k={t("構成音")} v={lastNotes} />
        <Kpi k={t("移調")} v={transpose > 0 ? `+${transpose}` : String(transpose)} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm"><Switch checked={favOnly} onChange={setFavOnly} label={"★ " + t("お気に入りだけ")} /><LucideGlyph name="star" size={12} color="#f59e0b" /> {t("お気に入りだけ")}</label>
        <span className="text-sm text-slate-500 dark:text-slate-400"><LucideGlyph name="star" size={12} color="#f59e0b" /> {favs.length}</span>
      </div>
      <div className="grid grid-cols-5 gap-2">
        {Object.keys(CHORDS).filter((c) => !favOnly || favs.includes(c)).map((c) => (
          <span key={c} className="relative">
            <button className={(last === c && !buildMode ? BTN : BTN2) + " w-full"} onPointerDown={() => tapChord(c)}>{c}</button>
            <button className="absolute -right-1 -top-1 flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/80 text-xs hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" aria-label={c}
              onClick={() => setFavs((f) => f.includes(c) ? f.filter((x) => x !== c) : [...f, c])}>{<LucideGlyph name="star" size={14} color={(favs.includes(c)) ? "#f59e0b" : "#cbd5e1"} />}</button>
          </span>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("弾き方")}
          <select className={SEL} value={strum} onChange={(e) => setStrum(e.target.value as Strum)}>
            <option value="block">{t("まとめて")}</option>
            <option value="updown">{t("アップダウン")}</option>
            <option value="arpeggio">{t("アルペジオ")}</option>
          </select>
        </label>
        <label className={LBL}>{t("音色")}
          <select className={SEL} value={wave} onChange={(e) => setWave(e.target.value as OscillatorType)}>
            <option value="triangle">triangle</option>
            <option value="sine">sine</option>
            <option value="square">square</option>
            <option value="sawtooth">sawtooth</option>
          </select>
        </label>
        <label className={LBL}>{t("移調")} {transpose > 0 ? `+${transpose}` : transpose}
          <input type="range" min={-6} max={6} value={transpose} onChange={(e) => setTranspose(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("進行の速さ")} {beatSec.toFixed(1)}{t("秒")}
          <input type="range" min={0.8} max={2.4} step={0.2} value={beatSec} onChange={(e) => setBeatSec(parseFloat(e.target.value))} />
        </label>
      </div>
      <Sect title={t("進行プリセット")}>
        <div className="flex flex-wrap gap-2">
          {PROGRESSIONS.map((p) => (
            <button key={p.name} className={BTN2} onClick={() => playProg(p.chords, p.name)}>{p.name}</button>
          ))}
          {savedProg.length > 0 && <button className={BTN2} onClick={() => playProg(savedProg, t("自作の進行"))}>{t("自作の進行")}：{savedProg.join(" ")}</button>}
          {playing && <button className={BTN2} onClick={stopProg}><LucideGlyph name="square" size={12} /> {t("停止")}</button>}
        </div>
      </Sect>
      <Sect title={t("自作の進行")}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm"><Switch checked={buildMode} onChange={setBuildMode} label={t("進行を作る")} />{buildMode ? t("作成中（コードを押して追加）") : t("進行を作る")}</label>
          <span className="font-mono text-sm">{builder.join(" ") || "—"}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} disabled={!builder.length} onClick={() => playProg(builder, t("自作の進行"))}><LucideGlyph name="play" size={11} /> {t("再生")}</button>
          <button className={BTN2} disabled={!builder.length} onClick={() => { setSavedProg([...builder]); addLog(t("進行を保存した")); }}>{t("保存")}</button>
          <button className={BTN2} disabled={!builder.length} onClick={() => setBuilder([])}>{t("クリア")}</button>
        </div>
      </Sect>
      <LogPanel appId="chordplay" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 3. Noise generator ---------------- */
type NoiseKind = "white" | "pink" | "brown" | "rain" | "wind" | "waves";
export function WhitegenApp() {
  const { log, addLog, clearLog } = useAppLog("whitegen");
  const [kind, setKind] = useLocal<NoiseKind>("webos.whitegen.kind.v1", "rain");
  const [vol, setVol] = useLocal("webos.whitegen.vol.v1", 40);
  const [timerMin, setTimerMin] = useLocal("webos.whitegen.timer.v1", 0);
  const [toneHz, setToneHz] = useLocal("webos.newmedia.whitegen.tone.v1", 6000);
  const [fade, setFade] = useLocal("webos.newmedia.whitegen.fade.v1", true);
  const [sway, setSway] = useLocal("webos.newmedia.whitegen.sway.v1", false);
  const [preset, setPreset] = useLocal<{ kind: NoiseKind; vol: number; toneHz: number } | null>("webos.newmedia.whitegen.preset.v1", null);
  const [playing, setPlaying] = useState(false);
  const [remain, setRemain] = useState(0);
  const nodeRef = useRef<{ src: AudioBufferSourceNode; gain: GainNode; extra: OscillatorNode[] } | null>(null);
  const timerRef = useRef<number | null>(null);
  const fadeRef = useRef<number | null>(null);
  const stop = () => {
    try { nodeRef.current?.src.stop(); } catch { /* noop */ }
    nodeRef.current?.extra.forEach((o) => { try { o.stop(); } catch { /* noop */ } });
    nodeRef.current = null;
    if (timerRef.current) clearTimeout(timerRef.current);
    if (fadeRef.current) clearTimeout(fadeRef.current);
    timerRef.current = null; fadeRef.current = null;
    setPlaying(false);
    setRemain(0);
  };
  const play = (k: NoiseKind, v: number) => {
    stop();
    if (!soundOn()) return;
    const ctx = audio();
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0, last2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (k === "brown" || k === "waves") { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
      else if (k === "pink" || k === "rain" || k === "wind") { last = last * 0.94 + w * 0.06; last2 = last2 * 0.98 + w * 0.02; d[i] = (w * 0.25 + last * 1.8 + last2) * 0.6; }
      else d[i] = w;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = k === "rain" ? 1100 : toneHz;
    const g = ctx.createGain();
    const target = v / 100 * 0.5;
    g.gain.setValueAtTime(fade ? 0.001 : target, ctx.currentTime);
    if (fade) g.gain.exponentialRampToValueAtTime(Math.max(0.001, target), ctx.currentTime + 2);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start();
    const extra: OscillatorNode[] = [];
    if (k === "waves" || sway) {
      const lfo = ctx.createOscillator(); lfo.frequency.value = k === "waves" ? 0.1 : 0.16;
      const lg = ctx.createGain(); lg.gain.value = target * 0.45;
      lfo.connect(lg).connect(g.gain); lfo.start(); extra.push(lfo);
    }
    if (k === "wind") {
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
      const lg = ctx.createGain(); lg.gain.value = 500;
      lfo.connect(lg).connect(f.frequency); lfo.start(); extra.push(lfo);
    }
    nodeRef.current = { src, gain: g, extra };
    setPlaying(true);
    addLog(t("再生"));
    if (timerMin > 0) {
      setRemain(timerMin * 60);
      if (fade) fadeRef.current = window.setTimeout(() => {
        if (nodeRef.current) {
          const c2 = audio();
          nodeRef.current.gain.gain.cancelScheduledValues(c2.currentTime);
          nodeRef.current.gain.gain.setTargetAtTime(0.001, c2.currentTime, 1);
        }
      }, Math.max(0, timerMin * 60000 - 3000));
      timerRef.current = window.setTimeout(stop, timerMin * 60000);
    }
  };
  useEffect(() => () => { try { nodeRef.current?.src.stop(); } catch { /* noop */ } if (timerRef.current) clearTimeout(timerRef.current); if (fadeRef.current) clearTimeout(fadeRef.current); }, []);
  useEffect(() => {
    if (!playing || remain <= 0) return;
    const id = window.setInterval(() => setRemain((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(id);
  }, [playing, remain > 0]);
  const kinds: { id: NoiseKind; label: string }[] = [
    { id: "white", label: t("ホワイトノイズ") }, { id: "pink", label: t("ピンクノイズ") },
    { id: "brown", label: t("ブラウンノイズ") }, { id: "rain", label: t("雨音風") },
    { id: "wind", label: t("風の音") }, { id: "waves", label: t("波の音") },
  ];
  return (
    <div className={ROOT}>
      <Head icon="droplets" title={t("ノイズ生成")} accent="bg-sky-600" />
      <div className="flex gap-2">
        <Kpi k={t("種類")} v={kinds.find((k) => k.id === kind)?.label ?? kind} />
        <Kpi k={t("音量")} v={String(vol)} />
        <Kpi k={t("タイマーの残り")} v={playing && remain > 0 ? `${Math.floor(remain / 60)}:${String(remain % 60).padStart(2, "0")}` : "—"} />
      </div>
      <div>
        <Tabs value={kind} onChange={(v) => { setKind(v); if (playing) play(v, vol); }} items={kinds.map((k) => ({ value: k.id, label: k.label }))} />
      </div>
      <label className={LBL}>{t("音量")} {vol}
        <input type="range" min={0} max={100} value={vol} onChange={(e) => { const v = parseInt(e.target.value); setVol(v); if (nodeRef.current) nodeRef.current.gain.gain.setTargetAtTime(v / 100 * 0.5, audio().currentTime, 0.1); }} />
      </label>
      <div className="flex gap-2">
        {[25, 55, 85].map((v) => (
          <button key={v} className={BTN2} onClick={() => { setVol(v); if (nodeRef.current) nodeRef.current.gain.gain.setTargetAtTime(v / 100 * 0.5, audio().currentTime, 0.1); }}>{v === 25 ? t("小") : v === 55 ? t("中") : t("大")}（{v}）</button>
        ))}
      </div>
      <label className={LBL}>{t("音の明るさ")} {toneHz}Hz
        <input type="range" min={400} max={12000} step={200} value={toneHz} onChange={(e) => setToneHz(parseInt(e.target.value))} />
      </label>
      <label className={LBL}>{t("スリープタイマー")}
        <select className={SEL} value={timerMin} onChange={(e) => setTimerMin(parseInt(e.target.value))}>
          <option value={0}>{t("オフ")}</option>
          {[15, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m}{t("分")}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <label className="flex items-center gap-2 text-sm"><Switch checked={fade} onChange={setFade} label={t("フェードイン・アウト")} />{t("フェードイン・アウト")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={sway} onChange={setSway} label={t("音量のゆらぎ")} />{t("音量のゆらぎ")}</label>
      </div>
      <div className="flex flex-wrap gap-2">
        {playing ? <button className={BTN2} onClick={stop}><LucideGlyph name="square" size={12} /> {t("停止")}</button> : <button className={BTN} onClick={() => play(kind, vol)}><LucideGlyph name="play" size={11} /> {t("再生")}</button>}
        <button className={BTN2} onClick={() => { setPreset({ kind, vol, toneHz }); addLog(t("設定を保存した")); }}>{t("今の設定を保存")}</button>
        {preset && <button className={BTN2} onClick={() => { setKind(preset.kind); setVol(preset.vol); setToneHz(preset.toneHz); if (playing) play(preset.kind, preset.vol); }}>{t("保存した設定を使う")}</button>}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("タイマーを設定すると、指定した時間が過ぎたら自動で止まります。")}</div>
      <LogPanel appId="whitegen" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 4. Sound board ---------------- */
function playSfx(id: string, gs = 1) {
  if (id === "applause") { for (let i = 0; i < 14; i++) noiseSrc("white", 0.06, Math.random() * 0.9, 0.22, 1500, 1.2, "bandpass", gs); }
  else if (id === "drumroll") { for (let i = 0; i < 18; i++) noiseSrc("white", 0.04, i * 0.055, 0.25, 1800, 0.8, "bandpass", gs); tone(150, 0.5, "sine", 0.15, 1.0, undefined, gs); }
  else if (id === "buzzer") tone(140, 0.7, "square", 0.25, 0, undefined, gs);
  else if (id === "ding") { tone(1318, 0.8, "sine", 0.25, 0, undefined, gs); tone(1760, 0.8, "sine", 0.12, 0.02, undefined, gs); }
  else if (id === "boing") tone(150, 0.45, "sine", 0.3, 0, 700, gs);
  else if (id === "whistle") { tone(2200, 0.5, "sine", 0.2, 0, 2600, gs); }
  else if (id === "pop") { tone(500, 0.12, "sine", 0.3, 0, 120, gs); noiseSrc("white", 0.05, 0, 0.2, 6000, 0.8, "highpass", gs); }
  else if (id === "fanfare") { [523, 523, 523, 659, 784].forEach((f, i) => tone(f, 0.35, "triangle", 0.22, i * 0.16, undefined, gs)); }
  else if (id === "fail") { tone(330, 0.3, "sawtooth", 0.15, 0, undefined, gs); tone(262, 0.3, "sawtooth", 0.15, 0.28, undefined, gs); tone(196, 0.55, "sawtooth", 0.15, 0.56, undefined, gs); }
  else if (id === "coin") { tone(988, 0.09, "square", 0.18, 0, undefined, gs); tone(1319, 0.5, "square", 0.18, 0.09, undefined, gs); }
}
type CustomSound = { name: string; url: string };
export function SoundboardApp() {
  const { log, addLog, clearLog } = useAppLog("soundboard");
  const rec = useMicRecorder();
  const [customName, setCustomName] = useLocal("webos.soundboard.name.v1", "");
  const [customUrl, setCustomUrl] = useLocal("webos.soundboard.url.v1", "");
  const [customs, setCustoms] = useLocal<CustomSound[]>("webos.newmedia.soundboard.customs.v1", []);
  const [vol, setVol] = useLocal("webos.newmedia.soundboard.vol.v1", 80);
  const [repeat, setRepeat] = useLocal("webos.newmedia.soundboard.repeat.v1", 1);
  const [favs, setFavs] = useLocal<string[]>("webos.newmedia.soundboard.favs.v1", []);
  const [favOnly, setFavOnly] = useState(false);
  const [big, setBig] = useState(false);
  const [counts, setCounts] = useLocal<Record<string, number>>("webos.newmedia.soundboard.counts.v1", {});
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const items: { id: string; label: string }[] = [
    { id: "applause", label: t("拍手") }, { id: "drumroll", label: t("ドラムロール") }, { id: "buzzer", label: t("ブザー") },
    { id: "ding", label: t("チーン") }, { id: "boing", label: t("ボヨン") }, { id: "whistle", label: t("ホイッスル") },
    { id: "pop", label: t("ポップ") }, { id: "fanfare", label: t("ファンファーレ") }, { id: "fail", label: t("失敗音") }, { id: "coin", label: t("コイン音") },
  ];
  const playItem = (id: string, label: string) => {
    for (let i = 0; i < repeat; i++) window.setTimeout(() => playSfx(id, vol / 100), i * 900);
    setCounts((c) => ({ ...c, [id]: (c[id] ?? 0) + 1 }));
    addLog(label);
  };
  const playCustom = (c: CustomSound) => {
    if (audioRef.current) { audioRef.current.src = c.url; audioRef.current.volume = vol / 100; void audioRef.current.play().catch(() => undefined); }
    addLog(c.name || t("カスタム音"));
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT" || (e.target as HTMLElement)?.tagName === "TEXTAREA") return;
      const idx = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].indexOf(e.key);
      if (idx >= 0 && items[idx]) playItem(items[idx].id, items[idx].label);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vol, repeat]);
  const shown = items.filter((it) => !favOnly || favs.includes(it.id));
  const totalPlays = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <div className={ROOT}>
      <Head icon="volume-2" title={t("サウンドボード")} accent="bg-violet-600" />
      <div className="flex gap-2">
        <Kpi k={t("音の数")} v={String(items.length + customs.length + (customUrl ? 1 : 0))} />
        <Kpi k={t("押した回数")} v={String(totalPlays)} />
        <Kpi k={t("連続再生")} v={`${repeat}${t("回")}`} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className={LBL}>{t("音量")} {vol}
          <input type="range" min={0} max={100} value={vol} onChange={(e) => setVol(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("連続再生")}
          <select className={SEL} value={repeat} onChange={(e) => setRepeat(parseInt(e.target.value))}>
            {[1, 2, 3].map((n) => <option key={n} value={n}>{n}{t("回")}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={favOnly} onChange={setFavOnly} label={"★ " + t("お気に入りだけ")} /><LucideGlyph name="star" size={12} color="#f59e0b" /> {t("お気に入りだけ")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={big} onChange={setBig} label={t("大きく表示")} />{t("大きく表示")}</label>
        <button className={BTN2} onClick={() => { const it = items[Math.floor(Math.random() * items.length)]; playItem(it.id, it.label); }}><LucideGlyph name="dices" size={14} /> {t("ランダム")}</button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {shown.map((it, i) => (
          <span key={it.id} className="relative">
            <button className={BTN2 + (big ? " w-full py-8 text-xl" : " w-full py-4 text-base")} onClick={() => playItem(it.id, it.label)}>
              {it.label}
              <span className="block text-[10px] text-slate-500 dark:text-slate-400">{items.indexOf(it) === 9 ? "0" : String(items.indexOf(it) + 1)} · {counts[it.id] ?? 0}{t("回")}</span>
            </button>
            <button className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/80 text-xs hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" aria-label={it.label}
              onClick={() => setFavs((f) => f.includes(it.id) ? f.filter((x) => x !== it.id) : [...f, it.id])}>{<LucideGlyph name="star" size={14} color={(favs.includes(it.id)) ? "#f59e0b" : "#cbd5e1"} />}</button>
          </span>
        ))}
        {customUrl && (
          <button className={BTN + (big ? " py-8 text-xl" : " py-4 text-base")} onClick={() => playCustom({ name: customName, url: customUrl })}>
            {customName || t("カスタム音")}
          </button>
        )}
        {customs.map((c, i) => (
          <span key={i} className="relative">
            <button className={BTN + (big ? " w-full py-8 text-xl" : " w-full py-4 text-base")} onClick={() => playCustom(c)}>{c.name || t("カスタム音")}</button>
            <button className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/80 text-xs hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" aria-label={c.name}
              onClick={() => setCustoms((cs) => cs.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
          </span>
        ))}
      </div>
      <audio ref={audioRef} className="hidden" />
      <Sect title={t("カスタム音を録音")}>
        <label className={LBL}>{t("ボタンの名前")}
          <input className={IN} value={customName} onChange={(e) => setCustomName(e.target.value)} placeholder={t("カスタム音")} />
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
          {rec.recording
            ? <button className={BTN2} onClick={rec.stop}><LucideGlyph name="square" size={12} /> {t("録音停止")}</button>
            : <button className={BTN} onClick={rec.start}><LucideGlyph name="mic" size={13} /> {t("録音開始")}</button>}
          {rec.url && <button className={BTN2} onClick={() => setCustomUrl(rec.url)}>{t("この録音を割り当てる")}</button>}
          {rec.url && <button className={BTN2} disabled={customs.length >= 3} onClick={() => { setCustoms((cs) => [...cs, { name: customName, url: rec.url }].slice(-3)); addLog(t("カスタム音を追加した")); }}>{t("スロットに追加")}</button>}
        </div>
        {rec.err && <div className="mt-2 text-sm text-amber-600 dark:text-amber-300">{rec.err}</div>}
        {rec.url && <audio className="mt-2 w-full" controls src={rec.url} />}
        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("キーボードの1〜0キーでも音を鳴らせます。スロットは最大3つです。")}</div>
      </Sect>
      <LogPanel appId="soundboard" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 5. Voice changer ---------------- */
export function VoicefxApp() {
  const { log, addLog, clearLog } = useAppLog("voicefx");
  const rec = useMicRecorder();
  const [mode, setMode] = useLocal("webos.voicefx.mode.v1", "high");
  const [speed, setSpeed] = useLocal("webos.newmedia.voicefx.speed.v1", 1);
  const [keepPitch, setKeepPitch] = useLocal("webos.newmedia.voicefx.keeppitch.v1", false);
  const [robotHz, setRobotHz] = useLocal("webos.newmedia.voicefx.robothz.v1", 30);
  const [takes, setTakes] = useState<string[]>([]);
  const [recSec, setRecSec] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => { if (rec.url) setTakes((tk) => [rec.url, ...tk].slice(0, 3)); }, [rec.url]);
  useEffect(() => {
    if (!rec.recording) { setRecSec(0); return; }
    const id = window.setInterval(() => setRecSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [rec.recording]);
  const currentUrl = takes[0] ?? rec.url;
  const decode = async (url: string) => {
    const ctx = audio();
    return ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
  };
  const playFx = async () => {
    if (!currentUrl) return;
    addLog(t("効果つきで再生"));
    if (mode === "robot" || mode === "echo" || mode === "reverse") {
      try {
        const ctx = audio();
        const buf = await decode(currentUrl);
        const src = ctx.createBufferSource();
        if (mode === "reverse") {
          const rev = ctx.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
          for (let ch = 0; ch < buf.numberOfChannels; ch++) {
            const d = buf.getChannelData(ch), r = rev.getChannelData(ch);
            for (let i = 0; i < buf.length; i++) r[i] = d[buf.length - 1 - i];
          }
          src.buffer = rev;
        } else src.buffer = buf;
        if (mode === "robot") {
          const mod = ctx.createOscillator(); mod.frequency.value = robotHz;
          const modGain = ctx.createGain(); modGain.gain.value = 1;
          const carrier = ctx.createGain(); carrier.gain.value = 0;
          mod.connect(modGain).connect(carrier.gain);
          src.connect(carrier).connect(ctx.destination);
          mod.start(); src.start();
          src.onended = () => { try { mod.stop(); } catch { /* noop */ } };
        } else if (mode === "echo") {
          const delay = ctx.createDelay(1); delay.delayTime.value = 0.25;
          const fb = ctx.createGain(); fb.gain.value = 0.35;
          const wet = ctx.createGain(); wet.gain.value = 0.5;
          src.connect(ctx.destination);
          src.connect(delay); delay.connect(fb).connect(delay); delay.connect(wet).connect(ctx.destination);
          src.start();
        } else src.connect(ctx.destination), src.start();
        return;
      } catch { /* fall through to plain playback */ }
    }
    const el = audioRef.current;
    if (el) {
      el.src = currentUrl;
      el.playbackRate = (mode === "high" ? 1.6 : mode === "low" ? 0.6 : 1) * speed;
      (el as unknown as { preservesPitch: boolean }).preservesPitch = keepPitch;
      (el as unknown as { mozPreservesPitch?: boolean }).mozPreservesPitch = keepPitch;
      void el.play().catch(() => undefined);
    }
  };
  const modes: [string, string][] = [
    ["high", t("高い声")], ["low", t("低い声")], ["robot", t("ロボット風")], ["echo", t("エコー")], ["reverse", t("逆再生")], ["normal", t("そのまま")],
  ];
  return (
    <div className={ROOT}>
      <Head icon="mic" title={t("ボイスチェンジャー")} accent="bg-pink-600" />
      <div className="flex gap-2">
        <Kpi k={t("録音時間")} v={rec.recording ? `${recSec}${t("秒")}` : "—"} />
        <Kpi k={t("保存した録音")} v={`${takes.length} / 3`} />
        <Kpi k={t("声の種類")} v={modes.find((m) => m[0] === mode)?.[1] ?? mode} />
      </div>
      <div className="flex flex-wrap gap-2">
        {rec.recording
          ? <button className={BTN2} onClick={rec.stop}><LucideGlyph name="square" size={12} /> {t("録音停止")}</button>
          : <button className={BTN} onClick={rec.start}><LucideGlyph name="mic" size={13} /> {t("録音開始")}</button>}
        {rec.recording && <span className="self-center text-sm text-rose-300"><LucideGlyph name="circle" size={10} /> REC {recSec}{t("秒")}</span>}
      </div>
      {rec.err && <div className="text-sm text-amber-600 dark:text-amber-300">{rec.err}</div>}
      {currentUrl && <audio ref={audioRef} className="w-full" controls src={currentUrl} />}
      {!currentUrl && <audio ref={audioRef} className="hidden" />}
      {takes.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {takes.map((u, i) => (
            <button key={i} className={u === currentUrl ? BTN : BTN2} onClick={() => setTakes((tk) => [u, ...tk.filter((x) => x !== u)])}>{t("録音")}{i + 1}</button>
          ))}
        </div>
      )}
      <div className={LBL}>{t("声の種類")}</div>
      <div>
        <Tabs value={mode} onChange={setMode} items={modes.map(([id, label]) => ({ value: id, label }))} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("再生速度")} ×{speed.toFixed(1)}
          <input type="range" min={0.5} max={2} step={0.1} value={speed} onChange={(e) => setSpeed(parseFloat(e.target.value))} />
        </label>
        <label className={LBL}>{t("ロボットの速さ")} {robotHz}Hz
          <input type="range" min={10} max={80} value={robotHz} onChange={(e) => setRobotHz(parseInt(e.target.value))} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="flex items-center gap-2 text-sm"><Switch checked={keepPitch} onChange={setKeepPitch} label={t("ピッチを保つ")} />{t("ピッチを保つ")}</label>
        <button className={BTN} disabled={!currentUrl} onClick={playFx}><LucideGlyph name="play" size={11} /> {t("効果つきで再生")}</button>
        {currentUrl && <a className={BTN2} href={currentUrl} download="voice.webm"><LucideGlyph name="save" size={13} /> {t("録音を保存")}</a>}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("録音した声のピッチを変えて再生します。録音は端末の外に出ません。")}</div>
      <LogPanel appId="voicefx" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 6. Morse flash ---------------- */
const MORSE: Record<string, string> = {
  A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....", I: "..", J: ".---",
  K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.", S: "...", T: "-",
  U: "..-", V: "...-", W: ".--", X: "-..-", Y: "-.--", Z: "--..",
  "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-", "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.",
  "ア": "--.--", "イ": ".-", "ウ": "..-", "エ": "-.---", "オ": ".-...", "カ": ".-..", "キ": "-.-..", "ク": "...-", "ケ": "-.----", "コ": "----",
  "サ": "-.-.-", "シ": "--.-.", "ス": "---.-", "セ": ".---.", "ソ": "---.", "タ": "-.", "チ": "..-.", "ツ": ".--.", "テ": ".-.--", "ト": "..-..",
  "ナ": ".-.", "ニ": "-.-.", "ヌ": "....", "ネ": "--.-", "ノ": "..--", "ハ": "-...", "ヒ": "--..-", "フ": "--..", "ヘ": ".", "ホ": "-..",
  "マ": "-..-", "ミ": "..-.-", "ム": "-", "メ": "-...-", "モ": "-..-.", "ヤ": ".--", "ユ": "-..--", "ヨ": "--", "ラ": "...", "リ": "--.",
  "ル": "-.--.", "レ": "---", "ロ": ".-.-", "ワ": "-.-", "ヲ": ".---", "ン": ".-.-.",
};
const MORSE_REV: Record<string, string> = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
export function morseOf(text: string): string {
  return text.toUpperCase().split("").map((ch) => ch === " " || ch === "　" ? "/" : (MORSE[ch] ?? "")).filter(Boolean).join(" ");
}
export function SignalflashApp() {
  const { log, addLog, clearLog } = useAppLog("signalflash");
  const [text, setText] = useLocal("webos.signalflash.text.v1", "SOS");
  const [wpm, setWpm] = useLocal("webos.signalflash.wpm.v1", 12);
  const [color, setColor] = useLocal("webos.newmedia.signalflash.color.v1", "#fde68a");
  const [repeat, setRepeat] = useLocal("webos.newmedia.signalflash.repeat.v1", false);
  const [flash, setFlash] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [nowChar, setNowChar] = useState("");
  const [progress, setProgress] = useState("");
  const [decodeIn, setDecodeIn] = useState("");
  const timers = useRef<number[]>([]);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const stop = () => { timers.current.forEach((id) => clearTimeout(id)); timers.current = []; setFlash(false); setPlaying(false); setNowChar(""); setProgress(""); };
  const play = () => {
    stop();
    const unit = 1200 / Math.max(5, wpm);
    const seq: { on: boolean; dur: number; ch: string }[] = [];
    const chars = text.toUpperCase().split("");
    chars.forEach((ch) => {
      if (ch === " " || ch === "　") { seq.push({ on: false, dur: unit * 7, ch }); return; }
      const code = MORSE[ch];
      if (!code) return;
      for (const s of code) seq.push({ on: true, dur: s === "." ? unit : unit * 3, ch }, { on: false, dur: unit, ch });
      seq.push({ on: false, dur: unit * 2, ch });
    });
    if (!seq.length) return;
    setPlaying(true);
    addLog(`${t("送信")}：${text}`);
    const totalChars = chars.filter((c) => MORSE[c]).length;
    let at = 0;
    let seen = 0;
    seq.forEach((seg) => {
      const startAt = at;
      timers.current.push(window.setTimeout(() => {
        setFlash(seg.on);
        setNowChar(seg.ch);
        if (seg.on) { seen++; setProgress(`${Math.min(totalChars, Math.ceil(seen / 2))} / ${totalChars}`); tone(700, seg.dur / 1000, "sine", 0.18); }
      }, startAt));
      at += seg.dur;
    });
    timers.current.push(window.setTimeout(() => { if (repeat) play(); else stop(); }, at + 100));
  };
  useEffect(() => () => { timers.current.forEach((id) => clearTimeout(id)); }, []);
  const normalizedDecode = decodeIn.trim().replace(/・/g, ".").replace(/[－―−]/g, "-");
  const decoded = normalizedDecode
    ? normalizedDecode.split(/\s+/).map((tok) => tok === "/" ? " " : (MORSE_REV[tok] ?? "?")).join("")
    : "";
  const presets = ["SOS", "タスケテ", "アリガトウ", "OK", "HELP"];
  return (
    <div className={ROOT}>
      <Head icon="flashlight" title={t("信号フラッシュ")} accent="bg-amber-500" />
      <div ref={boxRef} className="flex h-44 items-center justify-center rounded-2xl text-5xl font-bold transition-colors ring-1 ring-slate-700"
        style={flash ? { background: color, color: "#0f172a" } : { background: "#0f172a", color: "#64748b" }}>
        {nowChar || "・"}
      </div>
      <div className="flex gap-2">
        <Kpi k={t("進み具合")} v={progress || "—"} />
        <Kpi k={t("速度")} v={`${wpm} WPM`} />
        <Kpi k={t("符号")} v={morseOf(text).slice(0, 18) || "—"} />
      </div>
      <label className={LBL}>{t("送るテキスト")}
        <input className={IN} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <button key={p} className={BTN2} onClick={() => setText(p)}>{p}</button>
        ))}
      </div>
      <div className="font-mono text-sm text-slate-300">{morseOf(text) || "—"}</div>
      <label className={LBL}>{t("速度")} {wpm} WPM
        <input type="range" min={5} max={30} value={wpm} onChange={(e) => setWpm(parseInt(e.target.value))} />
      </label>
      <div>
        <Tabs value={String(wpm)} onChange={(v) => setWpm(Number(v))} items={[8, 12, 20].map((w) => ({ value: String(w), label: w === 8 ? t("ゆっくり") : w === 12 ? t("ふつう") : t("速い") }))} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={LBL}>{t("点滅の色")}</span>
        {["#fde68a", "#ffffff", "#fca5a5", "#86efac", "#93c5fd"].map((c) => (
          <button key={c} className={`h-8 w-8 rounded-full ${color === c ? "ring-2 ring-slate-900 dark:ring-white" : ""}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />
        ))}
        <label className="flex items-center gap-2 text-sm"><Switch checked={repeat} onChange={setRepeat} label={t("繰り返し")} />{t("繰り返し")}</label>
      </div>
      <div className="flex flex-wrap gap-2">
        {playing ? <button className={BTN2} onClick={stop}><LucideGlyph name="square" size={12} /> {t("停止")}</button> : <button className={BTN} onClick={play}><LucideGlyph name="play" size={11} /> {t("送信")}</button>}
        <button className={BTN2} onClick={() => { setText("SOS"); }}>{t("SOSを送る")}</button>
        <button className={BTN2} onClick={() => { void boxRef.current?.requestFullscreen?.().catch(() => undefined); }}>{t("全画面")}</button>
      </div>
      <Sect title={t("モールス符号を読み取る")}>
        <label className={LBL}>{t("符号を入力（・と－、文字の間は空白）")}
          <input className={IN} value={decodeIn} onChange={(e) => setDecodeIn(e.target.value)} placeholder="... --- ..." />
        </label>
        <div className="mt-1 font-mono text-lg">{decoded || "—"}</div>
      </Sect>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("英数字とカタカナに対応しています。画面の点滅と音でモールス信号を送ります。")}</div>
      <LogPanel appId="signalflash" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 7. Slideshow ---------------- */
type SlideItem = { url: string; name: string; size: number };
export function SlideshowApp() {
  const { log, addLog, clearLog } = useAppLog("slideshow");
  const [items, setItems] = useState<SlideItem[]>([]);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [sec, setSec] = useLocal("webos.slideshow.sec.v1", 3);
  const [shuffle, setShuffle] = useLocal("webos.newmedia.slideshow.shuffle.v1", false);
  const [fade, setFade] = useLocal("webos.newmedia.slideshow.fade.v1", true);
  const [fit, setFit] = useLocal("webos.newmedia.slideshow.fit.v1", "contain");
  const [showName, setShowName] = useLocal("webos.newmedia.slideshow.name.v1", true);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const nextIdx = (cur: number) => {
    if (items.length < 2) return cur;
    if (shuffle) { let n = cur; while (n === cur) n = Math.floor(Math.random() * items.length); return n; }
    return (cur + 1) % items.length;
  };
  useEffect(() => {
    if (!playing || items.length < 2) return;
    const id = window.setInterval(() => setIdx((i) => nextIdx(i)), Math.max(1, sec) * 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, items.length, sec, shuffle]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (!items.length) return;
      if (e.key === "ArrowRight") setIdx((idx + 1) % items.length);
      if (e.key === "ArrowLeft") setIdx((idx - 1 + items.length) % items.length);
      if (e.key === " ") { e.preventDefault(); setPlaying((p) => !p); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [items.length, idx]);
  const onFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added = Array.from(files).map((f) => ({ url: URL.createObjectURL(f), name: f.name, size: f.size }));
    // Append to the current list (the hint text promises adding); only
    // jump back to the first slide when the list was empty.
    if (items.length === 0) setIdx(0);
    setItems((prev) => [...prev, ...added]);
    addLog(`${t("画像を選んだ")}：${files.length}`);
  };
  const cur = items[Math.min(idx, items.length - 1)];
  const totalKb = Math.round(items.reduce((a, b) => a + b.size, 0) / 1024);
  return (
    <div className={ROOT}>
      <Head icon="image" title={t("スライドショー")} accent="bg-emerald-600" />
      <label className={LBL}>{t("画像を選ぶ")}
        <input className={IN} type="file" accept="image/*" multiple onChange={(e) => onFiles(e.target.files)} />
      </label>
      <div ref={boxRef}
        className="relative flex min-h-56 flex-1 items-center justify-center rounded-2xl bg-black"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); onFiles(e.dataTransfer.files); }}>
        {cur
          ? <img key={cur.url + idx} src={cur.url} alt="" className={`max-h-full max-w-full ${fit === "cover" ? "h-full w-full object-cover" : "object-contain"} ${fade ? "animate-[fadein_.5s_ease]" : ""}`} />
          : <div className="p-6 text-sm text-slate-500 dark:text-slate-400">{t("画像を選ぶとここに表示されます")}</div>}
        {cur && showName && <div className="absolute bottom-1 left-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">{cur.name}</div>}
        {items.length > 1 && <div className="absolute bottom-1 right-2 h-1.5 w-24 overflow-hidden rounded bg-white/20"><div className="h-full bg-white/80" style={{ width: `${((idx + 1) / items.length) * 100}%` }} /></div>}
      </div>
      {items.length > 0 && (
        <>
          <div className="flex gap-2">
            <Kpi k={t("枚数")} v={String(items.length)} />
            <Kpi k={t("合計サイズ")} v={`${totalKb} KB`} />
            <Kpi k={t("切り替え間隔")} v={`${sec}${t("秒")}`} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button className={BTN2} onClick={() => setIdx((idx - 1 + items.length) % items.length)}><LucideGlyph name="chevron-left" size={13} /> {t("前へ")}</button>
            {playing ? <button className={BTN2} onClick={() => setPlaying(false)}><LucideGlyph name="pause" size={13} /> {t("一時停止")}</button> : <button className={BTN} onClick={() => setPlaying(true)}><LucideGlyph name="play" size={11} /> {t("再生")}</button>}
            <button className={BTN2} onClick={() => setIdx(nextIdx(idx))}>{t("次へ")} <LucideGlyph name="chevron-right" size={13} /></button>
            <button className={BTN2} onClick={() => { void boxRef.current?.requestFullscreen?.().catch(() => undefined); }}>{t("全画面")}</button>
            <button className={BTN2} onClick={() => { const curIdx = Math.min(idx, items.length - 1); const rest = items.filter((_, j) => j !== curIdx); setItems(rest); setIdx(Math.max(0, Math.min(curIdx, rest.length - 1))); if (rest.length < 2) setPlaying(false); }}><LucideGlyph name="trash-2" size={13} /> {t("この画像を外す")}</button>
            <span className="text-sm text-slate-500 dark:text-slate-400">{idx + 1} / {items.length}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="flex items-center gap-2 text-sm"><Switch checked={shuffle} onChange={setShuffle} label={t("シャッフル")} />{t("シャッフル")}</label>
            <label className="flex items-center gap-2 text-sm"><Switch checked={fade} onChange={setFade} label={t("フェード")} />{t("フェード")}</label>
            <label className="flex items-center gap-2 text-sm"><Switch checked={showName} onChange={setShowName} label={t("ファイル名を表示")} />{t("ファイル名を表示")}</label>
            <Tabs value={fit} onChange={setFit} items={[
              { value: "cover", label: t("画面いっぱいに表示") },
              { value: "contain", label: t("写真全体を表示") },
            ]} />
          </div>
          <label className={LBL}>{t("切り替え間隔")} {sec}{t("秒")}
            <input type="range" min={1} max={15} value={sec} onChange={(e) => setSec(parseInt(e.target.value))} />
          </label>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("画像をドラッグ＆ドロップでも追加できます。キーボードの左右キーとスペースでも操作できます。")}</div>
        </>
      )}
      <LogPanel appId="slideshow" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 8. Photo frame ---------------- */
export function PhotoframeApp() {
  const WEEKDAYS = [t("日曜日"), t("月曜日"), t("火曜日"), t("水曜日"), t("木曜日"), t("金曜日"), t("土曜日")];
  const { log, addLog, clearLog } = useAppLog("photoframe");
  const [urls, setUrls] = useState<string[]>([]);
  const [idx, setIdx] = useState(0);
  const [now, setNow] = useState(new Date());
  const [sec, setSec] = useLocal("webos.photoframe.sec.v1", 10);
  const [showSec, setShowSec] = useLocal("webos.newmedia.photoframe.showsec.v1", false);
  const [hour12, setHour12] = useLocal("webos.newmedia.photoframe.hour12.v1", false);
  const [fontSize, setFontSize] = useLocal("webos.newmedia.photoframe.font.v1", 72);
  const [shuffle, setShuffle] = useLocal("webos.newmedia.photoframe.shuffle.v1", false);
  const [dim, setDim] = useLocal("webos.newmedia.photoframe.dim.v1", 20);
  const [fit, setFit] = useLocal("webos.newmedia.photoframe.fit.v1", "cover");
  const [clockColor, setClockColor] = useLocal("webos.newmedia.photoframe.color.v1", "#ffffff");
  const [dateFmt, setDateFmt] = useLocal("webos.newmedia.photoframe.datefmt.v1", "ymd");
  const [clockPos, setClockPos] = useLocal("webos.newmedia.photoframe.clockpos.v1", "center");
  const [blurBg, setBlurBg] = useLocal("webos.newmedia.photoframe.blurbg.v1", true);
  useEffect(() => { const id = window.setInterval(() => setNow(new Date()), 1000); return () => clearInterval(id); }, []);
  useEffect(() => {
    if (urls.length < 2) return;
    const id = window.setInterval(() => setIdx((i) => {
      if (shuffle) { let n = i; while (n === i) n = Math.floor(Math.random() * urls.length); return n; }
      return (i + 1) % urls.length;
    }), Math.max(2, sec) * 1000);
    return () => clearInterval(id);
  }, [urls.length, sec, shuffle]);
  let hh = now.getHours();
  const ampm = hh >= 12 ? "PM" : "AM";
  if (hour12) hh = hh % 12 === 0 ? 12 : hh % 12;
  const hhS = String(hh).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  const dateStr = dateFmt === "jp"
    ? `${now.getFullYear()}${t("年")}${now.getMonth() + 1}${t("月")}${now.getDate()}${t("日")} ${WEEKDAYS[now.getDay()]}`
    : `${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()} ${WEEKDAYS[now.getDay()]}`;
  const curUrl = urls.length ? urls[Math.min(idx, urls.length - 1)] : "";
  return (
    <div className={ROOT}>
      <Head icon="clock" title={t("フォトフレーム")} accent="bg-indigo-600" />
      <label className={LBL}>{t("画像を選ぶ")}
        <input className={IN} type="file" accept="image/*" multiple onChange={(e) => { if (e.target.files) { setUrls(Array.from(e.target.files).map((f) => URL.createObjectURL(f))); setIdx(0); addLog(t("画像を選んだ")); } }} />
      </label>
      <div className={`relative flex min-h-64 flex-1 justify-center overflow-hidden rounded-2xl bg-black ${clockPos === "bottom" ? "items-end pb-6" : "items-center"}`}>
        {urls.length && fit === "contain" && blurBg
          ? <img src={curUrl} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover blur-xl" style={{ opacity: 0.7 - dim / 250 }} />
          : null}
        {urls.length
          ? <img src={curUrl} alt="" className={`absolute inset-0 h-full w-full ${fit === "cover" ? "object-cover" : "object-contain"}`} style={{ opacity: 1 - dim / 200 }} />
          : null}
        <div className="absolute inset-0" style={{ background: `rgba(0,0,0,${dim / 200})` }} />
        <div className="relative text-center" style={{ textShadow: "0 2px 12px rgba(0,0,0,0.9)", color: clockColor }}>
          <div className="font-mono font-bold" style={{ fontSize }}>{hour12 ? `${ampm} ` : ""}{hhS}:{mm}{showSec ? `:${ss}` : ""}</div>
          <div className="mt-1 text-lg">{dateStr}</div>
          {!urls.length && <div className="mt-3 text-sm text-slate-300">{t("写真を選ぶと背景に表示されます")}</div>}
        </div>
        {urls.length > 1 && (
          <div className="absolute bottom-2 right-3 flex items-center gap-2">
            <button className="rounded-full bg-black/60 px-2 py-0.5 text-white" onClick={() => setIdx((idx - 1 + urls.length) % urls.length)}><LucideGlyph name="chevron-left" size={14} /></button>
            <span className="rounded bg-black/60 px-2 py-0.5 font-mono text-xs text-white">{Math.min(idx, urls.length - 1) + 1} / {urls.length}</span>
            <button className="rounded-full bg-black/60 px-2 py-0.5 text-white" onClick={() => setIdx((idx + 1) % urls.length)}><LucideGlyph name="chevron-right" size={14} /></button>
          </div>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("時計の文字サイズ")} {fontSize}px
          <input type="range" min={40} max={120} value={fontSize} onChange={(e) => setFontSize(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("写真を暗くする")} {dim}%
          <input type="range" min={0} max={80} value={dim} onChange={(e) => setDim(parseInt(e.target.value))} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="flex items-center gap-2 text-sm"><Switch checked={showSec} onChange={setShowSec} label={t("秒を表示")} />{t("秒を表示")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={hour12} onChange={setHour12} label={t("12時間表示")} />{t("12時間表示")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={shuffle} onChange={setShuffle} label={t("シャッフル")} />{t("シャッフル")}</label>
        <Tabs value={fit} onChange={setFit} items={[
          { value: "cover", label: t("画面いっぱいに表示") },
          { value: "contain", label: t("写真全体を表示") },
        ]} />
        <label className="flex items-center gap-2 text-sm"><Switch checked={blurBg} onChange={setBlurBg} label={t("ぼかし背景")} />{t("ぼかし背景")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={dateFmt === "jp"} onChange={(v) => setDateFmt(v ? "jp" : "ymd")} label={t("日付を漢字で表示")} />{t("日付を漢字で表示")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={clockPos === "bottom"} onChange={(v) => setClockPos(v ? "bottom" : "center")} label={t("時計を下に表示")} />{t("時計を下に表示")}</label>
        {["#ffffff", "#fde68a", "#93c5fd", "#fda4af"].map((c) => (
          <button key={c} className={`h-8 w-8 rounded-full ${clockColor === c ? "ring-2 ring-slate-900 dark:ring-white" : ""}`} style={{ background: c }} onClick={() => setClockColor(c)} aria-label={c} />
        ))}
      </div>
      {urls.length > 1 && (
        <label className={LBL}>{t("写真の切り替え")} {sec}{t("秒")}
          <input type="range" min={3} max={60} value={sec} onChange={(e) => setSec(parseInt(e.target.value))} />
        </label>
      )}
      <LogPanel appId="photoframe" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 9. Pixel camera ---------------- */
type Palette = "color" | "gray" | "game" | "mono";
const GAME_COLORS: [number, number, number][] = [[15, 56, 15], [48, 98, 48], [139, 172, 15], [155, 188, 15]];
export function PixelcamApp() {
  const { log, addLog, clearLog } = useAppLog("pixelcam");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const cam = useCamera(videoRef, "user");
  const [pixels, setPixels] = useLocal("webos.pixelcam.pixels.v1", 48);
  const [palette, setPalette] = useLocal<Palette>("webos.newmedia.pixelcam.palette.v1", "color");
  const [dither, setDither] = useLocal("webos.newmedia.pixelcam.dither.v1", false);
  const [bright, setBright] = useLocal("webos.newmedia.pixelcam.bright.v1", 100);
  const [contrast, setContrast] = useLocal("webos.newmedia.pixelcam.contrast.v1", 100);
  const [flip, setFlip] = useLocal("webos.newmedia.pixelcam.flip.v1", false);
  const [square, setSquare] = useLocal("webos.newmedia.pixelcam.square.v1", false);
  const [gallery, setGallery] = useLocal<string[]>("webos.newmedia.pixelcam.gallery.v1", []);
  const [imgUrl, setImgUrl] = useState("");
  const [viewSaved, setViewSaved] = useState("");
  const [drawn, setDrawn] = useState(false);
  const render = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    const src: HTMLVideoElement | HTMLImageElement | null = imgUrl ? imgRef.current : videoRef.current;
    if (!src) return;
    const sw0 = src instanceof HTMLVideoElement ? src.videoWidth : src.naturalWidth;
    const sh0 = src instanceof HTMLVideoElement ? src.videoHeight : src.naturalHeight;
    if (!sw0 || !sh0) return;
    let sx = 0, sy = 0, sw = sw0, sh = sh0;
    if (square) { const m = Math.min(sw0, sh0); sx = (sw0 - m) / 2; sy = (sh0 - m) / 2; sw = m; sh = m; }
    const w = Math.max(8, pixels);
    const h = Math.max(8, Math.round(w * sh / sw));
    const tmp = document.createElement("canvas");
    tmp.width = w; tmp.height = h;
    const tctx = tmp.getContext("2d");
    if (!tctx) return;
    tctx.filter = `brightness(${bright}%) contrast(${contrast}%)`;
    if (flip) { tctx.translate(w, 0); tctx.scale(-1, 1); }
    tctx.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
    if (palette !== "color") {
      const img = tctx.getImageData(0, 0, w, h);
      const d = img.data;
      const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        let lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (dither) lum += ((bayer[(y % 4) * 4 + (x % 4)] / 16) - 0.5) * 64;
        lum = Math.max(0, Math.min(255, lum));
        if (palette === "gray") { d[i] = d[i + 1] = d[i + 2] = lum; }
        else if (palette === "game") {
          const c = GAME_COLORS[Math.min(3, Math.floor(lum / 64))];
          d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
        } else {
          const v = lum >= 128 ? 255 : 0;
          d[i] = d[i + 1] = d[i + 2] = v;
        }
      }
      tctx.putImageData(img, 0, 0);
    }
    cv.width = w * 12; cv.height = h * 12;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tmp, 0, 0, cv.width, cv.height);
    setDrawn(true);
  };
  useEffect(() => {
    if (!cam.on) return;
    const id = window.setInterval(render, 200);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam.on, pixels, imgUrl, palette, dither, bright, contrast, flip, square]);
  const saveToGallery = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    const th = document.createElement("canvas");
    const scale = Math.min(1, 96 / cv.width);
    th.width = Math.max(1, Math.round(cv.width * scale)); th.height = Math.max(1, Math.round(cv.height * scale));
    th.getContext("2d")?.drawImage(cv, 0, 0, th.width, th.height);
    setGallery((g) => [th.toDataURL("image/png"), ...g].slice(0, 6));
    addLog(t("ギャラリーに保存した"));
  };
  const palettes: { id: Palette; label: string }[] = [
    { id: "color", label: t("フルカラー") }, { id: "gray", label: t("グレースケール") },
    { id: "game", label: t("ゲーム風4色") }, { id: "mono", label: t("白黒") },
  ];
  return (
    <div className={ROOT}>
      <Head icon="camera" title={t("ドット絵カメラ")} accent="bg-teal-600" />
      <div className="flex flex-wrap gap-2">
        {cam.on ? <button className={BTN2} onClick={cam.stop}><LucideGlyph name="square" size={12} /> {t("カメラを停止")}</button> : <button className={BTN} onClick={cam.start}><LucideGlyph name="camera" size={13} /> {t("カメラを開始")}</button>}
        <button className={BTN2} onClick={cam.switchFacing}><LucideGlyph name="refresh-cw" size={13} /> {t("カメラ切替")}</button>
        <label className={BTN2 + " cursor-pointer"}>{t("画像を選ぶ")}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setImgUrl(URL.createObjectURL(f)); setDrawn(false); setViewSaved(""); } }} />
        </label>
        {imgUrl && <button className={BTN2} onClick={render}>{t("変換する")}</button>}
        {drawn && <button className={BTN} onClick={() => saveCanvas(canvasRef.current, "pixel.png")}><LucideGlyph name="save" size={13} /> {t("PNGで保存")}</button>}
        {drawn && <button className={BTN2} onClick={saveToGallery}>{t("ギャラリーに保存")}</button>}
      </div>
      {cam.err && <div className="text-sm text-amber-600 dark:text-amber-300">{cam.err}</div>}
      <video ref={videoRef} className={cam.on && !imgUrl ? "max-h-40 rounded-xl" : "hidden"} playsInline muted />
      {imgUrl && <img ref={imgRef} src={imgUrl} alt="" className="max-h-40 rounded-xl object-contain" onLoad={render} />}
      <div>
        <Tabs value={palette} onChange={setPalette} items={palettes.map((p) => ({ value: p.id, label: p.label }))} />
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="flex items-center gap-2 text-sm"><Switch checked={dither} onChange={setDither} label={t("ディザリング")} />{t("ディザリング")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={flip} onChange={setFlip} label={t("左右反転")} />{t("左右反転")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={square} onChange={setSquare} label={t("正方形にする")} />{t("正方形にする")}</label>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={LBL}>{t("ドットの粗さ")} {pixels}
          <input type="range" min={16} max={120} value={pixels} onChange={(e) => setPixels(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("明るさ")} {bright}%
          <input type="range" min={50} max={150} value={bright} onChange={(e) => setBright(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("コントラスト")} {contrast}%
          <input type="range" min={50} max={150} value={contrast} onChange={(e) => setContrast(parseInt(e.target.value))} />
        </label>
      </div>
      {viewSaved
        ? <img src={viewSaved} alt="" className="w-full rounded-xl bg-black" style={{ imageRendering: "pixelated" }} />
        : <canvas ref={canvasRef} className="w-full rounded-xl bg-black" style={{ imageRendering: "pixelated" }} />}
      {viewSaved && <button className={BTN2} onClick={() => setViewSaved("")}>{t("カメラ表示に戻る")}</button>}
      {!cam.on && !imgUrl && <div className="text-sm text-slate-500 dark:text-slate-400">{t("カメラを開始するか、画像を選んでください")}</div>}
      {gallery.length > 0 && (
        <Sect title={t("ギャラリー")}>
          <div className="flex flex-wrap gap-2">
            {gallery.map((g, i) => (
              <span key={i} className="relative">
                <button onClick={() => setViewSaved(g)} className="overflow-hidden rounded-lg ring-1 ring-slate-600">
                  <img src={g} alt="" className="h-16 w-16 object-cover" style={{ imageRendering: "pixelated" }} />
                </button>
                <button className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/80 text-xs hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" aria-label={t("ギャラリー")}
                  onClick={() => { setGallery((gs) => gs.filter((_, j) => j !== i)); if (viewSaved === g) setViewSaved(""); }}><LucideGlyph name="x" size={13} /></button>
              </span>
            ))}
          </div>
        </Sect>
      )}
      <LogPanel appId="pixelcam" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 10. Image stamp ---------------- */
const STAMP_POS = ["br", "bl", "tr", "tl", "center"] as const;
type StampPreset = { stamp: string; color: string; pos: string; sizePct: number; opacity: number };
export function ImagestampApp() {
  const { log, addLog, clearLog } = useAppLog("imagestamp");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgUrl, setImgUrl] = useState("");
  const [stamp, setStamp] = useLocal("webos.imagestamp.text.v1", "© My Photo");
  const [color, setColor] = useLocal("webos.imagestamp.color.v1", "#ffffff");
  const [pos, setPos] = useLocal("webos.imagestamp.pos.v1", "br");
  const [sizePct, setSizePct] = useLocal("webos.imagestamp.size.v1", 6);
  const [opacity, setOpacity] = useLocal("webos.newmedia.imagestamp.opacity.v1", 90);
  const [rotate, setRotate] = useLocal("webos.newmedia.imagestamp.rotate.v1", 0);
  const [tile, setTile] = useLocal("webos.newmedia.imagestamp.tile.v1", false);
  const [font, setFont] = useLocal("webos.newmedia.imagestamp.font.v1", "sans-serif");
  const [shadow, setShadow] = useLocal("webos.newmedia.imagestamp.shadow.v1", 4);
  const [preset, setPreset] = useLocal<StampPreset | null>("webos.newmedia.imagestamp.preset.v1", null);
  const [outSize, setOutSize] = useState("");
  const draw = () => {
    const cv = canvasRef.current, img = imgRef.current;
    if (!cv || !img || !img.naturalWidth) return;
    cv.width = img.naturalWidth; cv.height = img.naturalHeight;
    setOutSize(`${cv.width} × ${cv.height}`);
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0);
    const fs = Math.max(12, Math.round(cv.width * sizePct / 100));
    ctx.font = `bold ${fs}px ${font}`;
    ctx.fillStyle = color;
    ctx.globalAlpha = opacity / 100;
    ctx.shadowColor = "rgba(0,0,0,0.7)";
    ctx.shadowBlur = shadow;
    const lines = stamp.split("\n");
    const drawLine = (line: string, cx: number, cy: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((rotate * Math.PI) / 180);
      ctx.textAlign = "center";
      ctx.fillText(line, 0, 0);
      ctx.restore();
    };
    if (tile) {
      const stepX = fs * 9, stepY = fs * 6;
      lines.forEach((line, li) => {
        for (let x = stepX / 2; x < cv.width; x += stepX) for (let y = stepY / 2 + li * fs * 1.3; y < cv.height; y += stepY) drawLine(line, x, y);
      });
    } else {
      const pad = fs * 0.6;
      lines.forEach((line, li) => {
        const tw = ctx.measureText(line).width;
        let x = pad + tw / 2, y = fs + pad + li * fs * 1.25;
        if (pos === "br") { x = cv.width - tw / 2 - pad; y = cv.height - pad - (lines.length - 1 - li) * fs * 1.25; }
        else if (pos === "bl") { x = pad + tw / 2; y = cv.height - pad - (lines.length - 1 - li) * fs * 1.25; }
        else if (pos === "tr") { x = cv.width - tw / 2 - pad; y = fs + pad + li * fs * 1.25; }
        else if (pos === "tl") { x = pad + tw / 2; y = fs + pad + li * fs * 1.25; }
        else { x = cv.width / 2; y = cv.height / 2 + li * fs * 1.25; }
        drawLine(line, x, y);
      });
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  };
  useEffect(() => { draw(); });
  return (
    <div className={ROOT}>
      <Head icon="🏷️" title={t("画像スタンプ")} accent="bg-orange-600" />
      <label className={LBL}>{t("画像を選ぶ")}
        <input className={IN} type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) setImgUrl(URL.createObjectURL(f)); }} />
      </label>
      {imgUrl && <img ref={imgRef} src={imgUrl} alt="" className="hidden" onLoad={draw} />}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("スタンプ文字")}
          <textarea className={IN} value={stamp} onChange={(e) => setStamp(e.target.value)} rows={2} />
        </label>
        <label className={LBL}>{t("文字の色")}
          <input type="color" className="h-9 w-full" value={color} onChange={(e) => setColor(e.target.value)} />
        </label>
        <label className={LBL}>{t("位置")}
          <select className={SEL} value={pos} onChange={(e) => setPos(e.target.value)}>
            <option value="br">{t("右下")}</option>
            <option value="bl">{t("左下")}</option>
            <option value="tr">{t("右上")}</option>
            <option value="tl">{t("左上")}</option>
            <option value="center">{t("中央")}</option>
          </select>
        </label>
        <label className={LBL}>{t("フォント")}
          <select className={SEL} value={font} onChange={(e) => setFont(e.target.value)}>
            <option value="sans-serif">{t("ゴシック")}</option>
            <option value="serif">{t("明朝")}</option>
            <option value="monospace">{t("等幅")}</option>
          </select>
        </label>
        <label className={LBL}>{t("文字の大きさ")} {sizePct}%
          <input type="range" min={2} max={15} value={sizePct} onChange={(e) => setSizePct(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("透明度")} {opacity}%
          <input type="range" min={10} max={100} value={opacity} onChange={(e) => setOpacity(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("回転")} {rotate}°
          <input type="range" min={-45} max={45} value={rotate} onChange={(e) => setRotate(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("影の強さ")} {shadow}
          <input type="range" min={0} max={16} value={shadow} onChange={(e) => setShadow(parseInt(e.target.value))} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="flex items-center gap-2 text-sm"><Switch checked={tile} onChange={setTile} label={t("全体に繰り返す")} />{t("全体に繰り返す")}</label>
        <button className={BTN2} onClick={() => { const d = new Date(); setStamp(`${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`); }}>{t("今日の日付を入れる")}</button>
        <button className={BTN2} onClick={() => { setPreset({ stamp, color, pos, sizePct, opacity }); addLog(t("設定を保存した")); }}>{t("今の設定を保存")}</button>
        {preset && <button className={BTN2} onClick={() => { setStamp(preset.stamp); setColor(preset.color); setPos(preset.pos); setSizePct(preset.sizePct); setOpacity(preset.opacity); }}>{t("保存した設定を使う")}</button>}
      </div>
      {imgUrl
        ? <>
          <canvas ref={canvasRef} className="w-full rounded-xl bg-black" />
          <div className="flex flex-wrap items-center gap-2">
            <button className={BTN} onClick={() => { saveCanvas(canvasRef.current, "stamped.png"); addLog(t("PNGで保存")); }}><LucideGlyph name="save" size={13} /> {t("PNGで保存")}</button>
            {outSize && <span className="text-sm text-slate-500 dark:text-slate-400">{t("出力サイズ")}：{outSize}</span>}
          </div>
        </>
        : <div className="text-sm text-slate-500 dark:text-slate-400">{t("画像を選ぶとここに表示されます")}</div>}
      <LogPanel appId="imagestamp" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 11. Mirror ---------------- */
export function MirrorApp() {
  const { log, addLog, clearLog } = useAppLog("mirror");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cam = useCamera(videoRef, "user");
  const [bright, setBright] = useLocal("webos.mirror.bright.v1", 110);
  const [frame, setFrame] = useLocal("webos.mirror.frame.v1", "#f59e0b");
  const [zoom, setZoom] = useLocal("webos.newmedia.mirror.zoom.v1", 1);
  const [contrast, setContrast] = useLocal("webos.newmedia.mirror.contrast.v1", 100);
  const [saturate, setSaturate] = useLocal("webos.newmedia.mirror.saturate.v1", 100);
  const [ring, setRing] = useLocal("webos.newmedia.mirror.ring.v1", false);
  const [shape, setShape] = useLocal("webos.newmedia.mirror.shape.v1", "round");
  const [flip, setFlip] = useLocal("webos.newmedia.mirror.flip.v1", true);
  const [grid, setGrid] = useLocal("webos.newmedia.mirror.grid.v1", false);
  const [history, setHistory] = useLocal<string[]>("webos.newmedia.mirror.history.v1", []);
  const [countdown, setCountdown] = useState(0);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const snap = () => {
    const v = videoRef.current, cv = canvasRef.current;
    if (!v || !cv || !v.videoWidth) return;
    cv.width = v.videoWidth; cv.height = v.videoHeight;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    if (flip) { ctx.translate(cv.width, 0); ctx.scale(-1, 1); }
    ctx.filter = `brightness(${bright}%) contrast(${contrast}%) saturate(${saturate}%)`;
    ctx.drawImage(v, 0, 0);
    saveCanvas(cv, "mirror.png");
    const th = document.createElement("canvas");
    const sc = Math.min(1, 96 / cv.width);
    th.width = Math.max(1, Math.round(cv.width * sc)); th.height = Math.max(1, Math.round(cv.height * sc));
    th.getContext("2d")?.drawImage(cv, 0, 0, th.width, th.height);
    setHistory((h) => [th.toDataURL("image/png"), ...h].slice(0, 6));
    addLog(t("写真を撮った"));
  };
  const snapTimer = () => {
    setCountdown(3);
    let n = 3;
    const id = window.setInterval(() => {
      n--;
      setCountdown(n);
      if (n <= 0) { clearInterval(id); snap(); }
    }, 1000);
  };
  const shapeCls = shape === "circle" ? "rounded-full" : shape === "square" ? "rounded-none" : "rounded-3xl";
  return (
    <div className={ROOT}>
      <Head icon="🪞" title={t("ミラー")} accent="bg-cyan-600" />
      <div ref={boxRef} className={`flex-1 p-2 ${shapeCls}`} style={ring ? { background: "#ffffff", boxShadow: "0 0 60px #ffffff" } : { background: frame, boxShadow: `0 0 ${bright / 3}px ${frame}` }}>
        <div className={`relative flex h-full min-h-64 items-center justify-center overflow-hidden bg-black ${shape === "circle" ? "rounded-full" : shape === "square" ? "rounded-none" : "rounded-2xl"}`}>
          <video ref={videoRef} playsInline muted className="h-full w-full object-cover"
            style={{ transform: `${flip ? "scaleX(-1) " : ""}scale(${zoom})`, filter: `brightness(${bright}%) contrast(${contrast}%) saturate(${saturate}%)` }} />
          {!cam.on && <div className="absolute p-4 text-center text-sm text-slate-300">{t("カメラを開始すると鏡になります")}</div>}
          {grid && <div className="pointer-events-none absolute inset-0" style={{ backgroundImage: "linear-gradient(90deg, transparent calc(33.3% - 1px), rgba(255,255,255,0.35) 33.3%, transparent calc(33.3% + 1px), transparent calc(66.6% - 1px), rgba(255,255,255,0.35) 66.6%, transparent calc(66.6% + 1px)), linear-gradient(transparent calc(33.3% - 1px), rgba(255,255,255,0.35) 33.3%, transparent calc(33.3% + 1px), transparent calc(66.6% - 1px), rgba(255,255,255,0.35) 66.6%, transparent calc(66.6% + 1px))" }} />}
          {countdown > 0 && <div className="absolute font-mono text-7xl font-bold text-white" style={{ textShadow: "0 2px 12px rgba(0,0,0,0.9)" }}>{countdown}</div>}
        </div>
      </div>
      <canvas ref={canvasRef} className="hidden" />
      {cam.err && <div className="text-sm text-amber-600 dark:text-amber-300">{cam.err}</div>}
      <div className="flex flex-wrap items-center gap-2">
        {cam.on ? <button className={BTN2} onClick={cam.stop}><LucideGlyph name="square" size={12} /> {t("カメラを停止")}</button> : <button className={BTN} onClick={cam.start}><LucideGlyph name="camera" size={13} /> {t("カメラを開始")}</button>}
        <button className={BTN2} onClick={cam.switchFacing}><LucideGlyph name="refresh-cw" size={13} /> {t("カメラ切替")}</button>
        {cam.on && <button className={BTN} onClick={snap}><LucideGlyph name="camera" size={13} /> {t("写真を撮る")}</button>}
        {cam.on && <button className={BTN2} onClick={snapTimer}><LucideGlyph name="timer" size={13} /> {t("3秒タイマー")}</button>}
        <button className={BTN2} onClick={() => { void boxRef.current?.requestFullscreen?.().catch(() => undefined); }}>{t("全画面")}</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("明るさ")} {bright}%
          <input type="range" min={50} max={180} value={bright} onChange={(e) => setBright(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("ズーム")} ×{zoom.toFixed(1)}
          <input type="range" min={1} max={3} step={0.1} value={zoom} onChange={(e) => setZoom(parseFloat(e.target.value))} />
        </label>
        <label className={LBL}>{t("コントラスト")} {contrast}%
          <input type="range" min={50} max={150} value={contrast} onChange={(e) => setContrast(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("彩度")} {saturate}%
          <input type="range" min={0} max={200} value={saturate} onChange={(e) => setSaturate(parseInt(e.target.value))} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className={LBL}>{t("フレームの色")}
          <input type="color" className="h-9 w-16" value={frame} onChange={(e) => setFrame(e.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={ring} onChange={setRing} label={t("リングライト")} />{t("リングライト")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={flip} onChange={setFlip} label={t("鏡像にする")} />{t("鏡像にする")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={grid} onChange={setGrid} label={t("三分割グリッド")} />{t("三分割グリッド")}</label>
        <Tabs value={shape} onChange={setShape} items={(["round", "circle", "square"] as const).map((s) => ({ value: s, label: s === "round" ? t("角丸") : s === "circle" ? t("丸") : t("四角") }))} />
      </div>
      {history.length > 0 && (
        <Sect title={t("撮影履歴")}>
          <div className="flex flex-wrap gap-2">
            {history.map((h, i) => (
              <a key={i} href={h} download={`mirror-${i + 1}.png`} className="overflow-hidden rounded-lg ring-1 ring-slate-600">
                <img src={h} alt="" className="h-16 w-16 object-cover" />
              </a>
            ))}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("サムネイルを押すと大きな画像を保存できます")}</div>
        </Sect>
      )}
      <LogPanel appId="mirror" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 12. Night light ---------------- */
type LightMode = "steady" | "breath" | "flicker" | "rainbow";
export function NightlightApp() {
  const { log, addLog, clearLog } = useAppLog("nightlight");
  const [color, setColor] = useLocal("webos.nightlight.color.v1", "#fbbf24");
  const [bright, setBright] = useLocal("webos.nightlight.bright.v1", 70);
  const [timerMin, setTimerMin] = useLocal("webos.nightlight.timer.v1", 0);
  const [mode, setMode] = useLocal<LightMode>("webos.newmedia.nightlight.mode.v1", "steady");
  const [favs, setFavs] = useLocal<string[]>("webos.newmedia.nightlight.favs.v1", []);
  const [fadeOn, setFadeOn] = useLocal("webos.newmedia.nightlight.fade.v1", true);
  const [shiftOn, setShiftOn] = useLocal("webos.newmedia.nightlight.shift.v1", true);
  const [on, setOn] = useState(false);
  const onSince = useRef(0);
  const [remain, setRemain] = useState(0);
  const [phase, setPhase] = useState(0);
  const timerRef = useRef<number | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const turnOn = () => {
    setOn(true);
    onSince.current = Date.now();
    addLog(t("点灯"));
    if (timerRef.current) clearTimeout(timerRef.current);
    if (timerMin > 0) {
      setRemain(timerMin * 60);
      timerRef.current = window.setTimeout(() => setOn(false), timerMin * 60000);
    } else setRemain(0);
  };
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setPhase((p) => p + 1), 100);
    return () => clearInterval(id);
  }, [on]);
  useEffect(() => {
    if (!on || remain <= 0) return;
    const id = window.setInterval(() => setRemain((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(id);
  }, [on, remain > 0]);
  const presets = ["#fbbf24", "#fb923c", "#fda4af", "#93c5fd", "#a5b4fc", "#86efac", "#ffffff"];
  let shownColor = color;
  let shownOpacity = bright / 100 + 0.15;
  if (on && mode === "breath") shownOpacity = (bright / 100 + 0.15) * (0.65 + 0.35 * Math.sin(phase / 9));
  if (on && mode === "flicker") shownOpacity = (bright / 100 + 0.15) * (0.8 + Math.random() * 0.25);
  if (on && mode === "rainbow") shownColor = `hsl(${(phase * 2) % 360} 85% 65%)`;
  if (on && fadeOn) shownOpacity *= Math.min(1, (Date.now() - onSince.current) / 2500);
  const shiftX = on && shiftOn ? Math.round(Math.sin(phase / 47) * 6) : 0;
  const shiftY = on && shiftOn ? Math.round(Math.cos(phase / 61) * 6) : 0;
  return (
    <div className={ROOT}>
      <Head icon="moon" title={t("ナイトライト")} accent="bg-yellow-600" />
      <div ref={boxRef} className="flex min-h-56 flex-1 items-center justify-center rounded-3xl transition-all"
        style={on ? { background: shownColor, opacity: shownOpacity, boxShadow: `0 0 80px ${shownColor}`, transform: `translate(${shiftX}px, ${shiftY}px)` } : { background: "#0f172a" }}>
        {!on && <div className="text-sm text-slate-500 dark:text-slate-400">{t("ライトはオフです")}</div>}
        {on && remain > 0 && <div className="rounded bg-black/40 px-3 py-1 font-mono text-white">{Math.floor(remain / 60)}:{String(remain % 60).padStart(2, "0")}</div>}
      </div>
      <div className="flex gap-2">
        <Kpi k={t("明るさ")} v={`${bright}%`} />
        <Kpi k={t("光り方")} v={mode === "steady" ? t("そのまま") : mode === "breath" ? t("呼吸") : mode === "flicker" ? t("ゆらめき") : t("色が変わる")} />
        <Kpi k={t("タイマーの残り")} v={on && remain > 0 ? `${Math.floor(remain / 60)}${t("分")}` : "—"} />
      </div>
      <div className="flex flex-wrap gap-2">
        {presets.map((c) => (
          <button key={c} className={`h-9 w-9 rounded-full ${color === c ? "ring-2 ring-slate-900 dark:ring-white" : ""}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />
        ))}
        <input type="color" className="h-9 w-12" value={color} onChange={(e) => setColor(e.target.value)} />
        <button className={BTN2} onClick={() => setFavs((f) => f.includes(color) ? f : [...f, color].slice(-6))}><LucideGlyph name="star" size={12} color="#f59e0b" /> {t("色を保存")}</button>
      </div>
      {favs.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("保存した色")}</span>
          {favs.map((c) => (
            <button key={c} className="h-10 w-10 rounded-full ring-1 ring-slate-500 hover:ring-2 hover:ring-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />
          ))}
          <button className={BTN2} onClick={() => setFavs([])}>{t("色の保存を消す")}</button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Tabs value={mode} onChange={setMode} items={(["steady", "breath", "flicker", "rainbow"] as LightMode[]).map((m) => ({ value: m, label: m === "steady" ? t("そのまま") : m === "breath" ? t("呼吸") : m === "flicker" ? t("ゆらめき") : t("色が変わる") }))} />
      </div>
      <label className={LBL}>{t("明るさ")} {bright}%
        <input type="range" min={10} max={100} value={bright} onChange={(e) => setBright(parseInt(e.target.value))} />
      </label>
      <div className="flex gap-2">
        {([["読書", 90], ["ふつう", 60], ["就寝", 25]] as [string, number][]).map(([label, v]) => (
          <button key={label} className={BTN2} onClick={() => setBright(v)}>{t(label)}（{v}）</button>
        ))}
      </div>
      <label className={LBL}>{t("スリープタイマー")}
        <select className={SEL} value={timerMin} onChange={(e) => setTimerMin(parseInt(e.target.value))}>
          <option value={0}>{t("オフ")}</option>
          {[15, 30, 60].map((m) => <option key={m} value={m}>{m}{t("分")}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <label className="flex items-center gap-2 text-sm"><Switch checked={fadeOn} onChange={setFadeOn} label={t("ゆっくり点灯")} />{t("ゆっくり点灯")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={shiftOn} onChange={setShiftOn} label={t("焼き付き防止")} />{t("焼き付き防止")}</label>
      </div>
      <div className="flex flex-wrap gap-2">
        {on ? <button className={BTN2} onClick={() => setOn(false)}><LucideGlyph name="square" size={12} /> {t("消灯")}</button> : <button className={BTN} onClick={turnOn}><LucideGlyph name="lightbulb" size={13} /> {t("点灯")}</button>}
        <button className={BTN2} onClick={() => { void boxRef.current?.requestFullscreen?.().catch(() => undefined); }}>{t("全画面")}</button>
      </div>
      <LogPanel appId="nightlight" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 13. Flashlight ---------------- */
export function FlashlightApp() {
  const { log, addLog, clearLog } = useAppLog("flashlight");
  const [on, setOn] = useState(false);
  const [sos, setSos] = useState(false);
  const [lit, setLit] = useState(true);
  const [level, setLevel] = useLocal("webos.newmedia.flashlight.level.v1", 100);
  const [color, setColor] = useLocal("webos.newmedia.flashlight.color.v1", "#ffffff");
  const [strobe, setStrobe] = useLocal("webos.newmedia.flashlight.strobe.v1", 0);
  const [morseText, setMorseText] = useLocal("webos.newmedia.flashlight.morse.v1", "SOS");
  const [timerMin, setTimerMin] = useLocal("webos.newmedia.flashlight.timer.v1", 0);
  const [beacon, setBeacon] = useLocal("webos.newmedia.flashlight.beacon.v1", false);
  const [boost, setBoost] = useState(false);
  const [remain, setRemain] = useState(0);
  const timers = useRef<number[]>([]);
  const clearTimers = () => { timers.current.forEach((id) => clearTimeout(id)); timers.current = []; };
  const stopSos = () => { clearTimers(); setSos(false); setLit(true); };
  const flashMorse = (text: string) => {
    stopSos();
    setOn(true);
    setSos(true);
    addLog(`${t("モールス点滅")}：${text}`);
    const unit = 220;
    const seq: { on: boolean; dur: number }[] = [];
    for (const ch of text.toUpperCase()) {
      if (ch === " " || ch === "　") { seq.push({ on: false, dur: unit * 7 }); continue; }
      const code = MORSE[ch];
      if (!code) continue;
      for (const s of code) seq.push({ on: true, dur: s === "." ? unit : unit * 3 }, { on: false, dur: unit });
      seq.push({ on: false, dur: unit * 2 });
    }
    if (!seq.length) return;
    let at = 0;
    const cycle = () => {
      at = 0;
      seq.forEach((seg) => {
        const startAt = at;
        timers.current.push(window.setTimeout(() => setLit(seg.on), startAt));
        at += seg.dur;
      });
      timers.current.push(window.setTimeout(cycle, at + unit * 6));
    };
    cycle();
  };
  useEffect(() => () => { timers.current.forEach((id) => clearTimeout(id)); }, []);
  useEffect(() => {
    if (!on || strobe <= 0 || sos) return;
    const id = window.setInterval(() => setLit((l) => !l), Math.max(60, 1000 / strobe));
    return () => { clearInterval(id); setLit(true); };
  }, [on, strobe, sos]);
  useEffect(() => {
    if (!on || !beacon || sos || strobe > 0) return;
    const id = window.setInterval(() => setLit((l) => !l), 1200);
    return () => { clearInterval(id); setLit(true); };
  }, [on, beacon, sos, strobe]);
  useEffect(() => {
    if (!on || timerMin <= 0) { setRemain(0); return; }
    setRemain(timerMin * 60);
    const off = window.setTimeout(() => { stopSos(); setOn(false); }, timerMin * 60000);
    const id = window.setInterval(() => setRemain((r) => Math.max(0, r - 1)), 1000);
    return () => { clearTimeout(off); clearInterval(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, timerMin]);
  const shown = on && (sos || strobe > 0 || beacon ? lit : true);
  const effLevel = boost ? 100 : level;
  const colors: [string, string][] = [["#ffffff", t("白")], ["#fde68a", t("暖色")], ["#fca5a5", t("赤")], ["#93c5fd", t("青")], ["#86efac", t("緑")]];
  return (
    <div className={ROOT}>
      <Head icon="flashlight" title={t("懐中電灯")} accent="bg-yellow-500" />
      <div className="relative flex min-h-56 flex-1 select-none items-center justify-center rounded-3xl transition-colors"
        style={shown ? { background: color, opacity: 0.25 + (effLevel / 100) * 0.75, boxShadow: `0 0 90px ${color}` } : { background: "#0f172a" }}
        onPointerDown={() => { if (on) { setBoost(true); if (!sos && strobe <= 0 && !beacon) setLit(true); } }}
        onPointerUp={() => setBoost(false)}
        onPointerLeave={() => setBoost(false)}>
        {!on && <div className="text-sm text-slate-500 dark:text-slate-400">{t("ライトはオフです")}</div>}
        {sos && <div className="rounded bg-black/30 px-3 py-1 font-mono text-2xl font-bold text-white">{morseText}</div>}
        {on && remain > 0 && <div className="absolute self-start rounded bg-black/40 px-2 py-0.5 font-mono text-sm text-white">{Math.floor(remain / 60)}:{String(remain % 60).padStart(2, "0")}</div>}
      </div>
      <div className="flex gap-2">
        <Kpi k={t("明るさ")} v={`${effLevel}%`} />
        <Kpi k={t("ストロボ")} v={strobe > 0 ? `${strobe}/s` : t("オフ")} />
        <Kpi k={t("タイマーの残り")} v={remain > 0 ? `${Math.floor(remain / 60)}${t("分")}` : "—"} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Tabs value={String(level)} onChange={(v) => setLevel(Number(v))} items={([[t("弱い"), 30], [t("ふつう"), 60], [t("強い"), 100]] as [string, number][]).map(([label, v]) => ({ value: String(v), label: `${label}（${v}）` }))} />
        <label className="flex items-center gap-2 text-sm"><Switch checked={beacon} onChange={setBeacon} label={t("ゆっくり点滅")} />{t("ゆっくり点滅")}</label>
        <span className="self-center text-xs text-slate-500 dark:text-slate-400">{t("光っている場所を押し続けると最大の明るさになります")}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {on
          ? <button className={BTN2} onClick={() => { stopSos(); setOn(false); }}><LucideGlyph name="square" size={12} /> {t("消灯")}</button>
          : <button className={BTN} onClick={() => { setOn(true); addLog(t("点灯")); }}><LucideGlyph name="lightbulb" size={13} /> {t("点灯")}</button>}
        {sos
          ? <button className={BTN2} onClick={stopSos}>{t("SOSを止める")}</button>
          : <button className={BTN2} onClick={() => flashMorse(morseText)}>{t("SOS点滅")}</button>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("明るさ")} {level}%
          <input type="range" min={20} max={100} value={level} onChange={(e) => setLevel(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("ストロボ")} {strobe > 0 ? `${strobe}${t("回/秒")}` : t("オフ")}
          <input type="range" min={0} max={10} value={strobe} onChange={(e) => setStrobe(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("モールスで送る文字")}
          <input className={IN} value={morseText} onChange={(e) => setMorseText(e.target.value)} />
          <span className="mt-1 flex gap-1">
            {["SOS", "HELP", "OK"].map((p) => (
              <button key={p} type="button" className={morseText === p ? BTN : BTN2} onClick={() => setMorseText(p)}>{p}</button>
            ))}
          </span>
        </label>
        <label className={LBL}>{t("自動で消す")}
          <select className={SEL} value={timerMin} onChange={(e) => setTimerMin(parseInt(e.target.value))}>
            <option value={0}>{t("オフ")}</option>
            {[5, 15, 30].map((m) => <option key={m} value={m}>{m}{t("分")}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={LBL}>{t("ライトの色")}</span>
        {colors.map(([c, label]) => (
          <button key={c} className={`flex items-center gap-1 ${color === c ? BTN : BTN2}`} onClick={() => setColor(c)}>
            <span className="h-4 w-4 rounded-full ring-1 ring-slate-500" style={{ background: c }} />{label}
          </button>
        ))}
        {!sos && <button className={BTN2} onClick={() => flashMorse(morseText)}>{t("この文字で点滅")}</button>}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("画面を白く光らせます。SOSはモールス信号で点滅します。")}</div>
      <LogPanel appId="flashlight" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 14. Magnifier ---------------- */
export function MagnifierApp() {
  const { log, addLog, clearLog } = useAppLog("magnifier");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cam = useCamera(videoRef, "environment");
  const [zoom, setZoom] = useLocal("webos.magnifier.zoom.v1", 2);
  const [bright, setBright] = useLocal("webos.newmedia.magnifier.bright.v1", 100);
  const [contrast, setContrast] = useLocal("webos.newmedia.magnifier.contrast.v1", 100);
  const [invert, setInvert] = useLocal("webos.newmedia.magnifier.invert.v1", false);
  const [grid, setGrid] = useLocal("webos.newmedia.magnifier.grid.v1", false);
  const [lightFrame, setLightFrame] = useLocal("webos.newmedia.magnifier.light.v1", false);
  const [rotate, setRotate] = useLocal("webos.newmedia.magnifier.rotate.v1", 0);
  const [frozen, setFrozen] = useState("");
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const freeze = () => {
    const v = videoRef.current, cv = canvasRef.current;
    if (!v || !cv || !v.videoWidth) return;
    cv.width = v.videoWidth; cv.height = v.videoHeight;
    cv.getContext("2d")?.drawImage(v, 0, 0);
    setFrozen(cv.toDataURL("image/png"));
    setPan({ x: 0, y: 0 });
    addLog(t("フリーズ"));
  };
  const filter = `brightness(${bright}%) contrast(${contrast}%)${invert ? " invert(1)" : ""}`;
  const transform = `scale(${zoom}) rotate(${rotate}deg) translate(${pan.x}px, ${pan.y}px)`;
  return (
    <div className={ROOT}>
      <Head icon="search" title={t("拡大鏡")} accent="bg-lime-600" />
      <div className="relative flex min-h-64 flex-1 touch-none items-center justify-center overflow-hidden rounded-2xl bg-black"
        style={lightFrame ? { boxShadow: "0 0 0 6px #ffffff, 0 0 60px #ffffff" } : undefined}
        onPointerDown={(e) => { if (frozen) dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }; }}
        onPointerMove={(e) => { if (dragRef.current) setPan({ x: dragRef.current.px + (e.clientX - dragRef.current.x) / zoom, y: dragRef.current.py + (e.clientY - dragRef.current.y) / zoom }); }}
        onPointerUp={() => { dragRef.current = null; }}>
        {frozen
          ? <img src={frozen} alt="" className="h-full w-full object-cover" style={{ transform, filter }} draggable={false} />
          : <video ref={videoRef} playsInline muted className="h-full w-full object-cover" style={{ transform: `scale(${zoom}) rotate(${rotate}deg)`, filter }} />}
        {grid && <div className="pointer-events-none absolute inset-0" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,0.18) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.18) 1px, transparent 1px)", backgroundSize: "40px 40px" }} />}
        {!cam.on && !frozen && <div className="absolute p-4 text-center text-sm text-slate-300">{t("カメラを開始すると拡大表示します")}</div>}
      </div>
      <canvas ref={canvasRef} className="hidden" />
      {cam.err && <div className="text-sm text-amber-600 dark:text-amber-300">{cam.err}</div>}
      <div className="flex items-center gap-2">
        <label className={LBL + " flex-1"}>{t("ズーム")} {zoom}x
          <input type="range" min={1} max={5} step={0.5} value={zoom} onChange={(e) => setZoom(parseFloat(e.target.value))} />
        </label>
        <button className={BTN2} onClick={() => setZoom(Math.max(1, zoom - 0.5))}>−</button>
        <button className={BTN2} onClick={() => setZoom(Math.min(5, zoom + 0.5))}>＋</button>
        <button className={BTN2} onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); setRotate(0); }}>{t("リセット")}</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("明るさ")} {bright}%
          <input type="range" min={50} max={180} value={bright} onChange={(e) => setBright(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("コントラスト")} {contrast}%
          <input type="range" min={50} max={180} value={contrast} onChange={(e) => setContrast(parseInt(e.target.value))} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        {cam.on ? <button className={BTN2} onClick={cam.stop}><LucideGlyph name="square" size={12} /> {t("カメラを停止")}</button> : <button className={BTN} onClick={cam.start}><LucideGlyph name="camera" size={13} /> {t("カメラを開始")}</button>}
        <button className={BTN2} onClick={cam.switchFacing}><LucideGlyph name="refresh-cw" size={13} /> {t("カメラ切替")}</button>
        {cam.on && !frozen && <button className={BTN} onClick={freeze}><LucideGlyph name="pause" size={13} /> {t("フリーズ")}</button>}
        {frozen && <button className={BTN} onClick={() => setFrozen("")}>{t("フリーズ解除")}</button>}
        {frozen && <a className={BTN2} href={frozen} download="magnifier.png"><LucideGlyph name="save" size={13} /> {t("画像を保存")}</a>}
        <label className="flex items-center gap-2 text-sm"><Switch checked={invert} onChange={setInvert} label={t("色を反転")} />{t("色を反転")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={grid} onChange={setGrid} label={t("グリッド")} />{t("グリッド")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={lightFrame} onChange={setLightFrame} label={t("ライト枠")} />{t("ライト枠")}</label>
        <button className={BTN2} onClick={() => setRotate((rotate + 90) % 360)}><LucideGlyph name="rotate-cw" size={13} /> {t("90度回転")}</button>
      </div>
      {frozen && <div className="text-xs text-slate-500 dark:text-slate-400">{t("フリーズ中はドラッグで表示位置を動かせます。")}</div>}
      <LogPanel appId="magnifier" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 15. Teleprompter ---------------- */
const SAMPLE_SCRIPT = "こんにちは。今日は新商品の紹介をします。\nまず最初に、特徴を3つお伝えします。\n1つ目は、軽さです。\n2つ目は、使いやすさです。\n3つ目は、価格です。\nご清聴ありがとうございました。";
export function TeleprompterApp() {
  const { log, addLog, clearLog } = useAppLog("teleprompter");
  const [script, setScript] = useLocal("webos.teleprompter.script.v1", SAMPLE_SCRIPT);
  const [speed, setSpeed] = useLocal("webos.teleprompter.speed.v1", 30);
  const [fontSize, setFontSize] = useLocal("webos.teleprompter.font.v1", 28);
  const [mirrorMode, setMirrorMode] = useLocal("webos.newmedia.teleprompter.mirror.v1", false);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [marker, setMarker] = useLocal("webos.newmedia.teleprompter.marker.v1", true);
  const [countdown, setCountdown] = useState(0);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const raf = useRef<number | null>(null);
  const last = useRef(0);
  const posRef = useRef(0);
  const startScroll = () => {
    setPlaying(true);
    last.current = performance.now();
    const step = (now: number) => {
      const dt = (now - last.current) / 1000;
      last.current = now;
      const el = boxRef.current;
      if (el) {
        const max = el.scrollHeight - el.clientHeight;
        posRef.current = Math.min(max, posRef.current + speed * dt);
        el.scrollTop = posRef.current;
        setPos(posRef.current);
        if (posRef.current >= max) { setPlaying(false); return; }
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  const stopScroll = () => { setPlaying(false); if (raf.current) cancelAnimationFrame(raf.current); };
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); }, []);
  const startWithCountdown = () => {
    if (playing) { stopScroll(); return; }
    setCountdown(3);
    let n = 3;
    const id = window.setInterval(() => {
      n--;
      setCountdown(n);
      if (n <= 0) { clearInterval(id); startScroll(); addLog(t("スクロール開始")); }
    }, 1000);
  };
  const maxScroll = boxRef.current ? boxRef.current.scrollHeight - boxRef.current.clientHeight : 0;
  const pct = maxScroll > 0 ? Math.round((pos / maxScroll) * 100) : 0;
  const chars = script.replace(/\s/g, "").length;
  const estMin = speed > 0 ? Math.max(1, Math.round((chars / 300) * 60 / (speed / 30))) : 0;
  return (
    <div className={ROOT}>
      <Head icon="scroll" title={t("プロンプター")} accent="bg-stone-600" />
      <div className="relative">
        <div ref={boxRef} className="h-72 overflow-y-auto rounded-2xl bg-black p-6 leading-relaxed text-white"
          style={{ transform: mirrorMode ? "scaleX(-1)" : undefined }}
          onScroll={(e) => { posRef.current = (e.target as HTMLDivElement).scrollTop; setPos(posRef.current); }}>
          <div style={{ fontSize, transform: mirrorMode ? "scaleX(-1)" : undefined, whiteSpace: "pre-wrap" }}>{script}</div>
          <div className="h-40" />
        </div>
        {marker && <div className="pointer-events-none absolute left-0 right-0 top-1/2 h-10 -translate-y-1/2 rounded border-y-2 border-amber-400/60 bg-amber-400/10" />}
        {countdown > 0 && <div className="absolute inset-0 flex items-center justify-center font-mono text-7xl font-bold text-white" style={{ textShadow: "0 2px 12px rgba(0,0,0,0.9)" }}>{countdown}</div>}
      </div>
      <div className="flex gap-2">
        <Kpi k={t("進み具合")} v={`${pct}%`} />
        <Kpi k={t("文字数")} v={String(chars)} />
        <Kpi k={t("読み終わる目安")} v={`${t("約")}${estMin}${t("分")}`} />
      </div>
      <div className="flex flex-wrap gap-2">
        {playing ? <button className={BTN2} onClick={stopScroll}><LucideGlyph name="pause" size={13} /> {t("一時停止")}</button> : <button className={BTN} onClick={startWithCountdown}><LucideGlyph name="play" size={11} /> {t("再生")}</button>}
        <button className={BTN2} onClick={() => { stopScroll(); if (boxRef.current) boxRef.current.scrollTop = 0; posRef.current = 0; setPos(0); }}>{t("最初に戻る")}</button>
        <label className="flex items-center gap-2 text-sm"><Switch checked={marker} onChange={setMarker} label={t("ガイドを表示")} />{t("ガイドを表示")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={mirrorMode} onChange={setMirrorMode} label={t("鏡像モード")} />{t("鏡像モード")}</label>
        <button className={BTN2} onClick={() => { void boxRef.current?.parentElement?.requestFullscreen?.().catch(() => undefined); }}>{t("全画面")}</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("スクロール速度")} {speed}
          <input type="range" min={5} max={120} value={speed} onChange={(e) => setSpeed(parseInt(e.target.value))} />
        </label>
        <label className={LBL}>{t("文字の大きさ")} {fontSize}px
          <input type="range" min={16} max={64} value={fontSize} onChange={(e) => setFontSize(parseInt(e.target.value))} />
        </label>
      </div>
      <div>
        <Tabs value={String(fontSize)} onChange={(v) => setFontSize(Number(v))} items={[16, 24, 32, 44].map((fs) => ({ value: String(fs), label: `${fs}px` }))} />
      </div>
      <label className={LBL}>{t("原稿")}
        <textarea className={IN} rows={8} value={script} onChange={(e) => setScript(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={BTN2} onClick={() => setScript(SAMPLE_SCRIPT)}>{t("サンプルに戻す")}</button>
        <label className={BTN2 + " cursor-pointer"}>{t("テキストを読み込む")}
          <input type="file" accept="text/plain" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then((txt) => { setScript(txt); addLog(t("テキストを読み込んだ")); }); }} />
        </label>
        <button className={BTN2} onClick={() => downloadText("script.txt", script)}>{t("テキストを書き出す")}</button>
        <button className={BTN2} onClick={() => { void navigator.clipboard?.writeText(script).catch(() => undefined); }}>{t("原稿をコピー")}</button>
      </div>
      <LogPanel appId="teleprompter" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 16. Lyrics memo ---------------- */
type Lyric = { id: number; title: string; lyrics: string; chords: string };
const SAMPLE_LYRICS: Lyric[] = [
  { id: 1, title: "青空のうた", lyrics: "青い空　白い雲\n風にのって　歌おう\nどこまでも　続く道\n君と歩いていこう", chords: "C G Am F" },
  { id: 2, title: "夕焼けメモリー", lyrics: "夕焼け空に　染まる街\nあの日の笑顔　思い出す\nポケットの中の　小さな夢\n明日へつながる　光になる", chords: "Dm G C Am" },
];
export function LyricsnoteApp() {
  const { log, addLog, clearLog } = useAppLog("lyricsmemo");
  const [lyrics, setLyrics] = useLocal<Lyric[]>("webos.lyricsnote.songs.v1", SAMPLE_LYRICS);
  const [selId, setSelId] = useLocal<number>("webos.newmedia.lyricsmemo.sel.v1", 1);
  const [query, setQuery] = useState("");
  const [practice, setPractice] = useLocal("webos.newmedia.lyricsmemo.practice.v1", false);
  const [practiceRate, setPracticeRate] = useLocal("webos.newmedia.lyricsmemo.prate.v1", 50);
  const [reading, setReading] = useState(false);
  const sel = lyrics.find((l) => l.id === selId) ?? lyrics[0];
  const update = (patch: Partial<Lyric>) => {
    if (!sel) return;
    setLyrics(lyrics.map((l) => l.id === sel.id ? { ...l, ...patch } : l));
  };
  const shown = lyrics.filter((l) => !query || l.title.includes(query) || l.lyrics.includes(query));
  const bodyLines = (sel?.lyrics ?? "").split("\n");
  const masked = bodyLines.map((line, li) => {
    if (!practice) return line;
    return line.split("").map((ch, ci) => {
      if (ch === " " || ch === "　" || ch === "\n") return ch;
      const h = (li * 31 + ci * 7) % 100;
      return h < practiceRate ? "○" : ch;
    }).join("");
  }).join("\n");
  const speak = () => {
    if (!sel) return;
    const u = new SpeechSynthesisUtterance(sel.lyrics);
    u.lang = "ja-JP";
    u.onend = () => setReading(false);
    setReading(true);
    window.speechSynthesis?.speak(u);
    addLog(`${t("読み上げ")}：${sel.title}`);
  };
  const stopSpeak = () => { window.speechSynthesis?.cancel(); setReading(false); };
  const copyWithChords = () => {
    if (!sel) return;
    const text = sel.chords.trim()
      ? `${sel.title}\n${t("コード進行")}：${sel.chords}\n\n${sel.lyrics}`
      : `${sel.title}\n\n${sel.lyrics.split("\n").map((line, i) => i % 2 === 0 && line.trim() ? `[C] ${line}` : line).join("\n")}`;
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    addLog(t("コード付きでコピーした"));
  };
  return (
    <div className={ROOT}>
      <Head icon="mic" title={t("歌詞メモ")} accent="bg-rose-600" />
      <label className={LBL}>{t("歌詞を検索")}
        <input className={IN} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("タイトルや歌詞で検索")} />
      </label>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {shown.map((l) => (
          <button key={l.id} className={`shrink-0 ${sel?.id === l.id ? BTN : BTN2}`} onClick={() => setSelId(l.id)}>{l.title}</button>
        ))}
        <button className={BTN2 + " shrink-0"} onClick={() => { const id = Date.now(); setLyrics([...lyrics, { id, title: t("無題"), lyrics: "", chords: "" }]); setSelId(id); addLog(t("歌詞を追加")); }}><LucideGlyph name="plus" size={13} /> {t("追加")}</button>
      </div>
      {sel && (
        <>
          <label className={LBL}>{t("タイトル")}
            <input className={IN} value={sel.title} onChange={(e) => update({ title: e.target.value })} />
          </label>
          <div className="flex gap-2">
            <Kpi k={t("行数")} v={String(bodyLines.filter((l) => l.trim()).length)} />
            <Kpi k={t("文字数")} v={String(sel.lyrics.replace(/\s/g, "").length)} />
            <Kpi k={t("曲の数")} v={String(lyrics.length)} />
          </div>
          <label className={LBL}>{t("コード進行")}
            <input className={IN} value={sel.chords} onChange={(e) => update({ chords: e.target.value })} placeholder="C G Am F" />
          </label>
          <label className={LBL}>{t("歌詞")}
            <textarea className={IN} rows={10} value={sel.lyrics} onChange={(e) => update({ lyrics: e.target.value })} />
          </label>
          <Sect title={t("暗記モード")}>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-sm"><Switch checked={practice} onChange={setPractice} label={t("暗記モード")} />{t("暗記モード")}</label>
              {practice && (
                <label className={LBL + " flex-1"}>{t("隠す割合")} {practiceRate}%
                  <input type="range" min={10} max={90} value={practiceRate} onChange={(e) => setPracticeRate(parseInt(e.target.value))} />
                </label>
              )}
            </div>
            <div className="whitespace-pre-wrap rounded-xl bg-slate-100 p-3 leading-relaxed dark:bg-slate-800">{masked}</div>
          </Sect>
          <div className="flex flex-wrap gap-2">
            {reading
              ? <button className={BTN2} onClick={stopSpeak}><LucideGlyph name="square" size={12} /> {t("読み上げを止める")}</button>
              : <button className={BTN} onClick={speak}><LucideGlyph name="volume-2" size={14} /> {t("読み上げる")}</button>}
            <button className={BTN2} onClick={() => { void navigator.clipboard?.writeText(`${sel.title}\n\n${sel.lyrics}`).catch(() => undefined); }}>{t("歌詞をコピー")}</button>
            <button className={BTN2} onClick={copyWithChords}>{t("コード付きでコピー")}</button>
            <button className={BTN2} onClick={() => downloadText(`${sel.title}.txt`, `${sel.title}\n${sel.chords}\n\n${sel.lyrics}`)}>{t("テキストで書き出す")}</button>
            <button className={BTN2} onClick={() => { const dup = { ...sel, id: Date.now(), title: `${sel.title}${t("のコピー")}` }; setLyrics([...lyrics, dup]); setSelId(dup.id); }}>{t("複製")}</button>
            {lyrics.length > 1 && <button className={BTN2} onClick={() => { const rest = lyrics.filter((l) => l.id !== sel.id); setLyrics(rest); setSelId(rest[0]?.id ?? 0); }}><LucideGlyph name="trash-2" size={13} /> {t("この曲を削除")}</button>}
          </div>
        </>
      )}
      <LogPanel appId="lyricsmemo" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 17. Kalimba ---------------- */
const KALIMBA_NOTES: [string, number][] = [
  ["ド", 261.63], ["レ", 293.66], ["ミ", 329.63], ["ファ", 349.23], ["ソ", 392.0], ["ラ", 440.0], ["シ", 493.88],
  ["ド'", 523.25], ["レ'", 587.33], ["ミ'", 659.25], ["ファ'", 698.46], ["ソ'", 783.99], ["ラ'", 880.0], ["シ'", 987.77],
  ["ド''", 1046.5], ["レ''", 1174.66], ["ミ''", 1318.51],
];
const KALIMBA_SONGS: { name: string; seq: string[] }[] = [
  { name: "きらきら星", seq: ["ド", "ド", "ソ", "ソ", "ラ", "ラ", "ソ", "ファ", "ファ", "ミ", "ミ", "レ", "レ", "ド"] },
  { name: "かえるのうた", seq: ["ド", "レ", "ミ", "ファ", "ミ", "レ", "ド", "ミ", "ファ", "ソ", "ラ", "ソ", "ファ", "ミ"] },
  { name: "チューリップ", seq: ["ド", "レ", "ミ", "ド", "レ", "ミ", "ソ", "ミ", "レ", "ド", "レ", "ミ", "レ"] },
];
export function KalimbaApp() {
  const { log, addLog, clearLog } = useAppLog("kalimba");
  const [vol, setVol] = useLocal("webos.kalimba.vol.v1", 0.5);
  const [active, setActive] = useState<string | null>(null);
  const [rec, setRec] = useLocal<string[]>("webos.newmedia.kalimba.rec.v1", []);
  const [recording, setRecording] = useState(false);
  const [playingBack, setPlayingBack] = useState(false);
  const [timbre, setTimbre] = useLocal("webos.newmedia.kalimba.timbre.v1", "sine");
  const [sustain, setSustain] = useLocal("webos.newmedia.kalimba.sustain.v1", 1.2);
  const [octave, setOctave] = useLocal("webos.newmedia.kalimba.octave.v1", 1);
  const [songIdx, setSongIdx] = useState(0);
  const [songStep, setSongStep] = useState(-1);
  const [abc, setAbc] = useLocal("webos.newmedia.kalimba.abc.v1", false);
  const [playCount, setPlayCount] = useState(0);
  const [demo, setDemo] = useState(false);
  const timers = useRef<number[]>([]);
  const NOTE_LETTERS: Record<string, string> = { "ド": "C", "レ": "D", "ミ": "E", "ファ": "F", "ソ": "G", "ラ": "A", "シ": "B" };
  const labelOf = (name: string) => abc ? name.replace(/^(ド|レ|ミ|ファ|ソ|ラ|シ)/, (m) => NOTE_LETTERS[m] ?? m) : name;
  const strike = (name: string, freq: number) => {
    tone(freq * octave, sustain, timbre === "triangle" ? "triangle" : timbre === "square" ? "square" : "sine", vol);
    setPlayCount((c) => c + 1);
    setActive(name);
    window.setTimeout(() => setActive(null), 220);
    if (recording) setRec((r) => [...r, name].slice(-200));
    if (songStep >= 0) {
      const song = KALIMBA_SONGS[songIdx];
      if (song.seq[songStep] === name) setSongStep(songStep + 1 >= song.seq.length ? -1 : songStep + 1);
    }
  };
  const playRec = () => {
    if (!rec.length || playingBack) return;
    setPlayingBack(true);
    rec.forEach((name, i) => {
      const found = KALIMBA_NOTES.find(([n]) => n === name);
      if (!found) return;
      timers.current.push(window.setTimeout(() => {
        tone(found[1] * octave, sustain, "sine", vol);
        setActive(name);
        if (i === rec.length - 1) { setPlayingBack(false); window.setTimeout(() => setActive(null), 220); }
      }, i * 420));
    });
    addLog(`${t("録音を再生")}：${rec.length}`);
  };
  const playDemo = () => {
    if (demo) return;
    const song = KALIMBA_SONGS[songIdx];
    setDemo(true);
    song.seq.forEach((name, i) => {
      const found = KALIMBA_NOTES.find(([n]) => n === name);
      if (!found) return;
      timers.current.push(window.setTimeout(() => {
        tone(found[1] * octave, sustain, "sine", vol);
        setActive(name);
        if (i === song.seq.length - 1) { setDemo(false); window.setTimeout(() => setActive(null), 250); }
      }, i * 480));
    });
    addLog(`${t("デモ演奏")}：${song.name}`);
  };
  useEffect(() => () => { timers.current.forEach((id) => clearTimeout(id)); }, []);
  const song = KALIMBA_SONGS[songIdx];
  const songNames = [t("きらきら星"), t("かえるのうた"), t("チューリップ")];
  return (
    <div className={ROOT}>
      <Head icon="music" title={t("カリンバ")} accent="bg-amber-700" />
      <div className="flex items-end justify-center gap-1.5 rounded-3xl bg-gradient-to-b from-amber-900 to-amber-950 p-4 pt-6">
        {KALIMBA_NOTES.map(([name, freq], i) => {
          const h = 190 - Math.abs(i - 8) * 8;
          const isTarget = songStep >= 0 && song.seq[songStep] === name;
          return (
            <button key={name}
              className={`flex min-w-0 flex-1 flex-col items-center justify-start rounded-b-full pt-2 text-[10px] font-bold transition-all ${active === name ? "bg-amber-200 text-amber-900" : isTarget ? "bg-emerald-300 text-emerald-900 ring-2 ring-emerald-100" : "bg-gradient-to-b from-slate-200 to-slate-400 text-slate-700"}`}
              style={{ height: h }}
              onPointerDown={() => strike(name, freq)}>
              {labelOf(name)}
            </button>
          );
        })}
      </div>
      <div className="flex gap-2">
        <Kpi k={t("録音した音")} v={String(rec.length)} />
        <Kpi k={t("オクターブ")} v={`×${octave}`} />
        <Kpi k={t("弾いた音")} v={String(playCount)} />
        <Kpi k={t("ガイド")} v={songStep >= 0 ? `${Math.min(songStep + 1, song.seq.length)} / ${song.seq.length}` : "—"} />
      </div>
      <Sect title={t("曲ガイド")}>
        <div className="mb-2 flex flex-wrap gap-2">
          {KALIMBA_SONGS.map((s, i) => (
            <button key={s.name} className={songIdx === i ? BTN : BTN2} onClick={() => { setSongIdx(i); setSongStep(-1); }}>{songNames[i]}</button>
          ))}
        </div>
        <div className="mb-2 flex flex-wrap gap-1 text-sm">
          {song.seq.map((n, i) => (
            <span key={i} className={`rounded px-1.5 py-0.5 ${songStep === i ? "bg-emerald-500 text-white" : songStep > i ? "bg-slate-200 text-slate-500 dark:text-slate-400 dark:bg-slate-800" : "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-200"}`}>{labelOf(n)}</span>
          ))}
        </div>
        {songStep === -1
          ? <button className={BTN} onClick={() => setSongStep(0)}>{t("ガイド開始")}</button>
          : <button className={BTN2} onClick={() => setSongStep(-1)}>{t("ガイド終了")}</button>}
        <button className={BTN2} onClick={playDemo} disabled={demo}><LucideGlyph name="play" size={11} /> {t("デモ演奏")}</button>
        <label className="flex items-center gap-2 text-sm"><Switch checked={abc} onChange={setAbc} label={t("音名をABCで表示")} />{t("音名をABCで表示")}</label>
        {songStep >= 0 && <span className="ml-2 text-sm text-emerald-600 dark:text-emerald-300">{t("光ったキーを弾いてください")}</span>}
      </Sect>
      <div className="flex flex-wrap gap-2">
        {recording
          ? <button className={BTN2} onClick={() => setRecording(false)}><LucideGlyph name="square" size={12} /> {t("録音を止める")}</button>
          : <button className={BTN} onClick={() => { setRec([]); setRecording(true); }}><LucideGlyph name="circle" size={12} /> {t("録音する")}</button>}
        <button className={BTN2} onClick={playRec} disabled={!rec.length || playingBack}><LucideGlyph name="play" size={11} /> {t("録音を再生")}</button>
        {rec.length > 0 && <button className={BTN2} onClick={() => setRec([])}>{t("録音を消す")}</button>}
        <Tabs value={String(octave)} onChange={(v) => setOctave(Number(v))} items={[1, 2].map((o) => ({ value: String(o), label: o === 1 ? t("低い音域") : t("高い音域") }))} />
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={LBL}>{t("音量")}
          <input type="range" min={0.1} max={1} step={0.05} value={vol} onChange={(e) => setVol(parseFloat(e.target.value))} />
        </label>
        <label className={LBL}>{t("余韻の長さ")} {sustain}{t("秒")}
          <input type="range" min={0.4} max={2.5} step={0.1} value={sustain} onChange={(e) => setSustain(parseFloat(e.target.value))} />
        </label>
        <label className={LBL}>{t("音色")}
          <select className={SEL} value={timbre} onChange={(e) => setTimbre(e.target.value)}>
            <option value="sine">{t("やわらかい")}</option>
            <option value="triangle">{t("まるい")}</option>
            <option value="square">{t("はっきり")}</option>
          </select>
        </label>
      </div>
      {rec.length > 0 && <div className="text-sm text-slate-300">{t("録音")}：{rec.join(" ")}</div>}
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("金属のキーをタップして演奏します。録音して再生もできます。")}</div>
      <LogPanel appId="kalimba" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 18. Ukulele chords ---------------- */
const UKE_CHORDS: Record<string, { frets: [number, number, number, number]; fingers: string }> = {
  C: { frets: [0, 0, 0, 3], fingers: "4弦3フレットを薬指" },
  Am: { frets: [2, 0, 0, 0], fingers: "4弦2フレットを中指" },
  F: { frets: [2, 0, 1, 0], fingers: "4弦2フレット中指・2弦1フレット人差し指" },
  G: { frets: [0, 2, 3, 2], fingers: "3弦2フレット人差し指・2弦3フレット中指・1弦2フレット薬指" },
  G7: { frets: [0, 2, 1, 2], fingers: "3弦2フレット・2弦1フレット・1弦2フレット" },
  Dm: { frets: [2, 2, 1, 0], fingers: "4弦2フレット・3弦2フレット・2弦1フレット" },
  Em: { frets: [0, 4, 3, 2], fingers: "3弦4フレット・2弦3フレット・1弦2フレット" },
  A: { frets: [2, 1, 0, 0], fingers: "4弦2フレット中指・3弦1フレット人差し指" },
  D: { frets: [2, 2, 2, 0], fingers: "4・3・2弦の2フレットを押さえる" },
  E7: { frets: [1, 2, 0, 2], fingers: "4弦1フレット・3弦2フレット・1弦2フレット" },
  C7: { frets: [0, 0, 0, 1], fingers: "1弦1フレットを人差し指" },
  A7: { frets: [0, 1, 0, 0], fingers: "3弦1フレットを人差し指" },
};
const UKE_STRINGS = [392.0, 261.63, 329.63, 440.0]; // G C E A (4弦→1弦)
const UKE_SONGS: { name: string; chords: string[] }[] = [
  { name: "カノン進行", chords: ["C", "G", "Am", "Em", "F", "C", "F", "G"] },
  { name: "定番の4コード", chords: ["C", "G", "Am", "F"] },
  { name: "島の歌", chords: ["C", "Am", "F", "G7"] },
];
export function UkuleleApp() {
  const { log, addLog, clearLog } = useAppLog("ukulele");
  const [chord, setChord] = useLocal("webos.ukulele.chord.v1", "C");
  const [vol, setVol] = useLocal("webos.ukulele.vol.v1", 0.4);
  const [favs, setFavs] = useLocal<string[]>("webos.newmedia.ukulele.favs.v1", []);
  const [history, setHistory] = useLocal<string[]>("webos.newmedia.ukulele.history.v1", []);
  const [songIdx, setSongIdx] = useState(0);
  const [auto, setAuto] = useState(false);
  const [bpm, setBpm] = useLocal("webos.newmedia.ukulele.bpm.v1", 80);
  const [songPos, setSongPos] = useState(0);
  const [strum, setStrum] = useLocal("webos.newmedia.ukulele.strum.v1", "down");
  const [favOnly, setFavOnly] = useLocal("webos.newmedia.ukulele.favonly.v1", false);
  const [customProg, setCustomProg] = useState<string[]>([]);
  const timers = useRef<number[]>([]);
  const info = UKE_CHORDS[chord];
  const playChord = (name: string) => {
    const c = UKE_CHORDS[name];
    if (!c) return;
    const stagger = strum === "arp" ? 170 : 70;
    c.frets.forEach((f, i) => {
      window.setTimeout(() => tone(UKE_STRINGS[i] * Math.pow(2, f / 12), 0.9, "triangle", vol), i * stagger);
    });
    if (strum === "updown") {
      c.frets.forEach((f, i) => {
        window.setTimeout(() => tone(UKE_STRINGS[i] * Math.pow(2, f / 12), 0.7, "triangle", vol * 0.8), 320 + (3 - i) * 60);
      });
    }
    setHistory((h) => [name, ...h.filter((x) => x !== name)].slice(0, 8));
  };
  const pick = (name: string) => { setChord(name); playChord(name); };
  const activeProg = customProg.length ? customProg : UKE_SONGS[songIdx].chords;
  const playSong = () => {
    const beatMs = 60000 / bpm * 2;
    setAuto(true);
    activeProg.forEach((name, i) => {
      timers.current.push(window.setTimeout(() => { setSongPos(i); setChord(name); playChord(name); }, i * beatMs));
    });
    timers.current.push(window.setTimeout(() => setAuto(false), activeProg.length * beatMs));
    addLog(`${t("自動演奏")}：${customProg.length ? t("ランダム進行") : UKE_SONGS[songIdx].name}`);
  };
  const stepProg = (dir: 1 | -1) => {
    const next = (songPos + dir + activeProg.length) % activeProg.length;
    setSongPos(next);
    pick(activeProg[next]);
  };
  const makeRandomProg = () => {
    const keys = Object.keys(UKE_CHORDS);
    const prog = Array.from({ length: 4 }, () => keys[Math.floor(Math.random() * keys.length)]);
    setCustomProg(prog);
    setSongPos(0);
    addLog(`${t("ランダム進行")}：${prog.join(" ")}`);
  };
  const stopSong = () => { timers.current.forEach((id) => clearTimeout(id)); timers.current = []; setAuto(false); };
  useEffect(() => () => { timers.current.forEach((id) => clearTimeout(id)); }, []);
  const songNames = [t("カノン進行"), t("定番の4コード"), t("島の歌")];
  const favSet = new Set(favs);
  return (
    <div className={ROOT}>
      <Head icon="music" title={t("ウクレレコード")} accent="bg-orange-500" />
      <div className="flex flex-wrap gap-2">
        {Object.keys(UKE_CHORDS).filter((name) => !favOnly || favSet.has(name)).map((name) => (
          <button key={name} className={chord === name ? BTN : BTN2} onClick={() => pick(name)}>{name}{favSet.has(name) ? " ★" : ""}</button>
        ))}
        <label className="flex items-center gap-2 text-sm"><Switch checked={favOnly} onChange={setFavOnly} label={"★ " + t("お気に入りだけ")} /><LucideGlyph name="star" size={12} color="#f59e0b" /> {t("お気に入りだけ")}</label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={LBL}>{t("弾き方")}</span>
        <Tabs value={strum} onChange={setStrum} items={([["down", t("ダウン")], ["updown", t("アップダウン")], ["arp", t("アルペジオ")]] as [string, string][]).map(([id, label]) => ({ value: id, label }))} />
      </div>
      <div className="flex gap-4">
        <svg viewBox="0 0 120 150" className="h-48 shrink-0">
          <rect x={10} y={10} width={100} height={130} rx={8} fill="#78350f" />
          {[0, 1, 2, 3, 4].map((f) => (
            <line key={f} x1={22} y1={28 + f * 26} x2={98} y2={28 + f * 26} stroke="#d6d3d1" strokeWidth={f === 0 ? 4 : 1.5} />
          ))}
          {[0, 1, 2, 3].map((s) => (
            <line key={s} x1={22 + s * 25.3} y1={24} x2={22 + s * 25.3} y2={132} stroke="#fbbf24" strokeWidth={1.5} />
          ))}
          {info.frets.map((f, s) => f > 0
            ? <circle key={s} cx={22 + s * 25.3} cy={28 + (f - 0.5) * 26} r={9} fill="#f59e0b" stroke="#fff" strokeWidth={1.5} />
            : <text key={s} x={22 + s * 25.3} y={20} textAnchor="middle" fontSize={11} fill="#e7e5e4">○</text>)}
          {[4, 3, 2, 1].map((n, i) => (
            <text key={n} x={22 + i * 25.3} y={148} textAnchor="middle" fontSize={10} fill="#a8a29e">{n}{t("弦")}</text>
          ))}
        </svg>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="text-4xl font-bold">{chord}</div>
          <div className="text-sm text-slate-300">{t("押さえ方")}：{t(info.fingers)}</div>
          <div className="font-mono text-sm text-slate-500 dark:text-slate-400">{t("フレット")}（4{t("弦")}→1{t("弦")}）：{info.frets.join(" - ")}</div>
          <div className="flex flex-wrap gap-2">
            <button className={BTN} onClick={() => playChord(chord)}><LucideGlyph name="volume-2" size={14} /> {t("このコードを鳴らす")}</button>
            <button className={favSet.has(chord) ? BTN : BTN2} onClick={() => setFavs(favSet.has(chord) ? favs.filter((f) => f !== chord) : [...favs, chord])}>
              {favSet.has(chord) ? t("お気に入りから外す") : t("お気に入りに追加")}
            </button>
          </div>
          <label className={LBL}>{t("音量")}
            <input type="range" min={0.1} max={1} step={0.05} value={vol} onChange={(e) => setVol(parseFloat(e.target.value))} />
          </label>
          {history.length > 0 && <div className="text-sm text-slate-500 dark:text-slate-400">{t("最近見たコード")}：{history.join(" → ")}</div>}
        </div>
      </div>
      <Sect title={t("曲の自動演奏")}>
        <div className="mb-2 flex flex-wrap gap-2">
          {UKE_SONGS.map((s, i) => (
            <button key={s.name} className={songIdx === i && !customProg.length ? BTN : BTN2} onClick={() => { setSongIdx(i); setCustomProg([]); setSongPos(0); }}>{songNames[i]}</button>
          ))}
          <button className={BTN2} onClick={makeRandomProg}><LucideGlyph name="dices" size={14} /> {t("ランダム進行")}</button>
          {customProg.length > 0 && <span className="self-center text-sm text-orange-300">{t("ランダム進行")}：{customProg.join(" → ")}</span>}
        </div>
        <div className="mb-2 flex flex-wrap gap-1">
          {activeProg.map((name, i) => (
            <button key={i} className={`rounded px-2 py-1 font-mono ${songPos === i ? "bg-orange-500 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-200"}`} onClick={() => { setSongPos(i); pick(name); }}>{name}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {auto ? <button className={BTN2} onClick={stopSong}><LucideGlyph name="square" size={12} /> {t("自動演奏を止める")}</button> : <button className={BTN} onClick={playSong}><LucideGlyph name="play" size={11} /> {t("自動演奏")}</button>}
          <button className={BTN2} onClick={() => stepProg(-1)}><LucideGlyph name="chevron-left" size={13} /> {t("前へ")}</button>
          <button className={BTN2} onClick={() => stepProg(1)}>{t("次へ")} <LucideGlyph name="chevron-right" size={13} /></button>
          <label className={LBL}>{t("テンポ")} {bpm} BPM
            <input type="range" min={50} max={140} value={bpm} onChange={(e) => setBpm(parseInt(e.target.value))} />
          </label>
        </div>
      </Sect>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("弦は左から4弦（ソ）・3弦（ド）・2弦（ミ）・1弦（ラ）です。丸が押さえる場所です。")}</div>
      <LogPanel appId="ukulele" log={log} onClear={clearLog} />
    </div>
  );
}

/* ---------------- 19. Synth pad ---------------- */
const PAD_ROWS: { name: string; type: OscillatorType; base: number; color: string }[] = [
  { name: "ベース", type: "sawtooth", base: 110, color: "#7c3aed" },
  { name: "リード", type: "square", base: 220, color: "#2563eb" },
  { name: "パッド", type: "triangle", base: 330, color: "#059669" },
  { name: "ベル", type: "sine", base: 440, color: "#d97706" },
];
const SCALE_SEMIS = [0, 2, 4, 5, 7, 9, 11, 12];
export function SynthpadApp() {
  const { log, addLog, clearLog } = useAppLog("synthpad");
  const audioRef = useRef<{ ctx: AudioContext; input: BiquadFilterNode; master: GainNode } | null>(null);
  const voices = useRef<Map<string, { osc: OscillatorNode; gain: GainNode }>>(new Map());
  const [started, setStarted] = useState(false);
  const [vol, setVol] = useLocal("webos.synthpad.vol.v1", 0.4);
  const [filterHz, setFilterHz] = useLocal("webos.newmedia.synthpad.filter.v1", 4000);
  const [echo, setEcho] = useLocal("webos.newmedia.synthpad.echo.v1", false);
  const [tempo, setTempo] = useLocal("webos.newmedia.synthpad.tempo.v1", 100);
  const [arp, setArp] = useState(false);
  const [chordMode, setChordMode] = useLocal("webos.newmedia.synthpad.chord.v1", false);
  const [wave, setWave] = useLocal("webos.synthpad.wave.v1", "sawtooth");
  const [active, setActive] = useState<Set<string>>(new Set());
  const [rec, setRec] = useLocal<{ row: number; col: number; at: number }[]>("webos.newmedia.synthpad.rec.v1", []);
  const [recording, setRecording] = useState(false);
  const recStart = useRef(0);
  const timers = useRef<number[]>([]);
  const ensure = () => {
    if (audioRef.current) return audioRef.current;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = filterHz;
    const master = ctx.createGain();
    master.gain.value = vol;
    filter.connect(master);
    master.connect(ctx.destination);
    if (echo) {
      const delay = ctx.createDelay(1);
      delay.delayTime.value = 0.28;
      const fb = ctx.createGain(); fb.gain.value = 0.35;
      const wet = ctx.createGain(); wet.gain.value = 0.3;
      master.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(ctx.destination);
    }
    audioRef.current = { ctx, input: filter, master };
    return audioRef.current;
  };
  const noteOn = (row: number, col: number) => {
    const a = ensure();
    void a.ctx.resume();
    const semis = SCALE_SEMIS[col];
    const freqs = chordMode ? [0, 4, 7] : [0];
    freqs.forEach((add) => {
      const key = `${row}:${col}:${add}`;
      if (voices.current.has(key)) return;
      const osc = a.ctx.createOscillator();
      osc.type = (wave || PAD_ROWS[row].type) as OscillatorType;
      osc.frequency.value = PAD_ROWS[row].base * Math.pow(2, (semis + add) / 12);
      const g = a.ctx.createGain();
      g.gain.setValueAtTime(0.0001, a.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.5, a.ctx.currentTime + 0.03);
      osc.connect(g);
      g.connect(a.input);
      osc.start();
      voices.current.set(key, { osc, gain: g });
    });
    setActive((s) => new Set(s).add(`${row}:${col}`));
    if (recording) setRec((r) => [...r, { row, col, at: Date.now() - recStart.current }].slice(-300));
  };
  const noteOff = (row: number, col: number) => {
    const a = audioRef.current;
    if (!a) return;
    [0, 4, 7].forEach((add) => {
      const key = `${row}:${col}:${add}`;
      const v = voices.current.get(key);
      if (!v) return;
      v.gain.gain.cancelScheduledValues(a.ctx.currentTime);
      v.gain.gain.setValueAtTime(Math.max(0.0001, v.gain.gain.value), a.ctx.currentTime);
      v.gain.gain.exponentialRampToValueAtTime(0.0001, a.ctx.currentTime + 0.25);
      window.setTimeout(() => { try { v.osc.stop(); } catch { /* noop */ } }, 300);
      voices.current.delete(key);
    });
    setActive((s) => { const n = new Set(s); n.delete(`${row}:${col}`); return n; });
  };
  const allOff = () => {
    voices.current.forEach((_v, key) => {
      const [r, c] = key.split(":").map(Number);
      void r; noteOff(r, c);
    });
    setActive(new Set());
  };
  const playArp = () => {
    if (arp) { setArp(false); timers.current.forEach((id) => clearTimeout(id)); timers.current = []; return; }
    setArp(true);
    const stepMs = 60000 / tempo / 2;
    let step = 0;
    const cols = [0, 2, 4, 7, 4, 2];
    const tick = () => {
      const col = cols[step % cols.length];
      noteOn(1, col);
      timers.current.push(window.setTimeout(() => noteOff(1, col), stepMs * 0.9));
      step++;
      timers.current.push(window.setTimeout(tick, stepMs));
    };
    tick();
    addLog(t("アルペジオ開始"));
  };
  const playRec = () => {
    if (!rec.length) return;
    rec.forEach((ev) => {
      timers.current.push(window.setTimeout(() => {
        noteOn(ev.row, ev.col);
        window.setTimeout(() => noteOff(ev.row, ev.col), 350);
      }, ev.at));
    });
    addLog(`${t("録音を再生")}：${rec.length}`);
  };
  useEffect(() => () => {
    timers.current.forEach((id) => clearTimeout(id));
    voices.current.forEach((v) => { try { v.osc.stop(); } catch { /* noop */ } });
    void audioRef.current?.ctx.close().catch(() => undefined);
  }, []);
  const waveOptions: [string, string][] = [["sawtooth", t("のこぎり波")], ["square", t("矩形波")], ["triangle", t("三角波")], ["sine", t("サイン波")]];
  const rowNames = [t("ベース"), t("リード"), t("パッド"), t("ベル")];
  return (
    <div className={ROOT}>
      <Head icon="sliders-horizontal" title={t("シンセパッド")} accent="bg-violet-600" />
      {!started && <button className={BTN} onClick={() => { ensure(); setStarted(true); addLog(t("シンセを開始")); }}><LucideGlyph name="play" size={11} /> {t("シンセを開始")}</button>}
      <div className="space-y-2">
        {PAD_ROWS.map((row, r) => (
          <div key={row.name} className="flex items-center gap-2">
            <div className="w-16 shrink-0 text-sm text-slate-300">{rowNames[r]}</div>
            <div className="grid flex-1 grid-cols-8 gap-1.5">
              {SCALE_SEMIS.map((_, c) => {
                const isOn = active.has(`${r}:${c}`);
                return (
                  <button key={c}
                    className="h-14 touch-none rounded-xl font-mono text-xs text-white transition-all"
                    style={{ background: isOn ? "#f8fafc" : row.color, color: isOn ? "#0f172a" : "#ffffff", transform: isOn ? "scale(0.94)" : undefined }}
                    onPointerDown={() => { if (started) noteOn(r, c); }}
                    onPointerUp={() => noteOff(r, c)}
                    onPointerLeave={() => noteOff(r, c)}>
                    {["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"][c]}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <Kpi k={t("押しているパッド")} v={String(active.size)} />
        <Kpi k={t("フィルター")} v={`${filterHz} Hz`} />
        <Kpi k={t("録音した音")} v={String(rec.length)} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("音量")}
          <input type="range" min={0.05} max={1} step={0.05} value={vol} onChange={(e) => { const v = parseFloat(e.target.value); setVol(v); if (audioRef.current) audioRef.current.master.gain.value = v; }} />
        </label>
        <label className={LBL}>{t("フィルター")} {filterHz} Hz
          <input type="range" min={300} max={8000} step={100} value={filterHz} onChange={(e) => { const v = parseInt(e.target.value); setFilterHz(v); if (audioRef.current) audioRef.current.input.frequency.value = v; }} />
        </label>
        <label className={LBL}>{t("波形")}
          <select className={SEL} value={wave} onChange={(e) => setWave(e.target.value)}>
            {waveOptions.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </label>
        <label className={LBL}>{t("テンポ")} {tempo} BPM
          <input type="range" min={60} max={160} value={tempo} onChange={(e) => setTempo(parseInt(e.target.value))} />
        </label>
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("エコーの切り替えは、シンセを開始し直すと反映されます。")}</div>
      <div className="flex flex-wrap gap-2">
        <label className="flex items-center gap-2 text-sm"><Switch checked={echo} onChange={setEcho} label={t("エコー")} />{t("エコー")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={chordMode} onChange={setChordMode} label={t("コードモード")} />{t("コードモード")}</label>
        <button className={arp ? BTN : BTN2} onClick={playArp}>{arp ? t("アルペジオを止める") : t("アルペジオ")}</button>
        <button className={BTN2} onClick={allOff}>{t("すべての音を止める")}</button>
        {recording
          ? <button className={BTN2} onClick={() => setRecording(false)}><LucideGlyph name="square" size={12} /> {t("録音を止める")}</button>
          : <button className={BTN2} onClick={() => { setRec([]); recStart.current = Date.now(); setRecording(true); }}><LucideGlyph name="circle" size={12} /> {t("録音する")}</button>}
        <button className={BTN2} onClick={playRec} disabled={!rec.length}><LucideGlyph name="play" size={11} /> {t("録音を再生")}</button>
        {rec.length > 0 && <button className={BTN2} onClick={() => setRec([])}>{t("録音を消す")}</button>}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("パッドを押している間だけ音が鳴ります。コードモードでは和音になります。")}</div>
      <LogPanel appId="synthpad" log={log} onClear={clearLog} />
    </div>
  );
}
