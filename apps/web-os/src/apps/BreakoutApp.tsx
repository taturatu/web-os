import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { StatsLine, beep, useGameStats, useLocal } from "./packs/shared";

import { t } from "../lib/i18n";
import { useAppVisible } from "../lib/power";
import "./i18n/BreakoutApp";
const W = 480;
const H = 360;
const ROWS = 5;
const COLS = 8;
const BRICK_W = W / COLS;
const BRICK_H = 18;
const COLORS = ["#f87171", "#fb923c", "#facc15", "#4ade80", "#38bdf8"];
const LEVEL_COLORS = ["#f8fafc", "#fde047", "#f472b6", "#4ade80", "#38bdf8", "#fb923c"];
const HISTORY_KEY = "webos.breakout.history.v1";

/**
 * Breakout (1.3): 3 lives, levels with rising speed, difficulty,
 * pause, sound, keyboard control, falling items (widen / multiball),
 * ball trail, recent-score history.
 * Serve state: at start, after losing a ball and after a level clear
 * the ball rests on the paddle and only launches on click / tap /
 * Space, so the player can aim the paddle first.
 */
interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
}
interface Item {
  x: number;
  y: number;
  kind: "W" | "M";
}
interface Game {
  balls: Ball[];
  paddleX: number;
  paddleW: number;
  bricks: boolean[];
  score: number;
  lives: number;
  level: number;
  items: Item[];
  trail: { x: number; y: number }[];
}

const DIFFS = [
  { id: "easy", label: t("かんたん"), paddleW: 120, speed: 3.4 },
  { id: "normal", label: t("ふつう"), paddleW: 90, speed: 4.4 },
  { id: "hard", label: t("むずかしい"), paddleW: 70, speed: 5.4 },
] as const;

function makeBall(level: number, speed: number): Ball {
  const s = speed * (1 + (level - 1) * 0.15);
  return { x: W / 2, y: H - 60, vx: s * 0.75, vy: -s * 0.85 };
}

function initial(diffId: string, level = 1, score = 0, lives = 3): Game {
  const d = DIFFS.find((x) => x.id === diffId) ?? DIFFS[1];
  return {
    balls: [makeBall(level, d.speed)],
    paddleX: W / 2 - d.paddleW / 2,
    paddleW: d.paddleW,
    bricks: new Array(ROWS * COLS).fill(true),
    score,
    lives,
    level,
    items: [],
    trail: [],
  };
}

function loadHistory(): number[] {
  try {
    const p = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as number[];
    return Array.isArray(p) ? p.filter((n) => typeof n === "number").slice(0, 5) : [];
  } catch {
    return [];
  }
}

export default function BreakoutApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [diffId, setDiffId] = useLocal<string>("webos.breakout.diff.v1", "normal");
  const [sound, setSound] = useLocal<boolean>("webos.breakout.sound.v1", true);
  const gameRef = useRef<Game>(initial(diffId));
  const rafRef = useRef(0);
  const [state, setState] = useState<"ready" | "serving" | "playing" | "paused" | "lost">("ready");
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [level, setLevel] = useState(1);
  const [history, setHistory] = useState<number[]>(loadHistory);
  const { stats, recordScore } = useGameStats("breakout");
  const recordedRef = useRef(false);
  // Execution policy opt-in (2026-12-18, A-2): the render loop
  // only runs while this window is actually visible — minimized
  // or on another desk, the game simply waits (state lives in
  // refs, and the loop's clock restarts on return, so nothing
  // teleports or is lost).
  const winVisible = useAppVisible("breakout");
  const stateRef = useRef(state);
  stateRef.current = state;
  // Synchronous serve flag: set the moment a ball is lost / a level
  // is cleared, so the rAF loop stops physics immediately instead of
  // waiting for the React state update to land (which could otherwise
  // deduct another life on the next frame).
  const serveRef = useRef(false);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const diffRef = useRef(diffId);
  diffRef.current = diffId;
  const keysRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false });
  // True while the user is engaged with THIS window (pointer or
  // focus inside the app root). The window-level key handler must
  // not steal Space/P from other apps while Breakout sits in the
  // background.
  const engagedRef = useRef(false);

  useEffect(() => {
    if (state === "lost" && !recordedRef.current) {
      recordedRef.current = true;
      recordScore(gameRef.current.score);
      setHistory((prev) => {
        const next = [gameRef.current.score, ...prev].slice(0, 5);
        try {
          localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch { /* ignore */ }
        return next;
      });
    }
    if (state === "playing") recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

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
    // falling items
    for (const it of g.items) {
      ctx.fillStyle = it.kind === "W" ? "#4ade80" : "#f472b6";
      ctx.beginPath();
      ctx.arc(it.x, it.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 12px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(it.kind, it.x, it.y + 1);
    }
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(g.paddleX, H - 18, g.paddleW, 10);
    // trail then balls (ball color changes per level)
    g.trail.forEach((p, i) => {
      ctx.globalAlpha = (i + 1) / g.trail.length * 0.25;
      ctx.fillStyle = LEVEL_COLORS[(g.level - 1) % LEVEL_COLORS.length];
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    ctx.fillStyle = LEVEL_COLORS[(g.level - 1) % LEVEL_COLORS.length];
    for (const b of g.balls) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  useEffect(() => {
    if (!winVisible) return;
    draw(gameRef.current);
    let last = performance.now();
    const loop = (now: number) => {
      // Frame-rate independence: dt is in 60 fps-frame units
      // (clamped so a stalled tab cannot teleport the ball), so
      // the game runs at the same speed on 120 Hz displays too.
      const dt = Math.min((now - last) / 16.667, 2);
      last = now;
      if (stateRef.current === "serving" || serveRef.current) {
        // ball rests on the paddle; paddle still moves (keys + pointer)
        const g = gameRef.current;
        if (keysRef.current.left) g.paddleX = Math.max(0, g.paddleX - 7 * dt);
        if (keysRef.current.right) g.paddleX = Math.min(W - g.paddleW, g.paddleX + 7 * dt);
        if (g.balls.length) {
          g.balls[0].x = g.paddleX + g.paddleW / 2;
          g.balls[0].y = H - 26;
        }
        g.trail = [];
        draw(g);
      } else if (stateRef.current === "playing") {
        const g = gameRef.current;
        const d = DIFFS.find((x) => x.id === diffRef.current) ?? DIFFS[1];
        // keyboard paddle movement
        if (keysRef.current.left) g.paddleX = Math.max(0, g.paddleX - 7 * dt);
        if (keysRef.current.right) g.paddleX = Math.min(W - g.paddleW, g.paddleX + 7 * dt);
        // items fall; catch to apply
        g.items = g.items.filter((it) => {
          it.y += 2.2 * dt;
          if (it.y > H - 28 && it.x > g.paddleX && it.x < g.paddleX + g.paddleW) {
            if (it.kind === "W") {
              g.paddleW = Math.min(160, g.paddleW + 30);
              g.paddleX = Math.max(0, Math.min(W - g.paddleW, g.paddleX - 15));
            } else if (g.balls.length) {
              const src = g.balls[0];
              g.balls.push({ x: src.x, y: src.y, vx: -src.vx, vy: src.vy });
            }
            if (soundRef.current) beep(980, 0.1, "sine", 0.1);
            return false;
          }
          return it.y < H + 12;
        });
        const remaining: Ball[] = [];
        for (const b of g.balls) {
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          if (b.x < 7 || b.x > W - 7) b.vx *= -1;
          if (b.y < 7) b.vy *= -1;
          if (b.y > H - 25 && b.y < H - 8 && b.x > g.paddleX && b.x < g.paddleX + g.paddleW && b.vy > 0) {
            b.vy *= -1;
            b.vx += ((b.x - (g.paddleX + g.paddleW / 2)) / (g.paddleW / 2)) * 1.4;
            // Repeated edge hits used to grow |vx| without bound
            // until the ball tunneled through everything; clamp it.
            b.vx = Math.max(-12, Math.min(12, b.vx));
            if (soundRef.current) beep(500, 0.05, "sine", 0.06);
          }
          if (b.y > H) continue; // this ball is lost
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
              if (soundRef.current) beep(720, 0.05, "square", 0.05);
              // ~18% of bricks drop an item
              if (Math.random() < 0.18) {
                g.items.push({ x: col * BRICK_W + BRICK_W / 2, y: top + BRICK_H, kind: Math.random() < 0.5 ? "W" : "M" });
              }
            }
          }
          remaining.push(b);
        }
        g.balls = remaining;
        if (g.bricks.every((x) => !x)) {
          // level clear: next level, faster ball, bricks restored;
          // the new ball waits on the paddle for a serve
          const nl = g.level + 1;
          const keepScore = g.score;
          const keepLives = g.lives;
          gameRef.current = initial(diffRef.current, nl, keepScore, keepLives);
          setLevel(nl);
          serveRef.current = true;
          setState("serving");
          if (soundRef.current) beep(880, 0.2, "triangle", 0.12);
        } else if (!g.balls.length) {
          g.lives -= 1;
          setLives(g.lives);
          if (soundRef.current) beep(160, 0.25, "sawtooth", 0.1);
          if (g.lives <= 0) {
            setState("lost");
          } else {
            // next ball waits on the paddle instead of launching at once
            g.balls = [makeBall(g.level, d.speed)];
            g.items = [];
            g.trail = [];
            serveRef.current = true;
            setState("serving");
          }
        }
        // trail follows the first ball
        if (g.balls.length) {
          g.trail.push({ x: g.balls[0].x, y: g.balls[0].y });
          if (g.trail.length > 8) g.trail.shift();
        }
        draw(g);
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [winVisible]);

  // keyboard controls
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      // Never steal keys from text entry anywhere in the OS, and
      // only drive the game while this window is the engaged one:
      // a background Breakout window must not eat the Space/P the
      // user types into another app (nor toggle its own pause).
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!engagedRef.current) return;
      if (e.key === "ArrowLeft") keysRef.current.left = true;
      if (e.key === "ArrowRight") keysRef.current.right = true;
      if (e.key === " " || e.key === "p" || e.key === "P") {
        e.preventDefault();
        if (stateRef.current === "serving" || serveRef.current) {
          serveRef.current = false;
          setState("playing");
        } else setState((s) => (s === "playing" ? "paused" : s === "paused" ? "playing" : s));
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") keysRef.current.left = false;
      if (e.key === "ArrowRight") keysRef.current.right = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const start = () => {
    gameRef.current = initial(diffId);
    setScore(0);
    setLives(3);
    setLevel(1);
    serveRef.current = true;
    setState("serving");
    draw(gameRef.current);
  };

  const launch = () => {
    if (stateRef.current !== "serving" && !serveRef.current) return;
    serveRef.current = false;
    setState("playing");
    if (soundRef.current) beep(600, 0.05, "sine", 0.06);
  };

  const changeDiff = (id: string) => {
    setDiffId(id);
    gameRef.current = initial(id);
    setScore(0);
    setLives(3);
    setLevel(1);
    serveRef.current = false;
    setState("ready");
    draw(gameRef.current);
  };

  const movePaddle = (clientX: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = ((clientX - rect.left) / rect.width) * W;
    const g = gameRef.current;
    g.paddleX = Math.min(W - g.paddleW, Math.max(0, x - g.paddleW / 2));
    if (stateRef.current !== "playing") draw(g);
  };

  const disengage = () => {
    engagedRef.current = false;
    keysRef.current.left = false;
    keysRef.current.right = false;
  };

  return (
    <div
      className="flex h-full flex-col items-center overflow-y-auto bg-slate-900 p-4 text-slate-100"
      onPointerEnter={() => { engagedRef.current = true; }}
      onPointerLeave={disengage}
      onFocus={() => { engagedRef.current = true; }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) disengage();
      }}
    >
      {/* Header */}
      <div className="mb-2 flex w-full max-w-[30rem] items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/20 text-lg ring-1 ring-orange-400/40"><LucideGlyph name="brick-wall" size={18} /></span>
        <h1 className="text-base font-bold">{t("ブロック崩し")}</h1>
        <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium ${state === "lost" ? "bg-red-600" : state === "paused" ? "bg-amber-600" : state === "serving" ? "bg-sky-600" : state === "playing" ? "bg-emerald-600" : "bg-white/10"}`}>
          {state === "lost" ? t("ゲームオーバー") : state === "paused" ? t("一時停止中") : state === "serving" ? t("発射待ち") : state === "playing" ? t("プレイ中") : t("待機中")}
        </span>
      </div>
      {/* Status chips */}
      <div className="mb-2 grid w-full max-w-[30rem] grid-cols-4 gap-1.5 text-center text-xs">
        <div className="rounded-lg bg-white/5 px-1 py-1.5 ring-1 ring-white/10">{t("スコア")}<div className="font-mono text-sm font-bold">{score}</div></div>
        <div className="rounded-lg bg-white/5 px-1 py-1.5 ring-1 ring-white/10">{t("レベル {n}", { n: level })}<div className="font-mono text-sm font-bold">Lv.{level}</div></div>
        <div className="rounded-lg bg-white/5 px-1 py-1.5 ring-1 ring-white/10">{t("ライフ")}<div className="flex items-center justify-center gap-0.5 text-sm">{lives > 0 ? Array.from({ length: Math.max(0, lives) }).map((_, i) => <LucideGlyph key={i} name="heart" size={13} color="#e11d48" />) : "—"}</div></div>
        <div className="rounded-lg bg-white/5 px-1 py-1.5 ring-1 ring-white/10">{t("ベスト")}<div className="font-mono text-sm font-bold">{stats.best ?? 0}</div></div>
      </div>
      {/* Control bar */}
      <div className="mb-2 flex w-full max-w-[30rem] flex-wrap items-center gap-1.5">
        <button className="rounded-lg bg-sky-600 px-4 py-1.5 text-sm font-medium hover:bg-sky-500" onClick={state === "serving" ? launch : start}>
          {state === "serving" ? t("発射") : state === "playing" || state === "paused" ? t("リスタート") : t("スタート")}
        </button>
        <button className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20" onClick={() => setState((s) => (s === "playing" ? "paused" : s === "paused" ? "playing" : s))} disabled={state !== "playing" && state !== "paused"}>
          {state === "paused" ? t("再開") : t("一時停止")}
        </button>
        <div className="flex overflow-hidden rounded-lg ring-1 ring-white/15">
          {DIFFS.map((d) => (
            <button key={d.id} className={`px-2 py-1.5 text-xs ${d.id === diffId ? "bg-sky-600 font-bold" : "bg-white/5 hover:bg-white/10"}`} onClick={() => changeDiff(d.id)}>
              {t(d.label)}
            </button>
          ))}
        </div>
        <button className="ml-auto rounded-lg bg-white/10 px-2.5 py-1.5 text-xs hover:bg-white/20" onClick={() => setSound(!sound)}>
          {t("効果音")}: {sound ? t("オン") : t("オフ")}
        </button>
      </div>
      {state === "lost" && <p className="mb-2 text-sm font-bold text-red-400">{t("残りライフが0になりました")}</p>}
      {state === "paused" && <p className="mb-2 text-sm font-bold text-amber-300">{t("一時停止中")}</p>}
      {state === "serving" && <p className="mb-2 text-sm font-bold text-sky-300">{t("パドルを合わせて、クリック／タップ／スペースで発射")}</p>}
      {/* Board container */}
      <div className="relative w-full max-w-[30rem]">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          className="w-full touch-none rounded-2xl ring-1 ring-white/15"
          onPointerMove={(e) => movePaddle(e.clientX)}
          onPointerDown={(e) => {
            movePaddle(e.clientX);
            if (stateRef.current === "ready" || stateRef.current === "lost") start();
            else if (stateRef.current === "serving" || serveRef.current) launch();
          }}
          onTouchMove={(e) => movePaddle(e.touches[0].clientX)}
        />
      </div>
      <p className="mt-2 text-center text-xs text-slate-500">
        {t("マウス/タッチでパドルを動かす")} / {t("←→キーでも移動できます")}
        <br />{t("アイテム: W=パドル拡大 M=マルチボール")}
        <br />{t("全ブロック破壊でボール速度アップの次レベルへ")}
      </p>
      <div className="mt-2 w-full max-w-[30rem] rounded-xl bg-white/5 px-3 py-2 ring-1 ring-white/10">
        <p className="text-xs font-bold text-slate-300">{t("直近のスコア")}</p>
        <p className="mt-0.5 text-sm text-slate-400">{history.length ? history.join(" / ") : t("履歴なし")}</p>
      </div>
      <div className="mt-3">
        <StatsLine stats={stats} />
      </div>
    </div>
  );
}
