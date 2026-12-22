import { useCallback, useMemo, useRef, useState } from "react";
import { usePhoneLayout } from "../lib/phoneLayout";

const W = 10;
const H = 10;
const MINES = 15;

interface Cell {
  mine: boolean;
  open: boolean;
  flag: boolean;
  count: number;
}

function build(firstClick: number): Cell[] {
  const cells: Cell[] = Array.from({ length: W * H }, () => ({ mine: false, open: false, flag: false, count: 0 }));
  let placed = 0;
  while (placed < MINES) {
    const i = Math.floor(Math.random() * W * H);
    if (i === firstClick || cells[i].mine) continue;
    cells[i].mine = true;
    placed += 1;
  }
  for (let i = 0; i < cells.length; i++) {
    if (cells[i].mine) continue;
    cells[i].count = neighbors(i).filter((n) => cells[n].mine).length;
  }
  return cells;
}

function neighbors(i: number): number[] {
  const x = i % W;
  const y = Math.floor(i / W);
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < W && ny >= 0 && ny < H) out.push(ny * W + nx);
    }
  }
  return out;
}

const NUM_COLORS = ["", "text-sky-400", "text-emerald-400", "text-red-400", "text-violet-400", "text-amber-400", "text-cyan-300", "text-pink-400", "text-slate-300"];

export default function MinesweeperApp() {
  const phone = usePhoneLayout();
  const [flagMode, setFlagMode] = useState(false);
  const pressTimer = useRef<number | null>(null);
  const longPressed = useRef(false);
  const [cells, setCells] = useState<Cell[] | null>(null);
  const [state, setState] = useState<"ready" | "playing" | "won" | "lost">("ready");

  const open = useCallback(
    (i: number) => {
      let board = cells;
      if (!board) {
        board = build(i);
        setState("playing");
      }
      if (board[i].flag || board[i].open) return;
      const next = board.map((c) => ({ ...c }));
      if (next[i].mine) {
        next.forEach((c) => {
          if (c.mine) c.open = true;
        });
        setCells(next);
        setState("lost");
        return;
      }
      const stack = [i];
      while (stack.length) {
        const cur = stack.pop()!;
        if (next[cur].open || next[cur].flag) continue;
        next[cur].open = true;
        if (next[cur].count === 0) stack.push(...neighbors(cur));
      }
      setCells(next);
      const opened = next.filter((c) => c.open && !c.mine).length;
      if (opened === W * H - MINES) setState("won");
    },
    [cells],
  );

  const toggleFlag = (i: number) => {
    if (!cells || cells[i].open) return;
    setCells(cells.map((c, j) => (j === i ? { ...c, flag: !c.flag } : c)));
  };

  const reset = () => {
    setCells(null);
    setState("ready");
  };

  const handleCellClick = (i: number) => {
    if (longPressed.current) {
      longPressed.current = false;
      return;
    }
    if (state === "lost" || state === "won") return;
    if (flagMode) toggleFlag(i);
    else open(i);
  };

  const flags = useMemo(() => (cells ? cells.filter((c) => c.flag).length : 0), [cells]);
  const shown: Cell[] = cells ?? Array.from({ length: W * H }, () => ({ mine: false, open: false, flag: false, count: 0 }));

  return (
    <div className="flex h-full flex-col items-center bg-slate-900 p-4 text-slate-100">
      <div className="mb-3 flex w-full max-w-sm items-center justify-between">
        <span className="font-mono text-sm">💣 残り {MINES - flags}</span>
        <button className="rounded-lg bg-white/10 px-4 py-1.5 text-xl hover:bg-white/20" onClick={reset}>
          {state === "lost" ? "😵" : state === "won" ? "😎" : "🙂"}
        </button>
        <span className="text-sm">
          {state === "won" ? "クリア！" : state === "lost" ? "ゲームオーバー" : `${W}×${H} · 地雷${MINES}`}
        </span>
      </div>
      {/* tap-dense: the base 40px min-height would fight aspect-square and
          stretch cells past their grid columns on phone widths. Cells stay
          square at the widest size the 10-col board physically allows. */}
      <div className="tap-dense grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${W}, minmax(0,1fr))`, width: "min(92vw, 24rem)" }}>
        {shown.map((c, i) => (
          <button
            key={i}
            className={`aspect-square rounded text-sm font-bold ${
              c.open
                ? c.mine
                  ? "bg-red-600"
                  : "bg-white/10"
                : "bg-white/25 hover:bg-white/35"
            } ${c.open && !c.mine ? NUM_COLORS[c.count] : ""}`}
            onClick={() => handleCellClick(i)}
            onContextMenu={(e) => {
              e.preventDefault();
              toggleFlag(i);
            }}
            onPointerDown={(e) => {
              if (e.pointerType !== "touch") return;
              longPressed.current = false;
              pressTimer.current = window.setTimeout(() => {
                longPressed.current = true;
                toggleFlag(i);
              }, 450);
            }}
            onPointerUp={() => {
              if (pressTimer.current) window.clearTimeout(pressTimer.current);
              pressTimer.current = null;
            }}
            onPointerLeave={() => {
              if (pressTimer.current) window.clearTimeout(pressTimer.current);
              pressTimer.current = null;
            }}
          >
            {c.open ? (c.mine ? "💣" : c.count > 0 ? c.count : "") : c.flag ? "🚩" : ""}
          </button>
        ))}
      </div>
      {phone && (
        <button
          className={`mt-3 rounded-full px-4 py-2 text-sm font-medium ${flagMode ? "bg-amber-600 text-white" : "bg-white/10"}`}
          onClick={() => setFlagMode((v) => !v)}
        >
          🚩 旗モード: {flagMode ? "ON（タップで旗）" : "OFF"}
        </button>
      )}
      <p className="mt-3 text-xs text-slate-500">
        {phone ? "タップで開く / 長押し or 旗モードで旗" : "左クリックで開く / 右クリックで旗"}
      </p>
    </div>
  );
}
