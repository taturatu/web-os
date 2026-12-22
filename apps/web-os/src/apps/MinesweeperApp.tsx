import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePhoneLayout } from "../lib/phoneLayout";
import { AppHeader, BTN2, StatsLine, Tabs, beep, useGameStats, useLocal } from "./packs/shared";

import { t } from "../lib/i18n";
import "./i18n/MinesweeperApp";
import { I18nText } from "../components/I18nText";

/**
 * Minesweeper (1.4): difficulty levels, timer, first-click 3x3 safety,
 * chording, hints, per-difficulty best times, question marks, sound.
 * On loss, correctly flagged mines keep their flag and wrong flags are
 * shown as ❌; every cell carries an aria-label (row/column/state).
 */
interface Diff {
  id: string;
  w: number;
  h: number;
  mines: number;
  label: string;
}
const DIFFS: Diff[] = [
  { id: "easy", w: 9, h: 9, mines: 10, label: t("初級 9×9") },
  { id: "mid", w: 10, h: 10, mines: 15, label: t("中級 10×10") },
  { id: "hard", w: 16, h: 16, mines: 40, label: t("上級 16×16") },
];
const BEST_KEY = "webos.minesweeper.best.v1";

interface Cell {
  mine: boolean;
  open: boolean;
  flag: boolean;
  question: boolean;
  count: number;
}

function neighborsOf(i: number, w: number, h: number): number[] {
  const x = i % w;
  const y = Math.floor(i / w);
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < w && ny >= 0 && ny < h) out.push(ny * w + nx);
    }
  }
  return out;
}

function build(firstClick: number, d: Diff): Cell[] {
  const cells: Cell[] = Array.from({ length: d.w * d.h }, () => ({ mine: false, open: false, flag: false, question: false, count: 0 }));
  const safe = new Set([firstClick, ...neighborsOf(firstClick, d.w, d.h)]);
  let placed = 0;
  while (placed < d.mines) {
    const i = Math.floor(Math.random() * d.w * d.h);
    if (safe.has(i) || cells[i].mine) continue;
    cells[i].mine = true;
    placed += 1;
  }
  for (let i = 0; i < cells.length; i++) {
    if (cells[i].mine) continue;
    cells[i].count = neighborsOf(i, d.w, d.h).filter((n) => cells[n].mine).length;
  }
  return cells;
}

function loadBest(): Record<string, number> {
  try {
    const p = JSON.parse(localStorage.getItem(BEST_KEY) ?? "{}") as Record<string, number>;
    return p && typeof p === "object" ? p : {};
  } catch {
    return {};
  }
}

const NUM_COLORS = ["", "text-sky-600 dark:text-sky-400", "text-emerald-600 dark:text-emerald-400", "text-red-600 dark:text-red-400", "text-violet-600 dark:text-violet-400", "text-amber-600 dark:text-amber-400", "text-cyan-600 dark:text-cyan-300", "text-pink-600 dark:text-pink-400", "text-slate-500 dark:text-slate-300"];

export default function MinesweeperApp() {
  const phone = usePhoneLayout();
  const [diffId, setDiffId] = useLocal<string>("webos.minesweeper.diff.v1", "mid");
  const diff = DIFFS.find((d) => d.id === diffId) ?? DIFFS[1];
  const [sound, setSound] = useLocal<boolean>("webos.minesweeper.sound.v1", true);
  const [flagMode, setFlagMode] = useState(false);
  const pressTimer = useRef<number | null>(null);
  const longPressed = useRef(false);
  const [cells, setCells] = useState<Cell[] | null>(null);
  const [state, setState] = useState<"ready" | "playing" | "won" | "lost">("ready");
  const [seconds, setSeconds] = useState(0);
  const [hints, setHints] = useState(3);
  const [hintIdx, setHintIdx] = useState<number | null>(null);
  const [bestMap, setBestMap] = useState<Record<string, number>>(loadBest);
  const [newBest, setNewBest] = useState(false);
  const { stats, recordResult } = useGameStats("minesweeper");
  const recordedRef = useRef(false);

  useEffect(() => {
    if (state !== "playing") return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [state]);

  useEffect(() => {
    if ((state === "won" || state === "lost") && !recordedRef.current) {
      recordedRef.current = true;
      recordResult(state === "won" ? "win" : "lose");
      if (sound) beep(state === "won" ? 880 : 160, 0.25, "triangle", 0.15);
      if (state === "won") {
        setBestMap((prev) => {
          if (prev[diff.id] !== undefined && prev[diff.id] <= seconds) return prev;
          const next = { ...prev, [diff.id]: seconds };
          try {
            localStorage.setItem(BEST_KEY, JSON.stringify(next));
          } catch { /* ignore */ }
          setNewBest(true);
          return next;
        });
      }
    }
    if (state === "ready" || state === "playing") recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const floodOpen = useCallback(
    (board: Cell[], starts: number[]): { next: Cell[]; hitMine: boolean } => {
      const next = board.map((c) => ({ ...c }));
      let hitMine = false;
      const stack = [...starts];
      while (stack.length) {
        const cur = stack.pop()!;
        if (next[cur].open || next[cur].flag) continue;
        if (next[cur].mine) {
          hitMine = true;
          continue;
        }
        next[cur].open = true;
        next[cur].question = false;
        if (next[cur].count === 0) stack.push(...neighborsOf(cur, diff.w, diff.h));
      }
      // On loss reveal only unflagged mines: a correctly flagged mine keeps
      // its flag, and a flag on a safe cell stays visible as a wrong flag.
      if (hitMine) next.forEach((c) => { if (c.mine && !c.flag) c.open = true; });
      return { next, hitMine };
    },
    [diff],
  );

  const afterOpen = useCallback(
    (next: Cell[], hitMine: boolean) => {
      setCells(next);
      if (hitMine) {
        setState("lost");
        return;
      }
      const opened = next.filter((c) => c.open && !c.mine).length;
      if (opened === diff.w * diff.h - diff.mines) setState("won");
      else setState("playing");
    },
    [diff],
  );

  const open = useCallback(
    (i: number) => {
      let board = cells;
      if (!board) {
        board = build(i, diff);
        setState("playing");
        setSeconds(0);
      }
      const cell = board[i];
      if (cell.flag) return;
      if (cell.open) {
        // chording: open number with enough flags around opens the rest
        if (cell.count === 0) return;
        const ns = neighborsOf(i, diff.w, diff.h);
        const flagCount = ns.filter((n) => board![n].flag).length;
        if (flagCount !== cell.count) return;
        const targets = ns.filter((n) => !board![n].open && !board![n].flag);
        if (!targets.length) return;
        const { next, hitMine } = floodOpen(board, targets);
        if (sound) beep(520, 0.06, "sine", 0.08);
        setHintIdx(null);
        afterOpen(next, hitMine);
        return;
      }
      const { next, hitMine } = floodOpen(board, [i]);
      if (sound && !hitMine) beep(660, 0.05, "sine", 0.07);
      setHintIdx(null);
      afterOpen(next, hitMine);
    },
    [cells, diff, floodOpen, afterOpen, sound],
  );

  const cycleMark = (i: number) => {
    if (!cells || cells[i].open || state === "won" || state === "lost") return;
    setCells(cells.map((c, j) => {
      if (j !== i) return c;
      if (!c.flag && !c.question) return { ...c, flag: true };
      if (c.flag) return { ...c, flag: false, question: true };
      return { ...c, question: false };
    }));
    if (sound) beep(440, 0.05, "square", 0.05);
  };

  const reset = (d: Diff = diff) => {
    setCells(null);
    setState("ready");
    setSeconds(0);
    setHints(3);
    setHintIdx(null);
    setNewBest(false);
  };

  const useHint = () => {
    if (!cells || hints <= 0 || state !== "playing") return;
    const safeCells = cells.map((c, i) => (!c.open && !c.mine && !c.flag ? i : -1)).filter((i) => i >= 0);
    if (!safeCells.length) return;
    setHintIdx(safeCells[Math.floor(Math.random() * safeCells.length)]);
    setHints((h) => h - 1);
    if (sound) beep(980, 0.12, "sine", 0.1);
  };

  const handleCellClick = (i: number) => {
    if (longPressed.current) {
      longPressed.current = false;
      return;
    }
    if (state === "lost" || state === "won") return;
    if (flagMode) cycleMark(i);
    else open(i);
  };

  const flags = useMemo(() => (cells ? cells.filter((c) => c.flag).length : 0), [cells]);
  const openedSafe = useMemo(() => (cells ? cells.filter((c) => c.open && !c.mine).length : 0), [cells]);
  const totalSafe = diff.w * diff.h - diff.mines;
  const pct = Math.round((openedSafe / totalSafe) * 100);
  const shown: Cell[] = cells ?? Array.from({ length: diff.w * diff.h }, () => ({ mine: false, open: false, flag: false, question: false, count: 0 }));
  const best = bestMap[diff.id];

  return (
    <div className="flex h-full flex-col items-center overflow-y-auto bg-slate-50 p-4 text-slate-800 dark:bg-slate-900 dark:text-slate-100 sm:p-5">
      {/* Header (D00 WebUI kit): title + status chip, no emoji tile */}
      <div className="mb-3 w-full max-w-md">
        <AppHeader
          title={t("マインスイーパ")}
          actions={
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium text-white ${state === "won" ? "bg-emerald-600" : state === "lost" ? "bg-rose-600" : "bg-slate-500 dark:bg-white/15 dark:text-slate-100"}`}>
              {state === "won" ? t("クリア！") : state === "lost" ? t("ゲームオーバー") : state === "playing" ? t("プレイ中") : t("待機中")}
            </span>
          }
        />
      </div>
      {/* Control bar: difficulty tabs + sound + hint */}
      <div className="mb-3 flex w-full max-w-md flex-wrap items-center gap-1.5">
        <Tabs
          items={DIFFS.map((d) => ({ value: d.id, label: t(d.label) }))}
          value={diff.id}
          onChange={(v) => { const d = DIFFS.find((x) => x.id === v) ?? DIFFS[1]; setDiffId(d.id); reset(d); }}
        />
        <button className={BTN2 + " ml-auto"} onClick={() => setSound(!sound)}>
          {t("効果音")}: {sound ? t("オン") : t("オフ")}
        </button>
        <button className={BTN2} onClick={useHint} disabled={hints <= 0 || state !== "playing"}>
          {t("ヒント（残り{count}）", { count: hints })}
        </button>
      </div>
      {/* Status cards */}
      <div className="mb-3 grid w-full max-w-md grid-cols-4 gap-2 text-center text-xs">
        <div className="rounded-[10px] bg-white px-1 py-2 shadow-sm ring-1 ring-slate-200 dark:bg-white/5 dark:shadow-none dark:ring-white/10"><span className="text-slate-500 dark:text-slate-400">{t("残り")}</span><div className="font-mono text-sm font-bold tabular-nums">{diff.mines - flags}</div></div>
        <div className="rounded-[10px] bg-white px-1 py-2 shadow-sm ring-1 ring-slate-200 dark:bg-white/5 dark:shadow-none dark:ring-white/10"><span className="text-slate-500 dark:text-slate-400">{t("タイマー")}</span><div className="font-mono text-sm font-bold tabular-nums">{t("{s}秒", { s: seconds })}</div></div>
        <div className="rounded-[10px] bg-white px-1 py-2 shadow-sm ring-1 ring-slate-200 dark:bg-white/5 dark:shadow-none dark:ring-white/10"><span className="text-slate-500 dark:text-slate-400">{t("残り安全マス {n}", { n: totalSafe - openedSafe })}</span><div className="font-mono text-sm font-bold tabular-nums">{pct}%</div></div>
        <div className="rounded-[10px] bg-white px-1 py-2 shadow-sm ring-1 ring-slate-200 dark:bg-white/5 dark:shadow-none dark:ring-white/10"><span className="text-slate-500 dark:text-slate-400">{t("ベストタイム")}</span><div className="font-mono text-sm font-bold tabular-nums">{best !== undefined ? t("{s}秒", { s: best }) : t("記録なし")}</div></div>
      </div>
      <div className="mb-3 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
        <div className="h-full bg-emerald-500 transition-all duration-200" style={{ width: `${pct}%` }} />
      </div>
      {newBest && state === "won" && <p className="mb-2 rounded-full bg-amber-400/20 px-3 py-1 text-sm font-bold text-amber-600 dark:text-amber-300">{t("新しいベストタイム！")}</p>}
      {hintIdx !== null && state === "playing" && <p className="mb-2 text-xs text-cyan-600 dark:text-cyan-300">{t("光っているマスは安全そう")}</p>}
      <button className="mb-3 rounded-full bg-white px-4 py-1.5 text-xl shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-50 active:scale-[0.98] dark:bg-white/10 dark:ring-white/10 dark:hover:bg-white/20" onClick={() => reset()} aria-label={t("マインスイーパ")}>
        {state === "lost" ? "😵" : state === "won" ? "😎" : "🙂"}
      </button>
      {/* Board container (play surface keeps its game expression) */}
      <div className="rounded-2xl bg-slate-200/70 p-2 ring-1 ring-slate-300/70 dark:bg-black/30 dark:ring-white/10">
        <div className="tap-dense grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${diff.w}, minmax(0,1fr))`, width: diff.w > 12 ? "min(94vw, 30rem)" : "min(92vw, 24rem)" }}>
          {shown.map((c, i) => {
            const wrongFlag = state === "lost" && c.flag && !c.mine;
            const cellLabel = `${t("{r}行{c}列", { r: Math.floor(i / diff.w) + 1, c: (i % diff.w) + 1 })}: ${
              c.open ? (c.mine ? t("地雷") : c.count > 0 ? String(c.count) : t("空き")) : wrongFlag ? t("旗（間違い）") : c.flag ? t("旗") : c.question ? "？" : t("未オープン")
            }`;
            return (
            <button
              key={i}
              aria-label={cellLabel}
              className={`aspect-square rounded text-sm font-bold ${
                i === hintIdx && !c.open ? "bg-cyan-400/70 animate-pulse" : wrongFlag ? "bg-rose-200 text-rose-700 ring-1 ring-rose-400 dark:bg-rose-500/30 dark:text-rose-200" : c.open ? c.mine ? "bg-red-600 text-white" : "bg-slate-900/5 dark:bg-white/10" : "bg-white shadow-sm ring-1 ring-slate-300 transition hover:bg-slate-100 active:scale-[0.97] dark:bg-white/25 dark:shadow-none dark:ring-0 dark:hover:bg-white/35"
              } ${c.open && !c.mine ? NUM_COLORS[c.count] : ""}`}
              onClick={() => handleCellClick(i)}
              onContextMenu={(e) => {
                e.preventDefault();
                cycleMark(i);
              }}
              onPointerDown={(e) => {
                if (e.pointerType !== "touch") return;
                longPressed.current = false;
                pressTimer.current = window.setTimeout(() => {
                  longPressed.current = true;
                  cycleMark(i);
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
              {c.open ? (c.mine ? "💣" : c.count > 0 ? c.count : "") : c.flag ? (wrongFlag ? "❌" : "🚩") : c.question ? "？" : ""}
            </button>
            );
          })}
        </div>
      </div>
      {phone && (
        <button
          className={`mt-3 rounded-full px-4 py-2 text-sm font-medium shadow-sm transition active:scale-[0.98] ${flagMode ? "bg-amber-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-300 dark:bg-white/10 dark:text-slate-100 dark:ring-white/10"}`}
          onClick={() => setFlagMode((v) => !v)}
        >
          {<I18nText jp={"旗モード:"} />}{flagMode ? t("ON（タップで旗）") : "OFF"}
        </button>
      )}
      <p className="mt-3 text-center text-xs text-slate-500 dark:text-slate-400">
        {phone ? t("タップで開く / 長押し or 旗モードで旗") : t("左クリックで開く / 右クリックで旗")}
        <br />{t("開いた数字をクリックすると、旗の数が合えば周囲を一括オープン")}
        <br />{t("右クリックで 旗→？→なし と切り替え")}
      </p>
      <div className="mt-2">
        <StatsLine stats={stats} />
      </div>
    </div>
  );
}
