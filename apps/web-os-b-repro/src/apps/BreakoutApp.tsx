import { useEffect, useRef, useState } from "react";

const W = 480;
const H = 360;
const ROWS = 5;
const COLS = 8;
const BRICK_W = W / COLS;
const BRICK_H = 18;
const COLORS = ["#f87171", "#fb923c", "#facc15", "#4ade80", "#38bdf8"];

interface Game {
  ball: { x: number; y: number; vx: number; vy: number };
  paddleX: number;
  bricks: boolean[];
  score: number;
}

function initial(): Game {
  return {
    ball: { x: W / 2, y: H - 60, vx: 3.2, vy: -3.6 },
    paddleX: W / 2 - 45,
    bricks: new Array(ROWS * COLS).fill(true),
    score: 0,
  };
}

export default function BreakoutApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game>(initial());
  const rafRef = useRef(0);
  const [state, setState] = useState<"ready" | "playing" | "won" | "lost">("ready");
  const [score, setScore] = useState(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  const draw = (g: Game) => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, W, H);
    g.bricks.forEach((alive, i) => {
      if (!alive) return;
      const x = (i % COLS) * BRICK_W;
      const y = Math.floor(i / COLS) * (BRICK_H + 4) + 24;
      ctx.fillStyle = COLORS[Math.floor(i / COLS)];
      ctx.fillRect(x + 2, y, BRICK_W - 4, BRICK_H);
    });
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(g.paddleX, H - 18, 90, 10);
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.arc(g.ball.x, g.ball.y, 7, 0, Math.PI * 2);
    ctx.fill();
  };

  useEffect(() => {
    draw(gameRef.current);
    const loop = () => {
      if (stateRef.current === "playing") {
        const g = gameRef.current;
        const b = g.ball;
        b.x += b.vx;
        b.y += b.vy;
        if (b.x < 7 || b.x > W - 7) b.vx *= -1;
        if (b.y < 7) b.vy *= -1;
        if (b.y > H - 25 && b.y < H - 8 && b.x > g.paddleX && b.x < g.paddleX + 90 && b.vy > 0) {
          b.vy *= -1;
          b.vx += ((b.x - (g.paddleX + 45)) / 45) * 1.4;
        }
        if (b.y > H) {
          setState("lost");
        } else {
          const col = Math.floor(b.x / BRICK_W);
          const row = Math.floor((b.y - 24) / (BRICK_H + 4));
          if (row >= 0 && row < ROWS && col >= 0 && col < COLS) {
            const idx = row * COLS + col;
            const top = row * (BRICK_H + 4) + 24;
            if (g.bricks[idx] && b.y > top && b.y < top + BRICK_H) {
              g.bricks[idx] = false;
              g.score += 10;
              setScore(g.score);
              b.vy *= -1;
              if (g.bricks.every((x) => !x)) setState("won");
            }
          }
        }
        draw(g);
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  const start = () => {
    gameRef.current = initial();
    setScore(0);
    setState("playing");
  };

  const movePaddle = (clientX: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = ((clientX - rect.left) / rect.width) * W;
    gameRef.current.paddleX = Math.min(W - 90, Math.max(0, x - 45));
    if (stateRef.current !== "playing") draw(gameRef.current);
  };

  return (
    <div className="flex h-full flex-col items-center bg-slate-900 p-4 text-slate-100">
      <div className="mb-3 flex w-full max-w-[30rem] flex-wrap items-center justify-between gap-2 text-sm">
        <span>スコア {score}</span>
        <span className="text-slate-400">
          {state === "won" ? "🎉 全破壊！" : state === "lost" ? "ゲームオーバー" : "マウス/タッチでパドルを動かす"}
        </span>
        <button className="rounded-lg bg-sky-600 px-4 py-1.5 font-medium hover:bg-sky-500" onClick={start}>
          {state === "playing" ? "リスタート" : "スタート"}
        </button>
      </div>
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="w-full max-w-[30rem] touch-none rounded-xl ring-1 ring-white/15"
        onPointerMove={(e) => movePaddle(e.clientX)}
        onPointerDown={(e) => {
          if (stateRef.current !== "playing") start();
          movePaddle(e.clientX);
        }}
        onTouchMove={(e) => movePaddle(e.touches[0].clientX)}
      />
    </div>
  );
}
