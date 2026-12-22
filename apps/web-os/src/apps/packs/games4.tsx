import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, CHIP, H, IN, ROOT, SEL, StatsLine, beep, seedGameStats, useGameStats, useLocal, AppHeader, Tabs, Switch } from "./shared";

import { t as tr } from "../../lib/i18n";
import "../i18n/pack-games4";
import { I18nText } from "../../components/I18nText";

/* B08 共通: パネル面とサウンド切替（新規設定キーは webos.<id>.<名前>.v1 形式） */
const PANEL = "rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3 ring-1 ring-slate-300 dark:ring-white/10";
function SoundToggle({ on, toggle }: { on: boolean; toggle: () => void }) {
  return <button className={BTN2} onClick={toggle}>{on ? <I18nText jp={"サウンド ON"} /> : <I18nText jp={"サウンド OFF"} />}</button>;
}

/* ================= 1. グリッド記憶 ================= */
function gmTitle(lv: number): string {
  if (lv >= 12) return tr("称号：記憶の達人");
  if (lv >= 9) return tr("称号：記憶マスター");
  if (lv >= 6) return tr("称号：記憶の使い手");
  if (lv >= 3) return tr("称号：見習いメモリー");
  return tr("称号：これから");
}
export function GridMemoryApp() {
  const [grid, setGrid] = useLocal("webos.gridmemory.grid.v1", 4);
  const [speed, setSpeed] = useLocal("webos.gridmemory.speed.v1", 550);
  const [sound, setSound] = useLocal("webos.gridmemory.sound.v1", true);
  const [livesMax, setLivesMax] = useLocal("webos.gridmemory.lives.v1", 1);
  const [history, setHistory] = useLocal<number[]>("webos.gridmemory.history.v1", []);
  const [level, setLevel] = useState(1);
  const [seq, setSeq] = useState<number[]>([]);
  const [flash, setFlash] = useState(-1);
  const [picked, setPicked] = useState<number[]>([]);
  const [phase, setPhase] = useState<"idle" | "showing" | "input" | "over">("idle");
  const [lives, setLives] = useState(1);
  const [hints, setHints] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [sessionBest, setSessionBest] = useState(0);
  const [msg, setMsg] = useState(tr("スタートを押すとマスが順に光ります。同じマスを順番どおりにタップしてください。"));
  const { stats, recordScore } = useGameStats("gridmemory", "webos.games4.gridmemory.best");
  const best = stats.best ?? 0;
  const timers = useRef<number[]>([]);
  const startAt = useRef(0);
  const cells = grid * grid;
  const snd = (f: number, d: number, ty: OscillatorType, g: number) => { if (sound) beep(f, d, ty, g); };
  useEffect(() => () => { timers.current.forEach((t) => window.clearTimeout(t)); }, []);
  useEffect(() => {
    if (phase !== "showing" && phase !== "input") return;
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - startAt.current) / 1000)), 500);
    return () => window.clearInterval(id);
  }, [phase]);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  const showSeq = (s: number[]) => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    setPhase("showing");
    setPicked([]);
    s.forEach((cell, i) => {
      later(() => { setFlash(cell); snd(300 + cell * 30, 0.18, "sine", 0.15); }, speed * (i + 1));
      later(() => setFlash(-1), speed * (i + 1) + Math.min(320, speed * 0.6));
    });
    later(() => { setPhase("input"); setMsg(tr("あなたの番！光った順にタップしてね")); }, speed * s.length + 450);
  };
  const startLevel = (lv: number, keepLives = false) => {
    const count = Math.min(cells, lv + 2);
    const cs = Array.from({ length: cells }, (_, i) => i).sort(() => Math.random() - 0.5).slice(0, count);
    setLevel(lv);
    setSeq(cs);
    if (!keepLives) { setLives(livesMax); setHints(3); startAt.current = Date.now(); setElapsed(0); }
    setMsg(tr("レベル {lv}：{count} マスが光ります。よく見て！", { "lv": lv, "count": count }));
    showSeq(cs);
  };
  const gameOver = (idx: number) => {
    snd(140, 0.35, "sawtooth", 0.18);
    recordScore(level - 1);
    setSessionBest((b) => Math.max(b, level - 1));
    setHistory((hst: number[]) => [level - 1, ...hst].slice(0, 5));
    setPhase("over");
    setMsg(tr("ゲームオーバー… レベル {level} でミス。正解は {num} 番目が {cell} 番のマスでした。", { "level": level, "num": idx + 1, "cell": seq[idx] + 1 }));
  };
  const tap = (cell: number) => {
    if (phase !== "input") return;
    const idx = picked.length;
    if (cell !== seq[idx]) {
      if (lives > 1) {
        setLives((l) => l - 1);
        snd(180, 0.25, "sawtooth", 0.15);
        setMsg(tr("ミス！残りライフ {lives}。落ち着いて続けよう", { "lives": lives - 1 }));
        return;
      }
      gameOver(idx);
      return;
    }
    snd(500 + cell * 20, 0.12, "sine", 0.15);
    const next = [...picked, cell];
    setPicked(next);
    setFlash(cell);
    later(() => setFlash(-1), 180);
    if (next.length === seq.length) {
      setMsg(tr("正解！レベル {nextLevel} へ進みます", { "nextLevel": level + 1 }));
      later(() => startLevel(level + 1, true), 800);
    }
  };
  const useHint = () => {
    if (phase !== "input" || hints <= 0) return;
    const target = seq[picked.length];
    if (target === undefined) return;
    setHints((h) => h - 1);
    setFlash(target);
    snd(1000, 0.2, "sine", 0.12);
    later(() => setFlash(-1), 450);
  };
  const undo = () => {
    if (phase !== "input" || !picked.length) return;
    setPicked((p) => p.slice(0, -1));
    setMsg(tr("1つ戻しました"));
  };
  const progress = seq.length ? Math.round((picked.length / seq.length) * 100) : 0;
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AppHeader title={tr("グリッド記憶")} />
        <SoundToggle on={sound} toggle={() => setSound((v: boolean) => !v)} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}>{tr("レベル")} {level}</span>
        <span className={CHIP}>{tr("ベスト")} {best}</span>
        <span className={CHIP}>{tr("ライフ")} {"❤️".repeat(lives) || "0"}</span>
        <span className={CHIP}>{tr("ヒント残り")} {hints}</span>
        <span className={CHIP}>{tr("経過")} {elapsed}{tr("秒")}</span>
        <span className={CHIP}>{gmTitle(Math.max(best, sessionBest))}</span>
      </div>
      <div className={PANEL}>
        <p className="text-sm text-slate-800 dark:text-slate-200">{msg}</p>
        <div className="mt-2 h-2 overflow-hidden rounded bg-slate-700">
          <div className="h-full bg-sky-500 transition-all" style={{ width: `${progress}%` }} />
        </div>
        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{tr("入力進捗")} {phase === "input" || phase === "over" ? `${picked.length}/${seq.length}` : "-"}</div>
      </div>
      <div className={`mx-auto grid w-full gap-2 ${grid === 3 ? "max-w-[280px]" : grid === 5 ? "max-w-[380px]" : "max-w-[340px]"}`} style={{ gridTemplateColumns: `repeat(${grid}, minmax(0,1fr))` }}>
        {Array.from({ length: cells }, (_, i) => (
          <button key={i} disabled={phase !== "input"} onClick={() => tap(i)}
            className={`rounded-lg transition ${grid === 5 ? "h-12" : "h-16"} ${flash === i ? "bg-amber-300 scale-105" : picked.includes(i) ? "bg-sky-600" : "bg-slate-700"} disabled:opacity-80`}>
            <span className="text-xs text-slate-600 dark:text-slate-300">{i + 1}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={() => startLevel(1)}>{phase === "over" || phase === "idle" ? tr("スタート") : tr("最初から")}</button>
        <button className={BTN2} disabled={phase !== "input"} onClick={() => showSeq(seq)}>{tr("もう一度見る")}</button>
        <button className={BTN2} disabled={phase !== "input" || hints <= 0} onClick={useHint}>{tr("ヒント")}</button>
        <button className={BTN2} disabled={phase !== "input" || !picked.length} onClick={undo}>{tr("1つ戻る")}</button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1">{tr("盤面")}
          <select className={SEL} value={grid} onChange={(e) => { setGrid(parseInt(e.target.value)); setPhase("idle"); setSeq([]); setPicked([]); }}>
            <option value={3}>3×3</option><option value={4}>4×4</option><option value={5}>5×5</option>
          </select></label>
        <label className="flex items-center gap-1">{tr("速度")}
          <select className={SEL} value={speed} onChange={(e) => setSpeed(parseInt(e.target.value))}>
            <option value={750}>{tr("ゆっくり")}</option><option value={550}>{tr("ふつう")}</option><option value={360}>{tr("速い")}</option>
          </select></label>
        <label className="flex items-center gap-1">{tr("ライフ")}
          <select className={SEL} value={livesMax} onChange={(e) => setLivesMax(parseInt(e.target.value))}>
            <option value={1}>1</option><option value={2}>2</option><option value={3}>3</option>
          </select></label>
      </div>
      {phase === "over" && <div className={`${PANEL} text-center`}><div className="text-lg text-rose-600 dark:text-rose-300">{tr("ゲームオーバー（到達レベル")}{level}）</div><div className="text-sm text-amber-600 dark:text-amber-300">{gmTitle(level - 1)}</div></div>}
      {history.length > 0 && <div className="text-xs text-slate-500 dark:text-slate-400">{tr("最近の到達レベル：")}{history.join(" / ")}</div>}
      <StatsLine stats={stats} showBest={false} />
    </div>
  );
}

/* ================= 2. 三目並べ ================= */
const TTT_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
function tttWinner(b: (string | null)[]): string | null {
  for (const [a, c, d] of TTT_LINES) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
  return null;
}
function tttWinLine(b: (string | null)[]): number[] {
  for (const line of TTT_LINES) { const [a, c, d] = line; if (b[a] && b[a] === b[c] && b[a] === b[d]) return line; }
  return [];
}
function tttCpuMove(b: (string | null)[]): number {
  const empty = b.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  if (!empty.length) return -1;
  for (const i of empty) { const t = [...b]; t[i] = "×"; if (tttWinner(t) === "×") return i; }
  for (const i of empty) { const t = [...b]; t[i] = "○"; if (tttWinner(t) === "○") return i; }
  if (b[4] === null) return 4;
  const corners = empty.filter((i) => [0, 2, 6, 8].includes(i));
  const pool = corners.length ? corners : empty;
  return pool[Math.floor(Math.random() * pool.length)];
}
function tttMinimax(b: (string | null)[], isMax: boolean): number {
  const w = tttWinner(b);
  if (w === "×") return 10;
  if (w === "○") return -10;
  if (b.every(Boolean)) return 0;
  let bestScore = isMax ? -Infinity : Infinity;
  b.forEach((v, i) => {
    if (v) return;
    const t = [...b]; t[i] = isMax ? "×" : "○";
    const s = tttMinimax(t, !isMax);
    bestScore = isMax ? Math.max(bestScore, s) : Math.min(bestScore, s);
  });
  return bestScore;
}
function tttBestMove(b: (string | null)[], mark: string): number {
  let bestI = -1; let bestScore = -Infinity;
  b.forEach((v, i) => {
    if (v) return;
    const t = [...b]; t[i] = mark;
    // tttMinimax は × 視点のスコア。○ の手番では次の手は ×（max）から評価し符号を反転する。
    const raw = tttWinner(t) === mark ? 100 : tttMinimax(t, mark === "○");
    const s = mark === "×" ? raw : -raw;
    if (s > bestScore) { bestScore = s; bestI = i; }
  });
  return bestI;
}
export function TicTacToeApp() {
  const [diff, setDiff] = useLocal("webos.tictactoe.diff.v1", "normal");
  const [mode, setMode] = useLocal("webos.tictactoe.mode.v1", "cpu");
  const [sound, setSound] = useLocal("webos.tictactoe.sound.v1", true);
  const [history, setHistory] = useLocal<string[]>("webos.tictactoe.history.v1", []);
  const [p2tally, setP2tally] = useLocal("webos.tictactoe.p2tally.v1", { o: 0, x: 0, d: 0 });
  const [board, setBoard] = useState<(string | null)[]>(Array(9).fill(null));
  const [playerFirst, setPlayerFirst] = useState(true);
  const [turn, setTurn] = useState<"○" | "×">("○");
  const [moves, setMoves] = useState<{ mark: string; idx: number }[]>([]);
  const [hintIdx, setHintIdx] = useState(-1);
  try {
    const legacy = JSON.parse(localStorage.getItem("webos.games4.ttt.stats") || "null") as { w: number; l: number; d: number } | null;
    if (legacy) seedGameStats("tictactoe", { wins: legacy.w || 0, losses: legacy.l || 0, draws: legacy.d || 0, plays: (legacy.w || 0) + (legacy.l || 0) + (legacy.d || 0) });
  } catch { /* no legacy stats */ }
  const { stats: gstats, recordResult } = useGameStats("tictactoe");
  const stats = { w: gstats.wins, l: gstats.losses, d: gstats.draws };
  const winner = tttWinner(board);
  const winLine = tttWinLine(board);
  const full = board.every(Boolean);
  const over = !!winner || full;
  const counted = useRef(false);
  const snd = (f: number, d: number, ty: OscillatorType, g: number) => { if (sound) beep(f, d, ty, g); };
  const streak = (() => { let s = 0; for (const r of history) { if (r === "win") s++; else break; } return s; })();

  useEffect(() => {
    if (over && !counted.current) {
      counted.current = true;
      if (mode === "cpu") {
        if (winner === "○") { recordResult("win"); setHistory((h: string[]) => ["win", ...h].slice(0, 10)); }
        else if (winner === "×") { recordResult("lose"); setHistory((h: string[]) => ["lose", ...h].slice(0, 10)); }
        else { recordResult("draw"); setHistory((h: string[]) => ["draw", ...h].slice(0, 10)); }
      } else {
        // 2人対戦は従来どこにも残らなかったため、○／×／引き分けの通算を永続化する
        setP2tally((t: { o: number; x: number; d: number }) => winner === "○" ? { ...t, o: t.o + 1 } : winner === "×" ? { ...t, x: t.x + 1 } : { ...t, d: t.d + 1 });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over, winner]);

  useEffect(() => {
    if (mode !== "cpu" || over || turn !== "×") return;
    const t = window.setTimeout(() => {
      let i = -1;
      const empty = board.map((v, j) => (v ? -1 : j)).filter((j) => j >= 0);
      if (diff === "easy") i = empty[Math.floor(Math.random() * empty.length)] ?? -1;
      else if (diff === "hard") i = tttBestMove(board, "×");
      else i = tttCpuMove(board);
      if (i >= 0) {
        setBoard((b) => b.map((v, j) => (j === i ? "×" : v)));
        setMoves((m) => [...m, { mark: "×", idx: i }]);
        setTurn("○");
        snd(300, 0.1, "square", 0.08);
      }
    }, 450);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, board, over, mode, diff]);

  const reset = (first = playerFirst) => {
    counted.current = false;
    setBoard(Array(9).fill(null));
    setMoves([]);
    setHintIdx(-1);
    setTurn(first ? "○" : "×");
  };
  const tap = (i: number) => {
    if (over || board[i]) return;
    if (mode === "cpu" && turn !== "○") return;
    snd(600, 0.1, "sine", 0.12);
    setHintIdx(-1);
    setBoard((b) => b.map((v, j) => (j === i ? turn : v)));
    setMoves((m) => [...m, { mark: turn, idx: i }]);
    setTurn(turn === "○" ? "×" : "○");
  };
  const undo = () => {
    if (!moves.length || over) return;
    const remove = mode === "cpu" ? (moves[moves.length - 1].mark === "×" ? 2 : 1) : 1;
    const nm = moves.slice(0, Math.max(0, moves.length - remove));
    const nb: (string | null)[] = Array(9).fill(null);
    nm.forEach((m) => { nb[m.idx] = m.mark; });
    setMoves(nm); setBoard(nb); setHintIdx(-1);
    const firstMark = playerFirst ? "○" : "×";
    setTurn(nm.length === 0 ? firstMark : nm[nm.length - 1].mark === "○" ? "×" : "○");
  };
  const showHint = () => {
    if (over) return;
    const mark = mode === "cpu" ? "○" : turn;
    setHintIdx(tttBestMove(board, mark));
  };
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AppHeader title={tr("三目並べ")} />
        <SoundToggle on={sound} toggle={() => setSound((v: boolean) => !v)} />
      </div>
      <p className="text-sm text-slate-500 dark:text-slate-400">{mode === "cpu" ? tr("あなたは ○、CPU は ×。3つ並べれば勝ちです。") : tr("2人対戦：○と×を交互に置きます。3つ並べれば勝ちです。")}</p>
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}>{tr("勝")} {stats.w}</span>
        <span className={CHIP}>{tr("負")} {stats.l}</span>
        <span className={CHIP}>{tr("分")} {stats.d}</span>
        <span className={CHIP}>{tr("連勝")} {streak}</span>
        <span className={CHIP}>{mode === "cpu" ? (diff === "hard" ? tr("難易度：強い") : diff === "easy" ? tr("難易度：弱い") : tr("難易度：ふつう")) : tr("2人対戦")}</span>
        {mode === "2p" && <span className={CHIP}>○ {p2tally.o}</span>}
        {mode === "2p" && <span className={CHIP}>× {p2tally.x}</span>}
        {mode === "2p" && <span className={CHIP}>{tr("引き分け")} {p2tally.d}</span>}
      </div>
      <div className={`${PANEL} text-center text-lg font-semibold`}>
        {winner === "○" ? <I18nText jp={"あなたの勝ち！"} /> : winner === "×" ? (mode === "cpu" ? tr("CPU の勝ち…") : tr("×の勝ち！")) : full ? tr("引き分け") : turn === "○" ? (mode === "cpu" ? tr("あなたの番です") : tr("○の番です")) : (mode === "cpu" ? tr("CPU が考え中…") : tr("×の番です"))}
      </div>
      <div className="mx-auto grid w-full max-w-[300px] grid-cols-3 gap-2">
        {board.map((v, i) => (
          <button key={i} disabled={over || !!v || (mode === "cpu" && turn !== "○")} onClick={() => tap(i)}
            className={`flex h-20 items-center justify-center rounded-lg text-4xl font-bold ${winLine.includes(i) ? "bg-emerald-600 ring-2 ring-emerald-300" : v === "○" ? "bg-sky-700" : v === "×" ? "bg-rose-800" : "bg-slate-700"} ${hintIdx === i ? "ring-2 ring-amber-300" : ""} disabled:opacity-90`}>
            {v ?? (hintIdx === i ? "?" : "")}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN} onClick={() => reset()}>{tr("リセット")}</button>
        <button className={BTN2} onClick={() => { const f = !playerFirst; setPlayerFirst(f); reset(f); }}>{tr("先手：")}{playerFirst ? tr("あなた") : "CPU"}{tr("（切替）")}</button>
        <button className={BTN2} disabled={!moves.length || over} onClick={undo}>{tr("待った")}</button>
        <button className={BTN2} disabled={over} onClick={showHint}>{tr("ヒント")}</button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1">{tr("モード")}
          <select className={SEL} value={mode} onChange={(e) => { setMode(e.target.value); reset(); }}>
            <option value="cpu">{tr("CPU対戦")}</option><option value="2p">{tr("2人対戦")}</option>
          </select></label>
        {mode === "cpu" && <label className="flex items-center gap-1">{tr("難易度")}
          <select className={SEL} value={diff} onChange={(e) => { setDiff(e.target.value); reset(); }}>
            <option value="easy">{tr("弱い")}</option><option value="normal">{tr("ふつう")}</option><option value="hard">{tr("強い")}</option>
          </select></label>}
      </div>
      {moves.length > 0 && <div className="text-xs text-slate-500 dark:text-slate-400">{tr("着手履歴：")}{moves.map((m) => `${m.mark}${m.idx + 1}`).join(" → ")}</div>}
      {history.length > 0 && <div className="text-xs text-slate-500 dark:text-slate-400">{tr("最近の結果：")}{history.map((r) => (r === "win" ? tr("勝ち") : r === "lose" ? tr("負け") : tr("引き分け"))).join(" / ")}</div>}
      <StatsLine stats={gstats} />
    </div>
  );
}

/* ================= 3. ドット＆ボックス ================= */
function dbBoxComplete(h: boolean[], v: boolean[], n: number, r: number, c: number): boolean {
  return h[r * n + c] && h[(r + 1) * n + c] && v[r * (n + 1) + c] && v[r * (n + 1) + c + 1];
}
function dbEdgesOfBox(n: number, r: number, c: number): { type: "h" | "v"; idx: number }[] {
  return [
    { type: "h", idx: r * n + c }, { type: "h", idx: (r + 1) * n + c },
    { type: "v", idx: r * (n + 1) + c }, { type: "v", idx: r * (n + 1) + c + 1 },
  ];
}
function dbCountAfter(h: boolean[], v: boolean[], owners: (string | null)[], n: number): number {
  let cnt = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!owners[r * n + c] && dbBoxComplete(h, v, n, r, c)) cnt++;
  return cnt;
}
export function DotsBoxesApp() {
  const [size, setSize] = useLocal("webos.dotsboxes.size.v1", 3);
  const [diff, setDiff] = useLocal("webos.dotsboxes.diff.v1", "normal");
  const [mode, setMode] = useLocal("webos.dotsboxes.mode.v1", "cpu");
  const [sound, setSound] = useLocal("webos.dotsboxes.sound.v1", true);
  const n = size;
  const [h, setH] = useState<boolean[]>(Array((n + 1) * n).fill(false));
  const [v, setV] = useState<boolean[]>(Array(n * (n + 1)).fill(false));
  const [owners, setOwners] = useState<(string | null)[]>(Array(n * n).fill(null));
  const [turn, setTurn] = useState<"P" | "C">("P");
  const [started, setStarted] = useState(false);
  const [stack, setStack] = useState<{ h: boolean[]; v: boolean[]; o: (string | null)[]; t: "P" | "C" }[]>([]);
  const [lastMove, setLastMove] = useState<{ type: "h" | "v"; idx: number } | null>(null);
  const [hintEdge, setHintEdge] = useState<{ type: "h" | "v"; idx: number } | null>(null);
  const total = h.filter(Boolean).length + v.filter(Boolean).length;
  const totalEdges = 2 * n * (n + 1);
  const over = total >= totalEdges;
  const pScore = owners.filter((o) => o === "P").length;
  const cScore = owners.filter((o) => o === "C").length;
  const remainingBoxes = n * n - pScore - cScore;
  // 残り箱を全部取っても逆転できない場合は勝ち確定（クリンチ）
  const clinch: "P" | "C" | null = started && !over
    ? pScore > cScore + remainingBoxes ? "P" : cScore > pScore + remainingBoxes ? "C" : null
    : null;
  const { stats, recordResult } = useGameStats("dotsboxes");
  const countedRef = useRef(false);
  const snd = (f: number, d: number, ty: OscillatorType, g: number) => { if (sound) beep(f, d, ty, g); };
  useEffect(() => {
    if (over && started && !countedRef.current) {
      countedRef.current = true;
      if (mode === "cpu") recordResult(pScore > cScore ? "win" : pScore < cScore ? "lose" : "draw");
    }
    if (!over) countedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  const applyMove = (type: "h" | "v", idx: number, who: "P" | "C", curH: boolean[], curV: boolean[], curOwners: (string | null)[], save = true) => {
    const nh = [...curH]; const nv = [...curV];
    if (type === "h") { if (nh[idx]) return; nh[idx] = true; } else { if (nv[idx]) return; nv[idx] = true; }
    if (save) setStack((s) => [...s.slice(-60), { h: curH, v: curV, o: curOwners, t: who }]);
    const no = [...curOwners];
    let gained = false;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const bi = r * n + c;
      if (!no[bi] && dbBoxComplete(nh, nv, n, r, c)) { no[bi] = who; gained = true; }
    }
    setH(nh); setV(nv); setOwners(no);
    setLastMove({ type, idx });
    setHintEdge(null);
    snd(gained ? 800 : 440, 0.12, "sine", 0.12);
    if (!gained) setTurn(who === "P" ? "C" : "P");
  };

  const cpuPick = (): { type: "h" | "v"; idx: number } | null => {
    const all: { type: "h" | "v"; idx: number }[] = [];
    h.forEach((used, i) => { if (!used) all.push({ type: "h", idx: i }); });
    v.forEach((used, i) => { if (!used) all.push({ type: "v", idx: i }); });
    if (!all.length) return null;
    if (diff === "easy") return all[Math.floor(Math.random() * all.length)];
    // completing move (hard: the one completing the most boxes)
    let bestComplete: { type: "h" | "v"; idx: number } | null = null; let bestCount = 0;
    for (const e of all) {
      const nh = [...h]; const nv = [...v];
      if (e.type === "h") nh[e.idx] = true; else nv[e.idx] = true;
      const cnt = dbCountAfter(nh, nv, owners, n);
      if (cnt > bestCount) { bestCount = cnt; bestComplete = e; }
    }
    if (bestComplete) return bestComplete;
    const safe = all.filter((e) => {
      const nh = [...h]; const nv = [...v];
      if (e.type === "h") nh[e.idx] = true; else nv[e.idx] = true;
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        if (owners[r * n + c]) continue;
        const cnt = dbEdgesOfBox(n, r, c).filter((be) => (be.type === "h" ? nh[be.idx] : nv[be.idx])).length;
        if (cnt === 3) return false;
      }
      return true;
    });
    if (safe.length) return safe[Math.floor(Math.random() * safe.length)];
    if (diff === "hard") {
      // give away the move that lets the opponent complete the fewest boxes
      let pick = all[0]; let minGive = Infinity;
      for (const e of all) {
        const nh = [...h]; const nv = [...v];
        if (e.type === "h") nh[e.idx] = true; else nv[e.idx] = true;
        let give = 0;
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
          if (owners[r * n + c]) continue;
          const cnt = dbEdgesOfBox(n, r, c).filter((be) => (be.type === "h" ? nh[be.idx] : nv[be.idx])).length;
          if (cnt === 3) give++;
        }
        if (give < minGive) { minGive = give; pick = e; }
      }
      return pick;
    }
    return all[Math.floor(Math.random() * all.length)];
  };

  useEffect(() => {
    if (!started || over || mode !== "cpu" || turn !== "C") return;
    const t = window.setTimeout(() => {
      const choice = cpuPick();
      if (choice) applyMove(choice.type, choice.idx, "C", h, v, owners, false);
    }, 550);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, h, v, owners, started, over, mode, diff]);

  const reset = (nn = n) => {
    setH(Array((nn + 1) * nn).fill(false)); setV(Array(nn * (nn + 1)).fill(false)); setOwners(Array(nn * nn).fill(null)); setTurn("P"); setStarted(true); setStack([]); setLastMove(null); setHintEdge(null);
  };
  const undo = () => {
    if (!stack.length) return;
    // CPUモードでは自分の手番まで（最大2手）巻き戻す
    let s = [...stack];
    let snap = s[s.length - 1];
    if (mode === "cpu") {
      while (s.length && snap.t !== "P") { s = s.slice(0, -1); if (s.length) snap = s[s.length - 1]; else break; }
    }
    if (!snap) return;
    setH(snap.h); setV(snap.v); setOwners(snap.o); setTurn(snap.t);
    setStack(s.slice(0, -1));
    setLastMove(null); setHintEdge(null);
  };
  const showHint = () => {
    if (!started || over) return;
    const keepDiff = diff;
    void keepDiff;
    // 完成できる辺 → 安全な辺の順で提案（CPUふつう相当）
    const all: { type: "h" | "v"; idx: number }[] = [];
    h.forEach((used, i) => { if (!used) all.push({ type: "h", idx: i }); });
    v.forEach((used, i) => { if (!used) all.push({ type: "v", idx: i }); });
    for (const e of all) {
      const nh = [...h]; const nv = [...v];
      if (e.type === "h") nh[e.idx] = true; else nv[e.idx] = true;
      if (dbCountAfter(nh, nv, owners, n) > 0) { setHintEdge(e); return; }
    }
    const safe = all.find((e) => {
      const nh = [...h]; const nv = [...v];
      if (e.type === "h") nh[e.idx] = true; else nv[e.idx] = true;
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        if (owners[r * n + c]) continue;
        const cnt = dbEdgesOfBox(n, r, c).filter((be) => (be.type === "h" ? nh[be.idx] : nv[be.idx])).length;
        if (cnt === 3) return false;
      }
      return true;
    });
    setHintEdge(safe ?? all[0] ?? null);
  };
  const edgeBtn = (type: "h" | "v", idx: number) => {
    const used = type === "h" ? h[idx] : v[idx];
    const isLast = lastMove?.type === type && lastMove?.idx === idx;
    const isHint = hintEdge?.type === type && hintEdge?.idx === idx;
    const horiz = type === "h";
    const lenCls = n === 4 ? "w-12" : "w-16";
    const hgtCls = n === 4 ? "h-12" : "h-16";
    const clickable = started && !over && !used && (mode === "2p" || turn === "P");
    return (
      <button key={`${type}${idx}`} disabled={!clickable}
        onClick={() => applyMove(type, idx, turn, h, v, owners)}
        className={`group relative ${horiz ? `h-4 ${lenCls}` : `${hgtCls} w-4`} disabled:opacity-90`}>
        {horiz ? (
          <span className="absolute left-0 right-0 top-1/2 flex h-9 -translate-y-1/2 items-center">
            <span className={`h-4 w-full rounded ${used ? (isLast ? "bg-emerald-300" : "bg-amber-300") : isHint ? "bg-amber-400" : "bg-slate-600 group-hover:bg-sky-500"}`} />
          </span>
        ) : (
          <span className="absolute bottom-0 left-1/2 top-0 flex w-9 -translate-x-1/2 justify-center">
            <span className={`h-full w-4 rounded ${used ? (isLast ? "bg-emerald-300" : "bg-amber-300") : isHint ? "bg-amber-400" : "bg-slate-600 group-hover:bg-sky-500"}`} />
          </span>
        )}
      </button>
    );
  };
  const boxCls = n === 4 ? "h-12 w-12" : "h-16 w-16";
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AppHeader title={tr("ドット＆ボックス")} />
        <SoundToggle on={sound} toggle={() => setSound((x: boolean) => !x)} />
      </div>
      <p className="text-sm text-slate-500 dark:text-slate-400">{tr("辺をタップして線を引き、箱を完成させた人がその箱を獲得＋もう一度引けます。箱を取り合います。")}</p>
      {!started && <p className="text-amber-300 text-sm">{tr("まず「ゲーム開始」を押してください。")}</p>}
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}>{tr("あなた")} {pScore} {tr("箱")}</span>
        <span className={CHIP}>{mode === "cpu" ? "CPU" : tr("相手")} {cScore} {tr("箱")}</span>
        <span className={CHIP}>{tr("線")} {total}/{totalEdges}</span>
        <span className={CHIP}>{tr("残り箱")} {remainingBoxes}</span>
        {clinch === "P" && <span className={CHIP}>{tr("🏆 あなたの勝ち確定！")}</span>}
        {clinch === "C" && <span className={CHIP}>{mode === "cpu" ? tr("CPU の勝ち確定…") : tr("🏆 ×の勝ち確定")}</span>}
        <span className={CHIP}>{over ? (pScore > cScore ? tr("あなたの勝ち！") : pScore < cScore ? tr("CPU の勝ち…") : tr("引き分け")) : started ? (turn === "P" ? tr("あなたの番") : mode === "cpu" ? tr("CPU の番…") : tr("相手の番")) : tr("未開始")}</span>
      </div>
      <div className="h-2 overflow-hidden rounded bg-slate-700"><div className="h-full bg-amber-400 transition-all" style={{ width: `${totalEdges ? (total / totalEdges) * 100 : 0}%` }} /></div>
      <div className="tap-dense mx-auto flex flex-col items-center gap-0">
        {Array.from({ length: n + 1 }, (_, r) => (
          <div key={r} className="flex flex-col items-center">
            <div className="flex items-center gap-0">
              {Array.from({ length: n }, (_, c) => (
                <div key={c} className="flex items-center">
                  <span className="h-4 w-4 rounded-full bg-slate-200" />
                  {edgeBtn("h", r * n + c)}
                </div>
              ))}
              <span className="h-4 w-4 rounded-full bg-slate-200" />
            </div>
            {r < n && (
              <div className="flex items-center">
                {Array.from({ length: n }, (_, c) => (
                  <div key={c} className="flex items-center">
                    {edgeBtn("v", r * (n + 1) + c)}
                    <span className={`flex ${boxCls} items-center justify-center text-lg font-bold ${owners[r * n + c] === "P" ? "bg-sky-700" : owners[r * n + c] === "C" ? "bg-rose-800" : "bg-slate-100 dark:bg-slate-800"}`}>
                      {owners[r * n + c] === "P" ? "○" : owners[r * n + c] === "C" ? "×" : ""}
                    </span>
                  </div>
                ))}
                {edgeBtn("v", r * (n + 1) + n)}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={() => reset()}>{started ? tr("リセット") : tr("ゲーム開始")}</button>
        <button className={BTN2} disabled={!stack.length} onClick={undo}>{tr("待った")}</button>
        <button className={BTN2} disabled={!started || over} onClick={showHint}>{tr("ヒント")}</button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1">{tr("盤面")}
          <select className={SEL} value={size} onChange={(e) => { const nn = parseInt(e.target.value); setSize(nn); setStarted(false); setH(Array((nn + 1) * nn).fill(false)); setV(Array(nn * (nn + 1)).fill(false)); setOwners(Array(nn * nn).fill(null)); setStack([]); }}>
            <option value={2}>2×2</option><option value={3}>3×3</option><option value={4}>4×4</option>
          </select></label>
        <label className="flex items-center gap-1">{tr("モード")}
          <select className={SEL} value={mode} onChange={(e) => { setMode(e.target.value); reset(); }}>
            <option value="cpu">{tr("CPU対戦")}</option><option value="2p">{tr("2人対戦")}</option>
          </select></label>
        {mode === "cpu" && <label className="flex items-center gap-1">{tr("難易度")}
          <select className={SEL} value={diff} onChange={(e) => setDiff(e.target.value)}>
            <option value="easy">{tr("弱い")}</option><option value="normal">{tr("ふつう")}</option><option value="hard">{tr("強い")}</option>
          </select></label>}
      </div>
      <StatsLine stats={stats} />
    </div>
  );
}

/* ================= 4. ウォー ================= */
type WarCard = { rank: number; suit: string };
function warDeck(): WarCard[] {
  const suits = ["spade", "heart", "diamond", "club"];
  const d: WarCard[] = [];
  for (const s of suits) for (let r = 2; r <= 14; r++) d.push({ rank: r, suit: s });
  return d.sort(() => Math.random() - 0.5);
}
function rankLabel(r: number): string { return r === 14 ? "A" : r === 13 ? "K" : r === 12 ? "Q" : r === 11 ? "J" : String(r); }
function warResolve(p0: WarCard[], c0: WarCard[]): { p: WarCard[]; c: WarCard[]; pm: WarCard | null; cm: WarCard | null; outcome: "P" | "C" | "none"; wars: number; potSize: number } {
  const p = [...p0]; const c = [...c0]; const pot: WarCard[] = [];
  let pm: WarCard | undefined; let cm: WarCard | undefined;
  let outcome: "P" | "C" | "none" = "none"; let wars = 0;
  for (let round = 0; round < 30; round++) {
    pm = p.shift(); cm = c.shift();
    if (!pm || !cm) break;
    pot.push(pm, cm);
    if (pm.rank > cm.rank) { p.push(...pot.sort(() => Math.random() - 0.5)); outcome = "P"; break; }
    if (cm.rank > pm.rank) { c.push(...pot.sort(() => Math.random() - 0.5)); outcome = "C"; break; }
    wars++;
    const pd = p.shift(); const cd = c.shift();
    if (pd) pot.push(pd);
    if (cd) pot.push(cd);
    if (!p.length || !c.length) break;
  }
  return { p, c, pm: pm ?? null, cm: cm ?? null, outcome, wars, potSize: pot.length };
}
export function WarApp() {
  const [speed, setSpeed] = useLocal("webos.war.speed.v1", 700);
  const [sound, setSound] = useLocal("webos.war.sound.v1", true);
  const [predictStats, setPredictStats] = useLocal("webos.war.predict.v1", { hit: 0, total: 0 });
  const [bestStreak, setBestStreak] = useLocal("webos.war.beststreak.v1", 0);
  const [init] = useState(() => warDeck());
  const [player, setPlayer] = useState<WarCard[]>(init.slice(0, 26));
  const [cpu, setCpu] = useState<WarCard[]>(init.slice(26));
  const [field, setField] = useState<{ p: WarCard | null; c: WarCard | null }>({ p: null, c: null });
  const [msg, setMsg] = useState(tr("「カードを出す」で対決！数字が大きい方が場のカードを全部取ります。同数は戦争（追加でめくります）。"));
  const [auto, setAuto] = useState(false);
  const [resigned, setResigned] = useState(false);
  const [predict, setPredict] = useState<"P" | "C" | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [warCount, setWarCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [rounds, setRounds] = useState(0);
  try {
    const legacy = JSON.parse(localStorage.getItem("webos.games4.war.stats") || "null") as { w: number; l: number } | null;
    if (legacy) seedGameStats("war", { wins: legacy.w || 0, losses: legacy.l || 0, plays: (legacy.w || 0) + (legacy.l || 0) });
  } catch { /* no legacy stats */ }
  const { stats: gstats, recordResult } = useGameStats("war");
  const stats = { w: gstats.wins, l: gstats.losses };
  const counted = useRef(false);
  const over = resigned || player.length === 0 || cpu.length === 0;
  const winnerText = resigned ? tr("降参しました…") : player.length === 0 && cpu.length === 0 ? tr("引き分け") : cpu.length === 0 ? tr("あなたの勝ち！") : player.length === 0 ? tr("CPU の勝ち…") : "";
  const snd = (f: number, d: number, ty: OscillatorType, g: number) => { if (sound) beep(f, d, ty, g); };

  const battleRef = useRef<() => void>(() => {});
  const applyResult = (r: ReturnType<typeof warResolve>, myPredict: "P" | "C" | null) => {
    setField({ p: r.pm, c: r.cm });
    setPlayer(r.p); setCpu(r.c);
    setWarCount((w) => w + r.wars);
    setRounds((x) => x + 1);
    let text = tr("対決！");
    if (r.outcome === "P" && r.pm) { text = tr("あなたの {label} が勝利！{pot} 枚ゲット", { "label": rankLabel(r.pm.rank), "pot": r.potSize }); snd(700, 0.15, "sine", 0.14); const ns = streak > 0 ? streak + 1 : 1; setStreak(ns); setBestStreak((b: number) => Math.max(b, ns)); }
    else if (r.outcome === "C" && r.cm) { text = tr("CPU の {label} が勝利…{pot} 枚取られた", { "label": rankLabel(r.cm.rank), "pot": r.potSize }); snd(220, 0.2, "sine", 0.12); setStreak((s) => (s < 0 ? s - 1 : -1)); }
    else if (r.wars > 0) text = tr("同数！戦争です…");
    if (myPredict && r.outcome !== "none") {
      const hit = (myPredict === "P" && r.outcome === "P") || (myPredict === "C" && r.outcome === "C");
      setPredictStats((ps: { hit: number; total: number }) => ({ hit: ps.hit + (hit ? 1 : 0), total: ps.total + 1 }));
      text += hit ? tr("（予想的中！）") : tr("（予想はずれ）");
      setPredict(null);
    }
    setMsg(text);
    setLog((l) => [text, ...l].slice(0, 6));
  };
  const battle = () => {
    if (over) return;
    applyResult(warResolve(player, cpu), predict);
  };
  battleRef.current = battle;
  const battle10 = () => {
    if (over) return;
    let p = player; let c = cpu; let last: ReturnType<typeof warResolve> | null = null; let wTotal = 0; let wins = 0; let played = 0;
    // まとめ対決でも単発と同じく連勝／ベスト連勝へ反映する（従来は rounds が常に+10で連勝も未反映だった）
    let ns = streak;
    for (let i = 0; i < 10; i++) {
      if (!p.length || !c.length) break;
      last = warResolve(p, c); p = last.p; c = last.c; wTotal += last.wars; played++;
      if (last.outcome === "P") { wins++; ns = ns > 0 ? ns + 1 : 1; }
      else if (last.outcome === "C") { ns = ns < 0 ? ns - 1 : -1; }
    }
    if (!last) return;
    setField({ p: last.pm, c: last.cm }); setPlayer(p); setCpu(c);
    setStreak(ns);
    if (ns > 0) setBestStreak((b: number) => Math.max(b, ns));
    setWarCount((w) => w + wTotal); setRounds((x) => x + played);
    const text = tr("10回対決：あなた {wins} 勝、戦争 {wars} 回", { "wins": wins, "wars": wTotal });
    setMsg(text); setLog((l) => [text, ...l].slice(0, 6));
    snd(600, 0.15, "sine", 0.12);
  };

  useEffect(() => {
    if (over && !counted.current) {
      counted.current = true;
      if (resigned) recordResult("lose");
      else if (cpu.length === 0 && player.length > 0) recordResult("win");
      else if (player.length === 0 && cpu.length > 0) recordResult("lose");
      else if (player.length === 0 && cpu.length === 0) recordResult("draw");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  useEffect(() => {
    if (!auto || over) return;
    const id = window.setInterval(() => battleRef.current(), speed);
    return () => window.clearInterval(id);
  }, [auto, over, speed]);

  const reset = () => {
    const d = warDeck();
    counted.current = false;
    setPlayer(d.slice(0, 26)); setCpu(d.slice(26)); setField({ p: null, c: null }); setAuto(false);
    setResigned(false); setLog([]); setWarCount(0); setStreak(0); setRounds(0); setPredict(null);
    setMsg(tr("シャッフルしました。「カードを出す」で対決！"));
  };
  const cardView = (card: WarCard | null, label: string, red: boolean) => (
    <div className="flex flex-col items-center gap-1">
      <span className="text-xs text-slate-500 dark:text-slate-400">{label}</span>
      <div className={`flex h-24 w-16 items-center justify-center rounded-lg text-2xl font-bold ${card ? "bg-slate-100 text-slate-900" : "bg-slate-700 text-slate-500"} ${card && red ? "ring-2 ring-rose-400" : ""}`}>
        {card ? <>{rankLabel(card.rank)}<NamedIcon name={card.suit} size={20} /></> : "?"}
      </div>
    </div>
  );
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AppHeader title={tr("ウォー（カード戦争）")} />
        <SoundToggle on={sound} toggle={() => setSound((v: boolean) => !v)} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}>{tr("対決")} {rounds} {tr("回")}</span>
        <span className={CHIP}>{tr("戦争")} {warCount} {tr("回")}</span>
        <span className={CHIP}>{streak > 0 ? tr("連勝中") : streak < 0 ? tr("連敗中") : tr("連勝")} {Math.abs(streak)}</span>
        <span className={CHIP}>{tr("ベスト")} {bestStreak}</span>
        <span className={CHIP}>{tr("予想的中")} {predictStats.total ? `${predictStats.hit}/${predictStats.total}` : "-"}</span>
      </div>
      <div>
        <div className="mb-1 flex justify-between text-xs text-slate-500 dark:text-slate-400"><span>{tr("あなたの山札")} {player.length}</span><span>CPU {cpu.length}</span></div>
        <div className="flex h-3 overflow-hidden rounded bg-rose-900"><div className="h-full bg-sky-500 transition-all" style={{ width: `${(player.length / 52) * 100}%` }} /></div>
      </div>
      <div className={PANEL}>
        <p className="text-sm text-slate-800 dark:text-slate-200">{msg}</p>
        <div className="mt-3 flex items-center justify-center gap-6">
          {cardView(field.p, tr("あなた（山札 {n} 枚）", { "n": player.length }), false)}
          <span className="text-xl font-bold">VS</span>
          {cardView(field.c, tr("CPU（山札 {n} 枚）", { "n": cpu.length }), true)}
        </div>
      </div>
      {over && <div className={`${PANEL} text-center`}><div className="text-xl text-amber-600 dark:text-amber-300">{winnerText}</div><div className="text-sm text-slate-600 dark:text-slate-300">{tr("（通算")}{stats.w} {tr("勝")}{stats.l} {tr("敗）")}</div><button className={`${BTN} mt-2`} onClick={reset}>{tr("最初から")}</button></div>}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-600 dark:text-slate-300">{tr("次の勝者を予想：")}</span>
        <button className={predict === "P" ? BTN : BTN2} disabled={over} onClick={() => setPredict("P")}>{tr("あなた")}</button>
        <button className={predict === "C" ? BTN : BTN2} disabled={over} onClick={() => setPredict("C")}>CPU</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} disabled={over} onClick={battle}>{tr("カードを出す")}</button>
        <button className={BTN2} disabled={over} onClick={battle10}>{tr("10回まとめて対決")}</button>
        <button className={auto ? BTN : BTN2} disabled={over} onClick={() => setAuto((a) => !a)}>{tr("自動：")}{auto ? "ON" : "OFF"}</button>
        <button className={BTN2} onClick={reset}>{tr("最初から")}</button>
        {!over && rounds > 0 && <button className={BTN2} onClick={() => { setResigned(true); setAuto(false); }}>{tr("降参する")}</button>}
      </div>
      <label className="flex items-center gap-2 text-sm">{tr("自動の速さ")}
        <select className={SEL} value={speed} onChange={(e) => setSpeed(parseInt(e.target.value))}>
          <option value={1200}>{tr("ゆっくり")}</option><option value={700}>{tr("ふつう")}</option><option value={350}>{tr("速い")}</option>
        </select></label>
      {log.length > 0 && <div className={`${PANEL} text-xs text-slate-600 dark:text-slate-300`}><div className="mb-1 font-semibold text-slate-800 dark:text-slate-200">{tr("対戦ログ")}</div>{log.map((l, i) => <div key={i}>・{l}</div>)}</div>}
      <StatsLine stats={gstats} />
    </div>
  );
}

/* ================= 5. バカラ ================= */
function bacCard(): { label: string; val: number } {
  const r = Math.floor(Math.random() * 13) + 1;
  const label = r === 1 ? "A" : r === 11 ? "J" : r === 12 ? "Q" : r === 13 ? "K" : String(r);
  return { label, val: r >= 10 ? 0 : r };
}
function bacVal(hand: { val: number }[]): number { return hand.reduce((s, c) => s + c.val, 0) % 10; }
/* 公式タブローで1ゲーム分を生成（旧実装はバンカーの3枚目条件が簡略化され誤っていた） */
function bacPlay(): { p: { label: string; val: number }[]; b: { label: string; val: number }[]; pv: number; bv: number; result: "player" | "banker" | "tie" } {
  const p = [bacCard(), bacCard()]; const b = [bacCard(), bacCard()];
  let pv = bacVal(p); let bv = bacVal(b);
  const natural = pv >= 8 || bv >= 8;
  if (!natural) {
    let pThird = -1;
    if (pv <= 5) { const c = bacCard(); p.push(c); pThird = c.val; pv = bacVal(p); }
    if (pThird === -1) {
      if (bv <= 5) { b.push(bacCard()); }
    } else if (bv <= 2 || (bv === 3 && pThird !== 8) || (bv === 4 && pThird >= 2 && pThird <= 7) || (bv === 5 && pThird >= 4 && pThird <= 7) || (bv === 6 && (pThird === 6 || pThird === 7))) {
      b.push(bacCard());
    }
    bv = bacVal(b);
  }
  return { p, b, pv, bv, result: pv > bv ? "player" : bv > pv ? "banker" : "tie" };
}
export function BaccaratApp() {
  const [credit, setCredit] = useLocal("webos.games4.baccarat.credit", 1000);
  const [dealLog, setDealLog] = useLocal<string[]>("webos.baccarat.log.v1", []);
  const [sound, setSound] = useLocal("webos.baccarat.sound.v1", true);
  const [peak, setPeak] = useLocal("webos.baccarat.peak.v1", 1000);
  const { stats, recordResult } = useGameStats("baccarat");
  const [betType, setBetType] = useState<"player" | "banker" | "tie">("player");
  const [bet, setBet] = useState(50);
  const [ph, setPh] = useState<{ label: string; val: number }[]>([]);
  const [bh, setBh] = useState<{ label: string; val: number }[]>([]);
  const [road, setRoad] = useState<("P" | "B" | "T")[]>([]);
  const [net, setNet] = useState(0);
  const [wagered, setWagered] = useState(0);
  const [autoLeft, setAutoLeft] = useState(0);
  const [msg, setMsg] = useState(tr("賭け先と金額を選んで「配る」を押してください。9に近い方が勝ちです。"));
  const snd = (f: number, d: number, ty: OscillatorType, g: number) => { if (sound) beep(f, d, ty, g); };
  useEffect(() => { if (credit > peak) setPeak(credit); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [credit]);
  const dealRef = useRef<() => void>(() => {});
  const deal = () => {
    if (credit < bet) { setMsg(tr("クレジットが足りません。賭け金を下げてください。")); setAutoLeft(0); return; }
    const g = bacPlay();
    setPh(g.p); setBh(g.b);
    let delta = -bet;
    if (g.result === betType) delta = betType === "tie" ? bet * 8 : betType === "banker" ? Math.floor(bet * 0.95) : bet;
    else if (g.result === "tie") delta = 0;
    setCredit((cr: number) => cr + delta);
    setNet((x) => x + delta);
    setWagered((x) => x + bet);
    setRoad((r) => [...r, g.result === "player" ? "P" : g.result === "banker" ? "B" : "T"].slice(-24) as ("P" | "B" | "T")[]);
    const betLabel = betType === "player" ? tr("プレイヤー賭け") : betType === "banker" ? tr("バンカー賭け") : tr("引き分け賭け");
    setDealLog((l: string[]) => [tr("プレイヤー {pv} vs バンカー {bv} → {result}／{betLabel} {delta}", { "pv": g.pv, "bv": g.bv, "result": g.result === "tie" ? tr("引き分け") : g.result === "player" ? tr("プレイヤー勝ち") : tr("バンカー勝ち"), "betLabel": betLabel, "delta": delta > 0 ? `+${delta}` : `${delta}` }), ...l].slice(0, 6));
    recordResult(delta > 0 ? "win" : delta < 0 ? "lose" : "draw");
    snd(delta > 0 ? 880 : delta < 0 ? 200 : 440, 0.2, "sine", 0.15);
    setMsg(tr("プレイヤー {pv} vs バンカー {bv} → {resultText}。{deltaText}", { pv: g.pv, bv: g.bv, resultText: g.result === "tie" ? tr("引き分け") : g.result === "player" ? tr("プレイヤー勝ち") : tr("バンカー勝ち"), deltaText: delta > 0 ? tr("+{delta} クレジット！", { delta }) : delta < 0 ? tr("{delta} クレジット…", { delta }) : tr("賭け金は戻ります") }));
  };
  dealRef.current = deal;
  useEffect(() => {
    if (autoLeft <= 0) return;
    const id = window.setTimeout(() => { dealRef.current(); setAutoLeft((x) => x - 1); }, 1300);
    return () => window.clearTimeout(id);
  }, [autoLeft]);
  const counts = { P: road.filter((r) => r === "P").length, B: road.filter((r) => r === "B").length, T: road.filter((r) => r === "T").length };
  const streakNow = (() => { if (!road.length) return "-"; const last = road[road.length - 1]; let s = 0; for (let i = road.length - 1; i >= 0; i--) { if (road[i] === last) s++; else break; } return `${last}×${s}`; })();
  const handView = (hand: { label: string; val: number }[], title: string, win: boolean) => (
    <div className={`flex-1 rounded-lg p-3 ring-1 ${win ? "bg-emerald-900/50 ring-emerald-400" : "bg-slate-100 dark:bg-slate-800 ring-white/10"}`}>
      <div className="mb-2 text-sm text-slate-600 dark:text-slate-300">{title}{tr("（合計")}{hand.length ? bacVal(hand) : "-"}）{win ? tr(" 🏆") : ""}</div>
      <div className="flex gap-2">{hand.length ? hand.map((c, i) => <span key={i} className="flex h-16 w-11 items-center justify-center rounded bg-slate-100 text-lg font-bold text-slate-900">{c.label}</span>) : <span className="text-slate-500">{tr("未配布")}</span>}</div>
    </div>
  );
  const lastResult = road.length ? road[road.length - 1] : null;
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AppHeader title={tr("バカラ")} />
        <SoundToggle on={sound} toggle={() => setSound((v: boolean) => !v)} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}>{tr("クレジット")} {credit}</span>
        <span className={CHIP}>{tr("最高所持")} {peak}</span>
        <span className={CHIP}>{tr("今回の収支")} {net > 0 ? `+${net}` : net}</span>
        <span className={CHIP}>{tr("賭けた合計")} {wagered}</span>
        <span className={CHIP}>{tr("配布")} {road.length} {tr("回")}</span>
        <span className={CHIP}>{tr("連勝表示")} {streakNow}</span>
      </div>
      <div className={PANEL}><p className="text-sm text-slate-800 dark:text-slate-200">{msg}</p></div>
      <div className="phone-stack flex gap-2">{handView(ph, tr("プレイヤー"), lastResult === "P")}{handView(bh, tr("バンカー"), lastResult === "B")}</div>
      {road.length > 0 && (
        <div className={PANEL}>
          <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{tr("ロードマップ（直近の結果）")} P:{counts.P} B:{counts.B} T:{counts.T}</div>
          <div className="flex flex-wrap gap-1">{road.map((r, i) => <span key={i} className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white ${r === "P" ? "bg-sky-600" : r === "B" ? "bg-rose-600" : "bg-emerald-600"}`}>{r}</span>)}</div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {(["player", "banker", "tie"] as const).map((t) => (
          <button key={t} className={betType === t ? BTN : BTN2} onClick={() => setBetType(t)}>{t === "player" ? tr("プレイヤー勝ち (1倍)") : t === "banker" ? tr("バンカー勝ち (0.95倍)") : tr("引き分け (8倍)")}</button>
        ))}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{tr("配当プレビュー：")}{betType === "tie" ? tr("当たれば +{n}", { "n": bet * 8 }) : betType === "banker" ? tr("当たれば +{n}", { "n": Math.floor(bet * 0.95) }) : tr("当たれば +{n}", { "n": bet })}</div>
      <div className="flex flex-wrap items-center gap-2">
        {[10, 50, 100, 500].map((a) => <button key={a} className={bet === a ? BTN : BTN2} onClick={() => setBet(a)}>{a}</button>)}
        <input className={IN} type="number" min={1} value={bet} onChange={(e) => setBet(Math.max(1, parseInt(e.target.value) || 1))} style={{ width: 90 }} aria-label={tr("賭け金")} />
        <button className={BTN2} onClick={() => setBet((b) => Math.max(1, Math.floor(b / 2)))}>{tr("半分")}</button>
        <button className={BTN2} onClick={() => setBet((b) => b * 2)}>{tr("2倍")}</button>
        <button className={BTN2} onClick={() => setBet(Math.max(1, credit))}>{tr("全額")}</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} disabled={credit <= 0} onClick={deal}>{tr("配る")}</button>
        <button className={autoLeft > 0 ? BTN : BTN2} disabled={credit <= 0} onClick={() => setAutoLeft(autoLeft > 0 ? 0 : 10)}>{autoLeft > 0 ? tr("自動を止める（残り{n}回）", { "n": autoLeft }) : tr("自動で10回配る")}</button>
        {credit <= 0 && <button className={BTN} onClick={() => { setCredit(1000); setMsg(tr("クレジットを 1000 にリセットしました。")); }}>{tr("クレジット再配布（1000）")}</button>}
      </div>
      {dealLog.length > 0 && <div className={`${PANEL} text-xs text-slate-600 dark:text-slate-300`}><div className="mb-1 font-semibold text-slate-800 dark:text-slate-200">{tr("配布ログ（直近6件）")}</div>{dealLog.map((l, i) => <div key={i}>・{l}</div>)}</div>}
      <StatsLine stats={stats} />
    </div>
  );
}

/* ================= 6. ルーレット ================= */
const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
type RouBet = "red" | "black" | "even" | "odd" | "low" | "high" | "dozen1" | "dozen2" | "dozen3" | "single";
function rouWin(kind: RouBet, n: number, single: number): { win: boolean; mult: number } {
  switch (kind) {
    case "red": return { win: REDS.has(n), mult: 1 };
    case "black": return { win: n !== 0 && !REDS.has(n), mult: 1 };
    case "even": return { win: n !== 0 && n % 2 === 0, mult: 1 };
    case "odd": return { win: n % 2 === 1, mult: 1 };
    case "low": return { win: n >= 1 && n <= 18, mult: 1 };
    case "high": return { win: n >= 19 && n <= 36, mult: 1 };
    case "dozen1": return { win: n >= 1 && n <= 12, mult: 2 };
    case "dozen2": return { win: n >= 13 && n <= 24, mult: 2 };
    case "dozen3": return { win: n >= 25 && n <= 36, mult: 2 };
    case "single": return { win: n === single, mult: 35 };
  }
}
export function RouletteApp() {
  const [credit, setCredit] = useLocal("webos.games4.roulette.credit", 1000);
  const [sound, setSound] = useLocal("webos.roulette.sound.v1", true);
  const [peak, setPeak] = useLocal("webos.roulette.peak.v1", 1000);
  const { stats, recordResult } = useGameStats("roulette");
  const [betKind, setBetKind] = useState<RouBet>("red");
  const [single, setSingle] = useState(7);
  const [bet, setBet] = useState(50);
  const [last, setLast] = useState<number | null>(null);
  const [lastDelta, setLastDelta] = useState<number | null>(null);
  const [history, setHistory] = useLocal<number[]>("webos.roulette.history.v1", []);
  const [session, setSession] = useState({ spins: 0, wins: 0, streak: 0 });
  const [autoLeft, setAutoLeft] = useState(0);
  const [msg, setMsg] = useState(tr("賭け方を選んで「回す」を押してください（欧州式 0〜36）。"));
  const snd = (f: number, d: number, ty: OscillatorType, g: number) => { if (sound) beep(f, d, ty, g); };
  useEffect(() => { if (credit > peak) setPeak(credit); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [credit]);
  const spinRef = useRef<() => void>(() => {});
  const spin = () => {
    if (credit < bet) { setMsg(tr("クレジットが足りません。")); setAutoLeft(0); return; }
    const n = Math.floor(Math.random() * 37);
    setLast(n);
    setHistory((hst) => [n, ...hst].slice(0, 14));
    const { win, mult } = rouWin(betKind, n, single);
    const delta = win ? bet * mult : -bet;
    setLastDelta(delta);
    setCredit((c: number) => c + delta);
    setSession((s) => ({ spins: s.spins + 1, wins: s.wins + (win ? 1 : 0), streak: win ? (s.streak > 0 ? s.streak + 1 : 1) : (s.streak < 0 ? s.streak - 1 : -1) }));
    recordResult(win ? "win" : "lose");
    snd(win ? 900 : 220, 0.2, "sine", 0.15);
    setMsg(tr("出目は {n}（{color}）→ {resultText}", { n, color: n === 0 ? tr("緑") : REDS.has(n) ? tr("赤") : tr("黒"), resultText: win ? tr("当選！ +{delta}", { delta }) : tr("はずれ {delta}", { delta }) }));
  };
  spinRef.current = spin;
  useEffect(() => {
    if (autoLeft <= 0) return;
    const id = window.setTimeout(() => { spinRef.current(); setAutoLeft((x) => x - 1); }, 1100);
    return () => window.clearTimeout(id);
  }, [autoLeft]);
  const colorCount = { red: history.filter((n) => REDS.has(n)).length, black: history.filter((n) => n !== 0 && !REDS.has(n)).length, green: history.filter((n) => n === 0).length };
  const hot = (() => { if (!history.length) return "-"; const c = new Map<number, number>(); history.forEach((n) => c.set(n, (c.get(n) ?? 0) + 1)); let bn = -1; let bc = 0; c.forEach((v, k) => { if (v > bc) { bc = v; bn = k; } }); return `${bn}（${bc}${tr("回")}）`; })();
  const numChip = (n: number, big = false) => (
    <span className={`flex ${big ? "h-20 w-20 text-3xl" : "h-7 w-7 text-xs"} items-center justify-center rounded-full font-bold text-white ${n === 0 ? "bg-emerald-600" : REDS.has(n) ? "bg-rose-600" : "bg-slate-100 dark:bg-slate-900 ring-1 ring-slate-500"}`}>{n}</span>
  );
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AppHeader title={tr("ルーレット")} />
        <SoundToggle on={sound} toggle={() => setSound((v: boolean) => !v)} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}>{tr("クレジット")} {credit}</span>
        <span className={CHIP}>{tr("最高所持")} {peak}</span>
        <span className={CHIP}>{tr("勝率")} {session.spins ? `${Math.round((session.wins / session.spins) * 100)}%` : "-"}</span>
        <span className={CHIP}>{session.streak > 0 ? tr("連勝中") : tr("連敗中")} {Math.abs(session.streak)}</span>
        <span className={CHIP}>{tr("よく出る数字")} {hot}</span>
      </div>
      <div className={`${PANEL} flex items-center gap-4`}>
        {last === null ? <span className="flex h-20 w-20 items-center justify-center rounded-full bg-slate-700 text-3xl font-bold">?</span> : numChip(last, true)}
        <div className="min-w-0">
          <p className="text-sm text-slate-800 dark:text-slate-200">{msg}</p>
          {lastDelta !== null && <div className={`mt-1 text-lg font-bold ${lastDelta > 0 ? "text-emerald-300" : "text-rose-300"}`}>{lastDelta > 0 ? `+${lastDelta}` : lastDelta}</div>}
        </div>
      </div>
      {history.length > 0 && (
        <div>
          <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{tr("履歴（直近14件）")} {tr("赤")} {colorCount.red}／{tr("黒")} {colorCount.black}／{tr("緑")} {colorCount.green}</div>
          <div className="flex flex-wrap gap-1">{history.map((n, i) => <span key={i}>{numChip(n)}</span>)}</div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {([["red", tr("赤 (1倍)")], ["black", tr("黒 (1倍)")], ["even", tr("偶数 (1倍)")], ["odd", tr("奇数 (1倍)")], ["low", tr("前半 1-18 (1倍)")], ["high", tr("後半 19-36 (1倍)")], ["dozen1", tr("第1ダズン (2倍)")], ["dozen2", tr("第2ダズン (2倍)")], ["dozen3", tr("第3ダズン (2倍)")], ["single", tr("数字単体 (35倍)")]] as [RouBet, string][]).map(([k, label]) => (
          <button key={k} className={betKind === k ? BTN : BTN2} onClick={() => setBetKind(k)}>{label}</button>
        ))}
        {betKind === "single" && (
          <select value={single} onChange={(e) => setSingle(parseInt(e.target.value))} className={SEL}>
            {Array.from({ length: 37 }, (_, i) => <option key={i} value={i}>{i}</option>)}
          </select>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {[10, 50, 100, 500].map((a) => <button key={a} className={bet === a ? BTN : BTN2} onClick={() => setBet(a)}>{a}</button>)}
        <input className={IN} type="number" min={1} value={bet} onChange={(e) => setBet(Math.max(1, parseInt(e.target.value) || 1))} style={{ width: 90 }} aria-label={tr("賭け金")} />
        <button className={BTN2} onClick={() => setBet((b) => Math.max(1, Math.floor(b / 2)))}>{tr("半分")}</button>
        <button className={BTN2} onClick={() => setBet((b) => b * 2)}>{tr("2倍")}</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} disabled={credit <= 0} onClick={spin}>{tr("回す")}</button>
        <button className={autoLeft > 0 ? BTN : BTN2} disabled={credit <= 0} onClick={() => setAutoLeft(autoLeft > 0 ? 0 : 10)}>{autoLeft > 0 ? tr("自動を止める（残り{n}回）", { "n": autoLeft }) : tr("自動で10回回す")}</button>
        {credit <= 0 && <button className={BTN} onClick={() => { setCredit(1000); setMsg(tr("クレジットを 1000 にリセットしました。")); }}>{tr("リセット（1000）")}</button>}
      </div>
      <StatsLine stats={stats} />
    </div>
  );
}

/* ================= 7. ヨットダイス ================= */
type YachtCat = { id: string; name: string; score: (d: number[]) => number };
function yachtCats(): YachtCat[] {
  const counts = (d: number[]) => { const c = Array(7).fill(0) as number[]; d.forEach((x) => c[x]++); return c; };
  const sum = (d: number[]) => d.reduce((a, b) => a + b, 0);
  const ofKind = (d: number[], n: number) => { const c = counts(d); for (let f = 6; f >= 1; f--) if (c[f] >= n) return f * n; return 0; };
  return [
    { id: "pair", name: tr("ワンペア"), score: (d) => ofKind(d, 2) },
    { id: "twopair", name: tr("ツーペア"), score: (d) => { const c = counts(d); const pairs = [6, 5, 4, 3, 2, 1].filter((f) => c[f] >= 2); return pairs.length >= 2 ? pairs[0] * 2 + pairs[1] * 2 : 0; } },
    { id: "three", name: tr("スリーカード"), score: (d) => ofKind(d, 3) },
    { id: "four", name: tr("フォーカード"), score: (d) => ofKind(d, 4) },
    { id: "full", name: tr("フルハウス (25)"), score: (d) => { const c = counts(d); return c.includes(3) && c.includes(2) ? 25 : 0; } },
    { id: "small", name: tr("小ストレート (30)"), score: (d) => { const s = new Set(d); return [[1, 2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6]].some((sq) => sq.every((x) => s.has(x))) ? 30 : 0; } },
    { id: "large", name: tr("大ストレート (40)"), score: (d) => { const s = [...d].sort().join(""); return s === "12345" || s === "23456" ? 40 : 0; } },
    { id: "yacht", name: tr("ヨット (50)"), score: (d) => (d.every((x) => x === d[0]) ? 50 : 0) },
    { id: "chance", name: tr("チャンス（合計）"), score: sum },
  ];
}
const YACHT_MAX: Record<string, number> = { pair: 12, twopair: 24, three: 18, four: 24, full: 25, small: 30, large: 40, yacht: 50, chance: 30 };
const DICE_FACE = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
export function YachtApp() {
  const cats = yachtCats();
  const [totalRounds, setTotalRounds] = useLocal("webos.yacht.rounds.v1", 5);
  const [sound, setSound] = useLocal("webos.yacht.sound.v1", true);
  const [dice, setDice] = useState<number[]>([1, 1, 1, 1, 1]);
  const [keep, setKeep] = useState<boolean[]>(Array(5).fill(false));
  const [rollsLeft, setRollsLeft] = useState(3);
  const [round, setRound] = useState(1);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [pickStack, setPickStack] = useState<{ id: string; name: string; pts: number }[]>([]);
  const [scoreHistory, setScoreHistory] = useLocal<number[]>("webos.yacht.history.v1", []);
  const { stats, recordScore } = useGameStats("yacht", "webos.games4.yacht.best");
  const best = stats.best ?? 0;
  const [msg, setMsg] = useState(tr("「振る」でダイスを振り（最大3回、タップでキープ）、役を選んで得点を確定してください。"));
  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  const gameOver = round > totalRounds;
  const rolled = rollsLeft < 3;
  const recordedRef = useRef(false);
  const snd = (f: number, d: number, ty: OscillatorType, g: number) => { if (sound) beep(f, d, ty, g); };

  useEffect(() => {
    if (gameOver && !recordedRef.current) {
      recordedRef.current = true;
      recordScore(total);
      setScoreHistory((h: number[]) => [total, ...h].slice(0, 5));
    }
    if (!gameOver) recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameOver]);

  const roll = () => {
    if (gameOver || rollsLeft <= 0) return;
    setDice((d) => d.map((x, i) => (keep[i] ? x : Math.floor(Math.random() * 6) + 1)));
    setRollsLeft((r) => r - 1);
    snd(500, 0.1, "square", 0.1);
  };
  const pick = (cat: YachtCat) => {
    if (!rolled || scores[cat.id] !== undefined || gameOver) return;
    const pts = cat.score(dice);
    setScores((s) => ({ ...s, [cat.id]: pts }));
    setPickStack((s) => [...s, { id: cat.id, name: cat.name, pts }]);
    snd(pts > 0 ? 800 : 240, 0.18, "sine", 0.14);
    setMsg(tr("{name} で {pts} 点！", { "name": cat.name, "pts": pts }));
    setRound((r) => r + 1);
    setRollsLeft(3);
    setKeep(Array(5).fill(false));
    setDice([1, 1, 1, 1, 1]);
  };
  const undoPick = () => {
    if (!pickStack.length) return;
    const lastPick = pickStack[pickStack.length - 1];
    setPickStack((s) => s.slice(0, -1));
    setScores((s) => { const nx = { ...s }; delete nx[lastPick.id]; return nx; });
    setRound((r) => Math.max(1, r - 1));
    setRollsLeft(3);
    setKeep(Array(5).fill(false));
    setMsg(tr("直前の確定を取り消しました。振り直してください。"));
  };
  const reset = () => { setScores({}); setPickStack([]); setRound(1); setRollsLeft(3); setKeep(Array(5).fill(false)); setDice([1, 1, 1, 1, 1]); setMsg(tr("新しいゲーム！「振る」から始めてください。")); };
  const advice = (() => {
    if (!rolled || gameOver) return "";
    const c = Array(7).fill(0) as number[]; dice.forEach((x) => c[x]++);
    let bf = 1; let bc = 0; c.forEach((v, f) => { if (v > bc) { bc = v; bf = f; } });
    return bc >= 2 ? tr("おすすめ：{face} の目をキープ", { "face": bf }) : tr("おすすめ：大きい目をキープして振り直し");
  })();
  const bestCatId = rolled && !gameOver ? cats.filter((c) => scores[c.id] === undefined).sort((a, b) => b.score(dice) - a.score(dice))[0]?.id : null;
  const remainingMax = cats.filter((c) => scores[c.id] === undefined).reduce((s, c) => s + (YACHT_MAX[c.id] ?? 0), 0);
  const zeros = Object.values(scores).filter((x) => x === 0).length;
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AppHeader title={tr("ヨットダイス")} />
        <SoundToggle on={sound} toggle={() => setSound((v: boolean) => !v)} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}>{tr("ラウンド")} {Math.min(round, totalRounds)}/{totalRounds}</span>
        <span className={CHIP}>{tr("合計")} {total} {tr("点")}</span>
        <span className={CHIP}>{tr("ベスト")} {best}</span>
        <span className={CHIP}>{tr("0点")} {zeros} {tr("件")}</span>
        <span className={CHIP}>{tr("残りの最大見込み")} {remainingMax} {tr("点")}</span>
      </div>
      <div className={PANEL}><p className="text-sm text-slate-800 dark:text-slate-200">{msg}</p>{advice && <p className="mt-1 text-xs text-amber-300">{advice}</p>}</div>
      {gameOver ? (
        <div className={`${PANEL} text-center`}><div className="text-xl text-amber-600 dark:text-amber-300">{<I18nText jp={"終了！合計"} />}{total} {tr("点でした")}</div><div className="text-sm text-slate-600 dark:text-slate-300">{total >= 200 ? tr("称号：ダイスの王") : total >= 120 ? tr("称号：ダイス職人") : tr("称号：ダイス見習い")}</div><button className={`${BTN} mt-2`} onClick={reset}>{tr("最初から")}</button></div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {dice.map((d, i) => (
              <button key={i} disabled={!rolled} onClick={() => setKeep((k) => k.map((x, j) => (j === i ? !x : x)))}
                className={`flex h-16 w-14 flex-col items-center justify-center rounded-lg text-3xl ${keep[i] ? "bg-amber-500 text-slate-900" : "bg-slate-700"} disabled:opacity-70`}>
                {DICE_FACE[d]}<span className="text-[10px]">{keep[i] ? tr("キープ") : ""}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button className={BTN} disabled={rollsLeft <= 0} onClick={roll}>{tr("振る（残り")}{rollsLeft} {tr("回）")}</button>
            <button className={BTN2} disabled={!rolled} onClick={() => setKeep(Array(5).fill(true))}>{tr("全部キープ")}</button>
            <button className={BTN2} disabled={!rolled} onClick={() => setKeep(Array(5).fill(false))}>{tr("全部はずす")}</button>
            <span className="text-xs text-slate-500 dark:text-slate-400">{tr("ダイスをタップでキープ／解除")}</span>
          </div>
        </>
      )}
      <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
        {cats.map((cat) => {
          const used = scores[cat.id] !== undefined;
          return (
            <button key={cat.id} disabled={used || !rolled || gameOver} onClick={() => pick(cat)}
              className={`rounded px-2 py-1.5 text-left text-sm ${used ? "bg-slate-100 dark:bg-slate-800 text-slate-500" : "bg-slate-700 hover:bg-slate-600"} ${bestCatId === cat.id ? "ring-2 ring-amber-300" : ""}`}>
              {cat.name}：{used ? tr("{score} 点", { "score": scores[cat.id] }) : rolled ? tr("見込み {score} 点", { "score": cat.score(dice) }) : "-"}
              {bestCatId === cat.id ? <I18nText jp={"おすすめ"} /> : ""}
            </button>
          );
        })}
      </div>
      {pickStack.length > 0 && <div className="text-xs text-slate-500 dark:text-slate-400">{tr("確定履歴：")}{pickStack.map((p) => `${p.name} ${p.pts}`).join(" / ")}</div>}
      {scoreHistory.length > 0 && <div className="text-xs text-slate-500 dark:text-slate-400">{tr("最近の結果：")}{scoreHistory.join(" / ")}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN2} onClick={reset}>{tr("最初から")}</button>
        <button className={BTN2} disabled={!pickStack.length} onClick={undoPick}>{tr("直前を取り消す")}</button>
        <label className="flex items-center gap-1 text-sm">{tr("ラウンド数")}
          <select className={SEL} value={totalRounds} onChange={(e) => { setTotalRounds(parseInt(e.target.value)); reset(); }}>
            <option value={5}>5</option><option value={9}>9（{tr("全カテゴリ")}）</option>
          </select></label>
      </div>
      <StatsLine stats={stats} showBest={false} />
    </div>
  );
}

/* ================= 8. シューティング ================= */
type Rock = { x: number; y: number; r: number; vy: number };
type Bullet = { x: number; y: number };
function shooterTitle(score: number): string {
  if (score >= 1000) return tr("称号：宇宙の守護者");
  if (score >= 600) return tr("称号：エースパイロット");
  if (score >= 300) return tr("称号：熟練パイロット");
  return tr("称号：新人パイロット");
}
export function ShooterApp() {
  const [diff, setDiff] = useLocal("webos.shooter.diff.v1", "normal");
  const [sound, setSound] = useLocal("webos.shooter.sound.v1", true);
  const [scoreHistory, setScoreHistory] = useLocal<number[]>("webos.shooter.history.v1", []);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ px: 180, bullets: [] as Bullet[], rocks: [] as Rock[], frame: 0, score: 0, lives: 3, running: false, over: false, bombs: 3, shield: false, nextShield: 300, sound: true, spawnEvery: 45, speedMul: 1 });
  const rafRef = useRef(0);
  const [hud, setHud] = useState({ score: 0, lives: 3, bombs: 3, shield: false, level: 1 });
  const [running, setRunning] = useState(false);
  const [over, setOver] = useState(false);
  const [started, setStarted] = useState(false);
  const { stats, recordScore } = useGameStats("shooter", "webos.games4.shooter.best");
  const best = stats.best ?? 0;
  const recRef = useRef(recordScore);
  recRef.current = recordScore;
  const histRef = useRef(setScoreHistory);
  histRef.current = setScoreHistory;
  useEffect(() => { stateRef.current.sound = sound; }, [sound]);
  useEffect(() => {
    const s = stateRef.current;
    if (diff === "easy") { s.spawnEvery = 60; s.speedMul = 0.8; }
    else if (diff === "hard") { s.spawnEvery = 32; s.speedMul = 1.35; }
    else { s.spawnEvery = 45; s.speedMul = 1; }
  }, [diff]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const loop = () => {
      const s = stateRef.current;
      if (s.running && !s.over) {
        s.frame++;
        const level = Math.floor(s.frame / 1800) + 1;
        if (s.frame % 14 === 0) {
          s.bullets.push({ x: s.px, y: 440 });
          if (s.score >= 200) { s.bullets.push({ x: s.px - 10, y: 446 }); s.bullets.push({ x: s.px + 10, y: 446 }); }
          if (s.score >= 500) { s.bullets.push({ x: s.px - 18, y: 452 }); s.bullets.push({ x: s.px + 18, y: 452 }); }
        }
        const spawnEvery = Math.max(18, s.spawnEvery - (level - 1) * 5);
        if (s.frame % spawnEvery === 0) s.rocks.push({ x: 20 + Math.random() * 320, y: -20, r: 12 + Math.random() * 10, vy: (1.2 + Math.random() * 1.6 + s.score / 500) * s.speedMul });
        s.bullets = s.bullets.map((b) => ({ ...b, y: b.y - 7 })).filter((b) => b.y > -10);
        s.rocks = s.rocks.map((r) => ({ ...r, y: r.y + r.vy }));
        const deadRocks = new Set<number>(); const deadBullets = new Set<number>();
        s.rocks.forEach((r, ri) => s.bullets.forEach((b, bi) => {
          if (Math.abs(b.x - r.x) < r.r + 4 && Math.abs(b.y - r.y) < r.r + 6) { deadRocks.add(ri); deadBullets.add(bi); }
        }));
        if (deadRocks.size) { s.score += deadRocks.size * 10; if (s.sound) beep(900, 0.06, "square", 0.06); }
        s.rocks = s.rocks.filter((_, i) => !deadRocks.has(i));
        s.bullets = s.bullets.filter((_, i) => !deadBullets.has(i));
        if (!s.shield && s.score >= s.nextShield) { s.shield = true; s.nextShield += 300; if (s.sound) beep(1200, 0.15, "sine", 0.12); }
        const hitIdx = s.rocks.findIndex((r) => (Math.abs(r.x - s.px) < r.r + 14 && r.y > 420) || r.y - r.r > 480);
        if (hitIdx >= 0) {
          s.rocks.splice(hitIdx, 1);
          if (s.shield) { s.shield = false; if (s.sound) beep(700, 0.2, "sine", 0.14); }
          else {
            s.lives--;
            if (s.sound) beep(160, 0.3, "sawtooth", 0.18);
            if (s.lives <= 0) { s.over = true; s.running = false; setOver(true); setRunning(false); recRef.current(s.score); histRef.current((h: number[]) => [s.score, ...h].slice(0, 5)); }
          }
        }
        setHud({ score: s.score, lives: Math.max(0, s.lives), bombs: s.bombs, shield: s.shield, level });
      }
      ctx.fillStyle = "#0f172a"; ctx.fillRect(0, 0, 360, 480);
      if (s.shield) { ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s.px, 446, 22, 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath(); ctx.moveTo(s.px, 430); ctx.lineTo(s.px - 14, 462); ctx.lineTo(s.px + 14, 462); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#facc15";
      s.bullets.forEach((b) => ctx.fillRect(b.x - 2, b.y - 6, 4, 10));
      ctx.fillStyle = "#f97316";
      s.rocks.forEach((r) => { ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.fill(); });
      if (s.over) { ctx.fillStyle = "#f8fafc"; ctx.font = "bold 26px sans-serif"; ctx.textAlign = "center"; ctx.fillText("GAME OVER", 180, 240); }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  const start = () => {
    const keep = stateRef.current;
    stateRef.current = { px: 180, bullets: [], rocks: [], frame: 0, score: 0, lives: 3, running: true, over: false, bombs: 3, shield: false, nextShield: 300, sound: keep.sound, spawnEvery: keep.spawnEvery, speedMul: keep.speedMul };
    setHud({ score: 0, lives: 3, bombs: 3, shield: false, level: 1 }); setOver(false); setRunning(true); setStarted(true);
  };
  const togglePause = () => {
    const s = stateRef.current;
    if (s.over) return;
    s.running = !s.running;
    setRunning(s.running);
  };
  const useBomb = () => {
    const s = stateRef.current;
    if (!s.running || s.over || s.bombs <= 0) return;
    s.bombs--;
    s.score += s.rocks.length * 5;
    s.rocks = [];
    if (s.sound) beep(300, 0.3, "sawtooth", 0.16);
    setHud((h) => ({ ...h, bombs: s.bombs, score: s.score }));
  };
  const move = (dx: number) => { const s = stateRef.current; s.px = Math.max(16, Math.min(344, s.px + dx)); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") move(-20);
      else if (e.key === "ArrowRight") move(20);
      else if (e.key === "b" || e.key === "B") useBomb();
      else if (e.key === "p" || e.key === "P") togglePause();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onPointer = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    stateRef.current.px = Math.max(16, Math.min(344, ((e.clientX - rect.left) / rect.width) * 360));
  };
  const weaponName = hud.score >= 500 ? tr("5連射") : hud.score >= 200 ? tr("3連射") : tr("単発");
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AppHeader title={tr("シューティング")} />
        <SoundToggle on={sound} toggle={() => setSound((v: boolean) => !v)} />
      </div>
      <p className="text-sm text-slate-500 dark:text-slate-400">{tr("自機は自動連射。←→ボタンかキャンバスをドラッグ／タッチして移動し、隕石を撃ち落とそう。当たるか下端に届くと残機減。キー操作（←→／B=爆弾／P=停止）にも対応。")}</p>
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}>{tr("スコア")} {hud.score}</span>
        <span className={CHIP}>{tr("残機")} {"❤️".repeat(hud.lives) || "0"}</span>
        <span className={CHIP}>{tr("ベスト")} {best}</span>
        <span className={CHIP}>{tr("レベル")} {hud.level}</span>
        <span className={CHIP}>{tr("爆弾")} {hud.bombs}</span>
        <span className={CHIP}>{tr("武器")} {weaponName}</span>
        <span className={CHIP}>{hud.shield ? tr("シールドあり") : tr("シールドなし")}</span>
      </div>
      <canvas ref={canvasRef} width={360} height={480} className="mx-auto w-full max-w-[360px] touch-none rounded-lg bg-slate-900"
        onPointerDown={onPointer} onPointerMove={(e) => { if (e.buttons) onPointer(e); }} />
      {!started && <p className="text-center text-amber-300 text-sm">{tr("「スタート」を押して開始してください")}</p>}
      {over && <div className={`${PANEL} text-center`}><div className="text-xl text-rose-300">{tr("ゲームオーバー！スコア")}{hud.score}</div><div className="text-sm text-amber-600 dark:text-amber-300">{shooterTitle(hud.score)}</div></div>}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button className={BTN2} onPointerDown={() => move(-28)}>{<I18nText jp={"左"} />}</button>
        <button className={BTN} onClick={start}>{started && !over ? tr("リスタート") : tr("スタート")}</button>
        <button className={BTN2} disabled={!started || over} onClick={togglePause}>{running ? tr("一時停止") : tr("再開")}</button>
        <button className={BTN2} disabled={!started || over || hud.bombs <= 0} onClick={useBomb}>{<I18nText jp={"爆弾"} />}</button>
        <button className={BTN2} onPointerDown={() => move(28)}>{<I18nText jp={"右"} />}</button>
      </div>
      <label className="flex items-center gap-2 text-sm">{tr("難易度")}
        <select className={SEL} value={diff} onChange={(e) => setDiff(e.target.value)}>
          <option value="easy">{tr("弱い")}</option><option value="normal">{tr("ふつう")}</option><option value="hard">{tr("強い")}</option>
        </select>
        <span className="text-xs text-slate-500 dark:text-slate-400">{tr("スコア200で3連射、500で5連射、300ごとにシールド付与")}</span></label>
      {scoreHistory.length > 0 && <div className="text-xs text-slate-500 dark:text-slate-400">{tr("最近のスコア：")}{scoreHistory.join(" / ")}</div>}
      <StatsLine stats={stats} showBest={false} />
    </div>
  );
}

/* ================= 9. ストループテスト ================= */
const STROOP_ALL = [
  { name: tr("あか"), css: "#ef4444", bg: "bg-red-500" },
  { name: tr("あお"), css: "#3b82f6", bg: "bg-blue-500" },
  { name: tr("みどり"), css: "#22c55e", bg: "bg-green-500" },
  { name: tr("きいろ"), css: "#eab308", bg: "bg-yellow-500" },
  { name: tr("むらさき"), css: "#a855f7", bg: "bg-purple-500" },
  { name: tr("オレンジ"), css: "#f97316", bg: "bg-orange-500" },
];
function stroopQuestion(n: number): { word: number; ink: number } {
  const word = Math.floor(Math.random() * n);
  let ink = Math.floor(Math.random() * n);
  if (Math.random() < 0.75) { while (ink === word) ink = Math.floor(Math.random() * n); }
  return { word, ink };
}
function stroopTitle(acc: number, score: number): string {
  if (score >= 20 && acc >= 90) return tr("称号：色読みマスター");
  if (acc >= 80) return tr("称号：集中力の達人");
  if (acc >= 50) return tr("称号：色読み見習い");
  return tr("称号：これから");
}
export function StroopApp() {
  const [colorCount, setColorCount] = useLocal("webos.stroop.colors.v1", 4);
  const [smode, setSmode] = useLocal("webos.stroop.mode.v1", "ink");
  const [limit, setLimit] = useLocal("webos.stroop.limit.v1", 30);
  const [sound, setSound] = useLocal("webos.stroop.sound.v1", true);
  const [history, setHistory] = useLocal<{ s: number; t: number }[]>("webos.stroop.history.v1", []);
  const [bestStreak, setBestStreak] = useLocal("webos.stroop.beststreak.v1", 0);
  const colors = STROOP_ALL.slice(0, colorCount);
  const [phase, setPhase] = useState<"idle" | "playing" | "done">("idle");
  const [paused, setPaused] = useState(false);
  const [q, setQ] = useState(() => stroopQuestion(4));
  const [score, setScore] = useState(0);
  const [tries, setTries] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [reaction, setReaction] = useState({ total: 0, count: 0 });
  const [lastMiss, setLastMiss] = useState<{ word: number; ink: number } | null>(null);
  const [timeLeft, setTimeLeft] = useState(30);
  const [feedback, setFeedback] = useState(tr("単語の意味ではなく「文字の色」を答えてください。制限時間で何問正解できるか挑戦！"));
  const { stats, recordScore } = useGameStats("stroop", "webos.games4.stroop.best");
  const best = stats.best ?? 0;
  const qAt = useRef(0);
  const recordedRef = useRef(false);
  const snd = (f: number, d: number, ty: OscillatorType, g: number) => { if (sound) beep(f, d, ty, g); };

  useEffect(() => {
    if (phase !== "playing" || paused) return;
    const id = window.setInterval(() => setTimeLeft((t) => Math.max(0, t - 1)), 1000);
    return () => window.clearInterval(id);
  }, [phase, paused]);

  useEffect(() => { if (phase === "playing" && timeLeft === 0) setPhase("done"); }, [phase, timeLeft]);

  useEffect(() => {
    if (phase === "done" && !recordedRef.current) {
      recordedRef.current = true;
      recordScore(score);
      setBestStreak((b: number) => Math.max(b, maxStreak));
      setHistory((h: { s: number; t: number }[]) => [{ s: score, t: tries }, ...h].slice(0, 5));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const start = () => { recordedRef.current = false; setScore(0); setTries(0); setStreak(0); setMaxStreak(0); setReaction({ total: 0, count: 0 }); setLastMiss(null); setTimeLeft(limit); setQ(stroopQuestion(colorCount)); qAt.current = Date.now(); setPaused(false); setPhase("playing"); setFeedback(smode === "ink" ? tr("文字の色はどれ？") : tr("書かれている言葉はどれ？")); };
  const answer = (i: number) => {
    if (phase !== "playing" || paused) return;
    const correctIdx = smode === "ink" ? q.ink : q.word;
    setTries((t) => t + 1);
    setReaction((r) => ({ total: r.total + (Date.now() - qAt.current), count: r.count + 1 }));
    if (i === correctIdx) { setScore((s) => s + 1); setStreak((s) => { const ns = s + 1; setMaxStreak((m) => Math.max(m, ns)); return ns; }); setFeedback(tr("正解！")); snd(800, 0.12, "sine", 0.14); }
    else { setStreak(0); setLastMiss(q); setFeedback(tr("残念…正解は「{answer}」でした", { "answer": colors[correctIdx].name })); snd(200, 0.2, "sawtooth", 0.12); }
    setQ(stroopQuestion(colorCount));
    qAt.current = Date.now();
  };
  const acc = tries ? Math.round((score / tries) * 100) : 0;
  const avgMs = reaction.count ? Math.round(reaction.total / reaction.count) : 0;
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AppHeader title={tr("ストループテスト")} />
        <SoundToggle on={sound} toggle={() => setSound((v: boolean) => !v)} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}>{tr("残り")} {timeLeft}{tr("秒")}</span>
        <span className={CHIP}>{tr("正解")} {score}/{tries}</span>
        <span className={CHIP}>{tr("正解率")} {tries ? `${acc}%` : "-"}</span>
        <span className={CHIP}>{tr("連続正解")} {streak}（{tr("最大")} {Math.max(maxStreak, bestStreak)}）</span>
        <span className={CHIP}>{tr("平均反応")} {avgMs ? `${avgMs}ms` : "-"}</span>
        <span className={CHIP}>{tr("ベスト")} {best}</span>
      </div>
      <div className={PANEL}><p className="text-sm text-slate-200">{feedback}</p>
        {lastMiss && <p className="mt-1 text-xs text-rose-300">{tr("直前のミス：言葉「{word}」色「{ink}」", { "word": STROOP_ALL[lastMiss.word].name, "ink": STROOP_ALL[lastMiss.ink].name })}</p>}
      </div>
      {phase === "idle" && <p className="text-amber-300 text-sm">{tr("準備ができたら「スタート」を押してください。")}</p>}
      {phase === "done" && <div className={`${PANEL} text-center`}><div className="text-xl text-amber-600 dark:text-amber-300">{<I18nText jp={"終了！"} />}{tries} {tr("問中")}{score} {tr("問正解でした")}</div><div className="text-sm text-slate-200">{tr("正解率")} {acc}%／{tr("平均反応")} {avgMs}ms</div><div className="text-sm text-amber-600 dark:text-amber-300">{stroopTitle(acc, score)}</div></div>}
      <div className="flex h-32 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 ring-1 ring-white/10">
        <span className="text-6xl font-bold" style={{ color: colors[q.ink % colors.length]?.css ?? STROOP_ALL[q.ink].css }}>{colors[q.word % colors.length]?.name ?? STROOP_ALL[q.word].name}</span>
      </div>
      <div className={`grid grid-cols-2 gap-2 ${colorCount >= 5 ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}>
        {colors.map((c, i) => (
          <button key={c.name} disabled={phase !== "playing" || paused} onClick={() => answer(i)} className={`${c.bg} rounded-lg py-3 font-bold text-white disabled:opacity-50`}>
            {c.name}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={start}>{phase === "playing" ? tr("最初から") : tr("スタート")}</button>
        {phase === "playing" && <button className={BTN2} onClick={() => setPaused((p) => !p)}>{paused ? tr("再開") : tr("一時停止")}</button>}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1">{tr("モード")}
          <select className={SEL} value={smode} onChange={(e) => setSmode(e.target.value)}>
            <option value="ink">{tr("文字の色を答える")}</option><option value="word">{tr("言葉を答える")}</option>
          </select></label>
        <label className="flex items-center gap-1">{tr("制限時間")}
          <select className={SEL} value={limit} onChange={(e) => setLimit(parseInt(e.target.value))}>
            <option value={20}>20{tr("秒")}</option><option value={30}>30{tr("秒")}</option><option value={60}>60{tr("秒")}</option>
          </select></label>
        <label className="flex items-center gap-1">{tr("色の数")}
          <select className={SEL} value={colorCount} onChange={(e) => setColorCount(parseInt(e.target.value))}>
            <option value={4}>4</option><option value={5}>5</option><option value={6}>6</option>
          </select></label>
      </div>
      {history.length > 0 && <div className="text-xs text-slate-500 dark:text-slate-400">{tr("最近の結果：")}{history.map((h) => `${h.s}/${h.t}`).join(" / ")}</div>}
      <StatsLine stats={stats} showBest={false} />
    </div>
  );
}
