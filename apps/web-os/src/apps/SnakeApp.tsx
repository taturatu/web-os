import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { StatsLine, beep, useGameStats, useLocal } from "./packs/shared";

import { t } from "../lib/i18n";
import { useAppVisible } from "../lib/power";
import "./i18n/SnakeApp";

/**
 * Snake (1.3): speed levels, wrap / obstacle modes, pause, countdown,
 * recent-score history, sound, grid toggle, board sizes, D-pad options.
 * Bonus food: a time-limited golden food (+3 pts, grows by one) drops
 * after every 5 normal foods.
 */
interface Pt {
  x: number;
  y: number;
}

const eq = (a: Pt, b: Pt) => a.x === b.x && a.y === b.y;
const SPEEDS = [
  { id: "slow", ms: 190, label: t("ゆっくり") },
  { id: "normal", ms: 130, label: t("ふつう") },
  { id: "fast", ms: 85, label: t("はやい") },
] as const;
const SIZES = [14, 18, 22] as const;
const HISTORY_KEY = "webos.snake.history.v1";

function loadHistory(): number[] {
  try {
    const p = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as number[];
    return Array.isArray(p) ? p.filter((n) => typeof n === "number").slice(0, 5) : [];
  } catch {
    return [];
  }
}

export default function SnakeApp() {
  const [size, setSize] = useLocal<number>("webos.snake.size.v1", 18);
  const [speedId, setSpeedId] = useLocal<string>("webos.snake.speed.v1", "normal");
  const [wrap, setWrap] = useLocal<boolean>("webos.snake.wrap.v1", false);
  const [obstaclesOn, setObstaclesOn] = useLocal<boolean>("webos.snake.obstacles.v1", false);
  const [sound, setSound] = useLocal<boolean>("webos.snake.sound.v1", true);
  const [showGrid, setShowGrid] = useLocal<boolean>("webos.snake.grid.v1", true);
  const [dpadAlways, setDpadAlways] = useLocal<boolean>("webos.snake.dpad.v1", false);
  const speed = SPEEDS.find((s) => s.id === speedId) ?? SPEEDS[1];

  const center = Math.floor(size / 2);
  const [snake, setSnake] = useState<Pt[]>([{ x: center, y: center }, { x: center - 1, y: center }, { x: center - 2, y: center }]);
  const [food, setFood] = useState<Pt>({ x: center + 5, y: center });
  // Bonus food: appears after every 5 normal foods, vanishes after
  // BONUS_TTL ticks. Eating it is worth +3 points and one growth step.
  const [bonus, setBonus] = useState<Pt | null>(null);
  const [bonusTtl, setBonusTtl] = useState(0);
  const [bonusScore, setBonusScore] = useState(0);
  const foodsEatenRef = useRef(0);
  const [obstacles, setObstacles] = useState<Pt[]>([]);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [dead, setDead] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [history, setHistory] = useState<number[]>(loadHistory);
  const { stats, recordScore } = useGameStats("snake", "webos.snake.best");
  const best = stats.best ?? 0;
  // Execution policy opt-in (2026-12-18, A-2): the game tick
  // pauses while this window is not visible (minimized / other
  // desk / hidden tab) and resumes on return — the snake simply
  // waits, exactly like the manual pause.
  const winVisible = useAppVisible("snake");
  const dir = useRef<Pt>({ x: 1, y: 0 });
  const pendingDir = useRef<Pt>({ x: 1, y: 0 });
  const stateRef = useRef({ snake, food, obstacles, wrap, obstaclesOn, size, bonus, bonusTtl, bonusScore });
  stateRef.current = { snake, food, obstacles, wrap, obstaclesOn, size, bonus, bonusTtl, bonusScore };

  const randomFree = (occupied: Pt[], sz: number): Pt => {
    for (;;) {
      const p = { x: Math.floor(Math.random() * sz), y: Math.floor(Math.random() * sz) };
      if (!occupied.some((s) => eq(s, p))) return p;
    }
  };

  const reset = () => {
    const c = Math.floor(size / 2);
    const s = [{ x: c, y: c }, { x: c - 1, y: c }, { x: c - 2, y: c }];
    const obs: Pt[] = [];
    if (obstaclesOn) {
      for (let k = 0; k < Math.floor(size / 2); k++) obs.push(randomFree([...s, ...obs], size));
    }
    setObstacles(obs);
    setSnake(s);
    setFood(randomFree([...s, ...obs], size));
    setBonus(null);
    setBonusTtl(0);
    setBonusScore(0);
    foodsEatenRef.current = 0;
    dir.current = { x: 1, y: 0 };
    pendingDir.current = { x: 1, y: 0 };
    setDead(false);
    setPaused(false);
    setRunning(false);
    setCountdown(3);
  };

  // countdown 3-2-1 then start moving
  useEffect(() => {
    if (countdown <= 0) return;
    if (countdown === 1) {
      const id = setTimeout(() => {
        setCountdown(0);
        setRunning(true);
      }, 600);
      return () => clearTimeout(id);
    }
    const id = setTimeout(() => setCountdown((c) => c - 1), 600);
    return () => clearTimeout(id);
  }, [countdown]);

  useEffect(() => {
    if (!running || paused || countdown > 0 || !winVisible) return;
    const id = setInterval(() => {
      dir.current = pendingDir.current;
      const { snake: cur, food: curFood, obstacles: obs, wrap: wrapOn, size: sz, bonus: curBonus, bonusTtl: curTtl, bonusScore: curBonusScore } = stateRef.current;
      // bonus food countdown: expire when its time runs out
      if (curBonus) {
        if (curTtl <= 1) {
          setBonus(null);
          setBonusTtl(0);
        } else {
          setBonusTtl(curTtl - 1);
        }
      }
      let head = { x: cur[0].x + dir.current.x, y: cur[0].y + dir.current.y };
      if (wrapOn) {
        head = { x: (head.x + sz) % sz, y: (head.y + sz) % sz };
      }
      const hitWall = head.x < 0 || head.y < 0 || head.x >= sz || head.y >= sz;
      if (hitWall || cur.some((s) => eq(s, head)) || obs.some((o) => eq(o, head))) {
        setRunning(false);
        setDead(true);
        const score = cur.length - 3 + curBonusScore;
        recordScore(score);
        setHistory((prev) => {
          const next = [score, ...prev].slice(0, 5);
          try {
            localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
          } catch { /* ignore */ }
          return next;
        });
        if (sound) beep(150, 0.3, "sawtooth", 0.12);
        return;
      }
      const next = [head, ...cur];
      if (curBonus && eq(head, curBonus)) {
        // bonus: +3 points and grow by one (tail is kept this tick)
        setBonus(null);
        setBonusTtl(0);
        setBonusScore((s) => s + 3);
        if (sound) beep(1180, 0.12, "sine", 0.12);
      } else if (eq(head, curFood)) {
        const newFood = randomFree(next, sz);
        setFood(newFood);
        foodsEatenRef.current += 1;
        if (sound) beep(760, 0.07, "sine", 0.1);
        // every 5 normal foods, drop a time-limited bonus (unless one is active)
        if (!curBonus && foodsEatenRef.current % 5 === 0) {
          setBonus(randomFree([...next, newFood, ...obs], sz));
          setBonusTtl(45);
        }
      } else {
        next.pop();
      }
      setSnake(next);
    }, speed.ms);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, paused, countdown, speed.ms, sound, winVisible]);

  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const turn = (x: number, y: number) => {
    if (dir.current.x === -x && dir.current.y === -y) return;
    pendingDir.current = { x, y };
  };

  const togglePause = () => {
    if (!running || dead) return;
    setPaused((p) => !p);
  };

  const score = snake.length - 3 + bonusScore;

  return (
    <div
      className="flex h-full flex-col items-center overflow-y-auto bg-slate-900 p-4 text-slate-100 outline-none"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp") turn(0, -1);
        if (e.key === "ArrowDown") turn(0, 1);
        if (e.key === "ArrowLeft") turn(-1, 0);
        if (e.key === "ArrowRight") turn(1, 0);
        if (e.key === " ") {
          e.preventDefault();
          if (dead || (!running && countdown === 0)) reset();
          else togglePause();
        }
        if (e.key === "p" || e.key === "P") togglePause();
      }}
    >
      {/* Header */}
      <div className="mb-2 flex w-full max-w-sm items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime-500/20 text-lg ring-1 ring-lime-400/40">🐍</span>
        <h1 className="text-base font-bold">{t("スネーク")}</h1>
        <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium ${dead ? "bg-red-600" : paused ? "bg-amber-600" : running ? "bg-emerald-600" : "bg-white/10"}`}>
          {dead ? t("ゲームオーバー") : paused ? t("一時停止中") : countdown > 0 ? t("カウントダウン") : running ? t("プレイ中") : t("待機中")}
        </span>
      </div>
      {/* Status chips */}
      <div className="mb-2 grid w-full max-w-sm grid-cols-3 gap-1.5 text-center text-xs">
        <div className="rounded-lg bg-white/5 px-1 py-1.5 ring-1 ring-white/10">{t("スコア")}<div className="font-mono text-sm font-bold">{score}</div></div>
        <div className="rounded-lg bg-white/5 px-1 py-1.5 ring-1 ring-white/10">{t("長さ")}<div className="font-mono text-sm font-bold">{snake.length}</div></div>
        <div className="rounded-lg bg-white/5 px-1 py-1.5 ring-1 ring-white/10">{t("ベスト")}<div className="font-mono text-sm font-bold">{best}</div></div>
      </div>
      {/* Control bar */}
      <div className="mb-2 flex w-full max-w-sm flex-wrap items-center gap-1.5">
        <button className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium hover:bg-sky-500" onClick={reset}>
          {running || dead ? t("リスタート") : t("スタート")}
        </button>
        <button className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20" onClick={togglePause} disabled={!running || dead}>
          {paused ? t("再開") : t("一時停止")}
        </button>
        <div className="flex overflow-hidden rounded-lg ring-1 ring-white/15">
          {SPEEDS.map((s) => (
            <button key={s.id} className={`px-2 py-1.5 text-xs ${s.id === speedId ? "bg-sky-600 font-bold" : "bg-white/5 hover:bg-white/10"}`} onClick={() => setSpeedId(s.id)}>
              {t(s.label)}
            </button>
          ))}
        </div>
        <div className="flex overflow-hidden rounded-lg ring-1 ring-white/15">
          {SIZES.map((s) => (
            <button key={s} className={`px-2 py-1.5 text-xs ${s === size ? "bg-sky-600 font-bold" : "bg-white/5 hover:bg-white/10"}`} onClick={() => { setSize(s); setRunning(false); setDead(false); setSnake([{ x: Math.floor(s / 2), y: Math.floor(s / 2) }, { x: Math.floor(s / 2) - 1, y: Math.floor(s / 2) }, { x: Math.floor(s / 2) - 2, y: Math.floor(s / 2) }]); setFood({ x: Math.floor(s / 2) + 5, y: Math.floor(s / 2) }); setObstacles([]); }}>
              {s}
            </button>
          ))}
        </div>
      </div>
      {/* Settings toggles */}
      <div className="mb-2 flex w-full max-w-sm flex-wrap gap-1.5 text-xs">
        <button className={`rounded-full px-2.5 py-1 ring-1 ${wrap ? "bg-sky-600 ring-sky-400" : "bg-white/5 ring-white/15"}`} onClick={() => setWrap(!wrap)}>{t("壁すり抜け")}: {wrap ? t("オン") : t("オフ")}</button>
        <button className={`rounded-full px-2.5 py-1 ring-1 ${obstaclesOn ? "bg-sky-600 ring-sky-400" : "bg-white/5 ring-white/15"}`} onClick={() => setObstaclesOn(!obstaclesOn)}>{t("障害物")}: {obstaclesOn ? t("オン") : t("オフ")}</button>
        <button className={`rounded-full px-2.5 py-1 ring-1 ${sound ? "bg-sky-600 ring-sky-400" : "bg-white/5 ring-white/15"}`} onClick={() => setSound(!sound)}>{t("効果音")}: {sound ? t("オン") : t("オフ")}</button>
        <button className={`rounded-full px-2.5 py-1 ring-1 ${showGrid ? "bg-sky-600 ring-sky-400" : "bg-white/5 ring-white/15"}`} onClick={() => setShowGrid(!showGrid)}>{t("グリッド表示")}: {showGrid ? t("オン") : t("オフ")}</button>
        <button className={`rounded-full px-2.5 py-1 ring-1 ${dpadAlways ? "bg-sky-600 ring-sky-400" : "bg-white/5 ring-white/15"}`} onClick={() => setDpadAlways(!dpadAlways)}>{t("Dパッド常時表示")}: {dpadAlways ? t("オン") : t("オフ")}</button>
      </div>
      {/* Board container */}
      <div className="relative">
        <div
          className={`grid touch-none gap-[2px] rounded-2xl p-2 ring-1 ring-white/10 ${showGrid ? "bg-black/40" : "bg-black/70"}`}
          style={{ gridTemplateColumns: `repeat(${size}, minmax(0,1fr))`, width: "min(88vw, 24rem)" }}
          onTouchStart={(e) => {
            const tt = e.touches[0];
            touchStart.current = { x: tt.clientX, y: tt.clientY };
          }}
          onTouchEnd={(e) => {
            const start = touchStart.current;
            touchStart.current = null;
            if (!start) return;
            const tt = e.changedTouches[0];
            const dx = tt.clientX - start.x;
            const dy = tt.clientY - start.y;
            if (Math.max(Math.abs(dx), Math.abs(dy)) < 16) {
              if (!running && !dead && countdown === 0) reset();
              return;
            }
            if (Math.abs(dx) > Math.abs(dy)) turn(dx > 0 ? 1 : -1, 0);
            else turn(0, dy > 0 ? 1 : -1);
          }}
        >
          {Array.from({ length: size * size }, (_, i) => {
            const x = i % size;
            const y = Math.floor(i / size);
            const isHead = eq(snake[0], { x, y });
            const isBody = snake.slice(1).some((s) => s.x === x && s.y === y);
            const isFood = food.x === x && food.y === y;
            const isBonus = bonus !== null && bonus.x === x && bonus.y === y;
            const isObs = obstacles.some((o) => o.x === x && o.y === y);
            return (
              <div
                key={i}
                className={`aspect-square rounded-[3px] ${isHead ? "bg-lime-300" : isBody ? "bg-lime-500" : isBonus ? "bg-amber-400 animate-pulse ring-1 ring-amber-200" : isFood ? "bg-red-500" : isObs ? "bg-slate-500" : showGrid ? "bg-white/5" : "bg-transparent"}`}
              />
            );
          })}
        </div>
        {countdown > 0 && (
          <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/50">
            <span className="text-6xl font-extrabold text-white">{countdown}</span>
          </div>
        )}
        {paused && (
          <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/50">
            <span className="text-2xl font-bold text-white">{t("一時停止中")}</span>
          </div>
        )}
      </div>
      <div className={`mt-3 grid grid-cols-3 gap-1 ${dpadAlways ? "" : "sm:hidden"}`}>
        <span />
        <button className="rounded bg-white/10 px-4 py-2" onClick={() => turn(0, -1)}><LucideGlyph name="chevron-up" size={16} /></button>
        <span />
        <button className="rounded bg-white/10 px-4 py-2" onClick={() => turn(-1, 0)}><LucideGlyph name="chevron-left" size={16} /></button>
        <button className="rounded bg-white/10 px-4 py-2" onClick={() => turn(0, 1)}><LucideGlyph name="chevron-down" size={16} /></button>
        <button className="rounded bg-white/10 px-4 py-2" onClick={() => turn(1, 0)}><LucideGlyph name="chevron-right" size={16} /></button>
      </div>
      {bonus && (
        <p className="mt-2 animate-pulse text-center text-xs font-bold text-amber-300">{t("ボーナス出現中！ あと{count}ステップで消える（+3点）", { count: bonusTtl })}</p>
      )}
      <p className="mt-2 text-center text-xs text-slate-500">{t("矢印キー／盤面スワイプで操作（盤面タップでスタート）")}<br />{t("スペース: 一時停止／再開")}<br />{t("金色のボーナスは通常フード5個ごとに出現し、時間内に取ると+3点＆成長")}</p>
      {dead && <p className="mt-1 font-bold text-red-400">{t("ゲームオーバー")}</p>}
      <div className="mt-2 w-full max-w-sm rounded-xl bg-white/5 px-3 py-2 ring-1 ring-white/10">
        <p className="text-xs font-bold text-slate-300">{t("直近のスコア")}</p>
        <p className="mt-0.5 text-sm text-slate-400">{history.length ? history.join(" / ") : t("履歴なし")}</p>
      </div>
      <div className="mt-2">
        <StatsLine stats={stats} showBest={false} />
      </div>
    </div>
  );
}
