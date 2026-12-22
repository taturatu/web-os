import { useEffect, useMemo, useState } from "react";

// 0 empty, 1 black (you), 2 white (CPU)
type Cell = 0 | 1 | 2;
const DIRS = [-9, -8, -7, -1, 1, 7, 8, 9];

function initialBoard(): Cell[] {
  const b = new Array<Cell>(64).fill(0);
  b[27] = 2;
  b[28] = 1;
  b[35] = 1;
  b[36] = 2;
  return b;
}

function flipsFor(board: Cell[], idx: number, player: Cell): number[] {
  if (board[idx] !== 0) return [];
  const opp: Cell = player === 1 ? 2 : 1;
  const out: number[] = [];
  for (const d of DIRS) {
    const stepX = d === -1 || d === 7 || d === -9 ? -1 : d === 1 || d === 9 || d === -7 ? 1 : 0;
    const stepY = d < -1 ? -1 : d > 1 ? 1 : 0;
    const line: number[] = [];
    let cx = (idx % 8) + stepX;
    let cy = Math.floor(idx / 8) + stepY;
    while (cx >= 0 && cx < 8 && cy >= 0 && cy < 8 && board[cy * 8 + cx] === opp) {
      line.push(cy * 8 + cx);
      cx += stepX;
      cy += stepY;
    }
    if (line.length && cx >= 0 && cx < 8 && cy >= 0 && cy < 8 && board[cy * 8 + cx] === player) {
      out.push(...line);
    }
  }
  return out;
}

function legalMoves(board: Cell[], player: Cell): number[] {
  const out: number[] = [];
  for (let i = 0; i < 64; i++) {
    if (flipsFor(board, i, player).length) out.push(i);
  }
  return out;
}

const WEIGHTS = [
  120, -20, 20, 5, 5, 20, -20, 120,
  -20, -40, -5, -5, -5, -5, -40, -20,
  20, -5, 15, 3, 3, 15, -5, 20,
  5, -5, 3, 3, 3, 3, -5, 5,
  5, -5, 3, 3, 3, 3, -5, 5,
  20, -5, 15, 3, 3, 15, -5, 20,
  -20, -40, -5, -5, -5, -5, -40, -20,
  120, -20, 20, 5, 5, 20, -20, 120,
];

function cpuPick(board: Cell[]): number {
  const moves = legalMoves(board, 2);
  let best = moves[0];
  let bestScore = -Infinity;
  for (const m of moves) {
    const score = WEIGHTS[m] + flipsFor(board, m, 2).length * 2 + Math.random() * 2;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

export default function OthelloApp() {
  const [board, setBoard] = useState<Cell[]>(initialBoard);
  const [turn, setTurn] = useState<Cell>(1);
  const [message, setMessage] = useState("あなたの番（黒）");

  const myMoves = useMemo(() => (turn === 1 ? legalMoves(board, 1) : []), [board, turn]);
  const black = board.filter((c) => c === 1).length;
  const white = board.filter((c) => c === 2).length;
  const finished = legalMoves(board, 1).length === 0 && legalMoves(board, 2).length === 0;

  const place = (b: Cell[], idx: number, player: Cell): Cell[] => {
    const next = [...b];
    next[idx] = player;
    for (const f of flipsFor(b, idx, player)) next[f] = player;
    return next;
  };

  useEffect(() => {
    if (turn !== 2 || finished) return;
    const t = setTimeout(() => {
      const moves = legalMoves(board, 2);
      if (!moves.length) {
        setTurn(1);
        setMessage("CPUはパス。あなたの番（黒）");
        return;
      }
      const next = place(board, cpuPick(board), 2);
      setBoard(next);
      if (!legalMoves(next, 1).length && !finished) {
        setMessage("置ける場所がありません。パスします");
        setTurn(2);
      } else {
        setMessage("あなたの番（黒）");
        setTurn(1);
      }
    }, 550);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, board]);

  const click = (i: number) => {
    if (turn !== 1 || finished || !myMoves.includes(i)) return;
    const next = place(board, i, 1);
    setBoard(next);
    if (!legalMoves(next, 2).length) {
      setMessage("CPUは置けません。続けてあなたの番");
      setTurn(1);
    } else {
      setMessage("CPUの番（白）…");
      setTurn(2);
    }
  };

  return (
    <div className="flex h-full flex-col items-center bg-slate-900 p-4 text-slate-100">
      <div className="mb-3 flex w-full max-w-sm items-center justify-between text-sm">
        <span>⚫ 黒（あなた） {black}</span>
        <span>⚪ 白（CPU） {white}</span>
        <button
          className="rounded-lg bg-sky-600 px-3 py-1.5 font-medium hover:bg-sky-500"
          onClick={() => {
            setBoard(initialBoard());
            setTurn(1);
            setMessage("あなたの番（黒）");
          }}
        >
          リスタート
        </button>
      </div>
      <p className="mb-3 text-sm text-slate-300">
        {finished ? `🏁 終局 — ${black > white ? "あなたの勝ち！" : black < white ? "CPUの勝ち" : "引き分け"}` : message}
      </p>
      <div className="grid w-full max-w-sm grid-cols-8 gap-1 rounded-xl bg-emerald-900 p-2">
        {board.map((c, i) => (
          <button
            key={i}
            className={`flex aspect-square items-center justify-center rounded ${myMoves.includes(i) && turn === 1 ? "bg-emerald-700 hover:bg-emerald-600" : "bg-emerald-800"}`}
            onClick={() => click(i)}
          >
            {c === 1 && <span className="block h-[78%] w-[78%] rounded-full bg-neutral-900 shadow" />}
            {c === 2 && <span className="block h-[78%] w-[78%] rounded-full bg-neutral-50 shadow" />}
            {c === 0 && myMoves.includes(i) && turn === 1 && <span className="block h-2 w-2 rounded-full bg-white/30" />}
          </button>
        ))}
      </div>
    </div>
  );
}
