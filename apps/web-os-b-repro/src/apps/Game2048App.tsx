import { useCallback, useEffect, useRef, useState } from "react";

type Board = number[];

function addRandom(b: Board): Board {
  const empty = b.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
  if (!empty.length) return b;
  const next = [...b];
  next[empty[Math.floor(Math.random() * empty.length)]] = Math.random() < 0.9 ? 2 : 4;
  return next;
}

function slide(row: number[]): { row: number[]; gained: number } {
  const nums = row.filter((v) => v !== 0);
  let gained = 0;
  for (let i = 0; i < nums.length - 1; i++) {
    if (nums[i] === nums[i + 1]) {
      nums[i] *= 2;
      gained += nums[i];
      nums.splice(i + 1, 1);
    }
  }
  while (nums.length < 4) nums.push(0);
  return { row: nums, gained };
}

function move(b: Board, dir: "left" | "right" | "up" | "down"): { board: Board; gained: number } {
  let gained = 0;
  const out = new Array(16).fill(0) as Board;
  for (let line = 0; line < 4; line++) {
    let idxs: number[];
    if (dir === "left") idxs = [0, 1, 2, 3].map((c) => line * 4 + c);
    else if (dir === "right") idxs = [3, 2, 1, 0].map((c) => line * 4 + c);
    else if (dir === "up") idxs = [0, 1, 2, 3].map((r) => r * 4 + line);
    else idxs = [3, 2, 1, 0].map((r) => r * 4 + line);
    const { row, gained: g } = slide(idxs.map((i) => b[i]));
    gained += g;
    idxs.forEach((cellIdx, k) => {
      out[cellIdx] = row[k];
    });
  }
  return { board: out, gained };
}

function canMove(b: Board): boolean {
  if (b.some((v) => v === 0)) return true;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const v = b[y * 4 + x];
      if (x < 3 && b[y * 4 + x + 1] === v) return true;
      if (y < 3 && b[(y + 1) * 4 + x] === v) return true;
    }
  }
  return false;
}

const TILE_STYLE: Record<number, string> = {
  0: "bg-white/5 text-transparent",
  2: "bg-[#eee4da] text-[#776e65]",
  4: "bg-[#ede0c8] text-[#776e65]",
  8: "bg-[#f2b179] text-white",
  16: "bg-[#f59563] text-white",
  32: "bg-[#f67c5f] text-white",
  64: "bg-[#f65e3b] text-white",
  128: "bg-[#edcf72] text-white",
  256: "bg-[#edcc61] text-white",
  512: "bg-[#edc850] text-white",
  1024: "bg-[#edc53f] text-white",
  2048: "bg-[#edc22e] text-white",
};

function freshBoard(): Board {
  return addRandom(addRandom(new Array(16).fill(0) as Board));
}

export default function Game2048App() {
  const [board, setBoard] = useState<Board>(freshBoard);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => Number(localStorage.getItem("webos.2048.best") ?? 0));
  const over = !canMove(board);
  const won = board.some((v) => v >= 2048);

  const doMove = useCallback(
    (dir: "left" | "right" | "up" | "down") => {
      setBoard((b) => {
        const { board: moved, gained } = move(b, dir);
        if (moved.every((v, i) => v === b[i])) return b;
        if (gained) {
          setScore((s) => {
            const ns = s + gained;
            setBest((bb) => {
              const nb = Math.max(bb, ns);
              localStorage.setItem("webos.2048.best", String(nb));
              return nb;
            });
            return ns;
          });
        }
        return addRandom(moved);
      });
    },
    [],
  );

  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    doMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, "left" | "right" | "up" | "down"> = {
        ArrowLeft: "left",
        ArrowRight: "right",
        ArrowUp: "up",
        ArrowDown: "down",
      };
      const dir = map[e.key];
      if (dir) {
        e.preventDefault();
        doMove(dir);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doMove]);

  return (
    <div className="flex h-full flex-col items-center bg-[#faf8ef] p-4 text-[#776e65]">
      <div className="mb-3 flex w-full max-w-sm items-center justify-between">
        <h1 className="text-3xl font-extrabold">2048</h1>
        <div className="flex gap-2 text-center">
          <div className="rounded-lg bg-[#bbada0] px-3 py-1 text-white">
            <div className="text-[10px] uppercase">Score</div>
            <div className="font-bold">{score}</div>
          </div>
          <div className="rounded-lg bg-[#bbada0] px-3 py-1 text-white">
            <div className="text-[10px] uppercase">Best</div>
            <div className="font-bold">{best}</div>
          </div>
        </div>
      </div>
      <div className="relative grid w-full max-w-sm touch-none grid-cols-4 gap-2 rounded-xl bg-[#bbada0] p-2" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {board.map((v, i) => (
          <div
            key={i}
            className={`flex aspect-square items-center justify-center rounded-lg text-2xl font-extrabold ${TILE_STYLE[v] ?? "bg-[#3c3a32] text-white"}`}
          >
            {v || ""}
          </div>
        ))}
        {(over || won) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-xl bg-white/70">
            <p className="text-2xl font-extrabold">{won ? "🎉 2048達成！" : "ゲームオーバー"}</p>
            <button
              className="rounded-lg bg-[#8f7a66] px-4 py-2 font-medium text-white"
              onClick={() => {
                setBoard(freshBoard());
                setScore(0);
              }}
            >
              もう一度
            </button>
          </div>
        )}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-1 sm:hidden">
        <span />
        <button className="rounded bg-[#bbada0] px-4 py-2 text-white" onClick={() => doMove("up")}>↑</button>
        <span />
        <button className="rounded bg-[#bbada0] px-4 py-2 text-white" onClick={() => doMove("left")}>←</button>
        <button className="rounded bg-[#bbada0] px-4 py-2 text-white" onClick={() => doMove("down")}>↓</button>
        <button className="rounded bg-[#bbada0] px-4 py-2 text-white" onClick={() => doMove("right")}>→</button>
      </div>
      <p className="mt-2 text-xs">矢印キー／スワイプでタイルを滑らせて合体させよう</p>
    </div>
  );
}
