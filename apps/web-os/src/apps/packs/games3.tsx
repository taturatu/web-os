import { useEffect, useRef, useState } from "react";
import { BTN, BTN2, CHIP, H, IN, ROOT, SEL, StatsLine, beep, useGameStats, useLocal, AppHeader, Tabs, Switch } from "./shared";

import { t as tr } from "../../lib/i18n";
import "../i18n/pack-games3";
import { I18nText } from "../../components/I18nText";

/* ---------- B08 共通ヘルパー ---------- */
function fmtSec(s: number): string {
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}:${String(r).padStart(2, "0")}` : `${r}`;
}
function useTimer(running: boolean, resetKey: unknown): number {
  const [sec, setSec] = useState(0);
  useEffect(() => { setSec(0); }, [resetKey]);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [running, resetKey]);
  return sec;
}
function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function SoundToggle({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return (
    <button className={BTN2} onClick={() => set(!on)}>
      {on ? <I18nText jp={"サウンドON"} /> : <I18nText jp={"サウンドOFF"} />}
    </button>
  );
}
function Panel({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-white/10">{children}</div>;
}
function ChipRow({ items }: { items: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((x, i) => (
        <span key={i} className={CHIP}>{x}</span>
      ))}
    </div>
  );
}

/* ---------------- 15パズル ---------------- */
function spSolvedBoardN(n: number): number[] {
  return [...Array(n * n - 1).keys()].map((i) => i + 1).concat(0);
}
function spIsSolvedN(b: number[], n: number): boolean {
  return b.every((v, i) => v === (i + 1) % (n * n));
}
function spShuffleN(n: number, rng: () => number): number[] {
  const b = spSolvedBoardN(n);
  let blank = n * n - 1;
  let prev = -1;
  const steps = n * n * 12;
  for (let i = 0; i < steps; i++) {
    const r = Math.floor(blank / n);
    const c = blank % n;
    const opts: number[] = [];
    if (r > 0 && blank - n !== prev) opts.push(blank - n);
    if (r < n - 1 && blank + n !== prev) opts.push(blank + n);
    if (c > 0 && blank - 1 !== prev) opts.push(blank - 1);
    if (c < n - 1 && blank + 1 !== prev) opts.push(blank + 1);
    const pick = opts[Math.floor(rng() * opts.length)];
    b[blank] = b[pick];
    b[pick] = 0;
    prev = blank;
    blank = pick;
  }
  if (spIsSolvedN(b, n)) {
    const r = Math.floor(blank / n);
    const nb = r > 0 ? blank - n : blank + n;
    b[blank] = b[nb];
    b[nb] = 0;
  }
  return b;
}
function spManhattan(b: number[], n: number): number {
  let s = 0;
  for (let i = 0; i < b.length; i++) {
    const v = b[i];
    if (v === 0) continue;
    const goal = v - 1;
    s += Math.abs(Math.floor(i / n) - Math.floor(goal / n)) + Math.abs((i % n) - (goal % n));
  }
  return s;
}
export function SlidePuzzleApp() {
  const [size, setSize] = useLocal("webos.slidepuzzle.size.v1", 4);
  const [sound, setSound] = useLocal("webos.slidepuzzle.sound.v1", true);
  const [showOk, setShowOk] = useLocal("webos.slidepuzzle.showok.v1", true);
  const [bestBy, setBestBy] = useLocal<Record<string, number>>("webos.slidepuzzle.bestby.v1", {});
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 90000) + 10000);
  const [board, setBoard] = useState<number[]>(() => spShuffleN(4, mulberry(seed)));
  const [moves, setMoves] = useState(0);
  const [past, setPast] = useState<number[][]>([]);
  const [paused, setPaused] = useState(false);
  const [hintIdx, setHintIdx] = useState<number | null>(null);
  const [hintsUsed, setHintsUsed] = useState(0);
  const { stats, recordScore } = useGameStats("slidepuzzle", "slidepuzzle-best");
  const best: number | null = stats.best ?? null;
  const solved = spIsSolvedN(board, size) && moves > 0;
  const elapsed = useTimer(moves > 0 && !solved && !paused, `${size}-${seed}`);
  const sfx = (f: number, d: number, ty: OscillatorType, g: number, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const newGame = (sd: number, n: number) => {
    const b = spShuffleN(n, mulberry(sd));
    setBoard(b);
    setMoves(0);
    setPast([]);
    setPaused(false);
    setHintIdx(null);
    setHintsUsed(0);
  };
  const click = (idx: number) => {
    if (solved || paused || board[idx] === 0) return;
    const blank = board.indexOf(0);
    const r1 = Math.floor(idx / size), c1 = idx % size;
    const r2 = Math.floor(blank / size), c2 = blank % size;
    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return;
    const b = [...board];
    b[blank] = b[idx];
    b[idx] = 0;
    const nm = moves + 1;
    setPast((p) => [...p.slice(-99), board]);
    setBoard(b);
    setMoves(nm);
    setHintIdx(null);
    sfx(520, 0.05, "sine", 0.08);
    if (spIsSolvedN(b, size)) {
      sfx(880, 0.15, "sine", 0.15);
      sfx(1174, 0.2, "sine", 0.15, 0.15);
      recordScore(nm, true);
      const key = String(size);
      setBestBy((prev) => (prev[key] === undefined || nm < prev[key] ? { ...prev, [key]: nm } : prev));
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (solved || paused) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) return;
      const blank = board.indexOf(0);
      let target: number | null = null;
      if (e.key === "ArrowUp" && blank + size < board.length) target = blank + size;
      else if (e.key === "ArrowDown" && blank - size >= 0) target = blank - size;
      else if (e.key === "ArrowLeft" && blank % size !== size - 1) target = blank + 1;
      else if (e.key === "ArrowRight" && blank % size !== 0) target = blank - 1;
      if (target !== null) { e.preventDefault(); click(target); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, size, solved, paused]);
  const undo = () => {
    if (!past.length || solved) return;
    const prev = past[past.length - 1];
    setPast(past.slice(0, -1));
    setBoard(prev);
    setMoves(moves - 1);
    setHintIdx(null);
    sfx(420, 0.05, "sine", 0.07);
  };
  const hint = () => {
    if (solved || paused) return;
    const blank = board.indexOf(0);
    const cur = spManhattan(board, size);
    const r = Math.floor(blank / size), c = blank % size;
    const cand: number[] = [];
    if (r > 0) cand.push(blank - size);
    if (r < size - 1) cand.push(blank + size);
    if (c > 0) cand.push(blank - 1);
    if (c < size - 1) cand.push(blank + 1);
    let bestIdx: number | null = null;
    let bestVal = cur;
    for (const idx of cand) {
      const b = [...board];
      b[blank] = b[idx];
      b[idx] = 0;
      const v = spManhattan(b, size);
      if (v < bestVal) { bestVal = v; bestIdx = idx; }
    }
    setHintIdx(bestIdx ?? cand[0]);
    setHintsUsed((h) => h + 1);
    sfx(700, 0.06, "sine", 0.08);
  };
  const par = size * size * 6;
  const title = moves <= par ? tr("パズルの達人") : moves <= par * 2 ? tr("名手") : moves <= par * 4 ? tr("堅実な解き手") : tr("🐢 粘りの完走");
  const correctCount = board.filter((v, i) => v !== 0 && v === i + 1).length;
  return (
    <div className={ROOT}>
      <AppHeader title={tr("15パズル")} />
      <ChipRow items={[
        `${tr("手数:")}${moves}`,
        `${tr("時間:")}${fmtSec(elapsed)}`,
        `${tr("正しい位置:")}${correctCount}/${size * size - 1}`,
        `${tr("問題番号:")}#${seed}`,
        bestBy[String(size)] !== undefined ? `${tr("このサイズのベスト:")}${bestBy[String(size)]}` : tr("このサイズのベスト:―"),
      ]} />
      <Panel>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1">{tr("サイズ")}
            <select className={SEL} value={size} onChange={(e) => { const n = Number(e.target.value); setSize(n); newGame(seed, n); }}>
              <option value={3}>3×3</option>
              <option value={4}>4×4</option>
              <option value={5}>5×5</option>
            </select>
          </label>
          <button className={BTN} onClick={() => { const sd = Math.floor(Math.random() * 90000) + 10000; setSeed(sd); newGame(sd, size); }}>{tr("シャッフル")}</button>
          <button className={BTN2} onClick={() => newGame(seed, size)}>{tr("同じ問題をやり直す")}</button>
          <button className={BTN2} onClick={undo} disabled={!past.length}>{<I18nText jp={"戻す"} />}</button>
          <button className={BTN2} onClick={hint}>{<I18nText jp={"ヒント"} />}</button>
          <button className={BTN2} onClick={() => setPaused(!paused)}>{paused ? <I18nText jp={"再開"} /> : <I18nText jp={"一時停止"} />}</button>
          <SoundToggle on={sound} set={setSound} />
          <label className="flex items-center gap-1 text-xs">
            <Switch checked={showOk} onChange={(v) => setShowOk(v)} />
            {tr("正しい位置を光らせる")}
          </label>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{tr("空白の隣のタイルをタップしてスライドさせ、順に並べよう。ヒントは完成までの距離が縮む一手を光らせる。")}</p>
      </Panel>
      {solved && (
        <div className="rounded-xl bg-emerald-900/60 px-4 py-3 ring-1 ring-emerald-400/40">
          <div className="text-base font-bold text-emerald-200">{<I18nText jp={"完成！"} />}{title}</div>
          <div className="text-sm text-emerald-100/80">
            {moves}{tr("手")} / {fmtSec(elapsed)} / {tr("ヒント")}{hintsUsed}{tr("回")}
            {best !== null && <span>　{tr("ベスト:")}{best}{tr("手")}</span>}
          </div>
        </div>
      )}
      {paused && !solved && (
        <div className="rounded bg-amber-900/60 px-3 py-2 text-sm font-semibold text-amber-200">{<I18nText jp={"一時停止中（盤面は隠れている）"} />}</div>
      )}
      <div
        className="mx-auto grid w-full gap-1.5"
        style={{ gridTemplateColumns: `repeat(${size}, minmax(0,1fr))`, maxWidth: size === 5 ? 380 : 340 }}
      >
        {board.map((v, i) =>
          v === 0 ? (
            <div key={i} className="aspect-square rounded bg-slate-100 dark:bg-slate-800" />
          ) : (
            <button
              key={i}
              onClick={() => click(i)}
              className={`aspect-square rounded font-bold text-white transition ${
                hintIdx === i
                  ? "bg-amber-500 text-lg ring-2 ring-amber-200"
                  : showOk && v === i + 1
                    ? "bg-emerald-700 text-lg hover:bg-emerald-600"
                    : "bg-sky-700 text-lg hover:bg-sky-600 active:bg-sky-500"
              }`}
            >
              {paused ? "?" : v}
            </button>
          ),
        )}
      </div>
      <StatsLine stats={stats} showBest={false} />
    </div>
  );
}

/* ---------------- フラッドフィル ---------------- */
const FL_COLORS = ["#ef4444", "#3b82f6", "#22c55e", "#eab308", "#a855f7", "#f97316"];
const FL_NAMES = [tr("赤"), tr("青"), tr("緑"), tr("黄"), tr("紫"), tr("橙")];
function flRegionN(board: number[], n: number): Set<number> {
  const target = board[0];
  const seen = new Set<number>([0]);
  const stack = [0];
  while (stack.length) {
    const i = stack.pop() as number;
    const r = Math.floor(i / n), c = i % n;
    const ns: number[] = [];
    if (r > 0) ns.push(i - n);
    if (r < n - 1) ns.push(i + n);
    if (c > 0) ns.push(i - 1);
    if (c < n - 1) ns.push(i + 1);
    for (const x of ns) {
      if (!seen.has(x) && board[x] === target) { seen.add(x); stack.push(x); }
    }
  }
  return seen;
}
function flGen(n: number, colors: number, rng: () => number): number[] {
  return Array.from({ length: n * n }, () => Math.floor(rng() * colors));
}
export function FloodApp() {
  const [fsize, setFsize] = useLocal("webos.flood.size.v1", 12);
  const [fcolors, setFcolors] = useLocal("webos.flood.colors.v1", 5);
  const [fdiff, setFdiff] = useLocal("webos.flood.diff.v1", "normal");
  const [sound, setSound] = useLocal("webos.flood.sound.v1", true);
  const [bestBy, setBestBy] = useLocal<Record<string, number>>("webos.flood.bestby.v1", {});
  const factor = fdiff === "easy" ? 1.35 : fdiff === "hard" ? 0.8 : 1;
  const limit = Math.max(8, Math.round((fsize * 1.6 + fcolors * 1.2) * factor));
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 90000) + 10000);
  const [board, setBoard] = useState<number[]>(() => flGen(12, 5, mulberry(seed)));
  const [left, setLeft] = useState(limit);
  const [past, setPast] = useState<{ b: number[]; l: number }[]>([]);
  const [seq, setSeq] = useState<number[]>([]);
  const [hintColor, setHintColor] = useState<number | null>(null);
  const won = board.every((v) => v === board[0]);
  const over = !won && left <= 0;
  const used = limit - left;
  const elapsed = useTimer(!won && !over, `${fsize}-${fcolors}-${fdiff}-${seed}`);
  const { stats, recordScore, recordResult } = useGameStats("flood");
  const recordedRef = useRef(false);
  useEffect(() => {
    if (won && !recordedRef.current) {
      recordedRef.current = true;
      recordScore(used, true);
      const key = `${fsize}-${fcolors}-${fdiff}`;
      setBestBy((prev) => (prev[key] === undefined || used < prev[key] ? { ...prev, [key]: used } : prev));
    } else if (over && !recordedRef.current) {
      recordedRef.current = true;
      recordResult("lose");
    }
    if (!won && !over) recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won, over]);
  const sfx = (f: number, d: number, ty: OscillatorType, g: number, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const newGame = (sd: number, n: number, c: number, lim: number) => {
    setBoard(flGen(n, c, mulberry(sd)));
    setLeft(lim);
    setPast([]);
    setSeq([]);
    setHintColor(null);
    recordedRef.current = false;
  };
  const pick = (color: number) => {
    if (won || over || board[0] === color) return;
    const region = flRegionN(board, fsize);
    const b = board.map((v, i) => (region.has(i) ? color : v));
    setPast((p) => [...p.slice(-49), { b: board, l: left }]);
    setBoard(b);
    setLeft(left - 1);
    setSeq((s) => [...s, color]);
    setHintColor(null);
    sfx(440 + color * 60, 0.06, "sine", 0.1);
    if (b.every((v) => v === b[0])) { sfx(880, 0.15, "sine", 0.15); sfx(1174, 0.2, "sine", 0.15, 0.15); }
  };
  const undo = () => {
    if (!past.length || won) return;
    const prev = past[past.length - 1];
    setPast(past.slice(0, -1));
    setBoard(prev.b);
    setLeft(prev.l);
    setSeq((s) => s.slice(0, -1));
    setHintColor(null);
  };
  const hint = () => {
    if (won || over) return;
    let bc: number | null = null;
    let bs = -1;
    for (let c = 0; c < fcolors; c++) {
      if (c === board[0]) continue;
      const region = flRegionN(board, fsize);
      const b = board.map((v, i) => (region.has(i) ? c : v));
      const sz = flRegionN(b, fsize).size;
      if (sz > bs) { bs = sz; bc = c; }
    }
    setHintColor(bc);
    sfx(700, 0.06, "sine", 0.08);
  };
  const progress = Math.round((flRegionN(board, fsize).size / (fsize * fsize)) * 100);
  const cfgKey = `${fsize}-${fcolors}-${fdiff}`;
  const title = used <= limit * 0.5 ? tr("洪水マスター") : used <= limit * 0.75 ? tr("名采配") : tr("ぎりぎり制覇");
  return (
    <div className={ROOT}>
      <AppHeader title={tr("フラッドフィル")} />
      <ChipRow items={[
        `${tr("残り手数:")}${left}`,
        `${tr("使用:")}${used}${tr("手")}`,
        `${tr("制圧率:")}${progress}%`,
        `${tr("時間:")}${fmtSec(elapsed)}`,
        `${tr("問題番号:")}#${seed}`,
        bestBy[cfgKey] !== undefined ? `${tr("この設定のベスト:")}${bestBy[cfgKey]}${tr("手")}` : tr("この設定のベスト:―"),
      ]} />
      <div className="h-2 w-full max-w-md overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
        <div className="h-full bg-cyan-500 transition-all" style={{ width: `${progress}%` }} />
      </div>
      <Panel>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1">{tr("サイズ")}
            <select className={SEL} value={fsize} onChange={(e) => { const n = Number(e.target.value); setFsize(n); const lim = Math.max(8, Math.round((n * 1.6 + fcolors * 1.2) * factor)); newGame(seed, n, fcolors, lim); }}>
              <option value={8}>8×8</option><option value={12}>12×12</option><option value={16}>16×16</option>
            </select>
          </label>
          <label className="flex items-center gap-1">{tr("色数")}
            <select className={SEL} value={fcolors} onChange={(e) => { const c = Number(e.target.value); setFcolors(c); const lim = Math.max(8, Math.round((fsize * 1.6 + c * 1.2) * factor)); newGame(seed, fsize, c, lim); }}>
              <option value={4}>4</option><option value={5}>5</option><option value={6}>6</option>
            </select>
          </label>
          <label className="flex items-center gap-1">{tr("難易度")}
            <select className={SEL} value={fdiff} onChange={(e) => { const d = e.target.value; setFdiff(d); const f = d === "easy" ? 1.35 : d === "hard" ? 0.8 : 1; const lim = Math.max(8, Math.round((fsize * 1.6 + fcolors * 1.2) * f)); newGame(seed, fsize, fcolors, lim); }}>
              <option value="easy">{tr("やさしい")}</option><option value="normal">{tr("ふつう")}</option><option value="hard">{tr("むずかしい")}</option>
            </select>
          </label>
          <button className={BTN} onClick={() => { const sd = Math.floor(Math.random() * 90000) + 10000; setSeed(sd); newGame(sd, fsize, fcolors, limit); }}>{tr("新規盤面")}</button>
          <button className={BTN2} onClick={() => newGame(seed, fsize, fcolors, limit)}>{tr("同じ問題をやり直す")}</button>
          <button className={BTN2} onClick={undo} disabled={!past.length}>{<I18nText jp={"戻す"} />}</button>
          <button className={BTN2} onClick={hint}>{<I18nText jp={"ヒント"} />}</button>
          <SoundToggle on={sound} set={setSound} />
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{tr("左上の領域の色を変えて広げていき、制限手数以内に全面を一色にしよう。ヒントは最も広がる色を光らせる。")}</p>
        {seq.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
            <span>{tr("打った色:")}</span>
            {seq.map((c, i) => (<span key={i} className="inline-block h-4 w-4 rounded-sm ring-1 ring-white/30" style={{ backgroundColor: FL_COLORS[c] }} />))}
          </div>
        )}
      </Panel>
      {won && (
        <div className="rounded-xl bg-emerald-900/60 px-4 py-3 ring-1 ring-emerald-400/40">
          <div className="text-base font-bold text-emerald-200">{<I18nText jp={"クリア！"} />}{title}</div>
          <div className="text-sm text-emerald-100/80">{used}{tr("手")} / {fmtSec(elapsed)}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className={BTN} onClick={() => { const sd = Math.floor(Math.random() * 90000) + 10000; setSeed(sd); newGame(sd, fsize, fcolors, limit); }}>{tr("新規盤面")}</button>
            <button className={BTN2} onClick={() => newGame(seed, fsize, fcolors, limit)}>{tr("同じ問題をやり直す")}</button>
          </div>
        </div>
      )}
      {over && (
        <div className="rounded-xl bg-red-900/60 px-4 py-3 ring-1 ring-red-400/40">
          <div className="text-base font-bold text-red-200">{tr("手数切れ…ゲームオーバー")}</div>
          <div className="text-sm text-red-100/80">{tr("制圧率:")}{progress}%{tr("まで広げた。「同じ問題をやり直す」でもう一度！")}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className={BTN} onClick={() => newGame(seed, fsize, fcolors, limit)}>{tr("同じ問題をやり直す")}</button>
            <button className={BTN2} onClick={() => { const sd = Math.floor(Math.random() * 90000) + 10000; setSeed(sd); newGame(sd, fsize, fcolors, limit); }}>{tr("新規盤面")}</button>
          </div>
        </div>
      )}
      <div className="w-full max-w-full overflow-x-auto">
        <div className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${fsize}, minmax(0,1fr))`, width: "min(100%, 360px)" }}>
          {board.map((v, i) => (
            <button
              key={i}
              type="button"
              onClick={() => pick(v)}
              disabled={won || over}
              aria-label={FL_NAMES[v]}
              className="aspect-square rounded-sm disabled:cursor-default enabled:cursor-pointer"
              style={{ backgroundColor: FL_COLORS[v] }}
            />
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {FL_COLORS.slice(0, fcolors).map((c, i) => (
          <button
            key={i}
            onClick={() => pick(i)}
            disabled={won || over}
            className={`h-11 w-11 rounded-full ring-2 transition hover:scale-110 disabled:opacity-40 ${hintColor === i ? "ring-amber-300 scale-110" : "ring-white/20"}`}
            style={{ backgroundColor: c }}
            aria-label={FL_NAMES[i]}
          />
        ))}
      </div>
      <StatsLine stats={stats} bestLabel={tr("最少手数")} />
    </div>
  );
}

/* ---------------- ペグソリティア ---------------- */
function pegValid(r: number, c: number): boolean {
  return (r >= 2 && r <= 4) || (c >= 2 && c <= 4);
}
function pegInitVariant(variant: string): number[] {
  const b: number[] = [];
  for (let r = 0; r < 7; r++)
    for (let c = 0; c < 7; c++) b.push(pegValid(r, c) ? 1 : -1);
  b[3 * 7 + 3] = 0;
  if (variant === "easy") {
    for (const [r, c] of [[3, 2], [3, 4], [2, 3], [4, 3]]) b[r * 7 + c] = 0;
  } else if (variant === "diamond") {
    for (const [r, c] of [[0, 2], [0, 4], [2, 0], [2, 6], [4, 0], [4, 6], [6, 2], [6, 4]]) b[r * 7 + c] = 0;
  }
  return b;
}
function pegMoves(b: number[]): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  for (let r = 0; r < 7; r++)
    for (let c = 0; c < 7; c++) {
      if (b[r * 7 + c] !== 1) continue;
      for (const [dr, dc] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr > 6 || cc < 0 || cc > 6) continue;
        if (b[rr * 7 + cc] === 0 && b[(r + dr / 2) * 7 + (c + dc / 2)] === 1) out.push({ from: r * 7 + c, to: rr * 7 + cc });
      }
    }
  return out;
}
function pegHasMove(b: number[]): boolean {
  return pegMoves(b).length > 0;
}
export function PegSolitaireApp() {
  const [variant, setVariant] = useLocal("webos.pegsolitaire.variant.v1", "classic");
  const [sound, setSound] = useLocal("webos.pegsolitaire.sound.v1", true);
  const [showMovable, setShowMovable] = useLocal("webos.pegsolitaire.movable.v1", true);
  const [bestBy, setBestBy] = useLocal<Record<string, number>>("webos.pegsolitaire.bestby.v1", {});
  const [recent, setRecent] = useLocal<number[]>("webos.pegsolitaire.recent.v1", []);
  const [board, setBoard] = useState<number[]>(() => pegInitVariant("classic"));
  const [sel, setSel] = useState<number | null>(null);
  const [past, setPast] = useState<number[][]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const [hintMove, setHintMove] = useState<{ from: number; to: number } | null>(null);
  const pegs = board.filter((v) => v === 1).length;
  const movesAvail = pegMoves(board);
  const stuck = movesAvail.length === 0;
  const elapsed = useTimer(history.length > 0 && !stuck, variant);
  const { stats, recordScore } = useGameStats("pegsolitaire");
  const recordedRef = useRef(false);
  useEffect(() => {
    if (stuck && !recordedRef.current) {
      recordedRef.current = true;
      recordScore(pegs, true);
      setBestBy((prev) => (prev[variant] === undefined || pegs < prev[variant] ? { ...prev, [variant]: pegs } : prev));
      setRecent((h) => [pegs, ...h].slice(0, 5));
    }
    if (!stuck) recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stuck]);
  const sfx = (f: number, d: number, ty: OscillatorType, g: number, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const dests = new Set<number>();
  if (sel !== null) for (const m of movesAvail) if (m.from === sel) dests.add(m.to);
  const movableSet = new Set(movesAvail.map((m) => m.from));
  const verdict =
    pegs === 1 && board[3 * 7 + 3] === 1
      ? tr("完璧！中央に1つだけ残した！")
      : pegs === 1
        ? tr("すごい！1つだけ残した！")
        : pegs <= 3
          ? tr("お見事！あと少しで完璧。")
          : pegs <= 6
            ? tr("なかなか良い結果。")
            : tr("これ以上動けない…もう一度挑戦しよう。");
  const grade = pegs === 1 ? "S" : pegs <= 3 ? "A" : pegs <= 6 ? "B" : pegs <= 10 ? "C" : "D";
  const click = (idx: number) => {
    if (stuck) return;
    const v = board[idx];
    if (v === 1) {
      setSel(idx === sel ? null : idx);
      setHintMove(null);
      sfx(600, 0.04, "sine", 0.06);
      return;
    }
    if (v === 0 && sel !== null && dests.has(idx)) {
      const r = Math.floor(sel / 7), c = sel % 7;
      const rr = Math.floor(idx / 7), cc = idx % 7;
      const mid = ((r + rr) / 2) * 7 + (c + cc) / 2;
      const b = [...board];
      b[sel] = 0;
      b[mid] = 0;
      b[idx] = 1;
      setPast((p) => [...p.slice(-99), board]);
      setHistory((h) => [...h, `${r + 1},${c + 1}→${rr + 1},${cc + 1}`]);
      setBoard(b);
      setSel(null);
      setHintMove(null);
      sfx(740, 0.07, "sine", 0.1);
      if (!pegHasMove(b)) {
        const left = b.filter((x) => x === 1).length;
        sfx(left <= 3 ? 980 : 330, 0.2, "sine", 0.14, 0.05);
      }
    }
  };
  const undo = () => {
    if (!past.length) return;
    const prev = past[past.length - 1];
    setPast(past.slice(0, -1));
    setBoard(prev);
    setHistory((h) => h.slice(0, -1));
    setSel(null);
    setHintMove(null);
    recordedRef.current = false;
  };
  const reset = (v: string) => {
    setBoard(pegInitVariant(v));
    setSel(null);
    setPast([]);
    setHistory([]);
    setHintMove(null);
    recordedRef.current = false;
  };
  return (
    <div className={ROOT}>
      <AppHeader title={tr("ペグソリティア")} />
      <ChipRow items={[
        `${tr("残りペグ:")}${pegs}`,
        `${tr("手数:")}${history.length}`,
        `${tr("動ける手:")}${movesAvail.length}`,
        `${tr("時間:")}${fmtSec(elapsed)}`,
        bestBy[variant] !== undefined ? `${tr("この盤面のベスト:")}${bestBy[variant]}` : tr("この盤面のベスト:―"),
      ]} />
      <Panel>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1">{tr("初期配置")}
            <select className={SEL} value={variant} onChange={(e) => { setVariant(e.target.value); reset(e.target.value); }}>
              <option value="classic">{tr("クラシック")}</option>
              <option value="easy">{tr("中央十字あき")}</option>
              <option value="diamond">{tr("ダイヤモンド")}</option>
            </select>
          </label>
          <button className={BTN} onClick={() => reset(variant)}>{tr("リセット")}</button>
          <button className={BTN2} onClick={undo} disabled={!past.length}>{<I18nText jp={"戻す"} />}</button>
          <button className={BTN2} onClick={() => { if (movesAvail.length) { const m = movesAvail[Math.floor(Math.random() * movesAvail.length)]; setHintMove(m); setSel(m.from); } }}>{<I18nText jp={"ヒント"} />}</button>
          <SoundToggle on={sound} set={setSound} />
          <label className="flex items-center gap-1 text-xs">
            <Switch checked={showMovable} onChange={(v) => setShowMovable(v)} />
            {tr("動けるペグを光らせる")}
          </label>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{tr("ペグをタップ→隣のペグを飛び越えた先の空きマスをタップで移動。飛び越えたペグは消える。最後の1つを目指そう。")}</p>
        {history.length > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">{tr("棋譜:")}{history.join(" / ")}</p>}
        {recent.length > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">{tr("最近のスコア:")}{recent.join(" / ")}</p>}
      </Panel>
      {stuck && (
        <div className="rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-3 ring-1 ring-amber-400/40">
          <div className="text-base font-bold text-amber-200">{verdict}</div>
          <div className="text-sm text-slate-600 dark:text-slate-300">
            {tr("評価:")}<b className="text-amber-300">{grade}</b>　{tr("残り")}{pegs}{tr("個")} / {history.length}{tr("手")} / {fmtSec(elapsed)}
          </div>
          <div className="mt-2">
            <button className={BTN} onClick={() => reset(variant)}>{tr("もう一度")}</button>
          </div>
        </div>
      )}
      <div className="w-full max-w-full overflow-x-auto">
        <div className="mx-auto grid w-full max-w-[340px] grid-cols-7 gap-1">
          {board.map((v, i) => {
            if (v === -1) return <div key={i} className="aspect-square" />;
            const isSel = sel === i;
            const isDest = dests.has(i) || hintMove?.to === i;
            const isMovable = showMovable && v === 1 && movableSet.has(i);
            return (
              <button
                key={i}
                onClick={() => click(i)}
                className={`flex aspect-square items-center justify-center rounded-full text-xl transition ${
                  isDest
                    ? "bg-emerald-700/70 ring-2 ring-emerald-300"
                    : isSel
                      ? "bg-amber-600/60 ring-2 ring-amber-300"
                      : isMovable
                        ? "bg-slate-100 dark:bg-slate-800 ring-1 ring-sky-400/70 hover:bg-slate-700"
                        : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-700"
                }`}
              >
                {v === 1 ? "🔴" : <span className="block h-2 w-2 rounded-full bg-slate-600" />}
              </button>
            );
          })}
        </div>
      </div>
      <StatsLine stats={stats} bestLabel={tr("最少残り")} />
    </div>
  );
}

/* ---------------- 色合わせ ---------------- */
type RGB = { r: number; g: number; b: number };
const CM_PALETTE: RGB[] = [
  { r: 239, g: 68, b: 68 }, { r: 59, g: 130, b: 246 }, { r: 34, g: 197, b: 94 },
  { r: 234, g: 179, b: 8 }, { r: 168, g: 85, b: 247 }, { r: 249, g: 115, b: 22 },
  { r: 236, g: 72, b: 153 }, { r: 20, g: 184, b: 166 },
];
function cmRandom(diff: string): RGB {
  if (diff === "easy") return CM_PALETTE[Math.floor(Math.random() * CM_PALETTE.length)];
  return { r: Math.floor(Math.random() * 256), g: Math.floor(Math.random() * 256), b: Math.floor(Math.random() * 256) };
}
function cmCloseness(a: RGB, b: RGB): number {
  const d = Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
  return Math.max(0, Math.round(100 - (d / 441.7) * 100));
}
function cmHex(c: RGB): string {
  return "#" + [c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, "0")).join("");
}
type CmDetail = { score: number; target: RGB; mine: RGB };
export function ColorMatchApp() {
  const [roundsMax, setRoundsMax] = useLocal("webos.colormatch.rounds.v1", 3);
  const [diff, setDiff] = useLocal("webos.colormatch.diff.v1", "normal");
  const [sound, setSound] = useLocal("webos.colormatch.sound.v1", true);
  const [practice, setPractice] = useLocal("webos.colormatch.practice.v1", false);
  const [bestBy, setBestBy] = useLocal<Record<string, number>>("webos.colormatch.bestby.v1", {});
  const [target, setTarget] = useState<RGB>(() => cmRandom("normal"));
  const [mine, setMine] = useState<RGB>({ r: 128, g: 128, b: 128 });
  const [details, setDetails] = useState<CmDetail[]>([]);
  const [hexIn, setHexIn] = useState("");
  const { stats, recordScore } = useGameStats("colormatch", "colormatch-best");
  const best: number | null = stats.best ?? null;
  const scores = details.map((d) => d.score);
  const finished = details.length >= roundsMax;
  const total = scores.reduce((s, v) => s + v, 0);
  const live = cmCloseness(target, mine);
  const elapsed = useTimer(!finished, `${roundsMax}-${diff}-${details.length === 0 ? target.r : -1}`);
  const sfx = (f: number, d: number, ty: OscillatorType, g: number, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const decide = () => {
    if (finished) return;
    const s = live;
    const nd = [...details, { score: s, target, mine }];
    setDetails(nd);
    sfx(s >= 90 ? 980 : s >= 70 ? 740 : 440, 0.12, "sine", 0.12);
    if (nd.length >= roundsMax) {
      if (!practice) {
        const totalScore = nd.reduce((a, v) => a + v.score, 0);
        recordScore(totalScore);
        const key = `${roundsMax}-${diff}`;
        setBestBy((prev) => (prev[key] === undefined || totalScore > prev[key] ? { ...prev, [key]: totalScore } : prev));
      }
    } else {
      setTarget(cmRandom(diff));
      setMine(diff === "hard" ? cmRandom("normal") : { r: 128, g: 128, b: 128 });
      setHexIn("");
    }
  };
  const restart = () => {
    setDetails([]);
    setTarget(cmRandom(diff));
    setMine({ r: 128, g: 128, b: 128 });
    setHexIn("");
  };
  const applyHex = () => {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(hexIn.trim());
    if (!m) return;
    const v = parseInt(m[1], 16);
    setMine({ r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 });
  };
  const slider = (key: keyof RGB, label: string, color: string) => (
    <label className="flex items-center gap-2 text-sm">
      <span className="w-14 font-semibold" style={{ color }}>{label}</span>
      <input type="range" min={0} max={255} value={mine[key]} disabled={finished}
        onChange={(e) => setMine({ ...mine, [key]: Number(e.target.value) })}
        className="w-full max-w-xs flex-1 accent-sky-500" />
      <input type="number" min={0} max={255} value={mine[key]} disabled={finished}
        onChange={(e) => setMine({ ...mine, [key]: Math.max(0, Math.min(255, Number(e.target.value) || 0)) })}
        className={`${IN} w-16`} />
    </label>
  );
  const last = details[details.length - 1];
  const avgScore = details.length ? Math.round(total / details.length) : 0;
  const title = avgScore >= 90 ? tr("神の目") : avgScore >= 75 ? tr("色彩マエストロ") : avgScore >= 55 ? tr("なかなかの色彩感覚") : tr("修行中");
  return (
    <div className={ROOT}>
      <AppHeader title={tr("色合わせ")} />
      <ChipRow items={[
        `${tr("ラウンド")}${Math.min(details.length + 1, roundsMax)} / ${roundsMax}`,
        `${tr("近さ:")}${finished ? (scores[scores.length - 1] ?? 0) : live}%`,
        `${tr("時間:")}${fmtSec(elapsed)}`,
        practice ? tr("練習モード（記録なし）") : tr("本番モード"),
        best === null ? tr("ベスト:―") : `${tr("ベスト:")}${best}${tr("点")}`,
        bestBy[`${roundsMax}-${diff}`] !== undefined ? `${tr("この設定のベスト:")}${bestBy[`${roundsMax}-${diff}`]}${tr("点")}` : tr("この設定のベスト:―"),
      ]} />
      <div className="h-2 w-full max-w-md overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
        <div className={`h-full transition-all ${live >= 90 ? "bg-emerald-400" : live >= 70 ? "bg-sky-400" : "bg-amber-400"}`} style={{ width: `${live}%` }} />
      </div>
      <Panel>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1">{tr("ラウンド数")}
            <select className={SEL} value={roundsMax} onChange={(e) => { setRoundsMax(Number(e.target.value)); setDetails([]); setTarget(cmRandom(diff)); }}>
              <option value={3}>3</option><option value={5}>5</option><option value={10}>10</option>
            </select>
          </label>
          <label className="flex items-center gap-1">{tr("難易度")}
            <select className={SEL} value={diff} onChange={(e) => { setDiff(e.target.value); setDetails([]); setTarget(cmRandom(e.target.value)); }}>
              <option value="easy">{tr("やさしい")}</option><option value="normal">{tr("ふつう")}</option><option value="hard">{tr("むずかしい")}</option>
            </select>
          </label>
          <SoundToggle on={sound} set={setSound} />
          <label className="flex items-center gap-1 text-xs">
            <Switch checked={practice} onChange={(v) => setPractice(v)} />
            {tr("練習モード")}
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-xs text-slate-500 dark:text-slate-400">{tr("プリセットから始める:")}</span>
          {CM_PALETTE.map((c, i) => (
            <button key={i} disabled={finished} onClick={() => setMine(c)} className="h-7 w-7 rounded ring-1 ring-white/30 disabled:opacity-40" style={{ backgroundColor: cmHex(c) }} aria-label={cmHex(c)} />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <input className={`${IN} w-28`} value={hexIn} onChange={(e) => setHexIn(e.target.value)} placeholder="#RRGGBB" disabled={finished} />
          <button className={BTN2} onClick={applyHex} disabled={finished}>{tr("HEXを反映")}</button>
          <span className="text-xs text-slate-500 dark:text-slate-400">{tr("今の色:")}{cmHex(mine).toUpperCase()}</span>
        </div>
      </Panel>
      <div className="flex flex-wrap gap-4">
        <div className="flex flex-col items-center gap-1">
          <div className="h-28 w-28 rounded-lg ring-1 ring-white/20" style={{ backgroundColor: cmHex(target) }} />
          <span className="text-xs text-slate-500 dark:text-slate-400">{tr("お題")} {cmHex(target).toUpperCase()}</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <div className="h-28 w-28 rounded-lg ring-1 ring-white/20" style={{ backgroundColor: cmHex(mine) }} />
          <span className="text-xs text-slate-500 dark:text-slate-400">{tr("あなたの色")}</span>
        </div>
      </div>
      <div className="flex max-w-md flex-col gap-2">
        {slider("r", tr("R 赤"), "#f87171")}
        {slider("g", tr("G 緑"), "#4ade80")}
        {slider("b", tr("B 青"), "#60a5fa")}
      </div>
      {last && (
        <div className="text-sm text-slate-600 dark:text-slate-300">
          {tr("前ラウンドの差:")}
          <span className={CHIP}>R {last.mine.r - last.target.r > 0 ? "+" : ""}{last.mine.r - last.target.r}</span>{" "}
          <span className={CHIP}>G {last.mine.g - last.target.g > 0 ? "+" : ""}{last.mine.g - last.target.g}</span>{" "}
          <span className={CHIP}>B {last.mine.b - last.target.b > 0 ? "+" : ""}{last.mine.b - last.target.b}</span>{" "}
          <span className="text-xs text-slate-500 dark:text-slate-400">{tr("（+は出しすぎ、-は足りない）")}</span>
        </div>
      )}
      {details.length > 0 && (
        <div className="text-sm text-slate-600 dark:text-slate-300">
          {tr("ラウンド別:")}{details.map((d, i) => `R${i + 1}: ${d.score}${tr("点")}`).join(" / ")}
        </div>
      )}
      {finished ? (
        <div className="flex flex-col items-start gap-2">
          <div className="w-full rounded-xl bg-emerald-900/60 px-4 py-3 ring-1 ring-emerald-400/40">
            <div className="text-base font-bold text-emerald-200">{<I18nText jp={"結果"} />} {title}</div>
            <div className="text-sm text-emerald-100/80">{tr("合計")}{total}{tr("点")} / {tr("平均")}{avgScore}{tr("点")} / {fmtSec(elapsed)}{bestBy[`${roundsMax}-${diff}`] !== undefined && <span>　{tr("この設定のベスト:")}{bestBy[`${roundsMax}-${diff}`]}{tr("点")}</span>}</div>
          </div>
          <button className={BTN} onClick={restart}>{tr("もう一度")}</button>
        </div>
      ) : (
        <div><button className={BTN} onClick={decide}>{tr("決定")}</button></div>
      )}
      <StatsLine stats={stats} showBest={false} />
    </div>
  );
}

/* ---------------- 反射神経テスト ---------------- */
type RxPhase = "idle" | "waiting" | "ready" | "foul" | "done";
export function ReactionApp() {
  const [roundsMax, setRoundsMax] = useLocal("webos.reaction.rounds.v1", 5);
  const [cue, setCue] = useLocal("webos.reaction.cue.v1", "visual");
  const [rdiff, setRdiff] = useLocal("webos.reaction.diff.v1", "normal");
  const [sound, setSound] = useLocal("webos.reaction.sound.v1", true);
  const [practice, setPractice] = useLocal("webos.reaction.practice.v1", false);
  const [bestBy, setBestBy] = useLocal<Record<string, number>>("webos.reaction.bestby.v1", {});
  const [phase, setPhase] = useState<RxPhase>("idle");
  const [results, setResults] = useState<number[]>([]);
  const [fouls, setFouls] = useState(0);
  const [last, setLast] = useState<number | null>(null);
  const { stats, recordScore } = useGameStats("reaction", "reaction-best");
  const best: number | null = stats.best ?? null;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startRef = useRef(0);
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);
  const sfx = (f: number, d: number, ty: OscillatorType, g: number, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const beginRound = () => {
    setPhase("waiting");
    setLast(null);
    const range = rdiff === "easy" ? [800, 2000] : rdiff === "hard" ? [2000, 6000] : [1000, 4000];
    timerRef.current = setTimeout(
      () => {
        startRef.current = performance.now();
        setPhase("ready");
        if (cue !== "visual") sfx(1200, 0.15, "sine", 0.15);
      },
      range[0] + Math.random() * (range[1] - range[0]),
    );
  };
  const startAll = () => { setResults([]); setFouls(0); beginRound(); };
  const tap = () => {
    if (phase === "foul") { beginRound(); return; }
    if (phase === "idle" && results.length > 0 && results.length < roundsMax) { beginRound(); return; }
    if (phase === "waiting") {
      if (timerRef.current) clearTimeout(timerRef.current);
      setPhase("foul");
      setFouls((f) => f + 1);
      sfx(220, 0.2, "sawtooth", 0.12);
      return;
    }
    if (phase === "ready") {
      const ms = Math.round(performance.now() - startRef.current);
      const nr = [...results, ms];
      setResults(nr);
      setLast(ms);
      sfx(880, 0.1, "sine", 0.12);
      if (nr.length >= roundsMax) {
        const avg = Math.round(nr.reduce((s, v) => s + v, 0) / nr.length);
        if (!practice) {
          recordScore(avg, true);
          const key = String(roundsMax);
          setBestBy((prev) => (prev[key] === undefined || avg < prev[key] ? { ...prev, [key]: avg } : prev));
        }
        setPhase("done");
      } else {
        setPhase("idle");
      }
    }
  };
  const avg = results.length ? Math.round(results.reduce((s, v) => s + v, 0) / results.length) : null;
  const sorted = [...results].sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
  const fastest = sorted.length ? sorted[0] : null;
  const slowest = sorted.length ? sorted[sorted.length - 1] : null;
  const rating = avg === null ? "" : avg < 200 ? tr("神速") : avg < 250 ? tr("プロ級") : avg < 300 ? tr("俊敏") : avg < 380 ? tr("ふつう") : tr("🐢 のんびり");
  return (
    <div className={ROOT}>
      <AppHeader title={tr("反射神経テスト")} />
      <ChipRow items={[
        `${tr("計測:")}${results.length} / ${roundsMax}${tr("回")}`,
        avg !== null ? `${tr("現在の平均:")}${avg}ms` : tr("現在の平均:―"),
        median !== null ? `${tr("中央値:")}${median}ms` : tr("中央値:―"),
        fastest !== null ? `${tr("最速:")}${fastest}ms` : tr("最速:―"),
        slowest !== null ? `${tr("最遅:")}${slowest}ms` : tr("最遅:―"),
        `${tr("フライング:")}${fouls}${tr("回")}`,
        bestBy[String(roundsMax)] !== undefined ? `${tr("この回数のベスト:")}${bestBy[String(roundsMax)]}ms` : tr("この回数のベスト:―"),
        practice ? tr("練習モード（記録なし）") : tr("本番モード"),
      ]} />
      <Panel>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1">{tr("回数")}
            <select className={SEL} value={roundsMax} onChange={(e) => { setRoundsMax(Number(e.target.value)); setResults([]); setPhase("idle"); }}>
              <option value={3}>3</option><option value={5}>5</option><option value={10}>10</option>
            </select>
          </label>
          <label className="flex items-center gap-1">{tr("合図")}
            <select className={SEL} value={cue} onChange={(e) => setCue(e.target.value)}>
              <option value="visual">{tr("色のみ")}</option><option value="audio">{tr("色＋音")}</option>
            </select>
          </label>
          <label className="flex items-center gap-1">{tr("待ち時間")}
            <select className={SEL} value={rdiff} onChange={(e) => setRdiff(e.target.value)}>
              <option value="easy">{tr("短め")}</option><option value="normal">{tr("ふつう")}</option><option value="hard">{tr("長め")}</option>
            </select>
          </label>
          <SoundToggle on={sound} set={setSound} />
          <label className="flex items-center gap-1 text-xs">
            <Switch checked={practice} onChange={(v) => setPractice(v)} />
            {tr("練習モード")}
          </label>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{tr("「計測開始」→赤い画面で待機→緑になったら即タップ。平均で競う。")}</p>
      </Panel>
      <button
        onClick={tap}
        className={`flex h-56 w-full max-w-md items-center justify-center rounded-xl px-4 text-center text-lg font-bold text-white transition ${
          phase === "waiting" ? "bg-red-600" : phase === "ready" ? "bg-green-500" : phase === "foul" ? "bg-amber-600" : "bg-slate-700"
        }`}
      >
        {phase === "idle" && (results.length === 0 ? tr("下のボタンで開始") : tr("前回 {last}ms ― タップで次の計測へ", { "last": last }))}
        {phase === "waiting" && tr("待て…（緑になるまで触らない）")}
        {phase === "ready" && tr("今だ！タップ！")}
        {phase === "foul" && tr("フライング！タップでこの回をやり直し")}
        {phase === "done" && <I18nText jp={"平均 {avg}ms（{results}）"} params={{ "avg": avg, "results": results.join(" / ") }} />}
      </button>
      {results.length > 0 && (
        <div className="flex w-full max-w-md flex-col gap-1">
          {results.map((ms, i) => (
            <div key={i} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span className="w-10">#{i + 1}</span>
              <div className="h-3 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
                <div className="h-full bg-sky-400" style={{ width: `${Math.min(100, (ms / 600) * 100)}%` }} />
              </div>
              <span className="w-14 text-right tabular-nums">{ms}ms</span>
            </div>
          ))}
        </div>
      )}
      {phase === "done" && (
        <div className="w-full max-w-md rounded-xl bg-emerald-900/60 px-4 py-3 ring-1 ring-emerald-400/40">
          <div className="text-base font-bold text-emerald-200">{rating}</div>
          <div className="text-sm text-emerald-100/80">
            {tr("平均")}{avg}ms / {tr("中央値")}{median}ms / {tr("最速")}{fastest}ms / {tr("フライング")}{fouls}{tr("回")}
            {best !== null && <span>　{tr("ベスト平均:")}{best}ms</span>}
          </div>
        </div>
      )}
      <div className="flex gap-2">
        {phase === "idle" && results.length > 0 && results.length < roundsMax && (
          <button className={BTN} onClick={beginRound}>{tr("次の計測")}</button>
        )}
        {(phase === "idle" && results.length === 0) || phase === "done" ? (
          <button className={BTN} onClick={startAll}>{phase === "done" ? tr("もう一度") : tr("計測開始")}</button>
        ) : null}
        {phase === "foul" && (<button className={BTN} onClick={beginRound}>{tr("やり直す")}</button>)}
        {(phase === "waiting" || phase === "ready") && (
          <button className={BTN2} onClick={() => { if (timerRef.current) clearTimeout(timerRef.current); setPhase("idle"); }}>{tr("中止")}</button>
        )}
      </div>
      <StatsLine stats={stats} showBest={false} />
    </div>
  );
}

/* ---------------- 的当て ---------------- */
type AimTarget = { x: number; y: number; size: number };
function aimNewTarget(scale: number): AimTarget {
  return { x: Math.random() * 82, y: Math.random() * 78, size: Math.round((34 + Math.floor(Math.random() * 30)) * scale) };
}
export function AimApp() {
  const [duration, setDuration] = useLocal("webos.aim.duration.v1", 30);
  const [sizeMode, setSizeMode] = useLocal("webos.aim.size.v1", "normal");
  const [moving, setMoving] = useLocal("webos.aim.moving.v1", false);
  const [sound, setSound] = useLocal("webos.aim.sound.v1", true);
  const [bestBy, setBestBy] = useLocal<Record<string, number>>("webos.aim.bestby.v1", {});
  const [history, setHistory] = useLocal<number[]>("webos.aim.history.v1", []);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [timeLeft, setTimeLeft] = useState(300);
  const [score, setScore] = useState(0);
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [spawned, setSpawned] = useState(0);
  const [target, setTarget] = useState<AimTarget>(() => aimNewTarget(1));
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const velRef = useRef({ vx: 0.55, vy: 0.4 });
  const { stats, recordScore } = useGameStats("aim", "aim-best");
  const best = stats.best ?? 0;
  const scale = sizeMode === "large" ? 1.35 : sizeMode === "small" ? 0.7 : 1;
  const isGold = spawned > 0 && spawned % 5 === 4;
  const sfx = (f: number, d: number, ty: OscillatorType, g: number, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  useEffect(() => {
    if (!playing || paused) return;
    const id = setInterval(() => setTimeLeft((t) => t - 1), 100);
    return () => clearInterval(id);
  }, [playing, paused]);
  useEffect(() => {
    if (!playing || paused || !moving) return;
    const id = setInterval(() => {
      setTarget((t) => {
        let { vx, vy } = velRef.current;
        let x = t.x + vx;
        let y = t.y + vy;
        if (x < 0 || x > 88) { vx = -vx; x = Math.max(0, Math.min(88, x)); }
        if (y < 0 || y > 84) { vy = -vy; y = Math.max(0, Math.min(84, y)); }
        velRef.current = { vx, vy };
        return { ...t, x, y };
      });
    }, 50);
    return () => clearInterval(id);
  }, [playing, paused, moving]);
  useEffect(() => {
    if (playing && timeLeft <= 0) {
      setPlaying(false);
      setFinalScore(score);
      recordScore(score);
      const key = String(duration);
      setBestBy((prev) => (prev[key] === undefined || score > prev[key] ? { ...prev, [key]: score } : prev));
      setHistory((h) => [score, ...h].slice(0, 5));
      sfx(660, 0.2, "sine", 0.14);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, playing]);
  const start = () => {
    setScore(0); setHits(0); setMisses(0); setCombo(0); setMaxCombo(0); setSpawned(0);
    setTimeLeft(duration * 10);
    setFinalScore(null);
    setTarget(aimNewTarget(scale));
    velRef.current = { vx: 0.55, vy: 0.4 };
    setPaused(false);
    setPlaying(true);
  };
  const hit = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!playing || paused) return;
    const pts = isGold ? 3 : 1;
    const nc = combo + 1;
    const bonus = nc > 0 && nc % 5 === 0 ? 2 : 0;
    setScore((s) => s + pts + bonus);
    setHits((h) => h + 1);
    setCombo(nc);
    setMaxCombo((m) => Math.max(m, nc));
    setSpawned((s) => s + 1);
    setTarget(aimNewTarget(scale));
    sfx(isGold ? 1320 : 990, 0.05, "square", 0.08);
  };
  const missField = () => {
    if (!playing || paused) return;
    setMisses((m) => m + 1);
    setCombo(0);
  };
  const attempts = hits + misses;
  const accuracy = attempts ? Math.round((hits / attempts) * 100) : 100;
  const rating = finalScore === null ? "" : finalScore >= duration * 1.2 ? tr("スナイパー") : finalScore >= duration * 0.8 ? tr("名射手") : finalScore >= duration * 0.45 ? tr("まずまず") : tr("修行中");
  return (
    <div className={ROOT}>
      <AppHeader title={tr("的当て")} />
      <ChipRow items={[
        `${tr("スコア:")}${score}`,
        `${tr("残り:")}${(Math.max(timeLeft, 0) / 10).toFixed(1)}${tr("秒")}`,
        `${tr("命中率:")}${accuracy}%`,
        `${tr("連続命中:")}${combo}`,
        `${tr("ミス:")}${misses}`,
        bestBy[String(duration)] !== undefined ? `${tr("この秒数のベスト:")}${bestBy[String(duration)]}` : tr("この秒数のベスト:―"),
        `${tr("ベスト:")}${best}`,
      ]} />
      <div className="h-2 w-full max-w-xl overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
        <div className="h-full bg-sky-500 transition-all duration-100" style={{ width: `${(Math.max(timeLeft, 0) / (duration * 10)) * 100}%` }} />
      </div>
      <Panel>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1">{tr("制限時間")}
            <select className={SEL} value={duration} onChange={(e) => setDuration(Number(e.target.value))} disabled={playing}>
              <option value={15}>15{tr("秒")}</option><option value={30}>30{tr("秒")}</option><option value={60}>60{tr("秒")}</option>
            </select>
          </label>
          <label className="flex items-center gap-1">{tr("的の大きさ")}
            <select className={SEL} value={sizeMode} onChange={(e) => setSizeMode(e.target.value)} disabled={playing}>
              <option value="large">{tr("大きめ")}</option><option value="normal">{tr("ふつう")}</option><option value="small">{tr("小さめ")}</option>
            </select>
          </label>
          <label className="flex items-center gap-1 text-xs">
            <Switch checked={moving} onChange={(v) => setMoving(v)} disabled={playing} />
            {tr("的が動く")}
          </label>
          <SoundToggle on={sound} set={setSound} />
          {!playing && (<button className={BTN} onClick={start}>{finalScore !== null ? tr("もう一度") : tr("スタート")}</button>)}
          {playing && (<button className={BTN2} onClick={() => setPaused(!paused)}>{paused ? <I18nText jp={"再開"} /> : <I18nText jp={"一時停止"} />}</button>)}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{tr("的をタップして得点。5個ごとに現れる金の的は3点、5連続命中でボーナス+2点。外すと連続命中が途切れる。")}</p>
        {history.length > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">{tr("最近のスコア:")}{history.join(" / ")}</p>}
      </Panel>
      {finalScore !== null && !playing && (
        <div className="rounded-xl bg-emerald-900/60 px-4 py-3 ring-1 ring-emerald-400/40">
          <div className="text-base font-bold text-emerald-200">{<I18nText jp={"終了！"} />} {rating}</div>
          <div className="text-sm text-emerald-100/80">
            {tr("スコア")}{finalScore}{tr("点")} / {tr("命中")}{hits} / {tr("ミス")}{misses} / {tr("命中率")}{accuracy}% / {tr("最大連続")}{maxCombo}
            {finalScore >= best && finalScore > 0 ? tr("（ベスト更新！）") : ""}
          </div>
        </div>
      )}
      <div className="relative h-72 w-full max-w-xl touch-none overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800 ring-1 ring-slate-300 dark:ring-slate-700" onClick={missField}>
        {playing ? (
          <button
            onClick={hit}
            aria-label={tr("的")}
            className={`absolute rounded-full shadow-lg transition-transform hover:scale-105 ${isGold ? "bg-amber-400 ring-4 ring-amber-200/80" : "bg-red-500 ring-4 ring-red-300/70"}`}
            style={{ left: `${target.x}%`, top: `${target.y}%`, width: target.size, height: target.size }}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            {finalScore !== null ? tr("おつかれさま！もう一度遊ぶにはスタート") : tr("スタートを押すと的が現れる")}
          </div>
        )}
        {paused && (<div className="absolute inset-0 flex items-center justify-center bg-slate-100 dark:bg-slate-900/70 text-lg font-bold text-amber-200">{<I18nText jp={"一時停止中"} />}</div>)}
      </div>
      <StatsLine stats={stats} showBest={false} />
    </div>
  );
}

/* ---------------- タワースタック ---------------- */
const ST_W = 300;
const ST_H = 22;
type StBlock = { x: number; w: number };
export function StackerApp() {
  const [speedMode, setSpeedMode] = useLocal("webos.stacker.speed.v1", "normal");
  const [sound, setSound] = useLocal("webos.stacker.sound.v1", true);
  const [guide, setGuide] = useLocal("webos.stacker.guide.v1", true);
  const [bestBy, setBestBy] = useLocal<Record<string, number>>("webos.stacker.bestby.v1", {});
  const [recent, setRecent] = useLocal<number[]>("webos.stacker.recent.v1", []);
  const [blocks, setBlocks] = useState<StBlock[]>([]);
  const [pos, setPos] = useState(0);
  const [curW, setCurW] = useState(120);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [over, setOver] = useState(false);
  const [perfects, setPerfects] = useState(0);
  const [perfectStreak, setPerfectStreak] = useState(0);
  const [snapshots, setSnapshots] = useState<{ blocks: StBlock[]; w: number; perfects: number; streak: number }[]>([]);
  const { stats, recordScore } = useGameStats("stacker", "stacker-best");
  const best = stats.best ?? 0;
  const posRef = useRef(0);
  const dirRef = useRef(1);
  const speedRef = useRef(2.2);
  const widthRef = useRef(120);
  const baseSpeed = speedMode === "slow" ? 1.5 : speedMode === "fast" ? 3.1 : 2.2;
  const sfx = (f: number, d: number, ty: OscillatorType, g: number, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  useEffect(() => {
    if (!running || paused) return;
    const id = setInterval(() => {
      let p = posRef.current + dirRef.current * speedRef.current;
      const max = ST_W - widthRef.current;
      if (p >= max) { p = max; dirRef.current = -1; } else if (p <= 0) { p = 0; dirRef.current = 1; }
      posRef.current = p;
      setPos(p);
    }, 16);
    return () => clearInterval(id);
  }, [running, paused]);
  const start = () => {
    setBlocks([]); setOver(false); setPerfects(0); setPerfectStreak(0); setSnapshots([]);
    widthRef.current = 120; setCurW(120);
    posRef.current = 0; setPos(0);
    dirRef.current = 1;
    speedRef.current = baseSpeed;
    setPaused(false);
    setRunning(true);
  };
  const drop = () => {
    if (!running || over || paused) return;
    setSnapshots((s) => [...s.slice(-49), { blocks, w: widthRef.current, perfects, streak: perfectStreak }]);
    const below: StBlock = blocks.length ? blocks[blocks.length - 1] : { x: 0, w: ST_W };
    const offset = posRef.current - below.x;
    const isPerfect = blocks.length > 0 && Math.abs(offset) < 3;
    let left: number;
    let w: number;
    if (isPerfect) { left = below.x; w = below.w; } else {
      left = Math.max(posRef.current, below.x);
      const right = Math.min(posRef.current + widthRef.current, below.x + below.w);
      w = right - left;
    }
    if (w <= 0) {
      setRunning(false);
      setOver(true);
      recordScore(blocks.length);
      const key = speedMode;
      setBestBy((prev) => (prev[key] === undefined || blocks.length > prev[key] ? { ...prev, [key]: blocks.length } : prev));
      setRecent((h) => [blocks.length, ...h].slice(0, 5));
      sfx(220, 0.25, "sawtooth", 0.12);
      return;
    }
    const nb = [...blocks, { x: left, w }];
    setBlocks(nb);
    if (isPerfect) { setPerfects((p) => p + 1); setPerfectStreak((s) => s + 1); } else setPerfectStreak(0);
    widthRef.current = w;
    setCurW(w);
    posRef.current = 0;
    setPos(0);
    dirRef.current = 1;
    speedRef.current = Math.min(baseSpeed + 3.8, baseSpeed + nb.length * 0.22);
    sfx(isPerfect ? 1180 : 500 + nb.length * 30, 0.06, "sine", 0.1);
  };
  const undo = () => {
    if (!snapshots.length || over) return;
    const snap = snapshots[snapshots.length - 1];
    setSnapshots(snapshots.slice(0, -1));
    setBlocks(snap.blocks);
    widthRef.current = snap.w;
    setCurW(snap.w);
    setPerfects(snap.perfects);
    setPerfectStreak(snap.streak);
    posRef.current = 0; setPos(0); dirRef.current = 1;
    speedRef.current = Math.min(baseSpeed + 3.8, baseSpeed + snap.blocks.length * 0.22);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space") { e.preventDefault(); if (running) drop(); else start(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, blocks, paused, over]);
  const shift = Math.max(0, (blocks.length - 11) * ST_H);
  const belowNow: StBlock = blocks.length ? blocks[blocks.length - 1] : { x: 0, w: ST_W };
  const rating = blocks.length >= 20 ? tr("摩天楼ビルダー") : blocks.length >= 12 ? tr("熟練の大工") : blocks.length >= 6 ? tr("順調な積み上げ") : tr("土台づくり");
  return (
    <div className={ROOT}>
      <AppHeader title={tr("タワースタック")} />
      <ChipRow items={[
        `${tr("段数:")}${blocks.length}`,
        `${tr("幅:")}${Math.round(curW)}px`,
        `${tr("ピッタリ:")}${perfects}${tr("回")}`,
        `${tr("連続ピッタリ:")}${perfectStreak}`,
        `${tr("ベスト:")}${best}${tr("段")}`,
        bestBy[speedMode] !== undefined ? `${tr("この速度のベスト:")}${bestBy[speedMode]}${tr("段")}` : tr("この速度のベスト:―"),
      ]} />
      <Panel>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1">{tr("速度")}
            <select className={SEL} value={speedMode} onChange={(e) => setSpeedMode(e.target.value)} disabled={running}>
              <option value="slow">{tr("ゆっくり")}</option><option value="normal">{tr("ふつう")}</option><option value="fast">{tr("はやい")}</option>
            </select>
          </label>
          {!running && (<button className={BTN} onClick={start}>{over || blocks.length ? tr("リスタート") : tr("スタート")}</button>)}
          {running && (<button className={BTN} onClick={drop}>{tr("落とす")}</button>)}
          {running && (<button className={BTN2} onClick={() => setPaused(!paused)}>{paused ? <I18nText jp={"再開"} /> : <I18nText jp={"一時停止"} />}</button>)}
          <button className={BTN2} onClick={undo} disabled={!snapshots.length || over}>{<I18nText jp={"戻す"} />}</button>
          <SoundToggle on={sound} set={setSound} />
          <label className="flex items-center gap-1 text-xs">
            <Switch checked={guide} onChange={(v) => setGuide(v)} />
            {tr("ガイド線")}
          </label>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{tr("左右に動くブロックをタイミングよく落とそう。下の段と重なった部分だけ残る。ピッタリ重ねると幅が減らない。スペースキーでも落とせる。")}</p>
        {recent.length > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">{tr("最近のスコア:")}{recent.join(" / ")}</p>}
      </Panel>
      {over && (
        <div className="rounded-xl bg-red-900/60 px-4 py-3 ring-1 ring-red-400/40">
          <div className="text-base font-bold text-red-200">{<I18nText jp={"外れてしまった…"} />} {rating}</div>
          <div className="text-sm text-red-100/80">
            {tr("結果:")}{blocks.length}{tr("段")} / {tr("ピッタリ")}{perfects}{tr("回")}
            {blocks.length >= best && blocks.length > 0 ? tr("（ベストタイ！）") : ""}
          </div>
          <div className="mt-2">
            <button className={BTN} onClick={start}>{tr("もう一度")}</button>
          </div>
        </div>
      )}
      {!running && !over && blocks.length === 0 && (
        <p className="text-sm text-slate-500 dark:text-slate-400">{tr("スタートを押すとブロックが動き出す。画面タップでも落とせる。")}</p>
      )}
      <div
        className="relative mx-auto w-full overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800 ring-1 ring-slate-300 dark:ring-slate-700"
        style={{ maxWidth: ST_W, height: 300 }}
        onClick={drop}
      >
        <div className="absolute bottom-0 left-0 h-2 w-full bg-slate-600" />
        {guide && running && (
          <>
            <div className="absolute top-0 h-full border-l border-dashed border-white/25" style={{ left: belowNow.x }} />
            <div className="absolute top-0 h-full border-l border-dashed border-white/25" style={{ left: Math.min(ST_W - 1, belowNow.x + belowNow.w) }} />
          </>
        )}
        {blocks.map((b, i) => (
          <div key={i} className="absolute rounded-sm bg-sky-500 ring-1 ring-sky-300/60"
            style={{ left: b.x, width: b.w, height: ST_H - 2, bottom: 8 + i * ST_H - shift }} />
        ))}
        {running && (
          <div className="absolute rounded-sm bg-amber-400 ring-1 ring-amber-200"
            style={{ left: pos, width: curW, height: ST_H - 2, bottom: 8 + blocks.length * ST_H - shift }} />
        )}
        {paused && (<div className="absolute inset-0 flex items-center justify-center bg-slate-100 dark:bg-slate-900/70 text-lg font-bold text-amber-200">{<I18nText jp={"一時停止中"} />}</div>)}
      </div>
      <StatsLine stats={stats} showBest={false} />
    </div>
  );
}

/* ---------------- まちがい探し ---------------- */
const OO_EASY: [string, string][] = [
  ["🍎", "🍌"], ["🐱", "🐶"], ["🚗", "✈️"], ["⚽", "🏀"], ["🌞", "🌙"], ["🍓", "🍇"],
];
const OO_PAIRS: [string, string][] = [
  ["🍎", "🍏"], ["😀", "😁"], ["🍊", "🍋"], ["🌞", "🌝"], ["🐱", "😽"], ["🍇", "🫐"], ["⭐", "🌟"], ["🍓", "🍒"],
];
type OoRound = { base: string; odd: string; oddIdx: number };
function ooNewRound(diff: string, cells: number): OoRound {
  if (diff === "hard") {
    // 同じ絵文字だが1つだけ別バリアント（大きさで差を出すため odd は同じ文字＋︎印なし差は不可のため色違いペアを使う）
    const pool: [string, string][] = [["😀", "😃"], ["🍏", "🍎"], ["🌝", "🌞"], ["😽", "🐱"], ["🌟", "⭐"], ["🫐", "🍇"]];
    const [base, odd] = pool[Math.floor(Math.random() * pool.length)];
    return { base, odd, oddIdx: Math.floor(Math.random() * cells) };
  }
  const pool = diff === "easy" ? OO_EASY : OO_PAIRS;
  const [base, odd] = pool[Math.floor(Math.random() * pool.length)];
  return { base, odd, oddIdx: Math.floor(Math.random() * cells) };
}
export function OddOneApp() {
  const [grid, setGrid] = useLocal("webos.oddone.grid.v1", 25);
  const [oduration, setOduration] = useLocal("webos.oddone.duration.v1", 60);
  const [odiff, setOdiff] = useLocal("webos.oddone.diff.v1", "normal");
  const [sound, setSound] = useLocal("webos.oddone.sound.v1", true);
  const [bestBy, setBestBy] = useLocal<Record<string, number>>("webos.oddone.bestby.v1", {});
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [timeLeft, setTimeLeft] = useState(600);
  const [roundLeft, setRoundLeft] = useState(60);
  const [solved, setSolved] = useState(0);
  const [misses, setMisses] = useState(0);
  const [timeouts, setTimeouts] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [hintsLeft, setHintsLeft] = useState(3);
  const [hintRow, setHintRow] = useState<number | null>(null);
  const [round, setRound] = useState<OoRound>(() => ooNewRound("normal", 25));
  const [flash, setFlash] = useState("");
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const { stats, recordScore } = useGameStats("oddone", "oddone-best");
  const best = stats.best ?? 0;
  const cols = grid === 36 ? 6 : 5;
  const roundStartRef = useRef(0);
  const sfx = (f: number, d: number, ty: OscillatorType, g: number, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const nextRound = (solvedCount: number) => {
    setRound(ooNewRound(odiff, grid));
    setRoundLeft(Math.max(20, 60 - solvedCount * 3));
    setHintRow(null);
    roundStartRef.current = Date.now();
  };
  useEffect(() => {
    if (!playing || paused) return;
    const id = setInterval(() => { setTimeLeft((t) => t - 1); setRoundLeft((t) => t - 1); }, 100);
    return () => clearInterval(id);
  }, [playing, paused]);
  useEffect(() => {
    if (playing && timeLeft <= 0) {
      setPlaying(false);
      setFinalScore(solved);
      recordScore(solved);
      const key = `${grid}-${oduration}-${odiff}`;
      setBestBy((prev) => (prev[key] === undefined || solved > prev[key] ? { ...prev, [key]: solved } : prev));
      sfx(660, 0.2, "sine", 0.14);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, playing]);
  useEffect(() => {
    if (playing && !paused && roundLeft <= 0) {
      setFlash(tr("時間切れ！ペナルティ -3秒"));
      setTimeLeft((t) => t - 30);
      setTimeouts((x) => x + 1);
      setStreak(0);
      nextRound(solved);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundLeft, playing, paused]);
  const start = () => {
    setSolved(0); setMisses(0); setTimeouts(0); setStreak(0); setMaxStreak(0); setHintsLeft(3);
    setTimeLeft(oduration * 10);
    setFinalScore(null);
    setFlash("");
    nextRound(0);
    setPaused(false);
    setPlaying(true);
  };
  const useHint = () => {
    if (!playing || hintsLeft <= 0) return;
    setHintsLeft((h) => h - 1);
    setHintRow(Math.floor(round.oddIdx / cols));
    sfx(700, 0.06, "sine", 0.08);
  };
  const tapCell = (idx: number) => {
    if (!playing || paused) return;
    if (idx === round.oddIdx) {
      const ns = solved + 1;
      setSolved(ns);
      const fast = Date.now() - roundStartRef.current < 3000;
      if (fast) { setTimeLeft((t) => t + 10); setFlash(tr("正解！速かったので +1秒")); }
      else setFlash(tr("正解！"));
      const nst = streak + 1;
      setStreak(nst);
      setMaxStreak((m) => Math.max(m, nst));
      sfx(920, 0.07, "sine", 0.11);
      nextRound(ns);
    } else {
      setFlash(tr("ミス！ペナルティ -3秒"));
      setTimeLeft((t) => t - 30);
      setMisses((m) => m + 1);
      setStreak(0);
      sfx(240, 0.15, "sawtooth", 0.1);
    }
  };
  const attempts = solved + misses;
  const accuracy = attempts ? Math.round((solved / attempts) * 100) : 100;
  const cfgKey = `${grid}-${oduration}-${odiff}`;
  const rating = finalScore === null ? "" : finalScore >= 25 ? tr("鷹の目") : finalScore >= 15 ? tr("観察マスター") : finalScore >= 8 ? tr("まずまず") : tr("修行中");
  return (
    <div className={ROOT}>
      <AppHeader title={tr("まちがい探し")} />
      <ChipRow items={[
        `${tr("解いた数:")}${solved}`,
        `${tr("残り:")}${(Math.max(timeLeft, 0) / 10).toFixed(1)}${tr("秒")}`,
        `${tr("この問題:")}${(Math.max(roundLeft, 0) / 10).toFixed(1)}${tr("秒")}`,
        `${tr("正解率:")}${accuracy}%`,
        `${tr("連続正解:")}${streak}`,
        `${tr("ヒント残り:")}${hintsLeft}`,
        bestBy[cfgKey] !== undefined ? `${tr("この設定のベスト:")}${bestBy[cfgKey]}${tr("問")}` : tr("この設定のベスト:―"),
        `${tr("ベスト:")}${best}${tr("問")}`,
      ]} />
      <div className="h-2 w-full max-w-md overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
        <div className="h-full bg-emerald-500 transition-all duration-100" style={{ width: `${(Math.max(timeLeft, 0) / (oduration * 10)) * 100}%` }} />
      </div>
      <Panel>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1">{tr("マス数")}
            <select className={SEL} value={grid} onChange={(e) => setGrid(Number(e.target.value))} disabled={playing}>
              <option value={25}>5×5</option><option value={36}>6×6</option>
            </select>
          </label>
          <label className="flex items-center gap-1">{tr("制限時間")}
            <select className={SEL} value={oduration} onChange={(e) => setOduration(Number(e.target.value))} disabled={playing}>
              <option value={30}>30{tr("秒")}</option><option value={60}>60{tr("秒")}</option><option value={90}>90{tr("秒")}</option>
            </select>
          </label>
          <label className="flex items-center gap-1">{tr("難易度")}
            <select className={SEL} value={odiff} onChange={(e) => setOdiff(e.target.value)} disabled={playing}>
              <option value="easy">{tr("やさしい")}</option><option value="normal">{tr("ふつう")}</option><option value="hard">{tr("むずかしい")}</option>
            </select>
          </label>
          {!playing && (<button className={BTN} onClick={start}>{finalScore !== null ? tr("もう一度") : tr("スタート")}</button>)}
          {playing && (<button className={BTN2} onClick={() => setPaused(!paused)}>{paused ? <I18nText jp={"再開"} /> : <I18nText jp={"一時停止"} />}</button>)}
          {playing && (<button className={BTN2} onClick={useHint} disabled={hintsLeft <= 0}>{<I18nText jp={"ヒント"} />}</button>)}
          <SoundToggle on={sound} set={setSound} />
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{tr("1つだけ違う絵文字を見つけよう。ミスや時間切れで -3秒、3秒以内の正解で +1秒。ヒントは正解のある行を光らせる（3回まで）。")}</p>
      </Panel>
      {flash && playing && <p className="text-sm font-semibold text-amber-300">{flash}</p>}
      {finalScore !== null && !playing && (
        <div className="rounded-xl bg-emerald-900/60 px-4 py-3 ring-1 ring-emerald-400/40">
          <div className="text-base font-bold text-emerald-200">{<I18nText jp={"終了！"} />} {rating}</div>
          <div className="text-sm text-emerald-100/80">
            {finalScore}{tr("問")} / {tr("ミス")}{misses} / {tr("時間切れ")}{timeouts}{tr("回")} / {tr("正解率")}{accuracy}% / {tr("最大連続")}{maxStreak}
            {finalScore >= best && finalScore > 0 ? tr("（ベスト更新！）") : ""}
          </div>
        </div>
      )}
      <div className="grid w-full max-w-md gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
        {Array.from({ length: grid }, (_, i) => (
          <button
            key={`${round.oddIdx}-${round.base}-${i}`}
            onClick={() => tapCell(i)}
            disabled={!playing || paused}
            className={`flex aspect-square items-center justify-center rounded text-2xl transition disabled:opacity-70 ${
              hintRow !== null && Math.floor(i / cols) === hintRow ? "bg-amber-800/70 ring-1 ring-amber-300" : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-700"
            }`}
          >
            {paused ? "?" : i === round.oddIdx ? round.odd : round.base}
          </button>
        ))}
      </div>
      {!playing && finalScore === null && (
        <p className="text-sm text-slate-500 dark:text-slate-400">{tr("スタートを押すと問題が出る。ラウンドごとに制限時間が少しずつ短くなる。")}</p>
      )}
      <StatsLine stats={stats} showBest={false} />
    </div>
  );
}

/* ---------------- 数字記憶 ---------------- */
type NmPhase = "idle" | "show" | "input" | "over";
function nmGen(digits: number): string {
  let s = String(1 + Math.floor(Math.random() * 9));
  for (let i = 1; i < digits; i++) s += String(Math.floor(Math.random() * 10));
  return s;
}
export function NumberMemoryApp() {
  const [mode, setMode] = useLocal("webos.nummemory.mode.v1", "classic");
  const [startLv, setStartLv] = useLocal("webos.nummemory.startlv.v1", 1);
  const [speedMode, setSpeedMode] = useLocal("webos.nummemory.speed.v1", "normal");
  const [sound, setSound] = useLocal("webos.nummemory.sound.v1", true);
  const [practice, setPractice] = useLocal("webos.nummemory.practice.v1", false);
  const [chunk, setChunk] = useLocal("webos.nummemory.chunk.v1", true);
  const [bestBy, setBestBy] = useLocal<Record<string, number>>("webos.nummemory.bestby.v1", {});
  const [recent, setRecent] = useLocal<number[]>("webos.nummemory.recent.v1", []);
  const [phase, setPhase] = useState<NmPhase>("idle");
  const [level, setLevel] = useState(1);
  const [num, setNum] = useState("");
  const [answer, setAnswer] = useState("");
  const [lives, setLives] = useState(1);
  const [reshows, setReshows] = useState(1);
  const [clearedList, setClearedList] = useState<number[]>([]);
  const [showElapsed, setShowElapsed] = useState(0);
  const [lastWrong, setLastWrong] = useState("");
  const { stats, recordScore } = useGameStats("nummemory", "numbermemory-best");
  const best = stats.best ?? 0;
  const digits = level + 2;
  const speedFactor = speedMode === "slow" ? 1.5 : speedMode === "fast" ? 0.65 : 1;
  const showMs = Math.round((1200 + digits * 450) * speedFactor);
  const sfx = (f: number, d: number, ty: OscillatorType, g: number, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  useEffect(() => {
    if (phase !== "show") return;
    setShowElapsed(0);
    const id = setInterval(() => setShowElapsed((e) => e + 50), 50);
    const to = setTimeout(() => setPhase("input"), showMs);
    return () => { clearInterval(id); clearTimeout(to); };
  }, [phase, showMs, num]);
  const startLevel = (lv: number) => {
    setLevel(lv);
    setNum(nmGen(lv + 2));
    setAnswer("");
    setPhase("show");
  };
  const start = () => {
    setClearedList([]);
    setLives(mode === "lives" ? 3 : 1);
    setReshows(1);
    setLastWrong("");
    startLevel(startLv);
  };
  const finish = (cleared: number) => {
    if (!practice) {
      recordScore(cleared);
      setBestBy((prev) => (prev[mode] === undefined || cleared > prev[mode] ? { ...prev, [mode]: cleared } : prev));
      setRecent((h) => [cleared, ...h].slice(0, 5));
    }
    setPhase("over");
    sfx(220, 0.25, "sawtooth", 0.12);
  };
  const submit = () => {
    if (phase !== "input") return;
    if (answer.trim() === num) {
      sfx(880, 0.1, "sine", 0.12);
      sfx(1174, 0.12, "sine", 0.12, 0.1);
      setClearedList((c) => [...c, digits]);
      startLevel(level + 1);
    } else {
      setLastWrong(answer.trim());
      if (mode === "lives" && lives > 1) {
        setLives((l) => l - 1);
        sfx(330, 0.15, "sawtooth", 0.1);
        startLevel(level);
      } else {
        finish(Math.max(0, clearedList.length + startLv - 1));
      }
    }
  };
  const reshow = () => {
    if (phase !== "input" || reshows <= 0) return;
    setReshows((r) => r - 1);
    setPhase("show");
  };
  const chunked = (s: string): string => {
    if (!chunk) return s;
    const parts: string[] = [];
    for (let i = 0; i < s.length; i += s.length > 6 ? 4 : 3) parts.push(s.slice(i, i + (s.length > 6 ? 4 : 3)));
    return parts.join(" ");
  };
  const clearedCount = clearedList.length;
  const rating = clearedCount + startLv - 1 >= 10 ? tr("記憶の達人") : clearedCount + startLv - 1 >= 6 ? tr("抜群の記憶力") : clearedCount + startLv - 1 >= 3 ? tr("まずまず") : tr("修行中");
  return (
    <div className={ROOT}>
      <AppHeader title={tr("数字記憶")} />
      <ChipRow items={[
        `${tr("レベル:")}${level}（${digits}${tr("桁）")}`,
        `${tr("クリア:")}${clearedCount}${tr("レベル")}`,
        mode === "lives" ? `${tr("ライフ:")}${"❤".repeat(Math.max(0, lives))}` : tr("一発勝負"),
        `${tr("見直し残り:")}${reshows}`,
        bestBy[mode] !== undefined ? `${tr("このモードのベスト:")}${bestBy[mode]}` : tr("このモードのベスト:―"),
        `${tr("ベストレベル:")}${best}`,
        practice ? tr("練習モード（記録なし）") : tr("本番モード"),
      ]} />
      <Panel>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1">{tr("モード")}
            <select className={SEL} value={mode} onChange={(e) => setMode(e.target.value)} disabled={phase === "show" || phase === "input"}>
              <option value="classic">{tr("一発勝負")}</option><option value="lives">{tr("ライフ3つ")}</option>
            </select>
          </label>
          <label className="flex items-center gap-1">{tr("開始レベル")}
            <select className={SEL} value={startLv} onChange={(e) => setStartLv(Number(e.target.value))} disabled={phase === "show" || phase === "input"}>
              <option value={1}>1（3{tr("桁）")}</option><option value={3}>3（5{tr("桁）")}</option><option value={5}>5（7{tr("桁）")}</option>
            </select>
          </label>
          <label className="flex items-center gap-1">{tr("表示時間")}
            <select className={SEL} value={speedMode} onChange={(e) => setSpeedMode(e.target.value)}>
              <option value="slow">{tr("長め")}</option><option value="normal">{tr("ふつう")}</option><option value="fast">{tr("短め")}</option>
            </select>
          </label>
          <SoundToggle on={sound} set={setSound} />
          <label className="flex items-center gap-1 text-xs">
            <Switch checked={chunk} onChange={(v) => setChunk(v)} />
            {tr("3〜4桁ごとに区切る")}
          </label>
          <label className="flex items-center gap-1 text-xs">
            <Switch checked={practice} onChange={(v) => setPractice(v)} />
            {tr("練習モード")}
          </label>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{tr("表示された数字を覚えて、隠れたら入力。正解するたびに桁数が増えていく。")}</p>
        {recent.length > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">{tr("最近のスコア:")}{recent.join(" / ")}</p>}
      </Panel>
      {phase === "idle" && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-slate-500 dark:text-slate-400">{tr("レベル1は3桁から。何レベルまで進めるか挑戦しよう。")}</p>
          <button className={BTN} onClick={start}>{tr("スタート")}</button>
        </div>
      )}
      {phase === "show" && (
        <div className="flex flex-col items-center gap-3 rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-8">
          <div className="text-4xl font-bold tracking-[0.2em] text-white">{chunked(num)}</div>
          <div className="h-2 w-full max-w-xs overflow-hidden rounded bg-slate-700">
            <div className="h-full bg-sky-400 transition-all duration-100" style={{ width: `${Math.max(0, 100 - (showElapsed / showMs) * 100)}%` }} />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{tr("覚えて…（")}{(showMs / 1000).toFixed(1)}{tr("秒表示）")}</p>
        </div>
      )}
      {phase === "input" && (
        <form className="flex flex-col items-start gap-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <p className="text-sm">{tr("数字は隠れた。思い出して入力しよう。")}{lastWrong && mode === "lives" ? tr("（さっきの答え: {v}）", { "v": lastWrong }) : ""}</p>
          <div className="flex gap-2">
            <input className={IN} value={answer} onChange={(e) => setAnswer(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" autoFocus placeholder={tr("{digits}桁の数字", { "digits": digits })} />
            <button type="submit" className={BTN}>{tr("回答")}</button>
            <button type="button" className={BTN2} onClick={reshow} disabled={reshows <= 0}>{tr("もう一度見る")}</button>
          </div>
          <div className="grid max-w-[240px] grid-cols-3 gap-1.5">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
              <button type="button" key={d} className={BTN2} onClick={() => setAnswer((a) => (a.length < digits ? a + String(d) : a))}>{d}</button>
            ))}
            <button type="button" className={BTN2} onClick={() => setAnswer("")}>{tr("クリア")}</button>
            <button type="button" className={BTN2} onClick={() => setAnswer((a) => (a.length < digits ? a + "0" : a))}>0</button>
            <button type="button" className={BTN2} onClick={() => setAnswer((a) => a.slice(0, -1))}>⌫</button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{tr("入力済み:")}{answer.length} / {digits}{tr("桁")}</p>
        </form>
      )}
      {phase === "over" && (
        <div className="flex flex-col items-start gap-2">
          <div className="w-full rounded-xl bg-red-900/60 px-4 py-3 ring-1 ring-red-400/40">
            <div className="text-base font-bold text-red-200">{<I18nText jp={"ゲームオーバー"} />} {rating}</div>
            <div className="text-sm text-red-100/80">
              {tr("正解は「")}{num}{tr("」。到達レベル")}{level}{tr("（クリア")}{clearedCount} {tr("レベル）")}
              {clearedList.length > 0 && <span>　{tr("クリア桁数:")}{clearedList.join(" / ")}</span>}
            </div>
          </div>
          <button className={BTN} onClick={start}>{tr("もう一度")}</button>
        </div>
      )}
      <StatsLine stats={stats} showBest={false} />
    </div>
  );
}
