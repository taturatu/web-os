import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, ROOT, StatsLine, beep, useGameStats, useLocal, AppHeader, Tabs, Switch, SEL } from "./shared";

import { t } from "../../lib/i18n";
import "../i18n/pack-games1";
import { I18nText } from "../../components/I18nText";

/* ---------- 共通ヘルパー（B07） ---------- */
function useElapsed(running: boolean) {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [running]);
  return [sec, setSec] as const;
}
function fmt(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}
function copyText(text: string, ok: () => void) {
  try {
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(ok).catch(ok);
    else ok();
  } catch { ok(); }
}
/** 見出し行：タイトル＋状態チップ（WebUI-kit の AppHeader へ移行） */
function Head({ title, chip }: { icon: string; title: string; chip?: string }) {
  return <AppHeader title={title} actions={chip ? <span className="rounded-full bg-sky-100 dark:bg-sky-900 px-2.5 py-0.5 text-xs font-medium text-sky-700 dark:text-sky-200 ring-1 ring-sky-300 dark:ring-sky-700">{chip}</span> : undefined} />;
}
const PANEL = "rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-300 dark:ring-slate-700";
const BAR = "flex flex-wrap items-center gap-2";

/* ---------------- サイモン ---------------- */
const SIMON_COLORS = [
  { id: 0, cls: "bg-emerald-500", freq: 329.63 }, { id: 1, cls: "bg-rose-500", freq: 261.63 },
  { id: 2, cls: "bg-amber-400", freq: 392.0 }, { id: 3, cls: "bg-sky-500", freq: 440.0 },
];
const SIMON_SPEEDS: Record<string, number> = { slow: 850, normal: 600, fast: 380 };
export function SimonApp() {
  const [seq, setSeq] = useState<number[]>([]);
  const [inputIdx, setInputIdx] = useState(0);
  const [flash, setFlash] = useState(-1);
  const [msg, setMsg] = useState(t("スタートを押して、光る順番を覚えよう"));
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [practice, setPractice] = useState(false);
  const [missUsed, setMissUsed] = useState(false);
  const [isNewBest, setIsNewBest] = useState(false);
  const [speed, setSpeed] = useLocal("webos.simon.speed.v1", "normal");
  const [lenient, setLenient] = useLocal("webos.simon.lenient.v1", false);
  const [labels, setLabels] = useLocal("webos.simon.labels.v1", false);
  const [timbre, setTimbre] = useLocal<OscillatorType>("webos.simon.timbre.v1", "sine");
  const [sound, setSound] = useLocal("webos.simon.sound.v1", true);
  const [vib, setVib] = useLocal("webos.simon.vibrate.v1", false);
  const [history, setHistory] = useLocal<number[]>("webos.simon.history.v1", []);
  const { stats, recordScore } = useGameStats("simon", "webos.simon.best");
  const best = stats.best ?? 0;
  const timers = useRef<number[]>([]);
  const bestAtStart = useRef(0);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };
  useEffect(() => () => { timers.current.forEach((x) => clearTimeout(x)); }, []);
  const tone = (c: number, dur = 0.3) => { if (sound) beep(SIMON_COLORS[c].freq, dur, timbre, 0.2); };
  const playSeq = (s: number[]) => {
    const iv = SIMON_SPEEDS[speed] ?? 600;
    setPlaying(true);
    s.forEach((c, i) => {
      later(() => { setFlash(c); tone(c); }, iv * (i + 1));
      later(() => setFlash(-1), iv * (i + 1) + iv * 0.58);
    });
    later(() => { setPlaying(false); setMsg(t("あなたの番！同じ順に押してね")); }, iv * s.length + 400);
  };
  const start = () => {
    timers.current.forEach((x) => clearTimeout(x));
    timers.current = [];
    setFlash(-1); setPaused(false); setPractice(false); setMissUsed(false); setIsNewBest(false);
    bestAtStart.current = best;
    const s = [Math.floor(Math.random() * 4)];
    setSeq(s); setInputIdx(0);
    setMsg(t("よく見て覚えてね…"));
    playSeq(s);
  };
  const replay = () => {
    if (playing || paused || practice || seq.length === 0) return;
    setInputIdx(0);
    setMsg(t("よく見て覚えてね…"));
    playSeq(seq);
  };
  const gameOver = () => {
    recordScore(seq.length);
    setHistory((h) => [seq.length, ...h].slice(0, 8));
    if (seq.length > bestAtStart.current && bestAtStart.current > 0) setIsNewBest(true);
    setMsg(t("ゲームオーバー！レベル {n} まで到達しました", { n: seq.length }));
    setSeq([]);
  };
  const press = (c: number) => {
    if (practice) {
      tone(c, 0.25); setFlash(c); later(() => setFlash(-1), 200);
      if (vib) try { navigator.vibrate?.(30); } catch { /* unsupported */ }
      return;
    }
    if (playing || paused || seq.length === 0) return;
    tone(c, 0.25);
    setFlash(c);
    later(() => setFlash(-1), 200);
    if (vib) try { navigator.vibrate?.(30); } catch { /* unsupported */ }
    if (c !== seq[inputIdx]) {
      if (lenient && !missUsed) {
        setMissUsed(true);
        setMsg(t("ミス！寛容モードであと1回だけ見逃しました。最初から押してね"));
        setInputIdx(0);
        return;
      }
      gameOver();
      return;
    }
    if (inputIdx + 1 === seq.length) {
      const s = [...seq, Math.floor(Math.random() * 4)];
      setSeq(s); setInputIdx(0);
      setMsg(t("レベル {n}！", { n: s.length }));
      if (s.length % 5 === 0 && sound) { beep(523.25, 0.15, timbre, 0.2, 0); beep(659.25, 0.15, timbre, 0.2, 0.16); beep(783.99, 0.3, timbre, 0.2, 0.32); }
      later(() => playSeq(s), 700);
    } else setInputIdx(inputIdx + 1);
  };
  const inGame = seq.length > 0;
  return (
    <div className={ROOT}>
      <Head icon="circle" title={t("サイモン（色と音の記憶）")} chip={inGame ? t("レベル {n}", { n: seq.length }) : t("待機中")} />
      <div className={`${PANEL} flex flex-col gap-3`}>
        <div className="text-center text-sm">{msg}{isNewBest && <span className="ml-2 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-slate-900">{t("ベスト更新！")}</span>}</div>
        {paused && <div className="text-center text-lg font-bold text-amber-300">{<I18nText jp={"一時停止中"} />}</div>}
        <div className="mx-auto grid w-full max-w-[340px] grid-cols-2 gap-2">
          {SIMON_COLORS.map((c) => (
            <button key={c.id} onClick={() => press(c.id)} className={`${c.cls} flex h-32 items-center justify-center rounded-2xl text-3xl font-bold text-white/90 ring-2 ring-white/10 transition ${flash === c.id ? "brightness-150 scale-105" : "brightness-75"}`}>
              {labels ? c.id + 1 : ""}
            </button>
          ))}
        </div>
        {inGame && !playing && (
          <div className="flex items-center justify-center gap-1.5">
            {seq.map((_, i) => <span key={i} className={`h-2 w-2 rounded-full ${i < inputIdx ? "bg-emerald-400" : "bg-slate-600"}`} />)}
            <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">{inputIdx} / {seq.length}</span>
          </div>
        )}
      </div>
      <div className={BAR}>
        <button className={BTN} onClick={start}>{t("スタート")}</button>
        {inGame && !playing && <button className={BTN2} onClick={() => setPaused((p) => !p)}>{paused ? t("再開") : t("一時停止")}</button>}
        {inGame && !playing && !paused && !practice && <button className={BTN2} onClick={replay}>{t("シーケンスを再再生")}</button>}
        <label className="flex items-center gap-2 text-sm"><Switch checked={practice} onChange={(v) => { setPractice(v); if (v) setMsg(t("練習モード：自由に押して音を鳴らせます")); }} label={t("練習モード")} />{t("練習モード")}</label>
      </div>
      <div className={`${BAR} text-sm`}>
        <label className="flex items-center gap-1">{t("速度")}
          <select className={SEL} value={speed} onChange={(e) => setSpeed(e.target.value)}>
            <option value="slow">{t("ゆっくり")}</option><option value="normal">{t("普通")}</option><option value="fast">{t("速い")}</option>
          </select></label>
        <label className="flex items-center gap-1">{t("音色")}
          <select className={SEL} value={timbre} onChange={(e) => setTimbre(e.target.value as OscillatorType)}>
            <option value="sine">{t("まるい")}</option><option value="triangle">{t("やわらかい")}</option><option value="square">{t("しかくい")}</option>
          </select></label>
        <label className="flex items-center gap-1"><Switch checked={lenient} onChange={(v) => setLenient(v)} label={t("寛容モード（ミス1回OK）")} />{t("寛容モード（ミス1回OK）")}</label>
        <label className="flex items-center gap-1"><Switch checked={labels} onChange={(v) => setLabels(v)} label={t("数字ラベル")} />{t("数字ラベル")}</label>
        <label className="flex items-center gap-1"><Switch checked={sound} onChange={(v) => setSound(v)} label={t("効果音")} />{t("効果音")}</label>
        <label className="flex items-center gap-1"><Switch checked={vib} onChange={(v) => setVib(v)} label={t("バイブレーション")} />{t("バイブレーション")}</label>
      </div>
      <div className="text-center text-sm text-slate-500 dark:text-slate-400">{t("現在レベル：")}{seq.length}{t("／ベスト：")}{best}</div>
      {history.length > 0 && <div className="text-center text-xs text-slate-500">{t("直近の記録：")}{history.join(" / ")}</div>}
      <StatsLine stats={stats} showBest={false} />
    </div>
  );
}

/* ---------------- ライツアウト ---------------- */
function toggleAtN(grid: boolean[], i: number, size: number): boolean[] {
  const g = [...grid];
  const r = Math.floor(i / size), c = i % size;
  for (const [dr, dc] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const rr = r + dr, cc = c + dc;
    if (rr >= 0 && rr < size && cc >= 0 && cc < size) g[rr * size + cc] = !g[rr * size + cc];
  }
  return g;
}
function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}
export function LightsOutApp() {
  const [size, setSize] = useState(5);
  const [grid, setGrid] = useState<boolean[]>(() => Array(25).fill(false));
  const [initial, setInitial] = useState<boolean[]>(() => Array(25).fill(false));
  const [genPar, setGenPar] = useState<number[]>(() => Array(25).fill(0));
  const [playPar, setPlayPar] = useState<number[]>(() => Array(25).fill(0));
  const [undoStack, setUndoStack] = useState<{ g: boolean[]; p: number[]; m: number }[]>([]);
  const [moves, setMoves] = useState(0);
  const [started, setStarted] = useState(false);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 90000) + 10000);
  const [seedIn, setSeedIn] = useState("");
  const [hintCell, setHintCell] = useState(-1);
  const [paused, setPaused] = useState(false);
  const [sound, setSound] = useLocal("webos.lightsout.sound.v1", true);
  const [bestBySize, setBestBySize] = useLocal<Record<string, number>>("webos.lightsout.bestBySize.v1", {});
  const [hist, setHist] = useLocal<string[]>("webos.lightsout.history.v1", []);
  const { stats, recordScore } = useGameStats("lightsout");
  const recordedRef = useRef(false);
  const won = started && grid.every((v) => !v);
  const [sec, setSec] = useElapsed(started && !won && !paused);
  const lit = grid.filter(Boolean).length;
  /* 生成時の解法パリティと自分の押下パリティの差分＝解法どおりに残りで押すべきマス数 */
  const remainPar = genPar.reduce((acc, v, i) => acc + (v ^ (playPar[i] ?? 0)), 0);
  const newGame = (sz = size, sd = seed) => {
    const rnd = mulberry(sd * 100 + sz);
    let g = Array(sz * sz).fill(false) as boolean[];
    const par = Array(sz * sz).fill(0);
    const presses = sz === 3 ? 5 : sz === 4 ? 8 : 12;
    for (let i = 0; i < presses; i++) { const idx = Math.floor(rnd() * sz * sz); g = toggleAtN(g, idx, sz); par[idx] ^= 1; }
    if (g.every((v) => !v)) { g = toggleAtN(g, 0, sz); par[0] ^= 1; }
    setSize(sz); setGrid(g); setInitial(g); setGenPar(par); setPlayPar(Array(sz * sz).fill(0));
    setUndoStack([]); setMoves(0); setStarted(true); setHintCell(-1); setPaused(false); setSec(0);
    recordedRef.current = false;
  };
  useEffect(() => {
    if (won && !recordedRef.current) {
      recordedRef.current = true;
      recordScore(moves, true);
      setBestBySize((b) => { const k = String(size); return b[k] === undefined || moves < b[k] ? { ...b, [k]: moves } : b; });
      setHist((h) => [`${size}×${size} / ${moves}${t("手")} / ${fmt(sec)}`, ...h].slice(0, 6));
      if (sound) { beep(660, 0.15, "sine", 0.18); beep(880, 0.25, "sine", 0.18, 0.16); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won]);
  const pressCell = (i: number) => {
    if (!started || won || paused) return;
    setUndoStack((s) => [...s.slice(-49), { g: grid, p: playPar, m: moves }]);
    setGrid((g) => toggleAtN(g, i, size));
    setPlayPar((p) => p.map((v, j) => (j === i ? v ^ 1 : v)));
    setMoves((m) => m + 1);
    setHintCell(-1);
    if (sound) beep(520, 0.07, "triangle", 0.12);
  };
  const undo = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setGrid(last.g); setPlayPar(last.p); setMoves(last.m);
    setUndoStack((s) => s.slice(0, -1));
  };
  const hint = () => {
    for (let i = 0; i < size * size; i++) if ((genPar[i] ^ playPar[i]) === 1) { setHintCell(i); return; }
  };
  const applySeed = () => {
    const v = parseInt(seedIn, 10);
    if (Number.isFinite(v)) { setSeed(v); newGame(size, v); }
  };
  return (
    <div className={ROOT}>
      <Head icon="lightbulb" title={t("ライツアウト")} chip={started ? `${lit} ${t("個点灯中")}` : t("待機中")} />
      <p className="text-sm text-slate-500 dark:text-slate-400">{t("マスを押すと自分と上下左右が反転。全て消灯させよう。")}</p>
      <div className={BAR}>
        <label className="flex items-center gap-1 text-sm">{t("盤面")}
          <select className={SEL} value={size} onChange={(e) => { const v = parseInt(e.target.value); setSize(v); setStarted(false); setGrid(Array(v * v).fill(false)); }}>
            {[3, 4, 5].map((v) => <option key={v} value={v}>{v}×{v}</option>)}
          </select></label>
        <button className={BTN} onClick={() => { const sd = Math.floor(Math.random() * 90000) + 10000; setSeed(sd); newGame(size, sd); }}>{t("新しい問題")}</button>
        <button className={BTN2} disabled={!started || undoStack.length === 0} onClick={undo}>{t("アンドゥ")}</button>
        <button className={BTN2} disabled={!started} onClick={() => { setGrid(initial); setPlayPar(Array(size * size).fill(0)); setMoves(0); setUndoStack([]); setHintCell(-1); }}>{t("初期盤面に戻す")}</button>
        <button className={BTN2} disabled={!started || won} onClick={hint}>{t("ヒント")}</button>
        <button className={BTN2} disabled={!started || won} onClick={() => setPaused((p) => !p)}>{paused ? t("再開") : t("一時停止")}</button>
        <label className="flex items-center gap-1 text-sm"><Switch checked={sound} onChange={(v) => setSound(v)} label={t("効果音")} />{t("効果音")}</label>
      </div>
      <div className={`${BAR} text-sm`}>
        <span><LucideGlyph name="timer" size={12} /> {fmt(sec)}</span>
        <span>{moves} {t("手")}</span>
        {started && !won && <span className="text-sky-300">{t("あと {n} 手（解法の残り）", { n: remainPar })}</span>}
        <span>{t("シード：")}{seed}</span>
        <input className={`${IN} w-24`} inputMode="numeric" placeholder={t("シード入力")} value={seedIn} onChange={(e) => setSeedIn(e.target.value.replace(/[^0-9]/g, ""))} />
        <button className={BTN2} onClick={applySeed}>{t("このシードで挑戦")}</button>
        {bestBySize[String(size)] !== undefined && <span className="text-amber-300">{size}×{size} {t("ベスト：")}{bestBySize[String(size)]} {t("手")}</span>}
      </div>
      {!started && <p className="text-center text-sm text-amber-300">{t("まず「新しい問題」を押してください")}</p>}
      {paused ? (
        <div className={`${PANEL} py-10 text-center text-lg font-bold text-amber-300`}>{<I18nText jp={"一時停止中"} />}</div>
      ) : (
        <div className={`${PANEL} mx-auto w-full max-w-[360px]`}>
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${size}, minmax(0,1fr))` }}>
            {grid.map((on, i) => (
              <button key={i} disabled={!started || won} onClick={() => pressCell(i)}
                className={`aspect-square rounded-lg transition ${on ? "bg-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.5)]" : "bg-slate-700"} ${hintCell === i ? "ring-4 ring-sky-400" : ""} disabled:opacity-60`} />
            ))}
          </div>
        </div>
      )}
      {won && <div className="text-center text-lg text-emerald-300">{<I18nText jp={"クリア！"} />} {moves} {t("手")} / {fmt(sec)}</div>}
      {hist.length > 0 && <div className="text-xs text-slate-500">{t("クリア履歴：")}{hist.join(" ／ ")}</div>}
      <StatsLine stats={stats} bestLabel={t("最少手数")} />
    </div>
  );
}

/* ---------------- マスターマインド ---------------- */
const MM_COLORS = ["🔴", "🔵", "🟢", "🟡", "🟣", "🟠", "⚪", "🟤"];
function mmAnswer(pegs: number, colors: number, dup: boolean): number[] {
  if (dup) return Array.from({ length: pegs }, () => Math.floor(Math.random() * colors));
  const pool = Array.from({ length: colors }, (_, i) => i).sort(() => Math.random() - 0.5);
  return pool.slice(0, pegs);
}
export function MastermindApp() {
  const [pegs, setPegs] = useLocal("webos.mastermind.pegs.v1", 4);
  const [colorCount, setColorCount] = useLocal("webos.mastermind.colors.v1", 6);
  const [dup, setDup] = useLocal("webos.mastermind.dup.v1", true);
  const [sound, setSound] = useLocal("webos.mastermind.sound.v1", true);
  const [answer, setAnswer] = useState<number[]>(() => mmAnswer(4, 6, true));
  const [guess, setGuess] = useState<number[]>([0, 0, 0, 0]);
  const [selPeg, setSelPeg] = useState(0);
  const [history, setHistory] = useState<{ g: number[]; hit: number; blow: number }[]>([]);
  const [won, setWon] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);
  const [revealed, setRevealed] = useState<number[]>([]);
  const [copied, setCopied] = useState(false);
  const [byDiff, setByDiff] = useLocal<Record<string, { plays: number; wins: number }>>("webos.mastermind.byDiff.v1", {});
  const lost = !won && !gaveUp && history.length >= 10;
  const over = won || lost || gaveUp;
  const remain = Math.max(0, 10 - history.length);
  const { stats, recordResult } = useGameStats("mastermind");
  const recordedRef = useRef(false);
  const [sec, setSec] = useElapsed(!over && history.length >= 0 && !won);
  useEffect(() => {
    if ((won || lost) && !recordedRef.current) {
      recordedRef.current = true;
      recordResult(won ? "win" : "lose");
      const k = `${pegs}/${colorCount}/${dup ? "dup" : "nodup"}`;
      setByDiff((d) => { const cur = d[k] ?? { plays: 0, wins: 0 }; return { ...d, [k]: { plays: cur.plays + 1, wins: cur.wins + (won ? 1 : 0) } }; });
    }
    if (!won && !lost) recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won, lost]);
  const reset = (p = pegs, c = colorCount, d = dup) => {
    setAnswer(mmAnswer(p, c, d)); setGuess(Array(p).fill(0)); setSelPeg(0);
    setHistory([]); setWon(false); setGaveUp(false); setRevealed([]); setCopied(false); setSec(0);
  };
  const submit = () => {
    if (over) return;
    let hit = 0;
    const aLeft: number[] = [], gLeft: number[] = [];
    guess.forEach((g, i) => { if (g === answer[i]) hit++; else { aLeft.push(answer[i]); gLeft.push(g); } });
    let blow = 0;
    for (const g of gLeft) { const j = aLeft.indexOf(g); if (j >= 0) { blow++; aLeft.splice(j, 1); } }
    setHistory((p) => [{ g: [...guess], hit, blow }, ...p]);
    if (sound) beep(hit === pegs ? 880 : 440, 0.12, "sine", 0.15);
    if (hit === pegs) setWon(true);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (over) return;
      const n = parseInt(e.key, 10);
      if (Number.isFinite(n) && n >= 1 && n <= colorCount) {
        setGuess((g) => g.map((x, j) => (j === selPeg ? n - 1 : x)));
        setSelPeg((s) => Math.min(pegs - 1, s + 1));
      } else if (e.key === "Enter") submit();
      else if (e.key === "Backspace") setSelPeg((s) => Math.max(0, s - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over, colorCount, selPeg, pegs, guess, answer]);
  const hintReveal = () => {
    if (over || revealed.length >= 2) return;
    const cand = answer.map((_, i) => i).filter((i) => !revealed.includes(i));
    if (cand.length) setRevealed((r) => [...r, cand[Math.floor(Math.random() * cand.length)]]);
  };
  const copyResult = () => {
    const lines = history.slice().reverse().map((h, i) => `${i + 1}. ${h.g.map((g) => g + 1).join("-")} 🎯${h.hit} ◎${h.blow}`);
    copyText([t("マスターマインド結果"), won ? t("正解！ {n} 回で当てました", { n: history.length }) : t("ゲームオーバー"), ...lines].join("\n"), () => setCopied(true));
  };
  const diffKey = `${pegs}/${colorCount}/${dup ? "dup" : "nodup"}`;
  const dd = byDiff[diffKey];
  return (
    <div className={ROOT}>
      <Head icon="target" title={t("マスターマインド")} chip={over ? t("終了") : t("残り {n} 回", { n: remain })} />
      <p className="text-sm text-slate-500 dark:text-slate-400">{<I18nText jp={"隠れた色の並びを当てよう。[[icon:target]]=場所も色も一致、◎=色だけ一致。色ボタンはタップで切替、数字キーでも入力できます。"} />}</p>
      <div className={BAR}>
        <label className="flex items-center gap-1 text-sm">{t("桁数")}
          <select className={SEL} value={pegs} onChange={(e) => { const v = parseInt(e.target.value); setPegs(v); reset(v, colorCount, dup); }}>
            {[3, 4, 5].map((v) => <option key={v} value={v}>{v}</option>)}
          </select></label>
        <label className="flex items-center gap-1 text-sm">{t("色数")}
          <select className={SEL} value={colorCount} onChange={(e) => { const v = parseInt(e.target.value); setColorCount(v); reset(pegs, v, dup); }}>
            {[4, 6, 8].map((v) => <option key={v} value={v}>{v}</option>)}
          </select></label>
        <label className="flex items-center gap-1 text-sm"><Switch checked={dup} onChange={(v) => { setDup(v); reset(pegs, colorCount, v); }} label={t("重複あり")} />{t("重複あり")}</label>
        <label className="flex items-center gap-1 text-sm"><Switch checked={sound} onChange={(v) => setSound(v)} label={t("効果音")} />{t("効果音")}</label>
        <span className="text-sm"><LucideGlyph name="timer" size={12} /> {fmt(sec)}</span>
        <span className={`rounded-full px-2 py-0.5 text-sm font-bold ${remain <= 2 && !over ? "bg-rose-900 text-rose-200" : "bg-slate-700"}`}>{t("残り {n} 回", { n: remain })}</span>
      </div>
      <div className={`${PANEL} flex flex-col gap-3`}>
        <div className="flex flex-wrap items-center gap-2">
          {guess.map((g, i) => (
            <button key={i} disabled={over} onClick={() => { setSelPeg(i); setGuess((p) => p.map((x, j) => (j === i ? (x + 1) % colorCount : x))); }}
              className={`rounded-xl px-3 py-2 text-3xl disabled:opacity-50 ${selPeg === i ? "bg-slate-600 ring-2 ring-sky-400" : "bg-slate-100 dark:bg-slate-800"}`}>
              {MM_COLORS[g]}<span className="ml-0.5 align-middle text-xs text-slate-600 dark:text-slate-300">{g + 1}</span>
            </button>
          ))}
          <button className={BTN} onClick={submit} disabled={over}>{t("判定")}</button>
          <button className={BTN2} onClick={() => setGuess(Array(pegs).fill(0))} disabled={over}>{t("入力クリア")}</button>
        </div>
        <div className="flex flex-wrap gap-1">
          {MM_COLORS.slice(0, colorCount).map((c, i) => (
            <button key={i} disabled={over} className="rounded-lg bg-slate-700 px-2 py-1 text-lg hover:bg-slate-600 disabled:opacity-50" onClick={() => { setGuess((g) => g.map((x, j) => (j === selPeg ? i : x))); setSelPeg((s) => Math.min(pegs - 1, s + 1)); }}>
              {c}<span className="ml-0.5 text-xs">{i + 1}</span>
            </button>
          ))}
        </div>
        {revealed.length > 0 && (
          <div className="text-sm text-amber-300">{t("ヒント開示：")}{revealed.slice().sort((a, b) => a - b).map((i) => `${i + 1}${t("番目")} = ${MM_COLORS[answer[i]]}${answer[i] + 1}`).join(" ／ ")}</div>
        )}
      </div>
      <div className={BAR}>
        <button className={BTN2} onClick={hintReveal} disabled={over || revealed.length >= 2}>{t("ヒント（1色開示・残り {n} 回）", { n: 2 - revealed.length })}</button>
        <button className={BTN2} onClick={() => { setGaveUp(true); if (sound) beep(220, 0.2, "sine", 0.12); }} disabled={over}>{t("ギブアップ")}</button>
        <button className={BTN2} onClick={() => reset()}>{t("リセット")}</button>
        {over && <button className={BTN2} onClick={copyResult}>{copied ? t("コピーしました") : t("結果をコピー")}</button>}
      </div>
      <StatsLine stats={stats} />
      {dd && <div className="text-center text-xs text-slate-500">{t("この難易度の戦績：")} {dd.wins} {t("勝")} / {dd.plays} {t("戦")}</div>}
      {won && <div className="text-xl text-emerald-300">{<I18nText jp={"正解！"} icon="party-popper" />}{history.length} {t("回で当てました")}（{fmt(sec)}）</div>}
      {(lost || gaveUp) && <div className="text-xl text-rose-300">{gaveUp ? t("ギブアップ…正解は") : t("ゲームオーバー…正解は")}{answer.map((a) => `${MM_COLORS[a]}${a + 1}`).join(" ")} {t("でした。リセットでもう一度！")}</div>}
      <div className="flex flex-col gap-1">
        {history.map((h, i) => (
          <div key={i} onClick={() => { if (!over) { setGuess([...h.g]); setSelPeg(0); } }}
            className={`flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 text-lg ring-1 ring-slate-300 dark:ring-slate-700 ${over ? "" : "cursor-pointer hover:ring-2 hover:ring-sky-400"}`}>
            <span className="text-xs text-slate-500">{history.length - i}.</span>
            <span>{h.g.map((g) => `${MM_COLORS[g]}${g + 1}`).join(" ")}</span>
            <span className="text-sm"><LucideGlyph name="target" size={13} /> {h.hit} ／ ◎ {h.blow}</span>
          </div>
        ))}
        {history.length > 0 && !over && <div className="text-center text-xs text-slate-500">{t("履歴をタップすると、その予想を入力欄に戻せます")}</div>}
      </div>
    </div>
  );
}

/* ---------------- ハングマン ---------------- */
interface HangWord { w: string; hint: string; cat: string; meaning: string }
const HANG_WORDS: HangWord[] = [
  { w: "ELEPHANT", hint: "大きな動物", cat: "動物", meaning: "象" },
  { w: "PENGUIN", hint: "南極の鳥", cat: "動物", meaning: "ペンギン" },
  { w: "GIRAFFE", hint: "首が長い動物", cat: "動物", meaning: "キリン" },
  { w: "DOLPHIN", hint: "海の賢い動物", cat: "動物", meaning: "イルカ" },
  { w: "RABBIT", hint: "耳が長い動物", cat: "動物", meaning: "ウサギ" },
  { w: "BUTTERFLY", hint: "春の虫", cat: "動物", meaning: "蝶" },
  { w: "SANDWICH", hint: "パンにはさむ", cat: "食べ物", meaning: "サンドイッチ" },
  { w: "CHOCOLATE", hint: "甘いお菓子", cat: "食べ物", meaning: "チョコレート" },
  { w: "PANCAKE", hint: "朝ごはんの甘い焼き物", cat: "食べ物", meaning: "パンケーキ" },
  { w: "SPAGHETTI", hint: "細長い麺", cat: "食べ物", meaning: "スパゲッティ" },
  { w: "RAINBOW", hint: "雨上がりの空", cat: "自然", meaning: "虹" },
  { w: "MOUNTAIN", hint: "高いところ", cat: "自然", meaning: "山" },
  { w: "FOREST", hint: "木がたくさん", cat: "自然", meaning: "森" },
  { w: "VOLCANO", hint: "噴火する山", cat: "自然", meaning: "火山" },
  { w: "COMPUTER", hint: "これで遊んでる", cat: "道具・場所", meaning: "コンピューター" },
  { w: "LIBRARY", hint: "本がたくさん", cat: "道具・場所", meaning: "図書館" },
  { w: "TELESCOPE", hint: "星を見る道具", cat: "道具・場所", meaning: "望遠鏡" },
  { w: "GUITAR", hint: "弦楽器", cat: "道具・場所", meaning: "ギター" },
  { w: "BICYCLE", hint: "ペダルをこぐ乗り物", cat: "道具・場所", meaning: "自転車" },
  { w: "AIRPLANE", hint: "空を飛ぶ乗り物", cat: "道具・場所", meaning: "飛行機" },
  { w: "PENCIL", hint: "書く道具", cat: "学校", meaning: "鉛筆" },
  { w: "TEACHER", hint: "教えてくれる人", cat: "学校", meaning: "先生" },
  { w: "SCIENCE", hint: "実験する教科", cat: "学校", meaning: "理科" },
  { w: "HOMEWORK", hint: "家でやる課題", cat: "学校", meaning: "宿題" },
];
const HANG_CATS = ["すべて", "動物", "食べ物", "自然", "道具・場所", "学校"];
/* i18n: ハングマンの hint／意味／カテゴリは表示時に t(値) で引く動的キーのため、
   辞書の対象集合（AST センサス）に含めるよう、ここで明示的に列挙する。
   値そのものは安定キーとして生の日本語のまま保持する（カテゴリは localStorage に保存される）。 */
const HANG_I18N_KEYS: string[] = [
  t("大きな動物"),
  t("南極の鳥"),
  t("首が長い動物"),
  t("海の賢い動物"),
  t("耳が長い動物"),
  t("春の虫"),
  t("パンにはさむ"),
  t("甘いお菓子"),
  t("朝ごはんの甘い焼き物"),
  t("細長い麺"),
  t("雨上がりの空"),
  t("高いところ"),
  t("木がたくさん"),
  t("噴火する山"),
  t("これで遊んでる"),
  t("本がたくさん"),
  t("星を見る道具"),
  t("弦楽器"),
  t("ペダルをこぐ乗り物"),
  t("空を飛ぶ乗り物"),
  t("書く道具"),
  t("教えてくれる人"),
  t("実験する教科"),
  t("家でやる課題"),
  t("象"),
  t("ペンギン"),
  t("キリン"),
  t("イルカ"),
  t("ウサギ"),
  t("蝶"),
  t("サンドイッチ"),
  t("チョコレート"),
  t("パンケーキ"),
  t("スパゲッティ"),
  t("虹"),
  t("山"),
  t("森"),
  t("火山"),
  t("コンピューター"),
  t("図書館"),
  t("望遠鏡"),
  t("ギター"),
  t("自転車"),
  t("飛行機"),
  t("鉛筆"),
  t("先生"),
  t("理科"),
  t("宿題"),
  t("すべて"),
  t("動物"),
  t("食べ物"),
  t("自然"),
  t("道具・場所"),
  t("学校"),
];
void HANG_I18N_KEYS;

export function HangmanApp() {
  const [cat, setCat] = useLocal("webos.hangman.category.v1", "すべて");
  const [maxMiss, setMaxMiss] = useLocal("webos.hangman.maxMiss.v1", 6);
  const [sound, setSound] = useLocal("webos.hangman.sound.v1", true);
  const [streak, setStreak] = useLocal("webos.hangman.streak.v1", { cur: 0, best: 0 });
  const [hangHist, setHangHist] = useLocal<{ w: string; m: string; won: boolean; sec: number }[]>("webos.hangman.history.v1", []);
  const [wi, setWi] = useState(() => Math.floor(Math.random() * HANG_WORDS.length));
  const [used, setUsed] = useState<string[]>([]);
  const [hintLeft, setHintLeft] = useState(2);
  const entry = HANG_WORDS[wi];
  const word = entry.w;
  const misses = used.filter((l) => !word.includes(l)).length;
  const won = word.split("").every((l) => used.includes(l));
  const lost = misses >= maxMiss;
  const over = won || lost;
  const stage = Math.min(6, Math.floor((misses / maxMiss) * 6 + (misses > 0 ? 0.999 : 0)));
  const { stats, recordResult } = useGameStats("hangman");
  const recordedRef = useRef(false);
  const [sec, setSec] = useElapsed(!over);
  useEffect(() => {
    if (over && !recordedRef.current) {
      recordedRef.current = true;
      recordResult(won ? "win" : "lose");
      if (sound) beep(won ? 880 : 220, 0.2, "sine", 0.15);
      setHangHist((h) => [{ w: word, m: entry.meaning, won, sec }, ...h].slice(0, 8));
      setStreak((s) => won ? { cur: s.cur + 1, best: Math.max(s.best, s.cur + 1) } : { cur: 0, best: s.best });
    }
    if (!over) recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won, lost]);
  const pickFrom = (c: string) => {
    const list = HANG_WORDS.map((x, i) => ({ x, i })).filter(({ x }) => c === "すべて" || x.cat === c);
    return list[Math.floor(Math.random() * list.length)].i;
  };
  const reset = (c = cat) => { setWi(pickFrom(c)); setUsed([]); setHintLeft(2); setSec(0); };
  const guessLetter = (l: string) => {
    if (used.includes(l) || over) return;
    setUsed((p) => [...p, l]);
    if (sound) beep(word.includes(l) ? 700 : 240, 0.09, "sine", 0.12);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typeof e.key !== "string") return;
      const l = e.key.toUpperCase();
      if (/^[A-Z]$/.test(l)) guessLetter(l);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [used, over, word]);
  const useHint = () => {
    if (hintLeft <= 0 || over) return;
    const hidden = word.split("").filter((l) => !used.includes(l));
    if (!hidden.length) return;
    setUsed((p) => [...p, hidden[Math.floor(Math.random() * hidden.length)]]);
    setHintLeft((h) => h - 1);
  };
  const wrongLetters = used.filter((l) => !word.includes(l));
  const rightLetters = used.filter((l) => word.includes(l));
  return (
    <div className={ROOT}>
      <Head icon="letter-text" title={t("ハングマン")} chip={`${t("カテゴリ：")}${t(entry.cat)}`} />
      <div className={BAR}>
        <label className="flex items-center gap-1 text-sm">{t("カテゴリ")}
          <select className={SEL} value={cat} onChange={(e) => { setCat(e.target.value); reset(e.target.value); }}>
            {HANG_CATS.map((c) => <option key={c} value={c}>{t(c)}</option>)}
          </select></label>
        <label className="flex items-center gap-1 text-sm">{t("ミス上限")}
          <select className={SEL} value={maxMiss} onChange={(e) => { setMaxMiss(parseInt(e.target.value)); reset(); }}>
            {[4, 6, 8].map((v) => <option key={v} value={v}>{v}</option>)}
          </select></label>
        <label className="flex items-center gap-1 text-sm"><Switch checked={sound} onChange={(v) => setSound(v)} label={t("効果音")} />{t("効果音")}</label>
        <span className="text-sm"><LucideGlyph name="timer" size={12} /> {fmt(sec)}</span>
        <span className="text-sm text-amber-300">{t("連勝 {n}", { n: streak.cur })}（{t("最長 {n}", { n: streak.best })}）</span>
      </div>
      <div className="text-sm text-slate-500 dark:text-slate-400">{t("ヒント：")}{t(entry.hint)}</div>
      <div className="flex items-center gap-1">
        <span className="text-sm">{t("残りミス")}</span>
        {Array.from({ length: maxMiss }, (_, i) => <span key={i} className={`h-3 w-3 rounded-full ${i < maxMiss - misses ? "bg-emerald-400" : "bg-rose-500"}`} />)}
        <span className="text-sm text-slate-500 dark:text-slate-400">{misses} / {maxMiss}</span>
      </div>
      <div className={`${PANEL} flex flex-col items-center gap-2`}>
        <svg viewBox="0 0 120 110" className="h-40">
          <line x1="10" y1="105" x2="70" y2="105" stroke="#94a3b8" strokeWidth="3" />
          <line x1="25" y1="105" x2="25" y2="10" stroke="#94a3b8" strokeWidth="3" />
          <line x1="25" y1="10" x2="80" y2="10" stroke="#94a3b8" strokeWidth="3" />
          <line x1="80" y1="10" x2="80" y2="25" stroke="#94a3b8" strokeWidth="3" />
          {stage >= 1 && <circle cx="80" cy="33" r="8" fill="none" stroke="#f8fafc" strokeWidth="2.5" />}
          {stage >= 2 && <line x1="80" y1="41" x2="80" y2="65" stroke="#f8fafc" strokeWidth="2.5" />}
          {stage >= 3 && <line x1="80" y1="48" x2="66" y2="58" stroke="#f8fafc" strokeWidth="2.5" />}
          {stage >= 4 && <line x1="80" y1="48" x2="94" y2="58" stroke="#f8fafc" strokeWidth="2.5" />}
          {stage >= 5 && <line x1="80" y1="65" x2="68" y2="82" stroke="#f8fafc" strokeWidth="2.5" />}
          {stage >= 6 && <line x1="80" y1="65" x2="92" y2="82" stroke="#f8fafc" strokeWidth="2.5" />}
        </svg>
        <div className="text-center font-mono text-3xl tracking-[0.3em]">
          {word.split("").map((l, i) => <span key={i}>{used.includes(l) || lost ? l : "_"}</span>)}
        </div>
        {won && <div className="text-center text-xl text-emerald-300">{<I18nText jp={"正解！"} icon="party-popper" />} {word} = {t(entry.meaning)}（{fmt(sec)}）</div>}
        {lost && <div className="text-center text-xl text-rose-300">{t("残念…正解は")}{word} = {t(entry.meaning)}</div>}
      </div>
      {(rightLetters.length > 0 || wrongLetters.length > 0) && (
        <div className="flex flex-wrap gap-2 text-sm">
          {rightLetters.length > 0 && <span className="rounded-lg bg-emerald-900/60 px-2 py-1 text-emerald-200">{t("当たった文字：")}{rightLetters.join(" ")}</span>}
          {wrongLetters.length > 0 && <span className="rounded-lg bg-rose-900/60 px-2 py-1 font-bold text-rose-200">{t("間違えた文字：")}{wrongLetters.join(" ")}</span>}
        </div>
      )}
      <div className="mx-auto flex w-full max-w-md flex-wrap justify-center gap-1.5">
        {"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((l) => (
          <button key={l} disabled={used.includes(l) || over} onClick={() => guessLetter(l)}
            className={`w-9 rounded-lg py-1.5 font-mono ${used.includes(l) ? (word.includes(l) ? "bg-emerald-700" : "bg-rose-900 font-bold text-rose-300 ring-1 ring-rose-500") : "bg-slate-700 hover:bg-slate-600"}`}>{l}</button>
        ))}
      </div>
      <div className={BAR}>
        <button className={BTN} onClick={() => reset()}>{t("新しい単語")}</button>
        <button className={BTN2} onClick={useHint} disabled={over || hintLeft <= 0}>{t("ヒント（1文字開示・残り {n} 回）", { n: hintLeft })}</button>
        <span className="text-xs text-slate-500">{t("キーボード入力にも対応")}</span>
      </div>
      {hangHist.length > 0 && <div className="text-center text-xs text-slate-500">{t("直近の記録：")}{hangHist.map((h) => `${h.won ? "✓" : "✗"} ${h.w} = ${t(h.m)} (${fmt(h.sec)})`).join(" ／ ")}</div>}
      <StatsLine stats={stats} />
    </div>
  );
}

/* ---------------- ワードル風 ---------------- */
const WORDLE_ANSWERS = ["APPLE", "BRAVE", "CRANE", "DREAM", "EAGLE", "FLAME", "GRAPE", "HEART", "IVORY", "JUICE", "KOALA", "LEMON", "MANGO", "NIGHT", "OCEAN", "PIANO", "QUEEN", "RIVER", "STONE", "TIGER", "ULTRA", "VIVID", "WATER", "YOUTH", "ZEBRA", "CLOUD", "SPICE", "TRAIN", "MOUSE", "LIGHT",
  "PLANT", "SMILE", "BRICK", "CHAIR", "DANCE", "EARTH", "FRUIT", "GLASS", "HOUSE", "JELLY", "KNIFE", "LUNCH", "MAGIC", "NURSE", "OLIVE", "PIZZA", "QUILT", "ROBOT", "SNAKE", "TABLE", "UNCLE", "VOICE", "WHEEL", "YEAST", "BREAD", "CANDY", "DELTA", "FROST", "GIANT", "HAPPY"];
export function WordleApp() {
  const [mode, setMode] = useLocal<"random" | "daily">("webos.wordle.mode.v1", "random");
  const [hard, setHard] = useLocal("webos.wordle.hard.v1", false);
  const [sound, setSound] = useLocal("webos.wordle.sound.v1", true);
  const [dist, setDist] = useLocal<Record<string, number>>("webos.wordle.dist.v1", {});
  const dailyAnswer = () => {
    const d = new Date();
    const key = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
    return WORDLE_ANSWERS[key % WORDLE_ANSWERS.length];
  };
  const [answer, setAnswer] = useState(() => WORDLE_ANSWERS[Math.floor(Math.random() * WORDLE_ANSWERS.length)]);
  const [guesses, setGuesses] = useState<string[]>([]);
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const [hintUsed, setHintUsed] = useState(0);
  const [gaveUp, setGaveUp] = useState(false);
  const [copied, setCopied] = useState(false);
  const won = guesses[guesses.length - 1] === answer;
  const over = won || gaveUp || guesses.length >= 6;
  const { stats, recordResult } = useGameStats("wordle");
  const recordedRef = useRef(false);
  useEffect(() => {
    if ((won || guesses.length >= 6) && !recordedRef.current) {
      recordedRef.current = true;
      recordResult(won ? "win" : "lose");
      setDist((d) => { const k = won ? String(guesses.length) : "x"; return { ...d, [k]: (d[k] ?? 0) + 1 }; });
      if (sound) beep(won ? 880 : 220, 0.2, "sine", 0.15);
    }
    if (!won && guesses.length < 6) recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won, guesses.length]);
  const judge = (g: string): string[] => {
    const res = Array(5).fill("bg-slate-600");
    const rest = answer.split("");
    g.split("").forEach((c, i) => { if (c === answer[i]) { res[i] = "bg-emerald-600"; rest[i] = ""; } });
    g.split("").forEach((c, i) => {
      if (res[i] === "bg-emerald-600") return;
      const j = rest.indexOf(c);
      if (j >= 0) { res[i] = "bg-amber-500"; rest[j] = ""; }
    });
    return res;
  };
  const keyState: Record<string, string> = {};
  for (const g of guesses) {
    const j = judge(g);
    g.split("").forEach((c, i) => {
      const cls = j[i];
      if (keyState[c] === "bg-emerald-600") return;
      if (keyState[c] === "bg-amber-500" && cls === "bg-slate-600") return;
      keyState[c] = cls;
    });
  }
  const hardViolation = (g: string): boolean => {
    for (const prev of guesses) {
      const j = judge(prev);
      for (let i = 0; i < 5; i++) {
        if (j[i] === "bg-emerald-600" && g[i] !== prev[i]) return true;
        if (j[i] === "bg-amber-500" && !g.includes(prev[i])) return true;
      }
    }
    return false;
  };
  const submit = () => {
    if (cur.length !== 5) { setMsg(t("5文字で入力してください")); return; }
    if (hard && hardViolation(cur)) { setMsg(t("ハードモード：分かった文字は必ず使ってください")); return; }
    setGuesses((p) => [...p, cur.toUpperCase()]);
    setCur("");
    setMsg("");
  };
  const reset = (m = mode) => {
    setAnswer(m === "daily" ? dailyAnswer() : WORDLE_ANSWERS[Math.floor(Math.random() * WORDLE_ANSWERS.length)]);
    setGuesses([]); setCur(""); setMsg(""); setHintUsed(0); setGaveUp(false); setCopied(false);
  };
  const useHint = () => {
    if (over || hintUsed >= 2) return;
    const known = new Set(guesses.flatMap((g) => { const j = judge(g); return g.split("").filter((_, i) => j[i] !== "bg-slate-600"); }));
    const cand = answer.split("").map((c, i) => ({ c, i })).filter(({ c }) => !known.has(c));
    if (!cand.length) return;
    const pick = cand[Math.floor(Math.random() * cand.length)];
    setMsg(t("ヒント：{n} 文字目は {c} です", { n: pick.i + 1, c: pick.c }));
    setHintUsed((h) => h + 1);
  };
  const shareGrid = () => {
    const emoji = guesses.map((g) => judge(g).map((cls) => cls === "bg-emerald-600" ? "🟩" : cls === "bg-amber-500" ? "🟨" : "⬛").join("")).join("\n");
    copyText(`${t("ワードル風")} ${won ? guesses.length : "X"}/6\n${emoji}`, () => setCopied(true));
  };
  return (
    <div className={ROOT}>
      <Head icon="🟩" title={t("ワードル風（5文字英単語）")} chip={mode === "daily" ? t("デイリー") : t("ランダム")} />
      <div className={BAR}>
        <label className="flex items-center gap-1 text-sm">{t("モード")}
          <select className={SEL} value={mode} onChange={(e) => { const v = e.target.value as "random" | "daily"; setMode(v); reset(v); }}>
            <option value="random">{t("ランダム")}</option><option value="daily">{t("デイリー（今日の問題）")}</option>
          </select></label>
        <label className="flex items-center gap-1 text-sm"><Switch checked={hard} onChange={(v) => setHard(v)} label={t("ハードモード")} />{t("ハードモード")}</label>
        <label className="flex items-center gap-1 text-sm"><Switch checked={sound} onChange={(v) => setSound(v)} label={t("効果音")} />{t("効果音")}</label>
        {!over && <button className={BTN2} onClick={useHint} disabled={hintUsed >= 2}>{t("ヒント（残り {n} 回）", { n: 2 - hintUsed })}</button>}
        {!over && <button className={BTN2} onClick={() => setGaveUp(true)}>{t("ギブアップ")}</button>}
      </div>
      <div className={`${PANEL} mx-auto flex flex-col items-center gap-1`}>
        {guesses.map((g, gi) => (
          <div key={gi} className="flex gap-1">
            {g.split("").map((c, i) => <span key={i} className={`flex h-11 w-11 items-center justify-center rounded-lg font-mono text-xl font-bold ${judge(g)[i]}`}>{c}</span>)}
          </div>
        ))}
        {!over && (
          <div className="flex gap-1">
            {Array.from({ length: 5 }, (_, i) => <span key={i} className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-xl ring-1 ring-slate-600">{cur[i] ?? ""}</span>)}
          </div>
        )}
        {Array.from({ length: Math.max(0, 6 - guesses.length - (over ? 0 : 1)) }, (_, r) => (
          <div key={r} className="flex gap-1">{Array.from({ length: 5 }, (_, i) => <span key={i} className="h-11 w-11 rounded-lg bg-slate-800/40" />)}</div>
        ))}
      </div>
      {won && <div className="text-center text-xl text-emerald-300">{<I18nText jp={"正解！"} icon="party-popper" />}{guesses.length} {t("回で当てました")}</div>}
      {!won && (guesses.length >= 6 || gaveUp) && <div className="text-center text-rose-300">{t("正解は")}{answer} {t("でした")}</div>}
      {msg && <div className="text-center text-amber-300">{msg}</div>}
      {!over ? (
        <>
          <div className="flex justify-center gap-2">
            <input className={`${IN} w-40 text-center font-mono uppercase`} maxLength={5} value={cur} onChange={(e) => setCur(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} onKeyDown={(e) => e.key === "Enter" && submit()} />
            <button className={BTN} onClick={submit}>{t("推測")}</button>
            <button className={BTN2} onClick={() => setCur("")}>{t("全消し")}</button>
          </div>
          <div className="mx-auto flex w-full max-w-md flex-col items-center gap-1.5">
            {["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"].map((row, ri) => (
              <div key={ri} className="flex justify-center gap-1.5">
                {ri === 2 && <button className="w-12 rounded-lg bg-slate-600 px-1 font-mono text-sm" onClick={submit}>{t("決定")}</button>}
                {row.split("").map((l) => (
                  <button key={l} className={`w-8 rounded-lg py-2 font-mono hover:brightness-125 ${keyState[l] ?? "bg-slate-700"}`} onClick={() => setCur((p) => (p.length < 5 ? p + l : p))}>{l}</button>
                ))}
                {ri === 2 && <button className="w-12 rounded-lg bg-slate-600 px-1 font-mono text-sm" onClick={() => setCur((p) => p.slice(0, -1))}>⌫</button>}
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className={BAR}>
          <button className={BTN} onClick={() => reset()}>{t("もう一度")}</button>
          <button className={BTN2} onClick={shareGrid}>{copied ? t("コピーしました") : t("結果グリッドをコピー")}</button>
        </div>
      )}
      <p className="text-center text-xs text-slate-500">{t("緑=場所も一致／黄=文字は含む／灰=含まない")}</p>
      {Object.keys(dist).length > 0 && (
        <div className="text-center text-xs text-slate-500 dark:text-slate-400">{t("推測回数の分布：")} {[1, 2, 3, 4, 5, 6].map((n) => `${n}${t("回")} ${dist[String(n)] ?? 0}`).join(" ／ ")} ／ {t("失敗")} {dist["x"] ?? 0}</div>
      )}
      <StatsLine stats={stats} />
    </div>
  );
}

/* ---------------- 数独 ---------------- */
function solvedGrid(): number[] {
  const base = Array.from({ length: 81 }, (_, i) => {
    const r = Math.floor(i / 9), c = i % 9;
    return ((r * 3 + Math.floor(r / 3) + c) % 9) + 1;
  });
  const shuffle = <T,>(arr: T[]) => arr.sort(() => Math.random() - 0.5);
  const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  let g = base.map((v) => digits[v - 1]);
  const swapRows = (r1: number, r2: number) => {
    for (let c = 0; c < 9; c++) { const a = r1 * 9 + c, b = r2 * 9 + c; [g[a], g[b]] = [g[b], g[a]]; }
  };
  for (let band = 0; band < 3; band++) { swapRows(band * 3, band * 3 + Math.floor(Math.random() * 3)); }
  return g;
}
function makePuzzle(remove: number): { sol: number[]; puzzle: (number | null)[] } {
  const sol = solvedGrid();
  const puzzle: (number | null)[] = [...sol];
  let removed = 0;
  const order = Array.from({ length: 81 }, (_, i) => i).sort(() => Math.random() - 0.5);
  for (const i of order) { if (removed >= remove) break; puzzle[i] = null; removed++; }
  return { sol, puzzle };
}
export function SudokuApp() {
  const [init] = useState(() => makePuzzle(40));
  const [sol, setSol] = useState<number[]>(init.sol);
  const [puzzle, setPuzzle] = useState<(number | null)[]>(init.puzzle);
  const [givens, setGivens] = useState<boolean[]>(() => init.puzzle.map((v) => v !== null));
  const [notes, setNotes] = useState<number[][]>(() => Array.from({ length: 81 }, () => []));
  const [noteMode, setNoteMode] = useState(false);
  const [sel, setSel] = useState(0);
  const [diff, setDiff] = useState(40);
  const [undoStack, setUndoStack] = useState<{ p: (number | null)[]; n: number[][] }[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [hintLeft, setHintLeft] = useState(3);
  const [paused, setPaused] = useState(false);
  const [showWrong, setShowWrong] = useLocal("webos.sudoku.showWrong.v1", true);
  const [sound, setSound] = useLocal("webos.sudoku.sound.v1", true);
  const [bestTime, setBestTime] = useLocal<Record<string, number>>("webos.sudoku.bestTime.v1", {});
  const [sudokuHist, setSudokuHist] = useLocal<string[]>("webos.sudoku.history.v1", []);
  const runRecorded = useRef(false);
  const wrong = puzzle.map((v, i) => v !== null && v !== sol[i]);
  const complete = puzzle.length === 81 && puzzle.every((v, i) => v === sol[i]);
  const [elapsed, setElapsed] = useElapsed(!complete && !paused);
  const { stats, recordResult } = useGameStats("sudoku");
  useEffect(() => {
    if (complete && !runRecorded.current) {
      runRecorded.current = true;
      recordResult("win");
      setSudokuHist((h) => [`${t(diff === 30 ? "簡単" : diff === 40 ? "普通" : "難しい")} / ${fmt(elapsed)} / ${t("ミス {n} 回", { n: mistakes })}`, ...h].slice(0, 6));
      setBestTime((b) => { const k = String(diff); return b[k] === undefined || elapsed < b[k] ? { ...b, [k]: elapsed } : b; });
      if (sound) { beep(660, 0.15, "sine", 0.18); beep(880, 0.25, "sine", 0.18, 0.16); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complete]);
  const newGame = (remove = diff) => {
    const p = makePuzzle(remove);
    setSol(p.sol); setPuzzle(p.puzzle); setGivens(p.puzzle.map((v) => v !== null));
    setNotes(Array.from({ length: 81 }, () => [])); setUndoStack([]); setMistakes(0); setHintLeft(3);
    setSel(0); setPaused(false); setElapsed(0); runRecorded.current = false;
  };
  const snapshot = () => setUndoStack((s) => [...s.slice(-49), { p: puzzle, n: notes }]);
  const put = (n: number | null) => {
    if (givens[sel] || complete || paused) return;
    snapshot();
    if (noteMode && n !== null) {
      setNotes((ns) => ns.map((cell, i) => i === sel ? (cell.includes(n) ? cell.filter((x) => x !== n) : [...cell, n].sort()) : cell));
      return;
    }
    if (n !== null && n !== sol[sel]) setMistakes((m) => m + 1);
    if (sound && n !== null) beep(n === sol[sel] ? 700 : 240, 0.08, "sine", 0.12);
    setPuzzle((p) => p.map((v, i) => (i === sel ? n : v)));
    if (n !== null) setNotes((ns) => ns.map((cell, i) => (i === sel ? [] : cell)));
  };
  const undo = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setPuzzle(last.p); setNotes(last.n); setUndoStack((s) => s.slice(0, -1));
  };
  const useHint = () => {
    if (hintLeft <= 0 || complete || paused) return;
    const empty = puzzle.map((v, i) => ({ v, i })).filter(({ v, i }) => v !== sol[i] && !givens[i]);
    if (!empty.length) return;
    const cell = empty[Math.floor(Math.random() * empty.length)].i;
    snapshot();
    setPuzzle((p) => p.map((v, i) => (i === cell ? sol[cell] : v)));
    setSel(cell);
    setHintLeft((h) => h - 1);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (paused || complete) return;
      const n = parseInt(e.key, 10);
      if (Number.isFinite(n) && n >= 1 && n <= 9) put(n);
      else if (e.key === "Backspace" || e.key === "Delete") put(null);
      else if (e.key === "ArrowUp") setSel((s) => (s - 9 + 81) % 81);
      else if (e.key === "ArrowDown") setSel((s) => (s + 9) % 81);
      else if (e.key === "ArrowLeft") setSel((s) => (s + 80) % 81);
      else if (e.key === "ArrowRight") setSel((s) => (s + 1) % 81);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, givens, complete, paused, noteMode, puzzle, notes, sol]);
  const selVal = puzzle[sel];
  const remaining = (n: number) => 9 - puzzle.filter((v) => v === n).length;
  return (
    <div className={ROOT}>
      <Head icon="hash" title={t("数独")} chip={complete ? t("完成") : t("残り {n} マス", { n: puzzle.filter((v) => v === null).length })} />
      <div className={BAR}>
        <select className={SEL} value={diff} onChange={(e) => setDiff(parseInt(e.target.value))}>
          <option value={30}>{t("簡単")}</option><option value={40}>{t("普通")}</option><option value={50}>{t("難しい")}</option>
        </select>
        <button className={BTN} onClick={() => newGame()}>{t("新しい問題")}</button>
        <label className="flex items-center gap-2 text-sm"><Switch checked={noteMode} onChange={setNoteMode} label={t("メモモード")} />{t("メモモード")}{noteMode ? " ON" : " OFF"}</label>
        <button className={BTN2} disabled={undoStack.length === 0} onClick={undo}>{t("アンドゥ")}</button>
        <button className={BTN2} disabled={hintLeft <= 0 || complete} onClick={useHint}>{t("ヒント（残り {n} 回）", { n: hintLeft })}</button>
        <button className={BTN2} disabled={complete} onClick={() => setPaused((p) => !p)}>{paused ? t("再開") : t("一時停止")}</button>
      </div>
      <div className={`${BAR} text-sm`}>
        <span><LucideGlyph name="timer" size={12} /> {fmt(elapsed)}</span>
        <span className="text-rose-300">{t("ミス {n} 回", { n: mistakes })}</span>
        <label className="flex items-center gap-1"><Switch checked={showWrong} onChange={(v) => setShowWrong(v)} label={t("間違い表示")} />{t("間違い表示")}</label>
        <label className="flex items-center gap-1"><Switch checked={sound} onChange={(v) => setSound(v)} label={t("効果音")} />{t("効果音")}</label>
        {bestTime[String(diff)] !== undefined && <span className="text-amber-300">{t("この難易度のベスト：")}{fmt(bestTime[String(diff)])}</span>}
      </div>
      {paused ? (
        <div className={`${PANEL} py-16 text-center text-lg font-bold text-amber-300`}>{<I18nText jp={"一時停止中（盤面は隠れています）"} />}</div>
      ) : (
        <div className={`${PANEL} mx-auto max-w-full overflow-x-auto`}>
          <div className="grid w-fit grid-cols-9 gap-0 border-2 border-slate-400">
            {puzzle.map((v, i) => {
              const r = Math.floor(i / 9), c = i % 9;
              const same = selVal !== null && v === selVal && i !== sel;
              return (
                <button key={i} onClick={() => setSel(i)}
                  className={`flex h-9 w-9 flex-col items-center justify-center border border-slate-700 font-mono ${givens[i] ? "font-bold text-slate-600 dark:text-slate-300" : ""} ${c % 3 === 2 ? "border-r-2 border-r-slate-400" : ""} ${r % 3 === 2 ? "border-b-2 border-b-slate-400" : ""} ${sel === i ? "bg-sky-700" : same ? "bg-sky-900" : "bg-slate-100 dark:bg-slate-800"} ${showWrong && wrong[i] ? "text-rose-400" : ""}`}>
                  {v !== null ? v : notes[i].length > 0 ? <span className="px-0.5 text-[8px] leading-tight text-slate-500 dark:text-slate-400">{notes[i].join("")}</span> : ""}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-1">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <button key={n} className={`${BTN2} relative`} disabled={givens[sel] || complete || paused} onClick={() => put(n)}>
            {n}<span className="ml-1 text-[10px] text-slate-500 dark:text-slate-400">{remaining(n)}</span>
          </button>
        ))}
        <button className={BTN2} disabled={givens[sel] || complete || paused} onClick={() => put(null)}>{t("消す")}</button>
      </div>
      {complete && <div className="text-center text-lg text-emerald-300">{<I18nText jp={"完成！"} />} {fmt(elapsed)} / {t("ミス {n} 回", { n: mistakes })}</div>}
      {sudokuHist.length > 0 && <div className="text-xs text-slate-500">{t("クリア履歴：")}{sudokuHist.join(" ／ ")}</div>}
      <p className="text-xs text-slate-500">{t("マスを選んで数字を入れてください。数字ボタンの小さい数字は残り個数です。キーボードと矢印キーでも操作できます。")}</p>
      <StatsLine stats={stats} />
    </div>
  );
}

/* ---------------- ノノグラム ---------------- */
const NONO: Record<string, string[]> = {
  heart5: ["01110", "11111", "11111", "01110", "00100"],
  smile5: ["01110", "10001", "10101", "10001", "01110"],
  house10: ["0001110000", "0011111000", "0111111100", "1111111111", "1111111111", "0110011000", "0110011000", "0110011000", "0111111000", "0111111000"],
  cat10: ["1100000011", "1110000111", "1111111111", "1011111101", "1111111111", "0111111110", "0011111100", "0011111100", "0001111000", "0000110000"],
  rocket10: ["0000110000", "0001111000", "0001111000", "0011111100", "0011111100", "0011111100", "0111111110", "1101111011", "1101111011", "0001100000"],
  tree15: ["000000100000000", "000001110000000", "000011111000000", "000111111100000", "001111111110000", "011111111111000", "111111111111100", "011111111111000", "001111111110000", "000011111000000", "000001110000000", "000000100000000", "000011110000000", "000011110000000", "000111111000000"],
};
const NONO_NAMES: Record<string, string> = {
  heart5: t("ハート (5×5)"), smile5: t("笑顔 (5×5)"), house10: t("家 (10×10)"), cat10: t("猫 (10×10)"), rocket10: t("ロケット (10×10)"), tree15: t("木 (15×15)"),
};
function clues(line: string): string {
  const out: number[] = [];
  let run = 0;
  for (const ch of line) { if (ch === "1") run++; else if (run) { out.push(run); run = 0; } }
  if (run) out.push(run);
  return out.length ? out.join(" ") : "0";
}
export function NonogramApp() {
  const [pkey, setPkey] = useState<string>("heart5");
  const sol = NONO[pkey].map((r) => r.split("").map((c) => c === "1"));
  const size = sol.length;
  const [cells, setCells] = useState<number[][]>(() => NONO["heart5"].map((r) => r.split("").map(() => 0)));
  const [mode, setMode] = useState<"fill" | "mark">("fill");
  const [undoStack, setUndoStack] = useState<number[][][]>([]);
  const [hintLeft, setHintLeft] = useState(3);
  const [active, setActive] = useState<{ r: number; c: number } | null>(null);
  const [checkMsg, setCheckMsg] = useState("");
  const [errCells, setErrCells] = useState<string[]>([]);
  const [sound, setSound] = useLocal("webos.nonogram.sound.v1", true);
  const [bestByPuzzle, setBestByPuzzle] = useLocal<Record<string, number>>("webos.nonogram.bestByPuzzle.v1", {});
  const [isNewBest, setIsNewBest] = useState(false);
  const recordedRef = useRef(false);
  const switchPuzzle = (k: string) => {
    setPkey(k);
    setCells(NONO[k].map((r) => r.split("").map(() => 0)));
    setUndoStack([]); setHintLeft(3); setCheckMsg(""); setErrCells([]); setSec(0); setIsNewBest(false);
    recordedRef.current = false;
  };
  const nextPuzzle = () => {
    const keys = Object.keys(NONO);
    const start = keys.indexOf(pkey);
    for (let step = 1; step <= keys.length; step++) {
      const k = keys[(start + step) % keys.length];
      if (bestByPuzzle[k] === undefined) { switchPuzzle(k); return; }
    }
    switchPuzzle(keys[(start + 1) % keys.length]);
  };
  const won = cells.length === size && cells.every((row, r) => row.every((v, c) => (v === 1) === sol[r][c]));
  const totalFill = sol.flat().filter(Boolean).length;
  const correctFill = cells.length === size ? cells.flat().filter((v, idx) => v === 1 && sol[Math.floor(idx / size)][idx % size]).length : 0;
  const progress = totalFill ? Math.round((correctFill / totalFill) * 100) : 0;
  const { stats, recordResult } = useGameStats("nonogram");
  const [sec, setSec] = useElapsed(!won);
  useEffect(() => {
    if (won && !recordedRef.current) {
      recordedRef.current = true;
      recordResult("win");
      const prevBest = bestByPuzzle[pkey];
      if (prevBest === undefined || sec < prevBest) {
        setBestByPuzzle((b) => ({ ...b, [pkey]: sec }));
        if (prevBest !== undefined) setIsNewBest(true);
      }
      if (sound) { beep(660, 0.15, "sine", 0.18); beep(880, 0.25, "sine", 0.18, 0.16); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won]);
  const tap = (r: number, c: number) => {
    if (won) return;
    setUndoStack((s) => [...s.slice(-49), cells]);
    setCells((g) => g.map((row, ri) => ri === r ? row.map((v, ci) => {
      if (ci !== c) return v;
      if (mode === "fill") return v === 1 ? 0 : 1;
      return v === 2 ? 0 : 2;
    }) : row));
    if (sound) beep(560, 0.06, "triangle", 0.1);
  };
  const undo = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setCells(last); setUndoStack((s) => s.slice(0, -1));
  };
  const useHint = () => {
    if (hintLeft <= 0 || won) return;
    const cand: [number, number][] = [];
    sol.forEach((row, r) => row.forEach((v, c) => { if (v && cells[r][c] !== 1) cand.push([r, c]); }));
    if (!cand.length) return;
    const [r, c] = cand[Math.floor(Math.random() * cand.length)];
    setUndoStack((s) => [...s.slice(-49), cells]);
    setCells((g) => g.map((row, ri) => ri === r ? row.map((v, ci) => (ci === c ? 1 : v)) : row));
    setHintLeft((h) => h - 1);
  };
  const check = () => {
    const errs: string[] = [];
    sol.forEach((row, r) => row.forEach((v, c) => { if (cells[r][c] === 1 && !v) errs.push(`${r}-${c}`); }));
    setErrCells(errs);
    setCheckMsg(errs.length === 0 ? t("間違った塗りはありません") : t("間違った塗りが {n} マスあります", { n: errs.length }));
    window.setTimeout(() => setErrCells([]), 2500);
  };
  const cellPx = size === 5 ? 40 : size === 10 ? 30 : 20;
  return (
    <div className={ROOT}>
      <Head icon="square" title={t("ノノグラム（お絵かきロジック）")} chip={`${progress}%`} />
      <div className={BAR}>
        {Object.keys(NONO).map((k) => <button key={k} className={pkey === k ? BTN : BTN2} onClick={() => switchPuzzle(k)}>{bestByPuzzle[k] !== undefined ? "✓ " : ""}{t(NONO_NAMES[k])}</button>)}
        <span className="text-sm text-slate-500 dark:text-slate-400">{t("制覇 {n} / {total}", { n: Object.keys(bestByPuzzle).filter((k) => k in NONO).length, total: Object.keys(NONO).length })}</span>
      </div>
      <div className={BAR}>
        <Tabs value={mode} onChange={(v) => setMode(v as typeof mode)} items={[{ value: "fill", label: t("塗るモード") }, { value: "mark", label: t("×印モード") }]} />
        <button className={BTN2} disabled={undoStack.length === 0 || won} onClick={undo}>{t("アンドゥ")}</button>
        <button className={BTN2} disabled={hintLeft <= 0 || won} onClick={useHint}>{t("ヒント（残り {n} 回）", { n: hintLeft })}</button>
        <button className={BTN2} disabled={won} onClick={check}>{t("チェック")}</button>
        <button className={BTN2} onClick={() => switchPuzzle(pkey)}>{t("リセット")}</button>
        <label className="flex items-center gap-1 text-sm"><Switch checked={sound} onChange={(v) => setSound(v)} label={t("効果音")} />{t("効果音")}</label>
        <span className="text-sm"><LucideGlyph name="timer" size={12} /> {fmt(sec)}</span>
        {bestByPuzzle[pkey] !== undefined && <span className="text-sm text-amber-300">{t("ベスト：")}{fmt(bestByPuzzle[pkey])}</span>}
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-700">
        <div className="h-full bg-sky-500 transition-all" style={{ width: `${progress}%` }} />
      </div>
      {checkMsg && <div className="text-sm text-amber-300">{checkMsg}</div>}
      {/* 盤面がスマホ幅で崩れないよう tap-dense＋横スクロール維持。5マスごとに太線ガイド */}
      <div className={`${PANEL} tap-dense mx-auto max-w-full overflow-x-auto`}>
        <div className="flex">
          <div style={{ width: 44 }} />
          {Array.from({ length: size }, (_, c) => (
            <div key={c} className={`flex items-end justify-center text-[10px] ${active?.c === c ? "font-bold text-sky-300" : "text-slate-500 dark:text-slate-400"}`} style={{ width: cellPx, height: 44 }}>
              <span style={{ writingMode: "vertical-rl" }}>{clues(NONO[pkey].map((r) => r[c]).join(""))}</span>
            </div>
          ))}
        </div>
        {sol.map((row, r) => (
          <div key={r} className="flex items-center">
            <div className={`pr-1 text-right text-[10px] ${active?.r === r ? "font-bold text-sky-300" : "text-slate-500 dark:text-slate-400"}`} style={{ width: 44 }}>{clues(NONO[pkey][r])}</div>
            {row.map((_, c) => (
              <button key={c} disabled={won}
                onMouseEnter={() => setActive({ r, c })} onClick={() => tap(r, c)}
                className={`flex items-center justify-center border text-sm ${c % 5 === 4 && c !== size - 1 ? "border-r-2 border-r-slate-300" : "border-slate-600"} ${r % 5 === 4 && r !== size - 1 ? "border-b-2 border-b-slate-300" : ""} ${active?.r === r || active?.c === c ? "bg-slate-700/70" : ""} ${cells[r]?.[c] === 1 ? "bg-sky-400" : cells[r]?.[c] === 2 ? "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400" : "bg-slate-100 dark:bg-slate-800"} ${errCells.includes(`${r}-${c}`) ? "bg-rose-500" : ""}`}
                style={{ width: cellPx, height: cellPx }}>
                {cells[r]?.[c] === 2 ? "×" : ""}
              </button>
            ))}
          </div>
        ))}
      </div>
      {won && <div className="text-center text-xl text-emerald-300">{<I18nText jp={"完成！"} />} {t(NONO_NAMES[pkey])} / {fmt(sec)}{isNewBest && <span className="ml-2 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-slate-900">{t("ベスト更新！")}</span>}</div>}
      {won && <div className="flex justify-center"><button className={BTN} onClick={nextPuzzle}>{t("次のパズルへ")}</button></div>}
      <StatsLine stats={stats} />
    </div>
  );
}

/* ---------------- ハノイの塔 ---------------- */
function hanoiSolve(pegs: number[][], n: number): [number, number, number][] {
  const start: number[] = new Array(n).fill(0);
  pegs.forEach((peg, p) => peg.forEach((d) => { start[d - 1] = p; }));
  const key = (s: number[]) => s.join(",");
  const goalKey = key(new Array(n).fill(2));
  if (key(start) === goalKey) return [];
  const parent = new Map<string, { prev: string; move: [number, number, number] }>();
  const visited = new Set<string>([key(start)]);
  const queue: number[][] = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    const tops: (number | null)[] = [null, null, null];
    for (let d = 1; d <= n; d++) { const p = cur[d - 1]; if (tops[p] === null) tops[p] = d; }
    for (let from = 0; from < 3; from++) {
      const disk = tops[from];
      if (disk === null) continue;
      for (let to = 0; to < 3; to++) {
        if (to === from) continue;
        const dest = tops[to];
        if (dest !== null && dest < disk) continue;
        const next = [...cur]; next[disk - 1] = to;
        const k = key(next);
        if (visited.has(k)) continue;
        visited.add(k);
        parent.set(k, { prev: key(cur), move: [from, to, disk] });
        if (k === goalKey) {
          const path: [number, number, number][] = [];
          let ck = k;
          while (parent.has(ck)) { const rec = parent.get(ck)!; path.unshift(rec.move); ck = rec.prev; }
          return path;
        }
        queue.push(next);
      }
    }
  }
  return [];
}
const HANOI_THEMES = [
  "from-amber-500 to-orange-500", "from-sky-400 to-indigo-500", "from-rose-400 to-pink-600", "from-emerald-400 to-teal-600",
];
export function HanoiApp() {
  const [n, setN] = useState(4);
  const [pegs, setPegs] = useState<number[][]>([[4, 3, 2, 1], [], []]);
  const [held, setHeld] = useState<number | null>(null);
  const [moves, setMoves] = useState(0);
  const [undoStack, setUndoStack] = useState<{ pegs: number[][]; moves: number; hist: string[] }[]>([]);
  const [hist, setHist] = useState<string[]>([]);
  const [hintMove, setHintMove] = useState<string>("");
  const [demo, setDemo] = useState(false);
  const [paused, setPaused] = useState(false);
  const [theme, setTheme] = useLocal("webos.hanoi.theme.v1", 0);
  const [bestByN, setBestByN] = useLocal<Record<string, number>>("webos.hanoi.bestByN.v1", {});
  const [sound, setSound] = useLocal("webos.hanoi.sound.v1", true);
  const demoTimer = useRef<number | null>(null);
  const won = pegs[2].length === n;
  const optimal = Math.pow(2, n) - 1;
  const [sec, setSec] = useElapsed(!won && !paused && !demo);
  const { stats, recordScore } = useGameStats("hanoi");
  const recordedRef = useRef(false);
  useEffect(() => {
    if (won && !recordedRef.current) {
      recordedRef.current = true;
      recordScore(moves, true);
      setBestByN((b) => { const k = String(n); return b[k] === undefined || moves < b[k] ? { ...b, [k]: moves } : b; });
      if (sound) { beep(660, 0.15, "sine", 0.18); beep(880, 0.25, "sine", 0.18, 0.16); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won]);
  useEffect(() => () => { if (demoTimer.current) clearInterval(demoTimer.current); }, []);
  const reset = (dn = n) => {
    if (demoTimer.current) clearInterval(demoTimer.current);
    setDemo(false);
    setPegs([Array.from({ length: dn }, (_, i) => dn - i), [], []]);
    setHeld(null); setMoves(0); setUndoStack([]); setHist([]); setHintMove(""); setSec(0); setPaused(false);
    recordedRef.current = false;
  };
  const applyMove = (from: number, to: number, cur: number[][]): number[][] | null => {
    const disk = cur[from][cur[from].length - 1];
    if (disk === undefined) return null;
    const top = cur[to][cur[to].length - 1];
    if (top !== undefined && disk > top) return null;
    const next = cur.map((peg) => [...peg]);
    next[from].pop(); next[to].push(disk);
    return next;
  };
  const clickPeg = (p: number) => {
    if (won || demo || paused) return;
    if (held === null) { if (pegs[p].length) setHeld(p); return; }
    if (held === p) { setHeld(null); return; }
    const disk = pegs[held][pegs[held].length - 1];
    const next = applyMove(held, p, pegs);
    if (next) {
      setUndoStack((s) => [...s.slice(-99), { pegs, moves, hist }]);
      setPegs(next);
      setMoves((m) => m + 1);
      setHist((h) => [`${h.length + 1}. ${t("棒")}${held + 1} → ${t("棒")}${p + 1}（${t("円盤")} ${disk}）`, ...h].slice(0, 30));
      setHintMove("");
      if (sound) beep(500, 0.07, "triangle", 0.12);
    }
    setHeld(null);
  };
  const undo = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last || demo) return;
    setPegs(last.pegs); setMoves(last.moves); setHist(last.hist);
    setUndoStack((s) => s.slice(0, -1)); setHeld(null); setHintMove("");
  };
  const showHint = () => {
    const path = hanoiSolve(pegs, n);
    if (!path.length) { setHintMove(t("すでに完成しています")); return; }
    const [f, to, d] = path[0];
    setHintMove(t("次の一手：棒 {from} → 棒 {to}（円盤 {disk}）", { from: f + 1, to: to + 1, disk: d }));
  };
  const startDemo = () => {
    if (demo || won) return;
    const path = hanoiSolve(pegs, n);
    if (!path.length) return;
    setDemo(true); setHeld(null); setHintMove("");
    let cur = pegs;
    let idx = 0;
    demoTimer.current = window.setInterval(() => {
      if (idx >= path.length) {
        if (demoTimer.current) clearInterval(demoTimer.current);
        setDemo(false);
        return;
      }
      const [f, to, d] = path[idx];
      const next = applyMove(f, to, cur);
      if (next) {
        cur = next;
        setPegs(next);
        setMoves((m) => m + 1);
        setHist((h) => [`${h.length + 1}. ${t("棒")}${f + 1} → ${t("棒")}${to + 1}（${t("円盤")} ${d}）`, ...h].slice(0, 30));
        if (sound) beep(500, 0.07, "triangle", 0.1);
      }
      idx++;
    }, 550);
  };
  const rating = !won ? "" : moves <= optimal ? t("パーフェクト！最短で解きました") : moves <= Math.ceil(optimal * 1.5) ? t("とても良いペースです") : moves <= optimal * 2.5 ? t("完成！もう少し短くできます") : t("完成！最短を目指して再挑戦しよう");
  return (
    <div className={ROOT}>
      <Head icon="🗼" title={t("ハノイの塔")} chip={won ? t("完成") : `${moves} / ${optimal} ${t("手")}`} />
      <div className={BAR}>
        <select className={SEL} value={n} onChange={(e) => { const v = parseInt(e.target.value); setN(v); reset(v); }}>
          {[3, 4, 5, 6, 7, 8].map((v) => <option key={v} value={v}>{t("円盤")}{v} {t("枚")}</option>)}
        </select>
        <button className={BTN2} onClick={() => reset()}>{t("リセット")}</button>
        <button className={BTN2} disabled={undoStack.length === 0 || demo} onClick={undo}>{t("アンドゥ")}</button>
        <button className={BTN2} disabled={won || demo} onClick={showHint}>{t("ヒント")}</button>
        <button className={BTN2} disabled={won || demo} onClick={startDemo}>{demo ? t("デモ再生中…") : t("自動デモ")}</button>
        <button className={BTN2} disabled={won || demo} onClick={() => setPaused((p) => !p)}>{paused ? t("再開") : t("一時停止")}</button>
        <label className="flex items-center gap-1 text-sm">{t("色テーマ")}
          <select className={SEL} value={theme} onChange={(e) => setTheme(parseInt(e.target.value))}>
            <option value={0}>{t("オレンジ")}</option><option value={1}>{t("青")}</option><option value={2}>{t("ピンク")}</option><option value={3}>{t("緑")}</option>
          </select></label>
        <label className="flex items-center gap-1 text-sm"><Switch checked={sound} onChange={(v) => setSound(v)} label={t("効果音")} />{t("効果音")}</label>
      </div>
      <div className={`${BAR} text-sm`}>
        <span><LucideGlyph name="timer" size={12} /> {fmt(sec)}</span>
        <span>{moves} {t("手（最短")}{optimal} {t("手）")}</span>
        <span className={moves - optimal > 0 ? "text-amber-300" : "text-emerald-300"}>{t("最短との差：")}{moves - optimal >= 0 ? `+${moves - optimal}` : moves - optimal}</span>
        {bestByN[String(n)] !== undefined && <span className="text-amber-300">{t("円盤")}{n} {t("枚")} {t("ベスト：")}{bestByN[String(n)]} {t("手")}</span>}
        {won && <span className="text-emerald-300">{<I18nText jp={"完成！"} />} {rating}</span>}
      </div>
      {hintMove && <div className="rounded-lg bg-sky-900/60 px-2 py-1 text-sm text-sky-200">{hintMove}</div>}
      {paused && <div className="text-center text-sm font-bold text-amber-300">{<I18nText jp={"一時停止中"} />}</div>}
      <div className={`${PANEL} flex flex-1 items-end justify-around gap-2 pb-2`}>
        {pegs.map((peg, p) => (
          <button key={p} onClick={() => clickPeg(p)} className={`flex h-48 flex-1 flex-col-reverse items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-2 ring-1 ring-slate-300 dark:ring-slate-700 ${held === p ? "ring-2 ring-amber-400" : ""}`}>
            {peg.map((d) => (
              <div key={d} className={`flex h-6 items-center justify-center rounded bg-gradient-to-r ${HANOI_THEMES[theme] ?? HANOI_THEMES[0]} text-xs font-bold text-slate-900`} style={{ width: `${(d / n) * 90 + 8}%` }}>{d}</div>
            ))}
            <div className="text-xs text-slate-500">{t("棒")}{p + 1}{held === p ? t("（持ち上げ中）") : ""}</div>
          </button>
        ))}
      </div>
      <p className="text-sm text-slate-500 dark:text-slate-400">{t("棒をタップして円盤を持ち上げ、置きたい棒をタップ。大きい円盤の上に小さい円盤しか置けません。全部を右端へ移そう。")}</p>
      {hist.length > 0 && (
        <div className="max-h-28 overflow-auto rounded-xl bg-slate-100 dark:bg-slate-800/60 p-2 ring-1 ring-slate-300 dark:ring-slate-700">
          <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("移動履歴")}</div>
          {hist.map((h, i) => <div key={i} className="text-xs text-slate-600 dark:text-slate-300">{h}</div>)}
        </div>
      )}
      <StatsLine stats={stats} bestLabel={t("最少手数")} />
    </div>
  );
}
