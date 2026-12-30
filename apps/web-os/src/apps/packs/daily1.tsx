import { useEffect, useRef, useState, type ReactNode } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, CHIP, H, IN, LBL, ROOT, SEL, StatsLine, beep, useGameStats, useLocal, AppHeader, Tabs, Switch } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

import { t } from "../../lib/i18n";
import "../i18n/pack-daily1";
import { I18nText } from "../../components/I18nText";
/* ---------------- 倉庫番 ---------------- */
const LEVELS: string[][] = [
  [
    "########",
    "#      #",
    "# .$$@ #",
    "#  .   #",
    "#      #",
    "########",
  ],
  [
    " ######## ",
    " #      # ",
    " # $##  # ",
    "## $. . # ",
    "#  $#@  # ",
    "#   .   # ",
    " ######## ",
  ],
  [
    "##########",
    "#    .   #",
    "# $$ ### #",
    "# . .#@  #",
    "# $$ .   #",
    "#        #",
    "##########",
  ],
  [
    "########",
    "#      #",
    "# $  . #",
    "# $  . #",
    "#  @   #",
    "########",
  ],
  [
    "#########",
    "#       #",
    "# $$    #",
    "# .. @  #",
    "#       #",
    "#########",
  ],
  [
    "##########",
    "#        #",
    "# $ $ $  #",
    "# . . .@ #",
    "#        #",
    "##########",
  ],
  [
    "########",
    "#      #",
    "# $  . #",
    "# $  . #",
    "#  @   #",
    "########",
  ],
];
interface SokState { walls: Set<string>; goals: Set<string>; boxes: Set<string>; player: string }
function parseLevel(rows: string[]): SokState {
  const walls = new Set<string>(), goals = new Set<string>(), boxes = new Set<string>();
  let player = "0,0";
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const k = `${x},${y}`;
    if (ch === "#") walls.add(k);
    if (ch === "." || ch === "*" || ch === "+") goals.add(k);
    if (ch === "$" || ch === "*") boxes.add(k);
    if (ch === "@" || ch === "+") player = k;
  }));
  return { walls, goals, boxes, player };
}
const keyOf = (x: number, y: number) => `${x},${y}`;
/* In-progress board auto-save: level, box positions, player, move/push counts and elapsed time.
   Walls and goals are static per level, so they are rebuilt from parseLevel on resume. */
interface SokSave { level: number; boxes: string[]; player: string; moves: number; pushes: number; elapsed: number; log?: string }
const SOK_SAVE_KEY = "webos.sokoban.autosave.v1";
function readSokSave(): SokSave | null {
  try {
    const raw = localStorage.getItem(SOK_SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SokSave;
    if (typeof s.level !== "number" || s.level < 0 || s.level >= LEVELS.length || !Array.isArray(s.boxes) || typeof s.player !== "string") return null;
    return s;
  } catch { return null; }
}
export function SokobanApp() {
  const phone = usePhoneLayout();
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const [initialSave] = useState<SokSave | null>(() => readSokSave());
  const [resumed, setResumed] = useState(!!initialSave && initialSave.moves > 0);
  const [levelIdx, setLevelIdx] = useState(initialSave?.level ?? 0);
  const [state, setState] = useState<SokState>(() => {
    if (!initialSave) return parseLevel(LEVELS[0]);
    const base = parseLevel(LEVELS[initialSave.level]);
    return { ...base, boxes: new Set(initialSave.boxes), player: initialSave.player };
  });
  const [history, setHistory] = useState<{ s: SokState; pushes: number; moves: number; log: string }[]>([]);
  const [redoStack, setRedoStack] = useState<{ s: SokState; pushes: number; moves: number; log: string }[]>([]);
  const [moves, setMoves] = useState(initialSave?.moves ?? 0);
  const [pushes, setPushes] = useState(initialSave?.pushes ?? 0);
  // Move log: one arrow per step taken (walks and pushes alike), kept in sync with the undo/redo
  // snapshots so undoing also rewinds the log. Saved with the autosave so a resumed game keeps its log.
  const [moveLog, setMoveLog] = useState(initialSave?.log ?? "");
  const [sound, setSound] = useLocal("webos.sokoban.sound.v1", true);
  const [zoom, setZoom] = useLocal("webos.sokoban.zoom.v1", "M");
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClearBest, setConfirmClearBest] = useState(false);
  const [unclearedOnly, setUnclearedOnly] = useState(false);
  const [clearedOnly, setClearedOnly] = useState(false);
  const [copiedStatus, setCopiedStatus] = useState("");
  const [best, setBest] = useLocal<Record<string, number>>("webos.sokoban.best", {});
  const [bestPushes, setBestPushes] = useLocal<Record<string, number>>("webos.sokoban.bestpushes", {});
  const [elapsedSec, setElapsedSec] = useState(initialSave?.elapsed ?? 0);
  const [timerPaused, setTimerPaused] = useState(false);
  const [hint, setHint] = useState<{ sig: string; box: string; stand: string; dx: number; dy: number } | null>(null);
  const [markLeft, setMarkLeft] = useState(false);
  const [bestTime, setBestTime] = useLocal<Record<string, number>>("webos.sokoban.besttime", {});
  const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const stats = useGameStats("sokoban");
  const recordedRef = useRef("");
  const rows = LEVELS[levelIdx];
  const height = rows.length, width = Math.max(...rows.map((r) => r.length));
  const won = [...state.goals].every((g) => state.boxes.has(g)) && state.goals.size > 0;
  const deadBoxes = (() => {
    // Boxes (not on a goal) that can never move again: cornered against walls, or locked in a solid 2x2 of walls/boxes.
    const out = new Set<string>();
    for (const b of state.boxes) {
      if (state.goals.has(b)) continue;
      const [x, y] = b.split(",").map(Number);
      const wallAt = (dx: number, dy: number) => state.walls.has(keyOf(x + dx, y + dy));
      const corner = (wallAt(0, -1) || wallAt(0, 1)) && (wallAt(-1, 0) || wallAt(1, 0)) && ((wallAt(0, -1) && (wallAt(-1, 0) || wallAt(1, 0))) || (wallAt(0, 1) && (wallAt(-1, 0) || wallAt(1, 0))));
      if (corner) { out.add(b); continue; }
      const solid = (cx: number, cy: number) => state.walls.has(keyOf(cx, cy)) || state.boxes.has(keyOf(cx, cy));
      for (const ox of [-1, 0]) for (const oy of [-1, 0]) {
        if (solid(x + ox, y + oy) && solid(x + ox + 1, y + oy) && solid(x + ox, y + oy + 1) && solid(x + ox + 1, y + oy + 1)) { out.add(b); break; }
      }
    }
    return out;
  })();
  const deadlocked = deadBoxes.size > 0;
  const onGoal = [...state.boxes].filter((b) => state.goals.has(b)).length;
  const goalPct = state.goals.size > 0 ? Math.round((onGoal / state.goals.size) * 100) : 0;
  const bestMovesHere = best[String(levelIdx)];
  const bestDiff = bestMovesHere !== undefined && moves > 0 ? moves - bestMovesHere : null;
  const bestPushesHere = bestPushes[String(levelIdx)];
  const bestPushesDiff = bestPushesHere !== undefined && pushes > 0 ? pushes - bestPushesHere : null;
  const bestTimeHere = bestTime[String(levelIdx)];
  const bestTimeDiff = bestTimeHere !== undefined && moves > 0 ? elapsedSec - bestTimeHere : null;
  const canMoveDir = (dx: number, dy: number) => {
    // A direction is usable only if the next cell is free, or holds a box whose far side is free.
    if (won) return false;
    const [px, py] = state.player.split(",").map(Number);
    const nk = keyOf(px + dx, py + dy);
    if (state.walls.has(nk)) return false;
    if (state.boxes.has(nk)) {
      const bk = keyOf(px + dx * 2, py + dy * 2);
      if (state.walls.has(bk) || state.boxes.has(bk)) return false;
    }
    return true;
  };
  const stateSig = `${state.player}|${[...state.boxes].sort().join(";")}`;
  const findHint = () => {
    // BFS over cells the player can walk to without pushing (no walls / boxes), then find a box
    // whose push-side cell is reachable and whose far side is free. The hint is keyed to the
    // current board signature, so it disappears on its own as soon as the board changes.
    const reach = new Set<string>([state.player]);
    const queue = [state.player];
    while (queue.length) {
      const cur = queue.shift()!;
      const [cx, cy] = cur.split(",").map(Number);
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
        const nk = keyOf(cx + dx, cy + dy);
        if (reach.has(nk) || state.walls.has(nk) || state.boxes.has(nk)) continue;
        reach.add(nk);
        queue.push(nk);
      }
    }
    const ordered = [...state.boxes].sort((a, b) => (state.goals.has(a) ? 1 : 0) - (state.goals.has(b) ? 1 : 0));
    for (const b of ordered) {
      const [bx, by] = b.split(",").map(Number);
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
        const dest = keyOf(bx + dx, by + dy);
        if (state.walls.has(dest) || state.boxes.has(dest)) continue;
        if (!reach.has(keyOf(bx - dx, by - dy))) continue;
        setHint({ sig: stateSig, box: b, stand: keyOf(bx - dx, by - dy), dx, dy });
        return;
      }
    }
    setHint({ sig: stateSig, box: "", stand: "", dx: 0, dy: 0 });
  };
  const hintActive = hint !== null && hint.sig === stateSig;
  const nextUnclearedIdx = (() => {
    for (let k = 1; k < LEVELS.length; k++) {
      const i = (levelIdx + k) % LEVELS.length;
      if (best[String(i)] === undefined) return i;
    }
    return -1;
  })();
  const prevUnclearedIdx = (() => {
    // Mirror of nextUnclearedIdx in the other direction: the nearest not-yet-cleared level
    // when scanning backwards (wrapping around), so players can jump either way.
    for (let k = 1; k < LEVELS.length; k++) {
      const i = ((levelIdx - k) % LEVELS.length + LEVELS.length) % LEVELS.length;
      if (best[String(i)] === undefined) return i;
    }
    return -1;
  })();
  const clearedCount = LEVELS.filter((_, i) => best[String(i)] !== undefined).length;
  const allCleared = clearedCount === LEVELS.length;
  const started = moves > 0;
  useEffect(() => {
    if (won || !started || timerPaused) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [won, started, timerPaused]);
  useEffect(() => {
    // Auto-save the in-progress board so reopening the app resumes where the player left off.
    // Undo history is not saved, so it starts empty after a resume. A cleared board drops the save
    // instead, so a finished level never reopens as an already-won board (which would re-record the score).
    try {
      if (won) localStorage.removeItem(SOK_SAVE_KEY);
      else localStorage.setItem(SOK_SAVE_KEY, JSON.stringify({ level: levelIdx, boxes: [...state.boxes], player: state.player, moves, pushes, elapsed: elapsedSec, log: moveLog } satisfies SokSave));
    } catch { /* storage unavailable */ }
  }, [won, levelIdx, state, moves, pushes, elapsedSec, moveLog]);
  useEffect(() => {
    if (won) {
      if (sound) { beep(880, 0.15); beep(1174, 0.2, "sine", 0.15, 0.15); }
      setBest((b) => {
        const cur = b[String(levelIdx)];
        return cur && cur <= moves ? b : { ...b, [String(levelIdx)]: moves };
      });
      setBestPushes((b) => {
        const cur = b[String(levelIdx)];
        return cur !== undefined && cur <= pushes ? b : { ...b, [String(levelIdx)]: pushes };
      });
      setBestTime((b) => {
        const cur = b[String(levelIdx)];
        return cur !== undefined && cur <= elapsedSec ? b : { ...b, [String(levelIdx)]: elapsedSec };
      });
      const mark = `${levelIdx}:${moves}`;
      if (recordedRef.current !== mark) {
        recordedRef.current = mark;
        stats.recordScore(moves, true);
        stats.recordResult("win");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won]);
  const load = (idx: number) => { setLevelIdx(idx); setState(parseLevel(LEVELS[idx])); setHistory([]); setRedoStack([]); setMoves(0); setPushes(0); setMoveLog(""); setElapsedSec(0); setTimerPaused(false); setConfirmReset(false); setConfirmClearBest(false); setResumed(false); };
  const clearBestForLevel = () => {
    // Drop this level's best moves / pushes / time records so it counts as not cleared again.
    const k = String(levelIdx);
    setBest((b) => { const n = { ...b }; delete n[k]; return n; });
    setBestPushes((b) => { const n = { ...b }; delete n[k]; return n; });
    setBestTime((b) => { const n = { ...b }; delete n[k]; return n; });
    setConfirmClearBest(false);
  };
  const move = (dx: number, dy: number) => {
    if (won) return;
    const [px, py] = state.player.split(",").map(Number);
    const nx = px + dx; const ny = py + dy;
    const nk = keyOf(nx, ny);
    if (state.walls.has(nk)) return;
    let boxes = state.boxes;
    let pushed = false;
    if (boxes.has(nk)) {
      const bx = nx + dx; const by = ny + dy;
      const bk = keyOf(bx, by);
      if (state.walls.has(bk) || boxes.has(bk)) return;
      boxes = new Set(boxes); boxes.delete(nk); boxes.add(bk);
      pushed = true;
    }
    setHistory((h) => [...h.slice(-99), { s: state, pushes, moves, log: moveLog }]);
    setRedoStack([]);
    setState({ ...state, boxes, player: nk });
    setMoves((m) => m + 1);
    setMoveLog((l) => l + (dx === 1 ? "→" : dx === -1 ? "←" : dy === 1 ? "↓" : "↑"));
    if (pushed) { setPushes((v) => v + 1); if (sound) beep(440, 0.05); }
    else if (sound) beep(660, 0.03);
  };
  const tapCell = (x: number, y: number) => {
    if (won) return;
    const start = state.player;
    const target = keyOf(x, y);
    if (start === target) return;
    // BFS over empty cells (no walls / boxes): walk the whole way to the tapped cell in one tap.
    const prev = new Map<string, string>();
    prev.set(start, start);
    const queue = [start];
    while (queue.length) {
      const cur = queue.shift()!;
      if (cur === target) break;
      const [cx, cy] = cur.split(",").map(Number);
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
        const nk = keyOf(cx + dx, cy + dy);
        if (prev.has(nk) || state.walls.has(nk) || state.boxes.has(nk)) continue;
        prev.set(nk, cur);
        queue.push(nk);
      }
    }
    if (!prev.has(target)) {
      // No walking path (e.g. tapped a box): fall back to a single step toward the tap, which may push.
      const [px, py] = start.split(",").map(Number);
      const dx = x - px, dy = y - py;
      if (Math.abs(dx) >= Math.abs(dy)) move(dx > 0 ? 1 : -1, 0);
      else move(0, dy > 0 ? 1 : -1);
      return;
    }
    let steps = 0;
    let cur = target;
    const path: string[] = [];
    while (cur !== start) {
      const p = prev.get(cur)!;
      const [cx, cy] = cur.split(",").map(Number);
      const [qx, qy] = p.split(",").map(Number);
      path.unshift(cx > qx ? "→" : cx < qx ? "←" : cy > qy ? "↓" : "↑");
      cur = p; steps++;
    }
    if (steps === 0) return;
    setHistory((h) => [...h.slice(-99), { s: state, pushes, moves, log: moveLog }]);
    setRedoStack([]);
    setState({ ...state, player: target });
    setMoves((m) => m + steps);
    setMoveLog((l) => l + path.join(""));
    if (sound) beep(660, 0.03);
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setRedoStack((r) => [...r.slice(-99), { s: state, pushes, moves, log: moveLog }]);
    setHistory((h) => h.slice(0, -1)); setState(prev.s); setPushes(prev.pushes); setMoves(prev.moves); setMoveLog(prev.log);
  };
  const redo = () => {
    const nxt = redoStack[redoStack.length - 1];
    if (!nxt) return;
    setHistory((h) => [...h.slice(-99), { s: state, pushes, moves, log: moveLog }]);
    setRedoStack((r) => r.slice(0, -1)); setState(nxt.s); setPushes(nxt.pushes); setMoves(nxt.moves); setMoveLog(nxt.log);
  };
  const undoFive = () => {
    // Undo up to five moves at once, landing on the snapshot taken before the earliest of them.
    // The current state goes onto the redo stack once, so a single redo brings all five back.
    if (history.length < 2) return;
    const targetIdx = Math.max(0, history.length - 5);
    const target = history[targetIdx];
    setRedoStack((r) => [...r.slice(-99), { s: state, pushes, moves, log: moveLog }]);
    setHistory((h) => h.slice(0, targetIdx));
    setState(target.s); setPushes(target.pushes); setMoves(target.moves); setMoveLog(target.log);
  };
  const rewindToStart = () => {
    // Jump straight back to the snapshot taken before the first move, keeping the redo stack and
    // the elapsed timer alive (unlike a full reset, which reloads the level and clears both).
    const first = history[0];
    if (!first) return;
    setRedoStack((r) => [...r.slice(-99), { s: state, pushes, moves, log: moveLog }]);
    setHistory([]);
    setState(first.s); setPushes(first.pushes); setMoves(first.moves); setMoveLog(first.log);
  };
  const redoFive = () => {
    // Redo up to five moves at once, mirroring undoFive: the redo stack's top is the next state,
    // so the destination sits five entries down from the top (or at the bottom when fewer remain).
    // The current state goes onto the history once, so a single undo brings all five back.
    if (redoStack.length < 2) return;
    const targetIdx = Math.max(0, redoStack.length - 5);
    const target = redoStack[targetIdx];
    setHistory((h) => [...h.slice(-99), { s: state, pushes, moves, log: moveLog }]);
    setRedoStack((r) => r.slice(0, targetIdx));
    setState(target.s); setPushes(target.pushes); setMoves(target.moves); setMoveLog(target.log);
  };
  const undoLastPush = () => {
    // Rewind to the snapshot taken just before the most recent push, undoing that push and any walks after it.
    let targetIdx = -1;
    for (let i = history.length - 1; i >= 0; i--) { if (history[i].pushes < pushes) { targetIdx = i; break; } }
    if (targetIdx < 0) return;
    const target = history[targetIdx];
    setRedoStack((r) => [...r.slice(-99), { s: state, pushes, moves, log: moveLog }]);
    setHistory((h) => h.slice(0, targetIdx));
    setState(target.s); setPushes(target.pushes); setMoves(target.moves); setMoveLog(target.log);
  };
  const redoLastPush = () => {
    // Mirror of undoLastPush for the redo stack: advance to the state just after the next undone
    // push, redoing that push and any walks before it in one step. Redo entries hold the state
    // after each undone move (top of stack = next to redo), so the target is the first entry from
    // the top whose push count exceeds the current one. A single undo brings it all back.
    let targetIdx = -1;
    for (let i = redoStack.length - 1; i >= 0; i--) { if (redoStack[i].pushes > pushes) { targetIdx = i; break; } }
    if (targetIdx < 0) return;
    const target = redoStack[targetIdx];
    setHistory((h) => [...h.slice(-99), { s: state, pushes, moves, log: moveLog }]);
    setRedoStack((r) => r.slice(0, targetIdx));
    setState(target.s); setPushes(target.pushes); setMoves(target.moves); setMoveLog(target.log);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typeof e.key !== "string") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        // Single-key shortcuts: H shows a hint, U undoes one move, R redoes one move (mirrors the toolbar buttons).
        const k = e.key.toLowerCase();
        if (k === "h") { e.preventDefault(); findHint(); return; }
        if (k === "u") { e.preventDefault(); undo(); return; }
        if (k === "r") { e.preventDefault(); redo(); return; }
        if (k === "p") { e.preventDefault(); if (started && !won) setTimerPaused((v) => !v); return; }
      }
      const map: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
      const d = map[e.key];
      if (d) { e.preventDefault(); move(d[0], d[1]); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const cellPx = phone ? (zoom === "S" ? "h-7 w-7 text-sm" : zoom === "L" ? "h-10 w-10 text-xl" : "h-8 w-8 text-base") : (zoom === "S" ? "h-7 w-7 text-sm" : zoom === "L" ? "h-11 w-11 text-2xl" : "h-9 w-9 text-lg");
  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-2">
        <AppHeader title={t("倉庫番")} />
        <span className={CHIP}>{t("レベル")}{levelIdx + 1}／{LEVELS.length}</span>
        {resumed && <span className={CHIP}>{t("前回の続きから再開しました")}</span>}
        <span className={CHIP}>{moves} {t("手")}／{t("押した回数")} {pushes}</span>
        <span className={CHIP}><LucideGlyph name="target" size={13} /> {onGoal}／{state.goals.size}</span>
        <span className={CHIP}>{t("クリア済み")} {clearedCount}／{LEVELS.length}</span>
        <span className={CHIP}><LucideGlyph name="timer" size={12} /> {fmtTime(elapsedSec)}{bestTime[String(levelIdx)] !== undefined ? `／${t("最少")} ${fmtTime(bestTime[String(levelIdx)])}` : ""}</span>
        {bestPushes[String(levelIdx)] !== undefined && <span className={CHIP}>{t("押した回数")} {t("最少")} {bestPushes[String(levelIdx)]}</span>}
        {bestDiff !== null && !won && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${bestDiff <= 0 ? "bg-emerald-600/30 text-emerald-200" : "bg-amber-600/30 text-amber-200"}`}>{t("最少")} {bestMovesHere} {t("手")}／{bestDiff > 0 ? `+${bestDiff}` : bestDiff}</span>}
        {bestPushesDiff !== null && !won && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${bestPushesDiff <= 0 ? "bg-emerald-600/30 text-emerald-200" : "bg-amber-600/30 text-amber-200"}`}>{t("押した回数")} {t("最少")} {bestPushesHere}／{bestPushesDiff > 0 ? `+${bestPushesDiff}` : bestPushesDiff}</span>}
        {bestTimeDiff !== null && !won && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${bestTimeDiff <= 0 ? "bg-emerald-600/30 text-emerald-200" : "bg-amber-600/30 text-amber-200"}`}><LucideGlyph name="timer" size={13} /> {t("最少")} {fmtTime(bestTimeHere!)}／{bestTimeDiff > 0 ? "+" : bestTimeDiff < 0 ? "-" : ""}{bestTimeDiff !== 0 ? fmtTime(Math.abs(bestTimeDiff)) : "0:00"}</span>}
        {won && <span className="rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">{<I18nText jp={"クリア！"} />}</span>}
      </div>
      <div className="flex items-center gap-2" aria-label={`🎯 ${onGoal}／${state.goals.size}`}>
        <span className="text-xs text-slate-500 dark:text-slate-400"><LucideGlyph name="target" size={13} /> {onGoal}／{state.goals.size}</span>
        <div className="h-2 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-900">
          <div className={`h-full transition-all ${won ? "bg-amber-400" : "bg-emerald-500"}`} style={{ width: `${goalPct}%` }} />
        </div>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-300">{goalPct}%</span>
      </div>
      {allCleared && <div className="rounded-xl bg-amber-500/20 p-2 text-center font-bold text-amber-200">{<I18nText jp={"全レベル制覇！おめでとうございます"} />}</div>}
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/70 p-2">
        {LEVELS.map((_, i) => (
          i !== levelIdx && ((unclearedOnly && best[String(i)] !== undefined) || (clearedOnly && best[String(i)] === undefined)) ? null : (
          <button key={i} className={i === levelIdx ? BTN : BTN2} onClick={() => load(i)}>
            {best[String(i)] ? <LucideGlyph name="check" size={12} /> : ""} {t("レベル")}{i + 1}{best[String(i)] ? t("（最少{best}手）", { "best": best[String(i)] }) : ""}{bestTime[String(i)] !== undefined ? <> <LucideGlyph name="timer" size={11} />{fmtTime(bestTime[String(i)])}</> : ""}
          </button>
          )
        ))}
        <button className={unclearedOnly ? BTN : BTN2} disabled={clearedCount === 0} onClick={() => { setUnclearedOnly((v) => !v); setClearedOnly(false); }}>{t("未クリアのみ")}</button>
        <button className={clearedOnly ? BTN : BTN2} disabled={clearedCount === 0} onClick={() => { setClearedOnly((v) => !v); setUnclearedOnly(false); }}>{t("クリア済み")}のみ</button>
        <button className={BTN2} onClick={() => load((levelIdx - 1 + LEVELS.length) % LEVELS.length)}><LucideGlyph name="chevron-left" size={13} /> {t("レベル")}</button>
        <button className={BTN2} onClick={() => load((levelIdx + 1) % LEVELS.length)}>{t("レベル")} <LucideGlyph name="chevron-right" size={13} /></button>
        <button className={confirmReset ? BTN : BTN2} onClick={() => { if (confirmReset) load(levelIdx); else { setConfirmReset(true); window.setTimeout(() => setConfirmReset(false), 3000); } }}>
          {confirmReset ? t("本当にリセットしますか？") : t("↺ リセット")}
        </button>
        <button className={BTN2} onClick={undo} disabled={!history.length}>{<I18nText jp={"戻す"} />}</button>
        <button className={BTN2} onClick={redo} disabled={!redoStack.length}>{t("↪ 進む")}</button>
        <button className={BTN2} onClick={redoFive} disabled={redoStack.length < 2}>{t("↪ 進む")}×5</button>
        <button className={BTN2} onClick={undoFive} disabled={history.length < 2}>{<I18nText jp={"戻す"} />}×5</button>
        <button className={BTN2} onClick={undoLastPush} disabled={pushes === 0 || !history.some((h) => h.pushes < pushes)}>{<I18nText jp={"戻す"} />}：{t("押した回数")}</button>
        <button className={BTN2} onClick={redoLastPush} disabled={!redoStack.some((h) => h.pushes > pushes)}>{t("↪ 進む")}：{t("押した回数")}</button>
        <button className={BTN2} onClick={rewindToStart} disabled={!history.length}><LucideGlyph name="skip-back" size={13} /> {t("最初に戻す")}</button>
        {nextUnclearedIdx >= 0 && <button className={BTN2} onClick={() => load(nextUnclearedIdx)}>{t("次のレベルへ")}（{nextUnclearedIdx + 1}）</button>}
        {prevUnclearedIdx >= 0 && prevUnclearedIdx !== nextUnclearedIdx && <button className={BTN2} onClick={() => load(prevUnclearedIdx)}>{t("前の未クリアレベルへ")}（{prevUnclearedIdx + 1}）</button>}
        {LEVELS.length > 1 && <button className={BTN2} onClick={() => {
          // Jump to a random different level, preferring levels not cleared yet.
          const uncleared = LEVELS.map((_, i) => i).filter((i) => i !== levelIdx && best[String(i)] === undefined);
          const pool = uncleared.length ? uncleared : LEVELS.map((_, i) => i).filter((i) => i !== levelIdx);
          if (pool.length) load(pool[Math.floor(Math.random() * pool.length)]);
        }}>{t("🎲 ランダムなレベル")}</button>}
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">{t("ズーム")}
          <select className={SEL} value={zoom} onChange={(e) => setZoom(e.target.value)}>
            <option value="S">{t("小")}</option><option value="M">{t("中")}</option><option value="L">{t("大")}</option>
          </select></label>
        <button className={sound ? BTN : BTN2} onClick={() => setSound((s) => !s)}>{sound ? <I18nText jp={"音ON"} /> : <I18nText jp={"音OFF"} />}</button>
        <button className={timerPaused ? BTN : BTN2} disabled={!started || won} onClick={() => setTimerPaused((v) => !v)}>{timerPaused ? <I18nText jp={"再開"} /> : <I18nText jp={"一時停止"} />}</button>
        <button className={BTN2} disabled={won} onClick={findHint}>{<I18nText jp={"ヒント"} />}</button>
        <button className={markLeft ? BTN : BTN2} disabled={won || state.goals.size - onGoal === 0} onClick={() => setMarkLeft((v) => !v)}><LucideGlyph name="package" size={13} /> {t("まだ🎯に乗っていない箱を強調")}（{state.goals.size - onGoal}）</button>
        {hintActive && (hint.box
          ? <span className={CHIP}><LucideGlyph name="lightbulb" size={12} /> <LucideGlyph name="package" size={12} /> {hint.dy === -1 ? <LucideGlyph name="chevron-up" size={13} /> : hint.dy === 1 ? <LucideGlyph name="chevron-down" size={13} /> : hint.dx === -1 ? <LucideGlyph name="chevron-left" size={13} /> : <LucideGlyph name="chevron-right" size={13} />} ／ <LucideGlyph name="person-standing" size={12} />{t("が立つマスも光ります")}</span>
          : <span className="text-sm text-rose-300">{t("今は押せる箱がありません")}</span>)}
        <span className={CHIP}>H：{<I18nText jp={"ヒント"} />}／U：{<I18nText jp={"戻す"} />}／R：{t("↪ 進む")}／P：{<I18nText jp={"一時停止"} />}</span>
        <button className={BTN2} onClick={async () => {
          const text = `${t("クリア済み")} ${clearedCount}／${LEVELS.length}\n${LEVELS.map((_, i) => `${t("レベル")}${i + 1}${best[String(i)] ? "✅" : "・"}${best[String(i)] ? ` ${best[String(i)]}${t("手")}` : ""}${bestPushes[String(i)] !== undefined ? `／${t("押した回数")} ${bestPushes[String(i)]}` : ""}${bestTime[String(i)] !== undefined ? `／⏱${fmtTime(bestTime[String(i)])}` : ""}`).join("\n")}`;
          try { await navigator.clipboard.writeText(text); setCopiedStatus(t("コピーしました")); }
          catch { setCopiedStatus(t("コピーに失敗しました")); }
        }}>{t("クリア状況をコピー")}</button>
        <button className={BTN2} onClick={async () => {
          const grid = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => {
            const k = keyOf(x, y);
            return state.walls.has(k) ? "🧱" : state.player === k ? "🧑" : state.boxes.has(k) ? (state.goals.has(k) ? "✅" : "📦") : state.goals.has(k) ? "🎯" : "⬜";
          }).join("")).join("\n");
          const text = `${t("レベル")}${levelIdx + 1} ${moves} ${t("手")}／${t("押した回数")} ${pushes} 🎯 ${onGoal}／${state.goals.size}\n${grid}`;
          try { await navigator.clipboard.writeText(text); setCopiedStatus(t("コピーしました")); }
          catch { setCopiedStatus(t("コピーに失敗しました")); }
        }}>{t("盤面をコピー")}</button>
        <button className={BTN2} disabled={!moveLog} onClick={async () => {
          const text = `${t("レベル")}${levelIdx + 1} ${moves} ${t("手")}／${t("押した回数")} ${pushes}\n${moveLog}`;
          try { await navigator.clipboard.writeText(text); setCopiedStatus(t("コピーしました")); }
          catch { setCopiedStatus(t("コピーに失敗しました")); }
        }}>{t("手順をコピー")}（{moveLog.length}）</button>
        <button className={confirmClearBest ? BTN : BTN2} disabled={best[String(levelIdx)] === undefined && bestPushes[String(levelIdx)] === undefined && bestTime[String(levelIdx)] === undefined} onClick={() => { if (confirmClearBest) clearBestForLevel(); else { setConfirmClearBest(true); window.setTimeout(() => setConfirmClearBest(false), 3000); } }}>
          {confirmClearBest ? t("本当にリセットしますか？") : t("このレベルの記録を消す")}
        </button>
        {copiedStatus && <span className="text-sm text-emerald-300">{copiedStatus}</span>}
      </div>
      <StatsLine stats={stats.stats} bestLabel={t("最少手数")} />
      {deadlocked && !won && <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl bg-rose-500/20 p-2 text-center text-sm font-semibold text-rose-200"><span>{<I18nText jp={"行き詰まりかも：箱が角に押し込まれています。「戻す」かリセットをお試しください"} />}</span><button className={BTN2} onClick={undoLastPush} disabled={pushes === 0 || !history.some((h) => h.pushes < pushes)}>{<I18nText jp={"戻す"} />}：{t("押した回数")}</button></div>}
      <div
        className={`mx-auto grid w-fit gap-0.5 rounded-2xl bg-slate-100 dark:bg-slate-900/60 p-2 ring-1 ring-slate-300 dark:ring-slate-700 ${phone ? "touch-none" : ""}`}
        style={{ gridTemplateColumns: `repeat(${width}, minmax(0,1fr))` }}
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchRef.current = t ? { x: t.clientX, y: t.clientY } : null;
        }}
        onTouchEnd={(e) => {
          const start = touchRef.current;
          touchRef.current = null;
          const t = e.changedTouches[0];
          if (!start || !t) return;
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
          if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 1 : -1, 0);
          else move(0, dy > 0 ? 1 : -1);
        }}
      >
        {Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => {
          const k = keyOf(x, y);
          const cell = state.walls.has(k) ? "brick-wall" : state.player === k ? "person-standing" : state.boxes.has(k) ? (state.goals.has(k) ? "check" : "package") : state.goals.has(k) ? "target" : "";
          return <button key={k} onClick={() => tapCell(x, y)} className={`flex ${cellPx} items-center justify-center rounded ${hintActive && hint.box === k ? "bg-sky-500/60 ring-2 ring-sky-300" : hintActive && hint.stand === k ? "bg-amber-500/60 ring-2 ring-amber-300" : markLeft && state.boxes.has(k) && !state.goals.has(k) && !won ? "bg-violet-500/60 ring-2 ring-violet-300" : deadBoxes.has(k) && !won ? "bg-rose-500/50 ring-1 ring-rose-400" : state.goals.has(k) && !state.boxes.has(k) ? "bg-amber-900/40" : "bg-slate-100 dark:bg-slate-800"}`}>{cell ? <NamedIcon name={cell} size={18} /> : ""}</button>;
        }))}
      </div>
      {won && (
        <div className="mx-auto w-full max-w-md rounded-xl bg-slate-800/70 p-3 text-center">
          <div className="font-bold text-emerald-300">{<I18nText jp={"レベル{level}クリア！"} params={{ level: levelIdx + 1 }} />}</div>
          <div className="mt-1 text-sm text-slate-600 dark:text-slate-300">{moves} {t("手")}／{t("押した回数")} {pushes}／<LucideGlyph name="timer" size={12} /> {fmtTime(elapsedSec)}{best[String(levelIdx)] ? `／${t("最少")} ${best[String(levelIdx)]} ${t("手")}` : ""}{bestPushes[String(levelIdx)] !== undefined ? `／${t("押した回数")}${t("最少")} ${bestPushes[String(levelIdx)]}` : ""}{bestTime[String(levelIdx)] !== undefined ? `／⏱${t("最少")} ${fmtTime(bestTime[String(levelIdx)])}` : ""}</div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("クリア状況：")}{LEVELS.map((_, i) => `${i + 1}${best[String(i)] ? "✅" : "・"}`).join(" ")}</div>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <button className={BTN2} onClick={async () => {
              const text = `${t("レベル")}${levelIdx + 1} ${moves} ${t("手")}／${t("押した回数")} ${pushes}／⏱ ${fmtTime(elapsedSec)}${best[String(levelIdx)] ? `／${t("最少")} ${best[String(levelIdx)]} ${t("手")}` : ""}${bestPushes[String(levelIdx)] !== undefined ? `／${t("押した回数")}${t("最少")} ${bestPushes[String(levelIdx)]}` : ""}${bestTime[String(levelIdx)] !== undefined ? `／⏱${t("最少")} ${fmtTime(bestTime[String(levelIdx)])}` : ""}`;
              try { await navigator.clipboard.writeText(text); setCopiedStatus(t("コピーしました")); }
              catch { setCopiedStatus(t("コピーに失敗しました")); }
            }}>{t("結果をコピー")}</button>
            {copiedStatus && <span className="text-sm text-emerald-300">{copiedStatus}</span>}
            {levelIdx + 1 < LEVELS.length && <button className={BTN} onClick={() => load(levelIdx + 1)}>{t("次のレベルへ")}</button>}
            {nextUnclearedIdx >= 0 && nextUnclearedIdx !== levelIdx + 1 && <button className={BTN2} onClick={() => load(nextUnclearedIdx)}>{t("次のレベルへ")}（{nextUnclearedIdx + 1}）</button>}
          </div>
        </div>
      )}
      <div className="mx-auto grid w-fit grid-cols-3 gap-1">
        <span /><button className={BTN2} onClick={() => move(0, -1)} disabled={!canMoveDir(0, -1)}><LucideGlyph name="chevron-up" size={14} /></button><span />
        <button className={BTN2} onClick={() => move(-1, 0)} disabled={!canMoveDir(-1, 0)}><LucideGlyph name="chevron-left" size={14} /></button><button className={BTN2} onClick={() => move(0, 1)} disabled={!canMoveDir(0, 1)}><LucideGlyph name="chevron-down" size={14} /></button><button className={BTN2} onClick={() => move(1, 0)} disabled={!canMoveDir(1, 0)}><LucideGlyph name="chevron-right" size={14} /></button>
      </div>
      <p className="text-center text-xs text-slate-500">{t("箱を全部🎯の上へ運ぼう。盤面のマスをタップすると、空きマスを通ってそのマスまで歩けます（箱には歩けません）。下の十字キーや盤面のスワイプでも動けます（矢印キー／WASDも可）。箱は押すだけ（引けない）ので詰まったら「戻す」かリセット。")}</p>
    </div>
  );
}

/* ---------------- 買い物リスト ---------------- */
interface ShopItem {
id: number; name: string; qty: number; price: number; checked: boolean;
category?: string; unit?: string; note?: string; listId?: number; urgent?: boolean;
}
interface ShopList { id: number; name: string}
interface StapleItem { id: number; name: string; qty: number; price: number; category: string; unit: string}
interface HistItem { id: number; name: string; qty: number; price: number; category: string; unit: string; date: string}
export function ShoppingListApp() {
const phone = usePhoneLayout();
const [items, setItems] = useLocal<ShopItem[]>("webos.shoppinglist", [
{ id: 1, name: "牛乳", qty: 1, price: 220, checked: false},
{ id: 2, name: "卵 10個", qty: 1, price: 280, checked: false},
]);
const [lists, setLists] = useLocal<ShopList[]>("webos.shoppinglist.lists", [{ id: 1, name: "メイン"}]);
const [activeListId, setActiveListId] = useLocal("webos.shoppinglist.active", 1);
const [staples, setStaples] = useLocal<StapleItem[]>("webos.shoppinglist.staples", []);
const [history, setHistory] = useLocal<HistItem[]>("webos.shoppinglist.history", []);
const [name, setName] = useState("");
const [qty, setQty] = useState("1");
const [price, setPrice] = useState("");
const [unit, setUnit] = useState("個");
const [category, setCategory] = useState("食品");
const [note, setNote] = useState("");
const [urgent, setUrgent] = useState(false);
const [budget, setBudget] = useLocal("webos.shoppinglist.budget", 0);
const [sortMode, setSortMode] = useState<"added" | "name" | "price" | "priceAsc" | "category" | "qtyDesc" | "qtyAsc">("added");
const [catFilter, setCatFilter] = useState("all");
const [search, setSearch] = useState("");
const [urgentOnly, setUrgentOnly] = useState(false);
const [hideChecked, setHideChecked] = useState(false);
const [checkedOnly, setCheckedOnly] = useState(false);
const [priceUnsetOnly, setPriceUnsetOnly] = useState(false);
const [noteOnly, setNoteOnly] = useState(false);
const [editId, setEditId] = useState<number | null>(null);
const [eName, setEName] = useState("");
const [ePrice, setEPrice] = useState("");
const [eNote, setENote] = useState("");
const [eQty, setEQty] = useState("1");
const [eUnit, setEUnit] = useState("個");
const [eCat, setECat] = useState("食品");
const [newListName, setNewListName] = useState("");
const [renameListName, setRenameListName] = useState("");
const [showHistory, setShowHistory] = useState(false);
const [confirmClearHist, setConfirmClearHist] = useState(false);
const [confirmDelFilteredHist, setConfirmDelFilteredHist] = useState(false);
const [confirmClearStaples, setConfirmClearStaples] = useState(false);
const [confirmDelVisible, setConfirmDelVisible] = useState(false);
const [bulkMoveId, setBulkMoveId] = useState(0);
const [showAllHistory, setShowAllHistory] = useState(false);
const [histQuery, setHistQuery] = useState("");
const [histMonthOnly, setHistMonthOnly] = useState(false);
const [histCopied, setHistCopied] = useState("");
const [copied, setCopied] = useState("");
const [bulkPrice, setBulkPrice] = useState("");
const [bulkCat, setBulkCat] = useState("食品");

const CATS = ["食品", "飲み物", "日用品", "冷凍食品", "お菓子", "その他"];
const CARD = "rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3";
const today = () => {
const d = new Date();
return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const activeList = lists.find((l) => l.id === activeListId)?? lists[0]?? { id: 1, name: "メイン"};
const listItems = items.filter((i) => (i.listId?? 1) === activeList.id);
const total = listItems.reduce((s, i) => s + i.qty * i.price, 0);
const bought = listItems.filter((i) => i.checked).reduce((s, i) => s + i.qty * i.price, 0);
const boughtCount = listItems.filter((i) => i.checked).length;
const progress = listItems.length? Math.round((boughtCount / listItems.length) * 100): 0;

const catTotals = CATS.map((c) => {
const xs = listItems.filter((i) => (i.category?? "その他") === c);
return { c, count: xs.length, sum: xs.reduce((s, i) => s + i.qty * i.price, 0), left: xs.filter((i) =>!i.checked).reduce((s, i) => s + i.qty * i.price, 0)};
}).filter((x) => x.count > 0);

const query = search.trim().toLowerCase();
const visible = listItems
.filter((i) => (catFilter === "all" || (i.category?? "その他") === catFilter) && (!urgentOnly || i.urgent) && (!hideChecked || !i.checked) && (!checkedOnly || i.checked) && (!priceUnsetOnly || i.price === 0) && (!noteOnly || (i.note?? "").trim() !== "") && (!query || i.name.toLowerCase().includes(query) || (i.note?? "").toLowerCase().includes(query) || (i.category?? "").toLowerCase().includes(query)))
.sort((a, b) => {
if (a.checked!== b.checked) return a.checked? 1: -1;
if (!!a.urgent!== !!b.urgent) return a.urgent? -1: 1;
if (sortMode === "name") return a.name.localeCompare(b.name, "ja");
if (sortMode === "price") return b.price * b.qty - a.price * a.qty;
if (sortMode === "priceAsc") return a.price * a.qty - b.price * b.qty;
if (sortMode === "category") return (a.category?? "").localeCompare(b.category?? "", "ja");
if (sortMode === "qtyDesc") return b.qty - a.qty || a.name.localeCompare(b.name, "ja");
if (sortMode === "qtyAsc") return a.qty - b.qty || a.name.localeCompare(b.name, "ja");
return a.id - b.id;
});

const add = () => {
if (!name.trim()) return;
const trimmed = name.trim();
const addQty = Math.max(1, parseInt(qty) || 1);
const addPrice = Math.max(0, parseInt(price) || 0);
setItems((p) => {
// Same-name item already on this list (and not bought yet): merge into it instead of adding a duplicate row.
const dup = p.find((i) => (i.listId?? 1) === activeList.id && !i.checked && i.name === trimmed);
if (dup) {
return p.map((i) => i.id === dup.id? {...i, qty: i.qty + addQty, price: addPrice > 0? addPrice: i.price, urgent: i.urgent || urgent, note: note.trim() || i.note}: i);
}
return [...p, {
id: Date.now(), name: trimmed, qty: addQty,
price: addPrice, checked: false,
category, unit: unit.trim() || "個", note: note.trim(), listId: activeList.id, urgent,
}];
});
setName(""); setQty("1"); setPrice(""); setNote(""); setUrgent(false);
};

const addStapleToList = (s: StapleItem) => {
setItems((p) => {
// Merge into an existing not-yet-bought same-name row, same as the normal add flow, instead of adding a duplicate row.
const dup = p.find((i) => (i.listId?? 1) === activeList.id && !i.checked && i.name === s.name);
if (dup) {
return p.map((i) => i.id === dup.id? {...i, qty: i.qty + s.qty, price: s.price > 0? s.price: i.price}: i);
}
return [...p, {
id: Date.now(), name: s.name, qty: s.qty, price: s.price, checked: false,
category: s.category, unit: s.unit, listId: activeList.id,
}];
});
};

const addAllStaples = () => {
setItems((p) => {
let next = [...p];
for (const s of staples) {
// Merge into an existing not-yet-bought same-name row, same as the normal add flow.
const dup = next.find((i) => (i.listId?? 1) === activeList.id && !i.checked && i.name === s.name);
if (dup) {
next = next.map((i) => i.id === dup.id? {...i, qty: i.qty + s.qty}: i);
} else {
next = [...next, {
id: Date.now() + s.id, name: s.name, qty: s.qty, price: s.price, checked: false,
category: s.category, unit: s.unit, listId: activeList.id,
}];
}
}
return next;
});
};

const duplicateItem = (i: ShopItem) => {
setItems((p) => [...p, {...i, id: Math.max(Date.now(), Math.max(0,...p.map((x) => x.id)) + 1), checked: false}]);
};

const saveAsStaple = (i: ShopItem) => {
if (staples.some((s) => s.name === i.name)) return;
setStaples((p) => [...p, { id: Date.now(), name: i.name, qty: i.qty, price: i.price, category: i.category?? "食品", unit: i.unit?? "個"}]);
};

const stapleMissing = listItems.filter((i) => !i.checked && !staples.some((s) => s.name === i.name));
const addAllMissingStaples = () => {
if (!stapleMissing.length) return;
const base = Math.max(Date.now(), Math.max(0, ...staples.map((s) => s.id)) + 1);
setStaples((p) => [...p, ...stapleMissing.filter((i) => !p.some((s) => s.name === i.name)).map((i, idx) => ({ id: base + idx, name: i.name, qty: i.qty, price: i.price, category: i.category?? "食品", unit: i.unit?? "個"}))]);
};

const clearBought = () => {
const done = listItems.filter((i) => i.checked);
if (done.length) {
setHistory((p) => [...done.map((i) => ({
id: Date.now() + i.id, name: i.name, qty: i.qty, price: i.price,
category: i.category?? "その他", unit: i.unit?? "個", date: today(),
})),...p].slice(0, 100));
}
setItems((p) => p.filter((i) =>!i.checked || (i.listId?? 1)!== activeList.id));
};

const clearVisibleBought = () => {
// Scoped version of clearBought: only the bought rows among the currently visible (filtered) rows
// move into the history and leave the list; bought rows hidden by the filter stay on the list.
const done = visible.filter((i) => i.checked);
if (!done.length) return;
setHistory((p) => [...done.map((i) => ({
id: Date.now() + i.id, name: i.name, qty: i.qty, price: i.price,
category: i.category?? "その他", unit: i.unit?? "個", date: today(),
})),...p].slice(0, 100));
const ids = new Set(done.map((i) => i.id));
setItems((p) => p.filter((x) =>!ids.has(x.id)));
};

const readdFromHistory = (h: HistItem) => {
setItems((p) => {
// Merge into an existing not-yet-bought same-name row, same as the normal add flow, instead of adding a duplicate row.
const dup = p.find((i) => (i.listId?? 1) === activeList.id && !i.checked && i.name === h.name);
if (dup) {
return p.map((i) => i.id === dup.id? {...i, qty: i.qty + h.qty, price: h.price > 0? h.price: i.price}: i);
}
return [...p, {
id: Date.now(), name: h.name, qty: h.qty, price: h.price, checked: false,
category: h.category, unit: h.unit, listId: activeList.id,
}];
});
};

const shareText = async (onlyLeft = false) => {
const src = onlyLeft? listItems.filter((i) =>!i.checked): listItems;
const lines = src.map((i) => `${i.checked? "✓": "・"} ${i.name} ×${i.qty}${i.unit?? "個"}${i.price? ` ¥${(i.qty * i.price).toLocaleString()}`: ""}`);
const srcTotal = src.reduce((s, i) => s + i.qty * i.price, 0);
const text = `\n${lines.join("\n")}\n${t("合計見込み")}¥${srcTotal.toLocaleString()}`;
try { await navigator.clipboard.writeText(text); setCopied(t("コピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
};

const shareBought = async () => {
const src = listItems.filter((i) => i.checked);
const lines = src.map((i) => `${i.checked? "✓": "・"} ${i.name} ×${i.qty}${i.unit?? "個"}${i.price? ` ¥${(i.qty * i.price).toLocaleString()}`: ""}`);
const srcTotal = src.reduce((s, i) => s + i.qty * i.price, 0);
const text = `\n${lines.join("\n")}\n${t("合計見込み")}¥${srcTotal.toLocaleString()}`;
try { await navigator.clipboard.writeText(text); setCopied(t("コピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
};

const shareUrgent = async () => {
const src = listItems.filter((i) => i.urgent);
const lines = src.map((i) => `${i.checked? "✓": "・"} ${i.name} ×${i.qty}${i.unit?? "個"}${i.price? ` ¥${(i.qty * i.price).toLocaleString()}`: ""}`);
const srcTotal = src.reduce((s, i) => s + i.qty * i.price, 0);
const text = `\n${lines.join("\n")}\n${t("合計見込み")}¥${srcTotal.toLocaleString()}`;
try { await navigator.clipboard.writeText(text); setCopied(t("コピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
};

const shareVisible = async () => {
const lines = visible.map((i) => `${i.checked? "✓": "・"} ${i.name} ×${i.qty}${i.unit?? "個"}${i.price? ` ¥${(i.qty * i.price).toLocaleString()}`: ""}`);
const visTotal = visible.reduce((s, i) => s + i.qty * i.price, 0);
const text = `\n${lines.join("\n")}\n${t("合計見込み")}¥${visTotal.toLocaleString()}`;
try { await navigator.clipboard.writeText(text); setCopied(t("コピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
};

const shareVisibleLeft = async () => {
// Copy only the not-yet-bought rows among the currently visible (filtered) rows.
const src = visible.filter((i) => !i.checked);
const lines = src.map((i) => `・ ${i.name} ×${i.qty}${i.unit?? "個"}${i.price? ` ¥${(i.qty * i.price).toLocaleString()}`: ""}`);
const srcTotal = src.reduce((s, i) => s + i.qty * i.price, 0);
const text = `\n${lines.join("\n")}\n${t("合計見込み")}¥${srcTotal.toLocaleString()}`;
try { await navigator.clipboard.writeText(text); setCopied(t("コピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
};

const shareVisibleCsv = async () => {
// Copy the visible rows as CSV (header + one row per item) so the list can be pasted into a spreadsheet.
const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
const header = [t("品名"), t("個数"), t("単位"), t("単価(円)"), t("合計見込み"), t("分類"), t("購入済み"), t("メモ")].map(esc).join(",");
const rows = visible.map((i) => [esc(i.name), String(i.qty), esc(i.unit?? "個"), String(i.price), String(i.qty * i.price), esc(i.category?? "その他"), i.checked? "1": "0", esc(i.note?? "")].join(","));
const text = [header,...rows].join("\n");
try { await navigator.clipboard.writeText(text); setCopied(t("コピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
};

const shareVisibleLeftCsv = async () => {
// CSV variant of shareVisibleLeft: only the not-yet-bought rows among the currently visible rows, in the same CSV format as shareVisibleCsv.
const src = visible.filter((i) => !i.checked);
const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
const header = [t("品名"), t("個数"), t("単位"), t("単価(円)"), t("合計見込み"), t("分類"), t("購入済み"), t("メモ")].map(esc).join(",");
const rows = src.map((i) => [esc(i.name), String(i.qty), esc(i.unit?? "個"), String(i.price), String(i.qty * i.price), esc(i.category?? "その他"), "0", esc(i.note?? "")].join(","));
const text = [header,...rows].join("\n");
try { await navigator.clipboard.writeText(text); setCopied(t("コピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
};

const shareVisibleBoughtCsv = async () => {
// CSV variant of shareVisibleBought: only the already-bought rows among the currently visible rows, in the same CSV format as shareVisibleCsv.
const src = visible.filter((i) => i.checked);
const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
const header = [t("品名"), t("個数"), t("単位"), t("単価(円)"), t("合計見込み"), t("分類"), t("購入済み"), t("メモ")].map(esc).join(",");
const rows = src.map((i) => [esc(i.name), String(i.qty), esc(i.unit?? "個"), String(i.price), String(i.qty * i.price), esc(i.category?? "その他"), "1", esc(i.note?? "")].join(","));
const text = [header,...rows].join("\n");
try { await navigator.clipboard.writeText(text); setCopied(t("コピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
};

const shareVisibleBought = async () => {
// Copy only the already-bought rows among the currently visible (filtered) rows, mirroring shareVisibleLeft for the unchecked side.
const src = visible.filter((i) => i.checked);
const lines = src.map((i) => `✓ ${i.name} ×${i.qty}${i.unit?? "個"}${i.price? ` ¥${(i.qty * i.price).toLocaleString()}`: ""}`);
const srcTotal = src.reduce((s, i) => s + i.qty * i.price, 0);
const text = `\n${lines.join("\n")}\n${t("合計見込み")}¥${srcTotal.toLocaleString()}`;
try { await navigator.clipboard.writeText(text); setCopied(t("コピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
};

const addList = () => {
if (!newListName.trim()) return;
const id = Date.now();
setLists((p) => [...p, { id, name: newListName.trim()}]);
setActiveListId(id);
setNewListName("");
};

const renameList = () => {
if (!renameListName.trim()) return;
const trimmed = renameListName.trim();
setLists((p) => p.map((l) => l.id === activeList.id? {...l, name: trimmed}: l));
setRenameListName("");
};

const duplicateList = () => {
// Copy the active list itself: a new list with the same name + number suffix, holding copies of all its items (fresh ids), then switch to it.
let n = 2;
let nm = `${activeList.name} ${n}`;
while (lists.some((l) => l.name === nm)) { n++; nm = `${activeList.name} ${n}`; }
const newId = Math.max(Date.now(), Math.max(0,...lists.map((l) => l.id)) + 1);
setLists((p) => [...p, { id: newId, name: nm }]);
setItems((p) => {
const src = p.filter((i) => (i.listId?? 1) === activeList.id);
const base = Math.max(Date.now(), Math.max(0,...p.map((x) => x.id)) + 1);
return [...p, ...src.map((i, idx) => ({...i, id: base + idx, listId: newId}))];
});
setActiveListId(newId);
};

const removeList = () => {
if (lists.length <= 1) return;
const fallback = lists.find((l) => l.id!== activeList.id);
if (!fallback) return;
setItems((p) => p.map((i) => ((i.listId?? 1) === activeList.id? {...i, listId: fallback.id}: i)));
setLists((p) => p.filter((l) => l.id!== activeList.id));
setActiveListId(fallback.id);
};

const startEditItem = (i: ShopItem) => {
setEditId(i.id); setEName(i.name); setEPrice(String(i.price || "")); setENote(i.note?? ""); setEQty(String(i.qty)); setEUnit(i.unit?? "個"); setECat(i.category?? "食品");
};
const saveEditItem = () => {
if (editId === null ||!eName.trim()) return;
setItems((p) => p.map((x) => x.id === editId? {...x, name: eName.trim(), qty: Math.max(1, parseInt(eQty) || 1), unit: eUnit.trim() || "個", category: eCat, price: Math.max(0, parseInt(ePrice) || 0), note: eNote.trim()}: x));
setEditId(null);
};

const changeQty = (id: number, delta: number) =>
setItems((p) => p.map((x) => x.id === id? {...x, qty: Math.max(1, x.qty + delta)}: x));

const setAllChecked = (checked: boolean) =>
setItems((p) => p.map((x) => (x.listId?? 1) === activeList.id? {...x, checked}: x));

const urgentLeft = listItems.filter((i) => i.urgent &&!i.checked).length;
const urgentCount = listItems.filter((i) => i.urgent).length;
const setAllUrgent = (urgent: boolean) =>
setItems((p) => p.map((x) => (x.listId?? 1) === activeList.id? {...x, urgent}: x));

const histQueryNorm = histQuery.trim().toLowerCase();
const filteredHistory = history.filter((h) => (!histMonthOnly || h.date.startsWith(today().slice(0, 7))) && (!histQueryNorm || h.name.toLowerCase().includes(histQueryNorm) || h.category.toLowerCase().includes(histQueryNorm) || h.date.includes(histQueryNorm)));
const histTotal = history.reduce((s, h) => s + h.qty * h.price, 0);
const histMonthPrefix = today().slice(0, 7);
const histMonth = history.filter((h) => h.date.startsWith(histMonthPrefix));
const histMonthTotal = histMonth.reduce((s, h) => s + h.qty * h.price, 0);
const filteredHistTotal = filteredHistory.reduce((s, h) => s + h.qty * h.price, 0);
const histByDate = [...filteredHistory.reduce((m, h) => {
const cur = m.get(h.date) ?? { count: 0, sum: 0 };
cur.count += 1; cur.sum += h.qty * h.price;
m.set(h.date, cur);
return m;
}, new Map<string, { count: number; sum: number }>()).entries()].sort((a, b) => b[0].localeCompare(a[0]));
// Most frequently bought names in the history (history is newest-first, so the first entry per name is the latest purchase).
const histFrequent = [...history.reduce((m, h) => {
const cur = m.get(h.name);
if (cur) cur.count += 1;
else m.set(h.name, { count: 1, latest: h });
return m;
}, new Map<string, { count: number; latest: HistItem }>()).entries()].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0], "ja")).slice(0, 5);
const copyFilteredHistory = async () => {
const lines = filteredHistory.map((h) => `${h.date} ${h.name} ×${h.qty}${h.unit}${h.price? ` ¥${(h.qty * h.price).toLocaleString()}`: ""}`);
const text = `${lines.join("\n")}\n${t("合計見込み")}¥${filteredHistTotal.toLocaleString()}`;
try { await navigator.clipboard.writeText(text); setHistCopied(t("コピーしました"));}
catch { setHistCopied(t("コピーに失敗しました"));}
};
const copyFilteredHistoryCsv = async () => {
// CSV variant of copyFilteredHistory: the same filtered history rows in the CSV format used by the main list export, so they paste straight into a spreadsheet.
const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
const header = [t("日付"), t("品名"), t("個数"), t("単位"), t("単価(円)"), t("合計見込み"), t("分類")].map(esc).join(",");
const rows = filteredHistory.map((h) => [esc(h.date), esc(h.name), String(h.qty), esc(h.unit), String(h.price), String(h.qty * h.price), esc(h.category)].join(","));
const text = [header,...rows].join("\n");
try { await navigator.clipboard.writeText(text); setHistCopied(t("コピーしました"));}
catch { setHistCopied(t("コピーに失敗しました"));}
};
const copyMonthHistory = async () => {
const lines = histMonth.map((h) => `${h.date} ${h.name} ×${h.qty}${h.unit}${h.price? ` ¥${(h.qty * h.price).toLocaleString()}`: ""}`);
const text = `${lines.join("\n")}\n${t("合計見込み")}¥${histMonthTotal.toLocaleString()}`;
try { await navigator.clipboard.writeText(text); setHistCopied(t("コピーしました"));}
catch { setHistCopied(t("コピーに失敗しました"));}
};
const deleteFilteredHistory = () => {
// Remove only the history rows matching the current search / this-month filter, keeping the rest.
const ids = new Set(filteredHistory.map((h) => h.id));
setHistory((p) => p.filter((h) => !ids.has(h.id)));
setConfirmDelFilteredHist(false);
};
const readdAllFilteredHistory = () => {
if (!filteredHistory.length) return;
setItems((p) => {
let next = [...p];
let base = Math.max(Date.now(), Math.max(0,...p.map((x) => x.id)) + 1);
filteredHistory.forEach((h) => {
// Merge into an existing not-yet-bought same-name row, same as the normal add flow.
const dup = next.find((i) => (i.listId?? 1) === activeList.id && !i.checked && i.name === h.name);
if (dup) {
next = next.map((i) => i.id === dup.id? {...i, qty: i.qty + h.qty}: i);
} else {
next = [...next, {
id: base++, name: h.name, qty: h.qty, price: h.price, checked: false,
category: h.category, unit: h.unit, listId: activeList.id,
}];
}
});
return next;
});
};
const visibleTotal = visible.reduce((s, i) => s + i.qty * i.price, 0);
const visibleLeft = visible.filter((i) => !i.checked).reduce((s, i) => s + i.qty * i.price, 0);
const visibleUnchecked = visible.filter((i) => !i.checked).length;
const visibleChecked = visible.filter((i) => i.checked).length;
const visiblePriceUnset = visible.filter((i) => i.price === 0).length;
const visibleNotUrgent = visible.filter((i) => !i.urgent).length;
const visibleUrgent = visible.filter((i) => i.urgent).length;
const setVisibleUrgent = (urgent: boolean) => {
const ids = new Set(visible.map((i) => i.id));
setItems((p) => p.map((x) => ids.has(x.id)? {...x, urgent}: x));
};
const setVisibleChecked = () => {
const ids = new Set(visible.map((i) => i.id));
setItems((p) => p.map((x) => ids.has(x.id)? {...x, checked: true}: x));
};
const setVisibleUnchecked = () => {
const ids = new Set(visible.map((i) => i.id));
setItems((p) => p.map((x) => ids.has(x.id)? {...x, checked: false}: x));
};
const changeVisibleQty = (delta: number) => {
// Bulk version of the per-row −/＋ buttons: shift the quantity of every currently visible row by delta (never below 1).
const ids = new Set(visible.map((i) => i.id));
setItems((p) => p.map((x) => ids.has(x.id)? {...x, qty: Math.max(1, x.qty + delta)}: x));
};
const visibleQtyNotOne = visible.filter((i) => i.qty !== 1).length;
const resetVisibleQty = () => {
// Reset the quantity of every currently visible row back to 1 in one pass, for rows whose
// quantity was bumped up with the per-row ＋ button or the bulk +1 button by mistake.
const ids = new Set(visible.filter((i) => i.qty !== 1).map((i) => i.id));
if (ids.size === 0) return;
setItems((p) => p.map((x) => ids.has(x.id)? {...x, qty: 1}: x));
};
const applyBulkPrice = () => {
// Fill in one shared unit price for every currently visible row that has no price yet,
// so the "price unset only" filter can be cleared in one pass instead of editing rows one by one.
const p = Math.max(0, parseInt(bulkPrice) || 0);
if (p <= 0) return;
const ids = new Set(visible.filter((i) => i.price === 0).map((i) => i.id));
if (ids.size === 0) return;
setItems((prev) => prev.map((x) => ids.has(x.id)? {...x, price: p}: x));
setBulkPrice("");
};

const setVisibleCategory = () => {
// Bulk version of the per-row category edit: reassign every currently visible row to the chosen
// category at once, so fixing a wrong category after a filter no longer means editing rows one by one.
const ids = new Set(visible.map((i) => i.id));
if (ids.size === 0) return;
setItems((p) => p.map((x) => ids.has(x.id)? {...x, category: bulkCat}: x));
};

const deleteVisible = () => {
const ids = new Set(visible.map((i) => i.id));
setItems((p) => p.filter((x) =>!ids.has(x.id)));
setConfirmDelVisible(false);
};

const duplicateVisible = () => {
if (!visible.length) return;
setItems((p) => {
const base = Math.max(Date.now(), Math.max(0,...p.map((x) => x.id)) + 1);
return [...p, ...visible.map((i, idx) => ({...i, id: base + idx, checked: false}))];
});
};

const moveTargets = lists.filter((l) => l.id !== activeList.id);
const moveTarget = moveTargets.find((l) => l.id === bulkMoveId) ?? moveTargets[0];
const moveVisibleToList = () => {
if (!moveTarget) return;
const ids = new Set(visible.map((i) => i.id));
const tid = moveTarget.id;
setItems((p) => p.map((x) => ids.has(x.id)? {...x, listId: tid}: x));
};

const copyVisibleToList = () => {
// Copy (not move) the visible rows into the selected other list with fresh ids, leaving the source list untouched.
if (!moveTarget || visible.length === 0) return;
const tid = moveTarget.id;
setItems((p) => {
const base = Math.max(Date.now(), Math.max(0,...p.map((x) => x.id)) + 1);
return [...p, ...visible.map((i, idx) => ({...i, id: base + idx, listId: tid}))];
});
};

const visibleStapleMissing = visible.filter((i) => !i.checked && !staples.some((s) => s.name === i.name));
const addVisibleMissingStaples = () => {
if (!visibleStapleMissing.length) return;
const base = Math.max(Date.now(), Math.max(0, ...staples.map((s) => s.id)) + 1);
setStaples((p) => [...p, ...visibleStapleMissing.filter((i) => !p.some((s) => s.name === i.name)).map((i, idx) => ({ id: base + idx, name: i.name, qty: i.qty, price: i.price, category: i.category?? "食品", unit: i.unit?? "個"}))]);
};

return (
<div className={ROOT}>
<AppHeader title={t("買い物リスト")} />

<div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
<div className={CARD}>
<div className="text-xs text-slate-500 dark:text-slate-400">{t("品目数")}</div>
<div className="text-2xl font-bold">{listItems.length}</div>
</div>
<div className={CARD}>
<div className="text-xs text-slate-500 dark:text-slate-400">{t("購入済み")}</div>
<div className="text-2xl font-bold">{boughtCount}</div>
</div>
<div className={CARD}>
<div className="text-xs text-slate-500 dark:text-slate-400">{t("合計見込み")}</div>
<div className="text-2xl font-bold">¥{total.toLocaleString()}</div>
</div>
<div className={CARD}>
<div className="text-xs text-slate-500 dark:text-slate-400">{t("進み具合")}</div>
<div className="text-2xl font-bold">{progress}%</div>
<div className="mt-1 h-2 overflow-hidden rounded bg-slate-100 dark:bg-slate-900">
<div className="h-full bg-emerald-500" style={{ width: `${progress}%`}} />
</div>
</div>
</div>

{catTotals.length > 0 && (
<div className="flex flex-wrap items-center gap-2">
<span className="text-xs text-slate-500 dark:text-slate-400">{t("分類")}</span>
{catTotals.map((x) => (
<button key={x.c} className={catFilter === x.c ? BTN : CHIP} onClick={() => setCatFilter((prev) => prev === x.c ? "all" : x.c)} title={t("分類")}>{t(x.c)} ¥{x.sum.toLocaleString()}（{x.count}）{x.left!== x.sum? `${t("／ 残り ¥")}${x.left.toLocaleString()}`: ""}</button>
))}
</div>
)}

<div className={`${CARD} flex flex-col gap-2`}>
<div className="flex flex-wrap items-center gap-2">
{lists.map((l) => (
<button key={l.id} className={l.id === activeList.id? BTN: BTN2} onClick={() => setActiveListId(l.id)}>
{l.name}（{items.filter((i) => (i.listId?? 1) === l.id).length}）
</button>
))}
</div>
<div className="flex flex-wrap items-center gap-2">
<input className={`${IN} w-36`} value={newListName} onChange={(e) => setNewListName(e.target.value)} placeholder={t("新しいリスト名（例：ドラッグストア）")} onKeyDown={(e) => e.key === "Enter" && addList()} />
<button className={BTN2} onClick={addList}>{t("リストを追加")}</button>
<input className={`${IN} w-36`} value={renameListName} onChange={(e) => setRenameListName(e.target.value)} placeholder={activeList.name} aria-label={t("リスト名を変更")} onKeyDown={(e) => e.key === "Enter" && renameList()} />
<button className={BTN2} onClick={renameList} disabled={!renameListName.trim()}>{t("リスト名を変更")}</button>
<button className={BTN2} onClick={duplicateList}>{t("複製")}</button>
{lists.length > 1 && (
<button className={BTN2} onClick={removeList}>{t("このリストを削除")}</button>
)}
</div>
</div>

<div className={`${CARD} flex flex-col gap-2`}>
<div className="flex flex-wrap gap-2">
<input className={`${IN} min-w-32 flex-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("品名（例：納豆）")} onKeyDown={(e) => e.key === "Enter" && add()} />
<input className={`${IN} w-20`} type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} placeholder={t("個数")} onKeyDown={(e) => e.key === "Enter" && add()} />
<input className={`${IN} w-16`} value={unit} onChange={(e) => setUnit(e.target.value)} aria-label={t("単位")} />
<input className={`${IN} w-24`} type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} placeholder={t("単価(円)")} onKeyDown={(e) => e.key === "Enter" && add()} />
<select className={SEL} value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t("分類")}>
{CATS.map((c) => <option key={c} value={c}>{t(c)}</option>)}
</select>
<button className={BTN} onClick={add}>{t("追加")}</button>
</div>
<div className="flex flex-wrap items-center gap-2">
<input className={`${IN} min-w-32 flex-1`} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("メモ（例：特売のもの）")} />
<label className="flex items-center gap-1 text-sm">
<Switch checked={urgent} onChange={(v) => setUrgent(v)} />
{t("急ぎ")}
</label>
</div>
{staples.length > 0 && (
<div className="flex flex-wrap items-center gap-2">
<span className="text-xs text-slate-500 dark:text-slate-400">{t("定番：")}</span>
{staples.map((s) => (
<span key={s.id} className="flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-900/60 px-2 py-1 text-sm">
<button onClick={() => addStapleToList(s)}>＋ {s.name}</button>
<button className="px-1" aria-label={t("減らす")} onClick={() => setStaples((p) => p.map((x) => x.id === s.id? {...x, qty: Math.max(1, x.qty - 1)}: x))}>−</button>
<span className="font-mono text-xs">{s.qty}{s.unit}</span>
<button className="px-1" aria-label={t("増やす")} onClick={() => setStaples((p) => p.map((x) => x.id === s.id? {...x, qty: x.qty + 1}: x))}>＋</button>
<button className="text-rose-400" aria-label={t("{name}を削除", { name: s.name})} onClick={() => setStaples((p) => p.filter((x) => x.id!== s.id))}><LucideGlyph name="x" size={13} /></button>
</span>
))}
{staples.length > 1 && <button className={BTN2} onClick={addAllStaples}>{t("定番を全部追加")}</button>}
{staples.length > 1 && <button className={BTN2} onClick={() => setStaples((p) => [...p].sort((a, b) => a.name.localeCompare(b.name, "ja")))}>{t("定番を名前順に並べ替え")}</button>}
<button className={BTN2} onClick={async () => {
const lines = staples.map((s) => `${s.name} ×${s.qty}${s.unit}${s.price? ` ¥${(s.qty * s.price).toLocaleString()}`: ""}`);
const stapleTotal = staples.reduce((sum, s) => sum + s.qty * s.price, 0);
const text = `${lines.join("\n")}\n${t("合計見込み")}¥${stapleTotal.toLocaleString()}`;
try { await navigator.clipboard.writeText(text); setCopied(t("コピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
}}>{t("定番リストをコピー")}</button>
<button className={confirmClearStaples ? BTN : BTN2} onClick={() => { if (confirmClearStaples) { setStaples([]); setConfirmClearStaples(false); } else { setConfirmClearStaples(true); window.setTimeout(() => setConfirmClearStaples(false), 3000); } }}>
{confirmClearStaples ? t("本当にリセットしますか？") : t("定番を全部消す")}
</button>
</div>
)}
</div>

<div className="flex flex-wrap items-center gap-2">
<input className={`${IN} min-w-28 flex-1`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("品名")} aria-label={t("品名")} />
{search && <button className={BTN2} onClick={() => setSearch("")}>{t("入力を消す")}</button>}
<select className={SEL} value={catFilter} onChange={(e) => setCatFilter(e.target.value)} aria-label={t("分類")}>
<option value="all">{t("すべての分類")}</option>
{CATS.map((c) => <option key={c} value={c}>{t(c)}</option>)}
</select>
<select className={SEL} value={sortMode} onChange={(e) => setSortMode(e.target.value as typeof sortMode)} aria-label={t("並び替え")}>
<option value="added">{t("追加順")}</option>
<option value="name">{t("名前順")}</option>
<option value="price">{t("金額が高い順")}</option>
<option value="priceAsc">{t("金額が安い順")}</option>
<option value="category">{t("分類順")}</option>
<option value="qtyDesc">{t("個数が多い順")}</option>
<option value="qtyAsc">{t("個数が少ない順")}</option>
</select>
<button className={urgentOnly? BTN: BTN2} onClick={() => setUrgentOnly((v) =>!v)}><LucideGlyph name="flame" size={13} /> {t("急ぎのみ")}</button>
<button className={hideChecked? BTN: BTN2} onClick={() => { setHideChecked((v) =>!v); setCheckedOnly(false); }}>{t("未購入のみ")}</button>
<button className={checkedOnly? BTN: BTN2} onClick={() => { setCheckedOnly((v) =>!v); setHideChecked(false); }} disabled={boughtCount === 0}>{t("購入済み")}のみ</button>
<button className={priceUnsetOnly? BTN: BTN2} onClick={() => setPriceUnsetOnly((v) =>!v)} disabled={listItems.every((i) => i.price > 0)}>{t("価格未設定のみ")}</button>
<button className={noteOnly? BTN: BTN2} onClick={() => setNoteOnly((v) =>!v)} disabled={listItems.every((i) => !(i.note?? "").trim())}><LucideGlyph name="notebook-pen" size={13} /> {t("メモ")}のみ</button>
<button className={BTN2} disabled={!search && catFilter === "all" && sortMode === "added" && !urgentOnly && !hideChecked && !checkedOnly && !priceUnsetOnly && !noteOnly} onClick={() => { setSearch(""); setCatFilter("all"); setSortMode("added"); setUrgentOnly(false); setHideChecked(false); setCheckedOnly(false); setPriceUnsetOnly(false); setNoteOnly(false); }}>{t("↺ リセット")}</button>
<button className={BTN2} onClick={() => void shareText()}>{t("リストをコピー")}</button>
<button className={BTN2} onClick={() => void shareText(true)} disabled={listItems.length === 0 || boughtCount === listItems.length}>{t("未購入のみ")}{t("リストをコピー")}</button>
<button className={BTN2} onClick={() => void shareBought()} disabled={boughtCount === 0}>{t("購入済み")}{t("リストをコピー")}</button>
<button className={BTN2} onClick={() => void shareVisible()} disabled={visible.length === 0}>{t("表示中")}{t("リストをコピー")}</button>
<button className={BTN2} onClick={() => void shareVisibleLeft()} disabled={visibleUnchecked === 0}>{t("表示中")}{t("未購入のみ")}{t("リストをコピー")}（{visibleUnchecked}）</button>
<button className={BTN2} onClick={() => void shareVisibleBought()} disabled={visibleChecked === 0}>{t("表示中")}{t("購入済み")}{t("リストをコピー")}（{visibleChecked}）</button>
<button className={BTN2} onClick={() => void shareVisibleCsv()} disabled={visible.length === 0}>{t("表示中")}CSV{t("リストをコピー")}（{visible.length}）</button>
<button className={BTN2} onClick={() => void shareVisibleLeftCsv()} disabled={visibleUnchecked === 0}>{t("表示中")}{t("未購入のみ")}CSV{t("リストをコピー")}（{visibleUnchecked}）</button>
<button className={BTN2} onClick={() => void shareVisibleBoughtCsv()} disabled={visibleChecked === 0}>{t("表示中")}{t("購入済み")}CSV{t("リストをコピー")}（{visibleChecked}）</button>
<button className={BTN2} onClick={() => void shareUrgent()} disabled={urgentCount === 0}><LucideGlyph name="flame" size={13} /> {t("急ぎのみ")}{t("リストをコピー")}</button>
{copied && <span className="text-sm text-emerald-300">{copied}</span>}
<span className={CHIP}>{t("表示中")} {visible.length}／¥{visibleTotal.toLocaleString()}（{t("未購入のみ")} ¥{visibleLeft.toLocaleString()}）</span>
</div>

<div className="flex flex-col gap-1">
{listItems.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("リストは空です。上の欄から追加してください。")}</p>}
{listItems.length > 0 && visible.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う品目がありません。")}</p>}
{visible.map((i) => (
<div key={i.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2">
<input type="checkbox" checked={i.checked} onChange={() => setItems((p) => p.map((x) => x.id === i.id? {...x, checked:!x.checked}: x))} className="h-4 w-4" />
{editId === i.id? (
<span className="flex flex-1 flex-wrap items-center gap-2">
<input className={`${IN} min-w-24 flex-1`} value={eName} onChange={(e) => setEName(e.target.value)} aria-label={t("品名")} onKeyDown={(e) => e.key === "Enter" && saveEditItem()} />
<input className={`${IN} w-20`} type="number" min={1} value={eQty} onChange={(e) => setEQty(e.target.value)} aria-label={t("個数")} onKeyDown={(e) => e.key === "Enter" && saveEditItem()} />
<input className={`${IN} w-16`} value={eUnit} onChange={(e) => setEUnit(e.target.value)} aria-label={t("単位")} onKeyDown={(e) => e.key === "Enter" && saveEditItem()} />
<select className={SEL} value={eCat} onChange={(e) => setECat(e.target.value)} aria-label={t("分類")}>
{CATS.map((c) => <option key={c} value={c}>{t(c)}</option>)}
</select>
<input className={`${IN} w-24`} type="number" min={0} value={ePrice} onChange={(e) => setEPrice(e.target.value)} aria-label={t("単価(円)")} onKeyDown={(e) => e.key === "Enter" && saveEditItem()} />
<input className={`${IN} min-w-24 flex-1`} value={eNote} onChange={(e) => setENote(e.target.value)} placeholder={t("メモ")} aria-label={t("メモ")} onKeyDown={(e) => e.key === "Enter" && saveEditItem()} />
<button className={BTN} onClick={saveEditItem}>{t("保存")}</button>
<button className={BTN2} onClick={() => setEditId(null)}>{t("キャンセル")}</button>
</span>
): (
<>
<span className={`flex-1 ${i.checked? "text-slate-500 line-through": ""}`}>
{i.urgent && <span className="mr-1"><LucideGlyph name="flame" size={12} /></span>}
{i.name}
<span className="ml-2 rounded bg-slate-700 px-1.5 py-0.5 text-[11px] text-slate-200">{t(i.category?? "その他")}</span>
{i.note && <span className="ml-2 text-xs text-slate-500 dark:text-slate-400"><LucideGlyph name="notebook-pen" size={11} /> {i.note}</span>}
</span>
<button className={BTN2} onClick={() => changeQty(i.id, -1)} aria-label={t("減らす")}>−</button>
<span className="font-mono text-sm">{i.qty}{i.unit?? "個"}</span>
<button className={BTN2} onClick={() => changeQty(i.id, 1)} aria-label={t("増やす")}>＋</button>
<span className="font-mono text-sm">{i.price? `¥${(i.qty * i.price).toLocaleString()}`: "―"}</span>
<button className="shrink-0" aria-label={t("リストをコピー")} title={t("リストをコピー")} onClick={async () => {
try { await navigator.clipboard.writeText(`${i.name} ×${i.qty}${i.unit?? "個"}${i.price? ` ¥${(i.qty * i.price).toLocaleString()}`: ""}`); setCopied(t("コピーしました"));}
catch { setCopied(t("コピーに失敗しました"));}
}}><LucideGlyph name="clipboard-list" size={14} /></button>
<button className={i.urgent? BTN: BTN2} onClick={() => setItems((p) => p.map((x) => x.id === i.id? {...x, urgent:!x.urgent}: x))} aria-label={t("急ぎ")}><LucideGlyph name="flame" size={14} /></button>
<button className={BTN2} onClick={() => startEditItem(i)}>{t("編集")}</button>
<button className={BTN2} onClick={() => duplicateItem(i)}>{t("もう一度買う")}</button>
<button className={BTN2} onClick={() => saveAsStaple(i)}>{t("定番に登録")}</button>
{lists.length > 1 && (
<select className={SEL} value={i.listId?? 1} aria-label={t("別のリストへ移動")} title={t("別のリストへ移動")} onChange={(e) => setItems((p) => p.map((x) => x.id === i.id? {...x, listId: Number(e.target.value)}: x))}>
{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
</select>
)}
<button className={`text-rose-400 ${phone? "px-3 text-lg": ""}`} aria-label={t("{name}を削除", { name: i.name})} onClick={() => setItems((p) => p.filter((x) => x.id!== i.id))}><LucideGlyph name="x" size={13} /></button>
</>
)}
</div>
))}
</div>

{history.length > 0 && (
<div className={`${CARD} flex flex-col gap-2`}>
<button className="text-left text-sm font-semibold" onClick={() => setShowHistory((v) =>!v)}>
{t("買ったもの履歴")}（{history.length}）{showHistory ? <LucideGlyph name="chevron-up" size={13} /> : <LucideGlyph name="chevron-down" size={13} />}
</button>
{showHistory && <div className="text-xs text-slate-500 dark:text-slate-400">{t("買ったもの履歴")} {t("合計見込み")} ¥{histTotal.toLocaleString()}（{history.length}）</div>}
{showHistory && histMonth.length > 0 && <div className="text-xs text-slate-500 dark:text-slate-400">{t("今月分")} {t("合計見込み")} ¥{histMonthTotal.toLocaleString()}（{histMonth.length}）</div>}
{showHistory && histFrequent.length > 0 && (
<div className="flex flex-wrap items-center gap-2">
<span className="text-xs text-slate-500 dark:text-slate-400">{t("よく買うもの")}</span>
{histFrequent.map(([n, v]) => (
<button key={n} className={BTN2} onClick={() => readdFromHistory(v.latest)} title={t("もう一度買う")}>＋ {n}（{v.count}）</button>
))}
</div>
)}
{showHistory && histByDate.length > 1 && (
<div className="flex flex-wrap items-center gap-2">
{histByDate.map(([d, x]) => (
<span key={d} className={CHIP}>{d} ¥{x.sum.toLocaleString()}（{x.count}）</span>
))}
</div>
)}
{showHistory && (
<div className="flex flex-wrap items-center gap-2">
<input className={`${IN} min-w-28 flex-1`} value={histQuery} onChange={(e) => setHistQuery(e.target.value)} placeholder={t("品名")} aria-label={t("品名")} />
{histQuery && <button className={BTN2} onClick={() => setHistQuery("")}>{t("入力を消す")}</button>}
<button className={histMonthOnly ? BTN : BTN2} onClick={() => setHistMonthOnly((v) => !v)}>{t("今月分")}</button>
<span className={CHIP}>{t("表示中")} {filteredHistory.length}／{history.length}／¥{filteredHistTotal.toLocaleString()}</span>
<button className={BTN2} onClick={() => void copyFilteredHistory()} disabled={filteredHistory.length === 0}>{t("表示中")}{t("リストをコピー")}</button>
<button className={BTN2} onClick={() => void copyFilteredHistoryCsv()} disabled={filteredHistory.length === 0}>{t("表示中")}CSV{t("リストをコピー")}（{filteredHistory.length}）</button>
<button className={BTN2} onClick={() => void copyMonthHistory()} disabled={histMonth.length === 0}>{t("今月分")}{t("リストをコピー")}（{histMonth.length}）</button>
<button className={BTN2} onClick={readdAllFilteredHistory} disabled={filteredHistory.length === 0}>{t("表示中")}{t("もう一度買う")}（{filteredHistory.length}）</button>
<button className={confirmDelFilteredHist ? BTN : BTN2} disabled={filteredHistory.length === 0} onClick={() => { if (confirmDelFilteredHist) deleteFilteredHistory(); else { setConfirmDelFilteredHist(true); window.setTimeout(() => setConfirmDelFilteredHist(false), 3000); } }}>{confirmDelFilteredHist ? t("本当にリセットしますか？") : `${t("表示中")}を消す`}（{filteredHistory.length}）</button>
{histCopied && <span className="text-sm text-emerald-300">{histCopied}</span>}
</div>
)}
{showHistory && filteredHistory.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う品目がありません。")}</p>}
{showHistory && filteredHistory.slice(0, showAllHistory ? 100 : 20).map((h) => (
<div key={h.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/50 px-2 py-1.5 text-sm">
<span className="text-xs text-slate-500 dark:text-slate-400">{h.date.slice(5)}</span>
<span className="flex-1">{h.name} ×{h.qty}{h.unit}</span>
<span className="font-mono text-xs">{h.price? `¥${(h.qty * h.price).toLocaleString()}`: ""}</span>
<button className="shrink-0" aria-label={t("リストをコピー")} title={t("リストをコピー")} onClick={async () => {
try { await navigator.clipboard.writeText(`${h.date} ${h.name} ×${h.qty}${h.unit}${h.price? ` ¥${(h.qty * h.price).toLocaleString()}`: ""}`); setHistCopied(t("コピーしました"));}
catch { setHistCopied(t("コピーに失敗しました"));}
}}><LucideGlyph name="clipboard-list" size={14} /></button>
<button className={BTN2} onClick={() => readdFromHistory(h)}>{t("もう一度買う")}</button>
<button className="text-rose-400" aria-label={t("{name}を削除", { name: h.name})} onClick={() => setHistory((p) => p.filter((x) => x.id!== h.id))}><LucideGlyph name="x" size={13} /></button>
</div>
))}
{showHistory && filteredHistory.length > 20 && <button className={BTN2} onClick={() => setShowAllHistory((v) => !v)}>{showAllHistory ? t("表示を戻す") : t("全件表示")}（{filteredHistory.length}）</button>}
{showHistory && (
<button className={confirmClearHist ? BTN : BTN2} onClick={() => { if (confirmClearHist) { setHistory([]); setConfirmClearHist(false); } else { setConfirmClearHist(true); window.setTimeout(() => setConfirmClearHist(false), 3000); } }}>
{confirmClearHist ? t("本当にリセットしますか？") : t("履歴を消す")}
</button>
)}
</div>
)}

<div className="mt-auto flex flex-wrap items-center gap-3 border-t border-slate-700 pt-2 text-sm">
<span>{t("合計見込み")}<b className="text-lg">¥{total.toLocaleString()}</b></span>
<span className="text-slate-500 dark:text-slate-400">{t("購入済み ¥")}{bought.toLocaleString()} {t("／ 残り ¥")}{(total - bought).toLocaleString()}</span>
<label className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
{t("予算(円)")}<input
className={`${IN} w-24`}
type="number"
min={0}
value={budget || ""}
placeholder={t("なし")}
onChange={(e) => setBudget(Math.max(0, parseInt(e.target.value) || 0))}
aria-label={t("予算")}
/>
</label>
{budget > 0 && total > budget && (
<span className="font-semibold text-red-300">{<I18nText jp={"予算を ¥"} />}{(total - budget).toLocaleString()} {t("超えています")}</span>
)}
{budget > 0 && total <= budget && (
<span className="text-emerald-300">{t("予算内（あと ¥")}{(budget - total).toLocaleString()}）</span>
)}
{budget > 0 && (
<div className="flex w-full items-center gap-2">
<span className="text-xs text-slate-500 dark:text-slate-400">{t("予算(円)")} ¥{budget.toLocaleString()}</span>
<div className="h-2 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-900">
<div className={`h-full transition-all ${total > budget ? "bg-red-500" : "bg-emerald-500"}`} style={{ width: `${Math.min(100, Math.round((total / budget) * 100))}%` }} />
</div>
<span className={`text-xs font-semibold ${total > budget ? "text-red-300" : "text-slate-500 dark:text-slate-300"}`}>{Math.round((total / budget) * 100)}%</span>
</div>
)}
<span className={CHIP}><LucideGlyph name="flame" size={13} /> {t("急ぎ")} {urgentLeft}</span>
<button className={BTN2} onClick={() => setAllUrgent(true)} disabled={listItems.length === 0 || urgentCount === listItems.length}>{t("すべて急ぎにする")}</button>
<button className={BTN2} onClick={() => setAllUrgent(false)} disabled={urgentCount === 0}>{t("急ぎを全解除")}</button>
<button className={BTN2} onClick={() => setAllChecked(true)} disabled={listItems.length === 0 || boughtCount === listItems.length}>{t("すべて購入済みにする")}</button>
<button className={BTN2} onClick={setVisibleChecked} disabled={visibleUnchecked === 0}>{t("表示中を購入済みにする")}（{visibleUnchecked}）</button>
<button className={BTN2} onClick={setVisibleUnchecked} disabled={visibleChecked === 0}>{t("表示中を未購入に戻す")}（{visibleChecked}）</button>
<button className={BTN2} onClick={() => changeVisibleQty(1)} disabled={visible.length === 0}>{t("表示中")}＋1{t("個数")}（{visible.length}）</button>
<button className={BTN2} onClick={() => changeVisibleQty(-1)} disabled={visible.length === 0 || visible.every((i) => i.qty <= 1)}>{t("表示中")}−1{t("個数")}（{visible.length}）</button>
<button className={BTN2} onClick={resetVisibleQty} disabled={visibleQtyNotOne === 0}>{t("表示中の個数を1に戻す")}（{visibleQtyNotOne}）</button>
<input className={`${IN} w-24`} type="number" min={0} value={bulkPrice} onChange={(e) => setBulkPrice(e.target.value)} placeholder={t("単価(円)")} aria-label={t("単価(円)")} onKeyDown={(e) => e.key === "Enter" && applyBulkPrice()} />
<button className={BTN2} onClick={applyBulkPrice} disabled={visiblePriceUnset === 0 || !(parseInt(bulkPrice) > 0)}>{t("表示中")}の{t("価格未設定のみ")}に価格を一括設定（{visiblePriceUnset}）</button>
<select className={SEL} value={bulkCat} onChange={(e) => setBulkCat(e.target.value)} aria-label={t("分類")}>
{CATS.map((c) => <option key={c} value={c}>{t(c)}</option>)}
</select>
<button className={BTN2} onClick={setVisibleCategory} disabled={visible.length === 0}>{t("表示中")}の{t("分類")}を一括変更（{visible.length}）</button>
<button className={BTN2} onClick={() => setVisibleUrgent(true)} disabled={visibleNotUrgent === 0}>{t("表示中")}を急ぎにする（{visibleNotUrgent}）</button>
<button className={BTN2} onClick={() => setVisibleUrgent(false)} disabled={visibleUrgent === 0}>{t("表示中")}の急ぎを解除（{visibleUrgent}）</button>
<button className={BTN2} onClick={duplicateVisible} disabled={visible.length === 0}>{t("表示中")}{t("複製")}（{visible.length}）</button>
<button className={confirmDelVisible ? BTN : BTN2} disabled={visible.length === 0} onClick={() => { if (confirmDelVisible) deleteVisible(); else { setConfirmDelVisible(true); window.setTimeout(() => setConfirmDelVisible(false), 3000); } }}>{confirmDelVisible ? t("本当にリセットしますか？") : `${t("表示中")}を消す`}（{visible.length}）</button>
<button className={BTN2} onClick={() => setAllChecked(false)} disabled={boughtCount === 0}>{t("すべて未購入に戻す")}</button>
<button className={BTN2} onClick={addAllMissingStaples} disabled={stapleMissing.length === 0}>{t("未購入のみ")}{t("定番に登録")}（{stapleMissing.length}）</button>
<button className={BTN2} onClick={addVisibleMissingStaples} disabled={visibleStapleMissing.length === 0}>{t("表示中")}{t("定番に登録")}（{visibleStapleMissing.length}）</button>
{lists.length > 1 && moveTarget && (
<>
<select className={SEL} value={moveTarget.id} onChange={(e) => setBulkMoveId(Number(e.target.value))} aria-label={t("別のリストへ移動")}>
{moveTargets.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
</select>
<button className={BTN2} onClick={moveVisibleToList} disabled={visible.length === 0}>{t("表示中")}{t("別のリストへ移動")}（{visible.length}）</button>
<button className={BTN2} onClick={copyVisibleToList} disabled={visible.length === 0}>{t("表示中")}{t("別のリストへコピー")}（{visible.length}）</button>
</>
)}
<button className={BTN2} onClick={clearBought}>{t("購入済みを消す")}</button>
<button className={BTN2} onClick={clearVisibleBought} disabled={visibleChecked === 0}>{t("表示中")}{t("購入済みを消す")}（{visibleChecked}）</button>
<button className={BTN2} onClick={() => setItems((p) => p.filter((i) => (i.listId?? 1)!== activeList.id))}>{t("全消去")}</button>
</div>
</div>
);
}

function localKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5">
      <div className="text-[10px] text-slate-500 dark:text-slate-400">{label}</div>
      <div className="text-base font-bold">{value}</div>
      {sub && <div className="text-[10px] text-slate-500">{sub}</div>}
    </div>
  );
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-white/10 p-3">
      <div className="text-sm font-semibold">{title}</div>
      {children}
    </div>
  );
}

/* ---------------- インターバルタイマー ---------------- */
interface IntervalLog { date: string; text: string; minutes: number }
interface IntervalPreset { id: number; name: string; prep: number; warm: number; work: number; rest: number; rounds: number; cool: number; sets: number }
export function IntervalTimerApp() {
  const [workSec, setWorkSec] = useLocal("webos.interval.work", 30);
  const [restSec, setRestSec] = useLocal("webos.interval.rest", 10);
  const [rounds, setRounds] = useLocal("webos.interval.rounds", 8);
  const [cfg, setCfg] = useLocal("webos.interval.cfg", { prep: 5, warm: 0, cool: 0, sets: 1 });
  const [presets, setPresets] = useLocal<IntervalPreset[]>("webos.interval.presets", []);
  const [logs, setLogs] = useLocal<IntervalLog[]>("webos.interval.logs", []);
  const [presetName, setPresetName] = useState("");
  const [presetQuery, setPresetQuery] = useState("");
  const [editPresetId, setEditPresetId] = useState<number | null>(null);
  const [editPresetName, setEditPresetName] = useState("");
  const [confirmClearPresets, setConfirmClearPresets] = useState(false);
  const [confirmResetCfg, setConfirmResetCfg] = useState(false);
  const [cfgCopied, setCfgCopied] = useState("");
  const [logCopied, setLogCopied] = useState("");
  const [logQuery, setLogQuery] = useState("");
  const [logTodayOnly, setLogTodayOnly] = useState(false);
  const [logMonthOnly, setLogMonthOnly] = useState(false);
  const [confirmDelFilteredLogs, setConfirmDelFilteredLogs] = useState(false);
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);
  const [editLogIdx, setEditLogIdx] = useState<number | null>(null);
  const [editLogText, setEditLogText] = useState("");
  const [weekCopied, setWeekCopied] = useState("");
  const [showAllLogs, setShowAllLogs] = useState(false);
  const [sound, setSound] = useLocal("webos.interval.sound.v1", true);
  const [weekGoal, setWeekGoal] = useLocal("webos.interval.weekgoal.v1", 60);
  const soundRef = useRef(true); soundRef.current = sound;
  const sBeep = (...args: Parameters<typeof beep>) => { if (soundRef.current) beep(...args); };
  const [phase, setPhase] = useState<"idle" | "prep" | "warm" | "work" | "rest" | "cool" | "done">("idle");
  const [round, setRound] = useState(1);
  const [setIdx, setSetIdx] = useState(1);
  const [remain, setRemain] = useState(workSec);
  const [phaseDur, setPhaseDur] = useState(workSec);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const endAt = useRef(0);
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const roundRef = useRef(round); roundRef.current = round;
  const setRef = useRef(setIdx); setRef.current = setIdx;
  const elapsedRef = useRef(0);
  const wakeLock = useRef<{ release: () => void } | null>(null);
  const cfgRef = useRef(cfg); cfgRef.current = cfg;
  const totalSec = (cfg.prep > 0 ? cfg.prep : 0) + (cfg.warm > 0 ? cfg.warm : 0) + cfg.sets * ((workSec + restSec) * rounds - restSec) + (cfg.cool > 0 ? cfg.cool : 0);
  const presetTotalSec = (p: IntervalPreset) => (p.prep > 0 ? p.prep : 0) + (p.warm > 0 ? p.warm : 0) + p.sets * ((p.work + p.rest) * p.rounds - p.rest) + (p.cool > 0 ? p.cool : 0);
  const presetQueryNorm = presetQuery.trim().toLowerCase();
  const filteredPresets = presetQueryNorm ? presets.filter((p) => p.name.toLowerCase().includes(presetQueryNorm)) : presets;
  const requestWake = async () => {
    try {
      const nav = navigator as Navigator & { wakeLock?: { request: (t: string) => Promise<{ release: () => void }> } };
      if (nav.wakeLock) wakeLock.current = await nav.wakeLock.request("screen");
    } catch { /* unsupported */ }
  };
  const releaseWake = () => { try { wakeLock.current?.release(); } catch { /* ignore */ } wakeLock.current = null; };
  const startPhase = (p: typeof phase, r: number, s: number, dur: number) => {
    setPhase(p); setRound(r); setSetIdx(s); setRemain(dur); setPhaseDur(Math.max(1, dur)); endAt.current = Date.now() + dur * 1000; setRunning(true);
  };
  const finishAll = () => {
    setPhase("done"); setRunning(false); releaseWake();
    sBeep(880, 0.3, "sine", 0.15, 0.1);
    const mins = Math.round(elapsedRef.current / 60 * 10) / 10;
    setLogs((p) => [{ date: localKey(), text: t("運動{work}秒・休憩{rest}秒×{rounds}ラウンド×{sets}セット", { "work": workSec, "rest": restSec, "rounds": rounds, "sets": cfgRef.current.sets }), minutes: mins }, ...p].slice(0, 30));
  };
  const nextPhase = () => {
    const c = cfgRef.current;
    const cur = phaseRef.current, r = roundRef.current, s = setRef.current;
    if (cur === "prep") startPhase(c.warm > 0 ? "warm" : "work", 1, s, c.warm > 0 ? c.warm : workSec);
    else if (cur === "warm") startPhase("work", 1, s, workSec);
    else if (cur === "work") {
      if (r >= rounds) {
        if (s < c.sets) startPhase("rest", r, s, restSec);
        else if (c.cool > 0) startPhase("cool", r, s, c.cool);
        else finishAll();
      } else startPhase("rest", r, s, restSec);
    } else if (cur === "rest") {
      if (phaseRef.current === "rest" && roundRef.current >= rounds && setRef.current < c.sets) startPhase("work", 1, s + 1, workSec);
      else startPhase("work", r + 1, s, workSec);
    } else if (cur === "cool") finishAll();
  };
  const start = () => {
    elapsedRef.current = 0; setElapsed(0);
    void requestWake();
    if (cfg.prep > 0) startPhase("prep", 1, 1, cfg.prep);
    else if (cfg.warm > 0) startPhase("warm", 1, 1, cfg.warm);
    else startPhase("work", 1, 1, workSec);
  };
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => {
      const left = Math.max(0, Math.round((endAt.current - Date.now()) / 1000));
      setRemain(left);
      elapsedRef.current += 0.2;
      setElapsed(Math.floor(elapsedRef.current));
      if (left > 0) {
        if (left <= 3) sBeep(1200, 0.06, "sine", 0.08);
        return;
      }
      sBeep(phaseRef.current === "work" ? 660 : 990, 0.15);
      nextPhase();
    }, 200);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, rounds, workSec, restSec]);
  useEffect(() => () => releaseWake(), []);
  const pauseResume = () => {
    if (running) { setRunning(false); releaseWake(); }
    else if (phase !== "idle" && phase !== "done") { endAt.current = Date.now() + remain * 1000; setRunning(true); void requestWake(); }
  };
  const skip = () => { if (phase !== "idle" && phase !== "done") { sBeep(990, 0.1); nextPhase(); } };
  const prevPhaseFn = () => {
    // Go back to the phase that ran just before the current one, mirroring nextPhase's order
    // (prep -> warm -> work/rest per round and set -> cool), restarting that phase at full length.
    if (phase === "idle" || phase === "done") return;
    const c = cfgRef.current;
    const cur = phaseRef.current, r = roundRef.current, s = setRef.current;
    if (cur === "prep") return;
    if (cur === "warm") { if (c.prep > 0) startPhase("prep", 1, s, c.prep); return; }
    if (cur === "work") {
      if (r > 1) startPhase("rest", r - 1, s, restSec);
      else if (s > 1) startPhase("rest", rounds, s - 1, restSec);
      else if (c.warm > 0) startPhase("warm", 1, s, c.warm);
      else if (c.prep > 0) startPhase("prep", 1, s, c.prep);
      return;
    }
    if (cur === "rest") { startPhase("work", r, s, workSec); return; }
    if (cur === "cool") startPhase("work", rounds, c.sets, workSec);
  };
  const restartPhase = () => {
    if (phase === "idle" || phase === "done") return;
    // Restart only the current phase from its full length, keeping round/set/elapsed progress.
    setRemain(phaseDur);
    if (running) endAt.current = Date.now() + phaseDur * 1000;
  };
  const reset = () => { setRunning(false); releaseWake(); setPhase("idle"); setRound(1); setSetIdx(1); setRemain(workSec); setPhaseDur(Math.max(1, workSec)); setElapsed(0); elapsedRef.current = 0; };
  const adjustRemain = (delta: number) => {
    if (phase === "idle" || phase === "done") return;
    const v = Math.max(1, remain + delta);
    setRemain(v);
    // Extending the current phase also extends its full length so the per-phase bar stays accurate.
    if (delta > 0) setPhaseDur((d) => d + delta);
    if (running) endAt.current = Date.now() + v * 1000;
  };
  const applyCfg = (p: { prep: number; warm: number; work: number; rest: number; rounds: number; cool: number; sets: number }) => {
    setWorkSec(p.work); setRestSec(p.rest); setRounds(p.rounds);
    setCfg({ prep: p.prep, warm: p.warm, cool: p.cool, sets: p.sets });
    if (phase === "idle") setRemain(p.work);
  };
  const startWithPreset = (p: IntervalPreset) => {
    // Apply the preset and start a fresh session with its values right away (prep -> warm -> work, same order as start()).
    applyCfg(p);
    elapsedRef.current = 0; setElapsed(0);
    void requestWake();
    if (p.prep > 0) startPhase("prep", 1, 1, p.prep);
    else if (p.warm > 0) startPhase("warm", 1, 1, p.warm);
    else startPhase("work", 1, 1, p.work);
  };
  const phaseLabel = phase === "idle" ? t("待機中")
    : phase === "prep" ? t("準備")
    : phase === "warm" ? t("ウォームアップ")
    : phase === "work" ? t("運動中（{round}/{rounds}）", { "round": round, "rounds": rounds })
    : phase === "rest" ? t("休憩（{round}/{rounds}）", { "round": round, "rounds": rounds })
    : phase === "cool" ? t("クールダウン")
    : t("完了！おつかれさま");
  const nextLabel = (() => {
    if (phase === "idle" || phase === "done") return null;
    if (phase === "prep") return cfg.warm > 0 ? t("ウォームアップ") : t("運動中（{round}/{rounds}）", { "round": 1, "rounds": rounds });
    if (phase === "warm") return t("運動中（{round}/{rounds}）", { "round": 1, "rounds": rounds });
    if (phase === "work") {
      if (round >= rounds) {
        if (setIdx < cfg.sets) return t("休憩（{round}/{rounds}）", { "round": round, "rounds": rounds });
        return cfg.cool > 0 ? t("クールダウン") : t("完了！おつかれさま");
      }
      return t("休憩（{round}/{rounds}）", { "round": round, "rounds": rounds });
    }
    if (phase === "rest") {
      return round >= rounds && setIdx < cfg.sets
        ? t("運動中（{round}/{rounds}）", { "round": 1, "rounds": rounds })
        : t("運動中（{round}/{rounds}）", { "round": round + 1, "rounds": rounds });
    }
    return t("完了！おつかれさま");
  })();
  const progressPct = totalSec > 0 ? Math.min(100, Math.round((elapsed / totalSec) * 100)) : 0;
  const phasePlan: { key: string; label: string; active: boolean }[] = [
    ...(cfg.prep > 0 ? [{ key: "prep", label: `${t("準備")} ${cfg.prep}${t("秒")}`, active: phase === "prep" }] : []),
    ...(cfg.warm > 0 ? [{ key: "warm", label: `${t("ウォームアップ")} ${cfg.warm}${t("秒")}`, active: phase === "warm" }] : []),
    { key: "main", label: t("運動{work}秒・休憩{rest}秒×{rounds}ラウンド×{sets}セット", { "work": workSec, "rest": restSec, "rounds": rounds, "sets": cfg.sets }), active: phase === "work" || phase === "rest" },
    ...(cfg.cool > 0 ? [{ key: "cool", label: `${t("クールダウン")} ${cfg.cool}${t("秒")}`, active: phase === "cool" }] : []),
  ];
  const totalCount = logs.length;
  const weekSince = localKey(new Date(Date.now() - 6 * 86400000));
  const weekMinutes = Math.round(logs.filter((l) => l.date >= weekSince).reduce((s, l) => s + l.minutes, 0) * 10) / 10;
  const prevWeekSince = localKey(new Date(Date.now() - 13 * 86400000));
  const prevWeekMinutes = Math.round(logs.filter((l) => l.date >= prevWeekSince && l.date < weekSince).reduce((s, l) => s + l.minutes, 0) * 10) / 10;
  const weekDiff = Math.round((weekMinutes - prevWeekMinutes) * 10) / 10;
  const weekGoalPct = weekGoal > 0 ? Math.min(100, Math.round((weekMinutes / weekGoal) * 100)) : 0;
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 86400000);
    const k = localKey(d);
    const mins = Math.round(logs.filter((l) => l.date === k).reduce((s, l) => s + l.minutes, 0) * 10) / 10;
    return { k, label: `${d.getMonth() + 1}/${d.getDate()}`, mins, isToday: i === 6 };
  });
  const weekDayMax = Math.max(1, ...weekDays.map((d) => d.mins));
  const logQueryNorm = logQuery.trim().toLowerCase();
  // Single predicate for every log filter / bulk operation, so the today / this-month / search
  // filters always select exactly the same rows in the list, the totals and the bulk buttons.
  const logMatches = (l: IntervalLog) => (!logTodayOnly || l.date === localKey()) && (!logMonthOnly || l.date.startsWith(localKey().slice(0, 7))) && (!logQueryNorm || l.date.includes(logQueryNorm) || l.text.toLowerCase().includes(logQueryNorm));
  const filteredLogs = logs.filter(logMatches);
  const filteredLogsMinutes = Math.round(filteredLogs.reduce((s, l) => s + l.minutes, 0) * 10) / 10;
  const filteredLogsNotToday = filteredLogs.filter((l) => l.date !== localKey()).length;
  const moveFilteredLogsToday = () => {
    // Move (not duplicate) every currently filtered log to today: only the date changes, matched by
    // original index like the other bulk log operations, and no extra copies are created.
    const target = new Set(logs.map((l, idx) => ({ l, idx })).filter(({ l }) => logMatches(l) && l.date !== localKey()).map(({ idx }) => idx));
    if (target.size === 0) return;
    setLogs((p) => p.map((x, j) => target.has(j) ? { ...x, date: localKey() } : x));
  };
  const duplicateFilteredLogsToday = () => {
    // Bulk version of the per-row "duplicate as today": copy every currently filtered log as a new entry dated today.
    if (!filteredLogs.length) return;
    setLogs((p) => [...filteredLogs.map((l) => ({ date: localKey(), text: l.text, minutes: l.minutes })), ...p].slice(0, 30));
  };
  const shiftFilteredLogs = (days: number) => {
    // Bulk version of the per-row -1/+1 day buttons: shift the date of every currently filtered log by the given number of days.
    const target = new Set(logs.map((l, idx) => ({ l, idx })).filter(({ l }) => logMatches(l)).map(({ idx }) => idx));
    if (target.size === 0) return;
    setLogs((p) => p.map((x, j) => { if (!target.has(j)) return x; const [yy, mm, dd] = x.date.split("-").map(Number); return { ...x, date: localKey(new Date(yy, (mm || 1) - 1, (dd || 1) + days)) }; }));
  };
  const adjustFilteredLogsMinutes = (delta: number) => {
    // Bulk version of the per-row -1/+1 minute buttons: shift the minutes of every currently filtered log, matched by original index so the filter never touches the wrong rows.
    const target = new Set(logs.map((l, idx) => ({ l, idx })).filter(({ l }) => logMatches(l)).map(({ idx }) => idx));
    if (target.size === 0) return;
    setLogs((p) => p.map((x, j) => target.has(j) ? { ...x, minutes: Math.max(0, Math.round((x.minutes + delta) * 10) / 10) } : x));
  };
  const deleteFilteredLogs = () => {
    // Delete by original index so an active search filter never removes the wrong rows.
    const drop = new Set(logs.map((l, idx) => ({ l, idx })).filter(({ l }) => logMatches(l)).map(({ idx }) => idx));
    setLogs((p) => p.filter((_, j) => !drop.has(j)));
    setConfirmDelFilteredLogs(false);
  };
  const num = (v: number, fn: (n: number) => void, disabled = false) => (
    <input className={IN} type="number" min={0} value={v} disabled={disabled} onChange={(e) => fn(Math.max(0, parseInt(e.target.value) || 0))} />
  );
  return (
    <div className={ROOT}>
      <AppHeader title={t("インターバルタイマー")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={t("合計時間")} value={`${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, "0")}`} sub={t("{sets} セット", { "sets": cfg.sets })} />
        <Stat label={t("経過")} value={`${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`} sub={t("残り約 {min} 分", { "min": Math.max(0, Math.ceil((totalSec - elapsed) / 60)) })} />
        <Stat label={t("進み具合")} value={`${progressPct}%`} />
        <Stat label={t("実施回数")} value={t("{count} 回", { "count": totalCount })} sub={logs[0] ? t("前回 {date}", { "date": logs[0].date }) : undefined} />
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("直近7日")} {weekMinutes}{t("分")} ／ {t("目標")} {weekGoal}{t("分")}（{weekGoalPct}%）</span>
        <div className="h-2 min-w-24 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-900"><div className={`h-full ${weekGoalPct >= 100 ? "bg-emerald-500" : "bg-sky-500"}`} style={{ width: `${weekGoalPct}%` }} /></div>
        <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("目標")}（{t("分")}）<input className={`${IN} w-20`} type="number" min={0} value={weekGoal || ""} placeholder="60" onChange={(e) => setWeekGoal(Math.max(0, parseInt(e.target.value) || 0))} aria-label={t("目標")} /></label>
        {weekGoal > 0 && weekMinutes >= weekGoal && <span className="text-xs font-semibold text-emerald-300">{<I18nText jp={"完了！おつかれさま"} />}</span>}
        {weekGoal > 0 && weekMinutes < weekGoal && <span className="text-xs text-slate-500 dark:text-slate-400">{t("残り約 {min} 分", { "min": Math.round((weekGoal - weekMinutes) * 10) / 10 })}</span>}
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("前の7日")} {prevWeekMinutes}{t("分")}（{weekDiff >= 0 ? "+" : ""}{weekDiff}{t("分")}）</span>
        <button className={BTN2} onClick={async () => {
          const text = `${t("直近7日")} ${weekMinutes}${t("分")} ／ ${t("目標")} ${weekGoal}${t("分")}（${weekGoalPct}%）\n${t("前の7日")} ${prevWeekMinutes}${t("分")}（${weekDiff >= 0 ? "+" : ""}${weekDiff}${t("分")}）\n${t("実施回数")} ${totalCount}`;
          try { await navigator.clipboard.writeText(text); setWeekCopied(t("コピーしました")); }
          catch { setWeekCopied(t("コピーに失敗しました")); }
        }}>{t("リストをコピー")}</button>
        <button className={BTN2} disabled={logs.length === 0} onClick={async () => {
          // Copy the per-day breakdown behind the 7-day bar chart (date + minutes per day), not just the weekly totals.
          const text = weekDays.map((d) => `${d.k} ${d.mins}${t("分")}`).join("\n");
          try { await navigator.clipboard.writeText(text); setWeekCopied(t("コピーしました")); }
          catch { setWeekCopied(t("コピーに失敗しました")); }
        }}>{t("直近7日")}（{t("日別")}）{t("リストをコピー")}</button>
        {weekCopied && <span className="text-xs text-emerald-300">{weekCopied}</span>}
        <button className={BTN2} disabled={totalSec <= 0} onClick={() => setLogs((p) => [{ date: localKey(), text: t("運動{work}秒・休憩{rest}秒×{rounds}ラウンド×{sets}セット", { "work": workSec, "rest": restSec, "rounds": rounds, "sets": cfg.sets }), minutes: Math.round(totalSec / 60 * 10) / 10 }, ...p].slice(0, 30))}>{t("実施ログ")}に{t("追加")}</button>
      </div>
      {logs.length > 0 && (
        <div className="flex items-end gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-2" aria-label={t("直近7日")}>
          {weekDays.map((d) => (
            <div key={d.k} className="flex flex-1 flex-col items-center gap-1" title={`${d.label} ${d.mins}${t("分")}`}>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">{d.mins > 0 ? d.mins : ""}</span>
              <div className={`w-full rounded-t ${d.isToday ? "bg-emerald-500" : "bg-sky-500/70"}`} style={{ height: `${Math.max(3, Math.round((d.mins / weekDayMax) * 36))}px` }} />
              <span className={`text-[10px] ${d.isToday ? "font-bold text-emerald-300" : "text-slate-500 dark:text-slate-400"}`}>{d.isToday ? t("今日") : d.label}</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <label className={LBL}>{t("準備（秒）")}{num(cfg.prep, (n) => setCfg((p) => ({ ...p, prep: n })), running)}</label>
        <label className={LBL}>{t("ウォームアップ（秒）")}{num(cfg.warm, (n) => setCfg((p) => ({ ...p, warm: n })), running)}</label>
        <label className={LBL}>{t("運動（秒）")}<input className={IN} type="number" min={1} value={workSec} disabled={running} onChange={(e) => { setWorkSec(Math.max(1, parseInt(e.target.value) || 1)); if (phase === "idle") setRemain(Math.max(1, parseInt(e.target.value) || 1)); }} /></label>
        <label className={LBL}>{t("休憩（秒）")}{num(restSec, (n) => setRestSec(n), running)}</label>
        <label className={LBL}>{t("ラウンド数")}<input className={IN} type="number" min={1} value={rounds} disabled={running} onChange={(e) => setRounds(Math.max(1, parseInt(e.target.value) || 1))} /></label>
        <label className={LBL}>{t("クールダウン（秒）")}{num(cfg.cool, (n) => setCfg((p) => ({ ...p, cool: n })), running)}</label>
        <label className={LBL}>{t("セット数")}<input className={IN} type="number" min={1} value={cfg.sets} disabled={running} onChange={(e) => setCfg((p) => ({ ...p, sets: Math.max(1, parseInt(e.target.value) || 1) }))} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-2" aria-label={phaseLabel}>
        {phasePlan.map((seg, i) => (
          <span key={seg.key} className="flex items-center gap-2">
            {i > 0 && <span className="text-slate-500">→</span>}
            <span className={seg.active ? "rounded-full bg-sky-600 px-2.5 py-1 text-xs font-bold text-white" : CHIP}>{seg.label}</span>
          </span>
        ))}
        <span className={CHIP}>{t("合計時間")} {Math.floor(totalSec / 60)}:{String(totalSec % 60).padStart(2, "0")}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("プリセット:")}</span>
        {presets.length > 1 && <input className={`${IN} w-36`} value={presetQuery} onChange={(e) => setPresetQuery(e.target.value)} placeholder={t("プリセット名")} aria-label={t("プリセット名")} />}
        {presets.length > 1 && presetQuery && <button className={BTN2} onClick={() => setPresetQuery("")}>{t("入力を消す")}</button>}
        {presets.length > 1 && presetQueryNorm && <span className={CHIP}>{t("表示中")} {filteredPresets.length}／{presets.length}</span>}
        {presets.length > 1 && presetQueryNorm && filteredPresets.length === 0 && <span className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合う品目がありません。")}</span>}
        {([[t("タバタ式 20/10×8"), 0, 0, 20, 10, 8, 0, 1], [t("基本 30/10×8"), 5, 0, 30, 10, 8, 0, 1], [t("じっくり 60/30×5"), 5, 60, 60, 30, 5, 60, 1]] as [string, number, number, number, number, number, number, number][]).map(([label, prep, warm, w, r, n, cool, sets]) => (
          <span key={label} className="flex items-center gap-1">
            <button className={BTN2} disabled={running} onClick={() => applyCfg({ prep, warm, work: w, rest: r, rounds: n, cool, sets })}>
              {label}
            </button>
            <button className={BTN2} disabled={running} onClick={() => startWithPreset({ id: 0, name: label, prep, warm, work: w, rest: r, rounds: n, cool, sets })}>{<I18nText jp={"スタート"} />}</button>
          </span>
        ))}
        {filteredPresets.map((p) => (
          <span key={p.id} className="flex items-center gap-1">
            {editPresetId === p.id ? (
              <>
                <input className={`${IN} w-36`} value={editPresetName} onChange={(e) => setEditPresetName(e.target.value)} placeholder={t("プリセット名")} aria-label={t("プリセット名")} onKeyDown={(e) => { if (e.key === "Enter" && editPresetName.trim()) { const nm = editPresetName.trim(); setPresets((q) => q.map((x) => x.id === p.id ? { ...x, name: nm } : x)); setEditPresetId(null); } }} />
                <button className={BTN} disabled={!editPresetName.trim()} onClick={() => { const nm = editPresetName.trim(); if (!nm) return; setPresets((q) => q.map((x) => x.id === p.id ? { ...x, name: nm } : x)); setEditPresetId(null); }}>{t("保存")}</button>
                <button className={BTN2} onClick={() => setEditPresetId(null)}>{t("キャンセル")}</button>
              </>
            ) : (
              <>
            <button className={BTN2} disabled={running} onClick={() => applyCfg(p)}>{p.name}（{Math.floor(presetTotalSec(p) / 60)}:{String(presetTotalSec(p) % 60).padStart(2, "0")}）</button>
            <button className={BTN2} disabled={running} onClick={() => { setEditPresetId(p.id); setEditPresetName(p.name); }}>{t("編集")}</button>
              </>
            )}
            <button className={BTN2} disabled={running} onClick={() => startWithPreset(p)}>{<I18nText jp={"スタート"} />}</button>
            <button className="shrink-0" aria-label={t("リストをコピー")} title={t("リストをコピー")} onClick={async () => {
              const text = `${p.name}: ${t("準備（秒）")} ${p.prep} / ${t("ウォームアップ（秒）")} ${p.warm} / ${t("運動{work}秒・休憩{rest}秒×{rounds}ラウンド×{sets}セット", { "work": p.work, "rest": p.rest, "rounds": p.rounds, "sets": p.sets })} / ${t("クールダウン（秒）")} ${p.cool}`;
              try { await navigator.clipboard.writeText(text); setCfgCopied(t("コピーしました")); }
              catch { setCfgCopied(t("コピーに失敗しました")); }
            }}><LucideGlyph name="clipboard-list" size={14} /></button>
            <button className={BTN2} disabled={running} onClick={() => setPresets((q) => { let n = 2; let nm = `${p.name} ${n}`; while (q.some((x) => x.name === nm)) { n++; nm = `${p.name} ${n}`; } return [...q, { ...p, id: Math.max(Date.now(), Math.max(0, ...q.map((x) => x.id)) + 1), name: nm }]; })}>{t("複製")}</button>
            <button className="text-rose-400" disabled={running} onClick={() => setPresets((q) => q.filter((x) => x.id !== p.id))}><LucideGlyph name="x" size={13} /></button>
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${IN} w-40`} value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder={t("プリセット名")} />
        <button className={BTN2} disabled={!presetName.trim() || running} onClick={() => { const nm = presetName.trim(); setPresets((p) => { const ex = p.find((x) => x.name === nm); const val = { prep: cfg.prep, warm: cfg.warm, work: workSec, rest: restSec, rounds, cool: cfg.cool, sets: cfg.sets }; return ex ? p.map((x) => x.id === ex.id ? { ...x, ...val } : x) : [...p, { id: Date.now(), name: nm, ...val }]; }); setPresetName(""); }}>
          {t("今の設定をプリセットに保存")}
        </button>
        <button className={BTN2} onClick={async () => {
          const text = `${t("準備（秒）")} ${cfg.prep} / ${t("ウォームアップ（秒）")} ${cfg.warm} / ${t("運動{work}秒・休憩{rest}秒×{rounds}ラウンド×{sets}セット", { "work": workSec, "rest": restSec, "rounds": rounds, "sets": cfg.sets })} / ${t("クールダウン（秒）")} ${cfg.cool} / ${t("合計時間")} ${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, "0")}`;
          try { await navigator.clipboard.writeText(text); setCfgCopied(t("コピーしました")); }
          catch { setCfgCopied(t("コピーに失敗しました")); }
        }}>{t("今の設定をコピー")}</button>
        {presets.length > 0 && <button className={BTN2} onClick={async () => {
          const text = presets.map((p) => `${p.name}: ${t("準備（秒）")} ${p.prep} / ${t("ウォームアップ（秒）")} ${p.warm} / ${t("運動{work}秒・休憩{rest}秒×{rounds}ラウンド×{sets}セット", { "work": p.work, "rest": p.rest, "rounds": p.rounds, "sets": p.sets })} / ${t("クールダウン（秒）")} ${p.cool}`).join("\n");
          try { await navigator.clipboard.writeText(text); setCfgCopied(t("コピーしました")); }
          catch { setCfgCopied(t("コピーに失敗しました")); }
        }}>{t("プリセットを全部コピー")}</button>}
        {presetQueryNorm && filteredPresets.length > 0 && <button className={BTN2} onClick={async () => {
          const text = filteredPresets.map((p) => `${p.name}: ${t("準備（秒）")} ${p.prep} / ${t("ウォームアップ（秒）")} ${p.warm} / ${t("運動{work}秒・休憩{rest}秒×{rounds}ラウンド×{sets}セット", { "work": p.work, "rest": p.rest, "rounds": p.rounds, "sets": p.sets })} / ${t("クールダウン（秒）")} ${p.cool}`).join("\n");
          try { await navigator.clipboard.writeText(text); setCfgCopied(t("コピーしました")); }
          catch { setCfgCopied(t("コピーに失敗しました")); }
        }}>{t("表示中")} {t("リストをコピー")}（{filteredPresets.length}）</button>}
        {presets.length > 1 && <button className={BTN2} onClick={() => setPresets((p) => [...p].sort((a, b) => a.name.localeCompare(b.name, "ja")))}>{t("プリセットを名前順に並べ替え")}</button>}
        {presets.length > 1 && <button className={BTN2} onClick={() => setPresets((p) => [...p].sort((a, b) => presetTotalSec(a) - presetTotalSec(b) || a.name.localeCompare(b.name, "ja")))}>{t("プリセットを合計時間順に並べ替え")}</button>}
        {presets.length > 0 && <button className={confirmClearPresets ? BTN : BTN2} onClick={() => { if (confirmClearPresets) { setPresets([]); setConfirmClearPresets(false); } else { setConfirmClearPresets(true); window.setTimeout(() => setConfirmClearPresets(false), 3000); } }}>{confirmClearPresets ? t("本当にリセットしますか？") : t("プリセットを全部消す")}</button>}
        {cfgCopied && <span className="text-sm text-emerald-300">{cfgCopied}</span>}
        <button className={confirmResetCfg ? BTN : BTN2} disabled={running} onClick={() => { if (confirmResetCfg) { applyCfg({ prep: 5, warm: 0, work: 30, rest: 10, rounds: 8, cool: 0, sets: 1 }); setConfirmResetCfg(false); } else { setConfirmResetCfg(true); window.setTimeout(() => setConfirmResetCfg(false), 3000); } }}>{confirmResetCfg ? t("本当にリセットしますか？") : t("設定を初期値に戻す")}</button>
      </div>
      <div className={`flex flex-1 flex-col items-center justify-center gap-2 rounded-xl ${phase === "work" ? "bg-emerald-500/10" : phase === "rest" ? "bg-sky-500/10" : phase === "prep" || phase === "warm" ? "bg-amber-500/10" : ""}`}>
        <div className={`text-xl font-bold ${phase === "work" ? "text-emerald-300" : phase === "rest" ? "text-sky-300" : "text-slate-600 dark:text-slate-300"}`}>
          {phaseLabel}
          {cfg.sets > 1 && (phase === "work" || phase === "rest") && <span className="ml-2 text-sm text-slate-500 dark:text-slate-400">{t("セット {set}/{sets}", { "set": setIdx, "sets": cfg.sets })}</span>}
        </div>
        {nextLabel && <div className="text-xs text-slate-500 dark:text-slate-400">{t("次は")} {nextLabel}</div>}
        <div className="font-mono text-7xl font-bold">{Math.floor(remain / 60)}:{String(remain % 60).padStart(2, "0")}</div>
        {phase !== "idle" && phase !== "done" && (
          <div className="h-1.5 w-64 overflow-hidden rounded bg-slate-100 dark:bg-slate-800" aria-label={phaseLabel}>
            <div className={`h-full transition-all ${phase === "work" ? "bg-emerald-500" : phase === "rest" ? "bg-sky-400" : "bg-amber-500"}`} style={{ width: `${Math.min(100, Math.max(0, Math.round(((phaseDur - remain) / phaseDur) * 100)))}%` }} />
          </div>
        )}
        <div className="h-2 w-64 overflow-hidden rounded bg-slate-100 dark:bg-slate-800"><div className="h-full bg-sky-500 transition-all" style={{ width: `${progressPct}%` }} /></div>
        <div className="flex flex-wrap justify-center gap-2">
          {phase === "idle" || phase === "done" ? <button className={BTN} onClick={start}>{<I18nText jp={"スタート"} />}</button> : <button className={BTN} onClick={pauseResume}>{running ? <I18nText jp={"一時停止"} /> : <I18nText jp={"再開"} />}</button>}
          {phase !== "idle" && phase !== "done" && <button className={BTN2} disabled={phase === "prep"} onClick={prevPhaseFn}>{t("前のフェーズへ")}</button>}
          {phase !== "idle" && phase !== "done" && <button className={BTN2} onClick={skip}>{t("次のフェーズへ")}</button>}
          {phase !== "idle" && phase !== "done" && <button className={BTN2} onClick={restartPhase}>{t("今のフェーズを最初から")}</button>}
          {phase !== "idle" && phase !== "done" && <button className={BTN2} onClick={() => adjustRemain(-10)}>-10{t("秒")}</button>}
          {phase !== "idle" && phase !== "done" && <button className={BTN2} onClick={() => adjustRemain(10)}>+10{t("秒")}</button>}
          {phase !== "idle" && phase !== "done" && <button className={BTN2} onClick={() => adjustRemain(-60)}>-60{t("秒")}</button>}
          {phase !== "idle" && phase !== "done" && <button className={BTN2} onClick={() => adjustRemain(60)}>+60{t("秒")}</button>}
          <button className={BTN2} onClick={reset}>{t("↺ リセット")}</button>
          <button className={sound ? BTN : BTN2} onClick={() => setSound((s) => !s)}>{sound ? <I18nText jp={"音ON"} /> : <I18nText jp={"音OFF"} />}</button>
        </div>
      </div>
      {logs.length > 0 && (
        <Section title={t("実施ログ")}>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("合計時間")} {Math.round(logs.reduce((s, l) => s + l.minutes, 0) * 10) / 10}{t("分")} ／ {t("{count} 回", { "count": logs.length })}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("平均")} {Math.round((logs.reduce((s, l) => s + l.minutes, 0) / logs.length) * 10) / 10}{t("分")} ／ {t("最長")} {Math.max(...logs.map((l) => l.minutes))}{t("分")}</div>
          {(logQueryNorm || logTodayOnly || logMonthOnly) && <div className="text-xs text-slate-500 dark:text-slate-400">{t("表示中")} {filteredLogs.length}／{logs.length} ／ {t("合計時間")} {filteredLogsMinutes}{t("分")}</div>}
          {(() => { const td = logs.filter((l) => l.date === localKey()); return td.length > 0 ? <div className="text-xs text-slate-500 dark:text-slate-400">{t("今日")} {t("{count} 回", { "count": td.length })} ／ {t("合計時間")} {Math.round(td.reduce((s, l) => s + l.minutes, 0) * 10) / 10}{t("分")}</div> : null; })()}
          {(() => { const since = localKey(new Date(Date.now() - 6 * 86400000)); const wk = logs.filter((l) => l.date >= since); return wk.length > 0 ? <div className="text-xs text-slate-500 dark:text-slate-400">{t("直近7日")} {t("{count} 回", { "count": wk.length })} ／ {t("合計時間")} {Math.round(wk.reduce((s, l) => s + l.minutes, 0) * 10) / 10}{t("分")}</div> : null; })()}
          {(() => { const mp = localKey().slice(0, 7); const mo = logs.filter((l) => l.date.startsWith(mp)); return mo.length > 0 ? <div className="text-xs text-slate-500 dark:text-slate-400">{mp} {t("{count} 回", { "count": mo.length })} ／ {t("合計時間")} {Math.round(mo.reduce((s, l) => s + l.minutes, 0) * 10) / 10}{t("分")}</div> : null; })()}
          {(() => { const days = new Set(logs.map((l) => l.date)); const cursor = new Date(); if (!days.has(localKey(cursor))) cursor.setDate(cursor.getDate() - 1); let streak = 0; while (days.has(localKey(cursor))) { streak++; cursor.setDate(cursor.getDate() - 1); } return streak > 0 ? <div className="text-xs text-slate-500 dark:text-slate-400"><LucideGlyph name="flame" size={13} /> {t("連続 {count} 日実施中", { "count": streak })}</div> : null; })()}
          {(() => { const q = logQuery.trim().toLowerCase(); const filtered = logs.map((l, idx) => ({ l, idx })).filter(({ l }) => (!logTodayOnly || l.date === localKey()) && (!logMonthOnly || l.date.startsWith(localKey().slice(0, 7))) && (!q || l.date.includes(q) || l.text.toLowerCase().includes(q))); return (<>
          <div className="flex flex-wrap items-center gap-2">
            <input className={`${IN} min-w-28 flex-1`} value={logQuery} onChange={(e) => setLogQuery(e.target.value)} placeholder={t("日付・内容で検索")} aria-label={t("日付・内容で検索")} />
            {logQuery && <button className={BTN2} onClick={() => setLogQuery("")}>{t("入力を消す")}</button>}
            <button className={logTodayOnly ? BTN : BTN2} onClick={() => setLogTodayOnly((v) => !v)}>{t("今日")}のみ</button>
            <button className={logMonthOnly ? BTN : BTN2} onClick={() => setLogMonthOnly((v) => !v)}>{t("今月分")}のみ</button>
            <span className={CHIP}>{t("表示中")} {filtered.length}／{logs.length}</span>
          </div>
          {filtered.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合うログがありません。")}</p>}
          <div className="flex flex-col gap-0.5 text-sm">
            {filtered.slice(0, showAllLogs ? 30 : 6).map(({ l, idx }) => (
              <div key={idx} className="flex items-center justify-between gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5">
                <span>{l.date}</span>{editLogIdx === idx ? (
                  <span className="flex flex-1 items-center gap-1">
                    <input className={`${IN} min-w-24 flex-1`} value={editLogText} onChange={(e) => setEditLogText(e.target.value)} aria-label={l.text} onKeyDown={(e) => { if (e.key === "Enter" && editLogText.trim()) { const tx = editLogText.trim(); setLogs((p) => p.map((x, j) => j === idx ? { ...x, text: tx } : x)); setEditLogIdx(null); } }} />
                    <button className={BTN} disabled={!editLogText.trim()} onClick={() => { const tx = editLogText.trim(); if (!tx) return; setLogs((p) => p.map((x, j) => j === idx ? { ...x, text: tx } : x)); setEditLogIdx(null); }}>{t("保存")}</button>
                    <button className={BTN2} onClick={() => setEditLogIdx(null)}>{t("キャンセル")}</button>
                  </span>
                ) : <span className="flex-1 truncate">{l.text}</span>}<span>{l.minutes}{t("分")}</span>
                {editLogIdx !== idx && <button className={BTN2} onClick={() => { setEditLogIdx(idx); setEditLogText(l.text); }}>{t("編集")}</button>}
                <button className={BTN2} title={l.date} onClick={() => setLogs((p) => p.map((x, j) => { if (j !== idx) return x; const [yy, mm, dd] = x.date.split("-").map(Number); return { ...x, date: localKey(new Date(yy, (mm || 1) - 1, (dd || 1) - 1)) }; }))}>−1{t("日")}</button>
                <button className={BTN2} title={l.date} onClick={() => setLogs((p) => p.map((x, j) => { if (j !== idx) return x; const [yy, mm, dd] = x.date.split("-").map(Number); return { ...x, date: localKey(new Date(yy, (mm || 1) - 1, (dd || 1) + 1)) }; }))}>+1{t("日")}</button>
                <button className={BTN2} disabled={l.minutes <= 0} aria-label={t("減らす")} title={t("減らす")} onClick={() => setLogs((p) => p.map((x, j) => j === idx ? { ...x, minutes: Math.max(0, Math.round((x.minutes - 1) * 10) / 10) } : x))}>−1{t("分")}</button>
                <button className={BTN2} aria-label={t("増やす")} title={t("増やす")} onClick={() => setLogs((p) => p.map((x, j) => j === idx ? { ...x, minutes: Math.round((x.minutes + 1) * 10) / 10 } : x))}>+1{t("分")}</button>
                <button className="shrink-0" aria-label={t("リストをコピー")} title={t("リストをコピー")} onClick={async () => {
                  try { await navigator.clipboard.writeText(`${l.date} ${l.text} ${l.minutes}${t("分")}`); setLogCopied(t("コピーしました")); }
                  catch { setLogCopied(t("コピーに失敗しました")); }
                }}><LucideGlyph name="clipboard-list" size={14} /></button>
                <button className={BTN2} onClick={() => setLogs((p) => [{ date: localKey(), text: l.text, minutes: l.minutes }, ...p].slice(0, 30))}>{t("今日")}{t("複製")}</button>
                <button className="text-rose-400" aria-label={t("{name}を削除", { name: l.text })} onClick={() => setLogs((p) => p.filter((_, j) => j !== idx))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
          </>); })()}
          <div className="flex flex-wrap items-center gap-2">
            {logs.length > 6 && <button className={BTN2} onClick={() => setShowAllLogs((v) => !v)}>{showAllLogs ? t("表示を戻す") : t("全件表示")}（{logs.length}）</button>}
            <button className={BTN2} disabled={(!logQueryNorm && !logTodayOnly && !logMonthOnly) || filteredLogs.length === 0} onClick={async () => {
              const text = filteredLogs.map((l) => `${l.date} ${l.text} ${l.minutes}${t("分")}`).join("\n");
              try { await navigator.clipboard.writeText(text); setLogCopied(t("コピーしました")); }
              catch { setLogCopied(t("コピーに失敗しました")); }
            }}>{t("表示中")} {t("リストをコピー")}（{filteredLogs.length}）</button>
            <button className={BTN2} disabled={filteredLogs.length === 0} onClick={async () => {
              // CSV variant of the filtered-log copy above (header + one row per log), same format style as the shopping list CSV.
              const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
              const header = [t("日付"), t("内容"), t("分")].map(esc).join(",");
              const rows = filteredLogs.map((l) => [esc(l.date), esc(l.text), String(l.minutes)].join(","));
              const text = [header, ...rows].join("\n");
              try { await navigator.clipboard.writeText(text); setLogCopied(t("コピーしました")); }
              catch { setLogCopied(t("コピーに失敗しました")); }
            }}>{t("表示中")}CSV{t("リストをコピー")}（{filteredLogs.length}）</button>
            <button className={BTN2} onClick={async () => {
              const text = logs.map((l) => `${l.date} ${l.text} ${l.minutes}${t("分")}`).join("\n");
              try { await navigator.clipboard.writeText(text); setLogCopied(t("コピーしました")); }
              catch { setLogCopied(t("コピーに失敗しました")); }
            }}>{t("リストをコピー")}</button>
            <button className={BTN2} disabled={!logs.some((l) => l.date === localKey())} onClick={async () => {
              const text = logs.filter((l) => l.date === localKey()).map((l) => `${l.date} ${l.text} ${l.minutes}${t("分")}`).join("\n");
              try { await navigator.clipboard.writeText(text); setLogCopied(t("コピーしました")); }
              catch { setLogCopied(t("コピーに失敗しました")); }
            }}>{t("今日")} {t("リストをコピー")}</button>
            <button className={BTN2} disabled={!logs.some((l) => l.date >= weekSince)} onClick={async () => {
              const text = logs.filter((l) => l.date >= weekSince).map((l) => `${l.date} ${l.text} ${l.minutes}${t("分")}`).join("\n");
              try { await navigator.clipboard.writeText(text); setLogCopied(t("コピーしました")); }
              catch { setLogCopied(t("コピーに失敗しました")); }
            }}>{t("直近7日")} {t("リストをコピー")}</button>
            <button className={BTN2} disabled={!logs.some((l) => l.date.startsWith(localKey().slice(0, 7)))} onClick={async () => {
              const text = logs.filter((l) => l.date.startsWith(localKey().slice(0, 7))).map((l) => `${l.date} ${l.text} ${l.minutes}${t("分")}`).join("\n");
              try { await navigator.clipboard.writeText(text); setLogCopied(t("コピーしました")); }
              catch { setLogCopied(t("コピーに失敗しました")); }
            }}>{t("今月分")} {t("リストをコピー")}</button>
            {logCopied && <span className="text-sm text-emerald-300">{logCopied}</span>}
            <button className={BTN2} disabled={filteredLogs.length === 0} onClick={duplicateFilteredLogsToday}>{t("表示中")}{t("今日")}{t("複製")}（{filteredLogs.length}）</button>
            <button className={BTN2} disabled={filteredLogsNotToday === 0} onClick={moveFilteredLogsToday}>{t("表示中")}{t("今日")}へ移動（{filteredLogsNotToday}）</button>
            <button className={BTN2} disabled={filteredLogs.length === 0} onClick={() => shiftFilteredLogs(-1)}>{t("表示中")}−1{t("日")}（{filteredLogs.length}）</button>
            <button className={BTN2} disabled={filteredLogs.length === 0} onClick={() => shiftFilteredLogs(1)}>{t("表示中")}+1{t("日")}（{filteredLogs.length}）</button>
            <button className={BTN2} disabled={filteredLogs.length === 0} onClick={() => adjustFilteredLogsMinutes(-1)}>{t("表示中")}−1{t("分")}（{filteredLogs.length}）</button>
            <button className={BTN2} disabled={filteredLogs.length === 0} onClick={() => adjustFilteredLogsMinutes(1)}>{t("表示中")}+1{t("分")}（{filteredLogs.length}）</button>
            <button className={confirmDelFilteredLogs ? BTN : BTN2} disabled={filteredLogs.length === 0} onClick={() => { if (confirmDelFilteredLogs) deleteFilteredLogs(); else { setConfirmDelFilteredLogs(true); window.setTimeout(() => setConfirmDelFilteredLogs(false), 3000); } }}>{confirmDelFilteredLogs ? t("本当にリセットしますか？") : `${t("表示中")}を消す`}（{filteredLogs.length}）</button>
            <button className={confirmClearLogs ? BTN : BTN2} onClick={() => { if (confirmClearLogs) { setLogs([]); setConfirmClearLogs(false); } else { setConfirmClearLogs(true); window.setTimeout(() => setConfirmClearLogs(false), 3000); } }}>{confirmClearLogs ? t("本当にリセットしますか？") : t("履歴を消す")}</button>
          </div>
        </Section>
      )}
      <p className="text-center text-xs text-slate-500">{t("フェーズが切り替わると音が鳴ります。設定は自動保存されます。対応環境では実行中は画面がスリープしません。")}</p>
    </div>
  );
}

/* ---------------- 暗号ツール ---------------- */
function caesar(text: string, shift: number): string {
  return text.replace(/[a-z]/gi, (c) => {
    const base = c <= "Z" ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + shift) % 26 + 26) % 26 + base);
  });
}
function reverseLines(text: string): string {
  // Reverse only the order of lines, keeping each line's characters intact. Applying it twice restores the original.
  return text.split("\n").reverse().join("\n");
}
function reverseWords(text: string): string {
  // Reverse the order of whitespace-separated words on each line, keeping the line order intact. Applying it twice restores the original (for single-spaced text).
  return text.split("\n").map((line) => line.split(/\s+/).filter((w) => w !== "").reverse().join(" ")).join("\n");
}
function reverseWordChars(text: string): string {
  // Reverse the characters within each word, keeping word order and whitespace intact. Applying it twice restores the original.
  return text.replace(/\S+/g, (w) => [...w].reverse().join(""));
}
function reverseEachLine(text: string): string {
  // Reverse the characters within each line, keeping the line order intact. Applying it twice restores the original.
  return text.split("\n").map((line) => [...line].reverse().join("")).join("\n");
}
function collapseWhitespace(text: string): string {
  // Collapse each run of spaces/tabs/full-width spaces within a line into a single half-width space, keeping line breaks. Applying it again changes nothing.
  return text.split("\n").map((line) => line.replace(/[ \t　]+/g, " ")).join("\n");
}
function dedupeWords(text: string): string {
  // Drop duplicate words within each line, keeping the first occurrence and the word order. Applying it again changes nothing.
  return text.split("\n").map((line) => { const seen = new Set<string>(); return line.split(/\s+/).filter((w) => { if (w === "") return false; if (seen.has(w)) return false; seen.add(w); return true; }).join(" "); }).join("\n");
}
function removeWhitespace(text: string): string {
  // Drop every whitespace character (spaces, tabs, newlines), keeping all other characters in order. Applying it again changes nothing.
  return text.replace(/\s/g, "");
}
function dedupeChars(text: string): string {
  // Drop duplicate characters within each line, keeping the first occurrence and the line order. Applying it again changes nothing.
  return text.split("\n").map((line) => { const seen = new Set<string>(); return [...line].filter((c) => { if (seen.has(c)) return false; seen.add(c); return true; }).join(""); }).join("\n");
}
function dedupeLines(text: string): string {
  // Drop duplicate lines, keeping the first occurrence and the original order. Applying it again changes nothing.
  const seen = new Set<string>();
  return text.split("\n").filter((line) => { if (seen.has(line)) return false; seen.add(line); return true; }).join("\n");
}
function trimLines(text: string): string {
  // Trim leading/trailing whitespace on each line, keeping line order and count. Applying it again changes nothing.
  return text.split("\n").map((line) => line.trim()).join("\n");
}
function joinLines(text: string): string {
  // Join all lines into a single line with single spaces, dropping empty lines. Applying it again changes nothing.
  return text.split("\n").map((line) => line.trim()).filter((line) => line !== "").join(" ");
}
function removeEmptyLines(text: string): string {
  // Drop empty and whitespace-only lines, keeping the remaining lines and their order. Applying it again changes nothing.
  return text.split("\n").filter((line) => line.trim() !== "").join("\n");
}
function numberLines(text: string): string {
  // Prefix each line with its 1-based line number ("1: ..."). Decode strips the prefixes again.
  return text.split("\n").map((line, i) => `${i + 1}: ${line}`).join("\n");
}
function unnumberLines(text: string): string {
  // Remove a leading "N:" / "N." / "N)" line-number prefix (plus one following space) from each line.
  return text.split("\n").map((line) => line.replace(/^\d+\s*[:.)]\s?/, "")).join("\n");
}
function sortLines(text: string, desc: boolean): string {
  // Sort lines alphabetically (Japanese collation); decode mode sorts descending instead.
  return text.split("\n").sort((a, b) => (desc ? b.localeCompare(a, "ja") : a.localeCompare(b, "ja"))).join("\n");
}
function swapCase(text: string): string {
  return text.replace(/[a-z]/gi, (c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()));
}
function toFullWidth(text: string): string {
  // Half-width ASCII (!..~ and space) -> full-width equivalents.
  return text.replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).replace(/ /g, "　");
}
function toHalfWidth(text: string): string {
  // Full-width ASCII variants (！..～ and ideographic space) -> half-width.
  return text.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/　/g, " ");
}
function rot47(text: string): string {
  return text.replace(/[!-~]/g, (c) => String.fromCharCode(33 + ((c.charCodeAt(0) - 33 + 47) % 94)));
}
function rot18(text: string): string {
  // Letters use ROT13, digits use ROT5; applying it twice restores the original.
  return text.replace(/[a-z0-9]/gi, (c) => {
    if (/[0-9]/.test(c)) return String.fromCharCode(48 + ((c.charCodeAt(0) - 48 + 5) % 10));
    const base = c <= "Z" ? 65 : 97;
    return String.fromCharCode(base + ((c.charCodeAt(0) - base + 13) % 26));
  });
}
function atbash(text: string): string {
  return text.replace(/[a-z]/gi, (c) => {
    const base = c <= "Z" ? 65 : 97;
    return String.fromCharCode(base + (25 - (c.charCodeAt(0) - base)));
  });
}
function vigenere(text: string, key: string, decode: boolean): string {
  const k = key.replace(/[^a-z]/gi, "").toLowerCase();
  if (!k) return text;
  let ki = 0;
  return text.replace(/[a-z]/gi, (c) => {
    const base = c <= "Z" ? 65 : 97;
    const s = k.charCodeAt(ki++ % k.length) - 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + (decode ? -s : s)) % 26 + 26) % 26 + base);
  });
}
/* ---------------- 暗号ツール（B05 で拡張） ---------------- */
const MORSE: Record<string, string> = {
  A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....", I: "..", J: ".---",
  K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.", S: "...", T: "-",
  U: "..-", V: "...-", W: ".--", X: "-..-", Y: "-.--", Z: "--..",
  "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-", "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.",
  ".": ".-.-.-", ",": "--..--", "?": "..--..", "!": "-.-.--", "-": "-....-", "/": "-..-.", "(": "-.--.", ")": "-.--.-",
};
const MORSE_REV: Record<string, string> = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
const KANA_SEQ = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん";
function kanaCaesar(text: string, shift: number): string {
  return text.replace(/[ぁ-ん]/g, (c) => {
    const i = KANA_SEQ.indexOf(c);
    if (i < 0) return c;
    return KANA_SEQ[((i + shift) % KANA_SEQ.length + KANA_SEQ.length) % KANA_SEQ.length];
  });
}
function uniEnc(text: string): string {
  return [...text].map((c) => {
    const cp = c.codePointAt(0) ?? 0;
    if (cp >= 0x20 && cp <= 0x7e && c !== "\\") return c;
    if (cp <= 0xffff) return `\\u${cp.toString(16).padStart(4, "0")}`;
    return `\\u{${cp.toString(16)}}`;
  }).join("");
}
function uniDec(text: string): string {
  return text
    .replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}
function htmlEnc(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function htmlDec(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
}
function xorCipher(text: string, key: string): string {
  const k = key || "KEY";
  return text.split("").map((c, i) => String.fromCharCode(c.charCodeAt(0) ^ k.charCodeAt(i % k.length))).join("");
}
function b64enc(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin);
}
function b64dec(text: string): string {
  const bin = atob(text.trim());
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
function b64urlEnc(text: string): string {
  return b64enc(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDec(text: string): string {
  const b64 = text.trim().replace(/-/g, "+").replace(/_/g, "/");
  return b64dec(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
}
const B32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function b32enc(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let out = "";
  for (let i = 0; i < bytes.length; i += 5) {
    const chunk = bytes.slice(i, i + 5);
    // Arithmetic (not bitwise) accumulation: a 5-byte chunk is 40 bits, beyond JS bitwise range.
    let buffer = 0, bits = 0, group = "";
    for (const b of chunk) { buffer = buffer * 256 + b; bits += 8; while (bits >= 5) { bits -= 5; group += B32_ALPHABET[Math.floor(buffer / 2 ** bits) % 32]; } }
    if (bits > 0) group += B32_ALPHABET[(buffer * 2 ** (5 - bits)) % 32];
    out += group.padEnd(8, "=");
  }
  return out;
}
function qpEnc(text: string): string {
  return [...new TextEncoder().encode(text)].map((b) => (b >= 33 && b <= 126 && b !== 61 ? String.fromCharCode(b) : `=${b.toString(16).toUpperCase().padStart(2, "0")}`)).join("");
}
function qpDec(text: string): string {
  const cleaned = text.replace(/=\r?\n/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(cleaned.slice(i + 1, i + 3))) { bytes.push(parseInt(cleaned.slice(i + 1, i + 3), 16)); i += 2; }
    else bytes.push(...new TextEncoder().encode(cleaned[i]));
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}
const B58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58enc(text: string): string {
  const bytes = [...new TextEncoder().encode(text)];
  if (bytes.length === 0) return "";
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const digits: number[] = [0];
  for (const b of bytes) {
    let carry = b;
    for (let i = 0; i < digits.length; i++) { const v = digits[i] * 256 + carry; digits[i] = v % 58; carry = Math.floor(v / 58); }
    while (carry > 0) { digits.push(carry % 58); carry = Math.floor(carry / 58); }
  }
  return "1".repeat(zeros) + (bytes.every((b) => b === 0) ? "" : digits.reverse().map((d) => B58_ALPHABET[d]).join(""));
}
function b58dec(text: string): string {
  const clean = text.trim();
  if (!clean) return "";
  let zeros = 0;
  while (zeros < clean.length && clean[zeros] === "1") zeros++;
  const bytes: number[] = [0];
  for (const c of clean) {
    const idx = B58_ALPHABET.indexOf(c);
    if (idx < 0) throw new Error("invalid base58");
    let carry = idx;
    for (let i = 0; i < bytes.length; i++) { const v = bytes[i] * 58 + carry; bytes[i] = v % 256; carry = Math.floor(v / 256); }
    while (carry > 0) { bytes.push(carry % 256); carry = Math.floor(carry / 256); }
  }
  const body = clean === "1".repeat(clean.length) ? [] : bytes.reverse();
  return new TextDecoder().decode(new Uint8Array([...Array<number>(zeros).fill(0), ...body]));
}
function b85enc(text: string): string {
  // Adobe Ascii85: 4 bytes -> 5 chars ('!'..'u'), an all-zero group becomes "z", a final short group emits len+1 chars.
  const bytes = [...new TextEncoder().encode(text)];
  let out = "";
  for (let i = 0; i < bytes.length; i += 4) {
    const chunk = bytes.slice(i, i + 4);
    if (chunk.length === 4 && chunk.every((b) => b === 0)) { out += "z"; continue; }
    const padded = [...chunk, 0, 0, 0].slice(0, 4);
    let value = 0;
    for (const b of padded) value = value * 256 + b;
    const chars: string[] = [];
    for (let j = 0; j < 5; j++) { chars.unshift(String.fromCharCode(33 + (value % 85))); value = Math.floor(value / 85); }
    out += chunk.length === 4 ? chars.join("") : chars.slice(0, chunk.length + 1).join("");
  }
  return out;
}
function b85dec(text: string): string {
  const clean = text.replace(/\s/g, "");
  const bytes: number[] = [];
  let i = 0;
  while (i < clean.length) {
    if (clean[i] === "z") { bytes.push(0, 0, 0, 0); i++; continue; }
    const group = clean.slice(i, i + 5);
    if (group.length === 1) throw new Error("invalid base85");
    const padded = (group + "uuuuu").slice(0, 5);
    let value = 0;
    for (const c of padded) {
      const d = c.charCodeAt(0) - 33;
      if (d < 0 || d > 84) throw new Error("invalid base85");
      value = value * 85 + d;
    }
    const full = [Math.floor(value / 16777216) % 256, Math.floor(value / 65536) % 256, Math.floor(value / 256) % 256, value % 256];
    bytes.push(...(group.length === 5 ? full : full.slice(0, group.length - 1)));
    i += group.length;
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}
function b32dec(text: string): string {
  const clean = text.toUpperCase().replace(/[^A-Z2-7]/g, "");
  const bytes: number[] = [];
  let buffer = 0, bits = 0;
  for (const c of clean) {
    buffer = (buffer << 5) | B32_ALPHABET.indexOf(c);
    bits += 5;
    if (bits >= 8) { bits -= 8; bytes.push((buffer >> bits) & 0xff); buffer &= (1 << bits) - 1; }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}
function hexEnc(text: string): string {
  return [...new TextEncoder().encode(text)].map((b) => b.toString(16).padStart(2, "0")).join(" ");
}
function hexDec(text: string): string {
  const hex = text.replace(/[^0-9a-fA-F]/g, "");
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return new TextDecoder().decode(bytes);
}
function octEnc(text: string): string {
  return [...new TextEncoder().encode(text)].map((b) => b.toString(8).padStart(3, "0")).join(" ");
}
function octDec(text: string): string {
  const groups = text.replace(/[^0-7]/g, "").match(/.{1,3}/g) ?? [];
  const bytes = Uint8Array.from(groups.filter((g) => g.length === 3).map((g) => parseInt(g, 8)));
  return new TextDecoder().decode(bytes);
}
function binEnc(text: string): string {
  return [...new TextEncoder().encode(text)].map((b) => b.toString(2).padStart(8, "0")).join(" ");
}
function binDec(text: string): string {
  const groups = text.replace(/[^01]/g, "").match(/.{1,8}/g) ?? [];
  const bytes = Uint8Array.from(groups.filter((g) => g.length === 8).map((g) => parseInt(g, 2)));
  return new TextDecoder().decode(bytes);
}
function morseEnc(text: string): string {
  return text.toUpperCase().split(" ").map((w) => w.split("").map((c) => MORSE[c] ?? c).join(" ")).join(" / ");
}
function morseDec(text: string): string {
  return text.split("/").map((w) => w.trim().split(/\s+/).map((s) => MORSE_REV[s] ?? "?").join("")).join(" ");
}
function a1z26Enc(text: string): string {
  return text.toUpperCase().split(" ").map((w) => w.split("").map((c) => (/[A-Z]/.test(c) ? String(c.charCodeAt(0) - 64) : c)).join(" ")).join(" / ");
}
function a1z26Dec(text: string): string {
  return text.split("/").map((w) => w.trim().split(/\s+/).filter(Boolean).map((s) => {
    const n = parseInt(s, 10);
    return n >= 1 && n <= 26 && String(n) === s ? String.fromCharCode(64 + n) : s;
  }).join("")).join(" ");
}
type CipherMode = "caesar" | "rot13" | "rot47" | "rot18" | "atbash" | "a1z26" | "reverse" | "lines" | "eachline" | "words" | "wordchars" | "sortlines" | "dedupelines" | "dedupechars" | "dedupewords" | "nowhitespace" | "collapsews" | "emptyline" | "trimlines" | "joinlines" | "numberlines" | "swapcase" | "width" | "vigenere" | "kana" | "base64" | "base64url" | "base32" | "base58" | "base85" | "url" | "hex" | "octal" | "binary" | "morse" | "xor" | "unicode" | "html" | "quoted";
interface CipherHist { at: number; mode: string; input: string; output: string; decode?: boolean }
export function CipherApp() {
  const [mode, setMode] = useLocal<CipherMode>("webos.cipher.mode", "caesar");
  const [input, setInput] = useLocal("webos.cipher.input", "Hello, Web OS!");
  const [shift, setShift] = useLocal("webos.cipher.shift", 3);
  const [key, setKey] = useLocal("webos.cipher.key", "KEY");
  const [decode, setDecode] = useState(false);
  const [copied, setCopied] = useState("");
  const [showAllFreq, setShowAllFreq] = useState(false);
  const [freqCopied, setFreqCopied] = useState("");
  const [freqSrc, setFreqSrc] = useState<"in" | "out">("in");
  const [freqDigits, setFreqDigits] = useState(false);
  const [hist, setHist] = useLocal<CipherHist[]>("webos.cipher.history.v1", []);
  const [cipherHistQuery, setCipherHistQuery] = useState("");
  const [cipherHistCopied, setCipherHistCopied] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const convert = (): string => {
    try {
      switch (mode) {
        case "caesar": return caesar(input, decode ? -shift : shift);
        case "rot13": return caesar(input, 13);
        case "rot47": return rot47(input);
        case "rot18": return rot18(input);
        case "atbash": return atbash(input);
        case "a1z26": return decode ? a1z26Dec(input) : a1z26Enc(input);
        case "reverse": return [...input].reverse().join("");
        case "lines": return reverseLines(input);
        case "eachline": return reverseEachLine(input);
        case "words": return reverseWords(input);
        case "wordchars": return reverseWordChars(input);
        case "sortlines": return sortLines(input, decode);
        case "dedupelines": return dedupeLines(input);
        case "dedupechars": return dedupeChars(input);
        case "dedupewords": return dedupeWords(input);
        case "nowhitespace": return removeWhitespace(input);
        case "collapsews": return collapseWhitespace(input);
        case "emptyline": return removeEmptyLines(input);
        case "trimlines": return trimLines(input);
        case "joinlines": return joinLines(input);
        case "numberlines": return decode ? unnumberLines(input) : numberLines(input);
        case "swapcase": return swapCase(input);
        case "width": return decode ? toHalfWidth(input) : toFullWidth(input);
        case "vigenere": return vigenere(input, key, decode);
        case "kana": return kanaCaesar(input, decode ? -shift : shift);
        case "base64": return decode ? b64dec(input) : b64enc(input);
        case "base64url": return decode ? b64urlDec(input) : b64urlEnc(input);
        case "base32": return decode ? b32dec(input) : b32enc(input);
        case "base58": return decode ? b58dec(input) : b58enc(input);
        case "base85": return decode ? b85dec(input) : b85enc(input);
        case "url": return decode ? decodeURIComponent(input) : encodeURIComponent(input);
        case "hex": return decode ? hexDec(input) : hexEnc(input);
        case "octal": return decode ? octDec(input) : octEnc(input);
        case "binary": return decode ? binDec(input) : binEnc(input);
        case "morse": return decode ? morseDec(input) : morseEnc(input);
        case "xor": return xorCipher(input, key);
        case "unicode": return decode ? uniDec(input) : uniEnc(input);
        case "html": return decode ? htmlDec(input) : htmlEnc(input);
        case "quoted": return decode ? qpDec(input) : qpEnc(input);
      }
    } catch {
      return t("（変換できませんでした。入力の形式を確認してください）");
    }
  };
  const output = convert();
  const countLines = (s: string) => (s ? s.split("\n").length : 0);
  const countWords = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
  const MODES: [CipherMode, string][] = [
    ["caesar", t("シーザー")], ["rot13", "ROT13"], ["rot47", "ROT47"], ["rot18", "ROT18"], ["atbash", t("アトバシュ")], ["a1z26", "A1Z26"], ["reverse", t("逆順")], ["lines", t("行の逆順")], ["eachline", t("行ごとに逆順")],
    ["words", t("単語の逆順")],
    ["wordchars", t("単語ごとに逆順")],
    ["sortlines", t("行ソート")],
    ["dedupelines", t("重複行を除く")],
    ["dedupechars", t("重複文字を除く")],
    ["dedupewords", t("重複単語を除く")],
    ["nowhitespace", t("空白を除く")],
    ["collapsews", t("空白をまとめる")],
    ["emptyline", t("空行を除く")],
    ["trimlines", t("行の空白を除く")],
    ["joinlines", t("行を結合")],
    ["numberlines", t("行番号を付ける")],
    ["vigenere", t("ヴィジュネル")], ["kana", t("かなシーザー")], ["swapcase", t("大文字⇄小文字")], ["width", t("全角⇄半角")], ["base64", "Base64"], ["base64url", "Base64URL"], ["base32", "Base32"], ["base58", "Base58"], ["url", t("URLエンコード")],
    ["hex", t("16進数")], ["octal", t("8進数")], ["binary", t("2進数")], ["morse", t("モールス")], ["xor", "XOR"], ["unicode", "Unicode"], ["html", "HTML"], ["quoted", "Quoted-Printable"], ["base85", "Base85"],
  ];
  const selfInverse = mode === "rot13" || mode === "rot47" || mode === "rot18" || mode === "atbash" || mode === "reverse" || mode === "lines" || mode === "eachline" || mode === "words" || mode === "wordchars" || mode === "swapcase" || mode === "xor";
  const freq = (() => {
    const counts = new Map<string, number>();
    const srcText = freqSrc === "out" ? output : input;
    for (const c of srcText.toUpperCase()) if (/[A-Z]/.test(c) || (freqDigits && /[0-9]/.test(c))) counts.set(c, (counts.get(c) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  })();
  const freqMax = freq.length ? freq[0][1] : 1;
  const freqTotal = freq.reduce((s, [, n]) => s + n, 0);
  const freqOtherText = (freqSrc === "out" ? input : output).toUpperCase();
  const freqOtherHas = /[A-Z]/.test(freqOtherText) || (freqDigits && /[0-9]/.test(freqOtherText));
  const TA = "min-h-24 w-full rounded bg-slate-100 dark:bg-slate-900 p-2 text-sm text-slate-100 outline-none ring-1 ring-slate-300 dark:ring-slate-700 focus:ring-sky-500";
  const download = () => {
    try {
      const url = URL.createObjectURL(new Blob([output], { type: "text/plain;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url; a.download = "cipher-output.txt"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch { /* download unavailable */ }
  };
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try { setInput((await f.text()).slice(0, 20000)); } catch { /* read failed */ }
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("暗号ツール")} />
      <div className="flex flex-wrap gap-2">
        {MODES.map(([m, label]) => (
          <button key={m} className={mode === m ? BTN : BTN2} onClick={() => setMode(m)}>{label}</button>
        ))}
        <label className="ml-2 flex items-center gap-1 text-sm"><Switch checked={decode} onChange={(v) => setDecode(v)} /> {t("復号する")}</label>
      </div>
      {(mode === "caesar" || mode === "kana") && <label className={LBL}>{t("ずらす数：")}{shift}<input type="range" min={1} max={25} value={shift} onChange={(e) => setShift(parseInt(e.target.value))} /></label>}
      {(mode === "vigenere" || mode === "xor") && <label className={LBL}>{t("鍵")}<input className={IN} value={key} onChange={(e) => setKey(e.target.value)} /></label>}
      {selfInverse && <p className="text-xs text-slate-500">{t("この方式は暗号化と復号が同じ操作です（「復号する」は無効）。")}</p>}
      <label className={LBL}>{t("入力")}（{input.length} {t("文字")} / {new TextEncoder().encode(input).length} {t("バイト")} / {countLines(input)} {t("行")} / {countWords(input)} {t("単語")}）
        <textarea className={TA} value={input} onChange={(e) => setInput(e.target.value)} /></label>
      <label className={LBL}>{t("出力")}（{output.length} {t("文字")} / {new TextEncoder().encode(output).length} {t("バイト")} / {countLines(output)} {t("行")} / {countWords(output)} {t("単語")}）
        <textarea className={TA} readOnly value={output} /></label>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN} onClick={async () => {
          try {
            await navigator.clipboard.writeText(output);
            setCopied(t("コピーしました"));
            setHist((h) => [{ at: Date.now(), mode, input: input.slice(0, 60), output: output.slice(0, 60), decode }, ...h].slice(0, 10));
          } catch { setCopied(t("コピーに失敗しました")); }
        }}>{<I18nText jp={"出力をコピー"} />}</button>
        <button className={BTN2} disabled={!input} onClick={() => {
          setHist((h) => [{ at: Date.now(), mode, input: input.slice(0, 60), output: output.slice(0, 60), decode }, ...h].slice(0, 10));
          setCopied(t("保存"));
        }}>{t("変換履歴")}に{t("保存")}</button>
        <button className={BTN2} disabled={!input} onClick={async () => {
          try { await navigator.clipboard.writeText(input); setCopied(t("コピーしました")); }
          catch { setCopied(t("コピーに失敗しました")); }
        }}>{t("📋 入力をコピー")}</button>
        <button className={BTN2} onClick={() => { setInput(output); setDecode((d) => !d); }}>{t("出力を入力へ（反転）")}</button>
        <button className={BTN2} onClick={download}>{t("ファイルに保存")}</button>
        <button className={BTN2} onClick={() => fileRef.current?.click()}>{t("ファイルから読み込む")}</button>
        <input ref={fileRef} type="file" accept=".txt,text/plain" className="hidden" onChange={(e) => void onFile(e)} />
        <button className={BTN2} onClick={() => setInput("")}>{t("入力を消す")}</button>
        {copied && <span className="text-sm text-emerald-300">{copied}</span>}
      </div>
      {mode === "caesar" && (
        <Section title={t("総当たり（全てのずらし数）")}>
          <div className="flex flex-col gap-1 text-sm">
            {Array.from({ length: 25 }, (_, i) => i + 1).map((s) => (
              <button key={s} className="flex gap-2 rounded bg-slate-100 dark:bg-slate-900 px-2 py-1 text-left hover:bg-slate-100 dark:bg-slate-800" onClick={() => { setShift(s); }}>
                <span className="w-8 shrink-0 font-mono text-slate-500">{s}</span>
                <span className="truncate">{caesar(input, decode ? -s : s)}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500">{t("行をクリックすると、そのずらし数を採用します。")}</p>
        </Section>
      )}
      {(freq.length > 0 || freqOtherHas) && (
        <Section title={freqSrc === "out" ? t("文字の出現頻度（出力・英字）") : t("文字の出現頻度（入力・英字）")}>
          <div className="flex flex-wrap items-center gap-2">
            <button className={freqSrc === "in" ? BTN : BTN2} onClick={() => setFreqSrc("in")}>{t("入力")}</button>
            <button className={freqSrc === "out" ? BTN : BTN2} onClick={() => setFreqSrc("out")}>{t("出力")}</button>
            <button className={freqDigits ? BTN : BTN2} onClick={() => setFreqDigits((v) => !v)} title="0-9">0-9</button>
            {freqTotal > 0 && <span className={CHIP}>{t("合計")} {freqTotal} {t("文字")}</span>}
            {freq.length > 0 && <button className={BTN2} onClick={async () => {
              const text = freq.map(([c, n]) => `${c}: ${n}（${freqTotal > 0 ? Math.round((n / freqTotal) * 1000) / 10 : 0}%）`).join("\n");
              try { await navigator.clipboard.writeText(text); setFreqCopied(t("コピーしました")); }
              catch { setFreqCopied(t("コピーに失敗しました")); }
            }}>{t("リストをコピー")}</button>}
            {freqCopied && <span className="text-sm text-emerald-300">{freqCopied}</span>}
          </div>
          <div className="flex flex-col gap-1">
            {freq.slice(0, showAllFreq ? freq.length : 8).map(([c, n]) => (
              <div key={c} className="flex items-center gap-2 text-xs">
                <span className="w-4 font-mono">{c}</span>
                <div className="h-3 rounded bg-sky-600" style={{ width: `${Math.max(4, (n / freqMax) * 160)}px` }} />
                <span className="text-slate-500 dark:text-slate-400">{n}（{freqTotal > 0 ? Math.round((n / freqTotal) * 1000) / 10 : 0}%）</span>
              </div>
            ))}
          </div>
          {freq.length > 8 && <button className={BTN2} onClick={() => setShowAllFreq((v) => !v)}>{showAllFreq ? t("表示を戻す") : t("全件表示")}（{freq.length}）</button>}
        </Section>
      )}
      {hist.length > 0 && (
        <Section title={t("変換履歴")}>
          {(() => { const q = cipherHistQuery.trim().toLowerCase(); const filtered = hist.map((h, idx) => ({ h, idx })).filter(({ h }) => !q || h.mode.toLowerCase().includes(q) || h.input.toLowerCase().includes(q) || h.output.toLowerCase().includes(q)); return (<>
          <div className="flex flex-wrap items-center gap-2">
            <input className={`${IN} min-w-28 flex-1`} value={cipherHistQuery} onChange={(e) => setCipherHistQuery(e.target.value)} placeholder={t("日付・内容で検索")} aria-label={t("日付・内容で検索")} />
            {cipherHistQuery && <button className={BTN2} onClick={() => setCipherHistQuery("")}>{t("入力を消す")}</button>}
            <span className={CHIP}>{t("表示中")} {filtered.length}／{hist.length}</span>
          </div>
          {filtered.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("条件に合うログがありません。")}</p>}
          <div className="flex flex-col gap-1 text-sm">
            {filtered.map(({ h, idx }) => (
              <div key={idx} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-900 px-2 py-1 hover:bg-slate-100 dark:bg-slate-800">
                <button className="flex flex-1 justify-between gap-2 text-left" onClick={() => { setInput(h.input); setMode(h.mode as CipherMode); setDecode(h.decode ?? false); }}>
                  <span className="truncate">{h.mode}{h.decode ? `（${t("復号する")}）` : ""}: {h.input}</span>
                  <span className="shrink-0 text-slate-500">{new Date(h.at).toLocaleDateString()}</span>
                </button>
                <button className="shrink-0 text-rose-400" aria-label={t("{name}を削除", { name: h.input })} onClick={() => setHist((p) => p.filter((_, j) => j !== idx))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button className={BTN2} disabled={filtered.length === 0} onClick={async () => {
              const text = filtered.map(({ h }) => `${new Date(h.at).toLocaleDateString()} ${h.mode}${h.decode ? `（${t("復号する")}）` : ""}: ${h.input} → ${h.output}`).join("\n");
              try { await navigator.clipboard.writeText(text); setCipherHistCopied(t("コピーしました")); }
              catch { setCipherHistCopied(t("コピーに失敗しました")); }
            }}>{t("表示中")} {t("リストをコピー")}（{filtered.length}）</button>
            <button className={BTN2} disabled={filtered.length === 0} onClick={() => { const drop = new Set(filtered.map(({ idx }) => idx)); setHist((p) => p.filter((_, j) => !drop.has(j))); }}>{`${t("表示中")}を消す`}（{filtered.length}）</button>
            {cipherHistCopied && <span className="text-sm text-emerald-300">{cipherHistCopied}</span>}
          </div>
          </>); })()}
          <button className={BTN2} onClick={() => setHist([])}>{t("履歴を消す")}</button>
        </Section>
      )}
      <p className="text-xs text-slate-500">{t("古典暗号の学習・パズル用です。Base64 などは日本語（UTF-8）にも対応します。")}</p>
    </div>
  );
}
