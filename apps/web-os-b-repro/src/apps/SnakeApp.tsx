import { useEffect, useRef, useState } from "react";

const SIZE = 18;

interface Pt {
  x: number;
  y: number;
}

const eq = (a: Pt, b: Pt) => a.x === b.x && a.y === b.y;

function randomFood(snake: Pt[]): Pt {
  for (;;) {
    const p = { x: Math.floor(Math.random() * SIZE), y: Math.floor(Math.random() * SIZE) };
    if (!snake.some((s) => eq(s, p))) return p;
  }
}

export default function SnakeApp() {
  const [snake, setSnake] = useState<Pt[]>([{ x: 8, y: 9 }, { x: 7, y: 9 }, { x: 6, y: 9 }]);
  const [food, setFood] = useState<Pt>({ x: 13, y: 9 });
  const [running, setRunning] = useState(false);
  const [dead, setDead] = useState(false);
  const [best, setBest] = useState(() => Number(localStorage.getItem("webos.snake.best") ?? 0));
  const dir = useRef<Pt>({ x: 1, y: 0 });
  const pendingDir = useRef<Pt>({ x: 1, y: 0 });
  const stateRef = useRef({ snake, food });
  stateRef.current = { snake, food };

  const reset = () => {
    const s = [{ x: 8, y: 9 }, { x: 7, y: 9 }, { x: 6, y: 9 }];
    setSnake(s);
    setFood(randomFood(s));
    dir.current = { x: 1, y: 0 };
    pendingDir.current = { x: 1, y: 0 };
    setDead(false);
    setRunning(true);
  };

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      dir.current = pendingDir.current;
      const { snake: cur, food: curFood } = stateRef.current;
      const head = { x: cur[0].x + dir.current.x, y: cur[0].y + dir.current.y };
      if (head.x < 0 || head.y < 0 || head.x >= SIZE || head.y >= SIZE || cur.some((s) => eq(s, head))) {
        setRunning(false);
        setDead(true);
        const score = cur.length - 3;
        setBest((b) => {
          const nb = Math.max(b, score);
          localStorage.setItem("webos.snake.best", String(nb));
          return nb;
        });
        return;
      }
      const next = [head, ...cur];
      if (eq(head, curFood)) {
        setFood(randomFood(next));
      } else {
        next.pop();
      }
      setSnake(next);
    }, 130);
    return () => clearInterval(t);
  }, [running]);

  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const turn = (x: number, y: number) => {
    if (dir.current.x === -x && dir.current.y === -y) return;
    pendingDir.current = { x, y };
  };

  return (
    <div
      className="flex h-full flex-col items-center bg-slate-900 p-4 text-slate-100 outline-none"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp") turn(0, -1);
        if (e.key === "ArrowDown") turn(0, 1);
        if (e.key === "ArrowLeft") turn(-1, 0);
        if (e.key === "ArrowRight") turn(1, 0);
        if (e.key === " ") {
          e.preventDefault();
          if (dead || !running) reset();
        }
      }}
    >
      <div className="mb-3 flex w-full max-w-sm items-center justify-between text-sm">
        <span>スコア {snake.length - 3}</span>
        <span className="text-slate-400">ベスト {best}</span>
        <button className="rounded-lg bg-sky-600 px-4 py-1.5 font-medium hover:bg-sky-500" onClick={reset}>
          {running ? "リスタート" : dead ? "もう一度" : "スタート"}
        </button>
      </div>
      <div
        className="grid touch-none gap-[2px] rounded-xl bg-black/40 p-2"
        style={{ gridTemplateColumns: `repeat(${SIZE}, minmax(0,1fr))`, width: "min(88vw, 24rem)" }}
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchStart.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const start = touchStart.current;
          touchStart.current = null;
          if (!start) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 16) {
            if (!running) reset();
            return;
          }
          if (Math.abs(dx) > Math.abs(dy)) turn(dx > 0 ? 1 : -1, 0);
          else turn(0, dy > 0 ? 1 : -1);
        }}
      >
        {Array.from({ length: SIZE * SIZE }, (_, i) => {
          const x = i % SIZE;
          const y = Math.floor(i / SIZE);
          const isHead = eq(snake[0], { x, y });
          const isBody = snake.slice(1).some((s) => s.x === x && s.y === y);
          const isFood = food.x === x && food.y === y;
          return (
            <div
              key={i}
              className={`aspect-square rounded-[3px] ${isHead ? "bg-lime-300" : isBody ? "bg-lime-500" : isFood ? "bg-red-500" : "bg-white/5"}`}
            />
          );
        })}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-1 sm:hidden">
        <span />
        <button className="rounded bg-white/10 px-4 py-2" onClick={() => turn(0, -1)}>↑</button>
        <span />
        <button className="rounded bg-white/10 px-4 py-2" onClick={() => turn(-1, 0)}>←</button>
        <button className="rounded bg-white/10 px-4 py-2" onClick={() => turn(0, 1)}>↓</button>
        <button className="rounded bg-white/10 px-4 py-2" onClick={() => turn(1, 0)}>→</button>
      </div>
      <p className="mt-2 text-xs text-slate-500">矢印キー／盤面スワイプで操作（盤面タップでスタート）</p>
      {dead && <p className="mt-1 font-bold text-red-400">ゲームオーバー</p>}
    </div>
  );
}
