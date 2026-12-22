import { useEffect, useRef, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import type { ReactNode } from "react";
import { AppHeader, BTN, BTN2, CARD as KIT_CARD, H, IN, LBL, ROOT, SECT as KIT_SECT, SEL, StatsLine, Switch, Tabs, beep, useGameStats, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-newgame1";
import { I18nText } from "../../components/I18nText";

/* 新規ゲームパック1（2026-11-30）：ゲーム20本。
   B17 改修（2026-12-01）：デザイン刷新（アプリ別アクセント色ヘッダー／KPIカード／セクション構成）＋
   全本に効果音の切替・プレイ履歴（統計つき）・履歴CSV書き出しの共通基盤と、本ごとに7〜9個の
   遊びの機能を追加。既存の保存キー（webos.scores.v1＝shared の統合スコア、webos.aquarium.fish.v1、
   webos.roomdeco.cells.v1）は形式不変で維持し、追加分は新規キー webos.newgame1.* のみ。
   日付は全てローカル日付で処理する。 */

/* D17: local CARD/SECT now alias the shared WebUI kit (light/dark). */
const CARD = KIT_CARD;
const SECT = KIT_SECT;

/* アプリ別アクセント色（ヘッダーのアイコンチップ） */
const ACC: Record<string, string> = {
  tetris: "bg-cyan-500/20 ring-cyan-400/40",
  runner: "bg-sky-500/20 ring-sky-400/40",
  maze: "bg-emerald-500/20 ring-emerald-400/40",
  sugoroku: "bg-amber-500/20 ring-amber-400/40",
  sevens: "bg-rose-500/20 ring-rose-400/40",
  chess: "bg-slate-400/20 ring-slate-300/40",
  checkers: "bg-red-500/20 ring-red-400/40",
  mancala: "bg-orange-500/20 ring-orange-400/40",
  dominosim: "bg-yellow-500/20 ring-yellow-400/40",
  aquarium: "bg-teal-500/20 ring-teal-400/40",
  roomdeco: "bg-amber-500/20 ring-amber-400/40",
  fireworks: "bg-violet-500/20 ring-violet-400/40",
  kaleidoscope: "bg-fuchsia-500/20 ring-fuchsia-400/40",
  tapnumber: "bg-blue-500/20 ring-blue-400/40",
  mathdash: "bg-indigo-500/20 ring-indigo-400/40",
  wordchain: "bg-lime-500/20 ring-lime-400/40",
  quizbattle: "bg-red-500/20 ring-red-400/40",
  ballbounce: "bg-sky-500/20 ring-sky-400/40",
  kanjisearch: "bg-orange-500/20 ring-orange-400/40",
  colorcatch: "bg-pink-500/20 ring-pink-400/40",
};

/* D17: header is the kit AppHeader — no emoji icon tile (id/icon kept
   in the signature so existing call sites stay untouched). */
function Head({ title, right }: { id: string; icon: string; title: string; right?: ReactNode }) {
  return <AppHeader title={title} actions={right} />;
}
function Kpi({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-[4.5rem] flex-1 rounded-xl bg-white px-2 py-1.5 text-center shadow-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-700">
      <div className="text-[10px] leading-tight text-slate-500 dark:text-slate-400">{k}</div>
      <div className="font-mono text-sm font-semibold leading-tight tabular-nums">{v}</div>
    </div>
  );
}
const dstr = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dtsShort = (ts: number): string => {
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const dtsFull = (ts: number): string => {
  const d = new Date(ts);
  return `${dstr(d)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
function saveTextFile(name: string, text: string) {
  try {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch { /* download unavailable */ }
}
const csvCell = (s: string): string => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const toCsv = (rows: string[][]): string => rows.map((r) => r.map(csvCell).join(",")).join("\n");

/* 効果音（パック共通設定） */
function useSound(): [boolean, (v: boolean) => void] {
  return useLocal("webos.newgame1.sound.v1", true);
}
function SoundBtn() {
  const [on, setOn] = useSound();
  return (
    <button className={BTN2} onClick={() => setOn(!on)} title={t("効果音")}>
      {on ? <LucideGlyph name="volume-2" size={16} /> : <LucideGlyph name="volume-x" size={16} />}
    </button>
  );
}

/* プレイ履歴（全ゲーム共通）：日時・結果ラベル・スコアを端末に記録する */
interface GLog { at: number; label: string; score: number | null }
function useGameLog(appId: string) {
  const [log, setLog] = useLocal<GLog[]>(`webos.newgame1.${appId}.log.v1`, []);
  const addLog = (label: string, score: number | null = null) =>
    setLog((prev) => [{ at: Date.now(), label, score }, ...prev].slice(0, 50));
  const clearLog = () => setLog([]);
  return { log, addLog, clearLog };
}
function LogPanel({ appId, log, clearLog }: { appId: string; log: GLog[]; clearLog: () => void }) {
  const [confirm, setConfirm] = useState(false);
  if (!log.length) return null;
  const scores = log.filter((e) => e.score !== null).map((e) => e.score as number);
  const avg = scores.length ? Math.round((scores.reduce((s, v) => s + v, 0) / scores.length) * 10) / 10 : null;
  const exportCsv = () =>
    saveTextFile(`${appId}-log.csv`, toCsv([
      [t("日時"), t("結果"), t("スコア")],
      ...log.map((e) => [dtsFull(e.at), e.label, e.score === null ? "" : String(e.score)]),
    ]));
  return (
    <div className={CARD}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold"><LucideGlyph name="folder-open" size={14} /> {t("プレイ履歴")}</span>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {t("回数")} {log.length}
          {avg !== null && <>　{t("平均スコア")} {avg}</>}
        </span>
        <span className="ml-auto flex gap-2">
          <button className={BTN2} onClick={exportCsv}>{t("CSV書き出し")}</button>
          <button
            className={BTN2}
            onClick={() => {
              if (confirm) { clearLog(); setConfirm(false); }
              else { setConfirm(true); setTimeout(() => setConfirm(false), 3000); }
            }}
          >
            {confirm ? t("本当に消す？") : t("履歴を消す")}
          </button>
        </span>
      </div>
      <div className="flex flex-col gap-1">
        {log.slice(0, 8).map((e, i) => (
          <div key={i} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="text-slate-500">{dtsShort(e.at)}</span>
            <span className="flex-1">{t(e.label)}</span>
            {e.score !== null && <span className="font-mono">{e.score}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
const rankOf = (v: number, s: number, a: number, b: number): string => (v >= s ? "S" : v >= a ? "A" : v >= b ? "B" : "C");
/* ---------------- 1. テトリス風 ---------------- */
const TT_W = 10;
const TT_H = 20;
const TT_SHAPES: number[][][] = [
  [[1, 1, 1, 1]],
  [[1, 1], [1, 1]],
  [[0, 1, 0], [1, 1, 1]],
  [[0, 1, 1], [1, 1, 0]],
  [[1, 1, 0], [0, 1, 1]],
  [[1, 0, 0], [1, 1, 1]],
  [[0, 0, 1], [1, 1, 1]],
];
const TT_COLORS = ["#22d3ee", "#facc15", "#c084fc", "#4ade80", "#f87171", "#60a5fa", "#fb923c"];
type Tet = {
  board: number[][]; shape: number[][]; type: number; x: number; y: number;
  score: number; lines: number; over: boolean; started: boolean; paused: boolean;
  next: number; hold: number | null; canHold: boolean;
  counts: number[]; combo: number; maxCombo: number; startedAt: number;
};
function ttEmpty(): number[][] {
  return Array.from({ length: TT_H }, () => Array(TT_W).fill(0));
}
function ttCollide(board: number[][], shape: number[][], x: number, y: number): boolean {
  for (let r = 0; r < shape.length; r++) for (let c = 0; c < shape[r].length; c++) {
    if (!shape[r][c]) continue;
    const nx = x + c, ny = y + r;
    if (nx < 0 || nx >= TT_W || ny >= TT_H) return true;
    if (ny >= 0 && board[ny][nx]) return true;
  }
  return false;
}
function ttSetCurrent(g: Tet, type: number): void {
  g.type = type;
  g.shape = TT_SHAPES[type].map((r) => [...r]);
  g.x = Math.floor((TT_W - g.shape[0].length) / 2);
  g.y = 0;
  if (ttCollide(g.board, g.shape, g.x, g.y)) g.over = true;
}
function ttSpawn(g: Tet): void {
  const type = g.next;
  g.next = Math.floor(Math.random() * TT_SHAPES.length);
  ttSetCurrent(g, type);
}
function ttInit(startLevel = 1): Tet {
  const g: Tet = {
    board: ttEmpty(), shape: TT_SHAPES[2], type: 2, x: 3, y: 0,
    score: 0, lines: (startLevel - 1) * 10, over: false, started: false, paused: false,
    next: Math.floor(Math.random() * TT_SHAPES.length), hold: null, canHold: true,
    counts: [0, 0, 0, 0, 0], combo: 0, maxCombo: 0, startedAt: 0,
  };
  ttSpawn(g);
  return g;
}
function TetMini({ type, dim }: { type: number | null; dim?: boolean }) {
  if (type === null) return <div className="flex h-10 w-14 items-center justify-center rounded bg-slate-900 text-xs text-slate-500">{t("なし")}</div>;
  const sh = TT_SHAPES[type];
  return (
    <div className="flex h-10 w-14 items-center justify-center rounded bg-slate-900" style={{ opacity: dim ? 0.45 : 1 }}>
      <div className="grid gap-px" style={{ gridTemplateColumns: `repeat(${sh[0].length}, 8px)` }}>
        {sh.flatMap((row, r) => row.map((v, c) => (
          <div key={`${r}-${c}`} className="h-2 w-2 rounded-[1px]" style={{ backgroundColor: v ? TT_COLORS[type] : "transparent" }} />
        )))}
      </div>
    </div>
  );
}
export function TetrisApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [startLevel, setStartLevel] = useLocal("webos.newgame1.tetris.startlevel.v1", 1);
  const gRef = useRef<Tet>(ttInit(1));
  const [, setTick] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const render = () => setTick((v) => v + 1);
  const { stats, recordScore } = useGameStats("tetris");
  const { log, addLog, clearLog } = useGameLog("tetris");
  const recordedRef = useRef(false);
  const g = gRef.current;
  const level = Math.floor(g.lines / 10) + 1;
  const step = () => {
    const s = gRef.current;
    if (!s.started || s.over || s.paused) return;
    if (!ttCollide(s.board, s.shape, s.x, s.y + 1)) {
      s.y++;
    } else {
      s.shape.forEach((row, r) => row.forEach((v, c) => {
        if (v && s.y + r >= 0) s.board[s.y + r][s.x + c] = s.type + 1;
      }));
      const nb = s.board.filter((row) => row.some((v) => v === 0));
      const cleared = TT_H - nb.length;
      while (nb.length < TT_H) nb.unshift(Array(TT_W).fill(0));
      if (cleared > 0) {
        s.lines += cleared;
        s.counts[cleared] = (s.counts[cleared] ?? 0) + 1;
        s.combo += 1;
        if (s.combo > s.maxCombo) s.maxCombo = s.combo;
        s.score += [0, 100, 300, 500, 800][cleared] * (Math.floor(s.lines / 10) + 1);
        fx(760, 0.08, "sine", 0.1);
      } else {
        s.combo = 0;
      }
      s.canHold = true;
      s.board = nb;
      ttSpawn(s);
      if (s.over) fx(220, 0.3, "sawtooth", 0.12);
    }
    render();
  };
  const stepRef = useRef(step);
  stepRef.current = step;
  useEffect(() => {
    if (!g.started || g.over || g.paused) return;
    const id = setInterval(() => stepRef.current(), Math.max(90, 520 - level * 45));
    return () => clearInterval(id);
  }, [g.started, g.over, g.paused, level]);
  useEffect(() => {
    if (!g.started || g.over || g.paused) return;
    const id = setInterval(() => setElapsedSec(Math.floor((Date.now() - gRef.current.startedAt) / 1000)), 500);
    return () => clearInterval(id);
  }, [g.started, g.over, g.paused]);
  useEffect(() => {
    if (g.over && g.started && !recordedRef.current) {
      recordedRef.current = true;
      recordScore(g.score);
      addLog("ゲームオーバー", g.score);
    }
    if (!g.over) recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.over]);
  const move = (dx: number) => {
    const s = gRef.current;
    if (!s.started || s.over || s.paused) return;
    if (!ttCollide(s.board, s.shape, s.x + dx, s.y)) { s.x += dx; render(); }
  };
  const softDrop = () => {
    const s = gRef.current;
    if (!s.started || s.over || s.paused) return;
    if (!ttCollide(s.board, s.shape, s.x, s.y + 1)) { s.y++; s.score += 1; render(); }
  };
  const rotate = () => {
    const s = gRef.current;
    if (!s.started || s.over || s.paused) return;
    const rot = s.shape[0].map((_, i) => s.shape.map((row) => row[i]).reverse());
    for (const dx of [0, -1, 1, -2, 2]) {
      if (!ttCollide(s.board, rot, s.x + dx, s.y)) { s.shape = rot; s.x += dx; fx(520, 0.04, "sine", 0.06); break; }
    }
    render();
  };
  const hardDrop = () => {
    const s = gRef.current;
    if (!s.started || s.over || s.paused) return;
    while (!ttCollide(s.board, s.shape, s.x, s.y + 1)) { s.y++; s.score += 2; }
    stepRef.current();
  };
  const holdPiece = () => {
    const s = gRef.current;
    if (!s.started || s.over || s.paused || !s.canHold) return;
    const cur = s.type;
    if (s.hold === null) {
      s.hold = cur;
      ttSpawn(s);
    } else {
      const h = s.hold;
      s.hold = cur;
      ttSetCurrent(s, h);
    }
    s.canHold = false;
    fx(440, 0.06, "sine", 0.08);
    render();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = gRef.current;
      if (!s.started) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); move(1); }
      else if (e.key === "ArrowDown") { e.preventDefault(); softDrop(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); rotate(); }
      else if (e.key === " ") { e.preventDefault(); hardDrop(); }
      else if (e.key === "h" || e.key === "H") { e.preventDefault(); holdPiece(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const start = () => {
    gRef.current = ttInit(startLevel);
    gRef.current.started = true;
    gRef.current.startedAt = Date.now();
    recordedRef.current = false;
    setElapsedSec(0);
    render();
  };
  // view: -1 = ゴーストピース
  const view = g.board.map((r) => [...r]);
  if (g.started && !g.over) {
    let gy = g.y;
    while (!ttCollide(g.board, g.shape, g.x, gy + 1)) gy++;
    if (gy !== g.y) {
      g.shape.forEach((row, r) => row.forEach((v, c) => {
        if (v) {
          const yy = gy + r, xx = g.x + c;
          if (yy >= 0 && yy < TT_H && xx >= 0 && xx < TT_W && view[yy][xx] === 0) view[yy][xx] = -1;
        }
      }));
    }
    g.shape.forEach((row, r) => row.forEach((v, c) => {
      if (v) {
        const yy = g.y + r, xx = g.x + c;
        if (yy >= 0 && yy < TT_H && xx >= 0 && xx < TT_W) view[yy][xx] = g.type + 1;
      }
    }));
  }
  const mm = Math.floor(elapsedSec / 60);
  const ss = String(elapsedSec % 60).padStart(2, "0");
  return (
    <div className={ROOT}>
      <Head id="tetris" icon="brick-wall" title={t("テトリス風")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("ブロックを積んで横一列をそろえて消そう。矢印キー・スペースでも操作できる。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("スコア")} v={String(g.score)} />
        <Kpi k={t("ライン")} v={String(g.lines)} />
        <Kpi k={t("レベル")} v={String(level)} />
        <Kpi k={t("経過時間")} v={`${mm}:${ss}`} />
        <Kpi k={t("最大コンボ")} v={String(g.maxCombo)} />
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className={LBL}>{t("開始レベル")}
          <select className={SEL} value={startLevel} disabled={g.started && !g.over} onChange={(e) => setStartLevel(Number(e.target.value))}>
            <option value={1}>1</option>
            <option value={5}>5</option>
            <option value={10}>10</option>
          </select>
        </label>
        {!g.started || g.over ? (
          <button className={BTN} onClick={start}>{g.over ? t("もう一度") : t("スタート")}</button>
        ) : (
          <button className={BTN2} onClick={() => { gRef.current.paused = !gRef.current.paused; render(); }}>
            {g.paused ? t("再開") : t("一時停止")}
          </button>
        )}
        <button className={BTN2} onClick={holdPiece} disabled={!g.canHold}>{t("ホールド")}（H）</button>
      </div>
      {g.over && (
        <div className="rounded bg-red-900/60 px-3 py-2 text-sm font-semibold text-red-200">
          {t("ゲームオーバー！スコア")} {g.score}　{t("ランク")} {rankOf(g.score, 30000, 15000, 7000)}
        </div>
      )}
      <div className="flex items-start justify-center gap-3">
        <div className="flex flex-col items-center gap-1">
          <span className="text-[10px] text-slate-500 dark:text-slate-400">{t("ホールド")}</span>
          <TetMini type={g.hold} dim={!g.canHold && g.hold !== null} />
          <span className="text-[10px] text-slate-500 dark:text-slate-400">{t("次")}</span>
          <TetMini type={g.next} />
        </div>
        <div className="grid w-full max-w-[260px] grid-cols-10 gap-px rounded bg-slate-900 p-1 ring-1 ring-slate-700">
          {view.flatMap((row, r) => row.map((v, c) => (
            <div
              key={`${r}-${c}`}
              className="aspect-square rounded-[2px]"
              style={{
                backgroundColor: v > 0 ? TT_COLORS[v - 1] : v === -1 ? TT_COLORS[g.type] : "#1e293b",
                opacity: v === -1 ? 0.25 : 1,
              }}
            />
          )))}
        </div>
      </div>
      <div className={SECT}>{t("ライン消去の内訳")}</div>
      <div className="flex flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-300">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className="rounded bg-slate-100 px-2 py-1 ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
            {n}{t("ライン")}: <b>{g.counts[n] ?? 0}</b>{t("回")}
          </span>
        ))}
        <span className="rounded bg-slate-100 px-2 py-1 ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">{t("現在のコンボ")}: <b>{g.combo}</b></span>
      </div>
      <div className="mx-auto flex w-full max-w-[300px] items-center justify-center gap-2">
        <button className={BTN2} onClick={() => move(-1)}><LucideGlyph name="chevron-left" size={14} /></button>
        <button className={BTN2} onClick={softDrop}><LucideGlyph name="chevron-down" size={14} /></button>
        <button className={BTN2} onClick={() => move(1)}><LucideGlyph name="chevron-right" size={14} /></button>
        <button className={BTN2} onClick={rotate}>⟳ {t("回転")}</button>
        <button className={BTN} onClick={hardDrop}>⤓ {t("落下")}</button>
      </div>
      <StatsLine stats={stats} />
      <LogPanel appId="tetris" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 2. ランナー ---------------- */
type RunS = {
  y: number; vy: number; obs: { x: number; h: number }[]; coins: { x: number; y: number }[];
  dist: number; over: boolean; running: boolean; paused: boolean; spawn: number;
  coinSpawn: number; coinCount: number; jumps: number; spd: number; flashUntil: number; flashDist: number; lastMile: number;
};
function runInit(spd = 1): RunS {
  return {
    y: 0, vy: 0, obs: [], coins: [], dist: 0, over: false, running: false, paused: false,
    spawn: 30, coinSpawn: 55, coinCount: 0, jumps: 0, spd, flashUntil: 0, flashDist: 0, lastMile: 0,
  };
}
export function RunnerApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [diff, setDiff] = useLocal("webos.newgame1.runner.diff.v1", 1);
  const sRef = useRef<RunS>(runInit(1));
  const [, setTick] = useState(0);
  const { stats, recordScore } = useGameStats("runner");
  const { log, addLog, clearLog } = useGameLog("runner");
  const recordedRef = useRef(false);
  const s = sRef.current;
  useEffect(() => {
    if (!s.running) return;
    const id = setInterval(() => {
      const st = sRef.current;
      if (st.paused || st.over) { setTick((v) => v + 1); return; }
      st.vy -= 0.9;
      st.y += st.vy;
      if (st.y <= 0) { st.y = 0; st.vy = 0; st.jumps = 0; }
      const speed = (6 + Math.min(4, st.dist / 400)) * st.spd;
      st.dist += speed / 8;
      const mile = Math.floor(st.dist / 100) * 100;
      if (mile > st.lastMile && mile > 0) {
        st.lastMile = mile;
        st.flashDist = mile;
        st.flashUntil = Date.now() + 1200;
        fx(980, 0.1, "sine", 0.1);
      }
      st.spawn--;
      if (st.spawn <= 0) {
        st.obs.push({ x: 330, h: 24 + Math.random() * 24 });
        st.spawn = 42 + Math.floor(Math.random() * 38);
      }
      st.coinSpawn--;
      if (st.coinSpawn <= 0) {
        st.coins.push({ x: 330, y: Math.random() < 0.5 ? 6 : 62 });
        st.coinSpawn = 60 + Math.floor(Math.random() * 70);
      }
      st.obs = st.obs.map((o) => ({ ...o, x: o.x - speed })).filter((o) => o.x > -30);
      const kept: { x: number; y: number }[] = [];
      for (const cn of st.coins) {
        const nx = cn.x - speed;
        if (nx < -20) continue;
        if (nx > 8 && nx < 78 && Math.abs(cn.y - st.y) < 36) {
          st.coinCount++;
          fx(1320, 0.07, "sine", 0.1);
          continue;
        }
        kept.push({ x: nx, y: cn.y });
      }
      st.coins = kept;
      for (const o of st.obs) {
        if (o.x < 62 && o.x + 22 > 30 && st.y < o.h) {
          st.over = true;
          st.running = false;
          fx(220, 0.3, "sawtooth", 0.12);
          if (!recordedRef.current) {
            recordedRef.current = true;
            recordScore(Math.floor(st.dist));
            addLog("ゲームオーバー", Math.floor(st.dist));
          }
        }
      }
      setTick((v) => v + 1);
    }, 30);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.running]);
  const jump = () => {
    const st = sRef.current;
    if (!st.running || st.over || st.paused) return;
    if (st.jumps < 2) {
      st.vy = 13.5;
      st.jumps++;
      fx(600, 0.06, "sine", 0.08);
      setTick((v) => v + 1);
    }
  };
  const dive = () => {
    const st = sRef.current;
    if (!st.running || st.over || st.paused) return;
    if (st.y > 0) {
      st.vy = -22;
      fx(300, 0.06, "sine", 0.08);
      setTick((v) => v + 1);
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === " " || e.key === "ArrowUp") { e.preventDefault(); jump(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); dive(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const start = () => {
    sRef.current = runInit(diff);
    sRef.current.running = true;
    recordedRef.current = false;
    setTick((v) => v + 1);
  };
  const distF = Math.floor(s.dist);
  const bestLeft = stats.best !== null && stats.best !== undefined ? Math.max(0, Math.floor(stats.best) - distF) : null;
  const flashing = Date.now() < s.flashUntil;
  return (
    <div className={ROOT}>
      <Head id="runner" icon="🏃" title={t("ランナー")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("障害物をジャンプで避けて、できるだけ遠くまで走ろう。画面タップでもジャンプできる。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("距離")} v={`${distF}m`} />
        <Kpi k={t("コイン")} v={String(s.coinCount)} />
        <Kpi k={t("ベスト")} v={stats.best !== null && stats.best !== undefined ? `${Math.floor(stats.best)}m` : "―"} />
        <Kpi k={t("ベストまで")} v={bestLeft === null ? "―" : bestLeft > 0 ? `${bestLeft}m` : t("更新中！")} />
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className={LBL}>{t("難易度")}
          <select className={SEL} value={diff} disabled={s.running} onChange={(e) => setDiff(Number(e.target.value))}>
            <option value={0.8}>{t("ゆっくり")}</option>
            <option value={1}>{t("ふつう")}</option>
            <option value={1.25}>{t("はやい")}</option>
          </select>
        </label>
        {!s.running && (
          <button className={BTN} onClick={start}>{s.over ? t("もう一度") : t("スタート")}</button>
        )}
        {s.running && !s.over && (
          <>
            <button className={BTN2} onClick={() => { sRef.current.paused = !sRef.current.paused; setTick((v) => v + 1); }}>
              {s.paused ? t("再開") : t("一時停止")}
            </button>
            <button className={BTN} onClick={jump}>{t("ジャンプ")}</button>
            <button className={BTN2} onClick={dive}><LucideGlyph name="chevron-down" size={13} /> {t("急降下")}</button>
          </>
        )}
      </div>
      {s.over && (
        <div className="rounded bg-red-900/60 px-3 py-2 text-sm font-semibold text-red-200">
          {t("ぶつかった！記録")} {distF}m　{t("ランク")} {rankOf(distF, 800, 500, 300)}
        </div>
      )}
      {stats.best !== null && stats.best !== undefined && distF >= Math.floor(stats.best) && stats.best > 0 && !s.over && s.running && (
        <div className="rounded bg-amber-900/60 px-3 py-2 text-sm font-semibold text-amber-200">{t("ベスト更新中！")}</div>
      )}
      <div
        className="relative mx-auto h-48 w-full max-w-[340px] touch-none overflow-hidden rounded-xl bg-gradient-to-b from-sky-900 to-slate-800 ring-1 ring-slate-700"
        onPointerDown={jump}
      >
        <div className="absolute bottom-2 left-0 h-0.5 w-full bg-slate-500" />
        <div className="absolute text-3xl" style={{ left: 30, bottom: 8 + s.y }}>🏃</div>
        {s.obs.map((o, i) => (
          <div key={i} className="absolute w-[22px] rounded-t bg-emerald-600 ring-1 ring-emerald-300/50" style={{ left: o.x, bottom: 8, height: o.h }} />
        ))}
        {s.coins.map((cn, i) => (
          <div key={i} className="absolute text-lg" style={{ left: cn.x, bottom: 8 + cn.y }}>🪙</div>
        ))}
        {flashing && (
          <div className="absolute inset-x-0 top-3 text-center text-lg font-bold text-amber-600 dark:text-amber-300">
            {t("{dist}m到達！", { dist: s.flashDist })}
          </div>
        )}
        {s.paused && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/50 text-sm font-semibold">{t("一時停止中")}</div>
        )}
        {!s.running && !s.over && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-600 dark:text-slate-300">{t("スタートを押すと走り出す")}</div>
        )}
      </div>
      <StatsLine stats={stats} bestLabel={t("最長距離")} />
      <LogPanel appId="runner" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 3. 迷路 ---------------- */
type MazeCell = { r: boolean; b: boolean; v: boolean };
function mazeGen(n: number): MazeCell[][] {
  const cells: MazeCell[][] = Array.from({ length: n }, () =>
    Array.from({ length: n }, () => ({ r: true, b: true, v: false })));
  const stack: [number, number][] = [[0, 0]];
  cells[0][0].v = true;
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const opts: [number, number, string][] = [];
    if (cx > 0 && !cells[cy][cx - 1].v) opts.push([cx - 1, cy, "l"]);
    if (cx < n - 1 && !cells[cy][cx + 1].v) opts.push([cx + 1, cy, "r"]);
    if (cy > 0 && !cells[cy - 1][cx].v) opts.push([cx, cy - 1, "u"]);
    if (cy < n - 1 && !cells[cy + 1][cx].v) opts.push([cx, cy + 1, "d"]);
    if (!opts.length) { stack.pop(); continue; }
    const [nx, ny, d] = opts[Math.floor(Math.random() * opts.length)];
    if (d === "r") cells[cy][cx].r = false;
    if (d === "l") cells[cy][nx].r = false;
    if (d === "d") cells[cy][cx].b = false;
    if (d === "u") cells[ny][nx].b = false;
    cells[ny][nx].v = true;
    stack.push([nx, ny]);
  }
  return cells;
}
function mazeBfs(cells: MazeCell[][], n: number, sx: number, sy: number): [number, number][] {
  const key = (x: number, y: number) => y * n + x;
  const prev = new Map<number, number>();
  const seen = new Set<number>([key(sx, sy)]);
  const q: [number, number][] = [[sx, sy]];
  const can = (x: number, y: number, dx: number, dy: number): boolean => {
    if (dx === 1) return !cells[y][x].r;
    if (dx === -1) return x > 0 && !cells[y][x - 1].r;
    if (dy === 1) return !cells[y][x].b;
    return y > 0 && !cells[y - 1][x].b;
  };
  while (q.length) {
    const [x, y] = q.shift() as [number, number];
    if (x === n - 1 && y === n - 1) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
      if (!can(x, y, dx, dy) || seen.has(key(nx, ny))) continue;
      seen.add(key(nx, ny));
      prev.set(key(nx, ny), key(x, y));
      q.push([nx, ny]);
    }
  }
  if (!seen.has(key(n - 1, n - 1))) return [];
  const path: [number, number][] = [];
  let cur = key(n - 1, n - 1);
  while (cur !== key(sx, sy)) {
    path.push([cur % n, Math.floor(cur / n)]);
    const p = prev.get(cur);
    if (p === undefined) break;
    cur = p;
  }
  path.push([sx, sy]);
  return path.reverse();
}
export function MazeApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [size, setSize] = useState(11);
  const [cells, setCells] = useState<MazeCell[][]>(() => mazeGen(11));
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [started, setStarted] = useState(false);
  const [done, setDone] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [steps, setSteps] = useState(0);
  const [visited, setVisited] = useState<Set<string>>(() => new Set(["0,0"]));
  const [hintArrow, setHintArrow] = useState("");
  const [hintCount, setHintCount] = useState(0);
  const [solPath, setSolPath] = useState<Set<string>>(new Set());
  const [usedSolution, setUsedSolution] = useState(false);
  const [finishMsg, setFinishMsg] = useState("");
  const startRef = useRef(0);
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const { stats, recordScore } = useGameStats("maze");
  const { log, addLog, clearLog } = useGameLog("maze");
  useEffect(() => {
    if (!started || done) return;
    const id = setInterval(() => setElapsed((Date.now() - startRef.current) / 1000), 100);
    return () => clearInterval(id);
  }, [started, done]);
  const resetRun = () => {
    setPos({ x: 0, y: 0 });
    setStarted(false);
    setDone(false);
    setElapsed(0);
    setSteps(0);
    setVisited(new Set(["0,0"]));
    setHintArrow("");
    setHintCount(0);
    setSolPath(new Set());
    setUsedSolution(false);
    setFinishMsg("");
  };
  const restart = (n = size) => {
    setCells(mazeGen(n));
    resetRun();
  };
  const retrySame = () => resetRun();
  const useHint = () => {
    if (done) return;
    const path = mazeBfs(cells, size, pos.x, pos.y);
    if (path.length < 2) return;
    const [nx, ny] = path[1];
    setHintArrow(nx > pos.x ? "→" : nx < pos.x ? "←" : ny > pos.y ? "↓" : "↑");
    setHintCount((v) => v + 1);
    fx(700, 0.06, "sine", 0.08);
  };
  const showSolution = () => {
    if (done) return;
    const path = mazeBfs(cells, size, 0, 0);
    setSolPath(new Set(path.map(([x, y]) => `${x},${y}`)));
    setUsedSolution(true);
    fx(700, 0.06, "sine", 0.08);
  };
  const move = (dx: number, dy: number) => {
    if (done) return;
    const { x, y } = pos;
    if (dx === 1 && cells[y][x].r) return;
    if (dx === -1 && x > 0 && cells[y][x - 1].r) return;
    if (dy === 1 && cells[y][x].b) return;
    if (dy === -1 && y > 0 && cells[y - 1][x].b) return;
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= size || ny >= size) return;
    if (!started) { setStarted(true); startRef.current = Date.now(); }
    setPos({ x: nx, y: ny });
    setSteps((v) => v + 1);
    setVisited((prev) => new Set(prev).add(`${nx},${ny}`));
    setHintArrow("");
    fx(500, 0.04, "sine", 0.06);
    if (nx === size - 1 && ny === size - 1) {
      const sec = Math.round((Date.now() - startRef.current) / 1000);
      setDone(true);
      setElapsed(sec);
      /* stats は記録前の値なので、ここで前回ベストと比較できる（数字タップと同じ文言を再利用） */
      const prevBest = stats.best;
      setFinishMsg(prevBest === undefined || sec < prevBest ? t("ベスト更新！") : `${t("ベストまであと")} ${sec - prevBest}${t("秒")}`);
      recordScore(sec, true);
      addLog(usedSolution ? t("クリア（答え使用）") : t("クリア"), sec);
      fx(880, 0.15, "sine", 0.14);
      fx(1174, 0.2, "sine", 0.14, 0.15);
    }
  };
  const moveRef = useRef(move);
  moveRef.current = move;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowUp") { e.preventDefault(); moveRef.current(0, -1); }
      else if (e.key === "ArrowDown") { e.preventDefault(); moveRef.current(0, 1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); moveRef.current(-1, 0); }
      else if (e.key === "ArrowRight") { e.preventDefault(); moveRef.current(1, 0); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const secInt = Math.round(elapsed);
  const mazeRank = secInt <= size * 2 ? "S" : secInt <= size * 2 * 1.6 ? "A" : secInt <= size * 2 * 2.5 ? "B" : "C";
  return (
    <div className={ROOT}>
      <Head id="maze" icon="compass" title={t("迷路")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("自動生成の迷路を抜けてゴールを目指そう。矢印キー・ボタン・スワイプで移動。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("タイム")} v={`${elapsed.toFixed(1)}${t("秒")}`} />
        <Kpi k={t("歩数")} v={String(steps)} />
        <Kpi k={t("ヒント")} v={`${hintCount}${t("回")}`} />
        <Kpi k={t("次の一手")} v={hintArrow || "―"} />
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <select className={SEL} value={size} onChange={(e) => { const n = Number(e.target.value); setSize(n); restart(n); }}>
          <option value={9}>{t("小さい")}</option>
          <option value={11}>{t("ふつう")}</option>
          <option value={15}>{t("大きい")}</option>
          <option value={19}>{t("特大")}</option>
        </select>
        <button className={BTN} onClick={() => restart()}>{t("新しい迷路")}</button>
        <button className={BTN2} onClick={retrySame}>{t("同じ迷路で再挑戦")}</button>
        <button className={BTN2} onClick={useHint}><LucideGlyph name="lightbulb" size={13} /> {t("ヒント")}</button>
        <button className={BTN2} onClick={showSolution}>{t("答えを見る")}</button>
      </div>
      {done && (
        <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
          {t("ゴール！タイム")} {elapsed.toFixed(1)}{t("秒")}　{t("ランク")} {mazeRank}
          {usedSolution ? `　${t("（答え使用）")}` : ""}
          {finishMsg && <div>{finishMsg}</div>}
        </div>
      )}
      <div
        className="mx-auto grid w-full touch-none"
        style={{
          gridTemplateColumns: `repeat(${size}, minmax(0,1fr))`,
          maxWidth: 340,
          borderTop: "3px solid #64748b",
          borderLeft: "3px solid #64748b",
          background: "#0f172a",
        }}
        onTouchStart={(e) => { touchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        onTouchEnd={(e) => {
          const s = touchRef.current;
          if (!s) return;
          const dx = e.changedTouches[0].clientX - s.x;
          const dy = e.changedTouches[0].clientY - s.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
          if (Math.abs(dx) > Math.abs(dy)) moveRef.current(dx > 0 ? 1 : -1, 0);
          else moveRef.current(0, dy > 0 ? 1 : -1);
          touchRef.current = null;
        }}
      >
        {cells.flatMap((row, y) => row.map((c, x) => (
          <div
            key={`${x}-${y}`}
            className="flex aspect-square items-center justify-center"
            style={{
              borderRight: c.r ? "3px solid #64748b" : "1px solid #1e293b",
              borderBottom: c.b ? "3px solid #64748b" : "1px solid #1e293b",
              fontSize: size > 13 ? 11 : 14,
              background: x === pos.x && y === pos.y ? "transparent" : visited.has(`${x},${y}`) ? "rgba(56,189,248,0.13)" : "transparent",
            }}
          >
            {x === pos.x && y === pos.y ? "🧑" : x === size - 1 && y === size - 1 ? "🏁" : solPath.has(`${x},${y}`) ? <span className="text-amber-400">•</span> : ""}
          </div>
        )))}
      </div>
      <div className="mx-auto grid w-36 grid-cols-3 gap-1">
        <span />
        <button className={BTN2} onClick={() => move(0, -1)}><LucideGlyph name="chevron-up" size={14} /></button>
        <span />
        <button className={BTN2} onClick={() => move(-1, 0)}><LucideGlyph name="chevron-left" size={14} /></button>
        <button className={BTN2} onClick={() => move(0, 1)}><LucideGlyph name="chevron-down" size={14} /></button>
        <button className={BTN2} onClick={() => move(1, 0)}><LucideGlyph name="chevron-right" size={14} /></button>
      </div>
      <StatsLine stats={stats} bestLabel={t("最速タイム（秒）")} />
      <LogPanel appId="maze" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 4. すごろく ---------------- */
const SG_EVENTS: Record<number, { d: number; skip?: boolean; label: string }> = {
  3: { d: 3, label: "+3" },
  7: { d: -2, label: "-2" },
  11: { d: 0, skip: true, label: "1回休み" },
  14: { d: 4, label: "+4" },
  18: { d: -3, label: "-3" },
  22: { d: 0, skip: true, label: "1回休み" },
  26: { d: 3, label: "+3" },
};
/* 30マス基準の追加イベント（ワープ／ふりだし） */
const SG_EXTRA: Record<number, { warpTo?: number; toStart?: boolean; label: string }> = {
  9: { warpTo: 19, label: "ワープ" },
  24: { toStart: true, label: "ふりだしに戻る" },
};
type SgEv = { d: number; skip?: boolean; warpTo?: number; toStart?: boolean; label: string };
function sgEventsFor(len: number): Record<number, SgEv> {
  const out: Record<number, SgEv> = {};
  const bases: { p: number; ev: SgEv }[] = [
    ...Object.entries(SG_EVENTS).map(([p, ev]) => ({ p: Number(p), ev: { ...ev } as SgEv })),
    ...Object.entries(SG_EXTRA).map(([p, ev]) => ({ p: Number(p), ev: { d: 0, ...ev } as SgEv })),
  ].sort((a, b) => a.p - b.p);
  for (const { p, ev } of bases) {
    const sp = Math.min(len - 1, Math.max(1, Math.round((p * len) / 30)));
    if (out[sp]) continue; // 重複は先勝ち
    const scaled: SgEv = { ...ev };
    if (ev.warpTo !== undefined) scaled.warpTo = Math.min(len - 1, Math.max(1, Math.round((ev.warpTo * len) / 30)));
    out[sp] = scaled;
  }
  return out;
}
type SgHist = { who: "you" | "cpu"; rolls: number[]; from: number; to: number };
export function SugorokuApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [boardLen, setBoardLen] = useLocal("webos.newgame1.sugoroku.len.v1", 30);
  const [twoDice, setTwoDice] = useLocal("webos.newgame1.sugoroku.twodice.v1", false);
  const [firstMove, setFirstMove] = useLocal<"you" | "cpu">("webos.newgame1.sugoroku.first.v1", "you");
  const [cpuSpeed, setCpuSpeed] = useLocal("webos.newgame1.sugoroku.cpuspeed.v1", 900);
  const events = sgEventsFor(boardLen);
  const [you, setYou] = useState(0);
  const [cpu, setCpu] = useState(0);
  const [turn, setTurn] = useState<"you" | "cpu">("you");
  const [diceVals, setDiceVals] = useState<number[]>([]);
  const [skipYou, setSkipYou] = useState(false);
  const [skipCpu, setSkipCpu] = useState(false);
  const [winner, setWinner] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [hist, setHist] = useState<SgHist[]>([]);
  const { stats, recordResult } = useGameStats("sugoroku");
  const { log, addLog, clearLog } = useGameLog("sugoroku");
  const recordedRef = useRef(false);
  const applyMove = (who: "you" | "cpu", from: number, roll: number): number => {
    let p = Math.min(boardLen, from + roll);
    const ev = events[p];
    if (ev) {
      if (ev.skip) {
        if (who === "you") setSkipYou(true); else setSkipCpu(true);
        setMsg(who === "you" ? t("あなたは1回休みマスに止まった") : t("CPUは1回休みマスに止まった"));
      } else if (ev.warpTo !== undefined) {
        p = ev.warpTo;
        setMsg(who === "you" ? t("あなたはワープした") : t("CPUはワープした"));
      } else if (ev.toStart) {
        p = 0;
        setMsg(who === "you" ? t("あなたはふりだしに戻った") : t("CPUはふりだしに戻った"));
      } else {
        p = Math.max(0, Math.min(boardLen, p + ev.d));
        setMsg(who === "you"
          ? (ev.d > 0 ? t("あなたはイベントで進んだ") : t("あなたはイベントで戻った"))
          : (ev.d > 0 ? t("CPUはイベントで進んだ") : t("CPUはイベントで戻った")));
      }
    } else {
      setMsg("");
    }
    return p;
  };
  const finishCheck = (who: "you" | "cpu", p: number): boolean => {
    if (p >= boardLen) {
      setWinner(who);
      if (!recordedRef.current) {
        recordedRef.current = true;
        recordResult(who === "you" ? "win" : "lose");
        addLog(who === "you" ? "勝利" : "敗北", null);
      }
      fx(who === "you" ? 980 : 240, 0.25, "sine", 0.13);
      return true;
    }
    return false;
  };
  const rollDice = (): number[] => (twoDice
    ? [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]
    : [1 + Math.floor(Math.random() * 6)]);
  const rollYou = () => {
    if (turn !== "you" || winner) return;
    if (skipYou) {
      setSkipYou(false);
      setMsg(t("あなたは1回休み…ターンを渡した"));
      setTurn("cpu");
      return;
    }
    const rolls = rollDice();
    const roll = rolls.reduce((a, b) => a + b, 0);
    setDiceVals(rolls);
    fx(500 + roll * 40, 0.07, "sine", 0.1);
    const p = applyMove("you", you, roll);
    setYou(p);
    setHist((h) => [{ who: "you" as const, rolls, from: you, to: p }, ...h].slice(0, 30));
    if (!finishCheck("you", p)) setTurn("cpu");
  };
  useEffect(() => {
    if (turn !== "cpu" || winner) return;
    const id = setTimeout(() => {
      if (skipCpu) {
        setSkipCpu(false);
        setMsg(t("CPUは1回休み…あなたのターン"));
        setTurn("you");
        return;
      }
      const rolls = rollDice();
      const roll = rolls.reduce((a, b) => a + b, 0);
      setDiceVals(rolls);
      const p = applyMove("cpu", cpu, roll);
      setCpu(p);
      setHist((h) => [{ who: "cpu" as const, rolls, from: cpu, to: p }, ...h].slice(0, 30));
      if (!finishCheck("cpu", p)) setTurn("you");
    }, cpuSpeed);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, winner, cpu, skipCpu, cpuSpeed, boardLen, twoDice]);
  const restart = () => {
    setYou(0); setCpu(0); setTurn(firstMove); setDiceVals([]);
    setSkipYou(false); setSkipCpu(false); setWinner(null); setMsg("");
    setHist([]);
    recordedRef.current = false;
  };
  return (
    <div className={ROOT}>
      <Head id="sugoroku" icon="dices" title={t("すごろく")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("サイコロを振って30マス先のゴールを目指すCPU対戦。イベントマスに止まると進んだり戻ったりする。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("あなた")} v={`${you} / ${boardLen}`} />
        <Kpi k="CPU" v={`${cpu} / ${boardLen}`} />
        <Kpi k={t("サイコロ")} v={diceVals.length ? diceVals.join(" + ") : "―"} />
      </div>
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="w-10"><LucideGlyph name="circle" size={12} color="#3b82f6" /> {t("あなた")}</span>
          <div className="h-2 flex-1 rounded bg-slate-200 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
            <div className="h-full rounded bg-sky-500" style={{ width: `${(you / boardLen) * 100}%` }} />
          </div>
          <span>{Math.round((you / boardLen) * 100)}%</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="w-10"><LucideGlyph name="circle" size={12} color="#ef4444" /> CPU</span>
          <div className="h-2 flex-1 rounded bg-slate-200 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
            <div className="h-full rounded bg-red-500" style={{ width: `${(cpu / boardLen) * 100}%` }} />
          </div>
          <span>{Math.round((cpu / boardLen) * 100)}%</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className={LBL}>{t("マス数")}
          <select className={SEL} value={boardLen} onChange={(e) => {
            setBoardLen(Number(e.target.value));
            /* マス数が変わるとイベント配置も変わるため、進行中の対戦はリセットする
               （リセットしないと位置・進捗％が新しい盤面と食い違う） */
            setYou(0); setCpu(0); setTurn(firstMove); setDiceVals([]);
            setSkipYou(false); setSkipCpu(false); setWinner(null); setMsg("");
            setHist([]);
            recordedRef.current = false;
          }}>
            <option value={20}>20</option>
            <option value={30}>30</option>
            <option value={40}>40</option>
          </select>
        </label>
        <label className={LBL}>{t("手番")}
          <select className={SEL} value={firstMove} onChange={(e) => setFirstMove(e.target.value as "you" | "cpu")}>
            <option value="you">{t("先攻")}</option>
            <option value="cpu">{t("後攻")}</option>
          </select>
        </label>
        <label className={LBL}>{t("CPUの速さ")}
          <select className={SEL} value={cpuSpeed} onChange={(e) => setCpuSpeed(Number(e.target.value))}>
            <option value={500}>{t("はやい")}</option>
            <option value={900}>{t("ふつう")}</option>
            <option value={1500}>{t("ゆっくり")}</option>
          </select>
        </label>
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={twoDice} onChange={(e) => setTwoDice(e.target.checked)} />
          {t("サイコロ2個")}
        </label>
        <button className={BTN} onClick={rollYou} disabled={turn !== "you" || !!winner}>
          {t("サイコロを振る")}
        </button>
        <button className={BTN2} onClick={restart}>{t("リスタート")}</button>
      </div>
      <div className="text-sm text-slate-600 dark:text-slate-300">
        {winner ? (winner === "you" ? t("あなたの勝ち！") : t("CPUの勝ち…")) : turn === "you" ? t("あなたのターン") : t("CPUのターン")}
        {msg ? `　${msg}` : ""}
      </div>
      <div className="grid grid-cols-6 gap-1 sm:grid-cols-10">
        {Array.from({ length: boardLen + 1 }, (_, i) => {
          const ev = events[i];
          const here = (you === i ? "🔵" : "") + (cpu === i ? "🔴" : "");
          return (
            <div
              key={i}
              className={`flex aspect-square flex-col items-center justify-center rounded text-[10px] ring-1 ${
                i === boardLen ? "bg-amber-700 ring-amber-300" : ev ? "bg-purple-900/70 ring-purple-500" : "bg-slate-800 ring-slate-700"
              }`}
            >
              <span className="text-slate-600 dark:text-slate-300">{i === 0 ? t("開始") : i === boardLen ? t("ゴール") : i}</span>
              {ev && <span className="font-bold text-purple-200">{ev.skip ? t("1回休み") : ev.label}</span>}
              <span className="text-xs">{here}</span>
            </div>
          );
        })}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400"><LucideGlyph name="circle" size={11} color="#3b82f6" /> {t("あなた")}　<LucideGlyph name="circle" size={11} color="#ef4444" /> CPU</div>
      {hist.length > 0 && (
        <>
          <div className={SECT}>{t("サイコロ履歴")}</div>
          <div className={CARD + " flex flex-col gap-1"}>
            {hist.slice(0, 8).map((hst, i) => (
              <div key={i} className="text-xs text-slate-600 dark:text-slate-300">
                {hst.who === "you" ? `🔵 ${t("あなた")}` : "🔴 CPU"}：{hst.rolls.join(" + ")}　{hst.from} → {hst.to}
              </div>
            ))}
          </div>
        </>
      )}
      <StatsLine stats={stats} />
      <LogPanel appId="sugoroku" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 5. 7並べ ---------------- */
const SV_SUITS = ["spade", "heart", "diamond", "club"];
const SV_RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const svSuit = (c: number) => Math.floor(c / 13);
const svRank = (c: number) => c % 13;
function svDeal(n = 4): number[][] {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const hands: number[][] = Array.from({ length: n }, () => []);
  deck.forEach((c, i) => hands[i % n].push(c));
  // 7は最初から場に出す
  for (let p = 0; p < n; p++) hands[p] = hands[p].filter((c) => svRank(c) !== 6);
  return hands;
}
type SvStrength = "weak" | "normal" | "strong";
export function SevensApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [players, setPlayers] = useLocal("webos.newgame1.sevens.players.v1", 4);
  const [passLimit, setPassLimit] = useLocal("webos.newgame1.sevens.passlimit.v1", 3);
  const [strength, setStrength] = useLocal<SvStrength>("webos.newgame1.sevens.strength.v1", "normal");
  const [sortMode, setSortMode] = useLocal<"suit" | "rank">("webos.newgame1.sevens.sort.v1", "suit");
  const [hands, setHands] = useState<number[][]>(() => svDeal(players));
  const [low, setLow] = useState([6, 6, 6, 6]);
  const [high, setHigh] = useState([6, 6, 6, 6]);
  const [turn, setTurn] = useState(0);
  const [passes, setPasses] = useState<number[]>(() => Array.from({ length: players }, () => 0));
  const [out, setOut] = useState<boolean[]>(() => Array.from({ length: players }, () => false));
  const [winner, setWinner] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const { stats, recordResult } = useGameStats("sevens");
  const { log, addLog, clearLog } = useGameLog("sevens");
  const recordedRef = useRef(false);
  const placeable = (c: number, lo: number[], hi: number[]) =>
    svRank(c) === lo[svSuit(c)] - 1 || svRank(c) === hi[svSuit(c)] + 1;
  const endGame = (w: number) => {
    setWinner(w);
    if (!recordedRef.current) {
      recordedRef.current = true;
      recordResult(w === 0 ? "win" : "lose");
      addLog(w === 0 ? "勝利" : "敗北", null);
    }
  };
  const dropOut = (p: number, hs: number[][], lo: number[], hi: number[]) => {
    // 脱落：残りの手札はすべて場に出たことにする
    for (const c of hs[p]) {
      const s = svSuit(c), r = svRank(c);
      if (r < lo[s]) lo[s] = r;
      if (r > hi[s]) hi[s] = r;
    }
    hs[p] = [];
  };
  const doPlay = (p: number, c: number) => {
    const hs = hands.map((h) => [...h]);
    const lo = [...low], hi = [...high];
    hs[p] = hs[p].filter((x) => x !== c);
    const s = svSuit(c), r = svRank(c);
    if (r < lo[s]) lo[s] = r; else hi[s] = r;
    setHands(hs); setLow(lo); setHigh(hi);
    fx(620, 0.06, "sine", 0.09);
    if (hs[p].length === 0) { endGame(p); return; }
    nextTurn(p, hs);
  };
  const doPass = (p: number) => {
    const ps = [...passes];
    ps[p]++;
    setPasses(ps);
    fx(330, 0.08, "sine", 0.08);
    if (ps[p] > passLimit) {
      const hs = hands.map((h) => [...h]);
      const lo = [...low], hi = [...high];
      const ot = [...out];
      ot[p] = true;
      setOut(ot);
      dropOut(p, hs, lo, hi);
      setHands(hs); setLow(lo); setHigh(hi);
      setMsg(p === 0 ? t("パス上限で脱落…") : t("CPUが脱落した"));
      const alive = Array.from({ length: players }, (_, i) => i).filter((i) => !ot[i] && hs[i].length > 0);
      if (p === 0) { endGame(1); return; }
      if (alive.length === 1) { endGame(alive[0]); return; }
      nextTurn(p, hs, ot);
      return;
    }
    nextTurn(p, hands);
  };
  const nextTurn = (cur: number, hs: number[][], ot: boolean[] = out) => {
    let n = (cur + 1) % players;
    let guard = 0;
    while ((ot[n] || hs[n].length === 0) && guard < players + 1) { n = (n + 1) % players; guard++; }
    setTurn(n);
  };
  const cpuPick = (p: number, playable: number[]): number => {
    if (strength === "weak") return playable[Math.floor(Math.random() * playable.length)];
    if (strength === "strong") {
      const hand = hands[p];
      const score = (c: number) => {
        const suitCount = hand.filter((x) => svSuit(x) === svSuit(c)).length;
        return Math.abs(svRank(c) - 6) * 2 + suitCount;
      };
      return [...playable].sort((a, b) => score(b) - score(a))[0];
    }
    return playable[0];
  };
  useEffect(() => {
    if (winner !== null || turn === 0 || out[turn]) return;
    const id = setTimeout(() => {
      const playable = hands[turn].filter((c) => placeable(c, low, high));
      if (playable.length) doPlay(turn, cpuPick(turn, playable));
      else doPass(turn);
    }, 800);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, winner, hands]);
  const restart = () => {
    setHands(svDeal(players));
    setLow([6, 6, 6, 6]); setHigh([6, 6, 6, 6]);
    setTurn(0);
    setPasses(Array.from({ length: players }, () => 0));
    setOut(Array.from({ length: players }, () => false));
    setWinner(null); setMsg("");
    recordedRef.current = false;
  };
  const myPlayable = new Set(hands[0].filter((c) => placeable(c, low, high)));
  const sortedHand = [...hands[0]].sort((a, b) =>
    sortMode === "suit" ? a - b : svRank(a) - svRank(b) || svSuit(a) - svSuit(b));
  const autoPlay = () => {
    if (turn !== 0 || winner !== null || !myPlayable.size) return;
    doPlay(0, sortedHand.find((c) => myPlayable.has(c)) ?? [...myPlayable][0]);
  };
  const ranking: number[] = winner !== null
    ? [winner, ...Array.from({ length: players }, (_, i) => i)
        .filter((i) => i !== winner)
        .sort((a, b) => hands[a].length - hands[b].length)]
    : [];
  return (
    <div className={ROOT}>
      <Head id="sevens" icon="🃏" title={t("7並べ")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("7の横に続くカードを出していき、手札を先に無くした人が勝ち。パスは上限を超えると脱落。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("あなたの手札")} v={`${hands[0].length}${t("枚")}`} />
        <Kpi k={t("パス")} v={`${passes[0]} / ${passLimit}`} />
        {Array.from({ length: players - 1 }, (_, i) => i + 1).map((p) => (
          <Kpi key={p} k={`CPU${p}`} v={`${hands[p]?.length ?? 0}${t("枚")}`} />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className={LBL}>{t("人数")}
          <select className={SEL} value={players} onChange={(e) => setPlayers(Number(e.target.value))}>
            <option value={3}>{t("3人")}</option>
            <option value={4}>{t("4人")}</option>
          </select>
        </label>
        <label className={LBL}>{t("パス上限")}
          <select className={SEL} value={passLimit} onChange={(e) => setPassLimit(Number(e.target.value))}>
            <option value={3}>{t("3回")}</option>
            <option value={5}>{t("5回")}</option>
            <option value={7}>{t("7回")}</option>
          </select>
        </label>
        <label className={LBL}>{t("CPUの強さ")}
          <select className={SEL} value={strength} onChange={(e) => setStrength(e.target.value as SvStrength)}>
            <option value="weak">{t("よわい")}</option>
            <option value="normal">{t("ふつう")}</option>
            <option value="strong">{t("つよい")}</option>
          </select>
        </label>
        <label className={LBL}>{t("並び替え")}
          <select className={SEL} value={sortMode} onChange={(e) => setSortMode(e.target.value as "suit" | "rank")}>
            <option value="suit">{t("スート順")}</option>
            <option value="rank">{t("数字順")}</option>
          </select>
        </label>
        <button className={BTN2} onClick={restart}>{t("リスタート")}</button>
      </div>
      <div className="text-sm">
        {winner !== null
          ? (winner === 0 ? t("あなたの勝ち！") : t("CPUの勝ち…"))
          : turn === 0 ? t("あなたのターン：出せるカードが光っている") : t("CPUのターン")}
        {msg ? `　${msg}` : ""}
      </div>
      {winner !== null && (
        <div className={CARD}>
          <div className={SECT}>{t("結果・順位")}</div>
          <div className="mt-1 flex flex-col gap-1 text-sm">
            {ranking.map((p, i) => (
              <div key={p} className="flex gap-2">
                <span className="font-bold">{i + 1}{t("位")}</span>
                <span>{p === 0 ? t("あなた") : `CPU${p}`}</span>
                <span className="text-slate-500 dark:text-slate-400">{t("残り")} {hands[p].length}{t("枚")}</span>
                {out[p] && <span className="text-red-300">{t("脱落")}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
      <div className={SECT}>{t("スート別の進み具合")}</div>
      <div className={CARD + " flex flex-col gap-1"}>
        {SV_SUITS.map((s, si) => (
          <div key={s} className="flex flex-wrap items-center gap-1">
            <span className={`w-5 font-bold ${si === 1 || si === 2 ? "text-red-400" : "text-slate-200"}`}><NamedIcon name={s} size={14} /></span>
            {Array.from({ length: high[si] - low[si] + 1 }, (_, i) => low[si] + i).map((r) => (
              <span key={r} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-900">{SV_RANKS[r]}</span>
            ))}
            <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">{Math.round(((high[si] - low[si] + 1) / 13) * 100)}%</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {sortedHand.map((c) => {
          const can = turn === 0 && winner === null && myPlayable.has(c);
          return (
            <button
              key={c}
              disabled={!can}
              onClick={() => doPlay(0, c)}
              className={`rounded px-2 py-2 text-sm font-bold ring-2 ${
                can ? "bg-amber-100 text-slate-900 ring-amber-400" : "bg-slate-100 text-slate-900 ring-transparent opacity-80"
              } ${svSuit(c) === 1 || svSuit(c) === 2 ? "text-red-600" : ""}`}
            >
              <span className={svSuit(c) === 1 || svSuit(c) === 2 ? "text-red-600" : "text-slate-900"}>
                <NamedIcon name={SV_SUITS[svSuit(c)]} size={13} />{SV_RANKS[svRank(c)]}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN2} disabled={turn !== 0 || winner !== null || myPlayable.size === 0} onClick={autoPlay}>
          {t("自動で出す")}
        </button>
        <button className={BTN} disabled={turn !== 0 || winner !== null} onClick={() => doPass(0)}>
          {t("パス")}（{t("残り")} {Math.max(0, passLimit - passes[0])}）
        </button>
      </div>
      <StatsLine stats={stats} />
      <LogPanel appId="sevens" log={log} clearLog={clearLog} />
    </div>
  );
}
/* ---------------- 6. チェス ---------------- */
type ChColor = "w" | "b";
type ChPiece = { c: ChColor; k: string } | null;
const CH_GLYPH: Record<string, string> = { K: "♚", Q: "♛", R: "♜", B: "♝", N: "♞", P: "♟" };
const CH_VAL: Record<string, number> = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 100 };
function chInit(): ChPiece[] {
  const bd: ChPiece[] = Array(64).fill(null);
  const back = ["R", "N", "B", "Q", "K", "B", "N", "R"];
  for (let c = 0; c < 8; c++) {
    bd[c] = { c: "b", k: back[c] };
    bd[8 + c] = { c: "b", k: "P" };
    bd[48 + c] = { c: "w", k: "P" };
    bd[56 + c] = { c: "w", k: back[c] };
  }
  return bd;
}
function chAttacked(bd: ChPiece[], idx: number, by: ChColor): boolean {
  const r = Math.floor(idx / 8), c = idx % 8;
  const pr = by === "w" ? r + 1 : r - 1;
  for (const dc of [-1, 1]) {
    const cc = c + dc;
    if (pr >= 0 && pr < 8 && cc >= 0 && cc < 8) {
      const p = bd[pr * 8 + cc];
      if (p && p.c === by && p.k === "P") return true;
    }
  }
  for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
    const rr = r + dr, cc = c + dc;
    if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
    const p = bd[rr * 8 + cc];
    if (p && p.c === by && p.k === "N") return true;
  }
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const rr = r + dr, cc = c + dc;
    if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
    const p = bd[rr * 8 + cc];
    if (p && p.c === by && p.k === "K") return true;
  }
  const slide = (dirs: [number, number][], kinds: string[]) => {
    for (const [dr, dc] of dirs) {
      let rr = r + dr, cc = c + dc;
      while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
        const p = bd[rr * 8 + cc];
        if (p) {
          if (p.c === by && kinds.includes(p.k)) return true;
          break;
        }
        rr += dr; cc += dc;
      }
    }
    return false;
  };
  if (slide([[1, 0], [-1, 0], [0, 1], [0, -1]], ["R", "Q"])) return true;
  if (slide([[1, 1], [1, -1], [-1, 1], [-1, -1]], ["B", "Q"])) return true;
  return false;
}
function chPseudo(bd: ChPiece[], idx: number): number[] {
  const p = bd[idx];
  if (!p) return [];
  const r = Math.floor(idx / 8), c = idx % 8;
  const out: number[] = [];
  const push = (rr: number, cc: number): boolean => {
    if (rr < 0 || rr > 7 || cc < 0 || cc > 7) return false;
    const q = bd[rr * 8 + cc];
    if (!q) { out.push(rr * 8 + cc); return true; }
    if (q.c !== p.c && q.k !== "K") out.push(rr * 8 + cc);
    return false;
  };
  if (p.k === "P") {
    const dir = p.c === "w" ? -1 : 1;
    const startRow = p.c === "w" ? 6 : 1;
    if (r + dir >= 0 && r + dir < 8 && !bd[(r + dir) * 8 + c]) {
      out.push((r + dir) * 8 + c);
      if (r === startRow && !bd[(r + 2 * dir) * 8 + c]) out.push((r + 2 * dir) * 8 + c);
    }
    for (const dc of [-1, 1]) {
      const rr = r + dir, cc = c + dc;
      if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
      const q = bd[rr * 8 + cc];
      if (q && q.c !== p.c && q.k !== "K") out.push(rr * 8 + cc);
    }
  } else if (p.k === "N") {
    for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) push(r + dr, c + dc);
  } else if (p.k === "K") {
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (dr || dc) push(r + dr, c + dc);
  } else {
    const dirs: [number, number][] =
      p.k === "R" ? [[1, 0], [-1, 0], [0, 1], [0, -1]]
      : p.k === "B" ? [[1, 1], [1, -1], [-1, 1], [-1, -1]]
      : [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    for (const [dr, dc] of dirs) {
      let rr = r + dr, cc = c + dc;
      while (push(rr, cc)) { rr += dr; cc += dc; }
    }
  }
  return out;
}
function chApply(bd: ChPiece[], from: number, to: number, promo: string = "Q"): ChPiece[] {
  const nb = [...bd];
  const p = nb[from];
  nb[to] = p;
  nb[from] = null;
  if (p && p.k === "P" && (Math.floor(to / 8) === 0 || Math.floor(to / 8) === 7)) {
    nb[to] = { c: p.c, k: promo };
  }
  return nb;
}
function chLegal(bd: ChPiece[], idx: number): number[] {
  const p = bd[idx];
  if (!p) return [];
  return chPseudo(bd, idx).filter((to) => {
    const nb = chApply(bd, idx, to);
    const king = nb.findIndex((q) => q && q.c === p.c && q.k === "K");
    return king >= 0 && !chAttacked(nb, king, p.c === "w" ? "b" : "w");
  });
}
function chAllMoves(bd: ChPiece[], color: ChColor): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  bd.forEach((p, i) => {
    if (p && p.c === color) for (const to of chLegal(bd, i)) out.push({ from: i, to });
  });
  return out;
}
function chInCheck(bd: ChPiece[], color: ChColor): boolean {
  const king = bd.findIndex((q) => q && q.c === color && q.k === "K");
  return king >= 0 && chAttacked(bd, king, color === "w" ? "b" : "w");
}
const chSq = (i: number): string => `${"abcdefgh"[i % 8]}${8 - Math.floor(i / 8)}`;
type ChSnap = { board: ChPiece[]; turn: ChColor };
export function ChessApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [board, setBoard] = useState<ChPiece[]>(() => chInit());
  const [turn, setTurn] = useState<ChColor>("w");
  const [sel, setSel] = useState<number | null>(null);
  const [mode, setMode] = useState<"cpu" | "2p">("cpu");
  const [level, setLevel] = useState<"weak" | "normal" | "strong">("normal");
  const [flip, setFlip] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [snaps, setSnaps] = useState<ChSnap[]>([]);
  const [kifu, setKifu] = useState<string[]>([]);
  const [promo, setPromo] = useState<{ from: number; to: number } | null>(null);
  const { stats, recordResult } = useGameStats("chess");
  const { log, addLog, clearLog } = useGameLog("chess");
  const recordedRef = useRef(false);
  const targets = sel !== null ? chLegal(board, sel) : [];
  const checked = chInCheck(board, turn);
  const capturedBy = (color: ChColor): string[] => {
    const init: Record<string, number> = { P: 8, N: 2, B: 2, R: 2, Q: 1, K: 1 };
    const enemy: ChColor = color === "w" ? "b" : "w";
    const out: string[] = [];
    for (const k of ["Q", "R", "B", "N", "P"]) {
      const have = board.filter((p) => p && p.c === enemy && p.k === k).length;
      for (let i = 0; i < init[k] - have; i++) out.push(k);
    }
    return out;
  };
  const matDiff = board.reduce((s, p) => (p ? s + (p.c === "w" ? CH_VAL[p.k] : -CH_VAL[p.k]) : s), 0) - 0;
  const matLabel = matDiff === 0 ? "±0" : matDiff > 0 ? `+${matDiff}` : `${matDiff}`;
  const finishIfEnd = (bd: ChPiece[], next: ChColor): boolean => {
    if (chAllMoves(bd, next).length > 0) return false;
    if (chInCheck(bd, next)) {
      setResult(next === "w" ? t("チェックメイト！黒の勝ち") : t("チェックメイト！白の勝ち"));
      if (mode === "cpu" && !recordedRef.current) {
        recordedRef.current = true;
        recordResult(next === "b" ? "win" : "lose");
        addLog(next === "b" ? "勝利" : "敗北", null);
      }
    } else {
      setResult(t("ステイルメイト…引き分け"));
      if (mode === "cpu" && !recordedRef.current) {
        recordedRef.current = true;
        recordResult("draw");
        addLog("引き分け", null);
      }
    }
    return true;
  };
  const doMove = (from: number, to: number, promoKind: string = "Q") => {
    const piece = board[from];
    if (!piece) return;
    setSnaps((prev) => [...prev, { board, turn }]);
    const nb = chApply(board, from, to, promoKind);
    const promoted = piece.k === "P" && (Math.floor(to / 8) === 0 || Math.floor(to / 8) === 7);
    setKifu((prev) => [...prev, `${promoted ? promoKind : piece.k} ${chSq(from)}→${chSq(to)}`]);
    const next: ChColor = turn === "w" ? "b" : "w";
    setBoard(nb);
    setSel(null);
    setPromo(null);
    setTurn(next);
    fx(560, 0.06, "sine", 0.09);
    finishIfEnd(nb, next);
  };
  useEffect(() => {
    if (mode !== "cpu" || turn !== "b" || result) return;
    const id = setTimeout(() => {
      const moves = chAllMoves(board, "b");
      if (!moves.length) return;
      let pick: { from: number; to: number };
      if (level === "weak") {
        pick = moves[Math.floor(Math.random() * moves.length)];
      } else if (level === "strong") {
        let best = -Infinity;
        let bestMoves: { from: number; to: number }[] = [];
        for (const m of moves) {
          const capVal = board[m.to] ? CH_VAL[board[m.to]?.k ?? "P"] : 0;
          const nb = chApply(board, m.from, m.to);
          const moved = nb[m.to];
          const danger = moved && chAttacked(nb, m.to, "w") ? CH_VAL[moved.k] : 0;
          const promoBonus = moved && board[m.from]?.k === "P" && Math.floor(m.to / 8) === 7 ? 9 : 0;
          const score = capVal * 10 - danger * 8 + promoBonus + Math.random() * 0.01;
          if (score > best) { best = score; bestMoves = [m]; }
          else if (score === best) bestMoves.push(m);
        }
        pick = bestMoves[Math.floor(Math.random() * bestMoves.length)];
      } else {
        const captures = moves.filter((m) => board[m.to]);
        if (captures.length) {
          captures.sort((a, b) => (CH_VAL[board[b.to]?.k ?? "P"] ?? 0) - (CH_VAL[board[a.to]?.k ?? "P"] ?? 0));
          const bestVal = CH_VAL[board[captures[0].to]?.k ?? "P"] ?? 0;
          const top = captures.filter((m) => (CH_VAL[board[m.to]?.k ?? "P"] ?? 0) === bestVal);
          pick = top[Math.floor(Math.random() * top.length)];
        } else {
          pick = moves[Math.floor(Math.random() * moves.length)];
        }
      }
      doMove(pick.from, pick.to);
    }, 700);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, mode, result, board, level]);
  const click = (idx: number) => {
    if (result || promo) return;
    if (mode === "cpu" && turn === "b") return;
    const p = board[idx];
    if (sel !== null && targets.includes(idx)) {
      const piece = board[sel];
      if (piece && piece.k === "P" && (Math.floor(idx / 8) === 0 || Math.floor(idx / 8) === 7)) {
        setPromo({ from: sel, to: idx });
        return;
      }
      doMove(sel, idx);
      return;
    }
    if (p && p.c === turn) { setSel(idx === sel ? null : idx); fx(700, 0.04, "sine", 0.06); }
    else setSel(null);
  };
  const undo = () => {
    if (result || promo || snaps.length === 0) return;
    const n = mode === "cpu" ? Math.min(2, snaps.length) : 1;
    const target = snaps[snaps.length - n];
    setSnaps((prev) => prev.slice(0, prev.length - n));
    setKifu((prev) => prev.slice(0, Math.max(0, prev.length - n)));
    setBoard(target.board);
    setTurn(target.turn);
    setSel(null);
    fx(500, 0.05, "sine", 0.07);
  };
  const resign = () => {
    if (result) return;
    if (mode === "cpu") {
      setResult(t("投了した。黒の勝ち"));
      if (!recordedRef.current) {
        recordedRef.current = true;
        recordResult("lose");
        addLog(t("敗北"), null);
      }
    } else {
      setResult(turn === "w" ? t("投了した。黒の勝ち") : t("投了した。白の勝ち"));
    }
    setPromo(null);
    setSel(null);
  };
  const restart = (m = mode) => {
    setBoard(chInit());
    setTurn("w");
    setSel(null);
    setResult(null);
    setSnaps([]);
    setKifu([]);
    setPromo(null);
    recordedRef.current = false;
    setMode(m);
  };
  const order: number[] = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) order.push((flip ? 7 - r : r) * 8 + (flip ? 7 - c : c));
  return (
    <div className={ROOT}>
      <Head id="chess" icon="♞" title={t("チェス")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("合法手だけ動かせる本格派。CPUは取れる駒を優先する。キャスリングとアンパッサンは省略、ポーン昇格は自動でクイーン。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("手番")} v={result ?? (turn === "w" ? t("白") : t("黒"))} />
        <Kpi k={t("駒得の差")} v={matLabel} />
        <Kpi k={t("手数")} v={String(kifu.length)} />
        <Kpi k={t("取った駒")} v={`${capturedBy("w").length} / ${capturedBy("b").length}`} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Tabs value={mode} onChange={restart} items={[
          { value: "cpu", label: t("CPU対戦") },
          { value: "2p", label: t("2人対戦") },
        ]} />
        <select className={SEL} value={level} onChange={(e) => setLevel(e.target.value as "weak" | "normal" | "strong")} aria-label={t("CPUの強さ")}>
          <option value="weak">{t("よわい")}</option>
          <option value="normal">{t("ふつう")}</option>
          <option value="strong">{t("つよい")}</option>
        </select>
        <button className={BTN2} onClick={() => restart()}>{t("リスタート")}</button>
        <button className={BTN2} onClick={undo} disabled={!!result || snaps.length === 0}>{t("待った")}</button>
        <button className={BTN2} onClick={() => setFlip((v) => !v)}>{t("盤面反転")}</button>
        <button className={BTN2} onClick={resign} disabled={!!result}>{t("投了")}</button>
      </div>
      <div className="text-sm">
        {result ?? (turn === "w" ? t("白の番") : t("黒の番"))}
        {!result && checked && <span className="font-bold text-red-400">　{t("チェック！")}</span>}
      </div>
      <div className="mx-auto grid w-full max-w-[360px] grid-cols-8 overflow-hidden rounded ring-1 ring-slate-600">
        {order.map((i) => {
          const p = board[i];
          const r = Math.floor(i / 8), c = i % 8;
          const dark = (r + c) % 2 === 1;
          const isSel = sel === i;
          const isTarget = targets.includes(i);
          return (
            <button
              key={i}
              onClick={() => click(i)}
              className="flex aspect-square items-center justify-center text-[22px] sm:text-[26px]"
              style={{
                backgroundColor: isSel ? "#f59e0b" : isTarget ? (dark ? "#65a30d" : "#a3e635") : dark ? "#779952" : "#edeed2",
                color: p?.c === "w" ? "#ffffff" : "#111827",
                textShadow: p?.c === "w" ? "0 0 3px #000, 0 0 3px #000" : "0 0 2px #fff",
              }}
            >
              {p ? CH_GLYPH[p.k] : isTarget ? "·" : ""}
            </button>
          );
        })}
      </div>
      {promo && (
        <div className={CARD}>
          <div className={SECT}>{t("昇格する駒を選ぶ")}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {(["Q", "R", "B", "N"] as const).map((k) => (
              <button key={k} className={BTN} onClick={() => doMove(promo.from, promo.to, k)}>{CH_GLYPH[k]} {k}</button>
            ))}
            <button className={BTN2} onClick={() => setPromo(null)}>{t("やめる")}</button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-3 text-sm">
        <span>{t("白が取った駒")}: {capturedBy("w").map((k) => CH_GLYPH[k]).join(" ") || "—"}</span>
        <span>{t("黒が取った駒")}: {capturedBy("b").map((k) => CH_GLYPH[k]).join(" ") || "—"}</span>
      </div>
      <div className={CARD}>
        <div className="mb-2 flex items-center gap-2">
          <span className={SECT}>{t("棋譜")}</span>
          <button className={BTN2} onClick={() => saveTextFile("chess-kifu.txt", kifu.map((s, i) => `${i + 1}. ${s}`).join("\n"))} disabled={kifu.length === 0}>{t("棋譜を保存")}</button>
        </div>
        {kifu.length === 0
          ? <div className="text-xs text-slate-500 dark:text-slate-400">{t("まだ手がありません")}</div>
          : (
            <div className="flex max-h-32 flex-wrap gap-x-3 gap-y-1 overflow-y-auto text-xs text-slate-600 dark:text-slate-300">
              {kifu.map((s, i) => <span key={i}>{i + 1}. {s}</span>)}
            </div>
          )}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("白が手前、黒が奥。光ったマスが移動先。")}</div>
      <StatsLine stats={stats} />
      <LogPanel appId="chess" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 7. チェッカー ---------------- */
type CkMove = { from: number; path: number[]; caps: number[] };
function ckDirs(v: number): [number, number][] {
  if (v === 1) return [[-1, -1], [-1, 1]];
  if (v === 3) return [[1, -1], [1, 1]];
  return [[-1, -1], [-1, 1], [1, -1], [1, 1]];
}
function ckJumps(bd: number[], idx: number): CkMove[] {
  const v = bd[idx];
  if (!v) return [];
  const color = v === 1 || v === 2 ? 1 : 3;
  const r = Math.floor(idx / 8), c = idx % 8;
  const out: CkMove[] = [];
  const dirs: [number, number][] = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of dirs) {
    const mr = r + dr, mc = c + dc, lr = r + 2 * dr, lc = c + 2 * dc;
    if (lr < 0 || lr > 7 || lc < 0 || lc > 7) continue;
    const mid = bd[mr * 8 + mc];
    const land = bd[lr * 8 + lc];
    const midColor = mid === 1 || mid === 2 ? 1 : mid === 3 || mid === 4 ? 3 : 0;
    if (mid && midColor !== color && land === 0) out.push({ from: idx, path: [lr * 8 + lc], caps: [mr * 8 + mc] });
  }
  return out;
}
function ckMovesFor(bd: number[], idx: number): CkMove[] {
  const jumps = ckJumps(bd, idx);
  if (jumps.length) return jumps;
  const v = bd[idx];
  if (!v) return [];
  const r = Math.floor(idx / 8), c = idx % 8;
  const out: CkMove[] = [];
  for (const [dr, dc] of ckDirs(v)) {
    const rr = r + dr, cc = c + dc;
    if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
    if (bd[rr * 8 + cc] === 0) out.push({ from: idx, path: [rr * 8 + cc], caps: [] });
  }
  return out;
}
function ckAllMoves(bd: number[], color: 1 | 3): CkMove[] {
  let jumps: CkMove[] = [];
  let steps: CkMove[] = [];
  bd.forEach((v, i) => {
    const col = v === 1 || v === 2 ? 1 : v === 3 || v === 4 ? 3 : 0;
    if (col !== color) return;
    jumps = jumps.concat(ckJumps(bd, i));
    steps = steps.concat(ckMovesFor(bd, i).filter((m) => m.caps.length === 0));
  });
  return jumps.length ? jumps : steps;
}
function ckInit(): number[] {
  const bd = Array(64).fill(0);
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    if ((r + c) % 2 !== 1) continue;
    if (r < 3) bd[r * 8 + c] = 3;
    if (r > 4) bd[r * 8 + c] = 1;
  }
  return bd;
}
function ckApplyOnce(bd: number[], m: CkMove): number[] {
  const nb = [...bd];
  let v = nb[m.from];
  nb[m.from] = 0;
  for (const cap of m.caps) nb[cap] = 0;
  const to = m.path[m.path.length - 1];
  const tr = Math.floor(to / 8);
  if (v === 1 && tr === 0) v = 2;
  if (v === 3 && tr === 7) v = 4;
  nb[to] = v;
  return nb;
}
const ckSq = (i: number): string => `${"abcdefgh"[i % 8]}${8 - Math.floor(i / 8)}`;
const ckVal = (bd: number[], color: 1 | 3): number =>
  bd.reduce((s, v) => {
    const col = v === 1 || v === 2 ? 1 : v === 3 || v === 4 ? 3 : 0;
    if (col !== color) return s;
    return s + (v === 2 || v === 4 ? 3 : 1);
  }, 0);
type CkSnap = { board: number[]; turn: 1 | 3 };
export function CheckersApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [board, setBoard] = useState<number[]>(() => ckInit());
  const [turn, setTurn] = useState<1 | 3>(1);
  const [sel, setSel] = useState<number | null>(null);
  const [chain, setChain] = useState<number | null>(null);
  const [winner, setWinner] = useState<string | null>(null);
  const [mode, setMode] = useState<"cpu" | "2p">("cpu");
  const [level, setLevel] = useState<"weak" | "normal" | "strong">("normal");
  const [snaps, setSnaps] = useState<CkSnap[]>([]);
  const [kifu, setKifu] = useState<string[]>([]);
  const { stats, recordResult } = useGameStats("checkers");
  const { log, addLog, clearLog } = useGameLog("checkers");
  const recordedRef = useRef(false);
  const isHumanTurn = !winner && (mode === "2p" || turn === 1);
  const turnMoves = isHumanTurn ? ckAllMoves(board, turn) : [];
  const selMoves = sel !== null ? turnMoves.filter((m) => m.from === sel) : [];
  const movable = new Set(turnMoves.map((m) => m.from));
  const redCount = board.filter((v) => v === 1 || v === 2).length;
  const blackCount = board.filter((v) => v === 3 || v === 4).length;
  const endCheck = (bd: number[], next: 1 | 3): boolean => {
    const hasPiece = bd.some((v) => (next === 1 ? v === 1 || v === 2 : v === 3 || v === 4));
    if (!hasPiece || ckAllMoves(bd, next).length === 0) {
      const winnerColor: 1 | 3 = next === 3 ? 1 : 3;
      if (mode === "cpu") {
        const youWin = winnerColor === 1;
        setWinner(youWin ? t("あなたの勝ち！") : t("CPUの勝ち…"));
        if (!recordedRef.current) {
          recordedRef.current = true;
          recordResult(youWin ? "win" : "lose");
          addLog(youWin ? "勝利" : "敗北", null);
        }
      } else {
        setWinner(winnerColor === 1 ? t("赤の勝ち！") : t("黒の勝ち！"));
      }
      return true;
    }
    return false;
  };
  const noteMove = (m: CkMove) => {
    const to = m.path[m.path.length - 1];
    setKifu((prev) => [...prev, `${ckSq(m.from)}${m.caps.length ? "×" : "→"}${ckSq(to)}`]);
  };
  const humanMove = (m: CkMove) => {
    if (chain === null) setSnaps((prev) => [...prev, { board, turn }]);
    noteMove(m);
    const nb = ckApplyOnce(board, m);
    const to = m.path[m.path.length - 1];
    fx(600, 0.06, "sine", 0.09);
    const promoted = (board[m.from] === 1 && Math.floor(to / 8) === 0) || (board[m.from] === 3 && Math.floor(to / 8) === 7);
    if (m.caps.length && !promoted && ckJumps(nb, to).length) {
      setBoard(nb);
      setSel(to);
      setChain(to);
      return;
    }
    setBoard(nb);
    setSel(null);
    setChain(null);
    const next: 1 | 3 = turn === 1 ? 3 : 1;
    if (!endCheck(nb, next)) setTurn(next);
  };
  useEffect(() => {
    if (mode !== "cpu" || turn !== 3 || winner) return;
    const id = setTimeout(() => {
      let bd = board;
      const moves = ckAllMoves(bd, 3);
      if (!moves.length) return;
      const pickMove = (bdNow: number[], ms: CkMove[]): CkMove => {
        if (level === "strong") {
          let best = -Infinity;
          let bestMs: CkMove[] = [];
          for (const cand of ms) {
            const after = ckApplyOnce(bdNow, cand);
            const to = cand.path[cand.path.length - 1];
            const gain = ckVal(after, 3) - ckVal(bdNow, 3) + (ckVal(bdNow, 1) - ckVal(after, 1));
            const advance = Math.floor(to / 8) / 7;
            const score = gain * 10 + advance + Math.random() * 0.01;
            if (score > best) { best = score; bestMs = [cand]; }
            else if (score === best) bestMs.push(cand);
          }
          return bestMs[Math.floor(Math.random() * bestMs.length)];
        }
        return ms[Math.floor(Math.random() * ms.length)];
      };
      setSnaps((prev) => [...prev, { board, turn }]);
      let m = pickMove(bd, moves);
      noteMove(m);
      let wasKing = bd[m.from] === 4;
      bd = ckApplyOnce(bd, m);
      let guard = 0;
      while (m.caps.length && guard < 8) {
        const to = m.path[m.path.length - 1];
        if (!wasKing && bd[to] === 4) break;
        const more = ckJumps(bd, to);
        if (!more.length) break;
        m = level === "weak" ? more[Math.floor(Math.random() * more.length)] : pickMove(bd, more);
        noteMove(m);
        wasKing = bd[m.from] === 4;
        bd = ckApplyOnce(bd, m);
        guard++;
      }
      fx(440, 0.06, "sine", 0.08);
      setBoard(bd);
      if (!endCheck(bd, 1)) setTurn(1);
    }, 800);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, winner, board, mode, level]);
  const click = (idx: number) => {
    if (!isHumanTurn) return;
    const target = selMoves.find((m) => m.path[m.path.length - 1] === idx);
    if (target) { humanMove(target); return; }
    if (chain !== null) return;
    const v = board[idx];
    const col = v === 1 || v === 2 ? 1 : v === 3 || v === 4 ? 3 : 0;
    if (col === turn && turnMoves.some((m) => m.from === idx)) {
      setSel(idx === sel ? null : idx);
      fx(700, 0.04, "sine", 0.06);
    }
  };
  const undo = () => {
    if (winner || chain !== null || snaps.length === 0) return;
    const n = Math.min(2, snaps.length);
    const target = snaps[snaps.length - n];
    setSnaps((prev) => prev.slice(0, prev.length - n));
    setKifu((prev) => prev.slice(0, Math.max(0, prev.length - n)));
    setBoard(target.board);
    setTurn(target.turn);
    setSel(null);
    setChain(null);
    fx(500, 0.05, "sine", 0.07);
  };
  const resign = () => {
    if (winner) return;
    if (mode === "cpu") {
      setWinner(t("CPUの勝ち…"));
      if (!recordedRef.current) {
        recordedRef.current = true;
        recordResult("lose");
        addLog(t("敗北"), null);
      }
    } else {
      setWinner(turn === 1 ? t("黒の勝ち！") : t("赤の勝ち！"));
    }
  };
  const restart = (m = mode) => {
    setBoard(ckInit());
    setTurn(1); setSel(null); setChain(null); setWinner(null);
    setSnaps([]); setKifu([]);
    recordedRef.current = false;
    setMode(m);
  };
  const dests = new Set(selMoves.map((m) => m.path[m.path.length - 1]));
  return (
    <div className={ROOT}>
      <Head id="checkers" icon="circle" title={t("チェッカー")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("斜めに進み、相手の駒を飛び越えて取る。取れる時は必ず取るルール（強制ジャンプ）、奥まで行くとキングになる。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("手番")} v={winner ?? (turn === 1 ? t("赤") : t("黒"))} />
        <Kpi k={t("赤が取った駒")} v={String(12 - blackCount)} />
        <Kpi k={t("黒が取った駒")} v={String(12 - redCount)} />
        <Kpi k={t("手数")} v={String(kifu.length)} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Tabs value={mode} onChange={restart} items={[
          { value: "cpu", label: t("CPU対戦") },
          { value: "2p", label: t("2人対戦") },
        ]} />
        <select className={SEL} value={level} onChange={(e) => setLevel(e.target.value as "weak" | "normal" | "strong")} aria-label={t("CPUの強さ")}>
          <option value="weak">{t("よわい")}</option>
          <option value="normal">{t("ふつう")}</option>
          <option value="strong">{t("つよい")}</option>
        </select>
        <span>{winner ?? (mode === "2p" ? (turn === 1 ? t("赤のターン") : t("黒のターン")) : turn === 1 ? t("あなたのターン") : t("CPUのターン"))}</span>
        {chain !== null && <span className="font-bold text-amber-600 dark:text-amber-300">{t("連続ジャンプ！続けて取れる")}</span>}
        <button className={BTN2} onClick={() => restart()}>{t("リスタート")}</button>
        <button className={BTN2} onClick={undo} disabled={!!winner || chain !== null || snaps.length === 0}>{t("待った")}</button>
        <button className={BTN2} onClick={resign} disabled={!!winner}>{t("投了")}</button>
      </div>
      <div className="mx-auto grid w-full max-w-[360px] grid-cols-8 overflow-hidden rounded ring-1 ring-slate-600">
        {board.map((v, i) => {
          const r = Math.floor(i / 8), c = i % 8;
          const dark = (r + c) % 2 === 1;
          const isSel = sel === i;
          const isDest = dests.has(i);
          const canMove = isHumanTurn && movable.has(i) && chain === null;
          return (
            <button
              key={i}
              onClick={() => click(i)}
              className="flex aspect-square items-center justify-center"
              style={{ backgroundColor: isSel ? "#f59e0b" : isDest ? "#65a30d" : dark ? "#92600f" : "#e7c88a" }}
            >
              {v !== 0 && (
                <span
                  className="flex items-center justify-center rounded-full text-[11px] font-bold ring-2"
                  style={{
                    width: "78%", height: "78%",
                    backgroundColor: v === 1 || v === 2 ? "#dc2626" : "#1f2937",
                    color: "#fff",
                    borderColor: "rgba(255,255,255,0.5)",
                    boxShadow: canMove ? "0 0 0 3px #fde68a, inset 0 0 0 2px rgba(255,255,255,0.35)" : "inset 0 0 0 2px rgba(255,255,255,0.35)",
                  }}
                >
                  {v === 2 || v === 4 ? "★" : ""}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("棋譜")}</div>
        {kifu.length === 0
          ? <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("まだ手がありません")}</div>
          : (
            <div className="mt-1 flex max-h-32 flex-wrap gap-x-3 gap-y-1 overflow-y-auto text-xs text-slate-600 dark:text-slate-300">
              {kifu.map((s, i) => <span key={i}>{i + 1}. {s}</span>)}
            </div>
          )}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{<I18nText jp={"赤があなた、黒がCPU。[[icon:star]]はキング。"} />}</div>
      <StatsLine stats={stats} />
      <LogPanel appId="checkers" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 8. マンカラ ---------------- */
function mcInit(per: number = 4): number[] {
  return [per, per, per, per, per, per, 0, per, per, per, per, per, per, 0];
}
function mcSideEmpty(bd: number[], side: 0 | 1): boolean {
  const start = side === 0 ? 0 : 7;
  return bd.slice(start, start + 6).every((v) => v === 0);
}
function mcMove(bd: number[], pit: number, side: 0 | 1): { bd: number[]; again: boolean } {
  const nb = [...bd];
  const store = side === 0 ? 6 : 13;
  const oppStore = side === 0 ? 13 : 6;
  let stones = nb[pit];
  nb[pit] = 0;
  let i = pit;
  while (stones > 0) {
    i = (i + 1) % 14;
    if (i === oppStore) continue;
    nb[i]++;
    stones--;
  }
  const again = i === store;
  const ownStart = side === 0 ? 0 : 7;
  if (!again && i >= ownStart && i < ownStart + 6 && nb[i] === 1) {
    const opp = 12 - i;
    if (nb[opp] > 0) {
      nb[store] += nb[opp] + 1;
      nb[opp] = 0;
      nb[i] = 0;
    }
  }
  return { bd: nb, again };
}
function mcLastPit(bd: number[], pit: number, side: 0 | 1): number {
  const oppStore = side === 0 ? 13 : 6;
  let stones = bd[pit];
  let i = pit;
  while (stones > 0) {
    i = (i + 1) % 14;
    if (i === oppStore) continue;
    stones--;
  }
  return i;
}
function mcFinish(bd: number[]): number[] {
  const nb = [...bd];
  if (mcSideEmpty(nb, 0) || mcSideEmpty(nb, 1)) {
    nb[6] += nb.slice(0, 6).reduce((s, v) => s + v, 0);
    nb[13] += nb.slice(7, 13).reduce((s, v) => s + v, 0);
    for (let i = 0; i < 6; i++) nb[i] = 0;
    for (let i = 7; i < 13; i++) nb[i] = 0;
  }
  return nb;
}
type McSnap = { board: number[]; turn: 0 | 1; msg: string };
export function MancalaApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [per, setPer] = useState(4);
  const [board, setBoard] = useState<number[]>(() => mcInit(4));
  const [turn, setTurn] = useState<0 | 1>(0);
  const [msg, setMsg] = useState("");
  const [winner, setWinner] = useState<string | null>(null);
  const [mode, setMode] = useState<"cpu" | "2p">("cpu");
  const [level, setLevel] = useState<"weak" | "normal" | "strong">("normal");
  const [snaps, setSnaps] = useState<McSnap[]>([]);
  const [moveLog, setMoveLog] = useState<string[]>([]);
  const [preview, setPreview] = useState<number | null>(null);
  const { stats, recordResult } = useGameStats("mancala");
  const { log, addLog, clearLog } = useGameLog("mancala");
  const recordedRef = useRef(false);
  const turnStartRef = useRef(true);
  const isHumanTurn = !winner && (mode === "2p" || turn === 0);
  const sideName = (s: 0 | 1): string =>
    mode === "2p" ? (s === 0 ? t("プレイヤー1") : t("プレイヤー2")) : s === 0 ? t("あなた") : "CPU";
  const settle = (bd: number[], nextTurn: 0 | 1) => {
    if (mcSideEmpty(bd, 0) || mcSideEmpty(bd, 1)) {
      const fin = mcFinish(bd);
      setBoard(fin);
      const w = fin[6] > fin[13] ? 0 : fin[6] < fin[13] ? 1 : -1;
      if (mode === "cpu") {
        setWinner(w === 0 ? t("あなたの勝ち！") : w === 1 ? t("CPUの勝ち…") : t("引き分け"));
        if (!recordedRef.current) {
          recordedRef.current = true;
          recordResult(w === 0 ? "win" : w === 1 ? "lose" : "draw");
          addLog(w === 0 ? "勝利" : w === 1 ? "敗北" : "引き分け", fin[6]);
        }
      } else {
        setWinner(w === 0 ? t("プレイヤー1の勝ち！") : w === 1 ? t("プレイヤー2の勝ち！") : t("引き分け"));
      }
      return;
    }
    if (nextTurn !== turn) turnStartRef.current = true;
    setTurn(nextTurn);
  };
  const doPlay = (pit: number, side: 0 | 1) => {
    if (turnStartRef.current) {
      setSnaps((prev) => [...prev, { board, turn, msg }]);
      turnStartRef.current = false;
    }
    const { bd, again } = mcMove(board, pit, side);
    setMoveLog((prev) => [...prev, `${sideName(side)}: ${t("穴")} ${side === 0 ? pit + 1 : pit - 6}`]);
    setBoard(bd);
    fx(side === 0 ? 600 : 440, 0.06, "sine", 0.09);
    setMsg(again ? (side === 0 ? t("ゴールに入ったのでもう一度！") : t("CPUはゴールでもう一度")) : "");
    if (!again) turnStartRef.current = true;
    settle(bd, again ? side : (side === 0 ? 1 : 0));
  };
  const play = (pit: number) => {
    if (!isHumanTurn || board[pit] === 0) return;
    const side = turn;
    const start = side === 0 ? 0 : 7;
    if (pit < start || pit >= start + 6) return;
    if (preview !== pit) { setPreview(pit); fx(700, 0.04, "sine", 0.06); return; }
    setPreview(null);
    doPlay(pit, side);
  };
  useEffect(() => {
    if (mode !== "cpu" || turn !== 1 || winner) return;
    const id = setTimeout(() => {
      let bestPit = -1;
      if (level === "weak") {
        const opts: number[] = [];
        for (let p = 7; p < 13; p++) if (board[p] > 0) opts.push(p);
        if (opts.length) bestPit = opts[Math.floor(Math.random() * opts.length)];
      } else if (level === "strong") {
        let bestScore = -Infinity;
        for (let p = 7; p < 13; p++) {
          if (board[p] === 0) continue;
          let bdNow = board;
          let againNow = true;
          let guard = 0;
          let score = 0;
          while (againNow && guard < 6) {
            let bp = -1;
            let bs = -Infinity;
            for (let q = 7; q < 13; q++) {
              if (bdNow[q] === 0) continue;
              const r = mcMove(bdNow, q, 1);
              const s = (r.bd[13] - bdNow[13]) * 10 + (r.again ? 3 : 0) + Math.random() * 0.01;
              if (s > bs) { bs = s; bp = q; }
            }
            if (bp < 0) break;
            const r = mcMove(bdNow, bp, 1);
            score += r.bd[13] - bdNow[13];
            bdNow = r.bd;
            againNow = r.again;
            guard++;
            if (mcSideEmpty(bdNow, 0) || mcSideEmpty(bdNow, 1)) break;
          }
          const fin = mcFinish(bdNow);
          const total = (fin[13] - fin[6]) + score * 0.1 + Math.random() * 0.01;
          if (total > bestScore) { bestScore = total; bestPit = p; }
        }
      } else {
        let bestScore = -Infinity;
        for (let p = 7; p < 13; p++) {
          if (board[p] === 0) continue;
          const { bd, again } = mcMove(board, p, 1);
          const score = bd[13] - board[13] + (again ? 3 : 0) + Math.random() * 0.5;
          if (score > bestScore) { bestScore = score; bestPit = p; }
        }
      }
      if (bestPit < 0) return;
      doPlay(bestPit, 1);
    }, 800);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, winner, board, mode, level]);
  const undo = () => {
    if (winner || snaps.length === 0) return;
    const n = mode === "cpu" ? Math.min(2, snaps.length) : 1;
    const target = snaps[snaps.length - n];
    setSnaps((prev) => prev.slice(0, prev.length - n));
    setBoard(target.board);
    setTurn(target.turn);
    setMsg(target.msg);
    setPreview(null);
    turnStartRef.current = true;
    fx(500, 0.05, "sine", 0.07);
  };
  const resign = () => {
    if (winner) return;
    if (mode === "cpu") {
      setWinner(t("CPUの勝ち…"));
      if (!recordedRef.current) {
        recordedRef.current = true;
        recordResult("lose");
        addLog(t("敗北"), board[6]);
      }
    } else {
      setWinner(turn === 0 ? t("プレイヤー2の勝ち！") : t("プレイヤー1の勝ち！"));
    }
  };
  const restart = (m = mode, perN = per) => {
    setBoard(mcInit(perN));
    setTurn(0); setMsg(""); setWinner(null);
    setSnaps([]); setMoveLog([]); setPreview(null);
    turnStartRef.current = true;
    recordedRef.current = false;
    setMode(m);
    setPer(perN);
  };
  const previewInfo = (() => {
    if (preview === null || !isHumanTurn || board[preview] === 0) return null;
    const side = turn;
    const last = mcLastPit(board, preview, side);
    const store = side === 0 ? 6 : 13;
    const { bd, again } = mcMove(board, preview, side);
    const captured = bd[store] - board[store] > (again ? 1 : 0) && !again && last !== store;
    const text = again
      ? t("ゴールに入る")
      : captured
        ? t("向かいを取れる")
        : `${t("最後の石は")} ${last === 6 || last === 13 ? t("ゴール") : `${t("穴")} ${last < 6 ? last + 1 : last - 6}`}`;
    return { last, text };
  })();
  const pitBtn = (i: number, mine: boolean) => {
    const clickable = isHumanTurn && mine && board[i] !== 0;
    const isPreview = preview === i;
    const isLast = previewInfo !== null && previewInfo.last === i;
    return (
      <button
        key={i}
        disabled={!clickable}
        onClick={() => clickable && play(i)}
        className={`flex h-14 flex-col items-center justify-center rounded-xl ring-1 ${
          isLast ? "bg-emerald-700 ring-emerald-300" : isPreview ? "bg-amber-700 ring-amber-300" : mine ? "bg-amber-900/70 ring-amber-500 hover:bg-amber-800 disabled:opacity-60" : "bg-slate-800 ring-slate-600"
        }`}
      >
        <span className="text-base font-bold">{board[i]}</span>
        <span className="text-[10px] text-slate-600 dark:text-slate-300">{"●".repeat(Math.min(board[i], 8))}</span>
      </button>
    );
  };
  return (
    <div className={ROOT}>
      <Head id="mancala" icon="🪨" title={t("マンカラ")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("カラハ方式。穴の石を全部つかみ、反時計回りに1個ずつ配る。最後がゴールならもう一回、自分の空の穴なら向かいの石を取れる。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("あなたのゴール")} v={String(board[6])} />
        <Kpi k={mode === "2p" ? t("プレイヤー2のゴール") : t("CPUのゴール")} v={String(board[13])} />
        <Kpi k={t("手番")} v={winner ?? sideName(turn)} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Tabs value={mode} onChange={restart} items={[
          { value: "cpu", label: t("CPU対戦") },
          { value: "2p", label: t("2人対戦") },
        ]} />
        <select className={SEL} value={level} onChange={(e) => setLevel(e.target.value as "weak" | "normal" | "strong")} aria-label={t("CPUの強さ")}>
          <option value="weak">{t("よわい")}</option>
          <option value="normal">{t("ふつう")}</option>
          <option value="strong">{t("つよい")}</option>
        </select>
        <select className={SEL} value={per} onChange={(e) => restart(mode, Number(e.target.value))} aria-label={t("初期の石数")}>
          {[3, 4, 5, 6].map((n) => <option key={n} value={n}>{t("石")} {n}{t("個")}</option>)}
        </select>
        <span>{winner ?? (turn === 0 ? (mode === "2p" ? t("プレイヤー1のターン") : t("あなたのターン")) : mode === "2p" ? t("プレイヤー2のターン") : t("CPUのターン"))}</span>
        {msg && <span className="text-amber-600 dark:text-amber-300">{msg}</span>}
        <button className={BTN2} onClick={() => restart()}>{t("リスタート")}</button>
        <button className={BTN2} onClick={undo} disabled={!!winner || snaps.length === 0}>{t("待った")}</button>
        <button className={BTN2} onClick={resign} disabled={!!winner}>{t("投了")}</button>
      </div>
      <div className="mx-auto flex w-full max-w-[430px] items-stretch gap-1.5">
        <div className="flex w-12 flex-col items-center justify-center rounded-xl bg-sky-900/70 ring-1 ring-sky-500">
          <span className="text-[10px] text-slate-600 dark:text-slate-300">{mode === "2p" ? t("プレイヤー2") : "CPU"}</span>
          <span className="text-lg font-bold">{board[13]}</span>
        </div>
        <div className="grid flex-1 grid-cols-6 gap-1.5">
          {[12, 11, 10, 9, 8, 7].map((i) => pitBtn(i, turn === 1))}
          {[0, 1, 2, 3, 4, 5].map((i) => pitBtn(i, turn === 0))}
        </div>
        <div className="flex w-12 flex-col items-center justify-center rounded-xl bg-amber-900/80 ring-1 ring-amber-400">
          <span className="text-[10px] text-slate-200">{mode === "2p" ? t("プレイヤー1") : t("あなた")}</span>
          <span className="text-lg font-bold">{board[6]}</span>
        </div>
      </div>
      {previewInfo && (
        <div className="text-center text-sm text-emerald-300">
          {previewInfo.text}　<span className="text-slate-500 dark:text-slate-400">{t("もう一度タップで実行")}</span>
        </div>
      )}
      <div className={CARD}>
        <div className={SECT}>{t("着手ログ")}</div>
        {moveLog.length === 0
          ? <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("まだ手がありません")}</div>
          : (
            <div className="mt-1 flex max-h-32 flex-col gap-1 overflow-y-auto text-xs text-slate-600 dark:text-slate-300">
              {moveLog.slice(-12).map((s, i) => <div key={i}>{s}</div>)}
            </div>
          )}
      </div>
      <div className="text-center text-xs text-slate-500 dark:text-slate-400">{t("下の段があなたの穴。タップで石を配る。")}</div>
      <StatsLine stats={stats} />
      <LogPanel appId="mancala" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 9. ドミノシミュレータ ---------------- */
const DM_DIRS: Record<string, [number, number]> = {
  right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1],
};
type DmSlot = { cols: number; rows: number; cells: number[] };
export function DominosimApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [cols, setCols] = useState(10);
  const [rows, setRows] = useState(7);
  const [placed, setPlaced] = useState<Set<number>>(new Set());
  const [fallen, setFallen] = useState<Set<number>>(new Set());
  const [dir, setDir] = useState("right");
  const [mode, setMode] = useState<"place" | "topple">("place");
  const [order, setOrder] = useState<number[]>([]);
  const [stepIdx, setStepIdx] = useState(0);
  const [speed, setSpeed] = useState(130);
  const [undoStack, setUndoStack] = useState<number[][]>([]);
  const [slots, setSlots] = useLocal<(DmSlot | null)[]>("webos.newgame1.dominosim.slots.v1", [null, null, null]);
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState("");
  const { log, addLog, clearLog } = useGameLog("dominosim");
  const loggedRef = useRef<string>("");
  const falling = order.length > 0 && stepIdx < order.length;
  const done = order.length > 0 && stepIdx >= order.length;
  const fallPct = placed.size > 0 ? Math.round((fallen.size / placed.size) * 100) : 0;
  useEffect(() => {
    if (!falling) return;
    const id = setInterval(() => {
      setFallen((prev) => {
        const nx = new Set(prev);
        nx.add(order[stepIdx]);
        return nx;
      });
      fx(300 + stepIdx * 30, 0.05, "square", 0.07);
      setStepIdx((v) => v + 1);
    }, speed);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [falling, order, stepIdx, speed]);
  useEffect(() => {
    if (!done || placed.size === 0) return;
    const key = `${order.join(",")}|${placed.size}`;
    if (loggedRef.current === key) return;
    loggedRef.current = key;
    addLog(fallPct >= 100 ? t("全倒し") : t("倒し終わった"), fallPct);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);
  const pushUndo = (cur: Set<number>) => setUndoStack((prev) => [...prev.slice(-30), [...cur]]);
  const resetFall = () => { setFallen(new Set()); setOrder([]); setStepIdx(0); loggedRef.current = ""; };
  const applyPlaced = (nx: Set<number>) => {
    pushUndo(placed);
    setPlaced(nx);
    resetFall();
  };
  const clickCell = (idx: number) => {
    if (falling) return;
    if (mode === "place") {
      const nx = new Set(placed);
      if (nx.has(idx)) nx.delete(idx); else nx.add(idx);
      applyPlaced(nx);
      fx(700, 0.04, "sine", 0.06);
    } else if (placed.has(idx) && !fallen.has(idx)) {
      const [dx, dy] = DM_DIRS[dir];
      const queue = [idx];
      const seen = new Set<number>([idx]);
      const seq: number[] = [];
      while (queue.length) {
        const cur = queue.shift() as number;
        seq.push(cur);
        const cx = cur % cols, cy = Math.floor(cur / cols);
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const ni = ny * cols + nx;
        if (placed.has(ni) && !seen.has(ni) && !fallen.has(ni)) {
          seen.add(ni);
          queue.push(ni);
        }
      }
      setOrder(seq);
      setStepIdx(0);
    }
  };
  const undoPlace = () => {
    const prev = undoStack[undoStack.length - 1];
    if (!prev) return;
    setUndoStack((s) => s.slice(0, -1));
    setPlaced(new Set(prev));
    resetFall();
    fx(500, 0.05, "sine", 0.07);
  };
  const changeSize = (c: number, r: number) => {
    setCols(c);
    setRows(r);
    setPlaced(new Set());
    setUndoStack([]);
    resetFall();
  };
  const genCourse = (kind: "line" | "spiral" | "zigzag" | "random") => {
    const cells = new Set<number>();
    if (kind === "random") {
      // ランダム配置：約35%の密度で置く（少なすぎる場合は引き直す）
      let tries = 0;
      while (cells.size < Math.floor(cols * rows * 0.15) && tries < 20) {
        tries++;
        cells.clear();
        for (let i = 0; i < cols * rows; i++) if (Math.random() < 0.35) cells.add(i);
      }
    } else if (kind === "line") {
      const mid = Math.floor(rows / 2);
      for (let c = 0; c < cols; c++) cells.add(mid * cols + c);
    } else if (kind === "zigzag") {
      for (let r = 0; r < rows; r++) {
        const cs = r % 2 === 0 ? [...Array(cols).keys()] : [...Array(cols).keys()].reverse();
        for (const c of cs) cells.add(r * cols + c);
      }
    } else {
      let top = 0, bottom = rows - 1, left = 0, right = cols - 1;
      while (top <= bottom && left <= right) {
        for (let c = left; c <= right; c++) cells.add(top * cols + c);
        top++;
        for (let r = top; r <= bottom; r++) cells.add(r * cols + right);
        right--;
        if (top <= bottom) { for (let c = right; c >= left; c--) cells.add(bottom * cols + c); bottom--; }
        if (left <= right) { for (let r = bottom; r >= top; r--) cells.add(r * cols + left); left++; }
      }
    }
    applyPlaced(cells);
    fx(760, 0.06, "sine", 0.08);
  };
  const saveSlot = (i: number) => {
    const nx = [...slots];
    nx[i] = { cols, rows, cells: [...placed] };
    setSlots(nx);
    fx(800, 0.06, "sine", 0.08);
  };
  const loadSlot = (i: number) => {
    const s = slots[i];
    if (!s) return;
    setCols(s.cols);
    setRows(s.rows);
    pushUndo(placed);
    setPlaced(new Set(s.cells));
    resetFall();
    fx(800, 0.06, "sine", 0.08);
  };
  const exportData = () => {
    saveTextFile("dominosim.json", JSON.stringify({ cols, rows, cells: [...placed] }, null, 2));
  };
  const importData = () => {
    try {
      const obj = JSON.parse(importText) as DmSlot;
      if (!obj || typeof obj.cols !== "number" || typeof obj.rows !== "number" || !Array.isArray(obj.cells)) throw new Error("bad");
      const cells = obj.cells.filter((n) => typeof n === "number" && n >= 0 && n < obj.cols * obj.rows);
      setCols(obj.cols);
      setRows(obj.rows);
      pushUndo(placed);
      setPlaced(new Set(cells));
      resetFall();
      setImportMsg(t("読み込んだ"));
    } catch {
      setImportMsg(t("読み込みに失敗した"));
    }
  };
  const rotDeg = dir === "right" ? 90 : dir === "left" ? -90 : dir === "down" ? 180 : 0;
  return (
    <div className={ROOT}>
      <Head id="dominosim" icon="🎴" title={t("ドミノシミュレータ")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("グリッドにドミノを並べて、倒すモードでタップすると倒れる方向へ連鎖する。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("配置")} v={String(placed.size)} />
        <Kpi k={t("倒れた")} v={String(fallen.size)} />
        <Kpi k={t("全倒し率")} v={done ? `${fallPct}% ${t("ランク")} ${rankOf(fallPct, 100, 80, 50)}` : "—"} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Tabs value={mode} onChange={setMode} items={[
          { value: "place", label: t("並べる") },
          { value: "topple", label: t("倒す") },
        ]} />
        <select className={IN} value={dir} onChange={(e) => setDir(e.target.value)}>
          <option value="right">{t("右へ倒れる")}</option>
          <option value="left">{t("左へ倒れる")}</option>
          <option value="down">{t("下へ倒れる")}</option>
          <option value="up">{t("上へ倒れる")}</option>
        </select>
        <select className={SEL} value={`${cols}x${rows}`} onChange={(e) => { const [c, r] = e.target.value.split("x").map(Number); changeSize(c, r); }} aria-label={t("グリッドサイズ")}>
          <option value="8x6">8×6</option>
          <option value="10x7">10×7</option>
          <option value="12x9">12×9</option>
        </select>
        <select className={SEL} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label={t("倒れる速さ")}>
          <option value={80}>{t("速い")} 80ms</option>
          <option value={130}>{t("ふつう")} 130ms</option>
          <option value={220}>{t("遅い")} 220ms</option>
        </select>
        <button className={BTN2} onClick={() => { setFallen(new Set()); setOrder([]); setStepIdx(0); }}>{t("起こす")}</button>
        <button className={BTN2} onClick={undoPlace} disabled={undoStack.length === 0}>{t("取り消し")}</button>
        <button className={BTN2} onClick={() => applyPlaced(new Set())}>{t("全部消す")}</button>
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("おまかせコース")}</div>
        <div className="mt-2 flex flex-wrap gap-2 text-sm">
          <button className={BTN2} onClick={() => genCourse("line")}>{t("直線")}</button>
          <button className={BTN2} onClick={() => genCourse("spiral")}>{t("渦巻き")}</button>
          <button className={BTN2} onClick={() => genCourse("zigzag")}>{t("ジグザグ")}</button>
          <button className={BTN2} onClick={() => genCourse("random")}>{t("ランダム")}</button>
        </div>
        <div className={SECT}>{t("配置の保存")}</div>
        <div className="mt-2 flex flex-wrap gap-2 text-sm">
          {[0, 1, 2].map((i) => (
            <span key={i} className="flex items-center gap-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("スロット")} {i + 1}{slots[i] ? `（${slots[i]?.cells.length}）` : ""}</span>
              <button className={BTN2} onClick={() => saveSlot(i)}>{t("保存")}</button>
              <button className={BTN2} onClick={() => loadSlot(i)} disabled={!slots[i]}>{t("呼び出し")}</button>
            </span>
          ))}
        </div>
      </div>
      <div className="text-sm">
        {t("配置:")} <b>{placed.size}</b>　{t("倒れた:")} <b>{fallen.size}</b>
        {done && <span className="ml-2 font-semibold text-emerald-300">{t("倒し終わった！")} {fallPct}%（{t("ランク")} {rankOf(fallPct, 100, 80, 50)}）</span>}
      </div>
      <div
        className="mx-auto grid w-full max-w-[400px] gap-1 rounded-xl bg-slate-900 p-2 ring-1 ring-slate-700"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: cols * rows }, (_, i) => {
          const has = placed.has(i);
          const isFallen = fallen.has(i);
          return (
            <button
              key={i}
              onClick={() => clickCell(i)}
              className="flex aspect-square items-center justify-center rounded bg-slate-800/80 hover:bg-slate-700"
            >
              {has && (
                <span
                  className="block rounded-[2px] bg-amber-200 ring-1 ring-amber-500 transition-transform duration-200"
                  style={{
                    width: isFallen ? "80%" : "34%",
                    height: isFallen ? "34%" : "80%",
                    transform: `rotate(${isFallen ? rotDeg : 0}deg)`,
                    opacity: isFallen ? 0.75 : 1,
                  }}
                />
              )}
            </button>
          );
        })}
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("配置データの書き出し・読み込み")}</div>
        <div className="mt-2 flex flex-wrap gap-2 text-sm">
          <button className={BTN2} onClick={exportData}>{t("書き出し")}</button>
        </div>
        <textarea
          className={`${IN} mt-2 h-20 w-full`}
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          placeholder={t("JSONを貼り付け")}
        />
        <div className="mt-2 flex items-center gap-2 text-sm">
          <button className={BTN2} onClick={importData} disabled={importText.trim().length === 0}>{t("読み込む")}</button>
          {importMsg && <span className="text-xs text-slate-600 dark:text-slate-300">{importMsg}</span>}
        </div>
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("並べるモードでタップすると置く／消す。倒すモードでドミノをタップすると連鎖が始まる。")}</div>
      <LogPanel appId="dominosim" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 10. 水槽 ---------------- */
type Fish = { id: number; x: number; y: number; vx: number; vy: number; e: string; tx: number | null; ty: number | null };
type Food = { id: number; x: number; y: number; big: boolean };
type AqDeco = { x: number; y: number; e: string };
const AQ_SPECIES = ["🐠", "🐟", "🐡", "🦐", "🐙", "🦀", "🐢"];
const AQ_DECOS = ["🌿", "🪸", "🪨", "🐚"];
const AQ_THEMES: Record<string, string> = {
  day: "linear-gradient(to bottom, #0e7490, #164e63 60%, #155e75)",
  sunset: "linear-gradient(to bottom, #c2410c, #7c2d12 55%, #164e63)",
  night: "linear-gradient(to bottom, #0b1226, #111c3a 60%, #0f2a3d)",
};
export function AquariumApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [species, setSpecies] = useLocal<string[]>("webos.aquarium.fish.v1", ["🐠", "🐟", "🐡"]);
  const [deco, setDeco] = useLocal<AqDeco[]>("webos.newgame1.aquarium.deco.v1", []);
  const [growth, setGrowth] = useLocal<Record<number, number>>("webos.newgame1.aquarium.growth.v1", {});
  const [stats, setStats] = useLocal<{ fed: number; eaten: number }>("webos.newgame1.aquarium.stats.v1", { fed: 0, eaten: 0 });
  const [fish, setFish] = useState<Fish[]>(() =>
    species.map((e, i) => ({ id: i, x: 15 + i * 25, y: 25 + i * 15, vx: i % 2 ? -0.5 : 0.5, vy: 0.2, e, tx: null, ty: null })));
  const [foods, setFoods] = useState<Food[]>([]);
  const [aqMode, setAqMode] = useState<"swim" | "remove" | "deco">("swim");
  const [theme, setTheme] = useState<"day" | "sunset" | "night">("day");
  const [foodKind, setFoodKind] = useState<"normal" | "big">("normal");
  const [decoSel, setDecoSel] = useState(AQ_DECOS[0]);
  const [addSel, setAddSel] = useState(AQ_SPECIES[0]);
  const [autoFeed, setAutoFeed] = useState(false);
  const [speedMul, setSpeedMul] = useState(1);
  const foodsRef = useRef<Food[]>([]);
  const idRef = useRef(100);
  const speedRef = useRef(1);
  speedRef.current = speedMul;
  const growthRef = useRef(growth);
  growthRef.current = growth;
  const { log, addLog, clearLog } = useGameLog("aquarium");
  const syncFoods = (nf: Food[]) => {
    foodsRef.current = nf;
    setFoods(nf);
  };
  const feedWith = (kind: "normal" | "big") => {
    const count = kind === "big" ? 3 : 5;
    const nf: Food[] = Array.from({ length: count }, () => ({ id: idRef.current++, x: 10 + Math.random() * 80, y: 2, big: kind === "big" }));
    syncFoods([...foodsRef.current, ...nf]);
    setStats((prev) => ({ ...prev, fed: prev.fed + 1 }));
    fx(700, 0.07, "sine", 0.08);
  };
  const feedRef = useRef(feedWith);
  feedRef.current = feedWith;
  useEffect(() => {
    if (!autoFeed) return;
    const id = setInterval(() => feedRef.current(foodKind), 15000);
    return () => clearInterval(id);
  }, [autoFeed, foodKind]);
  useEffect(() => {
    const id = setInterval(() => {
      syncFoods(foodsRef.current.map((f) => ({ ...f, y: f.y + 0.5 })).filter((f) => f.y < 92));
      setFish((prev) => prev.map((f) => {
        let { x, y, vx, vy, tx, ty } = f;
        let targetFood: Food | null = null;
        let best = Infinity;
        for (const fd of foodsRef.current) {
          const d = Math.hypot(fd.x - x, fd.y - y);
          if (d < best) { best = d; targetFood = fd; }
        }
        let gx = tx, gy = ty;
        if (targetFood) { gx = targetFood.x; gy = targetFood.y; }
        if (gx !== null && gy !== null) {
          const dx = gx - x, dy = gy - y;
          const d = Math.hypot(dx, dy) || 1;
          vx = (dx / d) * 1.4;
          vy = (dy / d) * 1.4;
          if (d < 4) {
            if (targetFood) {
              const eatenFood: Food = targetFood;
              syncFoods(foodsRef.current.filter((fd) => fd.id !== eatenFood.id));
              setGrowth((gPrev) => ({ ...gPrev, [f.id]: Math.min(20, (gPrev[f.id] ?? 0) + (eatenFood.big ? 2 : 1)) }));
              setStats((sPrev) => ({ ...sPrev, eaten: sPrev.eaten + 1 }));
              fx(900, 0.05, "sine", 0.05);
            }
            tx = null; ty = null;
            vx = (Math.random() - 0.5) * 1.2;
            vy = (Math.random() - 0.5) * 0.6;
          }
        }
        x += vx * speedRef.current; y += vy * speedRef.current;
        if (x < 3) { x = 3; vx = Math.abs(vx); tx = null; }
        if (x > 93) { x = 93; vx = -Math.abs(vx); tx = null; }
        if (y < 5) { y = 5; vy = Math.abs(vy); ty = null; }
        if (y > 88) { y = 88; vy = -Math.abs(vy); ty = null; }
        if (tx === null && Math.random() < 0.01) vx = (Math.random() - 0.5) * 1.4;
        if (ty === null && Math.random() < 0.02) vy = (Math.random() - 0.5) * 0.7;
        return { ...f, x, y, vx, vy, tx, ty };
      }));
    }, 50);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const feed = () => feedWith(foodKind);
  const addFish = () => {
    if (fish.length >= 12) return;
    const e = addSel;
    const nf: Fish = { id: idRef.current++, x: 20 + Math.random() * 60, y: 20 + Math.random() * 50, vx: 0.6, vy: 0.2, e, tx: null, ty: null };
    setFish((prev) => [...prev, nf]);
    setSpecies([...species, e]);
    addLog(t("魚を増やした"), fish.length + 1);
    fx(800, 0.07, "sine", 0.08);
  };
  const tapTank = (ev: React.PointerEvent<HTMLDivElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * 100;
    const y = ((ev.clientY - rect.top) / rect.height) * 100;
    if (aqMode === "deco") {
      setDeco((prev) => [...prev, { x, y, e: decoSel }]);
      fx(650, 0.05, "sine", 0.07);
      return;
    }
    if (aqMode === "remove") {
      let decoIdx = -1;
      let decoBest = 10;
      deco.forEach((d, i) => {
        const dist = Math.hypot(d.x - x, d.y - y);
        if (dist < decoBest) { decoBest = dist; decoIdx = i; }
      });
      if (decoIdx >= 0) {
        setDeco((prev) => prev.filter((_, i) => i !== decoIdx));
        fx(420, 0.06, "sine", 0.08);
        return;
      }
      if (fish.length === 0) return;
      let nearest = fish[0];
      let best = Infinity;
      for (const f of fish) {
        const dist = Math.hypot(f.x - x, f.y - y);
        if (dist < best) { best = dist; nearest = f; }
      }
      const remain = fish.filter((f) => f.id !== nearest.id);
      setFish(remain);
      setSpecies(remain.map((f) => f.e));
      fx(420, 0.06, "sine", 0.08);
      return;
    }
    setFish((prev) => prev.map((f) => ({ ...f, tx: x, ty: y })));
  };
  const fishSize = (id: number): number => Math.min(3.4, 1.9 + (growth[id] ?? 0) * 0.12);
  return (
    <div className={ROOT}>
      <Head id="aquarium" icon="🐠" title={t("水槽")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("魚が泳ぐ水槽。餌をやると集まって食べる。水槽をタップすると魚が寄ってくる。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("魚")} v={String(fish.length)} />
        <Kpi k={t("餌")} v={String(foods.length)} />
        <Kpi k={t("餌をやった回数")} v={String(stats.fed)} />
        <Kpi k={t("食べられた数")} v={String(stats.eaten)} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button className={BTN} onClick={feed}>{t("餌をやる")}</button>
        <select className={SEL} value={foodKind} onChange={(e) => setFoodKind(e.target.value as "normal" | "big")} aria-label={t("餌の種類")}>
          <option value="normal">{t("通常の餌")}</option>
          <option value="big">{t("大粒の餌")}</option>
        </select>
        <select className={SEL} value={addSel} onChange={(e) => setAddSel(e.target.value)} aria-label={t("追加する魚の種類")}>
          {AQ_SPECIES.map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
        <button className={BTN2} onClick={addFish} disabled={fish.length >= 12}>{t("魚を増やす")}（{fish.length}）</button>
        <span>{t("餌:")} <b>{foods.length}</b></span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Tabs value={aqMode} onChange={setAqMode} items={[
          { value: "swim", label: t("泳がせる") },
          { value: "remove", label: t("減らす") },
          { value: "deco", label: t("飾りを置く") },
        ]} />
        {aqMode === "deco" && AQ_DECOS.map((e) => (
          <button key={e} className={decoSel === e ? BTN : BTN2} onClick={() => setDecoSel(e)}>{e}</button>
        ))}
        <select className={SEL} value={theme} onChange={(e) => setTheme(e.target.value as "day" | "sunset" | "night")} aria-label={t("背景テーマ")}>
          <option value="day">{t("昼")}</option>
          <option value="sunset">{t("夕方")}</option>
          <option value="night">{t("夜")}</option>
        </select>
        <select className={SEL} value={speedMul} onChange={(e) => setSpeedMul(Number(e.target.value))} aria-label={t("泳ぐ速さ")}>
          <option value={0.6}>{t("遅い")} 0.6</option>
          <option value={1}>{t("ふつう")} 1</option>
          <option value={1.6}>{t("速い")} 1.6</option>
        </select>
        <label className="flex items-center gap-2 text-sm"><Switch checked={autoFeed} onChange={setAutoFeed} label={t("自動で餌やり")} />{t("自動で餌やり")}</label>
      </div>
      <div
        className="relative mx-auto h-72 w-full max-w-[440px] touch-none overflow-hidden rounded-2xl ring-1 ring-cyan-300/40"
        style={{ background: AQ_THEMES[theme] }}
        onPointerDown={tapTank}
      >
        <div className="absolute bottom-0 left-0 h-5 w-full bg-amber-900/60" />
        <div className="absolute bottom-4 left-[12%] text-lg">🪸</div>
        <div className="absolute bottom-4 right-[15%] text-lg">🌿</div>
        <div className="absolute left-[30%] top-6 animate-pulse text-xs opacity-60">🫧</div>
        <div className="absolute left-[65%] top-14 animate-pulse text-xs opacity-50">🫧</div>
        {deco.map((d, i) => (
          <div key={i} className="absolute text-xl" style={{ left: `${d.x}%`, top: `${d.y}%`, transform: "translate(-50%, -50%)" }}>{d.e}</div>
        ))}
        {foods.map((f) => (
          <div
            key={f.id}
            className={`absolute rounded-full bg-amber-300 ${f.big ? "h-3.5 w-3.5" : "h-2 w-2"}`}
            style={{ left: `${f.x}%`, top: `${f.y}%` }}
          />
        ))}
        {fish.map((f) => (
          <div
            key={f.id}
            className="absolute transition-none"
            style={{ left: `${f.x}%`, top: `${f.y}%`, fontSize: `${fishSize(f.id)}rem`, lineHeight: 1, transform: f.vx < 0 ? "scaleX(-1)" : "none" }}
          >
            {f.e}
          </div>
        ))}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">
        {aqMode === "remove" ? t("減らすモード：タップに一番近い魚か飾りを消す。") : aqMode === "deco" ? t("飾りモード：選んだ飾りをタップ位置に置く。") : t("魚の数は自動で保存される。最大12匹。")}
      </div>
      <LogPanel appId="aquarium" log={log} clearLog={clearLog} />
    </div>
  );
}
/* ---------------- 11. 部屋レイアウト ---------------- */
type DecoItem = { e: string; rot: number };
const DC_ITEMS: { e: string }[] = [
  { e: "🛋️" }, { e: "🪑" }, { e: "🛏️" }, { e: "🪴" }, { e: "📺" }, { e: "🛁" },
  { e: "🚪" }, { e: "🖼️" }, { e: "💡" }, { e: "🧸" }, { e: "🍳" }, { e: "🚽" },
];
type RoomTheme = "wood" | "tatami" | "tile" | "pink";
const RD_THEMES: Record<RoomTheme, { wrap: string; cell: string }> = {
  wood: { wrap: "bg-amber-950/60 ring-amber-800", cell: "bg-amber-100/10 ring-amber-100/10 hover:bg-amber-100/20" },
  tatami: { wrap: "bg-green-950/60 ring-green-800", cell: "bg-green-100/10 ring-green-100/10 hover:bg-green-100/20" },
  tile: { wrap: "bg-slate-800/80 ring-slate-500", cell: "bg-sky-100/10 ring-sky-100/10 hover:bg-sky-100/20" },
  pink: { wrap: "bg-pink-950/60 ring-pink-800", cell: "bg-pink-100/10 ring-pink-100/10 hover:bg-pink-100/20" },
};
const RD_SIZES: { total: number; cols: number; label: string }[] = [
  { total: 48, cols: 8, label: "8×6" },
  { total: 60, cols: 10, label: "10×6" },
  { total: 64, cols: 8, label: "8×8" },
];
export function RoomdecoApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [size, setSize] = useLocal<number>("webos.newgame1.roomdeco.size.v1", 48);
  const sizeDef = RD_SIZES.find((s) => s.total === size) ?? RD_SIZES[0];
  const cols = sizeDef.cols;
  const [cellsRaw, setCellsRaw] = useLocal<(DecoItem | null)[]>("webos.roomdeco.cells.v1", Array(48).fill(null));
  const cells: (DecoItem | null)[] = cellsRaw.length === sizeDef.total ? cellsRaw : Array(sizeDef.total).fill(null);
  const [slots, setSlots] = useLocal<((DecoItem | null)[] | null)[]>("webos.newgame1.roomdeco.slots.v1", [null, null, null]);
  const [theme, setTheme] = useLocal<RoomTheme>("webos.newgame1.roomdeco.theme.v1", "wood");
  const [sel, setSel] = useState(0);
  const [rot, setRot] = useState(0);
  const [erase, setErase] = useState(false);
  const [moveMode, setMoveMode] = useState(false);
  const [held, setHeld] = useState<number | null>(null);
  const [undoStack, setUndoStack] = useState<(DecoItem | null)[][]>([]);
  const [importText, setImportText] = useState("");
  const [msg, setMsg] = useState("");
  const dcNames = [t("ソファ"), t("椅子"), t("ベッド"), t("観葉植物"), t("テレビ"), t("お風呂"), t("ドア"), t("絵"), t("ランプ"), t("ぬいぐるみ"), t("キッチン"), t("トイレ")];
  const placed = cells.filter(Boolean).length;
  const applyCells = (nx: (DecoItem | null)[]) => {
    setUndoStack((st) => [...st.slice(-49), cells]);
    setCellsRaw(nx);
  };
  const clickCell = (i: number) => {
    if (moveMode) {
      if (held === null) {
        if (cells[i]) { setHeld(i); fx(700, 0.05, "sine", 0.07); }
        return;
      }
      if (held === i) { setHeld(null); return; }
      const nx = [...cells];
      const tmp = nx[i];
      nx[i] = nx[held];
      nx[held] = tmp;
      setHeld(null);
      fx(600, 0.05, "sine", 0.07);
      applyCells(nx);
      return;
    }
    const nx = [...cells];
    if (erase) {
      nx[i] = null;
    } else if (nx[i] && nx[i]?.e === DC_ITEMS[sel].e) {
      nx[i] = { e: nx[i]!.e, rot: (nx[i]!.rot + 90) % 360 };
      fx(760, 0.05, "sine", 0.07);
      applyCells(nx);
      return;
    } else {
      nx[i] = { e: DC_ITEMS[sel].e, rot };
    }
    fx(600, 0.05, "sine", 0.07);
    applyCells(nx);
  };
  const undo = () => {
    setUndoStack((st) => {
      if (!st.length) return st;
      setCellsRaw(st[st.length - 1]);
      return st.slice(0, -1);
    });
    setHeld(null);
    fx(500, 0.05, "sine", 0.07);
  };
  const randomPlace = () => {
    const nx: (DecoItem | null)[] = Array(sizeDef.total).fill(null);
    const idx = Array.from({ length: sizeDef.total }, (_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    const n = 10 + Math.floor(Math.random() * 7);
    for (let k = 0; k < n; k++) {
      nx[idx[k]] = { e: DC_ITEMS[Math.floor(Math.random() * DC_ITEMS.length)].e, rot: [0, 90, 180, 270][Math.floor(Math.random() * 4)] };
    }
    setHeld(null);
    fx(880, 0.08, "sine", 0.09);
    applyCells(nx);
  };
  const flipH = () => {
    const nx: (DecoItem | null)[] = Array(sizeDef.total).fill(null);
    const rows = sizeDef.total / cols;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        nx[r * cols + (cols - 1 - c)] = cells[r * cols + c];
      }
    }
    fx(660, 0.06, "sine", 0.08);
    applyCells(nx);
  };
  const changeSize = (total: number) => {
    setSize(total);
    setCellsRaw(Array(total).fill(null));
    setUndoStack([]);
    setHeld(null);
  };
  const saveSlot = (i: number) => {
    setSlots((prev) => prev.map((s, k) => (k === i ? [...cells] : s)));
    setMsg(`${t("スロット")} ${i + 1} ${t("に保存した")}`);
    fx(880, 0.07, "sine", 0.09);
  };
  const loadSlot = (i: number) => {
    const s = slots[i];
    if (!s || s.length !== sizeDef.total) { setMsg(t("そのスロットは空か、サイズが違う")); return; }
    applyCells([...s]);
    setMsg(`${t("スロット")} ${i + 1} ${t("を呼び出した")}`);
    fx(760, 0.07, "sine", 0.09);
  };
  const deleteSlot = (i: number) => {
    setSlots((prev) => prev.map((s, k) => (k === i ? null : s)));
    setMsg(`${t("スロット")} ${i + 1} ${t("を削除した")}`);
  };
  const exportJson = () => {
    saveTextFile("roomdeco.json", JSON.stringify(cells));
    setMsg(t("配置を書き出した"));
  };
  const importJson = () => {
    try {
      const parsed = JSON.parse(importText) as unknown;
      if (!Array.isArray(parsed) || parsed.length !== sizeDef.total) { setMsg(t("読み込みに失敗した")); return; }
      const ok = parsed.every((v) => v === null || (typeof v === "object" && v !== null && typeof (v as DecoItem).e === "string" && typeof (v as DecoItem).rot === "number"));
      if (!ok) { setMsg(t("読み込みに失敗した")); return; }
      applyCells(parsed as (DecoItem | null)[]);
      setImportText("");
      setMsg(t("配置を読み込んだ"));
      fx(880, 0.07, "sine", 0.09);
    } catch {
      setMsg(t("読み込みに失敗した"));
    }
  };
  const th = RD_THEMES[theme] ?? RD_THEMES.wood;
  return (
    <div className={ROOT}>
      <Head id="roomdeco" icon="armchair" title={t("部屋レイアウト")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("家具を選んでグリッドに配置するレイアウト玩具。同じ家具をもう一度タップすると回転。配置は自動保存。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("配置数")} v={String(placed)} />
        <Kpi k={t("グリッド")} v={sizeDef.label} />
        <Kpi k={t("モード")} v={moveMode ? t("移動") : erase ? t("消しゴム") : t("配置")} />
      </div>
      <div className={SECT}>{t("家具")}</div>
      <div className="flex flex-wrap gap-1.5">
        {DC_ITEMS.map((it, i) => (
          <button
            key={it.e}
            className={!erase && !moveMode && sel === i ? BTN : BTN2}
            onClick={() => { setSel(i); setErase(false); setMoveMode(false); setHeld(null); }}
          >
            {it.e} {dcNames[i]}
          </button>
        ))}
        <Tabs value={erase ? "erase" : moveMode ? "move" : "place"} onChange={(v) => { setErase(v === "erase"); setMoveMode(v === "move"); setHeld(null); }} items={[
          { value: "place", label: t("配置") },
          { value: "erase", label: "🧹 " + t("消しゴム") },
          { value: "move", label: "✋ " + t("移動モード") },
        ]} />
      </div>
      {moveMode && <div className="text-xs text-amber-600 dark:text-amber-300">{held === null ? t("持ち上げたい家具をタップ") : t("置きたいマスをタップ（入れ替わる）")}</div>}
      <div className="flex flex-wrap gap-1.5">
        {DC_ITEMS.map((it, i) => {
          const n = cells.filter((c) => c?.e === it.e).length;
          return n > 0 ? (
            <span key={it.e} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">{it.e} {dcNames[i]} ×{n}</span>
          ) : null;
        })}
      </div>
      <div className={SECT}>{t("操作")}</div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button className={BTN2} onClick={() => setRot((rot + 90) % 360)}>⟳ {t("置く向き:")} {rot}°</button>
        <button className={BTN2} onClick={undo} disabled={!undoStack.length}><LucideGlyph name="undo-2" size={13} /> {t("取り消し")}</button>
        <button className={BTN2} onClick={randomPlace}><LucideGlyph name="dices" size={14} /> {t("おまかせ配置")}</button>
        <button className={BTN2} onClick={flipH}><LucideGlyph name="arrow-right-left" size={13} /> {t("左右反転")}</button>
        <button className={BTN2} onClick={() => applyCells(Array(sizeDef.total).fill(null))}>{t("全部消す")}</button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1">
          {t("床のテーマ")}
          <select className={SEL} value={theme} onChange={(e) => setTheme(e.target.value as RoomTheme)}>
            <option value="wood">{t("木目")}</option>
            <option value="tatami">{t("畳")}</option>
            <option value="tile">{t("タイル")}</option>
            <option value="pink">{t("ピンク")}</option>
          </select>
        </label>
        <label className="flex items-center gap-1">
          {t("グリッドサイズ")}
          <select className={SEL} value={sizeDef.total} onChange={(e) => changeSize(Number(e.target.value))}>
            {RD_SIZES.map((s) => <option key={s.total} value={s.total}>{s.label}</option>)}
          </select>
        </label>
      </div>
      <div
        className={`mx-auto grid w-full max-w-[400px] gap-1 rounded-xl p-2 ring-1 ${th.wrap}`}
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      >
        {cells.map((c, i) => (
          <button
            key={i}
            onClick={() => clickCell(i)}
            className={`flex aspect-square items-center justify-center rounded text-2xl ring-1 ${th.cell} ${held === i ? "outline outline-2 outline-amber-300" : ""}`}
          >
            {c && <span style={{ display: "inline-block", transform: `rotate(${c.rot}deg)`, opacity: held === i ? 0.5 : 1 }}>{c.e}</span>}
          </button>
        ))}
      </div>
      <div className={SECT}>{t("保存スロット")}</div>
      <div className="flex flex-col gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">{t("スロット")} {i + 1}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{slots[i] ? `${slots[i]!.filter(Boolean).length} ${t("個")}` : t("空")}</span>
            <button className={BTN2} onClick={() => saveSlot(i)}>{t("保存")}</button>
            <button className={BTN2} onClick={() => loadSlot(i)} disabled={!slots[i]}>{t("呼び出し")}</button>
            <button className={BTN2} onClick={() => deleteSlot(i)} disabled={!slots[i]}>{t("削除")}</button>
          </div>
        ))}
      </div>
      <div className={SECT}>{t("書き出し・読み込み")}</div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button className={BTN2} onClick={exportJson}><LucideGlyph name="download" size={13} /> {t("JSONで書き出し")}</button>
      </div>
      <textarea
        className={IN + " min-h-[64px] w-full text-xs"}
        value={importText}
        onChange={(e) => setImportText(e.target.value)}
        placeholder={t("配置JSONを貼り付け")}
      />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button className={BTN2} onClick={importJson} disabled={!importText.trim()}>{t("読み込む")}</button>
        {msg && <span className="text-xs text-emerald-300">{msg}</span>}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("選んだ家具の向きは「置く向き」で変えられる。置いた家具を同じ家具でタップしても回転する。")}</div>
    </div>
  );
}

/* ---------------- 12. 花火 ---------------- */
type FwShape = "round" | "star" | "willow" | "double";
type FwSize = "s" | "m" | "l";
type FwParticle = { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; grav: number; star: boolean };
type FwRocket = { x: number; y: number; vy: number; targetY: number; color: string; shape: FwShape; sizeOpt: FwSize };
const FW_COLORS = ["#f472b6", "#38bdf8", "#facc15", "#4ade80", "#a78bfa", "#fb923c"];
const FW_GOLDS = ["#fbbf24", "#f59e0b", "#fde68a", "#facc15"];
const FW_SIZE_DEF: Record<FwSize, { count: number; speed: number }> = {
  s: { count: 28, speed: 0.8 },
  m: { count: 42, speed: 1 },
  l: { count: 64, speed: 1.3 },
};
export function FireworksApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const partsRef = useRef<FwParticle[]>([]);
  const rocketsRef = useRef<FwRocket[]>([]);
  const starsRef = useRef<{ x: number; y: number; r: number; ph: number }[] | null>(null);
  const [auto, setAuto] = useState(false);
  /* 打ち上げ数はセッション限りだったのを、端末に保存される通算カウントにした（KPI表示は従来どおり） */
  const [count, setCount] = useLocal<number>("webos.newgame1.fireworks.total.v1", 0);
  const [shape, setShape] = useLocal<FwShape>("webos.newgame1.fireworks.shape.v1", "round");
  const [sizeOpt, setSizeOpt] = useLocal<FwSize>("webos.newgame1.fireworks.size.v1", "m");
  const [colorMode, setColorMode] = useLocal<"random" | "fixed">("webos.newgame1.fireworks.colormode.v1", "random");
  const [fixedColor, setFixedColor] = useLocal<string>("webos.newgame1.fireworks.fixedcolor.v1", FW_COLORS[0]);
  const [intervalMs, setIntervalMs] = useLocal<number>("webos.newgame1.fireworks.interval.v1", 650);
  const [showStars, setShowStars] = useLocal<boolean>("webos.newgame1.fireworks.stars.v1", true);
  const [wind, setWind] = useLocal<number>("webos.newgame1.fireworks.wind.v1", 0);
  const shapeRef = useRef(shape); shapeRef.current = shape;
  const sizeRef = useRef(sizeOpt); sizeRef.current = sizeOpt;
  const colorModeRef = useRef(colorMode); colorModeRef.current = colorMode;
  const fixedColorRef = useRef(fixedColor); fixedColorRef.current = fixedColor;
  const starsOnRef = useRef(showStars); starsOnRef.current = showStars;
  const windRef = useRef(wind); windRef.current = wind;
  const pickColor = () => {
    if (colorModeRef.current === "fixed") return fixedColorRef.current;
    const hue = Math.floor(Math.random() * 360);
    return `hsl(${hue}, 100%, 65%)`;
  };
  const launch = (tx?: number, ty?: number) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const color = pickColor();
    const x = tx ?? 60 + Math.random() * (cv.width - 120);
    const targetY = ty ?? 50 + Math.random() * 130;
    rocketsRef.current.push({ x, y: cv.height, vy: -(9 + Math.random() * 3), targetY, color, shape: shapeRef.current, sizeOpt: sizeRef.current });
    setCount((c) => c + 1);
  };
  const explode = (x: number, y: number, color: string, shp: FwShape, sz: FwSize) => {
    const def = FW_SIZE_DEF[sz];
    const n = shp === "double" ? Math.round(def.count * 1.4) : def.count;
    if (shp === "star") {
      const verts: { x: number; y: number }[] = [];
      for (let k = 0; k < 10; k++) {
        const ang = (k / 10) * Math.PI * 2 - Math.PI / 2;
        const rad = k % 2 === 0 ? 1 : 0.45;
        verts.push({ x: Math.cos(ang) * rad, y: Math.sin(ang) * rad });
      }
      for (let i = 0; i < n; i++) {
        const tSeg = (i / n) * 10;
        const seg = Math.floor(tSeg) % 10;
        const fr = tSeg - Math.floor(tSeg);
        const p1 = verts[seg];
        const p2 = verts[(seg + 1) % 10];
        const px = p1.x + (p2.x - p1.x) * fr;
        const py = p1.y + (p2.y - p1.y) * fr;
        const sp = 3.6 * def.speed;
        partsRef.current.push({
          x, y, vx: px * sp, vy: py * sp,
          life: 0, max: 55 + Math.random() * 30, color, size: 2 + Math.random() * 1.5, grav: 0.045, star: true,
        });
      }
    } else if (shp === "willow") {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.25;
        const sp = (1 + Math.random() * 2.4) * def.speed;
        partsRef.current.push({
          x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.6,
          life: 0, max: 120 + Math.random() * 60,
          color: FW_GOLDS[Math.floor(Math.random() * FW_GOLDS.length)],
          size: 1.8 + Math.random() * 1.6, grav: 0.09, star: false,
        });
      }
    } else if (shp === "double") {
      for (let i = 0; i < n; i++) {
        const ring = i % 2 === 0 ? 1 : 0.55;
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
        const sp = (1.2 + Math.random() * 3.2) * def.speed * ring;
        partsRef.current.push({
          x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: 0, max: 55 + Math.random() * 35, color, size: 2 + Math.random() * 2, grav: 0.045, star: false,
        });
      }
    } else {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
        const sp = (1.2 + Math.random() * 3.2) * def.speed;
        partsRef.current.push({
          x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: 0, max: 55 + Math.random() * 35, color, size: 2 + Math.random() * 2, grav: 0.045, star: false,
        });
      }
    }
    fx(180, 0.25, "triangle", 0.1);
    fx(1200, 0.1, "sine", 0.05, 0.03);
  };
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const loop = () => {
      ctx.fillStyle = "rgba(2, 6, 23, 0.22)";
      ctx.fillRect(0, 0, cv.width, cv.height);
      if (starsOnRef.current) {
        if (!starsRef.current) {
          starsRef.current = Array.from({ length: 90 }, () => ({ x: Math.random() * cv.width, y: Math.random() * cv.height * 0.8, r: 0.6 + Math.random() * 1.3, ph: Math.random() * Math.PI * 2 }));
        }
        const now = Date.now() / 600;
        for (const s of starsRef.current) {
          ctx.globalAlpha = 0.35 + 0.3 * Math.abs(Math.sin(now + s.ph));
          ctx.fillStyle = "#e2e8f0";
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      rocketsRef.current = rocketsRef.current.filter((r) => {
        r.y += r.vy;
        ctx.fillStyle = r.color;
        ctx.beginPath();
        ctx.arc(r.x, r.y, 3, 0, Math.PI * 2);
        ctx.fill();
        if (r.y <= r.targetY) {
          explode(r.x, r.y, r.color, r.shape, r.sizeOpt);
          return false;
        }
        return true;
      });
      partsRef.current = partsRef.current.filter((p) => {
        p.life++;
        p.x += p.vx + windRef.current;
        p.y += p.vy;
        p.vy += p.grav;
        p.vx *= 0.985;
        p.vy *= 0.985;
        const alpha = Math.max(0, 1 - p.life / p.max);
        ctx.globalAlpha = alpha;
        if (p.star) {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size;
          ctx.beginPath();
          ctx.moveTo(p.x - p.vx * 2.2, p.y - p.vy * 2.2);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        return p.life < p.max;
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!auto) return;
    const id = setInterval(() => launch(), intervalMs);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, intervalMs]);
  const finale = () => {
    for (let i = 0; i < 8; i++) {
      setTimeout(() => launch(), i * 150);
    }
  };
  const savePng = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    try {
      const a = document.createElement("a");
      a.href = cv.toDataURL("image/png");
      a.download = "fireworks.png";
      a.click();
    } catch { /* unavailable */ }
  };
  const onTap = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * ev.currentTarget.width;
    const y = ((ev.clientY - rect.top) / rect.height) * ev.currentTarget.height;
    launch(x, Math.max(30, y));
  };
  const shapeLabel = shape === "star" ? t("星") : shape === "willow" ? t("しだれ") : shape === "double" ? t("二重") : t("丸");
  return (
    <div className={ROOT}>
      <Head id="fireworks" icon="🎆" title={t("花火")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("タップした場所へ花火を打ち上げる。連射モードで自動で打ち上げ続ける。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("打ち上げ数")} v={String(count)} />
        <Kpi k={t("形")} v={shapeLabel} />
        <Kpi k={t("大きさ")} v={sizeOpt === "s" ? t("小") : sizeOpt === "l" ? t("大") : t("中")} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button className={BTN} onClick={() => launch()}>{t("打ち上げ")}</button>
        <label className="flex items-center gap-2 text-sm"><Switch checked={auto} onChange={setAuto} label={t("連射モード")} />{t("連射モード")}</label>
        <button className={BTN2} onClick={finale}>🎇 {t("フィナーレ")}</button>
        <button className={BTN2} onClick={savePng}><LucideGlyph name="download" size={13} /> {t("画像で保存")}</button>
        <button className={BTN2} onClick={() => { partsRef.current = []; rocketsRef.current = []; }}>{t("消す")}</button>
      </div>
      <div className={SECT}>{t("花火の設定")}</div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1">
          {t("形")}
          <select className={SEL} value={shape} onChange={(e) => setShape(e.target.value as FwShape)}>
            <option value="round">{t("丸")}</option>
            <option value="star">{t("星")}</option>
            <option value="willow">{t("しだれ")}</option>
            <option value="double">{t("二重")}</option>
          </select>
        </label>
        <label className="flex items-center gap-1">
          {t("大きさ")}
          <select className={SEL} value={sizeOpt} onChange={(e) => setSizeOpt(e.target.value as FwSize)}>
            <option value="s">{t("小")}</option>
            <option value="m">{t("中")}</option>
            <option value="l">{t("大")}</option>
          </select>
        </label>
        <label className="flex items-center gap-1">
          {t("連射の間隔")}
          <select className={SEL} value={intervalMs} onChange={(e) => setIntervalMs(Number(e.target.value))}>
            <option value={400}>400ms</option>
            <option value={650}>650ms</option>
            <option value={1100}>1100ms</option>
          </select>
        </label>
        <label className="flex items-center gap-1">
          {t("風")}
          <select className={SEL} value={wind} onChange={(e) => setWind(Number(e.target.value))}>
            <option value={0}>{t("なし")}</option>
            <option value={-0.5}>{t("左")}</option>
            <option value={0.5}>{t("右")}</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={showStars} onChange={setShowStars} label={"✨ " + t("星空")} /><LucideGlyph name="sparkles" size={14} /> {t("星空")}</label>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("色の決め方")}</span>
        <Tabs value={colorMode} onChange={setColorMode} items={[
          { value: "random", label: t("ランダム") },
          { value: "fixed", label: t("固定色") },
        ]} />
        {colorMode === "fixed" && FW_COLORS.map((c) => (
          <button
            key={c}
            className="h-7 w-7 rounded-full ring-2"
            style={{ backgroundColor: c, ["--tw-ring-color" as string]: fixedColor === c ? "#e2e8f0" : "transparent" }}
            onClick={() => setFixedColor(c)}
            aria-label={c}
          />
        ))}
      </div>
      <canvas
        ref={canvasRef}
        width={640}
        height={400}
        className="mx-auto w-full max-w-[520px] touch-none rounded-xl bg-slate-950 ring-1 ring-slate-700"
        onPointerDown={onTap}
      />
    </div>
  );
}

/* ---------------- 13. 万華鏡 ---------------- */
type KsBrush = "normal" | "glow" | "dot";
type KsGalleryItem = { name: string; img: string };
const KS_PRESETS = ["#f472b6", "#38bdf8", "#facc15", "#4ade80", "#a78bfa", "#fb923c", "#f8fafc", "#f87171"];
const KS_BGS: { v: string; label: string }[] = [
  { v: "#0f172a", label: "黒" },
  { v: "#f8fafc", label: "白" },
  { v: "#172554", label: "紺" },
  { v: "#052e16", label: "緑" },
];
export function KaleidoscopeApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastRef = useRef<{ x: number; y: number } | null>(null);
  const snapRef = useRef<string[]>([]);
  const hueRef = useRef(0);
  const [color, setColor] = useState("#f472b6");
  const [recent, setRecent] = useLocal<string[]>("webos.newgame1.kaleidoscope.recent.v1", []);
  const [segments, setSegments] = useState(8);
  const [width, setWidth] = useState(3);
  const [bg, setBg] = useLocal<string>("webos.newgame1.kaleidoscope.bg.v1", "#0f172a");
  const [rainbow, setRainbow] = useState(false);
  const [brush, setBrush] = useState<KsBrush>("normal");
  const [symOff, setSymOff] = useState(false);
  const [autoDraw, setAutoDraw] = useState(false);
  const [gallery, setGallery] = useLocal<KsGalleryItem[]>("webos.newgame1.kaleidoscope.gallery.v1", []);
  const [canUndo, setCanUndo] = useState(false);
  const bgRef = useRef(bg); bgRef.current = bg;
  const strokeColor = () => {
    if (!rainbow) return color;
    hueRef.current = (hueRef.current + 4) % 360;
    return `hsl(${hueRef.current}, 90%, 65%)`;
  };
  const drawSeg = (x1: number, y1: number, x2: number, y2: number) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const cx = cv.width / 2, cy = cv.height / 2;
    const sc = strokeColor();
    ctx.strokeStyle = sc;
    ctx.fillStyle = sc;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.shadowBlur = brush === "glow" ? 16 : 0;
    ctx.shadowColor = sc;
    const reps = symOff ? 1 : segments;
    for (let k = 0; k < reps; k++) {
      const a = (k / reps) * Math.PI * 2;
      const mirrors = symOff ? [1] : [1, -1];
      for (const mirror of mirrors) {
        ctx.save();
        ctx.translate(cx, cy);
        if (!symOff) ctx.rotate(a);
        ctx.scale(1, mirror);
        if (brush === "dot") {
          ctx.beginPath();
          ctx.arc(x2 - cx, y2 - cy, Math.max(1.5, width * 0.9), 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(x1 - cx, y1 - cy);
          ctx.lineTo(x2 - cx, y2 - cy);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    ctx.shadowBlur = 0;
  };
  const drawRef = useRef(drawSeg);
  drawRef.current = drawSeg;
  const point = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / rect.width) * ev.currentTarget.width,
      y: ((ev.clientY - rect.top) / rect.height) * ev.currentTarget.height,
    };
  };
  const pushSnap = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    snapRef.current = [...snapRef.current.slice(-19), cv.toDataURL("image/png")];
    setCanUndo(true);
  };
  const restore = (url: string) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.fillStyle = bgRef.current;
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
    };
    img.src = url;
  };
  const undo = () => {
    const prev = snapRef.current[snapRef.current.length - 1];
    if (!prev) return;
    snapRef.current = snapRef.current.slice(0, -1);
    setCanUndo(snapRef.current.length > 0);
    restore(prev);
    fx(500, 0.05, "sine", 0.07);
  };
  const fillBg = (v: string) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, cv.width, cv.height);
  };
  const clear = () => {
    pushSnap();
    fillBg(bgRef.current);
  };
  const changeBg = (v: string) => {
    pushSnap();
    setBg(v);
    bgRef.current = v;
    fillBg(v);
  };
  useEffect(() => { fillBg(bgRef.current); }, []);
  useEffect(() => {
    if (!autoDraw) return;
    const id = setInterval(() => {
      const cv = canvasRef.current;
      if (!cv) return;
      const cx = cv.width / 2, cy = cv.height / 2;
      const r0 = 30 + Math.random() * 150;
      const a0 = Math.random() * Math.PI * 2;
      const sweep = 0.8 + Math.random() * 1.6;
      const steps = 16;
      let prev = { x: cx + Math.cos(a0) * r0, y: cy + Math.sin(a0) * r0 };
      for (let s = 1; s <= steps; s++) {
        const ang = a0 + sweep * (s / steps);
        const r = r0 * (1 - 0.25 * (s / steps));
        const p = { x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r };
        drawRef.current(prev.x, prev.y, p.x, p.y);
        prev = p;
      }
    }, 800);
    return () => clearInterval(id);
  }, [autoDraw]);
  const pickColor = (c: string) => {
    setColor(c);
    setRecent((prev) => [c, ...prev.filter((x) => x !== c)].slice(0, 5));
  };
  const savePng = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    try {
      const a = document.createElement("a");
      a.href = cv.toDataURL("image/png");
      a.download = "kaleidoscope.png";
      a.click();
    } catch { /* unavailable */ }
  };
  const saveToGallery = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    const thumb = document.createElement("canvas");
    thumb.width = 120;
    thumb.height = 120;
    const tctx = thumb.getContext("2d");
    if (!tctx) return;
    tctx.drawImage(cv, 0, 0, 120, 120);
    const item: KsGalleryItem = { name: dtsShort(Date.now()), img: thumb.toDataURL("image/jpeg", 0.72) };
    setGallery((prev) => [item, ...prev].slice(0, 6));
    fx(880, 0.08, "sine", 0.09);
  };
  const loadFromGallery = (item: KsGalleryItem) => {
    pushSnap();
    restore(item.img);
  };
  const { log, addLog, clearLog } = useGameLog("kaleidoscope");
  const saveAndLog = () => {
    saveToGallery();
    addLog("ギャラリーに保存", null);
  };
  return (
    <div className={ROOT}>
      <Head id="kaleidoscope" icon="🔮" title={t("万華鏡")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("描いた線が回転対称に複製されるお絵描き。色と対称数を変えて模様を作ろう。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("対称数")} v={symOff ? t("なし") : String(segments)} />
        <Kpi k={t("太さ")} v={String(width)} />
        <Kpi k={t("ギャラリー")} v={`${gallery.length} / 6`} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1">
          {t("色")}
          <input type="color" value={color} onChange={(e) => pickColor(e.target.value)} className="h-8 w-10 rounded bg-slate-800" />
        </label>
        <label className="flex items-center gap-1">
          {t("対称数")}
          <select className={SEL} value={segments} onChange={(e) => setSegments(Number(e.target.value))} disabled={symOff}>
            {[4, 6, 8, 10, 12, 16].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1">
          {t("太さ")}
          <input type="range" min={1} max={12} value={width} onChange={(e) => setWidth(Number(e.target.value))} className="accent-sky-500" />
        </label>
        <label className="flex items-center gap-1">
          {t("背景色")}
          <select className={SEL} value={bg} onChange={(e) => changeBg(e.target.value)}>
            {KS_BGS.map((b) => <option key={b.v} value={b.v}>{t(b.label)}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1">
          {t("ブラシ")}
          <select className={SEL} value={brush} onChange={(e) => setBrush(e.target.value as KsBrush)}>
            <option value="normal">{t("通常")}</option>
            <option value="glow">{t("発光")}</option>
            <option value="dot">{t("点")}</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {KS_PRESETS.map((c) => (
          <button
            key={c}
            className="h-7 w-7 rounded-full ring-2"
            style={{ backgroundColor: c, ["--tw-ring-color" as string]: color === c && !rainbow ? "#e2e8f0" : "transparent" }}
            onClick={() => pickColor(c)}
            aria-label={c}
          />
        ))}
        {recent.length > 0 && <span className="ml-2 self-center text-xs text-slate-500 dark:text-slate-400">{t("最近使った色")}</span>}
        {recent.map((c) => (
          <button
            key={c}
            className="h-6 w-6 rounded-full ring-1 ring-slate-500"
            style={{ backgroundColor: c }}
            onClick={() => pickColor(c)}
            aria-label={c}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2 text-sm"><Switch checked={rainbow} onChange={setRainbow} label={"🌈 " + t("虹色モード")} />🌈 {t("虹色モード")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={symOff} onChange={setSymOff} label={t("対称なし")} />{t("対称なし")}</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={autoDraw} onChange={(v) => { if (v) pushSnap(); setAutoDraw(v); }} label={"✨ " + t("自動で描く")} /><LucideGlyph name="sparkles" size={14} /> {t("自動で描く")}</label>
        <button className={BTN2} onClick={undo} disabled={!canUndo}><LucideGlyph name="undo-2" size={13} /> {t("取り消し")}</button>
        <button className={BTN2} onClick={savePng}><LucideGlyph name="download" size={13} /> {t("画像を保存")}</button>
        <button className={BTN2} onClick={saveAndLog}><LucideGlyph name="image" size={14} /> {t("ギャラリーに保存")}</button>
        <button className={BTN2} onClick={clear}>{t("消す")}</button>
      </div>
      <canvas
        ref={canvasRef}
        width={480}
        height={480}
        className="mx-auto aspect-square w-full max-w-[420px] touch-none rounded-xl ring-1 ring-slate-700"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pushSnap(); lastRef.current = point(e); }}
        onPointerMove={(e) => {
          if (!lastRef.current || e.buttons === 0) return;
          const p = point(e);
          drawSeg(lastRef.current.x, lastRef.current.y, p.x, p.y);
          lastRef.current = p;
        }}
        onPointerUp={() => { lastRef.current = null; }}
      />
      {gallery.length > 0 && (
        <>
          <div className={SECT}>{t("作品ギャラリー")}</div>
          <div className="flex flex-wrap gap-2">
            {gallery.map((g, i) => (
              <div key={i} className="flex flex-col items-center gap-1">
                <button onClick={() => loadFromGallery(g)} className="overflow-hidden rounded-lg ring-1 ring-slate-600">
                  <img src={g.img} alt={g.name} className="h-20 w-20 object-cover" />
                </button>
                <span className="text-[10px] text-slate-500 dark:text-slate-400">{g.name}</span>
                <button className={BTN2} onClick={() => setGallery((prev) => prev.filter((_, k) => k !== i))}>{t("削除")}</button>
              </div>
            ))}
          </div>
        </>
      )}
      <LogPanel appId="kaleidoscope" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 14. 数字タップ ---------------- */
function tnShuffleN(total: number): number[] {
  const a = Array.from({ length: total }, (_, i) => i + 1);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function TapnumberApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [total, setTotal] = useLocal<number>("webos.newgame1.tapnumber.size.v1", 25);
  const [reverse, setReverse] = useLocal<boolean>("webos.newgame1.tapnumber.reverse.v1", false);
  const cols = Math.round(Math.sqrt(total));
  const [nums, setNums] = useState<number[]>(() => tnShuffleN(25));
  const [tapped, setTapped] = useState<Set<number>>(new Set());
  const [started, setStarted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [miss, setMiss] = useState(0);
  const [done, setDone] = useState(false);
  const [finishMsg, setFinishMsg] = useState("");
  const [finishRank, setFinishRank] = useState("");
  const { stats, recordScore } = useGameStats("tapnumber");
  const { log, addLog, clearLog } = useGameLog("tapnumber");
  const expected = reverse ? total - tapped.size : tapped.size + 1;
  const totalTime = elapsed + miss;
  useEffect(() => {
    if (!started || paused || done) return;
    const id = setInterval(() => setElapsed((e) => Math.round((e + 0.1) * 10) / 10), 100);
    return () => clearInterval(id);
  }, [started, paused, done]);
  const restart = (tt: number = total, rv: boolean = reverse) => {
    setNums(tnShuffleN(tt));
    setTapped(new Set());
    setStarted(false); setPaused(false); setElapsed(0); setMiss(0); setDone(false);
    setFinishMsg(""); setFinishRank("");
  };
  const changeSize = (tt: number) => { setTotal(tt); restart(tt, reverse); };
  const changeReverse = (rv: boolean) => { setReverse(rv); restart(total, rv); };
  const tap = (v: number) => {
    if (done || paused) return;
    if (!started) setStarted(true);
    if (v === expected) {
      fx(500 + v * 20, 0.05, "sine", 0.08);
      const nt = new Set(tapped);
      nt.add(v);
      setTapped(nt);
      if (nt.size === total) {
        const fin = elapsed + miss;
        setStarted(false);
        setDone(true);
        const score10 = Math.round(fin * 10);
        const scale = total / 25;
        setFinishRank(rankOf(-fin, -15 * scale, -25 * scale, -40 * scale));
        if (total === 25 && !reverse) {
          const prevBest = stats.best;
          recordScore(score10, true);
          if (prevBest === undefined || score10 < prevBest) {
            setFinishMsg(t("ベスト更新！"));
          } else {
            setFinishMsg(`${t("ベストまであと")} ${(prevBest / 10 - fin).toFixed(1)}${t("秒")}`);
          }
        } else {
          setFinishMsg(t("このモードはベスト記録の対象外"));
        }
        addLog("クリア", score10);
        fx(980, 0.2, "sine", 0.13);
      }
    } else {
      setMiss((m) => m + 1);
      fx(240, 0.1, "sawtooth", 0.08);
    }
  };
  return (
    <div className={ROOT}>
      <Head id="tapnumber" icon="hash" title={t("数字タップ")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("1から25まで順番にタップするタイムアタック。最初のタップで計測開始。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("次")} v={done ? "―" : String(expected)} />
        <Kpi k={t("合計タイム")} v={`${totalTime.toFixed(1)}${t("秒")}`} />
        <Kpi k={t("ミス")} v={String(miss)} />
        <Kpi k={t("残り")} v={String(total - tapped.size)} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1">
          {t("盤面サイズ")}
          <select className={SEL} value={total} onChange={(e) => changeSize(Number(e.target.value))}>
            <option value={9}>3×3</option>
            <option value={16}>4×4</option>
            <option value={25}>5×5</option>
            <option value={36}>6×6</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={reverse} onChange={changeReverse} label={"🔽 " + t("逆順モード")} />🔽 {t("逆順モード")}</label>
        <button className={BTN2} onClick={() => setPaused((p) => !p)} disabled={!started || done}>
          {paused ? `▶ ${t("再開")}` : `⏸ ${t("一時停止")}`}
        </button>
        <button className={BTN} onClick={() => restart()}>{t("シャッフル")}</button>
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">
        {t("経過")} {elapsed.toFixed(1)}{t("秒")} ＋ {t("ペナルティ")} {miss}{t("秒")}（{t("ミス")}×1{t("秒")}）＝ {t("合計")} {totalTime.toFixed(1)}{t("秒")}
      </div>
      <div className="h-2 w-full max-w-md overflow-hidden rounded bg-slate-200 dark:bg-slate-800">
        <div className="h-full bg-sky-500 transition-all duration-200" style={{ width: `${(tapped.size / total) * 100}%` }} />
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("進み具合")}: {tapped.size} / {total}</div>
      {paused && !done && <div className="rounded bg-amber-900/60 px-3 py-2 text-sm font-semibold text-amber-200">{t("一時停止中")}</div>}
      {done && (
        <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
          {t("クリア！タイム")} {totalTime.toFixed(1)}{t("秒")}（{t("ミス")} {miss}）　{t("ランク")} {finishRank}
          {finishMsg && <div>{finishMsg}</div>}
        </div>
      )}
      <div
        className="mx-auto grid w-full max-w-[340px] gap-1.5"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      >
        {nums.map((v) => {
          const isDone = tapped.has(v);
          return (
            <button
              key={v}
              onClick={() => tap(v)}
              disabled={isDone}
              className={`aspect-square rounded text-lg font-bold transition ${
                isDone ? "bg-slate-800 text-slate-600" : v === expected && !done ? "bg-sky-600 text-white ring-2 ring-sky-300" : "bg-slate-700 text-white hover:bg-slate-600"
              }`}
            >
              {v}
            </button>
          );
        })}
      </div>
      <StatsLine stats={stats} bestLabel={t("ベスト（0.1秒単位）")} />
      <LogPanel appId="tapnumber" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 15. 計算ダッシュ ---------------- */
type MdProblem = { text: string; ans: number };
type MdDiff = "easy" | "normal" | "hard";
type MdWrong = { text: string; ans: number; mine: string };
function mdGen(diff: MdDiff = "normal", ops: boolean[] = [true, true, true, true]): MdProblem {
  let allowed = [0, 1, 2, 3].filter((i) => ops[i]);
  if (diff === "easy") allowed = allowed.filter((i) => i !== 3);
  if (!allowed.length) allowed = [0];
  const op = allowed[Math.floor(Math.random() * allowed.length)];
  if (diff === "easy") {
    const a = 1 + Math.floor(Math.random() * 9);
    const b = 1 + Math.floor(Math.random() * 9);
    if (op === 0) return { text: `${a} + ${b}`, ans: a + b };
    if (op === 1) {
      const x = Math.max(a, b), y = Math.min(a, b);
      return { text: `${x} − ${y}`, ans: x - y };
    }
    const m1 = 2 + Math.floor(Math.random() * 8);
    const m2 = 2 + Math.floor(Math.random() * 8);
    return { text: `${m1} × ${m2}`, ans: m1 * m2 };
  }
  if (diff === "hard") {
    if (op === 0) {
      const a = 10 + Math.floor(Math.random() * 90);
      const b = 10 + Math.floor(Math.random() * 90);
      return { text: `${a} + ${b}`, ans: a + b };
    }
    if (op === 1) {
      const a = 20 + Math.floor(Math.random() * 80);
      const b = 10 + Math.floor(Math.random() * (a - 9));
      return { text: `${a} − ${b}`, ans: a - b };
    }
    if (op === 2) {
      const a = 11 + Math.floor(Math.random() * 19);
      const b = 3 + Math.floor(Math.random() * 7);
      return { text: `${a} × ${b}`, ans: a * b };
    }
    const b = 3 + Math.floor(Math.random() * 7);
    const ans = 4 + Math.floor(Math.random() * 12);
    return { text: `${b * ans} ÷ ${b}`, ans };
  }
  const a = 2 + Math.floor(Math.random() * 11);
  const b = 2 + Math.floor(Math.random() * 11);
  if (op === 0) return { text: `${a} + ${b}`, ans: a + b };
  if (op === 1) {
    const x = Math.max(a, b), y = Math.min(a, b);
    return { text: `${x} − ${y}`, ans: x - y };
  }
  if (op === 2) return { text: `${a} × ${b}`, ans: a * b };
  return { text: `${a * b} ÷ ${a}`, ans: b };
}
const MD_OP_LABELS = ["＋", "−", "×", "÷"];
export function MathdashApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [timeLimit, setTimeLimit] = useLocal<number>("webos.newgame1.mathdash.timelimit.v1", 60);
  const [diff, setDiff] = useLocal<MdDiff>("webos.newgame1.mathdash.diff.v1", "normal");
  const [ops, setOps] = useLocal<boolean[]>("webos.newgame1.mathdash.ops.v1", [true, true, true, true]);
  const [playing, setPlaying] = useState(false);
  const [timeLeft, setTimeLeft] = useState(60);
  const [prob, setProb] = useState<MdProblem>(() => mdGen());
  const [input, setInput] = useState("");
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [wrongList, setWrongList] = useState<MdWrong[]>([]);
  const [flash, setFlash] = useState("");
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const { stats, recordScore } = useGameStats("mathdash");
  const { log, addLog, clearLog } = useGameLog("mathdash");
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setTimeLeft((v) => v - 1), 1000);
    return () => clearInterval(id);
  }, [playing]);
  useEffect(() => {
    if (playing && timeLeft <= 0) {
      setPlaying(false);
      setFinalScore(score);
      recordScore(score);
      addLog("終了", score);
      fx(660, 0.2, "sine", 0.13);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, playing]);
  const start = () => {
    setScore(0); setStreak(0); setMaxStreak(0); setAnswered(0); setWrongList([]);
    setTimeLeft(timeLimit); setInput(""); setFlash("");
    setProb(mdGen(diff, ops)); setFinalScore(null); setPlaying(true);
  };
  const submit = () => {
    if (!playing || input.trim() === "" || input.trim() === "-") return;
    setAnswered((n) => n + 1);
    if (Number(input) === prob.ans) {
      setScore((s) => s + 1);
      setStreak((s) => {
        const ns = s + 1;
        setMaxStreak((m) => Math.max(m, ns));
        return ns;
      });
      setFlash(t("正解！"));
      fx(880, 0.08, "sine", 0.11);
    } else {
      setWrongList((prev) => [...prev, { text: prob.text, ans: prob.ans, mine: input }]);
      setStreak(0);
      setFlash(t("不正解…3秒引かれる"));
      setTimeLeft((v) => Math.max(0, v - 3));
      fx(240, 0.15, "sawtooth", 0.1);
    }
    setInput("");
    setProb(mdGen(diff, ops));
  };
  const toggleOp = (i: number) => {
    setOps((prev) => {
      const nx = prev.map((v, k) => (k === i ? !v : v));
      return nx.some(Boolean) ? nx : prev;
    });
  };
  const finalAnswered = answered;
  const accuracy = finalAnswered > 0 ? Math.round((score / finalAnswered) * 100) : 0;
  const perMin = finalScore !== null ? Math.round((finalScore / (timeLimit / 60)) * 10) / 10 : 0;
  const finalRank = finalScore !== null ? rankOf(perMin, 40, 30, 20) : "";
  const keyDigit = (d: string) => {
    if (!playing) return;
    setInput((v) => (v.replace("-", "").length >= 6 ? v : v + d));
  };
  const keySign = () => {
    if (!playing) return;
    setInput((v) => (v.startsWith("-") ? v.slice(1) : `-${v}`));
  };
  return (
    <div className={ROOT}>
      <Head id="mathdash" icon="divide" title={t("計算ダッシュ")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("60秒で計算問題を何問解けるか。不正解は3秒ペナルティ。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("スコア")} v={String(score)} />
        <Kpi k={t("連続正解")} v={String(streak)} />
        <Kpi k={t("最大連続正解")} v={String(maxStreak)} />
        <Kpi k={t("残り")} v={`${Math.max(timeLeft, 0)}${t("秒")}`} />
      </div>
      {!playing && (
        <>
          <div className={SECT}>{t("設定")}</div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-1">
              {t("制限時間")}
              <select className={SEL} value={timeLimit} onChange={(e) => { const v = Number(e.target.value); setTimeLimit(v); setTimeLeft(v); }}>
                <option value={30}>30{t("秒")}</option>
                <option value={60}>60{t("秒")}</option>
                <option value={120}>120{t("秒")}</option>
              </select>
            </label>
            <label className="flex items-center gap-1">
              {t("難易度")}
              <select className={SEL} value={diff} onChange={(e) => setDiff(e.target.value as MdDiff)}>
                <option value="easy">{t("やさしい")}</option>
                <option value="normal">{t("ふつう")}</option>
                <option value="hard">{t("むずかしい")}</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("演算の種類")}</span>
            {MD_OP_LABELS.map((lb, i) => (
              <label key={lb} className="flex items-center gap-1.5 text-sm"><Switch checked={ops[i]} onChange={() => toggleOp(i)} label={lb} />{lb}</label>
            ))}
          </div>
        </>
      )}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {!playing && <button className={BTN} onClick={start}>{finalScore !== null ? t("もう一度") : t("スタート")}</button>}
        {playing && <span className={timeLeft <= 10 ? "font-semibold text-red-400" : ""}>{t("あと")} {Math.max(timeLeft, 0)}{t("秒")}</span>}
      </div>
      <div className="h-2 w-full max-w-md overflow-hidden rounded bg-slate-200 dark:bg-slate-800">
        <div className="h-full bg-sky-500 transition-all duration-500" style={{ width: `${(Math.max(timeLeft, 0) / timeLimit) * 100}%` }} />
      </div>
      {finalScore !== null && !playing && (
        <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
          {t("終了！正解数")} {finalScore}　{t("正答率")} {accuracy}%（{score} / {finalAnswered}）　{t("最大連続正解")} {maxStreak}　{t("ランク")} {finalRank}（{t("1分あたり")} {perMin}{t("問")}）
        </div>
      )}
      {finalScore !== null && !playing && wrongList.length > 0 && (
        <>
          <div className={SECT}>{t("間違えた問題の復習")}</div>
          <div className="flex flex-col gap-1">
            {wrongList.map((w, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 rounded bg-slate-100 px-2 py-1 text-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
                <span className="font-mono">{w.text} = {w.ans}</span>
                <span className="text-xs text-red-300">{t("自分の答え")}: {w.mine}</span>
              </div>
            ))}
          </div>
        </>
      )}
      {playing && (
        <form
          className="flex flex-col items-start gap-3"
          onSubmit={(e) => { e.preventDefault(); submit(); }}
        >
          <div className="text-4xl font-bold tracking-wide">{prob.text} = ?</div>
          {flash && <div className="text-sm font-semibold text-amber-600 dark:text-amber-300">{flash}</div>}
          <div className="flex gap-2">
            <input
              className={IN + " w-32 text-center text-xl font-bold"}
              value={input}
              inputMode="numeric"
              autoFocus
              onChange={(e) => setInput(e.target.value.replace(/[^0-9-]/g, ""))}
              placeholder={t("答え")}
            />
            <button type="submit" className={BTN}>{t("回答")}</button>
          </div>
          <div className="grid w-full max-w-[240px] grid-cols-3 gap-1.5">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
              <button key={d} type="button" className={BTN2 + " py-2 text-lg font-bold"} onClick={() => keyDigit(d)}>{d}</button>
            ))}
            <button type="button" className={BTN2 + " py-2 text-lg font-bold"} onClick={keySign}>±</button>
            <button type="button" className={BTN2 + " py-2 text-lg font-bold"} onClick={() => keyDigit("0")}>0</button>
            <button type="button" className={BTN2 + " py-2 text-lg font-bold"} onClick={() => setInput((v) => v.slice(0, -1))}>⌫</button>
            <button type="button" className={BTN + " col-span-3 py-2 font-bold"} onClick={submit}>{t("決定")}</button>
          </div>
        </form>
      )}
      <StatsLine stats={stats} />
      <LogPanel appId="mathdash" log={log} clearLog={clearLog} />
    </div>
  );
}
/* ---------------- 16. しりとり ---------------- */
const WC_WORDS = [
  "りんご", "ごりら", "らくだ", "だんご", "ごま", "まくら", "らっぱ", "ぱんだ", "だるま", "まめ",
  "めがね", "ねこ", "こま", "まぐろ", "ろば", "ばなな", "なす", "すいか", "かめ", "めだか",
  "かさ", "さくら", "らーめん", "がっこう", "うま", "まほう", "うし", "しか", "かに",
  "にわとり", "りす", "すずめ", "めろん", "ぼうし", "しろくま", "まつげ", "げた", "たぬき",
  "きつね", "ねずみ", "みかん", "かぼちゃ", "やま", "まんが", "がす", "すもう", "うで",
  "でんしゃ", "やさい", "いぬ", "ぬか", "かぜ", "ぜんぶ", "ぶた", "たいこ", "こおり", "りかい",
  "いちご", "ごはん", "はな", "なっとう", "うみ", "みず", "ずぼん", "ほし", "しんぶん", "ぶんぼうぐ",
  "ぐち", "ちず", "ずけ", "けーき", "きのこ", "このは", "はと", "とら", "らじお", "おにぎり",
  "りぼん", "ほん", "もも", "もち", "ちくわ", "わに", "にんじん", "じかん", "かんぱい", "いす",
];
function wcNormalizeLast(w: string): string {
  let s = w.replace(/ー+$/, "");
  if (!s) s = w;
  let ch = s[s.length - 1];
  const map: Record<string, string> = {
    "ゃ": "や", "ゅ": "ゆ", "ょ": "よ", "ぁ": "あ", "ぃ": "い", "ぅ": "う", "ぇ": "え", "ぉ": "お", "ゎ": "わ", "っ": "つ",
  };
  if (map[ch]) ch = map[ch];
  return ch;
}
function wcHeadChar(w: string): string {
  const ch = w[0];
  const map: Record<string, string> = { "ゃ": "や", "ゅ": "ゆ", "ょ": "よ", "ぁ": "あ", "ぃ": "い", "ぅ": "う", "ぇ": "え", "ぉ": "お", "ゎ": "わ", "っ": "つ" };
  return map[ch] ?? ch;
}
function wcCandidates(req: string, used: string[]): string[] {
  return WC_WORDS.filter((x) => wcHeadChar(x) === req && !used.includes(x) && !x.endsWith("ん"));
}
export function WordchainApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [history, setHistory] = useState<string[]>(["しりとり"]);
  const [input, setInput] = useState("");
  const [msg, setMsg] = useState("");
  const [over, setOver] = useState(false);
  const [won, setWon] = useState(false);
  const { stats, recordResult } = useGameStats("wordchain");
  const { log, addLog, clearLog } = useGameLog("wordchain");
  const recordedRef = useRef(false);
  const [cpuStrong, setCpuStrong] = useLocal("webos.newgame1.wordchain.cpu.v1", false);
  const [timerOn, setTimerOn] = useLocal("webos.newgame1.wordchain.timer.v1", false);
  const [startMode, setStartMode] = useLocal("webos.newgame1.wordchain.start.v1", "shiritori");
  const [hintsLeft, setHintsLeft] = useState(3);
  const [hintWord, setHintWord] = useState("");
  const [sortMode, setSortMode] = useState<"order" | "gojuon">("order");
  const [timeLeft, setTimeLeft] = useState(15);
  const [turnStartCandidates, setTurnStartCandidates] = useState(() => wcCandidates(wcNormalizeLast("しりとり"), ["しりとり"]).length);
  const required = wcNormalizeLast(history[history.length - 1]);
  const playerLen = history.reduce((s, w, i) => (i >= 1 && i % 2 === 1 ? s + w.length : s), 0);
  const cpuLen = history.reduce((s, w, i) => (i >= 2 && i % 2 === 0 ? s + w.length : s), 0);
  const finish = (win: boolean, message: string, histForScore?: string[]) => {
    setOver(true);
    setWon(win);
    setMsg(message);
    if (!recordedRef.current) {
      recordedRef.current = true;
      recordResult(win ? "win" : "lose");
      const h = histForScore ?? history;
      const pl = h.reduce((s, w, i) => (i >= 1 && i % 2 === 1 ? s + w.length : s), 0);
      addLog(win ? "勝利" : "敗北", pl);
    }
    fx(win ? 980 : 240, 0.25, "sine", 0.12);
  };
  // 制限時間モード：あなたの手番で15秒カウントダウン
  useEffect(() => {
    if (!timerOn || over) return;
    setTimeLeft(15);
    const id = setInterval(() => setTimeLeft((v) => Math.max(0, Math.round((v - 0.1) * 10) / 10)), 100);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerOn, over, history.length]);
  useEffect(() => {
    if (timerOn && !over && timeLeft <= 0) finish(false, t("時間切れで負け…"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft]);
  const useHint = () => {
    if (over || hintsLeft <= 0) return;
    const cands = wcCandidates(required, history);
    if (!cands.length) { setMsg(t("ヒントにできる言葉がない")); return; }
    setHintsLeft((v) => v - 1);
    setHintWord(cands[Math.floor(Math.random() * cands.length)]);
    fx(740, 0.08, "sine", 0.1);
  };
  const submit = () => {
    if (over) return;
    const w = input.trim();
    setInput("");
    setHintWord("");
    if (!/^[ぁ-んー]+$/.test(w)) { setMsg(t("ひらがなで入力してね")); return; }
    if (w.length < 2) { setMsg(t("2文字以上の言葉にしてね")); return; }
    if (wcHeadChar(w) !== required) { setMsg(t("「") + required + t("」から始まる言葉だよ")); return; }
    if (history.includes(w)) { setMsg(t("その言葉はもう使ったよ")); return; }
    if (w.endsWith("ん")) {
      const nh = [...history, w];
      setHistory(nh);
      finish(false, t("「ん」で終わったので負け…"), nh);
      return;
    }
    const nh = [...history, w];
    const nextReq = wcNormalizeLast(w);
    const cpuCandidates = wcCandidates(nextReq, nh);
    if (!cpuCandidates.length) {
      setHistory(nh);
      finish(true, t("CPUが言葉に詰まった！あなたの勝ち！"), nh);
      return;
    }
    let cpuWord: string;
    if (cpuStrong) {
      // つよい：CPUの言葉の末尾から始まる未使用の言葉が一番少ない言葉を選ぶ
      let best = cpuCandidates[0];
      let bestCount = Infinity;
      for (const cand of cpuCandidates) {
        const after = [...nh, cand];
        const cnt = wcCandidates(wcNormalizeLast(cand), after).length;
        if (cnt < bestCount) { bestCount = cnt; best = cand; }
      }
      cpuWord = best;
    } else {
      cpuWord = cpuCandidates[Math.floor(Math.random() * cpuCandidates.length)];
    }
    const finalHist = [...nh, cpuWord];
    setHistory(finalHist);
    setTurnStartCandidates(wcCandidates(wcNormalizeLast(cpuWord), finalHist).length);
    setMsg(t("CPU:") + " " + cpuWord);
    fx(620, 0.07, "sine", 0.09);
  };
  const pickStartWord = (): string => {
    if (startMode === "ringo") return "りんご";
    if (startMode === "random") {
      const pool = WC_WORDS.filter((x) => !x.endsWith("ん"));
      return pool[Math.floor(Math.random() * pool.length)];
    }
    return "しりとり";
  };
  const restart = () => {
    const sw = pickStartWord();
    setHistory([sw]);
    setTurnStartCandidates(wcCandidates(wcNormalizeLast(sw), [sw]).length);
    setInput(""); setMsg(""); setOver(false); setWon(false);
    setHintsLeft(3); setHintWord(""); setTimeLeft(15);
    recordedRef.current = false;
  };
  const sortedWords = sortMode === "gojuon" ? [...history].sort((a, b) => a.localeCompare(b, "ja")) : history;
  return (
    <div className={ROOT}>
      <Head id="wordchain" icon="letter-text" title={t("しりとり")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("CPUとひらがなでしりとり対決。「ん」で終わる言葉を言ったら負け。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("あなたの長さ")} v={String(playerLen)} />
        <Kpi k={t("CPUの長さ")} v={String(cpuLen)} />
        <Kpi k={t("使った言葉")} v={String(history.length)} />
        <Kpi k={t("CPUの残り候補")} v={String(turnStartCandidates)} />
        <Kpi k={t("ヒント残り")} v={String(hintsLeft)} />
      </div>
      {timerOn && !over && (
        <div>
          <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("残り時間")} {timeLeft.toFixed(1)}{t("秒")}</div>
          <div className="h-2 w-full overflow-hidden rounded bg-slate-200 dark:bg-slate-800"><div className={`h-full transition-all duration-100 ${timeLeft <= 5 ? "bg-red-500" : "bg-lime-500"}`} style={{ width: `${(timeLeft / 15) * 100}%` }} /></div>
        </div>
      )}
      <div className={CARD}>
        <div className={SECT}>{t("設定")}</div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1">{t("CPUの強さ")}
            <select className={SEL} value={cpuStrong ? "strong" : "weak"} onChange={(e) => setCpuStrong(e.target.value === "strong")}>
              <option value="weak">{t("よわい")}</option>
              <option value="strong">{t("つよい")}</option>
            </select>
          </label>
          <label className="flex items-center gap-1">{t("最初の言葉")}
            <select className={SEL} value={startMode} onChange={(e) => setStartMode(e.target.value)}>
              <option value="shiritori">{t("しりとり")}</option>
              <option value="ringo">{t("りんご")}</option>
              <option value="random">{t("ランダム")}</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={timerOn} onChange={setTimerOn} label={t("制限時間モード")} />{t("制限時間モード")}（15{t("秒")}）</label>
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("設定は次の「もう一度」から反映されるものもあるよ")}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {history.map((w, i) => (
          <span key={i} className={`rounded px-2 py-1 text-sm ring-1 ${i % 2 === 0 ? "bg-slate-800 ring-slate-600" : "bg-sky-900/60 ring-sky-700"}`}>{w}</span>
        ))}
      </div>
      <div className="text-sm">
        {over ? (won ? t("あなたの勝ち！") : t("あなたの負け…")) : <>{t("次は「")}<b>{required}</b>{t("」から始まる言葉")}</>}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("あなたの手番の候補数（辞書内）:")} {wcCandidates(required, history).length}</div>
      {msg && <div className="text-sm font-semibold text-amber-600 dark:text-amber-300">{msg}</div>}
      {hintWord && <div className="text-sm text-lime-600 dark:text-lime-300">{t("ヒント:")} {hintWord}</div>}
      {!over ? (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <input className={IN + " w-44"} value={input} onChange={(e) => setInput(e.target.value)} placeholder={t("ひらがなで入力")} />
          <button type="submit" className={BTN}>{t("言う")}</button>
          <button type="button" className={BTN2} onClick={useHint} disabled={hintsLeft <= 0}>{t("ヒント")}（{hintsLeft}）</button>
          <button type="button" className={BTN2} onClick={() => finish(false, t("降参した…"))}>{t("降参")}</button>
        </form>
      ) : (
        <button className={BTN} onClick={restart}>{t("もう一度")}</button>
      )}
      <div className={CARD}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className={SECT}>{t("使った言葉の一覧")}</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">{history.length}{t("個")}</span>
          <span className="ml-auto flex gap-2">
            <Tabs value={sortMode} onChange={setSortMode} items={[
              { value: "order", label: t("言った順") },
              { value: "gojuon", label: t("五十音順") },
            ]} />
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {sortedWords.map((w, i) => (<span key={i} className="rounded bg-slate-100 px-2 py-0.5 text-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">{w}</span>))}
        </div>
      </div>
      <StatsLine stats={stats} />
      <LogPanel appId="wordchain" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 17. クイズバトル ---------------- */
type QzQ = { q: string; choices: string[]; ans: number; cat: string };
const QZ_QUESTIONS: QzQ[] = [
  { q: t("日本の首都は？"), choices: [t("大阪"), t("東京"), t("京都"), t("名古屋")], ans: 1, cat: t("地理") },
  { q: t("水の化学式は？"), choices: ["CO2", "O2", "H2O", "NaCl"], ans: 2, cat: t("理科") },
  { q: t("1年は何か月？"), choices: [t("10か月"), t("11か月"), t("12か月"), t("13か月")], ans: 2, cat: t("常識") },
  { q: t("富士山の標高は約何m？"), choices: ["2776m", "3776m", "4776m", "1776m"], ans: 1, cat: t("地理") },
  { q: t("地球で一番大きな海は？"), choices: [t("大西洋"), t("インド洋"), t("北極海"), t("太平洋")], ans: 3, cat: t("地理") },
  { q: t("7×8は？"), choices: ["54", "56", "48", "64"], ans: 1, cat: t("算数") },
  { q: t("日本の国鳥は？"), choices: [t("ツル"), t("キジ"), t("ハト"), t("スズメ")], ans: 1, cat: t("生き物") },
  { q: t("光の速さは約何km/秒？"), choices: [t("3万km"), t("30万km"), "300km", "30km"], ans: 1, cat: t("理科") },
  { q: t("日本で一番長い川は？"), choices: [t("利根川"), t("信濃川"), t("石狩川"), t("淀川")], ans: 1, cat: t("地理") },
  { q: t("三角形の内角の和は？"), choices: ["90°", "180°", "270°", "360°"], ans: 1, cat: t("算数") },
  { q: t("水が沸騰する温度は？"), choices: ["50℃", "80℃", "100℃", "120℃"], ans: 2, cat: t("理科") },
  { q: t("日本の通貨の単位は？"), choices: [t("ウォン"), t("ドル"), t("円"), t("ユーロ")], ans: 2, cat: t("社会") },
  { q: t("パンダの主食は？"), choices: [t("竹"), t("肉"), t("魚"), t("果物だけ")], ans: 0, cat: t("生き物") },
  { q: t("1週間は何日？"), choices: [t("5日"), t("6日"), t("7日"), t("8日")], ans: 2, cat: t("常識") },
  { q: t("太陽系で一番大きな惑星は？"), choices: [t("土星"), t("木星"), t("海王星"), t("地球")], ans: 1, cat: t("理科") },
  { q: t("日本の都道府県の数は？"), choices: ["43", "45", "47", "50"], ans: 2, cat: t("社会") },
];
const QZ_ENEMIES = ["🟢", "👹", "🐲", "👾", "🦖"];
type QzDiff = "easy" | "normal" | "hard";
function qzEnemyMax(diff: QzDiff, stage: number): number {
  if (diff === "easy") return 30 + stage * 15;
  if (diff === "hard") return 50 + stage * 25;
  return 40 + stage * 20;
}
function qzTaken(diff: QzDiff): number { return diff === "easy" ? 10 : diff === "hard" ? 20 : 15; }
function qzHeal(diff: QzDiff): number { return diff === "hard" ? 20 : 30; }
export function QuizbattleApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [diff, setDiff] = useLocal("webos.newgame1.quizbattle.diff.v1", "normal" as QzDiff);
  const [stage, setStage] = useState(1);
  const [php, setPhp] = useState(100);
  const [ehp, setEhp] = useState(() => qzEnemyMax("normal", 1));
  const [qi, setQi] = useState(0);
  const [order, setOrder] = useState<number[]>(() => QZ_QUESTIONS.map((_, i) => i));
  const [msg, setMsg] = useState("");
  const [over, setOver] = useState(false);
  const [won, setWon] = useState(false);
  const [streak, setStreak] = useState(0);
  const [hintsLeft, setHintsLeft] = useState(3);
  const [hidden, setHidden] = useState<number[]>([]);
  const [timeLeft, setTimeLeft] = useState(15);
  const { stats, recordScore } = useGameStats("quizbattle");
  const { log, addLog, clearLog } = useGameLog("quizbattle");
  const recordedRef = useRef(false);
  const enemyMax = qzEnemyMax(diff, stage);
  const q = QZ_QUESTIONS[order[qi % order.length]];
  const rankText = won ? rankOf(php, 70, 45, 20) : rankOf(stage, 5, 3, 2);
  // 1問の制限時間15秒
  useEffect(() => {
    if (over) return;
    setTimeLeft(15);
    const id = setInterval(() => setTimeLeft((v) => Math.max(0, Math.round((v - 0.1) * 10) / 10)), 100);
    return () => clearInterval(id);
  }, [qi, stage, over]);
  useEffect(() => {
    if (!over && timeLeft <= 0) answer(-1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft]);
  const doWrong = (timeout: boolean) => {
    const np = php - qzTaken(diff);
    setPhp(Math.max(0, np));
    setStreak(0);
    fx(240, 0.15, "sawtooth", 0.1);
    if (np <= 0) {
      setOver(true); setWon(false);
      setMsg(t("やられた…"));
      if (!recordedRef.current) { recordedRef.current = true; recordScore(stage - 1); addLog(t("敗北"), stage - 1); }
      return;
    }
    setMsg(timeout ? t("時間切れ…ダメージを受けた") : t("不正解…ダメージを受けた"));
    advance();
  };
  const advance = () => {
    setHidden([]);
    setQi((v) => v + 1);
    if (qi + 1 >= order.length) setOrder(QZ_QUESTIONS.map((_, i) => i).sort(() => Math.random() - 0.5));
  };
  const answer = (ci: number) => {
    if (over) return;
    if (ci !== q.ans) { doWrong(ci === -1); return; }
    const ns = streak + 1;
    setStreak(ns);
    let dmg = 25 + Math.floor(Math.random() * 11);
    let bonusMsg = "";
    if (ns % 3 === 0) { dmg += 15; bonusMsg = t("連続正解ボーナス！追加15ダメージ"); }
    const ne = ehp - dmg;
    fx(880, 0.1, "sine", 0.12);
    if (ne <= 0) {
      const nst = stage + 1;
      if (nst > 5) {
        setOver(true); setWon(true);
        setMsg(t("全ステージクリア！"));
        if (!recordedRef.current) { recordedRef.current = true; recordScore(stage); addLog(t("勝利"), stage); }
        return;
      }
      setStage(nst);
      setEhp(qzEnemyMax(diff, nst));
      setPhp((v) => Math.min(100, v + qzHeal(diff)));
      setMsg(t("敵を倒した！次の敵が現れた") + `（${t("回復")}+${qzHeal(diff)}）` + (bonusMsg ? " " + bonusMsg : ""));
    } else {
      setEhp(ne);
      setMsg(t("正解！敵にダメージ") + (bonusMsg ? " " + bonusMsg : ""));
    }
    advance();
  };
  const useHalfHint = () => {
    if (over || hintsLeft <= 0) return;
    const wrongs = q.choices.map((_, i) => i).filter((i) => i !== q.ans && !hidden.includes(i));
    if (wrongs.length < 2) return;
    const shuffled = [...wrongs].sort(() => Math.random() - 0.5);
    setHidden([...hidden, shuffled[0], shuffled[1]]);
    setHintsLeft((v) => v - 1);
    fx(740, 0.08, "sine", 0.1);
  };
  const restart = () => {
    setStage(1); setPhp(100); setEhp(qzEnemyMax(diff, 1)); setQi(0);
    setOrder(QZ_QUESTIONS.map((_, i) => i).sort(() => Math.random() - 0.5));
    setMsg(""); setOver(false); setWon(false); setStreak(0); setHintsLeft(3); setHidden([]);
    recordedRef.current = false;
  };
  const bar = (v: number, max: number, color: string) => (
    <div className="h-3 w-full overflow-hidden rounded bg-slate-200 dark:bg-slate-800">
      <div className="h-full transition-all duration-300" style={{ width: `${Math.max(0, (v / max) * 100)}%`, backgroundColor: color }} />
    </div>
  );
  return (
    <div className={ROOT}>
      <Head id="quizbattle" icon="swords" title={t("クイズバトル")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("4択クイズに正解すると敵を攻撃、不正解だとダメージ。全5ステージ制覇を目指そう。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("ステージ")} v={`${stage} / 5`} />
        <Kpi k={t("あなたのHP")} v={String(Math.max(0, php))} />
        <Kpi k={t("敵のHP")} v={String(Math.max(0, ehp))} />
        <Kpi k={t("連続正解")} v={String(streak)} />
        <Kpi k={t("ヒント残り")} v={String(hintsLeft)} />
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("難易度")}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Tabs value={diff} onChange={(v) => { setDiff(v); setEhp(qzEnemyMax(v, stage)); }} items={(["easy", "normal", "hard"] as QzDiff[]).map((d) => ({ value: d, label: d === "easy" ? t("やさしい") : d === "hard" ? t("むずかしい") : t("ふつう") }))} />
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("難易度は次の「もう一度」で最初から反映されるよ")}</span>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={CARD}>
          <div className="mb-1 flex items-center justify-between text-sm"><span><LucideGlyph name="person-standing" size={14} /> {t("あなた")}</span><span>HP {Math.max(0, php)} / 100</span></div>
          {bar(php, 100, "#4ade80")}
        </div>
        <div className={CARD}>
          <div className="mb-1 flex items-center justify-between text-sm">
            <span>{QZ_ENEMIES[Math.min(stage - 1, QZ_ENEMIES.length - 1)]} {t("敵")} {t("ステージ")} {stage} / 5</span>
            <span>HP {Math.max(0, ehp)} / {enemyMax}</span>
          </div>
          {bar(ehp, enemyMax, "#f87171")}
        </div>
      </div>
      {msg && <div className="text-sm font-semibold text-amber-600 dark:text-amber-300">{msg}</div>}
      {over ? (
        <div className="flex flex-col items-start gap-2">
          <div className={`rounded px-3 py-2 text-sm font-semibold ${won ? "bg-emerald-900/60 text-emerald-200" : "bg-red-900/60 text-red-200"}`}>
            {won ? t("全ステージクリア！") : t("ゲームオーバー…到達ステージ") + " " + stage}
            {"　"}{t("ランク")} {rankText}
          </div>
          <button className={BTN} onClick={restart}>{t("もう一度")}</button>
        </div>
      ) : (
        <div className={CARD}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-xs font-semibold text-red-200 ring-1 ring-red-400/40">{q.cat}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("残り時間")} {timeLeft.toFixed(1)}{t("秒")}</span>
            <button className={BTN2 + " ml-auto"} onClick={useHalfHint} disabled={hintsLeft <= 0}>{t("半分消す")}（{hintsLeft}）</button>
          </div>
          <div className="mb-3 h-2 w-full overflow-hidden rounded bg-slate-200 dark:bg-slate-800"><div className={`h-full transition-all duration-100 ${timeLeft <= 5 ? "bg-red-500" : "bg-amber-400"}`} style={{ width: `${(timeLeft / 15) * 100}%` }} /></div>
          <div className="mb-3 text-base font-semibold">Q. {q.q}</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {q.choices.map((c, i) => (
              <button key={i} className={BTN2 + " text-left"} disabled={hidden.includes(i)} style={hidden.includes(i) ? { opacity: 0.3 } : undefined} onClick={() => answer(i)}>{c}</button>
            ))}
          </div>
        </div>
      )}
      <StatsLine stats={stats} bestLabel={t("制覇ステージ数")} />
      <LogPanel appId="quizbattle" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 18. ボール反射パズル ---------------- */
type BbRect = { x: number; y: number; w: number; h: number };
type BbStage = { walls: BbRect[]; goal: { x: number; y: number; r: number }; start: { x: number; y: number } };
const BB_W = 640;
const BB_H = 400;
const BB_STAGES: BbStage[] = [
  {
    start: { x: 40, y: 330 },
    goal: { x: 580, y: 90, r: 20 },
    walls: [{ x: 280, y: 150, w: 24, h: 160 }],
  },
  {
    start: { x: 40, y: 70 },
    goal: { x: 580, y: 330, r: 20 },
    walls: [{ x: 200, y: 0, w: 24, h: 240 }, { x: 420, y: 160, w: 24, h: 240 }],
  },
  {
    start: { x: 40, y: 200 },
    goal: { x: 590, y: 200, r: 18 },
    walls: [
      { x: 180, y: 90, w: 24, h: 220 }, { x: 320, y: 90, w: 24, h: 220 },
      { x: 460, y: 90, w: 24, h: 120 }, { x: 460, y: 290, w: 24, h: 110 },
    ],
  },
  {
    // 4面：下の隙間を通すか、上下の壁で反射して右上へ
    start: { x: 40, y: 200 },
    goal: { x: 580, y: 80, r: 20 },
    walls: [
      { x: 220, y: 0, w: 24, h: 260 },
      { x: 420, y: 140, w: 24, h: 260 },
    ],
  },
  {
    // 5面：中央の壁の上下どちらかを回り込む
    start: { x: 40, y: 200 },
    goal: { x: 590, y: 200, r: 20 },
    walls: [
      { x: 200, y: 120, w: 24, h: 160 },
      { x: 320, y: 60, w: 200, h: 24 },
      { x: 320, y: 316, w: 200, h: 24 },
    ],
  },
];
/* 軌道プレビュー：開始点から角度方向へ進み、壁で1回反射するまでの予測線（純粋関数） */
function bbPreviewPoints(s: BbStage, angleDeg: number): { x: number; y: number }[] {
  const rad = (angleDeg * Math.PI) / 180;
  let x = s.start.x;
  let y = s.start.y;
  let vx = Math.cos(rad);
  let vy = Math.sin(rad);
  const pts: { x: number; y: number }[] = [{ x, y }];
  let reflected = 0;
  const step = 3;
  for (let i = 0; i < 400; i++) {
    x += vx * step;
    y += vy * step;
    let hit = false;
    if (x < 9) { x = 9; vx = Math.abs(vx); hit = true; }
    if (x > BB_W - 9) { x = BB_W - 9; vx = -Math.abs(vx); hit = true; }
    if (y < 9) { y = 9; vy = Math.abs(vy); hit = true; }
    if (y > BB_H - 9) { y = BB_H - 9; vy = -Math.abs(vy); hit = true; }
    for (const w of s.walls) {
      if (x > w.x - 9 && x < w.x + w.w + 9 && y > w.y - 9 && y < w.y + w.h + 9) {
        const dl = Math.abs(x - (w.x - 9));
        const dr = Math.abs(x - (w.x + w.w + 9));
        const dt = Math.abs(y - (w.y - 9));
        const db = Math.abs(y - (w.y + w.h + 9));
        const m = Math.min(dl, dr, dt, db);
        if (m === dl) { x = w.x - 9; vx = -Math.abs(vx); }
        else if (m === dr) { x = w.x + w.w + 9; vx = Math.abs(vx); }
        else if (m === dt) { y = w.y - 9; vy = -Math.abs(vy); }
        else { y = w.y + w.h + 9; vy = Math.abs(vy); }
        hit = true;
      }
    }
    if (hit) {
      pts.push({ x, y });
      reflected++;
      if (reflected >= 1) {
        // 1回反射した先を少しだけ伸ばして終点にする
        pts.push({ x: x + vx * 70, y: y + vy * 70 });
        break;
      }
    }
    if (i === 399) pts.push({ x, y });
  }
  if (pts.length === 1) pts.push({ x: x, y: y });
  return pts;
}
type BbSpeed = "slow" | "normal" | "fast";
const BB_SPEEDS: Record<BbSpeed, number> = { slow: 4.2, normal: 5.2, fast: 6.8 };
export function BallbounceApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ballRef = useRef<{ x: number; y: number; vx: number; vy: number; flying: boolean }>({ x: 40, y: 330, vx: 0, vy: 0, flying: false });
  const [stage, setStage] = useState(0);
  const [angle, setAngle] = useState(-35);
  const [shots, setShots] = useState(0);
  const [totalShots, setTotalShots] = useState(0);
  const [msg, setMsg] = useState("");
  const [cleared, setCleared] = useState(false);
  const [allClear, setAllClear] = useState(false);
  const [speedKey, setSpeedKey] = useLocal("webos.newgame1.ballbounce.speed.v1", "normal" as BbSpeed);
  const [throughRun, setThroughRun] = useState(true);
  const { stats, recordScore } = useGameStats("ballbounce");
  const { log, addLog, clearLog } = useGameLog("ballbounce");
  const loggedRef = useRef(false);
  const speedRef = useRef(BB_SPEEDS.normal);
  speedRef.current = BB_SPEEDS[speedKey] ?? BB_SPEEDS.normal;
  const st = BB_STAGES[stage];
  const totalNow = totalShots + shots;
  const rankText = totalNow <= 8 ? "S" : totalNow <= 12 ? "A" : totalNow <= 18 ? "B" : "C";
  const draw = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const s = BB_STAGES[stage];
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, BB_W, BB_H);
    ctx.fillStyle = "#334155";
    for (const w of s.walls) ctx.fillRect(w.x, w.y, w.w, w.h);
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.arc(s.goal.x, s.goal.y, s.goal.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("G", s.goal.x, s.goal.y + 5);
    const b = ballRef.current;
    if (!b.flying) {
      const pts = bbPreviewPoints(s, angle);
      ctx.strokeStyle = "rgba(125, 211, 252, 0.7)";
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = "#7dd3fc";
    ctx.beginPath();
    ctx.arc(b.x, b.y, 9, 0, Math.PI * 2);
    ctx.fill();
  };
  useEffect(() => {
    ballRef.current = { x: st.start.x, y: st.start.y, vx: 0, vy: 0, flying: false };
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);
  useEffect(() => { draw(); });
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const b = ballRef.current;
      if (b.flying) {
        const s = BB_STAGES[stage];
        for (let sub = 0; sub < 4; sub++) {
          b.x += b.vx / 4;
          b.y += b.vy / 4;
          if (b.x < 9) { b.x = 9; b.vx = Math.abs(b.vx); fx(500, 0.03, "sine", 0.05); }
          if (b.x > BB_W - 9) { b.x = BB_W - 9; b.vx = -Math.abs(b.vx); fx(500, 0.03, "sine", 0.05); }
          if (b.y < 9) { b.y = 9; b.vy = Math.abs(b.vy); fx(500, 0.03, "sine", 0.05); }
          if (b.y > BB_H - 9) { b.y = BB_H - 9; b.vy = -Math.abs(b.vy); fx(500, 0.03, "sine", 0.05); }
          for (const w of s.walls) {
            if (b.x > w.x - 9 && b.x < w.x + w.w + 9 && b.y > w.y - 9 && b.y < w.y + w.h + 9) {
              const dl = Math.abs(b.x - (w.x - 9));
              const dr = Math.abs(b.x - (w.x + w.w + 9));
              const dt = Math.abs(b.y - (w.y - 9));
              const db = Math.abs(b.y - (w.y + w.h + 9));
              const m = Math.min(dl, dr, dt, db);
              if (m === dl) { b.x = w.x - 9; b.vx = -Math.abs(b.vx); }
              else if (m === dr) { b.x = w.x + w.w + 9; b.vx = Math.abs(b.vx); }
              else if (m === dt) { b.y = w.y - 9; b.vy = -Math.abs(b.vy); }
              else { b.y = w.y + w.h + 9; b.vy = Math.abs(b.vy); }
              fx(620, 0.03, "sine", 0.05);
            }
          }
          if (Math.hypot(b.x - s.goal.x, b.y - s.goal.y) < s.goal.r + 6) {
            b.flying = false;
            setCleared(true);
            setMsg(t("ゴール！"));
            fx(980, 0.2, "sine", 0.13);
            if (stage === BB_STAGES.length - 1) {
              setAllClear(true);
              if (throughRun) recordScore(totalShots + shots, true);
              if (!loggedRef.current) { loggedRef.current = true; addLog("クリア", totalShots + shots); }
            }
          }
        }
        draw();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, shots, totalShots, throughRun]);
  const launch = () => {
    if (ballRef.current.flying || cleared) return;
    const rad = (angle * Math.PI) / 180;
    const sp = speedRef.current;
    ballRef.current = { x: st.start.x, y: st.start.y, vx: Math.cos(rad) * sp, vy: Math.sin(rad) * sp, flying: true };
    setShots((v) => v + 1);
    setMsg("");
    fx(700, 0.07, "sine", 0.09);
    const timeoutMs = Math.round(6000 * (BB_SPEEDS.normal / sp));
    setTimeout(() => {
      if (ballRef.current.flying) {
        ballRef.current.flying = false;
        ballRef.current.x = st.start.x;
        ballRef.current.y = st.start.y;
        setMsg(t("届かなかった…角度を変えて再挑戦"));
        draw();
      }
    }, timeoutMs);
  };
  const resetBall = () => {
    ballRef.current = { x: st.start.x, y: st.start.y, vx: 0, vy: 0, flying: false };
    setMsg("");
    draw();
  };
  const retryStage = () => {
    setShots(0);
    setCleared(false);
    setAllClear(false);
    loggedRef.current = false;
    resetBall();
  };
  const selectStage = (idx: number) => {
    setThroughRun(false);
    setStage(idx);
    setShots(0); setCleared(false); setAllClear(false); setMsg("");
    loggedRef.current = false;
  };
  const nextStage = () => {
    setTotalShots((v) => v + shots);
    setShots(0);
    setCleared(false);
    setMsg("");
    setStage((v) => Math.min(BB_STAGES.length - 1, v + 1));
  };
  const restartAll = () => {
    setStage(0); setShots(0); setTotalShots(0); setCleared(false); setAllClear(false); setMsg("");
    setThroughRun(true);
    loggedRef.current = false;
  };
  return (
    <div className={ROOT}>
      <Head id="ballbounce" icon="🏐" title={t("ボール反射パズル")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("角度を決めてボールを発射。壁やブロックで反射してゴールの円に入れよう。全5ステージ。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("ステージ")} v={`${stage + 1} / ${BB_STAGES.length}`} />
        <Kpi k={t("この面の発射")} v={String(shots)} />
        <Kpi k={t("総発射数")} v={String(totalNow)} />
        <Kpi k={t("角度")} v={`${angle}°`} />
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("ステージ選択")}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          {BB_STAGES.map((_, i) => (
            <button key={i} className={stage === i ? BTN : BTN2} onClick={() => selectStage(i)}>{i + 1}</button>
          ))}
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("手動で選ぶと通し記録にはならないよ")}</span>
        </div>
        <div className={SECT}>{t("速さ")}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Tabs value={speedKey} onChange={setSpeedKey} items={(["slow", "normal", "fast"] as BbSpeed[]).map((k) => ({ value: k, label: k === "slow" ? t("おそい") : k === "fast" ? t("はやい") : t("ふつう") }))} />
        </div>
      </div>
      {msg && <div className="text-sm font-semibold text-amber-600 dark:text-amber-300">{msg}</div>}
      <canvas ref={canvasRef} width={BB_W} height={BB_H} className="mx-auto w-full max-w-[560px] rounded-xl ring-1 ring-slate-700" />
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          {t("角度")} {angle}°
          <input type="range" min={-80} max={80} value={angle} onChange={(e) => { setAngle(Number(e.target.value)); }} className="w-44 accent-sky-500" />
        </label>
        <button className={BTN2} onClick={() => setAngle((a) => Math.max(-80, a - 5))}>−5°</button>
        <button className={BTN2} onClick={() => setAngle((a) => Math.min(80, a + 5))}>+5°</button>
        <button className={BTN2} onClick={() => setAngle((a) => Math.max(-80, a - 1))}>−1°</button>
        <button className={BTN2} onClick={() => setAngle((a) => Math.min(80, a + 1))}>+1°</button>
        <input className={IN + " w-20"} type="number" min={-80} max={80} value={angle} onChange={(e) => { const v = Number(e.target.value); if (!Number.isNaN(v)) setAngle(Math.max(-80, Math.min(80, v))); }} aria-label={t("角度")} />
        <button className={BTN} onClick={launch} disabled={cleared}>{t("発射")}</button>
        <button className={BTN2} onClick={resetBall}>{t("ボールを戻す")}</button>
        <button className={BTN2} onClick={retryStage}>{t("この面をやり直す")}</button>
        {cleared && !allClear && <button className={BTN} onClick={nextStage}>{t("次のステージ")}</button>}
        {allClear && <button className={BTN} onClick={restartAll}>{t("最初から")}</button>}
      </div>
      {allClear && (
        <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
          {t("全ステージクリア！総発射数")} {totalNow}　{t("ランク")} {rankText}
          {!throughRun && <>　（{t("手動選択のため記録なし")}）</>}
        </div>
      )}
      <StatsLine stats={stats} bestLabel={t("最少総発射数")} />
      <LogPanel appId="ballbounce" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 19. 漢字探し ---------------- */
const KJ_PAIRS: [string, string][] = [
  ["日", "曰"], ["大", "太"], ["人", "入"], ["千", "干"], ["未", "末"], ["土", "士"],
  ["白", "自"], ["王", "玉"], ["木", "本"], ["目", "日"], ["力", "刀"], ["今", "令"],
  ["己", "已"], ["治", "冶"], ["語", "吾"], ["早", "草"], ["力", "加"], ["青", "晴"],
];
type KjDiff = "easy" | "normal" | "hard";
function kjGridFor(diff: KjDiff, solvedCount: number): number {
  if (diff === "easy") return 4;
  if (diff === "hard") return solvedCount >= 6 ? 7 : solvedCount >= 3 ? 6 : 5;
  return solvedCount >= 6 ? 6 : solvedCount >= 3 ? 5 : 4;
}
export function KanjisearchApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [limitSec, setLimitSec] = useLocal("webos.newgame1.kanjisearch.limit.v1", 60);
  const [diff, setDiff] = useLocal("webos.newgame1.kanjisearch.diff.v1", "normal" as KjDiff);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [timeLeft, setTimeLeft] = useState(600);
  const [solved, setSolved] = useState(0);
  const [misses, setMisses] = useState(0);
  const [combo, setCombo] = useState(0);
  const [pair, setPair] = useState<[string, string]>(KJ_PAIRS[0]);
  const [oddIdx, setOddIdx] = useState(0);
  const [gridN, setGridN] = useState(4);
  const [flash, setFlash] = useState("");
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const { stats, recordScore } = useGameStats("kanjisearch");
  const { log, addLog, clearLog } = useGameLog("kanjisearch");
  const loggedRef = useRef(false);
  const limitUnits = limitSec * 10;
  const diffRef = useRef(diff);
  diffRef.current = diff;
  const poolFor = (d: KjDiff): [string, string][] => (d === "easy" ? KJ_PAIRS.slice(0, 6) : KJ_PAIRS);
  const newRound = (solvedCount: number) => {
    const d = diffRef.current;
    const n = kjGridFor(d, solvedCount);
    setGridN(n);
    const pool = poolFor(d);
    setPair(pool[Math.floor(Math.random() * pool.length)]);
    setOddIdx(Math.floor(Math.random() * n * n));
  };
  useEffect(() => {
    if (!playing || paused) return;
    const id = setInterval(() => setTimeLeft((v) => v - 1), 100);
    return () => clearInterval(id);
  }, [playing, paused]);
  useEffect(() => {
    if (playing && timeLeft <= 0) {
      setPlaying(false);
      setPaused(false);
      setFinalScore(solved);
      recordScore(solved);
      if (!loggedRef.current) { loggedRef.current = true; addLog("ゲームオーバー", solved); }
      fx(660, 0.2, "sine", 0.13);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, playing]);
  const start = () => {
    setSolved(0); setMisses(0); setCombo(0); setTimeLeft(limitUnits); setFinalScore(null); setFlash("");
    setPaused(false);
    loggedRef.current = false;
    newRound(0);
    setPlaying(true);
  };
  const tap = (i: number) => {
    if (!playing || paused) return;
    if (i === oddIdx) {
      const ns = solved + 1;
      setSolved(ns);
      const nc = combo + 1;
      setCombo(nc);
      // コンボ：連続正解で +0.5秒（上限は制限時間まで）
      setTimeLeft((v) => Math.min(limitUnits, v + 5));
      setFlash(t("正解！") + (nc >= 2 ? ` ${nc}${t("コンボ")}` : ""));
      fx(920, 0.07, "sine", 0.11);
      newRound(ns);
    } else {
      setMisses((v) => v + 1);
      setCombo(0);
      setFlash(t("違う…3秒引かれる"));
      setTimeLeft((v) => v - 30);
      fx(240, 0.12, "sawtooth", 0.09);
    }
  };
  const normalized = limitSec > 0 ? Math.round((solved * 60) / limitSec) : solved;
  const finalNormalized = finalScore !== null && limitSec > 0 ? Math.round((finalScore * 60) / limitSec) : 0;
  const rankText = rankOf(finalNormalized, 25, 18, 12);
  return (
    <div className={ROOT}>
      <Head id="kanjisearch" icon="🈳" title={t("漢字探し")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("似た漢字の中に1つだけ違う漢字が混ざっている。制限時間で何個見つけられるか。解くほど盤面が大きくなる。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("見つけた数")} v={String(solved)} />
        <Kpi k={t("残り")} v={`${(Math.max(timeLeft, 0) / 10).toFixed(1)}${t("秒")}`} />
        <Kpi k={t("ミス")} v={String(misses)} />
        <Kpi k={t("コンボ")} v={String(combo)} />
        <Kpi k={t("盤面")} v={`${gridN}×${gridN}`} />
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("設定")}</div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span>{t("制限時間")}</span>
          <Tabs value={String(limitSec)} onChange={(v) => { const s = Number(v); setLimitSec(s); if (!playing) setTimeLeft(s * 10); }} items={[30, 60, 90].map((s) => ({ value: String(s), label: `${s}${t("秒")}` }))} />
          <span className="ml-2">{t("難易度")}</span>
          <Tabs value={diff} onChange={setDiff} items={(["easy", "normal", "hard"] as KjDiff[]).map((d) => ({ value: d, label: d === "easy" ? t("やさしい") : d === "hard" ? t("むずかしい") : t("ふつう") }))} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {!playing && <button className={BTN} onClick={start}>{finalScore !== null ? t("もう一度") : t("スタート")}</button>}
        {playing && <button className={BTN2} onClick={() => setPaused((v) => !v)}>{paused ? t("再開") : t("一時停止")}</button>}
        {paused && <span className="font-semibold text-amber-600 dark:text-amber-300">{t("一時停止中")}</span>}
      </div>
      <div className="h-2 w-full max-w-md overflow-hidden rounded bg-slate-200 dark:bg-slate-800">
        <div className="h-full bg-emerald-500 transition-all duration-100" style={{ width: `${(Math.max(timeLeft, 0) / limitUnits) * 100}%` }} />
      </div>
      {flash && playing && <div className="text-sm font-semibold text-amber-600 dark:text-amber-300">{flash}</div>}
      {finalScore !== null && !playing && (
        <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
          {t("終了！見つけた数")} {finalScore}　{t("60秒換算")} {finalNormalized}　{t("ランク")} {rankText}　{t("ミス")} {misses}
        </div>
      )}
      <div className="mx-auto grid w-full max-w-[360px] gap-1.5" style={{ gridTemplateColumns: `repeat(${gridN}, minmax(0,1fr))` }}>
        {Array.from({ length: gridN * gridN }, (_, i) => (
          <button
            key={`${pair[0]}-${oddIdx}-${i}`}
            onClick={() => tap(i)}
            disabled={!playing || paused}
            className="flex aspect-square items-center justify-center rounded bg-slate-800 text-2xl text-slate-100 transition hover:bg-slate-700 disabled:opacity-80"
          >
            {paused ? "？" : i === oddIdx ? pair[1] : pair[0]}
          </button>
        ))}
      </div>
      <StatsLine stats={stats} />
      <LogPanel appId="kanjisearch" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 20. カラーキャッチ ---------------- */
const CC_COLORS = [
  { name: "赤", css: "#ef4444" },
  { name: "青", css: "#3b82f6" },
  { name: "緑", css: "#22c55e" },
  { name: "黄", css: "#eab308" },
];
const CC_SYMBOLS = ["●", "▲", "■", "◆"];
type CcBall = { id: number; x: number; y: number; color: number; vy: number };
type CcDiff = "easy" | "normal" | "hard";
const CC_DIFFS: Record<CcDiff, { speed: number; spawn: number }> = {
  easy: { speed: 0.8, spawn: 1.25 },
  normal: { speed: 1, spawn: 1 },
  hard: { speed: 1.3, spawn: 0.8 },
};
export function ColorcatchApp() {
  const [sound] = useSound();
  const fx = (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => { if (sound) beep(f, d, ty, g, w); };
  const [diff, setDiff] = useLocal("webos.newgame1.colorcatch.diff.v1", "normal" as CcDiff);
  const [livesChoice, setLivesChoice] = useLocal("webos.newgame1.colorcatch.lives.v1", 3);
  const [showSymbol, setShowSymbol] = useLocal("webos.newgame1.colorcatch.symbol.v1", false);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [balls, setBalls] = useState<CcBall[]>([]);
  const [basketX, setBasketX] = useState(150);
  const [basketColor, setBasketColor] = useState(0);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [combo, setCombo] = useState(0);
  const [comboMsg, setComboMsg] = useState("");
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const idRef = useRef(1);
  const spawnRef = useRef(0);
  const stateRef = useRef({ basketX: 150, basketColor: 0, score: 0, lives: 3 });
  stateRef.current = { basketX, basketColor, score, lives };
  const comboRef = useRef({ combo: 0, lastColor: -1 });
  const diffRef = useRef(CC_DIFFS.normal);
  diffRef.current = CC_DIFFS[diff] ?? CC_DIFFS.normal;
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const { stats, recordScore } = useGameStats("colorcatch");
  const { log, addLog, clearLog } = useGameLog("colorcatch");
  const recordedRef = useRef(false);
  const ccNames = [t("赤"), t("青"), t("緑"), t("黄")];
  const ballsRef = useRef<CcBall[]>([]);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      if (pausedRef.current) return;
      spawnRef.current--;
      const st = stateRef.current;
      const dm = diffRef.current;
      let next = ballsRef.current.map((b) => ({ ...b, y: b.y + b.vy }));
      if (spawnRef.current <= 0) {
        spawnRef.current = Math.max(4, Math.round((16 + Math.floor(Math.random() * 10)) * dm.spawn));
        next.push({
          id: idRef.current++,
          x: 16 + Math.random() * 300,
          y: -16,
          color: Math.floor(Math.random() * 4),
          vy: (2.4 + Math.random() * 1.4 + st.score / 300) * dm.speed,
        });
      }
      const kept: CcBall[] = [];
      for (const b of next) {
        if (b.y >= 268) {
          const caught = Math.abs(b.x - (st.basketX + 45)) < 52;
          if (caught) {
            if (b.color === st.basketColor) {
              // コンボ：同色を連続キャッチで加算、5コンボごとに+15
              const cr = comboRef.current;
              const nc = cr.lastColor === b.color ? cr.combo + 1 : 1;
              comboRef.current = { combo: nc, lastColor: b.color };
              setCombo(nc);
              let add = 10;
              if (nc % 5 === 0) { add += 15; setComboMsg(`${nc}${t("コンボ！ボーナス+15")}`); }
              else setComboMsg("");
              setScore((s) => s + add);
              fx(920, 0.06, "sine", 0.1);
            } else {
              comboRef.current = { combo: 0, lastColor: -1 };
              setCombo(0); setComboMsg("");
              setLives((l) => l - 1);
              setScore((s) => Math.max(0, s - 5));
              fx(240, 0.12, "sawtooth", 0.09);
            }
          } else if (b.color === st.basketColor) {
            comboRef.current = { combo: 0, lastColor: -1 };
            setCombo(0); setComboMsg("");
            setLives((l) => l - 1);
            fx(300, 0.12, "sawtooth", 0.09);
          }
          continue;
        }
        kept.push(b);
      }
      ballsRef.current = kept;
      setBalls(kept);
    }, 40);
    return () => clearInterval(id);
  }, [playing]);
  useEffect(() => {
    if (playing && lives <= 0) {
      setPlaying(false);
      setPaused(false);
      setFinalScore(score);
      if (!recordedRef.current) {
        recordedRef.current = true;
        recordScore(score);
        addLog("ゲームオーバー", score);
      }
      fx(220, 0.3, "sawtooth", 0.12);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lives, playing]);
  // キーボード操作：←/→で移動、1〜4で色切替
  useEffect(() => {
    if (!playing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") setBasketX((x) => Math.max(0, x - 30));
      else if (e.key === "ArrowRight") setBasketX((x) => Math.min(250, x + 30));
      else if (e.key >= "1" && e.key <= "4") setBasketColor(Number(e.key) - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing]);
  const start = () => {
    ballsRef.current = [];
    comboRef.current = { combo: 0, lastColor: -1 };
    setCombo(0); setComboMsg("");
    setBalls([]); setScore(0); setLives(livesChoice); setFinalScore(null);
    setBasketX(150); setBasketColor(0);
    spawnRef.current = 0;
    recordedRef.current = false;
    setPaused(false);
    setPlaying(true);
  };
  const onMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * 340 - 45;
    setBasketX(Math.max(0, Math.min(250, x)));
  };
  const rankText = finalScore !== null ? rankOf(finalScore, 300, 200, 120) : "";
  return (
    <div className={ROOT}>
      <Head id="colorcatch" icon="🧺" title={t("カラーキャッチ")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("落ちてくるボールを、カゴと同じ色の時だけキャッチ。カゴの色はボタンで切り替え、違う色を取ったり同じ色を逃すとライフが減る。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("スコア")} v={String(score)} />
        <Kpi k={t("ライフ")} v={String(Math.max(0, lives))} />
        <Kpi k={t("コンボ")} v={String(combo)} />
        <Kpi k={t("カゴの色")} v={ccNames[basketColor]} />
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("設定")}</div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span>{t("難易度")}</span>
          <Tabs value={diff} onChange={setDiff} items={(["easy", "normal", "hard"] as CcDiff[]).map((d) => ({ value: d, label: d === "easy" ? t("やさしい") : d === "hard" ? t("むずかしい") : t("ふつう") }))} />
          <span className="ml-2">{t("ライフ")}</span>
          <Tabs value={String(livesChoice)} onChange={(v) => setLivesChoice(Number(v))} items={[3, 5].map((n) => ({ value: String(n), label: String(n) }))} />
          <label className="flex items-center gap-2 text-sm"><Switch checked={showSymbol} onChange={setShowSymbol} label={t("記号表示")} />{t("記号表示")}</label>
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("キーボード：←→で移動、1〜4で色切替")}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>{t("ライフ:")} <b>{"❤️".repeat(Math.max(0, lives))}</b></span>
        {!playing && <button className={BTN} onClick={start}>{finalScore !== null ? t("もう一度") : t("スタート")}</button>}
        {playing && <button className={BTN2} onClick={() => setPaused((v) => !v)}>{paused ? t("再開") : t("一時停止")}</button>}
        {paused && <span className="font-semibold text-amber-600 dark:text-amber-300">{t("一時停止中")}</span>}
        {comboMsg && <span className="font-semibold text-pink-300">{comboMsg}</span>}
      </div>
      {finalScore !== null && !playing && (
        <div className="rounded bg-red-900/60 px-3 py-2 text-sm font-semibold text-red-200">
          {t("ゲームオーバー！スコア")} {finalScore}　{t("ランク")} {rankText}
        </div>
      )}
      <div
        className="relative mx-auto h-[300px] w-full max-w-[340px] touch-none overflow-hidden rounded-xl bg-slate-800 ring-1 ring-slate-700"
        onPointerMove={onMove}
        onPointerDown={onMove}
      >
        {balls.map((b) => (
          <div
            key={b.id}
            className="absolute flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white ring-2 ring-white/40"
            style={{ left: b.x, top: b.y, backgroundColor: CC_COLORS[b.color].css }}
          >
            {showSymbol ? CC_SYMBOLS[b.color] : ""}
          </div>
        ))}
        <div
          className="absolute flex h-7 w-[90px] items-center justify-center rounded-b-xl rounded-t-sm text-xs font-bold text-white ring-2 ring-white/50 transition-[left] duration-75"
          style={{ left: basketX, bottom: 6, backgroundColor: CC_COLORS[basketColor].css }}
        >
          {ccNames[basketColor]}
        </div>
        {!playing && finalScore === null && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-600 dark:text-slate-300">{t("スタートを押すとボールが落ちてくる")}</div>
        )}
        {paused && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/60 text-sm font-semibold text-slate-100">{t("一時停止中")}</div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button className={BTN2} onClick={() => setBasketX((x) => Math.max(0, x - 30))}><LucideGlyph name="chevron-left" size={14} /></button>
        {CC_COLORS.map((c, i) => (
          <button
            key={c.name}
            className={basketColor === i ? BTN : BTN2}
            style={basketColor === i ? { backgroundColor: c.css } : undefined}
            onClick={() => setBasketColor(i)}
          >
            {ccNames[i]}
          </button>
        ))}
        <button className={BTN2} onClick={() => setBasketX((x) => Math.min(250, x + 30))}><LucideGlyph name="chevron-right" size={14} /></button>
      </div>
      <StatsLine stats={stats} />
      <LogPanel appId="colorcatch" log={log} clearLog={clearLog} />
    </div>
  );
}
