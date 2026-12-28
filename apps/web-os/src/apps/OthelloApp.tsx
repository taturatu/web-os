import { useEffect, useMemo, useRef, useState } from "react";
import { StatsLine, beep, useGameStats, useLocal } from "./packs/shared";

import { t as tr } from "../lib/i18n";
import "./i18n/OthelloApp";
import { I18nText } from "../components/I18nText";
import {
  buildRoomSnapshotUrl,
  buildRoomUrl,
  getRoomCode,
  randomRoomCode,
  setRoomCode,
  takeRoomSnapshotFromHash,
  useRoomChannel,
} from "../lib/roomSync";
import { markShareIssued } from "../lib/shareRewards";
// 0 empty, 1 black, 2 white
type Cell = 0 | 1 | 2;
const DIRS = [-9, -8, -7, -1, 1, 7, 8, 9];

/**
 * Othello (1.3): 3 CPU levels (incl. 1-ply lookahead), flip-count preview,
 * hint, undo (2 plies), side choice, move list, balance bar, sound,
 * stone-difference result, explicit pass reasons.
 */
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

function placeOn(board: Cell[], idx: number, player: Cell): Cell[] {
  const next = [...board];
  next[idx] = player;
  for (const f of flipsFor(board, idx, player)) next[f] = player;
  return next;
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

function evalMove(board: Cell[], m: number, player: Cell): number {
  return WEIGHTS[m] + flipsFor(board, m, player).length * 2;
}

function cpuPick(board: Cell[], level: string): number {
  const moves = legalMoves(board, 2);
  let best = moves[0];
  let bestScore = -Infinity;
  for (const m of moves) {
    let score: number;
    if (level === "easy") {
      score = flipsFor(board, m, 2).length + Math.random() * 30;
    } else if (level === "hard") {
      // 1-ply lookahead: subtract the opponent's best reply value
      const next = placeOn(board, m, 2);
      const replies = legalMoves(next, 1);
      const oppBest = replies.length ? Math.max(...replies.map((r) => evalMove(next, r, 1))) : -30;
      score = evalMove(board, m, 2) - oppBest * 0.9 + Math.random() * 1.5;
    } else {
      score = evalMove(board, m, 2) + Math.random() * 2;
    }
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

function bestMoveFor(board: Cell[], player: Cell): number {
  const moves = legalMoves(board, player);
  let best = moves[0];
  let bestScore = -Infinity;
  for (const m of moves) {
    const next = placeOn(board, m, player);
    const replies = legalMoves(next, player === 1 ? 2 : 1);
    const oppBest = replies.length ? Math.max(...replies.map((r) => evalMove(next, r, player === 1 ? 2 : 1))) : -30;
    const score = evalMove(board, m, player) - oppBest * 0.9;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

function posName(i: number): string {
  return `${"abcdefgh"[i % 8]}${Math.floor(i / 8) + 1}`;
}

interface Snapshot {
  board: Cell[];
  turn: Cell;
  log: string[];
  lastIdx: number | null;
}

const CPU_LEVELS = [
  { id: "easy", label: tr("よわい") },
  { id: "normal", label: tr("ふつう") },
  { id: "hard", label: tr("つよい") },
] as const;

interface RoomMsg {
  type: "move" | "reset" | "state" | "sync";
  idx?: number;
  player?: Cell;
  board?: Cell[];
  turn?: Cell;
  log?: string[];
  lastIdx?: number | null;
}

export default function OthelloApp() {
  const [cpuLevel, setCpuLevel] = useLocal<string>("webos.othello.cpu.v1", "normal");
  const [sound, setSound] = useLocal<boolean>("webos.othello.sound.v1", true);
  const [playerColor, setPlayerColor] = useState<Cell>(1);
  const [room, setRoom] = useState<string | null>(() => getRoomCode());
  const [roomCopied, setRoomCopied] = useState(false);
  const cpuColor: Cell = playerColor === 1 ? 2 : 1;
  const [board, setBoard] = useState<Cell[]>(initialBoard);
  const [turn, setTurn] = useState<Cell>(1);
  const [message, setMessage] = useState(tr("あなたの番（黒）"));
  const [log, setLog] = useState<string[]>([]);
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hintIdx, setHintIdx] = useState<number | null>(null);
  const [lastIdx, setLastIdx] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const myMoves = useMemo(() => (turn === playerColor ? legalMoves(board, playerColor) : []), [board, turn, playerColor]);
  const black = board.filter((c) => c === 1).length;
  const white = board.filter((c) => c === 2).length;
  const finished = legalMoves(board, 1).length === 0 && legalMoves(board, 2).length === 0;
  const playerStones = playerColor === 1 ? black : white;
  const cpuStones = playerColor === 1 ? white : black;
  const diff = Math.abs(black - white);
  const { stats, recordResult } = useGameStats("othello");
  const recordedRef = useRef(false);
  useEffect(() => {
    if (finished && !recordedRef.current) {
      recordedRef.current = true;
      recordResult(playerStones > cpuStones ? "win" : playerStones < cpuStones ? "lose" : "draw");
      if (sound) beep(playerStones >= cpuStones ? 880 : 180, 0.25, "triangle", 0.12);
    }
    if (!finished) recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  const yourTurnMsg = () => (playerColor === 1 ? tr("あなたの番（黒）") : tr("あなたの番（白）"));

  // ---- Realtime room battle (2026-12-28) ---------------------------
  // Same-browser tabs talk over BroadcastChannel; another device can
  // carry the board across through the shared room URL's #rstate=
  // snapshot (lib/roomSync). In room mode the opponent is the other
  // player, so the CPU effect below is skipped.
  const boardRef = useRef(board);
  boardRef.current = board;
  const turnRef = useRef(turn);
  turnRef.current = turn;
  const logRef = useRef(log);
  logRef.current = log;
  const lastIdxRef = useRef(lastIdx);
  lastIdxRef.current = lastIdx;
  const sendRef = useRef<(msg: RoomMsg) => void>(() => {});
  const roomRef = useRef<string | null>(room);
  roomRef.current = room;

  const { send, peers } = useRoomChannel<RoomMsg>(room, (msg) => {
    if (!room || !msg || typeof msg !== "object") return;
    if (msg.type === "sync") {
      sendRef.current({
        type: "state",
        board: boardRef.current,
        turn: turnRef.current,
        log: logRef.current,
        lastIdx: lastIdxRef.current,
      });
      return;
    }
    if (msg.type === "reset") {
      setBoard(initialBoard());
      setTurn(1);
      setLog([]);
      setHistory([]);
      setLastIdx(null);
      setHintIdx(null);
      setHoverIdx(null);
      setMessage(playerColor === 1 ? tr("あなたの番（黒）") : tr("相手の番…"));
      return;
    }
    if (msg.type === "state") {
      if (Array.isArray(msg.board) && msg.board.length === 64) {
        setBoard(msg.board as Cell[]);
        setTurn(msg.turn === 2 ? 2 : 1);
        setLog(Array.isArray(msg.log) ? msg.log : []);
        setLastIdx(typeof msg.lastIdx === "number" ? msg.lastIdx : null);
        setHistory([]);
      }
      return;
    }
    if (msg.type === "move" && typeof msg.idx === "number" && (msg.player === 1 || msg.player === 2)) {
      const prev = boardRef.current;
      if (prev[msg.idx] !== 0 || flipsFor(prev, msg.idx, msg.player).length === 0) return;
      const next = placeOn(prev, msg.idx, msg.player);
      setBoard(next);
      setLastIdx(msg.idx);
      setLog((l) => [...l, `${msg.player === 1 ? "⚫" : "⚪"} ${posName(msg.idx!)}`]);
      setHintIdx(null);
      if (sound) beep(420, 0.06, "sine", 0.07);
      const opp: Cell = msg.player === 1 ? 2 : 1;
      if (!legalMoves(next, playerColor).length && legalMoves(next, opp).length) {
        setMessage(tr("パス: あなたは置けるマスがありません。相手の番"));
        setTurn(opp);
      } else {
        setMessage(playerColor === 1 ? tr("あなたの番（黒）") : tr("あなたの番（白）"));
        setTurn(playerColor);
      }
    }
  });
  sendRef.current = send;

  // Cross-device snapshot: opened via a shared room URL carrying
  // #rstate=... → restore the board once on mount.
  useEffect(() => {
    const snap = takeRoomSnapshotFromHash<{ board?: Cell[]; turn?: Cell; log?: string[]; lastIdx?: number | null }>();
    if (snap && Array.isArray(snap.board) && snap.board.length === 64) {
      setBoard(snap.board as Cell[]);
      setTurn(snap.turn === 2 ? 2 : 1);
      setLog(Array.isArray(snap.log) ? snap.log : []);
      setLastIdx(typeof snap.lastIdx === "number" ? snap.lastIdx : null);
    }
    // Joined through a ?room=... URL: ask any peer for its current board.
    if (roomRef.current) {
      window.setTimeout(() => sendRef.current({ type: "sync" }), 650);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enterRoom = () => {
    const code = room ?? randomRoomCode("oth");
    setRoom(code);
    setRoomCode(code);
    setPlayerColor(1);
    setBoard(initialBoard());
    setTurn(1);
    setLog([]);
    setHistory([]);
    setLastIdx(null);
    setHintIdx(null);
    setHoverIdx(null);
    setMessage(tr("あなたの番（黒）"));
    setRoomCopied(false);
    window.setTimeout(() => sendRef.current({ type: "sync" }), 450);
  };

  const leaveRoom = () => {
    setRoom(null);
    setRoomCode(null);
    setPlayerColor(1);
    restart(1, false);
  };

  const copyRoomLink = () => {
    if (!room) return;
    const snap = buildRoomSnapshotUrl(room, {
      board,
      turn,
      log,
      lastIdx,
    });
    const url = snap ?? buildRoomUrl(room);
    markShareIssued();
    void navigator.clipboard?.writeText(url).then(() => {
      setRoomCopied(true);
      window.setTimeout(() => setRoomCopied(false), 1800);
    }).catch(() => {});
  };

  useEffect(() => {
    if (turn !== cpuColor || finished) return;
    if (room) return;
    const id = setTimeout(() => {
      const moves = legalMoves(board, cpuColor);
      if (!moves.length) {
        setLog((l) => [...l, tr("CPUパス")]);
        setMessage(tr("パス: CPUは置けるマスがありません。あなたの番"));
        setTurn(playerColor);
        return;
      }
      // CPU side uses fixed color 2 weights internally only when cpu is white;
      // for cpu=black we mirror by evaluating with player=2 on a swapped board.
      let pick: number;
      if (cpuColor === 2) {
        pick = cpuPick(board, cpuLevel);
      } else {
        const swapped = board.map((c) => (c === 1 ? 2 : c === 2 ? 1 : 0)) as Cell[];
        pick = cpuPick(swapped, cpuLevel);
      }
      const next = placeOn(board, pick, cpuColor);
      setBoard(next);
      setLastIdx(pick);
      setLog((l) => [...l, `${cpuColor === 1 ? "⚫" : "⚪"} ${posName(pick)}`]);
      setHintIdx(null);
      if (sound) beep(420, 0.06, "sine", 0.07);
      if (!legalMoves(next, playerColor).length && legalMoves(next, cpuColor).length) {
        setMessage(tr("パス: あなたは置けるマスがありません。CPUの番"));
        setTurn(cpuColor);
      } else {
        setMessage(yourTurnMsg());
        setTurn(playerColor);
      }
    }, 550);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, board]);

  const click = (i: number) => {
    if (turn !== playerColor || finished || !myMoves.includes(i)) return;
    setHistory((h) => [...h.slice(-40), { board, turn, log, lastIdx }]);
    const next = placeOn(board, i, playerColor);
    setBoard(next);
    setLastIdx(i);
    setLog((l) => [...l, `${playerColor === 1 ? "⚫" : "⚪"} ${posName(i)}`]);
    setHintIdx(null);
    setHoverIdx(null);
    if (sound) beep(560, 0.06, "sine", 0.08);
    if (room) send({ type: "move", idx: i, player: playerColor });
    if (!legalMoves(next, cpuColor).length && legalMoves(next, playerColor).length) {
      setMessage(room ? tr("パス: 相手は置けるマスがありません。続けてあなたの番") : tr("パス: CPUは置けるマスがありません。続けてあなたの番"));
      setTurn(playerColor);
    } else if (!legalMoves(next, cpuColor).length && !legalMoves(next, playerColor).length) {
      setTurn(cpuColor);
    } else {
      setMessage(room ? tr("相手の番…") : tr("CPUの番…"));
      setTurn(cpuColor);
    }
  };

  const undo = () => {
    // 待った: revert to the last snapshot where it was the player's turn
    // (each player move pushes one snapshot, so one pop undoes a full round)
    if (room) return;
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setBoard(prev.board);
    setTurn(prev.turn);
    setLog(prev.log);
    setLastIdx(prev.lastIdx);
    setHintIdx(null);
    setMessage(yourTurnMsg());
    if (sound) beep(440, 0.06, "sine", 0.07);
  };

  const showHint = () => {
    if (room) return;
    if (turn !== playerColor || finished || !myMoves.length) return;
    const m = bestMoveFor(board, playerColor);
    setHintIdx(m);
    if (sound) beep(980, 0.1, "sine", 0.09);
  };

  const restart = (color: Cell = playerColor, broadcast = true) => {
    setBoard(initialBoard());
    setTurn(1);
    setLog([]);
    setHistory([]);
    setHintIdx(null);
    setHoverIdx(null);
    setLastIdx(null);
    setCopied(false);
    recordedRef.current = false;
    if (room && broadcast) send({ type: "reset" });
    setMessage(color === 1 ? tr("あなたの番（黒）") : room ? tr("相手の番…") : tr("CPUの番…"));
  };

  const copyLog = () => {
    if (!log.length) return;
    const text = `${tr("オセロ")} ${black}-${white}\n${log.join(" ")}`;
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }).catch(() => {});
  };

  const hoverFlips = hoverIdx !== null && myMoves.includes(hoverIdx) ? flipsFor(board, hoverIdx, playerColor).length : 0;
  const empties = 64 - black - white;
  const total = black + white;
  const blackPct = total ? Math.round((black / total) * 100) : 50;

  return (
    <div className="flex h-full flex-col items-center overflow-y-auto bg-slate-900 p-4 text-slate-100">
      {/* Header */}
      <div className="mb-2 flex w-full max-w-sm items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-lg ring-1 ring-emerald-400/40">⚫</span>
        <h1 className="text-base font-bold">{tr("オセロ")}</h1>
        <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium ${finished ? "bg-violet-600" : turn === playerColor ? "bg-emerald-600" : "bg-white/10"}`}>
          {finished ? tr("終局") : turn === playerColor ? tr("あなたの番") : room ? tr("相手の番…") : tr("CPUの番…")}
        </span>
      </div>
      {/* Score chips */}
      <div className="mb-2 grid w-full max-w-sm grid-cols-3 gap-1.5 text-center text-xs">
        <div className="rounded-lg bg-white/5 px-1 py-1.5 ring-1 ring-white/10">{<I18nText jp={"黒"} />}<div className="font-mono text-sm font-bold">{black}{playerColor === 1 ? ` (${tr("あなた")})` : ""}</div></div>
        <div className="rounded-lg bg-white/5 px-1 py-1.5 ring-1 ring-white/10">{<I18nText jp={"白"} />}<div className="font-mono text-sm font-bold">{white}{playerColor === 2 ? ` (${tr("あなた")})` : ""}</div></div>
        <div className="rounded-lg bg-white/5 px-1 py-1.5 ring-1 ring-white/10">{tr("石差")}<div className="font-mono text-sm font-bold">{diff}</div></div>
      </div>
      {/* Balance bar */}
      <div className="mb-2 flex h-2.5 w-full max-w-sm overflow-hidden rounded-full ring-1 ring-white/15">
        <div className="bg-neutral-900 transition-all" style={{ width: `${blackPct}%` }} />
        <div className="flex-1 bg-neutral-100 transition-all" />
      </div>
      <p className="mb-2 w-full max-w-sm text-right text-[11px] text-slate-400">
        {tr("残り {count} マス", { count: empties })}
        {lastIdx !== null ? ` ・ ${tr("最終手")} ${posName(lastIdx)}` : ""}
        {myMoves.length ? ` ・ ${tr("置けるマス {count}", { count: myMoves.length })}` : ""}
      </p>
      {/* Control bar */}
      <div className="mb-2 flex w-full max-w-sm flex-wrap items-center gap-1.5">
        {!room && (
          <div className="flex overflow-hidden rounded-lg ring-1 ring-white/15">
            {CPU_LEVELS.map((lv) => (
              <button key={lv.id} className={`px-2 py-1.5 text-xs ${lv.id === cpuLevel ? "bg-sky-600 font-bold" : "bg-white/5 hover:bg-white/10"}`} onClick={() => setCpuLevel(lv.id)}>
                {tr(lv.label)}
              </button>
            ))}
          </div>
        )}
        <div className="flex overflow-hidden rounded-lg ring-1 ring-white/15">
          <button className={`px-2 py-1.5 text-xs ${playerColor === 1 ? "bg-sky-600 font-bold" : "bg-white/5"}`} onClick={() => { setPlayerColor(1); if (!room) restart(1); else { setMessage(tr("あなたの番（黒）")); window.setTimeout(() => sendRef.current({ type: "sync" }), 250); } }}>{tr("先手（黒）")}</button>
          <button className={`px-2 py-1.5 text-xs ${playerColor === 2 ? "bg-sky-600 font-bold" : "bg-white/5"}`} onClick={() => { setPlayerColor(2); if (!room) restart(2); else { setMessage(tr("相手の番…")); window.setTimeout(() => sendRef.current({ type: "sync" }), 250); } }}>{tr("後手（白）")}</button>
        </div>
        <button className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs hover:bg-white/20" onClick={showHint} disabled={!!room || turn !== playerColor || finished}>{tr("ヒント")}</button>
        <button className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs hover:bg-white/20" onClick={undo} disabled={!!room || !history.length || finished}>{tr("待った")}</button>
        <button className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs hover:bg-white/20" onClick={() => setSound(!sound)}>{tr("効果音")}: {sound ? tr("オン") : tr("オフ")}</button>
        <button className="ml-auto rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium hover:bg-sky-500" onClick={() => restart()}>
          {tr("リスタート")}
        </button>
      </div>
      {/* Room battle bar (2026-12-28): same-browser tabs sync live;
          other devices import the board through the shared room URL. */}
      <div className="mb-2 flex w-full max-w-sm flex-wrap items-center gap-1.5 rounded-xl bg-white/5 px-2.5 py-2 text-xs ring-1 ring-white/10">
        {!room ? (
          <>
            <span className="text-slate-300">{tr("対人戦（ルーム対戦）")}</span>
            <button className="ml-auto rounded-lg bg-violet-600 px-3 py-1.5 font-semibold text-white hover:bg-violet-500" onClick={enterRoom}>
              {tr("ルームを作成して対戦")}</button>
          </>
        ) : (
          <>
            <span className="text-slate-300">{tr("ルーム")}:</span>
            <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[11px]">{room}</span>
            <span className="text-slate-400">{tr("接続")}: {peers > 0 ? tr("{n}人", { n: peers + 1 }) : tr("1人（相手の参加待ち）")}</span>
            <button className="ml-auto rounded-lg bg-white/10 px-2.5 py-1.5 hover:bg-white/20" onClick={copyRoomLink}>
              {roomCopied ? tr("コピーしました") : tr("共有リンクをコピー")}</button>
            <button className="rounded-lg bg-white/10 px-2.5 py-1.5 hover:bg-white/20" onClick={() => send({ type: "sync" })}>
              {tr("同期")}</button>
            <button className="rounded-lg bg-white/10 px-2.5 py-1.5 hover:bg-white/20" onClick={leaveRoom}>
              {tr("退出")}</button>
          </>
        )}
      </div>
      <p className="mb-1 min-h-5 text-sm text-slate-300">
        {finished
          ? <I18nText jp={"終局 — {result}"} params={{ result: black > white ? tr("黒の勝ち！") : black < white ? tr("白の勝ち！") : tr("引き分け") }} />
          : hoverFlips > 0
            ? tr("{pos} に置くと {count} 枚反転", { pos: posName(hoverIdx!), count: hoverFlips })
            : hintIdx !== null
              ? tr("推奨手は {pos}（{count}枚反転）", { pos: posName(hintIdx), count: flipsFor(board, hintIdx, playerColor).length })
              : message}
      </p>
      {finished && (
        <p className="mb-2 text-sm font-bold text-amber-300">
          {tr("最終結果: 黒 {black} - 白 {white}（差 {diff}）", { black, white, diff })}
          {" — "}
          {playerStones > cpuStones ? tr("あなたの勝ち！") : playerStones < cpuStones ? (room ? tr("相手の勝ち") : tr("CPUの勝ち")) : tr("引き分け")}
        </p>
      )}
      {/* Board container */}
      <div className="grid w-full max-w-sm grid-cols-8 gap-1 rounded-2xl bg-emerald-900 p-2 ring-1 ring-emerald-400/30">
        {board.map((c, i) => {
          const isLegal = c === 0 && myMoves.includes(i) && turn === playerColor;
          const flipCount = isLegal ? flipsFor(board, i, playerColor).length : 0;
          return (
          <button
            key={i}
            aria-label={isLegal ? `${posName(i)}: ${flipCount}` : posName(i)}
            className={`relative flex aspect-square items-center justify-center rounded ${isLegal ? "bg-emerald-700 hover:bg-emerald-600" : "bg-emerald-800"} ${i === hintIdx ? "ring-2 ring-cyan-300 animate-pulse" : ""} ${i === lastIdx ? "ring-2 ring-amber-300" : ""}`}
            onClick={() => click(i)}
            onMouseEnter={() => setHoverIdx(i)}
            onMouseLeave={() => setHoverIdx(null)}
          >
            {c === 1 && <span className={`block h-[78%] w-[78%] rounded-full bg-neutral-900 shadow ${i === lastIdx ? "ring-2 ring-amber-300" : ""}`} />}
            {c === 2 && <span className={`block h-[78%] w-[78%] rounded-full bg-neutral-50 shadow ${i === lastIdx ? "ring-2 ring-amber-300" : ""}`} />}
            {isLegal && (
              <span className={`flex items-center justify-center rounded-full font-mono font-bold text-emerald-950 ${i === hoverIdx ? "h-6 w-6 bg-cyan-300 text-xs" : "h-5 w-5 bg-white/40 text-[11px]"}`}>
                {flipCount}
              </span>
            )}
            {i === lastIdx && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-amber-300" />}
          </button>
          );
        })}
      </div>
      {/* Move list */}
      <div className="mt-3 w-full max-w-sm rounded-xl bg-white/5 px-3 py-2 ring-1 ring-white/10">
        <div className="flex items-center gap-2">
          <p className="text-xs font-bold text-slate-300">{tr("棋譜")}</p>
          <button className="ml-auto rounded bg-white/10 px-2 py-0.5 text-[11px] hover:bg-white/20 disabled:opacity-40" onClick={copyLog} disabled={!log.length}>
            {copied ? tr("コピーしました") : tr("棋譜コピー")}
          </button>
        </div>
        <p className="mt-0.5 max-h-16 overflow-y-auto text-xs leading-relaxed text-slate-400">
          {log.length ? log.join("、") : tr("まだ手がありません")}
        </p>
      </div>
      <div className="mt-3">
        <StatsLine stats={stats} />
      </div>
    </div>
  );
}
