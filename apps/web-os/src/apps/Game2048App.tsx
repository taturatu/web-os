import { useCallback, useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { StatsLine, beep, useGameStats, useLocal } from "./packs/shared";

import { t } from "../lib/i18n";
import "./i18n/Game2048App";
import { I18nText } from "../components/I18nText";
type Board = number[];

/**
 * 2048 (1.3): undo, board persistence, move counter, max tile, timer,
 * target-tile choice, new-record celebration, move sounds, restart confirm.
 * Legacy best key webos.2048.best is preserved.
 * Reaching the target no longer ends the run: the win overlay offers
 * "keep playing" (persisted) so 4096+ tiles stay reachable, and the
 * final game-over score is then recorded as well.
 */
const STATE_KEY = "webos.2048.state.v1";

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

interface SavedState {
  board: Board;
  score: number;
  moves: number;
  elapsed: number;
  /** true once the player chose "keep playing" past the target tile */
  cont?: boolean;
}

function loadSaved(): SavedState | null {
  try {
    const p = JSON.parse(localStorage.getItem(STATE_KEY) ?? "null") as SavedState | null;
    if (p && Array.isArray(p.board) && p.board.length === 16 && p.board.some((v) => v > 0)) return p;
    return null;
  } catch {
    return null;
  }
}

export default function Game2048App() {
  const savedRef = useRef<SavedState | null>(null);
  if (savedRef.current === null) savedRef.current = loadSaved() ?? { board: [], score: 0, moves: 0, elapsed: 0 };
  const initial = savedRef.current;
  const [board, setBoard] = useState<Board>(() => (initial.board.length === 16 ? initial.board : freshBoard()));
  const [score, setScore] = useState(initial.score);
  const [moves, setMoves] = useState(initial.moves);
  const [elapsed, setElapsed] = useState(initial.elapsed);
  const [best, setBest] = useState(() => Number(localStorage.getItem("webos.2048.best") ?? 0));
  const [target, setTarget] = useLocal<number>("webos.2048.target.v1", 2048);
  const [sound, setSound] = useLocal<boolean>("webos.2048.sound.v1", true);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [continueAfterWin, setContinueAfterWin] = useState(() => initial.cont ?? false);
  const [resumed] = useState(() => initial.moves > 0);
  const historyRef = useRef<{ board: Board; score: number; moves: number }[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const over = !canMove(board);
  const won = board.some((v) => v >= target);
  // The win overlay blocks play until the player chooses to keep
  // playing past the target (classic 2048) or to restart.
  const winPending = won && !continueAfterWin;
  const blockedRef = useRef(false);
  blockedRef.current = over || winPending;
  const maxTile = Math.max(...board);
  const isNewRecord = best > 0 && score >= best && moves > 0;
  const { stats, recordScore } = useGameStats("game2048", "webos.2048.best");
  const recordedRef = useRef(false);
  useEffect(() => {
    if ((over || won) && !recordedRef.current) {
      recordedRef.current = true;
      recordScore(score);
      if (sound) beep(won ? 880 : 180, 0.25, "triangle", 0.12);
    }
    if (!over && !won) recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over, won]);

  // elapsed timer (stops on game over and while the win choice is up)
  useEffect(() => {
    if (over || winPending) return;
    const id = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [over, winPending]);

  // persist board so the game can be resumed later
  useEffect(() => {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify({ board, score, moves, elapsed, cont: continueAfterWin } satisfies SavedState));
    } catch { /* ignore */ }
  }, [board, score, moves, elapsed, continueAfterWin]);

  const doMove = useCallback(
    (dir: "left" | "right" | "up" | "down") => {
      if (blockedRef.current) return;
      setBoard((b) => {
        const { board: moved, gained } = move(b, dir);
        if (moved.every((v, i) => v === b[i])) return b;
        historyRef.current.push({ board: b, score, moves });
        if (historyRef.current.length > 30) historyRef.current.shift();
        setCanUndo(true);
        setMoves((m) => m + 1);
        if (gained) {
          if (sound) beep(520 + Math.min(gained, 400), 0.06, "sine", 0.08);
          setScore((s) => {
            const ns = s + gained;
            setBest((bb) => {
              const nb = Math.max(bb, ns);
              localStorage.setItem("webos.2048.best", String(nb));
              return nb;
            });
            return ns;
          });
        } else if (sound) {
          beep(330, 0.04, "sine", 0.05);
        }
        return addRandom(moved);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [score, moves, sound],
  );

  const undo = () => {
    const prev = historyRef.current.pop();
    if (!prev) return;
    setBoard(prev.board);
    setScore(prev.score);
    setMoves(prev.moves);
    setCanUndo(historyRef.current.length > 0);
    if (sound) beep(440, 0.06, "sine", 0.08);
  };

  const restart = () => {
    setBoard(freshBoard());
    setScore(0);
    setMoves(0);
    setElapsed(0);
    setContinueAfterWin(false);
    historyRef.current = [];
    setCanUndo(false);
    setConfirmRestart(false);
    recordedRef.current = false;
  };

  const keepPlaying = () => {
    setContinueAfterWin(true);
    // allow the final game-over score to be recorded into stats too
    recordedRef.current = false;
    if (sound) beep(660, 0.08, "sine", 0.08);
  };

  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    const tt = e.touches[0];
    touchStart.current = { x: tt.clientX, y: tt.clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const tt = e.changedTouches[0];
    const dx = tt.clientX - start.x;
    const dy = tt.clientY - start.y;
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
      if ((e.key === "z" || e.key === "Z") && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doMove]);

  return (
    <div className="flex h-full flex-col items-center overflow-y-auto bg-[#faf8ef] p-4 text-[#776e65]">
      {/* Header */}
      <div className="mb-2 flex w-full max-w-sm items-center gap-2">
        <h1 className="text-3xl font-extrabold">2048</h1>
        <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-bold text-white ${over ? "bg-red-500" : won ? "bg-emerald-500" : "bg-[#bbada0]"}`}>
          {over ? t("ゲームオーバー") : won && continueAfterWin ? t("🎉 達成・そのまま継続中") : won ? t("2048達成！") : t("プレイ中")}
        </span>
      </div>
      {resumed && moves > 0 && <p className="mb-1 text-xs text-[#8f7a66]">{t("続きから再開しました")}</p>}
      {isNewRecord && !over && <p className="mb-1 animate-pulse text-sm font-bold text-amber-600">{t("新記録更新中！")}</p>}
      {/* Score chips */}
      <div className="mb-2 grid w-full max-w-sm grid-cols-4 gap-1.5 text-center">
        <div className="rounded-lg bg-[#bbada0] px-1 py-1 text-white">
          <div className="text-[10px] uppercase">{t("スコア")}</div>
          <div className="font-bold">{score}</div>
        </div>
        <div className="rounded-lg bg-[#bbada0] px-1 py-1 text-white">
          <div className="text-[10px] uppercase">{t("ベスト")}</div>
          <div className="font-bold">{best}</div>
        </div>
        <div className="rounded-lg bg-[#bbada0] px-1 py-1 text-white">
          <div className="text-[10px] uppercase">{t("手数")}</div>
          <div className="font-bold">{moves}</div>
        </div>
        <div className="rounded-lg bg-[#bbada0] px-1 py-1 text-white">
          <div className="text-[10px] uppercase">{t("最大タイル")}</div>
          <div className="font-bold">{maxTile}</div>
        </div>
      </div>
      {/* Control bar */}
      <div className="mb-2 flex w-full max-w-sm flex-wrap items-center gap-1.5 text-xs">
        <span className="inline-flex items-center gap-1 font-medium"><LucideGlyph name="timer" size={13} /> {t("経過 {s}秒", { s: elapsed })}</span>
        <div className="flex items-center gap-1">
          <span>{t("目標")}</span>
          <div className="flex overflow-hidden rounded-lg ring-1 ring-[#bbada0]">
            {[2048, 4096].map((tg) => (
              <button key={tg} className={`px-2 py-1 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8f7a66] ${tg === target ? "bg-[#8f7a66] font-bold text-white" : "bg-white/60"}`} onClick={() => setTarget(tg)}>
                {tg}
              </button>
            ))}
          </div>
        </div>
        <button className="ml-auto rounded-lg bg-[#8f7a66] px-2.5 py-1.5 font-medium text-white hover:bg-[#7d6a58] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={undo} disabled={!canUndo}>
          {t("アンドゥ")}
        </button>
        <button className="rounded-lg bg-white/60 px-2.5 py-1.5 ring-1 ring-[#bbada0] hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={() => setSound(!sound)}>
          {t("効果音")}: {sound ? t("オン") : t("オフ")}
        </button>
        {!confirmRestart ? (
          <button className="rounded-lg bg-white/60 px-2.5 py-1.5 ring-1 ring-[#bbada0] hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={() => setConfirmRestart(true)}>
            {t("リスタート")}
          </button>
        ) : (
          <span className="flex items-center gap-1 rounded-lg bg-red-100 px-2 py-1 ring-1 ring-red-300">
            <span className="text-red-700">{t("本当にリスタートしますか？")}</span>
            <button className="min-h-10 rounded bg-red-500 px-3 py-2 font-bold text-white hover:bg-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={restart}>{t("はい、リスタート")}</button>
            <button className="min-h-10 rounded bg-white px-3 py-2 ring-1 ring-red-300 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={() => setConfirmRestart(false)}>{t("キャンセル")}</button>
          </span>
        )}
      </div>
      {/* Board container */}
      <div className="relative grid w-full max-w-sm touch-none grid-cols-4 gap-2 rounded-2xl bg-[#bbada0] p-2 shadow-inner" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {board.map((v, i) => (
          <div
            key={i}
            className={`flex aspect-square items-center justify-center rounded-lg text-2xl font-extrabold ${TILE_STYLE[v] ?? "bg-[#3c3a32] text-white"} ${v === maxTile && v >= 128 ? "ring-2 ring-amber-500" : ""}`}
          >
            {v || ""}
          </div>
        ))}
        {(over || winPending) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-2xl bg-white/70">
            <p className="text-2xl font-extrabold">{winPending ? <I18nText jp={"2048達成！"} /> : t("ゲームオーバー")}</p>
            <p className="flex items-center gap-1 text-sm">{t("手数")} {moves} / <LucideGlyph name="timer" size={12} /> {elapsed}s</p>
            {winPending && !over ? (
              <div className="flex gap-2">
                <button className="rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={keepPlaying}>
                  {t("このまま続ける")}
                </button>
                <button className="rounded-lg bg-[#8f7a66] px-4 py-2 font-medium text-white hover:bg-[#7d6a58] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={restart}>
                  {t("もう一度")}
                </button>
              </div>
            ) : (
              <button className="rounded-lg bg-[#8f7a66] px-4 py-2 font-medium text-white hover:bg-[#7d6a58] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={restart}>
                {t("もう一度")}
              </button>
            )}
            {winPending && !over && <p className="px-4 text-center text-xs">{t("続けると4096など、さらに大きなタイルを目指せます")}</p>}
          </div>
        )}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-1 sm:hidden">
        <span />
        <button className="rounded bg-[#bbada0] px-4 py-2 text-white hover:bg-[#9c8b7a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={() => doMove("up")}><LucideGlyph name="chevron-up" size={16} /></button>
        <span />
        <button className="rounded bg-[#bbada0] px-4 py-2 text-white hover:bg-[#9c8b7a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={() => doMove("left")}><LucideGlyph name="chevron-left" size={16} /></button>
        <button className="rounded bg-[#bbada0] px-4 py-2 text-white hover:bg-[#9c8b7a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={() => doMove("down")}><LucideGlyph name="chevron-down" size={16} /></button>
        <button className="rounded bg-[#bbada0] px-4 py-2 text-white hover:bg-[#9c8b7a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={() => doMove("right")}><LucideGlyph name="chevron-right" size={16} /></button>
      </div>
      <p className="mt-2 text-xs">{t("矢印キー／スワイプでタイルを滑らせて合体させよう")}</p>
      <div className="mt-1 [&>div]:text-[#776e65]">
        <StatsLine stats={stats} showBest={false} />
      </div>
    </div>
  );
}
