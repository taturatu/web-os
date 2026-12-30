import { useEffect, useRef, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, CHIP, H, ROOT, SEL, StatsLine, beep, seedGameStats, useGameStats, useLocal, AppHeader, Tabs, Switch } from "./shared";

import { t } from "../../lib/i18n";
import "../i18n/pack-games2";
import { I18nText } from "../../components/I18nText";
/* ---------------- 五目並べ ---------------- */
type GBoard = (0 | 1 | 2)[][];
function gomokuScoreN(board: GBoard, r: number, c: number, player: number, n: number): number {
  const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
  let score = 0;
  for (const [dr, dc] of dirs) {
    let count = 1, open = 0;
    for (const s of [1, -1]) {
      let rr = r + dr * s, cc = c + dc * s;
      while (rr >= 0 && rr < n && cc >= 0 && cc < n && board[rr][cc] === player) { count++; rr += dr * s; cc += dc * s; }
      if (rr >= 0 && rr < n && cc >= 0 && cc < n && board[rr][cc] === 0) open++;
    }
    score += count >= 5 ? 100000 : count === 4 ? (open === 2 ? 10000 : 1000) : count === 3 ? (open === 2 ? 500 : 60) : count === 2 ? (open === 2 ? 40 : 8) : 1;
  }
  return score;
}
function gomokuWinnerN(board: GBoard, n: number): number {
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const v = board[r][c];
    if (!v) continue;
    for (const [dr, dc] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      let ok = true;
      for (let k = 1; k < 5; k++) {
        const rr = r + dr * k, cc = c + dc * k;
        if (rr < 0 || rr >= n || cc < 0 || cc >= n || board[rr][cc] !== v) { ok = false; break; }
      }
      if (ok) return v;
    }
  }
  return 0;
}
function gomokuWinCells(board: GBoard, n: number): Set<string> {
  const cells = new Set<string>();
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const v = board[r][c];
    if (!v) continue;
    for (const [dr, dc] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const line = [`${r},${c}`];
      let ok = true;
      for (let k = 1; k < 5; k++) {
        const rr = r + dr * k, cc = c + dc * k;
        if (rr < 0 || rr >= n || cc < 0 || cc >= n || board[rr][cc] !== v) { ok = false; break; }
        line.push(`${rr},${cc}`);
      }
      if (ok) line.forEach((k) => cells.add(k));
    }
  }
  return cells;
}
function gomokuBestCell(board: GBoard, n: number, atkW: number, defW: number): { r: number; c: number; s: number } {
  let best = -Infinity, br = -1, bc = -1;
  for (let rr = 0; rr < n; rr++) for (let cc = 0; cc < n; cc++) {
    if (board[rr][cc]) continue;
    const s = gomokuScoreN(board, rr, cc, 2, n) * atkW + gomokuScoreN(board, rr, cc, 1, n) * defW + Math.random() * 2;
    if (s > best) { best = s; br = rr; bc = cc; }
  }
  return { r: br, c: bc, s: best };
}
export function GomokuApp() {
  const [size, setSize] = useLocal("webos.gomoku.size.v1", 15);
  const [diff, setDiff] = useLocal("webos.gomoku.diff.v1", "normal");
  const [order, setOrder] = useLocal("webos.gomoku.order.v1", "first");
  const [sound, setSound] = useLocal("webos.gomoku.sound.v1", true);
  const [hist, setHist] = useLocal<string[]>("webos.gomoku.history.v1", []);
  const empty = (n: number): GBoard => Array.from({ length: n }, () => Array(n).fill(0) as (0 | 1 | 2)[]);
  const [board, setBoard] = useState<GBoard>(() => empty(size));
  const [moves, setMoves] = useState<{ r: number; c: number; p: 1 | 2 }[]>([]);
  const [result, setResult] = useState<"" | "win" | "lose" | "draw">("");
  const [hintCell, setHintCell] = useState<{ r: number; c: number } | null>(null);
  const [seconds, setSeconds] = useState(0);
  const { stats, recordResult } = useGameStats("gomoku");
  const recordedRef = useRef("");
  useEffect(() => {
    if (!result) return;
    const mark = `${moves.length}:${result}:${size}`;
    if (recordedRef.current === mark) return;
    recordedRef.current = mark;
    recordResult(result);
    setHist((h) => [result, ...h].slice(0, 5));
    if (sound) beep(result === "win" ? 1040 : 220, 0.2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);
  useEffect(() => {
    if (result || moves.length === 0) return;
    const iv = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(iv);
  }, [result, moves.length]);
  const cpuMove = (b: GBoard, mv: { r: number; c: number; p: 1 | 2 }[]): { b: GBoard; mv: { r: number; c: number; p: 1 | 2 }[]; res: "" | "win" | "lose" | "draw" } => {
    let cell: { r: number; c: number; s: number };
    if (diff === "easy" && Math.random() < 0.45) {
      const openCells: { r: number; c: number }[] = [];
      b.forEach((row, r) => row.forEach((v, c) => { if (!v) openCells.push({ r, c }); }));
      const pick = openCells[Math.floor(Math.random() * openCells.length)];
      cell = { r: pick.r, c: pick.c, s: 0 };
    } else if (diff === "hard") cell = gomokuBestCell(b, size, 1.1, 1.05);
    else cell = gomokuBestCell(b, size, 1.0, 0.9);
    if (cell.r < 0) return { b, mv, res: "draw" };
    const nb = b.map((row) => [...row]) as GBoard;
    nb[cell.r][cell.c] = 2;
    const nmv = [...mv, { r: cell.r, c: cell.c, p: 2 as const }];
    if (gomokuWinnerN(nb, size) === 2) return { b: nb, mv: nmv, res: "lose" };
    if (nb.every((row) => row.every((v) => v !== 0))) return { b: nb, mv: nmv, res: "draw" };
    return { b: nb, mv: nmv, res: "" };
  };
  const reset = (n = size, ord = order) => {
    recordedRef.current = "";
    let b = empty(n);
    let mv: { r: number; c: number; p: 1 | 2 }[] = [];
    setResult(""); setHintCell(null); setSeconds(0);
    if (ord === "second") {
      const out = cpuMove(b, mv);
      b = out.b; mv = out.mv;
    }
    setBoard(b); setMoves(mv);
  };
  const place = (r: number, c: number) => {
    if (result || board[r][c]) return;
    setHintCell(null);
    const b = board.map((row) => [...row]) as GBoard;
    b[r][c] = 1;
    const mv = [...moves, { r, c, p: 1 as const }];
    if (sound) beep(700, 0.05);
    if (gomokuWinnerN(b, size) === 1) { setBoard(b); setMoves(mv); setResult("win"); return; }
    if (b.every((row) => row.every((v) => v !== 0))) { setBoard(b); setMoves(mv); setResult("draw"); return; }
    const out = cpuMove(b, mv);
    setBoard(out.b); setMoves(out.mv);
    if (out.res) setResult(out.res);
  };
  const undo = () => {
    if (!moves.length) return;
    let nmv = [...moves];
    if (nmv[nmv.length - 1].p === 2) nmv = nmv.slice(0, -1);
    if (nmv.length && nmv[nmv.length - 1].p === 1) nmv = nmv.slice(0, -1);
    if (order === "second" && nmv.length === 1) nmv = [];
    const b = empty(size);
    nmv.forEach((m) => { b[m.r][m.c] = m.p; });
    setBoard(b); setMoves(nmv); setResult(""); recordedRef.current = "";
  };
  const showHint = () => {
    if (result) return;
    const cell = gomokuBestCell(board, size, 1.0, 1.0);
    if (cell.r >= 0) { setHintCell({ r: cell.r, c: cell.c }); if (sound) beep(1200, 0.06); }
  };
  const last = moves[moves.length - 1];
  const winCells = result === "win" || result === "lose" ? gomokuWinCells(board, size) : new Set<string>();
  const coord = (m: { r: number; c: number }) => `${String.fromCharCode(65 + m.c)}${m.r + 1}`;
  const resultText = result === "win" ? t("あなたの勝ち！") : result === "lose" ? t("CPUの勝ち…もう一度！") : result === "draw" ? t("引き分けです") : "";
  const cellPx = size === 13 ? 26 : 23;
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-2">
        <AppHeader title={t("五目並べ（vs CPU）")} />
        <span className={CHIP}>{result ? resultText : t("あなたの番")}</span>
        <span className={CHIP}><LucideGlyph name="timer" size={12} /> {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>
        <span className={CHIP}>{moves.length} {t("手")}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/70 p-2">
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("難易度")}
          <select className={SEL} value={diff} onChange={(e) => setDiff(e.target.value)}>
            <option value="easy">{t("弱い")}</option><option value="normal">{t("普通")}</option><option value="hard">{t("強い")}</option>
          </select></label>
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("手番")}
          <select className={SEL} value={order} onChange={(e) => { setOrder(e.target.value); reset(size, e.target.value); }}>
            <option value="first">{t("先手（黒）")}</option><option value="second">{t("後手（白）")}</option>
          </select></label>
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("盤面")}
          <select className={SEL} value={size} onChange={(e) => { const n = Number(e.target.value); setSize(n); reset(n, order); }}>
            <option value={13}>13×13</option><option value={15}>15×15</option>
          </select></label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={sound} onChange={setSound} label={t("音")} />{sound ? <I18nText jp={"音ON"} /> : <I18nText jp={"音OFF"} />}</label>
        <button className={BTN2} onClick={showHint}>{<I18nText jp={"ヒント"} />}</button>
        <button className={BTN2} onClick={undo} disabled={!moves.length}>{<I18nText jp={"待った"} />}</button>
        <button className={BTN} onClick={() => reset()}>{t("リセット")}</button>
      </div>
      <div className="text-sm text-slate-600 dark:text-slate-300">{order === "first" ? t("あなた＝黒。5つ並べれば勝ち。") : t("あなた＝白。5つ並べれば勝ち。")}</div>
      <div className="mx-auto w-fit max-w-full overflow-x-auto rounded-2xl bg-amber-100 p-2 shadow-inner ring-1 ring-amber-900/40">
        <div className="tap-dense grid w-fit gap-0" style={{ gridTemplateColumns: `repeat(${size + 1}, ${cellPx}px)` }}>
          <span />
          {Array.from({ length: size }, (_, c) => <span key={c} className="text-center text-[10px] font-bold text-amber-900">{String.fromCharCode(65 + c)}</span>)}
          {board.map((row, r) => (
            <div key={`row${r}`} className="contents">
              <span className="flex items-center justify-center text-[10px] font-bold text-amber-900">{r + 1}</span>
              {row.map((v, c) => (
                <button key={`${r}-${c}`} onClick={() => place(r, c)} className={`flex items-center justify-center border border-amber-700/40 ${hintCell && hintCell.r === r && hintCell.c === c ? "bg-emerald-300" : ""}`} style={{ height: cellPx, width: cellPx }}>
                  {v !== 0 && <span className={`rounded-full ${winCells.has(`${r},${c}`) ? "ring-4 ring-emerald-500" : last && last.r === r && last.c === c ? "ring-2 ring-rose-500" : ""} ${v === 1 ? (order === "first" ? "bg-slate-100 dark:bg-slate-900" : "bg-white ring-1 ring-slate-400") : (order === "first" ? "bg-white ring-1 ring-slate-400" : "bg-slate-100 dark:bg-slate-900")}`} style={{ height: cellPx - 5, width: cellPx - 5 }} />}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
      {result && (
        <div className="flex flex-col items-center gap-2">
          <div className="text-center text-lg font-bold text-emerald-300">{resultText}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("勝ちの5つは緑の輪で表示しています")}</div>
          <button className={BTN} onClick={() => reset()}>{t("もう一度対戦")}</button>
        </div>
      )}
      <div className="flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400">
        <span>{t("着手履歴：")}{moves.length ? moves.slice(-10).map((m) => `${m.p === 1 ? "●" : "○"}${coord(m)}`).join(" ") : t("まだありません")}</span>
        <span>{t("直近の結果：")}{hist.length ? hist.map((h) => h === "win" ? t("勝") : h === "lose" ? t("敗") : t("分")).join("・") : t("まだありません")}</span>
      </div>
      <StatsLine stats={stats} />
    </div>
  );
}

/* ---------------- 四目並べ ---------------- */
function c4Winner(b: (0 | 1 | 2)[][]): number {
  for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) {
    const v = b[r][c];
    if (!v) continue;
    for (const [dr, dc] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      let ok = true;
      for (let k = 1; k < 4; k++) {
        const rr = r + dr * k, cc = c + dc * k;
        if (rr < 0 || rr >= 6 || cc < 0 || cc >= 7 || b[rr][cc] !== v) { ok = false; break; }
      }
      if (ok) return v;
    }
  }
  return 0;
}
function c4WinCells(b: (0 | 1 | 2)[][]): Set<string> {
  const cells = new Set<string>();
  for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) {
    const v = b[r][c];
    if (!v) continue;
    for (const [dr, dc] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const line = [`${r},${c}`];
      let ok = true;
      for (let k = 1; k < 4; k++) {
        const rr = r + dr * k, cc = c + dc * k;
        if (rr < 0 || rr >= 6 || cc < 0 || cc >= 7 || b[rr][cc] !== v) { ok = false; break; }
        line.push(`${rr},${cc}`);
      }
      if (ok) line.forEach((k) => cells.add(k));
    }
  }
  return cells;
}
function c4Drop(b: (0 | 1 | 2)[][], col: number, player: 1 | 2): number {
  for (let r = 5; r >= 0; r--) if (!b[r][col]) { b[r][col] = player; return r; }
  return -1;
}
function c4Eval(b: (0 | 1 | 2)[][], player: 1 | 2): number {
  const opp = player === 1 ? 2 : 1;
  let score = 0;
  const winScore = (arr: number[]) => {
    const mine = arr.filter((v) => v === player).length;
    const theirs = arr.filter((v) => v === opp).length;
    if (mine && theirs) return 0;
    if (mine === 4) return 10000;
    if (theirs === 4) return -10000;
    return mine * mine * 10 - theirs * theirs * 9;
  };
  for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) {
    for (const [dr, dc] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const arr: number[] = [];
      for (let k = 0; k < 4; k++) {
        const rr = r + dr * k, cc = c + dc * k;
        if (rr < 0 || rr >= 6 || cc < 0 || cc >= 7) { arr.length = 0; break; }
        arr.push(b[rr][cc]);
      }
      if (arr.length === 4) score += winScore(arr);
    }
  }
  for (let r = 0; r < 6; r++) score += b[r][3] === player ? 6 : b[r][3] === opp ? -6 : 0;
  return score;
}
function c4AiCol(b: (0 | 1 | 2)[][], diff: string): number {
  const open = [0, 1, 2, 3, 4, 5, 6].filter((c) => !b[0][c]);
  if (!open.length) return -1;
  if (diff === "easy" && Math.random() < 0.5) return open[Math.floor(Math.random() * open.length)];
  for (const player of [2, 1] as const) {
    for (const c of open) {
      const t = b.map((row) => [...row]);
      if (c4Drop(t, c, player) >= 0 && c4Winner(t) === player) return c;
    }
  }
  if (diff === "hard") {
    let bestScore = -Infinity, bestCol = open[0];
    for (const c of open) {
      const t = b.map((row) => [...row]);
      c4Drop(t, c, 2);
      let worst = Infinity;
      const replies = [0, 1, 2, 3, 4, 5, 6].filter((x) => !t[0][x]);
      if (!replies.length) worst = c4Eval(t, 2);
      for (const rc of replies) {
        const t2 = t.map((row) => [...row]);
        c4Drop(t2, rc, 1);
        worst = Math.min(worst, c4Eval(t2, 2));
      }
      const s = worst + (3 - Math.abs(3 - c));
      if (s > bestScore) { bestScore = s; bestCol = c; }
    }
    return bestCol;
  }
  const pref = [3, 2, 4, 1, 5, 0, 6].filter((c) => open.includes(c));
  return pref[Math.floor(Math.random() * Math.min(3, pref.length))];
}
export function Connect4App() {
  const [diff, setDiff] = useLocal("webos.connect4.diff.v1", "normal");
  const [order, setOrder] = useLocal("webos.connect4.order.v1", "first");
  const [sound, setSound] = useLocal("webos.connect4.sound.v1", true);
  const [hist, setHist] = useLocal<string[]>("webos.connect4.history.v1", []);
  const emptyB = (): (0 | 1 | 2)[][] => Array.from({ length: 6 }, () => Array(7).fill(0) as (0 | 1 | 2)[]);
  const [board, setBoard] = useState<(0 | 1 | 2)[][]>(emptyB);
  const [moves, setMoves] = useState<{ col: number; p: 1 | 2 }[]>([]);
  const [result, setResult] = useState<"" | "win" | "lose" | "draw">("");
  const [hoverCol, setHoverCol] = useState(-1);
  const [hintCol, setHintCol] = useState(-1);
  const [lastPos, setLastPos] = useState("");
  const [session, setSession] = useLocal("webos.connect4.session.v1", { w: 0, l: 0, d: 0 });
  const [seconds, setSeconds] = useState(0);
  const { stats, recordResult } = useGameStats("connect4");
  const recordedRef = useRef("");
  useEffect(() => {
    if (!result) return;
    const mark = `${moves.length}:${result}`;
    if (recordedRef.current === mark) return;
    recordedRef.current = mark;
    recordResult(result);
    setHist((h) => [result, ...h].slice(0, 5));
    setSession((s) => result === "win" ? { ...s, w: s.w + 1 } : result === "lose" ? { ...s, l: s.l + 1 } : result === "draw" ? { ...s, d: (s.d ?? 0) + 1 } : s);
    if (sound) beep(result === "win" ? 1040 : 220, 0.2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);
  useEffect(() => {
    if (result || moves.length === 0) return;
    const iv = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(iv);
  }, [result, moves.length]);
  const reset = (ord = order) => {
    recordedRef.current = "";
    const b = emptyB();
    let mv: { col: number; p: 1 | 2 }[] = [];
    setResult(""); setHintCol(-1); setLastPos(""); setSeconds(0);
    if (ord === "second") {
      const col = c4AiCol(b, diff);
      if (col >= 0) { const r = c4Drop(b, col, 2); setLastPos(`${r},${col}`); mv = [{ col, p: 2 }]; }
    }
    setBoard(b); setMoves(mv);
  };
  const drop = (col: number) => {
    if (result) return;
    const b = board.map((row) => [...row]);
    const r = c4Drop(b, col, 1);
    if (r < 0) return;
    if (sound) beep(660, 0.05);
    setHintCol(-1);
    let mv = [...moves, { col, p: 1 as const }];
    setLastPos(`${r},${col}`);
    if (c4Winner(b) === 1) { setBoard(b); setMoves(mv); setResult("win"); return; }
    if (b[0].every((v) => v !== 0)) { setBoard(b); setMoves(mv); setResult("draw"); return; }
    const chosen = c4AiCol(b, diff);
    if (chosen >= 0) {
      const r2 = c4Drop(b, chosen, 2);
      setLastPos(`${r2},${chosen}`);
      mv = [...mv, { col: chosen, p: 2 as const }];
    }
    setBoard(b); setMoves(mv);
    if (c4Winner(b) === 2) setResult("lose");
    else if (b[0].every((v) => v !== 0)) setResult("draw");
  };
  const undo = () => {
    if (!moves.length) return;
    let nmv = [...moves];
    if (nmv[nmv.length - 1].p === 2) nmv = nmv.slice(0, -1);
    if (nmv.length && nmv[nmv.length - 1].p === 1) nmv = nmv.slice(0, -1);
    if (order === "second" && nmv.length === 1) nmv = [];
    const b = emptyB();
    nmv.forEach((m) => c4Drop(b, m.col, m.p));
    setBoard(b); setMoves(nmv); setResult(""); recordedRef.current = ""; setLastPos("");
  };
  const showHint = () => {
    if (result) return;
    for (const player of [1, 2] as const) {
      for (let c = 0; c < 7; c++) {
        const t = board.map((row) => [...row]);
        if (c4Drop(t, c, player) >= 0 && c4Winner(t) === player) { setHintCol(c); return; }
      }
    }
    setHintCol(c4AiCol(board, "hard"));
  };
  const winCells = result ? c4WinCells(board) : new Set<string>();
  const resultText = result === "win" ? t("あなたの勝ち！") : result === "lose" ? t("CPUの勝ち…") : result === "draw" ? t("引き分けです") : "";
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-2">
        <AppHeader title={t("四目並べ（vs CPU）")} />
        <span className={CHIP}>{result ? resultText : t("あなたの番")}</span>
        <span className={CHIP}><LucideGlyph name="timer" size={12} /> {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>
        <span className={CHIP}>{moves.length} {t("手")}</span>
        <span className={CHIP}>{t("この端末での対戦：")}{session.w}{t("勝")}-{session.l}{t("敗")}・{session.d ?? 0}{t("分")}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/70 p-2">
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("難易度")}
          <select className={SEL} value={diff} onChange={(e) => setDiff(e.target.value)}>
            <option value="easy">{t("弱い")}</option><option value="normal">{t("普通")}</option><option value="hard">{t("強い")}</option>
          </select></label>
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("手番")}
          <select className={SEL} value={order} onChange={(e) => { setOrder(e.target.value); reset(e.target.value); }}>
            <option value="first">{t("先手（赤）")}</option><option value="second">{t("後手（赤）")}</option>
          </select></label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={sound} onChange={setSound} label={t("音")} />{sound ? <I18nText jp={"音ON"} /> : <I18nText jp={"音OFF"} />}</label>
        <button className={BTN2} onClick={showHint}>{<I18nText jp={"ヒント"} />}</button>
        <button className={BTN2} onClick={undo} disabled={!moves.length}>{<I18nText jp={"待った"} />}</button>
        <button className={BTN} onClick={() => reset()}>{t("リセット")}</button>
      </div>
      <div className="text-sm text-slate-600 dark:text-slate-300">{t("あなた＝赤。列をクリックして落下。縦・横・斜め4つで勝ち。")}</div>
      <div className="mx-auto w-fit max-w-full rounded-2xl bg-sky-900 p-2 ring-1 ring-sky-500/40">
        <div className="mb-1 grid grid-cols-7 gap-1">
          {Array.from({ length: 7 }, (_, c) => (
            <div key={c} className={`flex h-6 items-center justify-center text-sm ${hoverCol === c || hintCol === c ? "text-amber-300" : "text-transparent"}`}>{hintCol === c ? "💡" : "▼"}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {board.map((row, r) => row.map((v, c) => (
            <button key={`${r}-${c}`} onClick={() => drop(c)} onMouseEnter={() => setHoverCol(c)} onMouseLeave={() => setHoverCol(-1)}
              className={`h-10 w-10 rounded-full sm:h-11 sm:w-11 ${winCells.has(`${r},${c}`) ? "ring-4 ring-emerald-300" : lastPos === `${r},${c}` ? "animate-pulse ring-2 ring-white" : ""} ${v === 1 ? "bg-rose-500" : v === 2 ? "bg-amber-400" : hoverCol === c ? "bg-sky-200" : "bg-slate-100"}`} />
          )))}
        </div>
      </div>
      {result && (
        <div className="flex flex-col items-center gap-2">
          <div className="text-center text-lg font-bold text-emerald-300">{resultText}</div>
          <button className={BTN} onClick={() => reset()}>{t("もう一度対戦")}</button>
        </div>
      )}
      <div className="flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400">
        <span>{t("着手履歴：")}{moves.length ? moves.map((m) => `${m.p === 1 ? "🔴" : "🟡"}${m.col + 1}`).join(" ") : t("まだありません")}</span>
        <span>{t("直近の結果：")}{hist.length ? hist.map((h) => h === "win" ? t("勝") : h === "lose" ? t("敗") : t("分")).join("・") : t("まだありません")}</span>
      </div>
      <StatsLine stats={stats} />
    </div>
  );
}

/* ---------------- フラッピー風 ---------------- */
const FLAPPY_DIFF: Record<string, { gap: number; speed: number; label: string }> = {
  easy: { gap: 130, speed: 1.9, label: "やさしい" },
  normal: { gap: 110, speed: 2.4, label: "普通" },
  hard: { gap: 92, speed: 3.0, label: "難しい" },
};
const FLAPPY_THEMES: Record<string, { sky: string; pipe: string; label: string }> = {
  day: { sky: "#0ea5e9", pipe: "#0369a1", label: "昼" },
  sunset: { sky: "#f97316", pipe: "#7c2d12", label: "夕方" },
  night: { sky: "#0f172a", pipe: "#334155", label: "夜" },
};
const FLAPPY_SKINS: Record<string, { color: string; label: string }> = {
  yellow: { color: "#fbbf24", label: "黄色" },
  pink: { color: "#f472b6", label: "ピンク" },
  green: { color: "#4ade80", label: "緑" },
  white: { color: "#f8fafc", label: "白" },
};
export function FlappyApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [diff, setDiff] = useLocal("webos.flappy.diff.v1", "normal");
  const [theme, setTheme] = useLocal("webos.flappy.theme.v1", "day");
  const [skin, setSkin] = useLocal("webos.flappy.skin.v1", "yellow");
  const [sound, setSound] = useLocal("webos.flappy.sound.v1", true);
  const [bestByDiff, setBestByDiff] = useLocal<Record<string, number>>("webos.flappy.bestbydiff.v1", {});
  const [scoreHist, setScoreHist] = useLocal<number[]>("webos.flappy.history.v1", []);
  const cfgRef = useRef({ diff, theme, skin, sound });
  cfgRef.current = { diff, theme, skin, sound };
  const state = useRef({ y: 150, v: 0, pipes: [] as { x: number; gap: number }[], score: 0, alive: false, started: false, paused: false, countdown: 0, recorded: false });
  const [score, setScore] = useState(0);
  const [paused, setPaused] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [isNewBest, setIsNewBest] = useState(false);
  const { stats, recordScore } = useGameStats("flappy", "webos.flappy.best");
  const best = stats.best ?? 0;
  const bestRef = useRef(best); bestRef.current = best;
  const recRef = useRef(recordScore); recRef.current = recordScore;
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let lastCountAt = 0;
    const loop = (ts: number) => {
      const s = state.current;
      const cfg = cfgRef.current;
      const d = FLAPPY_DIFF[cfg.diff] ?? FLAPPY_DIFF.normal;
      if (s.countdown > 0) {
        if (ts - lastCountAt > 700) {
          lastCountAt = ts;
          s.countdown -= 1;
          setCountdown(s.countdown);
          if (cfg.sound) beep(880, 0.08);
          if (s.countdown === 0) { s.started = true; s.alive = true; }
        }
      } else if (s.started && s.alive && !s.paused) {
        s.v += 0.45;
        s.y += s.v;
        for (const pipe of s.pipes) pipe.x -= d.speed;
        if (s.pipes.length === 0 || s.pipes[s.pipes.length - 1].x < 220) s.pipes.push({ x: 360, gap: 50 + Math.random() * 140 });
        s.pipes = s.pipes.filter((pipe) => pipe.x > -50);
        for (const pipe of s.pipes) {
          if (pipe.x < 62 && pipe.x > 18 && (s.y - 12 < pipe.gap || s.y + 12 > pipe.gap + d.gap)) s.alive = false;
          if (pipe.x <= 40 && pipe.x > 40 - d.speed - 0.5) { s.score++; setScore(s.score); if (cfg.sound) beep(1320, 0.07); }
        }
        if (s.y > 310 || s.y < 0) s.alive = false;
        if (!s.alive && !s.recorded) {
          s.recorded = true;
          recRef.current(s.score);
          setScoreHist((h) => [s.score, ...h].slice(0, 5));
          setBestByDiff((prev) => ({ ...prev, [cfg.diff]: Math.max(prev[cfg.diff] ?? 0, s.score) }));
          setIsNewBest(s.score > bestRef.current && bestRef.current > 0);
          if (cfg.sound) beep(200, 0.3, "sawtooth");
        }
      }
      const th = FLAPPY_THEMES[cfg.theme] ?? FLAPPY_THEMES.day;
      ctx.fillStyle = th.sky;
      ctx.fillRect(0, 0, 360, 320);
      ctx.fillStyle = th.pipe;
      for (const pipe of s.pipes) {
        ctx.fillRect(pipe.x, 0, 46, pipe.gap);
        ctx.fillRect(pipe.x, pipe.gap + d.gap, 46, 320 - pipe.gap - d.gap);
      }
      ctx.fillStyle = (FLAPPY_SKINS[cfg.skin] ?? FLAPPY_SKINS.yellow).color;
      ctx.beginPath();
      ctx.arc(50, s.y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "bold 20px sans-serif";
      ctx.fillText(String(s.score), 170, 30);
      if (s.countdown > 0) { ctx.font = "bold 48px sans-serif"; ctx.fillText(String(s.countdown), 165, 170); }
      else if (!s.started) { ctx.font = "16px sans-serif"; ctx.fillText(t("クリック / スペースでスタート"), 70, 160); }
      else if (s.paused) { ctx.font = "bold 24px sans-serif"; ctx.fillText(t("一時停止中"), 120, 160); }
      else if (!s.alive) { ctx.font = "bold 22px sans-serif"; ctx.fillText("GAME OVER", 110, 150); ctx.font = "14px sans-serif"; ctx.fillText(t("クリックでリトライ"), 120, 180); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const startRun = () => {
    const s = state.current;
    s.y = 150; s.v = 0; s.pipes = []; s.score = 0; s.recorded = false;
    setScore(0); setIsNewBest(false);
    s.started = false; s.alive = false; s.paused = false; setPaused(false);
    s.countdown = 3; setCountdown(3);
  };
  const flap = () => {
    const s = state.current;
    if (s.countdown > 0) return;
    if (!s.started) { startRun(); return; }
    if (s.paused) return;
    if (!s.alive) { startRun(); return; }
    s.v = -7.5;
    if (cfgRef.current.sound) beep(520, 0.04);
  };
  const togglePause = () => {
    const s = state.current;
    if (!s.started || !s.alive) return;
    s.paused = !s.paused;
    setPaused(s.paused);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space") { e.preventDefault(); flap(); }
      if (e.key === "p" || e.key === "P") togglePause();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const medal = score >= 30 ? t("プラチナ") : score >= 20 ? t("金メダル圏") : score >= 10 ? t("銀メダル圏") : score >= 5 ? t("銅メダル圏") : t("メダルまであと少し");
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-2">
        <AppHeader title={t("フラッピー風ゲーム")} />
        <span className={CHIP}>{t("スコア")}{score}</span>
        <span className={CHIP}>{t("ベスト")}{best}</span>
        <span className={CHIP}>{t("ベスト")}（{diff === "easy" ? t("やさしい") : diff === "hard" ? t("難しい") : t("普通")}）{bestByDiff[diff] ?? 0}</span>
        <span className={CHIP}>{medal}</span>
        {isNewBest && <span className="rounded-full bg-amber-500 px-2.5 py-1 text-xs font-bold text-slate-900">{<I18nText jp={"ベスト更新！"} />}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/70 p-2">
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("難易度")}
          <select className={SEL} value={diff} onChange={(e) => setDiff(e.target.value)}>
            <option value="easy">{t("やさしい")}</option><option value="normal">{t("普通")}</option><option value="hard">{t("難しい")}</option>
          </select></label>
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("テーマ")}
          <select className={SEL} value={theme} onChange={(e) => setTheme(e.target.value)}>
            <option value="day">{t("昼")}</option><option value="sunset">{t("夕方")}</option><option value="night">{t("夜")}</option>
          </select></label>
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("鳥の色")}
          <select className={SEL} value={skin} onChange={(e) => setSkin(e.target.value)}>
            <option value="yellow">{t("黄色")}</option><option value="pink">{t("ピンク")}</option><option value="green">{t("緑")}</option><option value="white">{t("白")}</option>
          </select></label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={sound} onChange={setSound} label={t("音")} />{sound ? <I18nText jp={"音ON"} /> : <I18nText jp={"音OFF"} />}</label>
        <button className={BTN2} onClick={togglePause}>{paused ? <I18nText jp={"再開"} /> : <I18nText jp={"一時停止"} />}</button>
        <button className={BTN2} onClick={startRun}>{t("↺ 最初から")}</button>
      </div>
      <div className="overflow-hidden rounded-2xl ring-1 ring-slate-600">
        <canvas ref={canvasRef} width={360} height={320} className="mx-auto h-auto w-full max-w-[360px] cursor-pointer" onPointerDown={flap} />
      </div>
      <button className="mx-auto w-full max-w-[360px] rounded-xl bg-amber-500 py-4 text-lg font-bold text-slate-900 active:bg-amber-400" onPointerDown={flap}>{countdown > 0 ? `${countdown}…` : <I18nText jp={"羽ばたく（タップ）"} />}</button>
      <div className="text-center text-sm text-slate-500 dark:text-slate-400">{t("スコア")}{score}{t("／ベスト")}{best}{t("（キャンバスやボタンへのタップで羽ばたく）")}</div>
      <div className="text-center text-xs text-slate-500 dark:text-slate-400">{t("直近5回のスコア：")}{scoreHist.length ? scoreHist.join("・") : t("まだありません")}（P{t("キーで一時停止")}）</div>
      <StatsLine stats={stats} showBest={false} />
    </div>
  );
}

/* ---------------- ポン ---------------- */
export function PongApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [target, setTarget] = useLocal("webos.pong.target.v1", 10);
  const [cpuDiff, setCpuDiff] = useLocal("webos.pong.diff.v1", "normal");
  const [mode, setMode] = useLocal("webos.pong.mode.v1", "cpu");
  const [paddleSize, setPaddleSize] = useLocal("webos.pong.paddle.v1", 60);
  const [sound, setSound] = useLocal("webos.pong.sound.v1", true);
  const [matchHist, setMatchHist] = useLocal<string[]>("webos.pong.history.v1", []);
  const cfgRef = useRef({ target, cpuDiff, mode, paddleSize, sound });
  cfgRef.current = { target, cpuDiff, mode, paddleSize, sound };
  const st = useRef({ bx: 200, by: 130, vx: 3, vy: 2, py: 100, cy: 100, ps: 0, cs: 0, on: false, winner: "", recorded: false, rally: 0, maxRally: 0 });
  const keysRef = useRef<Set<string>>(new Set());
  const { stats, recordResult } = useGameStats("pong");
  const recRef = useRef(recordResult);
  recRef.current = recordResult;
  const histRef = useRef(setMatchHist); histRef.current = setMatchHist;
  const [, setEndTick] = useState(0);
  const [scoreView, setScoreView] = useState({ ps: 0, cs: 0 });
  const [rallyView, setRallyView] = useState({ cur: 0, max: 0 });
  const [runningView, setRunningView] = useState(false);
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const loop = () => {
      const s = st.current;
      const cfg = cfgRef.current;
      const ph = cfg.paddleSize;
      const keys = keysRef.current;
      if (s.on) {
        if (keys.has("w")) s.py = Math.max(0, s.py - 5);
        if (keys.has("s")) s.py = Math.min(260 - ph, s.py + 5);
        if (cfg.mode === "2p") {
          if (keys.has("arrowup")) s.cy = Math.max(0, s.cy - 5);
          if (keys.has("arrowdown")) s.cy = Math.min(260 - ph, s.cy + 5);
        }
        s.bx += s.vx;
        s.by += s.vy;
        if (s.by < 6 || s.by > 254) s.vy *= -1;
        if (cfg.mode === "cpu") {
          const speed = cfg.cpuDiff === "easy" ? 1.6 : cfg.cpuDiff === "hard" ? 3.6 : 2.4;
          s.cy = Math.max(0, Math.min(260 - ph, s.cy + Math.sign(s.by - (s.cy + ph / 2)) * speed));
        }
        if (s.bx < 16 && s.vx < 0 && s.by > s.py && s.by < s.py + ph) { s.vx = Math.abs(s.vx) * 1.03; s.rally++; s.maxRally = Math.max(s.maxRally, s.rally); setRallyView({ cur: s.rally, max: s.maxRally }); if (cfg.sound) beep(660, 0.05); }
        if (s.bx > 384 && s.vx > 0 && s.by > s.cy && s.by < s.cy + ph) { s.vx = -Math.abs(s.vx) * 1.03; s.rally++; s.maxRally = Math.max(s.maxRally, s.rally); setRallyView({ cur: s.rally, max: s.maxRally }); if (cfg.sound) beep(660, 0.05); }
        if (s.bx < 0) {
          s.cs++; s.bx = 200; s.by = 130; s.vx = 3; s.rally = 0; setRallyView({ cur: 0, max: s.maxRally }); setScoreView({ ps: s.ps, cs: s.cs });
          if (s.cs >= cfg.target) {
            s.winner = cfg.mode === "2p" ? t("右プレイヤーの勝ち！") : t("CPUの勝ち…"); s.on = false; setRunningView(false);
            if (!s.recorded) { s.recorded = true; if (cfg.mode === "cpu") recRef.current("lose"); histRef.current((h) => [`${s.ps}-${s.cs} ${cfg.mode === "2p" ? t("右の勝ち") : t("敗")}`, ...h].slice(0, 5)); setEndTick((v) => v + 1); }
          }
        }
        if (s.bx > 400) {
          s.ps++; s.bx = 200; s.by = 130; s.vx = -3; s.rally = 0; setRallyView({ cur: 0, max: s.maxRally }); setScoreView({ ps: s.ps, cs: s.cs });
          if (s.ps >= cfg.target) {
            s.winner = cfg.mode === "2p" ? t("左プレイヤーの勝ち！") : t("あなたの勝ち！"); s.on = false; setRunningView(false);
            if (!s.recorded) { s.recorded = true; if (cfg.mode === "cpu") recRef.current("win"); histRef.current((h) => [`${s.ps}-${s.cs} ${cfg.mode === "2p" ? t("左の勝ち") : t("勝")}`, ...h].slice(0, 5)); setEndTick((v) => v + 1); }
          }
        }
      }
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, 400, 260);
      ctx.strokeStyle = "#334155";
      ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.moveTo(200, 0); ctx.lineTo(200, 260); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(6, s.py, 8, ph);
      ctx.fillRect(386, s.cy, 8, ph);
      ctx.beginPath();
      ctx.arc(s.bx, s.by, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = "bold 22px monospace";
      ctx.fillText(`${s.ps} : ${s.cs}`, 175, 28);
      ctx.font = "11px sans-serif";
      ctx.fillText(`${t("ボール速度")} x${(Math.abs(s.vx) / 3).toFixed(2)}`, 8, 252);
      if (s.winner) { ctx.font = "bold 22px sans-serif"; ctx.fillText(s.winner, 70, 130); ctx.font = "14px sans-serif"; ctx.fillText(t("クリックで再戦"), 150, 160); }
      else if (!s.on) { ctx.font = "14px sans-serif"; ctx.fillText(t("クリックで開始（{n}点先取）", { n: cfg.target }), 115, 160); }
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (typeof e.key === "string") keysRef.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => { if (typeof e.key === "string") keysRef.current.delete(e.key.toLowerCase()); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, []);
  const startMatch = () => {
    const s = st.current;
    s.ps = 0; s.cs = 0; s.bx = 200; s.by = 130; s.vx = 3; s.vy = 2; s.winner = ""; s.recorded = false; s.on = true; s.rally = 0; s.maxRally = 0;
    setScoreView({ ps: 0, cs: 0 }); setRallyView({ cur: 0, max: 0 }); setRunningView(true);
  };
  const toggleRun = () => {
    const s = st.current;
    if (s.winner) { startMatch(); return; }
    s.on = !s.on;
    setRunningView(s.on);
  };
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-2">
        <AppHeader title={t("ポン（vs CPU）")} />
        <span className={CHIP}>{scoreView.ps} : {scoreView.cs}（{target}{t("点先取")}）</span>
        <span className={CHIP}>{t("ラリー")} {rallyView.cur}（{t("最長")} {rallyView.max}）</span>
        <span className={CHIP}>{mode === "2p" ? t("2人対戦") : t("CPU対戦")}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/70 p-2">
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("勝利点数")}
          <select className={SEL} value={target} onChange={(e) => setTarget(Number(e.target.value))}>
            <option value={5}>5</option><option value={10}>10</option><option value={15}>15</option>
          </select></label>
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("モード")}
          <select className={SEL} value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="cpu">{t("CPU対戦")}</option><option value="2p">{t("2人対戦")}</option>
          </select></label>
        {mode === "cpu" && (
          <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("CPUの強さ")}
            <select className={SEL} value={cpuDiff} onChange={(e) => setCpuDiff(e.target.value)}>
              <option value="easy">{t("弱い")}</option><option value="normal">{t("普通")}</option><option value="hard">{t("強い")}</option>
            </select></label>
        )}
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("パドルの長さ")}
          <select className={SEL} value={paddleSize} onChange={(e) => setPaddleSize(Number(e.target.value))}>
            <option value={44}>{t("短い")}</option><option value={60}>{t("普通")}</option><option value={80}>{t("長い")}</option>
          </select></label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={sound} onChange={setSound} label={t("音")} />{sound ? <I18nText jp={"音ON"} /> : <I18nText jp={"音OFF"} />}</label>
        <button className={BTN2} onClick={toggleRun}>{runningView ? <I18nText jp={"一時停止"} /> : <I18nText jp={"開始・再開"} />}</button>
        <button className={BTN} onClick={startMatch}>{t("↺ 再戦")}</button>
      </div>
      <div className="overflow-hidden rounded-2xl ring-1 ring-slate-600">
        <canvas ref={canvasRef} width={400} height={260} className="mx-auto h-auto w-full max-w-[400px] touch-none"
          onPointerMove={(e) => { const rect = e.currentTarget.getBoundingClientRect(); st.current.py = Math.max(0, Math.min(260 - cfgRef.current.paddleSize, ((e.clientY - rect.top) / rect.height) * 260 - cfgRef.current.paddleSize / 2)); }}
          onPointerDown={toggleRun} />
      </div>
      <div className="text-center text-sm text-slate-500 dark:text-slate-400">{mode === "2p" ? t("左はW/Sキー、右は↑/↓キーでも動かせます。マウス／指は左パドル。") : t("マウス／指か、W/S・↑/↓キーで左パドルを移動。クリックで開始・停止。")}</div>
      <div className="text-center text-xs text-slate-500 dark:text-slate-400">{t("試合結果の履歴：")}{matchHist.length ? matchHist.join("／") : t("まだありません")}</div>
      <StatsLine stats={stats} />
    </div>
  );
}

/* ---------------- もぐらたたき ---------------- */
const MOLE_DIFF: Record<string, { sec: number; spawn: number; label: string }> = {
  easy: { sec: 40, spawn: 900, label: "やさしい" },
  normal: { sec: 30, spawn: 750, label: "普通" },
  hard: { sec: 20, spawn: 550, label: "難しい" },
};
type MoleCell = { kind: "mole" | "bomb"; id: number };
export function MoleApp() {
  const [diff, setDiff] = useLocal("webos.mole.diff.v1", "normal");
  const [gridSize, setGridSize] = useLocal("webos.mole.grid.v1", 3);
  const [sound, setSound] = useLocal("webos.mole.sound.v1", true);
  const [scoreHist, setScoreHist] = useLocal<number[]>("webos.mole.history.v1", []);
  const [cells, setCells] = useState<Record<number, MoleCell>>({});
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [spawned, setSpawned] = useState(0);
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [leftMs, setLeftMs] = useState(0);
  const [phase, setPhase] = useState<"idle" | "run" | "pause" | "done">("idle");
  const [isNewBest, setIsNewBest] = useState(false);
  const { stats, recordScore } = useGameStats("mole", "webos.mole.best");
  const best = stats.best ?? 0;
  const bestRef = useRef(best); bestRef.current = best;
  const endAtRef = useRef(0);
  const remainRef = useRef(0);
  const idRef = useRef(0);
  const scoreRef = useRef(0);
  const cfg = MOLE_DIFF[diff] ?? MOLE_DIFF.normal;
  const holeCount = gridSize * gridSize;
  const totalMs = cfg.sec * 1000;
  // Spawn loop
  useEffect(() => {
    if (phase !== "run") return;
    const spawnOne = () => {
      const idx = Math.floor(Math.random() * holeCount);
      const kind: "mole" | "bomb" = Math.random() < 0.15 ? "bomb" : "mole";
      const id = ++idRef.current;
      setCells((prev) => ({ ...prev, [idx]: { kind, id } }));
      if (kind === "mole") setSpawned((v) => v + 1);
      window.setTimeout(() => {
        setCells((prev) => (prev[idx]?.id === id ? Object.fromEntries(Object.entries(prev).filter(([k]) => Number(k) !== idx)) as Record<number, MoleCell> : prev));
      }, Math.max(350, cfg.spawn - 120));
    };
    spawnOne();
    const iv = window.setInterval(spawnOne, cfg.spawn);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, diff, gridSize]);
  // Countdown loop
  useEffect(() => {
    if (phase !== "run") return;
    endAtRef.current = Date.now() + remainRef.current;
    const iv = window.setInterval(() => {
      const left = Math.max(0, endAtRef.current - Date.now());
      remainRef.current = left;
      setLeftMs(left);
      if (left <= 0) {
        clearInterval(iv);
        setCells({});
        setPhase("done");
        recordScore(scoreRef.current);
        setIsNewBest(scoreRef.current > bestRef.current && bestRef.current > 0);
        setScoreHist((h) => [scoreRef.current, ...h].slice(0, 5));
        if (sound) beep(1040, 0.2);
      }
    }, 100);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase === "run"]);
  const start = () => {
    idRef.current = 0;
    scoreRef.current = 0;
    setScore(0); setCombo(0); setMaxCombo(0); setSpawned(0); setHits(0); setMisses(0); setCells({}); setIsNewBest(false);
    remainRef.current = totalMs;
    setLeftMs(totalMs);
    setPhase("run");
  };
  const togglePause = () => {
    if (phase === "run") { setPhase("pause"); }
    else if (phase === "pause") { setPhase("run"); }
  };
  const whack = (i: number) => {
    if (phase !== "run") return;
    const cell = cells[i];
    if (!cell) { setCombo(0); setMisses((m) => m + 1); return; }
    setCells((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => Number(k) !== i)) as Record<number, MoleCell>);
    if (cell.kind === "bomb") {
      scoreRef.current = Math.max(0, scoreRef.current - 3);
      setScore(scoreRef.current);
      setCombo(0);
      if (sound) beep(160, 0.25, "sawtooth");
    } else {
      const nc = combo + 1;
      setCombo(nc);
      setMaxCombo((m) => Math.max(m, nc));
      scoreRef.current += nc >= 5 ? 2 : 1;
      setScore(scoreRef.current);
      setHits((h) => h + 1);
      if (sound) beep(nc >= 5 ? 1180 : 880, 0.06);
    }
  };
  const hitRate = spawned ? Math.round((hits / spawned) * 100) : 0;
  const rank = phase === "done" ? (score >= 25 ? t("もぐらマスター") : score >= 18 ? t("名人級") : score >= 12 ? t("上級者") : score >= 6 ? t("中級者") : t("見習い")) : "";
  const leftSec = Math.ceil(leftMs / 1000);
  const progress = phase === "idle" ? 0 : Math.max(0, Math.min(100, (leftMs / totalMs) * 100));
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-2">
        <AppHeader title={t("もぐらたたき")} />
        <span className={CHIP}>{t("残り")}{leftSec} {t("秒")}</span>
        <span className={CHIP}>{t("スコア")}{score}</span>
        <span className={CHIP}>{t("コンボ")} ×{combo}</span>
        <span className={CHIP}>{t("ベスト")}{best}</span>
        {isNewBest && <span className="rounded-full bg-amber-500 px-2.5 py-1 text-xs font-bold text-slate-900">{<I18nText jp={"ベスト更新！"} />}</span>}
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className={`h-full transition-all ${progress < 25 ? "bg-rose-500" : "bg-emerald-500"}`} style={{ width: `${progress}%` }} />
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/70 p-2">
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("難易度")}
          <select className={SEL} value={diff} disabled={phase === "run"} onChange={(e) => setDiff(e.target.value)}>
            <option value="easy">{t("やさしい（40秒）")}</option><option value="normal">{t("普通（30秒）")}</option><option value="hard">{t("難しい（20秒）")}</option>
          </select></label>
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("穴の数")}
          <select className={SEL} value={gridSize} disabled={phase === "run"} onChange={(e) => setGridSize(Number(e.target.value))}>
            <option value={3}>3×3</option><option value={4}>4×4</option>
          </select></label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={sound} onChange={setSound} label={t("音")} />{sound ? <I18nText jp={"音ON"} /> : <I18nText jp={"音OFF"} />}</label>
        <button className={BTN} onClick={start} disabled={phase === "run"}>{t("スタート")}</button>
        {(phase === "run" || phase === "pause") && <button className={BTN2} onClick={togglePause}>{phase === "run" ? <I18nText jp={"一時停止"} /> : <I18nText jp={"再開"} />}</button>}
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400">
        <span>{t("ヒット率：")}{spawned ? `${hitRate}%（${hits}/${spawned}）` : t("まだありません")}</span>
        <span>{t("はずれ")} {misses}</span>
        <span>{t("最大コンボ：")}×{maxCombo}</span>
        <span>{<I18nText jp={"爆弾は叩くと-3点"} />}</span>
        <span>{t("直近のスコア：")}{scoreHist.length ? scoreHist.join("・") : t("まだありません")}</span>
      </div>
      <div className={`mx-auto grid w-full gap-2 ${gridSize === 3 ? "max-w-[340px] grid-cols-3" : "max-w-[380px] grid-cols-4"}`}>
        {Array.from({ length: holeCount }, (_, i) => {
          const cell = cells[i];
          return (
            <button key={i} onPointerDown={() => whack(i)}
              className={`flex items-center justify-center rounded-xl ${gridSize === 3 ? "h-20 text-4xl" : "h-16 text-3xl"} ${cell ? (cell.kind === "bomb" ? "bg-rose-900" : "bg-amber-600") : "bg-slate-100 dark:bg-slate-800"}`}>
              {cell ? (cell.kind === "bomb" ? "💣" : "🦔") : "🕳️"}
            </button>
          );
        })}
      </div>
      {phase === "done" && (
        <div className="rounded-xl bg-slate-800/70 p-3 text-center">
          <div className="text-lg font-bold text-emerald-300">{t("終了！スコア")}{score}</div>
          <div className="mt-1 text-sm">{t("称号：")}{rank}／{t("ヒット率")} {hitRate}%／{t("最大コンボ")} ×{maxCombo}／{t("はずれ")} {misses}</div>
          <button className={`${BTN} mt-2`} onClick={start}>{t("↺ 最初から")}</button>
        </div>
      )}
      <StatsLine stats={stats} showBest={false} />
    </div>
  );
}

/* ---------------- スロット ---------------- */
const SLOT_SYMS = ["🍒", "🍋", "🔔", "⭐", "💎", "7️⃣"];
interface SlotHistItem { at: number; bet: number; win: number; reels: string }
export function SlotsApp() {
  const [reels, setReels] = useState(["🍒", "🍋", "🔔"]);
  const [credits, setCredits] = useLocal("webos.slots.credits", 100);
  const [bet, setBet] = useLocal("webos.slots.bet.v1", 10);
  const [sound, setSound] = useLocal("webos.slots.sound.v1", true);
  const [manual, setManual] = useLocal("webos.slots.manual.v1", false);
  const [totalSpins, setTotalSpins] = useLocal("webos.slots.spins.v1", 0);
  const [slotTotals, setSlotTotals] = useLocal("webos.slots.totals.v1", { spins: 0, wagered: 0, won: 0, wins: 0 });
  const [slotHist, setSlotHist] = useLocal<SlotHistItem[]>("webos.slots.history.v1", []);
  const [bigWins, setBigWins] = useLocal<SlotHistItem[]>("webos.slots.bigwins.v1", []);
  const [daily, setDaily] = useLocal("webos.slots.daily.v1", "");
  const { stats, recordResult } = useGameStats("slots");
  const [msg, setMsg] = useState("");
  const [spinning, setSpinning] = useState(false);
  const [stopped, setStopped] = useState<boolean[]>([true, true, true]);
  const [autoLeft, setAutoLeft] = useState(0);
  const [autoCount, setAutoCount] = useState(10);
  const [lastDelta, setLastDelta] = useState<number | null>(null);
  const timers = useRef<number[]>([]);
  const finalRef = useRef<string[]>([]);
  const spinningRef = useRef(false);
  const stoppedRef = useRef<boolean[]>([true, true, true]);
  const creditsRef = useRef(credits); creditsRef.current = credits;
  useEffect(() => () => { timers.current.forEach((x) => { clearInterval(x); clearTimeout(x); }); }, []);
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
  const canDaily = daily !== todayStr();
  const finishSpin = (final: string[]) => {
    spinningRef.current = false;
    setSpinning(false);
    const [a, b, c] = final;
    let base = 0;
    if (a === b && b === c) base = a === "7️⃣" ? 777 : a === "💎" ? 300 : 100;
    else if (a === b || b === c || a === c) base = 20;
    const win = base * (bet / 10);
    setLastDelta(win - bet);
    setTotalSpins((v) => v + 1);
    setSlotTotals((v) => ({ spins: v.spins + 1, wagered: v.wagered + bet, won: v.won + win, wins: v.wins + (win > 0 ? 1 : 0) }));
    const item: SlotHistItem = { at: Date.now(), bet, win, reels: final.join("") };
    setSlotHist((h) => [item, ...h].slice(0, 8));
    if (win >= 300) setBigWins((h) => [item, ...h].slice(0, 5));
    if (win) {
      setCredits((cr) => cr + win);
      setMsg(t("{win} クレジット獲得！", { win }));
      if (sound) { beep(1040, 0.2); if (win >= 300) beep(1318, 0.3, "sine", 0.15, 0.15); }
      recordResult("win");
    } else {
      setMsg(t("はずれ…"));
      if (sound) beep(220, 0.12, "sawtooth");
      recordResult("lose");
    }
  };
  const stopReel = (i: number) => {
    if (!spinningRef.current || stoppedRef.current[i]) return;
    stoppedRef.current = stoppedRef.current.map((v, j) => (j === i ? true : v));
    setStopped([...stoppedRef.current]);
    setReels((prev) => prev.map((r, j) => (j === i ? finalRef.current[i] : r)));
    if (sound) beep(500 + i * 120, 0.06);
    if (stoppedRef.current.every(Boolean)) finishSpin(finalRef.current);
  };
  const spin = () => {
    if (spinningRef.current || creditsRef.current < bet) return;
    setCredits((c) => c - bet);
    spinningRef.current = true;
    setSpinning(true);
    setMsg("…");
    setLastDelta(null);
    const final = [0, 1, 2].map(() => SLOT_SYMS[Math.floor(Math.random() * SLOT_SYMS.length)]);
    finalRef.current = final;
    stoppedRef.current = [false, false, false];
    setStopped([false, false, false]);
    [0, 1, 2].forEach((i) => {
      const iv = window.setInterval(() => {
        if (!stoppedRef.current[i]) setReels((prev) => prev.map((r, j) => (j === i ? SLOT_SYMS[Math.floor(Math.random() * SLOT_SYMS.length)] : r)));
      }, 80);
      timers.current.push(iv);
      if (!manual) {
        timers.current.push(window.setTimeout(() => { clearInterval(iv); stopReel(i); }, 500 + i * 400));
      } else {
        timers.current.push(window.setTimeout(() => clearInterval(iv), 60000));
      }
    });
  };
  const spinRef = useRef(spin); spinRef.current = spin;
  useEffect(() => {
    if (autoLeft <= 0 || spinning) return;
    if (creditsRef.current < bet) { setAutoLeft(0); return; }
    const to = window.setTimeout(() => { setAutoLeft((v) => v - 1); spinRef.current(); }, 450);
    return () => clearTimeout(to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLeft, spinning]);
  const claimDaily = () => {
    if (!canDaily) return;
    setDaily(todayStr());
    setCredits((c) => c + 100);
    setMsg(t("デイリーボーナス +100！"));
    if (sound) beep(1174, 0.2);
  };
  const payTable: [string, number][] = [["7️⃣7️⃣7️⃣", 777], ["💎💎💎", 300], [t("その他3つ揃い"), 100], [t("2つ揃い"), 20]];
  const slotNet = slotTotals.won - slotTotals.wagered;
  const slotWinRate = slotTotals.spins ? Math.round((slotTotals.wins / slotTotals.spins) * 100) : 0;
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <AppHeader title={t("スロットマシン")} />
        <span className={CHIP}><LucideGlyph name="coins" size={13} /> {credits}</span>
        <span className={CHIP}>{t("総スピン")} {totalSpins}</span>
        <span className={CHIP}>{t("勝率")} {slotWinRate}%</span>
        {lastDelta !== null && <span className={CHIP}>{lastDelta >= 0 ? `+${lastDelta}` : `${lastDelta}`}</span>}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl bg-slate-800/70 p-2">
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("ベット")}
          <select className={SEL} value={bet} disabled={spinning} onChange={(e) => setBet(Number(e.target.value))}>
            <option value={10}>10</option><option value={50}>50</option><option value={100}>100</option>
          </select></label>
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
          <Switch checked={manual} disabled={spinning} onChange={(v) => setManual(v)} />
          {t("手動ストップ")}
        </label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={sound} onChange={setSound} label={t("音")} />{sound ? <I18nText jp={"音ON"} /> : <I18nText jp={"音OFF"} />}</label>
        <button className={BTN2} onClick={claimDaily} disabled={!canDaily}>{canDaily ? <I18nText jp={"デイリーボーナス +100"} /> : <I18nText jp={"本日分は受取済み"} />}</button>
      </div>
      <div className="text-center">
        <div className="flex justify-center gap-2 text-5xl sm:text-6xl">
          {reels.map((r, i) => (
            <button key={i} onClick={() => manual && stopReel(i)} className={`rounded-xl px-3 py-3 ring-1 sm:px-4 ${spinning && !stopped[i] ? "bg-slate-700 ring-amber-400" : "bg-slate-100 dark:bg-slate-800 ring-slate-300 dark:ring-slate-700"}`}>{r}</button>
          ))}
        </div>
        <div className="mt-2 h-6 font-semibold">{msg || t("スピン1回 = {bet}クレジット", { bet })}</div>
        <div className="flex flex-wrap justify-center gap-2">
          <button className={BTN} onClick={spin} disabled={spinning || credits < bet}>{t("スピン（{bet}）", { bet })}</button>
          {manual && spinning && <button className={BTN2} onClick={() => { stopReel(0); stopReel(1); stopReel(2); }}>{t("全部止める")}</button>}
          <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("オート")}
            <select className={SEL} value={autoCount} onChange={(e) => setAutoCount(Number(e.target.value))}>
              <option value={5}>5{t("回")}</option><option value={10}>10{t("回")}</option><option value={20}>20{t("回")}</option>
            </select></label>
          <button className={BTN2} onClick={() => (autoLeft > 0 ? setAutoLeft(0) : setAutoLeft(autoCount))} disabled={spinning && autoLeft === 0}>{autoLeft > 0 ? t("オート停止（残り{n}回）", { n: autoLeft }) : t("オートスピン開始")}</button>
        </div>
        {credits < bet && (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            <span className="text-sm text-rose-300">{t("クレジット不足です（ベット{bet}が必要）", { bet })}</span>
            <button className={BTN2} onClick={() => setCredits(100)}>{t("クレジット補充（100に戻す）")}</button>
          </div>
        )}
      </div>
      <div className="mx-auto w-full max-w-md rounded-xl bg-slate-800/70 p-3">
        <div className="mb-1 text-sm font-semibold">{t("ペイテーブル（ベット10の場合）")}</div>
        <div className="flex flex-col gap-0.5 text-sm">
          {payTable.map(([label, val]) => (
            <div key={label} className="flex justify-between"><span>{label}</span><span className="font-mono">{val * (bet / 10)}</span></div>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-500">{t("配当はベット額に比例します")}</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl bg-slate-800/70 p-3">
          <div className="mb-1 text-sm font-semibold">{t("収支履歴")}</div>
          <div className="mb-1 flex justify-between border-b border-slate-700 pb-1 text-xs font-semibold"><span>{t("総スピン")} {slotTotals.spins}</span><span className={slotNet > 0 ? "text-emerald-300" : slotNet < 0 ? "text-rose-300" : ""}>{slotNet > 0 ? `+${slotNet}` : slotNet}</span></div>
          {slotHist.length === 0 && <p className="text-xs text-slate-500">{t("まだありません")}</p>}
          {slotHist.map((h, i) => (
            <div key={i} className="flex justify-between text-xs"><span>{h.reels}</span><span>{t("ベット")}{h.bet}</span><span className={h.win ? "text-emerald-300" : "text-slate-500 dark:text-slate-400"}>{h.win ? `+${h.win}` : t("はずれ")}</span></div>
          ))}
        </div>
        <div className="rounded-xl bg-slate-800/70 p-3">
          <div className="mb-1 text-sm font-semibold">{t("大当たり履歴")}</div>
          {bigWins.length === 0 && <p className="text-xs text-slate-500">{t("まだありません")}</p>}
          {bigWins.map((h, i) => (
            <div key={i} className="flex justify-between text-xs"><span>{h.reels}</span><span className="text-amber-300">+{h.win}</span><span className="text-slate-500">{new Date(h.at).toLocaleDateString()}</span></div>
          ))}
        </div>
      </div>
      <StatsLine stats={stats} />
    </div>
  );
}

/* ---------------- ブラックジャック ---------------- */
type BJCard = { s: string; v: number; label: string };
function bjDeck(): BJCard[] {
  const suits = ["spade", "heart", "diamond", "club"];
  const cards: BJCard[] = [];
  for (const s of suits) for (let n = 1; n <= 13; n++) {
    cards.push({ s, v: Math.min(n, 10), label: n === 1 ? "A" : n === 11 ? "J" : n === 12 ? "Q" : n === 13 ? "K" : String(n) });
  }
  return cards.sort(() => Math.random() - 0.5);
}
function bjShoe(decks: number): BJCard[] {
  const all: BJCard[] = [];
  for (let i = 0; i < decks; i++) all.push(...bjDeck());
  return all.sort(() => Math.random() - 0.5);
}
function bjScore(hand: BJCard[]): number {
  let total = hand.reduce((sum, c) => sum + c.v, 0);
  let aces = hand.filter((c) => c.label === "A").length;
  while (total + 10 <= 21 && aces > 0) { total += 10; aces--; }
  return total;
}
function bjIsSoft(hand: BJCard[]): boolean {
  const raw = hand.reduce((sum, c) => sum + c.v, 0);
  return hand.some((c) => c.label === "A") && bjScore(hand) !== raw;
}
function bjCountValue(c: BJCard): number {
  if (c.v >= 10 || c.label === "A") return -1;
  if (c.v >= 2 && c.v <= 6) return 1;
  return 0;
}
type BJExtra = { bj: number; busts: number; doubles: number; bestStreak: number; biggestWin: number; curStreak: number };
type BJHist = { res: string; delta: number; ps: number; ds: number };
export function BlackjackApp() {
  const [shoe, setShoe] = useState<BJCard[]>(() => bjShoe(1));
  const [seen, setSeen] = useState<BJCard[]>([]);
  const [player, setPlayer] = useState<BJCard[]>([]);
  const [dealer, setDealer] = useState<BJCard[]>([]);
  const [phase, setPhase] = useState<"idle" | "play" | "done">("idle");
  const [msg, setMsg] = useState(t("配るボタンで開始"));
  const [bet, setBet] = useState(0);
  const [lastDelta, setLastDelta] = useState<number | null>(null);
  const [resultKind, setResultKind] = useState("");
  const [shuffled, setShuffled] = useState(false);
  const [chips, setChips] = useLocal("webos.blackjack.chips.v1", 1000);
  const [betSel, setBetSel] = useLocal("webos.blackjack.bet.v1", 25);
  const [decks, setDecks] = useLocal("webos.blackjack.decks.v1", 1);
  const [rule, setRule] = useLocal("webos.blackjack.rule.v1", "stand");
  const [sound, setSound] = useLocal("webos.blackjack.sound.v1", true);
  const [hist, setHist] = useLocal<BJHist[]>("webos.blackjack.history.v1", []);
  const [extra, setExtra] = useLocal<BJExtra>("webos.blackjack.extra.v1", { bj: 0, busts: 0, doubles: 0, bestStreak: 0, biggestWin: 0, curStreak: 0 });
  const [daily, setDaily] = useLocal("webos.blackjack.daily.v1", "");
  const [legacyWins] = useLocal("webos.blackjack.wins", 0);
  const [legacyGames] = useLocal("webos.blackjack.games", 0);
  // One-time carry-over of the old per-game counters, done before the
  // stats hook reads the store (idempotent; pushes were not separated
  // before, so they land in losses — noted in the progress log).
  if (legacyGames > 0) seedGameStats("blackjack", { wins: legacyWins, losses: Math.max(0, legacyGames - legacyWins), plays: legacyGames });
  const { stats, recordResult } = useGameStats("blackjack");
  const wins = stats.wins;
  const games = stats.plays;
  const today = new Date().toDateString();
  const canDaily = daily !== today;
  const ps = player.length ? bjScore(player) : 0;
  const ds = dealer.length ? bjScore(dealer) : 0;
  const soft = player.length ? bjIsSoft(player) : false;
  const runningCount = seen.reduce((sum, c) => sum + bjCountValue(c), 0);
  const decksLeft = Math.max(0.5, shoe.length / 52);
  const trueCount = Math.round((runningCount / decksLeft) * 10) / 10;
  const bustPct = phase === "play" && shoe.length ? Math.round((shoe.filter((c) => bjScore([...player, c]) > 21).length / shoe.length) * 100) : 0;
  const firstAction = phase === "play" && player.length === 2;
  const winRate = games ? Math.round((wins / games) * 100) : 0;
  const advice = (): string => {
    if (phase !== "play" || !dealer.length) return "";
    const up = dealer[0].label === "A" ? 11 : dealer[0].v;
    if (soft) {
      if (ps >= 19) return t("おすすめ：スタンド");
      if (ps === 18) return up >= 9 ? t("おすすめ：ヒット") : t("おすすめ：スタンド");
      return t("おすすめ：ヒット");
    }
    if (ps >= 17) return t("おすすめ：スタンド");
    if (ps <= 11) {
      if (ps >= 9 && up >= 3 && up <= 6 && firstAction && chips >= bet) return t("おすすめ：ダブルダウン");
      return t("おすすめ：ヒット");
    }
    if (ps >= 13 && ps <= 16) return up >= 2 && up <= 6 ? t("おすすめ：スタンド") : t("おすすめ：ヒット");
    if (ps === 12) return up >= 4 && up <= 6 ? t("おすすめ：スタンド") : t("おすすめ：ヒット");
    return t("おすすめ：ヒット");
  };
  const finish = (kind: "win" | "lose" | "draw" | "bj" | "bust" | "surrender" | "dealerBust", curBet: number, finalDealer: BJCard[], finalPlayer: BJCard[], extraSeen: BJCard[]) => {
    let profit = -curBet;
    if (kind === "win" || kind === "dealerBust") profit = curBet;
    else if (kind === "bj") profit = Math.floor(curBet * 1.5);
    else if (kind === "draw") profit = 0;
    else if (kind === "surrender") profit = -(curBet - Math.floor(curBet / 2));
    setChips((c) => c + curBet + profit);
    setLastDelta(profit);
    setResultKind(kind);
    setPhase("done");
    setSeen((s) => [...s, ...extraSeen]);
    if (kind === "bj") setMsg(t("ブラックジャック！ +{n}チップ", { n: profit }));
    else if (kind === "dealerBust") setMsg(t("ディーラーがバースト！あなたの勝ち +{n}チップ", { n: profit }));
    else if (kind === "win") setMsg(t("あなたの勝ち +{n}チップ", { n: profit }));
    else if (kind === "draw") setMsg(t("引き分け（プッシュ）ベット返却"));
    else if (kind === "bust") setMsg(t("バースト…ディーラーの勝ち"));
    else if (kind === "surrender") setMsg(t("サレンダーしました（ベット半額返却）"));
    else setMsg(t("ディーラーの勝ち"));
    recordResult(kind === "win" || kind === "bj" || kind === "dealerBust" ? "win" : kind === "draw" ? "draw" : "lose");
    setHist((h) => [{ res: kind, delta: profit, ps: bjScore(finalPlayer), ds: bjScore(finalDealer) }, ...h].slice(0, 10));
    setExtra((e) => {
      const won = kind === "win" || kind === "bj" || kind === "dealerBust";
      const ns = won ? e.curStreak + 1 : kind === "draw" ? e.curStreak : 0;
      return {
        ...e,
        bj: e.bj + (kind === "bj" ? 1 : 0),
        busts: e.busts + (kind === "bust" ? 1 : 0),
        curStreak: ns,
        bestStreak: Math.max(e.bestStreak, ns),
        biggestWin: Math.max(e.biggestWin, profit),
      };
    });
    if (sound) beep(kind === "win" || kind === "bj" || kind === "dealerBust" ? 1040 : kind === "draw" ? 660 : 220, 0.2);
  };
  const deal = () => {
    if (chips < betSel) { setMsg(t("チップが不足しています")); return; }
    let s = shoe;
    let sn = seen;
    if (s.length < 15) { s = bjShoe(decks); sn = []; setShuffled(true); } else setShuffled(false);
    const p = [s[0], s[2]];
    const d = [s[1], s[3]];
    setPlayer(p);
    setDealer(d);
    setShoe(s.slice(4));
    setSeen([...sn, p[0], p[1], d[0]]);
    setChips((c) => c - betSel);
    setBet(betSel);
    setLastDelta(null);
    setResultKind("");
    if (sound) beep(700, 0.06);
    const pBJ = bjScore(p) === 21;
    const dBJ = bjScore(d) === 21;
    if (pBJ || dBJ) {
      // Reveal the hole card for counting and settle naturals immediately.
      if (pBJ && dBJ) finish("draw", betSel, d, p, [d[1]]);
      else if (dBJ) finish("lose", betSel, d, p, [d[1]]);
      else finish("bj", betSel, d, p, [d[1]]);
      return;
    }
    setPhase("play");
    setMsg(t("ヒットかスタンドを選んでください"));
  };
  const hit = () => {
    if (phase !== "play" || !shoe.length) return;
    const p = [...player, shoe[0]];
    const rest = shoe.slice(1);
    setPlayer(p);
    setShoe(rest);
    setSeen((s) => [...s, shoe[0]]);
    if (sound) beep(760, 0.05);
    if (bjScore(p) > 21) finish("bust", bet, dealer, p, [dealer[1]]);
  };
  const resolveDealer = (curBet: number, pHand: BJCard[]) => {
    const d = [...dealer];
    const rest = [...shoe];
    const drawn: BJCard[] = [d[1]];
    const dealerHits = () => {
      const sc = bjScore(d);
      if (sc < 17) return true;
      if (sc === 17 && rule === "hitsoft" && bjIsSoft(d)) return true;
      return false;
    };
    while (dealerHits() && rest.length) { const c = rest.shift()!; d.push(c); drawn.push(c); }
    setDealer(d);
    setShoe(rest);
    const pScore = bjScore(pHand);
    const dScore = bjScore(d);
    if (dScore > 21) finish("dealerBust", curBet, d, pHand, drawn);
    else if (pScore > dScore) finish("win", curBet, d, pHand, drawn);
    else if (pScore < dScore) finish("lose", curBet, d, pHand, drawn);
    else finish("draw", curBet, d, pHand, drawn);
  };
  const stand = () => {
    if (phase !== "play") return;
    resolveDealer(bet, player);
  };
  const doubleDown = () => {
    if (!firstAction || chips < bet || !shoe.length) return;
    const p = [...player, shoe[0]];
    const rest = shoe.slice(1);
    setChips((c) => c - bet);
    const nb = bet * 2;
    setBet(nb);
    setPlayer(p);
    setShoe(rest);
    setSeen((s) => [...s, shoe[0]]);
    setExtra((e) => ({ ...e, doubles: e.doubles + 1 }));
    if (sound) beep(880, 0.07);
    if (bjScore(p) > 21) { finish("bust", nb, dealer, p, [dealer[1]]); return; }
    // Resolve the dealer with the just-drawn state explicitly.
    const d = [...dealer];
    const drawn: BJCard[] = [d[1]];
    const dealerHits = () => {
      const sc = bjScore(d);
      if (sc < 17) return true;
      if (sc === 17 && rule === "hitsoft" && bjIsSoft(d)) return true;
      return false;
    };
    const r2 = [...rest];
    while (dealerHits() && r2.length) { const c = r2.shift()!; d.push(c); drawn.push(c); }
    setDealer(d);
    setShoe(r2);
    const pScore = bjScore(p);
    const dScore = bjScore(d);
    if (dScore > 21) finish("dealerBust", nb, d, p, drawn);
    else if (pScore > dScore) finish("win", nb, d, p, drawn);
    else if (pScore < dScore) finish("lose", nb, d, p, drawn);
    else finish("draw", nb, d, p, drawn);
  };
  const surrender = () => {
    if (!firstAction) return;
    finish("surrender", bet, dealer, player, [dealer[1]]);
  };
  const manualShuffle = () => {
    if (phase === "play") return;
    setShoe(bjShoe(decks));
    setSeen([]);
    setShuffled(true);
    setMsg(t("シャッフルしました"));
  };
  const claimDaily = () => {
    if (!canDaily) return;
    setChips((c) => c + 300);
    setDaily(today);
    if (sound) beep(1180, 0.12);
  };
  const Hand = ({ cards, hideSecond }: { cards: BJCard[]; hideSecond?: boolean }) => (
    <div className="flex flex-wrap gap-1.5">
      {cards.map((c, i) => (
        <span key={i} className={`flex h-16 w-12 items-center justify-center rounded-md font-mono text-lg font-bold shadow ${hideSecond && i === 1 ? "bg-sky-800 text-sky-200 ring-1 ring-sky-400" : "bg-white"} ${!hideSecond && (c.s === "heart" || c.s === "diamond") ? "text-rose-600" : ""} ${!hideSecond && !(c.s === "heart" || c.s === "diamond") ? "text-slate-900" : ""}`}>
          {hideSecond && i === 1 ? "?" : <>{c.label}<NamedIcon name={c.s} size={16} /></>}
        </span>
      ))}
      {cards.length === 0 && <span className="text-sm text-slate-500 dark:text-slate-400">{t("まだ配られていません")}</span>}
    </div>
  );
  const bannerCls = resultKind === "win" || resultKind === "bj" || resultKind === "dealerBust"
    ? "bg-emerald-600/25 text-emerald-200 ring-emerald-400/40"
    : resultKind === "draw" || resultKind === "surrender"
      ? "bg-slate-600/30 text-slate-200 ring-slate-400/30"
      : resultKind
        ? "bg-rose-600/20 text-rose-200 ring-rose-400/40"
        : "bg-slate-100 dark:bg-slate-800/60 text-slate-200 ring-slate-600/40";
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AppHeader title={t("ブラックジャック")} />
        <div className="flex gap-1.5">
          {canDaily && <button className={BTN2} onClick={claimDaily}>{<I18nText jp={"デイリーボーナス +300"} />}</button>}
          <button className={BTN2} onClick={() => setSound((s) => !s)}>{sound ? <I18nText jp={"音ON"} /> : <I18nText jp={"音OFF"} />}</button>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}><LucideGlyph name="coins" size={13} /> {t("所持チップ")} {chips}</span>
        <span className={CHIP}><LucideGlyph name="target" size={13} /> {t("ベット")} {phase === "idle" ? betSel : bet}</span>
        <span className={CHIP}><LucideGlyph name="flame" size={13} /> {t("連勝")} {extra.curStreak}（{t("ベスト")} {extra.bestStreak}）</span>
        <span className={CHIP}>🂠 {t("シュー残り")} {shoe.length}{t("枚")}</span>
        <span className={CHIP}><LucideGlyph name="trending-up" size={13} /> {t("カウント")} {runningCount > 0 ? `+${runningCount}` : runningCount}（{t("真値")} {trueCount > 0 ? `+${trueCount}` : trueCount}）</span>
      </div>
      <div className="rounded-2xl bg-emerald-950/60 p-3 ring-1 ring-emerald-700/40">
        <div className="mb-1.5 flex items-center gap-2">
          <span className="text-xs font-semibold tracking-wide text-emerald-200/80">{t("ディーラー")}</span>
          {dealer.length > 0 && <span className="rounded-full bg-black/40 px-2 py-0.5 font-mono text-xs text-emerald-100">{phase === "done" ? ds : dealer[0] ? bjScore([dealer[0]]) : 0}</span>}
          {phase === "play" && <span className="text-[11px] text-emerald-200/50">{t("2枚目は伏せられています")}</span>}
        </div>
        <Hand cards={dealer} hideSecond={phase === "play"} />
        <div className="my-3 border-t border-emerald-700/30" />
        <div className="mb-1.5 flex items-center gap-2">
          <span className="text-xs font-semibold tracking-wide text-emerald-200/80">{t("あなた")}</span>
          {player.length > 0 && <span className="rounded-full bg-black/40 px-2 py-0.5 font-mono text-xs text-emerald-100">{ps}{soft ? t("（ソフト）") : ""}</span>}
          {phase === "play" && <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${bustPct >= 50 ? "bg-rose-600/40 text-rose-100" : "bg-black/40 text-emerald-100"}`}>{t("バースト確率")} {bustPct}%</span>}
          {phase === "play" && advice() && <span className="rounded-full bg-amber-500/25 px-2 py-0.5 text-[11px] font-medium text-amber-200"><LucideGlyph name="lightbulb" size={13} /> {advice()}</span>}
        </div>
        <Hand cards={player} />
      </div>
      <div className={`rounded-xl px-3 py-2.5 text-center ring-1 ${bannerCls}`}>
        <div className="text-base font-bold sm:text-lg">{phase === "done" || phase === "idle" ? msg : msg}</div>
        {phase === "done" && lastDelta !== null && <div className="mt-0.5 font-mono text-sm">{lastDelta > 0 ? `+${lastDelta}` : lastDelta} {t("チップ")}</div>}
        {shuffled && phase !== "play" && <div className="mt-0.5 text-xs opacity-80">{<I18nText jp={"シューをシャッフルしました"} />}</div>}
      </div>
      {phase !== "play" ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("ベット額")}</span>
            {[10, 25, 50, 100, 250].map((v) => (
              <button key={v} disabled={chips < v} onClick={() => setBetSel(v)} className={`rounded-full px-3 py-1.5 font-mono text-sm ring-1 ${betSel === v ? "bg-amber-500 font-bold text-slate-900 ring-amber-300" : "bg-slate-100 dark:bg-slate-800 text-slate-200 ring-slate-600"} disabled:opacity-40`}>{v}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={`${BTN} flex-1 py-2.5 text-base font-bold`} onClick={deal} disabled={chips < betSel}>{t("カードを配る")}</button>
            <button className={BTN2} onClick={manualShuffle}>{<I18nText jp={"シャッフル"} />}</button>
          </div>
          {chips < 10 && <button className={BTN2} onClick={() => setChips(1000)}>{t("救済：チップを1000に補充")}</button>}
          {chips >= 10 && chips < betSel && <div className="text-sm text-rose-300">{t("チップが不足しています")}</div>}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <button className={`${BTN} py-3 text-base font-bold`} onClick={hit}>{t("ヒット")}</button>
            <button className="rounded bg-slate-100 py-3 text-base font-bold text-slate-900 hover:bg-white" onClick={stand}>{t("スタンド")}</button>
          </div>
          {firstAction && (
            <div className="grid grid-cols-2 gap-2">
              <button className={BTN2} onClick={doubleDown} disabled={chips < bet}>{<I18nText jp={"ダブルダウン（1枚だけ引いて勝負）"} />}</button>
              <button className={BTN2} onClick={surrender}>{<I18nText jp={"サレンダー（半額返却）"} />}</button>
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <label className="flex items-center gap-1">{t("デッキ数")}
          <select className={SEL} value={decks} disabled={phase === "play"} onChange={(e) => { const n = Number(e.target.value); setDecks(n); setShoe(bjShoe(n)); setSeen([]); }}>
            <option value={1}>1</option><option value={2}>2</option><option value={4}>4</option><option value={6}>6</option>
          </select></label>
        <label className="flex items-center gap-1">{t("ディーラールール")}
          <select className={SEL} value={rule} disabled={phase === "play"} onChange={(e) => setRule(e.target.value)}>
            <option value="stand">{t("ソフト17で止まる")}</option>
            <option value="hitsoft">{t("ソフト17でもヒット（辛口）")}</option>
          </select></label>
        <span>{t("ブラックジャック配当は3:2です")}</span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl bg-slate-800/70 p-3">
          <div className="mb-1 text-sm font-semibold">{t("詳細統計")}</div>
          <div className="flex flex-col gap-0.5 text-sm">
            <div className="flex justify-between"><span>{t("勝率")}</span><span className="font-mono">{winRate}%（{wins}/{games}）</span></div>
            <div className="flex justify-between"><span>{t("ブラックジャック回数")}</span><span className="font-mono">{extra.bj}{t("回")}</span></div>
            <div className="flex justify-between"><span>{t("バースト回数")}</span><span className="font-mono">{extra.busts}{t("回")}</span></div>
            <div className="flex justify-between"><span>{t("ダブルダウン回数")}</span><span className="font-mono">{extra.doubles}{t("回")}</span></div>
            <div className="flex justify-between"><span>{t("最大の勝ち")}</span><span className="font-mono">+{extra.biggestWin}</span></div>
            <div className="flex justify-between"><span>{t("ベスト連勝")}</span><span className="font-mono">{extra.bestStreak}</span></div>
          </div>
        </div>
        <div className="rounded-xl bg-slate-800/70 p-3">
          <div className="mb-1 text-sm font-semibold">{t("対戦履歴")}</div>
          {hist.length === 0 && <p className="text-xs text-slate-500">{t("まだありません")}</p>}
          {hist.map((h, i) => (
            <div key={i} className="flex justify-between text-xs">
              <span>{h.res === "bj" ? <I18nText jp={"ブラックジャック"} /> : h.res === "win" || h.res === "dealerBust" ? t("○ 勝ち") : h.res === "draw" ? t("△ 引き分け") : h.res === "surrender" ? t("サレンダー") : t("× 負け")}</span>
              <span className="font-mono">{t("あなた")} {h.ps} : {h.ds} {t("ディーラー")}</span>
              <span className={`font-mono ${h.delta > 0 ? "text-emerald-300" : h.delta < 0 ? "text-rose-300" : "text-slate-500 dark:text-slate-400"}`}>{h.delta > 0 ? `+${h.delta}` : h.delta}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="text-sm text-slate-500 dark:text-slate-400">{t("戦績：")}{wins} {t("勝 /")}{games} {t("戦")}</div>
      <StatsLine stats={stats} />
    </div>
  );
}

/* ---------------- ハイ＆ロー ---------------- */
const SUITS = ["spade", "heart", "diamond", "club"];
function drawCard(exclude: string[]): { label: string; suit: string; rank: number } {
  for (;;) {
    const rank = 1 + Math.floor(Math.random() * 13);
    const suit = SUITS[Math.floor(Math.random() * 4)];
    const label = rank === 1 ? "A" : rank === 11 ? "J" : rank === 12 ? "Q" : rank === 13 ? "K" : String(rank);
    const key = `${rank}-${suit}`;
    if (!exclude.includes(key)) return { label, suit, rank };
  }
}
type HLCard = { label: string; suit: string; rank: number };
type HLExtra = { guesses: number; correct: number; bestStreak: number; biggestWin: number; cashouts: number };
type HLHist = { from: string; to: string; kind: string; delta: number };
export function HighLowApp() {
  const [cur, setCur] = useState<HLCard>(() => drawCard([]));
  const [used, setUsed] = useState<string[]>([]);
  const [streak, setStreak] = useState(0);
  const { stats, recordScore } = useGameStats("highlow", "webos.highlow.best");
  const best = stats.best ?? 0;
  const [msg, setMsg] = useState(t("次のカードは高い？低い？"));
  const [lastDelta, setLastDelta] = useState<number | null>(null);
  const [lastOk, setLastOk] = useState<boolean | null>(null);
  const [trail, setTrail] = useState<{ card: HLCard; ok: boolean }[]>([]);
  const [auto, setAuto] = useState(false);
  const [chips, setChips] = useLocal("webos.highlow.chips.v1", 1000);
  const [betSel, setBetSel] = useLocal("webos.highlow.bet.v1", 25);
  const [mode, setMode] = useLocal("webos.highlow.mode.v1", "classic");
  const [sound, setSound] = useLocal("webos.highlow.sound.v1", true);
  const [hist, setHist] = useLocal<HLHist[]>("webos.highlow.history.v1", []);
  const [extra, setExtra] = useLocal<HLExtra>("webos.highlow.extra.v1", { guesses: 0, correct: 0, bestStreak: 0, biggestWin: 0, cashouts: 0 });
  const [daily, setDaily] = useLocal("webos.highlow.daily.v1", "");
  const today = new Date().toDateString();
  const canDaily = daily !== today;
  // Remaining-card composition: used[] holds finished cards, cur is face-up.
  const remaining = 52 - used.length - 1;
  const rankLeft = (r: number) => 4 - used.filter((k) => Number(k.split("-")[0]) === r).length - (cur.rank === r ? 1 : 0);
  let higher = 0, same = 0, lower = 0;
  if (remaining > 0) {
    for (let r = 1; r <= 13; r++) {
      if (r > cur.rank) higher += rankLeft(r);
      else if (r === cur.rank) same += rankLeft(r);
      else lower += rankLeft(r);
    }
  }
  const pHigh = remaining > 0 ? (mode === "classic" ? (higher + same) / remaining : higher / remaining) : 0;
  const pLow = remaining > 0 ? (mode === "classic" ? (lower + same) / remaining : lower / remaining) : 0;
  const pSame = remaining > 0 ? same / remaining : 0;
  const payout = (p: number) => (p > 0 ? Math.max(1, Math.floor(betSel * (0.95 / p - 1))) : 0);
  const recKind: "high" | "low" | "same" = pSame >= pHigh && pSame >= pLow ? "same" : pHigh >= pLow ? "high" : "low";
  const accuracy = extra.guesses ? Math.round((extra.correct / extra.guesses) * 100) : 0;
  const deckPct = Math.round(((used.length + 1) / 52) * 100);
  const guess = (kind: "high" | "low" | "same") => {
    if (chips < betSel) { setMsg(t("チップが不足しています")); setAuto(false); return; }
    const prob = kind === "high" ? pHigh : kind === "low" ? pLow : pSame;
    const profit = payout(prob);
    const exhausted = used.length >= 51;
    const next = drawCard(exhausted ? [`${cur.rank}-${cur.suit}`] : [...used, `${cur.rank}-${cur.suit}`]);
    const ok = kind === "same" ? next.rank === cur.rank : kind === "high" ? (mode === "classic" ? next.rank >= cur.rank : next.rank > cur.rank) : (mode === "classic" ? next.rank <= cur.rank : next.rank < cur.rank);
    setChips((c) => c - betSel + (ok ? betSel + profit : 0));
    setLastDelta(ok ? profit : -betSel);
    setLastOk(ok);
    setHist((h) => [{ from: cur.label, to: next.label, kind, delta: ok ? profit : -betSel }, ...h].slice(0, 10));
    setTrail((tr) => [...tr, { card: next, ok }].slice(-8));
    if (ok) {
      const ns = streak + 1;
      setStreak(ns);
      setMsg(t("{label}！ {n}連勝中", { label: next.label, n: ns }));
      setExtra((e) => ({ ...e, guesses: e.guesses + 1, correct: e.correct + 1, bestStreak: Math.max(e.bestStreak, ns), biggestWin: Math.max(e.biggestWin, profit) }));
      if (sound) beep(980, 0.1);
    } else {
      recordScore(streak);
      setMsg(t("{label} でした…連勝ストップ", { label: next.label }));
      setStreak(0);
      setExtra((e) => ({ ...e, guesses: e.guesses + 1 }));
      setAuto(false);
      if (sound) beep(220, 0.25, "sawtooth");
    }
    setUsed(exhausted ? [] : [...used, `${cur.rank}-${cur.suit}`]);
    setCur(next);
  };
  const guessRef = useRef(guess);
  guessRef.current = guess;
  const recRef = useRef(recKind);
  recRef.current = recKind;
  useEffect(() => {
    if (!auto) return;
    const iv = window.setInterval(() => guessRef.current(recRef.current === "same" ? "high" : recRef.current), 1000);
    return () => clearInterval(iv);
  }, [auto]);
  const cashout = () => {
    if (streak < 2) return;
    const bonus = streak * 5;
    setChips((c) => c + bonus);
    setExtra((e) => ({ ...e, cashouts: e.cashouts + 1 }));
    setMsg(t("連勝ボーナス +{n}チップを確定しました", { n: bonus }));
    setLastDelta(bonus);
    setLastOk(true);
    setStreak(0);
    setAuto(false);
    if (sound) beep(1180, 0.12);
  };
  const claimDaily = () => {
    if (!canDaily) return;
    setChips((c) => c + 300);
    setDaily(today);
    if (sound) beep(1180, 0.12);
  };
  const newShoe = () => {
    setUsed([]);
    setCur(drawCard([]));
    setTrail([]);
    setMsg(t("新しい山札にシャッフルしました"));
  };
  const CardView = ({ rank, suit, label, small }: HLCard & { small?: boolean }) => (
    <span className={`flex ${small ? "h-14 w-10 text-lg" : "h-32 w-24 text-4xl"} items-center justify-center rounded-lg bg-white font-mono font-bold shadow ${suit === "heart" || suit === "diamond" ? "text-rose-600" : "text-slate-900"}`}>{label}<NamedIcon name={suit} size={small ? 16 : 34} /><span className="sr-only">{rank}</span></span>
  );
  const ProbBar = ({ label, pct, color }: { label: string; pct: number; color: string }) => (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-16 shrink-0 text-slate-600 dark:text-slate-300">{label}</span>
      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-700">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.round(pct * 100)}%` }} />
      </div>
      <span className="w-10 shrink-0 text-right font-mono text-slate-200">{Math.round(pct * 100)}%</span>
    </div>
  );
  const guessBtn = (kind: "high" | "low" | "same", label: string, prob: number) => (
    <button
      onClick={() => guess(kind)}
      disabled={chips < betSel}
      className={`flex flex-col items-center gap-0.5 rounded-xl px-2 py-3 font-bold text-white disabled:opacity-40 ${kind === "high" ? "bg-sky-600 hover:bg-sky-500" : kind === "low" ? "bg-violet-600 hover:bg-violet-500" : "bg-amber-600 hover:bg-amber-500"} ${recKind === kind ? "ring-2 ring-amber-300" : ""}`}
    >
      <span className="text-sm sm:text-base">{label}</span>
      <span className="font-mono text-[11px] font-normal opacity-90">{t("勝率")} {Math.round(prob * 100)}% / +{payout(prob)}</span>
      {recKind === kind && <span className="text-[10px] font-medium text-amber-200"><LucideGlyph name="star" size={11} color="#f59e0b" /> {t("おすすめ")}</span>}
    </button>
  );
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AppHeader title={t("ハイ＆ロー")} />
        <div className="flex gap-1.5">
          {canDaily && <button className={BTN2} onClick={claimDaily}>{<I18nText jp={"デイリーボーナス +300"} />}</button>}
          <button className={BTN2} onClick={() => setSound((s) => !s)}>{sound ? <I18nText jp={"音ON"} /> : <I18nText jp={"音OFF"} />}</button>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className={CHIP}><LucideGlyph name="coins" size={13} /> {t("所持チップ")} {chips}</span>
        <span className={CHIP}><LucideGlyph name="target" size={13} /> {t("ベット")} {betSel}</span>
        <span className={CHIP}><LucideGlyph name="flame" size={13} /> {t("連勝")} {streak}（{t("ベスト")} {Math.max(best, extra.bestStreak)}）</span>
        <span className={CHIP}>🂠 {t("山札残り")} {Math.max(0, remaining)}{t("枚")}</span>
      </div>
      <div className="grid items-start gap-3 rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 ring-1 ring-slate-600/40 sm:grid-cols-[auto_1fr]">
        <div className="flex flex-col items-center gap-1.5">
          <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">{t("現在のカード")}</span>
          <CardView {...cur} />
          <span className="text-[11px] text-slate-500">{mode === "classic" ? t("（同じ数字は当たり扱い）") : t("同じ数字は負け（ハード）")}</span>
        </div>
        <div className="flex w-full flex-col gap-2">
          <div className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">{t("残りの山札から計算した勝率")}</div>
          <ProbBar label={t("高い")} pct={pHigh} color="bg-sky-400" />
          <ProbBar label={t("＝ 同じ")} pct={pSame} color="bg-amber-400" />
          <ProbBar label={t("低い")} pct={pLow} color="bg-violet-400" />
          <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="shrink-0">{t("山札の進行")}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-700">
              <div className="h-full rounded-full bg-slate-400" style={{ width: `${deckPct}%` }} />
            </div>
            <span className="font-mono">{deckPct}%</span>
            <button className={BTN2} onClick={newShoe}>{<I18nText jp={"新しい山札"} />}</button>
          </div>
          {trail.length > 0 && (
            <div className="mt-1 flex flex-wrap items-center gap-1">
              <span className="text-[11px] text-slate-500">{t("直近のカード")}</span>
              {trail.map((tr, i) => (
                <span key={i} className={`rounded px-1.5 py-0.5 font-mono text-[11px] ring-1 ${tr.ok ? "bg-emerald-600/20 text-emerald-200 ring-emerald-500/40" : "bg-rose-600/20 text-rose-200 ring-rose-500/40"}`}>{tr.card.label}<NamedIcon name={tr.card.suit} size={11} />{tr.ok ? <LucideGlyph name="check" size={11} /> : <LucideGlyph name="x" size={11} />}</span>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className={`rounded-xl px-3 py-2.5 text-center ring-1 ${lastOk === null ? "bg-slate-100 dark:bg-slate-800/60 ring-slate-600/40" : lastOk ? "bg-emerald-600/25 text-emerald-100 ring-emerald-400/40" : "bg-rose-600/20 text-rose-100 ring-rose-400/40"}`}>
        <div className="text-base font-bold sm:text-lg">{msg}</div>
        {lastDelta !== null && <div className="mt-0.5 font-mono text-sm">{lastDelta > 0 ? `+${lastDelta}` : lastDelta} {t("チップ")}</div>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {guessBtn("low", t("低い（LOW）"), pLow)}
        {guessBtn("same", t("＝ 同じ（SAME）"), pSame)}
        {guessBtn("high", t("高い（HIGH）"), pHigh)}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("ベット額")}</span>
        {[10, 25, 50, 100, 250].map((v) => (
          <button key={v} disabled={chips < v} onClick={() => setBetSel(v)} className={`rounded-full px-3 py-1.5 font-mono text-sm ring-1 ${betSel === v ? "bg-amber-500 font-bold text-slate-900 ring-amber-300" : "bg-slate-100 dark:bg-slate-800 text-slate-200 ring-slate-600"} disabled:opacity-40`}>{v}</button>
        ))}
        <span className="mx-1 hidden h-5 w-px bg-slate-700 sm:block" />
        <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("ルール")}
          <select className={SEL} value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="classic">{t("クラシック（同数も当たり）")}</option>
            <option value="hard">{t("ハード（同数は負け）")}</option>
          </select></label>
        <button className={BTN2} onClick={cashout} disabled={streak < 2}>{<I18nText jp={"キャッシュアウト（連勝{n}×5）"} params={{ n: streak }} />}</button>
        <label className="flex items-center gap-2 text-sm"><Switch checked={auto} onChange={setAuto} disabled={chips < betSel} label={t("オート予想")} />{auto ? <I18nText jp={"オート停止"} /> : <I18nText jp={"オート予想（おすすめ自動）"} />}</label>
        {chips < 10 && <button className={BTN2} onClick={() => setChips(1000)}>{t("救済：チップを1000に補充")}</button>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl bg-slate-800/70 p-3">
          <div className="mb-1 text-sm font-semibold">{t("詳細統計")}</div>
          <div className="flex flex-col gap-0.5 text-sm">
            <div className="flex justify-between"><span>{t("予想回数")}</span><span className="font-mono">{extra.guesses}{t("回")}</span></div>
            <div className="flex justify-between"><span>{t("正解率")}</span><span className="font-mono">{accuracy}%（{extra.correct}/{extra.guesses}）</span></div>
            <div className="flex justify-between"><span>{t("最大連勝")}</span><span className="font-mono">{Math.max(best, extra.bestStreak)}</span></div>
            <div className="flex justify-between"><span>{t("最大の勝ち")}</span><span className="font-mono">+{extra.biggestWin}</span></div>
            <div className="flex justify-between"><span>{t("キャッシュアウト回数")}</span><span className="font-mono">{extra.cashouts}{t("回")}</span></div>
          </div>
        </div>
        <div className="rounded-xl bg-slate-800/70 p-3">
          <div className="mb-1 text-sm font-semibold">{t("予想履歴")}</div>
          {hist.length === 0 && <p className="text-xs text-slate-500">{t("まだありません")}</p>}
          {hist.map((h, i) => (
            <div key={i} className="flex justify-between text-xs">
              <span className="font-mono">{h.from} → {h.to}</span>
              <span>{h.kind === "high" ? <I18nText jp={"高い"} /> : h.kind === "low" ? t("低い") : t("＝ 同じ")}</span>
              <span className={`font-mono ${h.delta > 0 ? "text-emerald-300" : "text-rose-300"}`}>{h.delta > 0 ? `+${h.delta}` : h.delta}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="text-center text-sm text-slate-500 dark:text-slate-400">{t("連勝")}{streak}{t("／ベスト")}{best}</div>
      <StatsLine stats={stats} showBest={false} />
    </div>
  );
}
