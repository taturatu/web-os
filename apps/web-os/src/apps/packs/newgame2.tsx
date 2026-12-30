import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import type { ReactNode } from "react";
import { AppHeader, BTN, BTN2, CARD as KIT_CARD, H, IN, LBL, ROOT, SECT as KIT_SECT, SEL, StatsLine, Switch, Tabs, beep, useGameStats, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-newgame2";
import { I18nText } from "../../components/I18nText";

/* ゲームパック2・新規ゲーム20本（2026-11-30）。
   B18 改修（2026-12-01）：デザイン刷新（アプリ別アクセント色ヘッダー／KPIカード／セクション構成）＋
   全本に効果音の切替・プレイ履歴（統計つき）・履歴CSV書き出しの共通基盤と、本ごとに7〜9個の
   遊びの機能を追加。既存の保存キー（webos.scores.v1＝shared の統合スコア、webos.fishing.collection.v1、
   webos.farming.v1、webos.idleclick.v1、webos.petgame.v1）は形式不変で維持し、追加分は新規キー
   webos.newgame2.* と optional フィールドのみ。日付は全てローカル日付で処理する。 */

/* D18: local CARD/SECT now alias the shared WebUI kit (light/dark). */
const CARD = KIT_CARD;
const SECT = KIT_SECT;

/* アプリ別アクセント色（ヘッダーのアイコンチップ） */
const ACC: Record<string, string> = {
  wordsearch: "bg-emerald-500/20 ring-emerald-400/40",
  crosswordmini: "bg-amber-500/20 ring-amber-400/40",
  anagram: "bg-sky-500/20 ring-sky-400/40",
  numberguess: "bg-indigo-500/20 ring-indigo-400/40",
  numcode: "bg-slate-400/20 ring-slate-300/40",
  rhythmgame: "bg-fuchsia-500/20 ring-fuchsia-400/40",
  pianotiles: "bg-slate-400/20 ring-slate-300/40",
  fruitcatch: "bg-rose-500/20 ring-rose-400/40",
  balloonpop: "bg-red-500/20 ring-red-400/40",
  bugtap: "bg-lime-500/20 ring-lime-400/40",
  fishing: "bg-cyan-500/20 ring-cyan-400/40",
  archery: "bg-orange-500/20 ring-orange-400/40",
  bowling: "bg-violet-500/20 ring-violet-400/40",
  golfputt: "bg-teal-500/20 ring-teal-400/40",
  racing: "bg-blue-500/20 ring-blue-400/40",
  defense: "bg-yellow-500/20 ring-yellow-400/40",
  farming: "bg-green-500/20 ring-green-400/40",
  tycoonmini: "bg-amber-500/20 ring-amber-400/40",
  idleclick: "bg-sky-500/20 ring-sky-400/40",
  petgame: "bg-pink-500/20 ring-pink-400/40",
};

/* D18: header is the kit AppHeader — no emoji icon tile (id/icon kept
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
  return useLocal("webos.newgame2.sound.v1", true);
}
function SoundBtn() {
  const [on, setOn] = useSound();
  return (
    <button className={BTN2} onClick={() => setOn(!on)} title={t("効果音")}>
      {on ? <LucideGlyph name="volume-2" size={16} /> : <LucideGlyph name="volume-x" size={16} />}
    </button>
  );
}
/* 効果音つき beep（パック共通設定が OFF のときは鳴らさない） */
function useFx() {
  const [sound] = useSound();
  return (f = 880, d = 0.12, ty: OscillatorType = "sine", g = 0.15, w = 0) => {
    if (sound) beep(f, d, ty, g, w);
  };
}

/* プレイ履歴（全ゲーム共通）：日時・結果ラベル・スコアを端末に記録する */
interface GLog { at: number; label: string; score: number | null }
function useGameLog(appId: string) {
  const [log, setLog] = useLocal<GLog[]>(`webos.newgame2.${appId}.log.v1`, []);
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
const rand = (n: number) => Math.floor(Math.random() * n);
const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
/* ---------------- 1. ワードサーチ ---------------- */
const WS_WORDS = ["サクラ", "ネコ", "イヌ", "ウミ", "ヤマ", "ソラ", "ホシ", "ツキ", "カゼ", "ユキ", "ハナ", "クモ"];
const WS_FILL = "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン";
type WsPlace = { word: string; cells: number[] };
function wsBuild(size: number, count: number, diag: boolean): { grid: string[]; words: string[]; places: WsPlace[] } {
  const words = shuffle(WS_WORDS).slice(0, count);
  const grid = Array.from({ length: size * size }, () => "");
  const places: WsPlace[] = [];
  const dirs: [number, number][] = diag ? [[0, 1], [1, 0], [1, 1], [1, -1]] : [[0, 1], [1, 0]];
  for (const w of words) {
    for (let k = 0; k < 120; k++) {
      const [dr, dc] = dirs[rand(dirs.length)];
      const len = w.length;
      const r = rand(size), c = rand(size);
      const er = r + dr * (len - 1), ec = c + dc * (len - 1);
      if (er < 0 || er >= size || ec < 0 || ec >= size) continue;
      const cells: number[] = [];
      let ok = true;
      for (let i = 0; i < len; i++) {
        const idx = (r + dr * i) * size + (c + dc * i);
        cells.push(idx);
        if (grid[idx] && grid[idx] !== w[i]) { ok = false; break; }
      }
      if (!ok) continue;
      cells.forEach((idx, i) => { grid[idx] = w[i]; });
      places.push({ word: w, cells });
      break;
    }
  }
  return { grid: grid.map((ch) => ch || WS_FILL[rand(WS_FILL.length)]), words: places.map((p) => p.word), places };
}
export function WordsearchApp() {
  const [diff, setDiff] = useLocal<string>("webos.newgame2.wordsearch.diff.v1", "easy");
  const [bestTime, setBestTime] = useLocal<number>("webos.newgame2.wordsearch.besttime.v1", 0);
  const size = diff === "easy" ? 8 : 10;
  const wcount = diff === "easy" ? 5 : 7;
  const diag = diff === "hard";
  const [game, setGame] = useState(() => wsBuild(size, wcount, diag));
  const [sel, setSel] = useState<number | null>(null);
  const [foundWords, setFoundWords] = useState<string[]>([]);
  const [foundCells, setFoundCells] = useState<number[]>([]);
  const [msg, setMsg] = useState("");
  const [miss, setMiss] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintCells, setHintCells] = useState<number[]>([]);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [gaveUp, setGaveUp] = useState(false);
  const { stats, recordResult } = useGameStats("wordsearch");
  const { log, addLog, clearLog } = useGameLog("wordsearch");
  const fx = useFx();
  const doneRef = useRef(false);
  const won = game.words.length > 0 && foundWords.length >= game.words.length;
  const score = Math.max(0, foundWords.length * 100 - elapsed - hintsUsed * 50 - miss * 10);
  useEffect(() => {
    if (won || gaveUp || paused) return;
    const id = setInterval(() => setElapsed((v) => v + 1), 1000);
    return () => clearInterval(id);
  }, [won, gaveUp, paused]);
  useEffect(() => {
    if (won && !doneRef.current) {
      doneRef.current = true;
      recordResult("win");
      addLog(t("クリア"), score);
      if (bestTime === 0 || elapsed < bestTime) setBestTime(elapsed);
      fx(880, 0.15, "sine", 0.14);
      fx(1174, 0.2, "sine", 0.14, 0.15);
    }
    if (!won) doneRef.current = doneRef.current && won;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won]);
  const tap = (idx: number) => {
    if (won || gaveUp || paused) return;
    if (sel === null) { setSel(idx); setMsg(""); return; }
    if (idx === sel) { setSel(null); return; }
    const r1 = Math.floor(sel / size), c1 = sel % size;
    const r2 = Math.floor(idx / size), c2 = idx % size;
    const dr = r2 - r1, dc = c2 - c1;
    let line: number[] | null = null;
    if (dr === 0 || dc === 0 || (diag && Math.abs(dr) === Math.abs(dc))) {
      const steps = Math.max(Math.abs(dr), Math.abs(dc));
      const sr = dr === 0 ? 0 : dr > 0 ? 1 : -1;
      const sc = dc === 0 ? 0 : dc > 0 ? 1 : -1;
      line = [];
      for (let i = 0; i <= steps; i++) line.push((r1 + sr * i) * size + (c1 + sc * i));
    }
    if (line) {
      const text = line.map((i) => game.grid[i]).join("");
      const rev = [...text].reverse().join("");
      const hit = game.words.find((w) => !foundWords.includes(w) && (w === text || w === rev));
      if (hit) {
        setFoundWords([...foundWords, hit]);
        setFoundCells([...foundCells, ...line]);
        setMsg(t("見つけた！"));
        fx(920, 0.08, "sine", 0.12);
        setSel(null);
        return;
      }
    }
    setMiss(miss + 1);
    setMsg(t("ちがうみたい…"));
    fx(240, 0.12, "sawtooth", 0.08);
    setSel(idx);
  };
  const useHint = () => {
    if (won || gaveUp || hintsUsed >= 3) return;
    const p = game.places.find((pl) => !foundWords.includes(pl.word));
    if (!p) return;
    setHintsUsed(hintsUsed + 1);
    setHintCells([p.cells[0]]);
    fx(660, 0.1, "sine", 0.1);
    setTimeout(() => setHintCells([]), 3000);
  };
  const giveUp = () => {
    if (won || gaveUp) return;
    setGaveUp(true);
    setFoundCells(game.places.flatMap((p) => p.cells));
    addLog(t("クリア（答え使用）"), score);
    fx(300, 0.2, "sawtooth", 0.1);
  };
  const restart = (d: string) => {
    const s = d === "easy" ? 8 : 10;
    setGame(wsBuild(s, d === "easy" ? 5 : 7, d === "hard"));
    setSel(null);
    setFoundWords([]);
    setFoundCells([]);
    setMsg("");
    setMiss(0);
    setHintsUsed(0);
    setHintCells([]);
    setPaused(false);
    setElapsed(0);
    setGaveUp(false);
    doneRef.current = false;
  };
  const changeDiff = (d: string) => { setDiff(d); restart(d); };
  const rank = rankOf(score, game.words.length * 100 - 80, game.words.length * 100 - 180, game.words.length * 100 - 320);
  return (
    <div className={ROOT}>
      <Head id="wordsearch" icon="search" title={t("ワードサーチ")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("単語の最初と最後の文字をタップして探そう。難易度によって盤面と方向が変わるよ。")}</p>
      <div>
        <div className={SECT}>{t("難易度")}</div>
        <div className="mt-1">
          <Tabs value={diff} onChange={changeDiff} items={[
            { value: "easy", label: t("かんたん") },
            { value: "normal", label: t("ふつう") },
            { value: "hard", label: t("むずかしい（斜めあり）") },
          ]} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("見つけた数")} v={`${foundWords.length} / ${game.words.length}`} />
        <Kpi k={t("経過時間")} v={`${elapsed}${t("秒")}`} />
        <Kpi k={t("スコア")} v={String(score)} />
        <Kpi k={t("ミス")} v={String(miss)} />
        <Kpi k={t("ヒント残り")} v={String(3 - hintsUsed)} />
        <Kpi k={t("ベストタイム")} v={bestTime > 0 ? `${bestTime}${t("秒")}` : "—"} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {game.words.map((w) => (
          <span key={w} className={`rounded px-2 py-0.5 text-sm ${foundWords.includes(w) ? "bg-emerald-700 text-white line-through" : "bg-slate-200 dark:bg-slate-700"}`}>{w}</span>
        ))}
      </div>
      {paused ? (
        <div className="flex h-48 w-full max-w-[400px] items-center justify-center rounded-xl bg-slate-900 text-sm text-slate-500 dark:text-slate-400 ring-1 ring-slate-700">{t("一時停止中…盤面は隠れているよ")}</div>
      ) : (
        <div className="grid w-full max-w-[400px] gap-1" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}>
          {game.grid.map((ch, i) => (
            <button key={i} onClick={() => tap(i)}
              className={`aspect-square rounded text-base font-bold transition ${foundCells.includes(i) ? "bg-emerald-600 text-white" : hintCells.includes(i) ? "bg-yellow-400 text-slate-900 animate-pulse" : sel === i ? "bg-amber-500 text-white" : "bg-slate-800 hover:bg-slate-700"}`}>
              {ch}
            </button>
          ))}
        </div>
      )}
      {msg && <p className="text-sm font-semibold text-amber-300">{msg}</p>}
      {won && <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">{<I18nText jp={"全部見つけた！クリア！"} />} {t("ランク")} {rank}（{elapsed}{t("秒")}）</div>}
      {gaveUp && <div className="rounded bg-red-900/60 px-3 py-2 text-sm font-semibold text-red-200">{t("答えを表示したよ。盤面の光っているマスが単語だよ")}</div>}
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={() => restart(diff)}>{t("新しい問題")}</button>
        <button className={BTN2} onClick={useHint} disabled={hintsUsed >= 3 || won || gaveUp}>{t("ヒント（-50点）")}</button>
        <button className={BTN2} onClick={() => setPaused(!paused)} disabled={won || gaveUp}>{paused ? t("再開する") : t("一時停止")}</button>
        <button className={BTN2} onClick={giveUp} disabled={won || gaveUp}>{t("ギブアップ（答え表示）")}</button>
      </div>
      <StatsLine stats={stats} showBest={false} />
      <LogPanel appId="wordsearch" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 2. ミニクロスワード ---------------- */
const CW_ANS = [
  "ス", "イ", "カ", "", "ミ",
  "", "", "", "", "カ",
  "メ", "ロ", "ン", "", "ン",
  "パ", "ン", "", "", "",
  "ブ", "ド", "ウ", "", "",
];
const CW_PUZZLES: { ans: string[]; across: string[]; down: string[] }[] = [
  {
    ans: CW_ANS,
    across: ["1. 夏の果物。中は赤くて種がある", "2. 網目模様の高級な果物", "3. 小麦粉で作る、焼いて食べるもの", "4. 紫色の果物。房になって実る"],
    down: ["1. 冬の果物。オレンジ色で皮がむきやすい"],
  },
  {
    ans: ["ウ", "サ", "ギ", "", "ラ", "", "", "", "", "イ", "キ", "ツ", "ネ", "", "オ", "パ", "ン", "ダ", "", "ン", "コ", "ア", "ラ", "", ""],
    across: ["1. 耳が長くて跳ねる動物", "2. 森に住む、しっぽがふさふさした動物", "3. 白と黒の模様で、竹を食べる動物", "4. 木の上で暮らし、ユーカリを食べる動物"],
    down: ["1. 百獣の王と呼ばれる動物"],
  },
  {
    ans: ["ア", "カ", "", "", "ソ", "", "", "", "", "ラ", "ミ", "ド", "リ", "", "", "キ", "イ", "ロ", "", "", "シ", "ロ", "", "", ""],
    across: ["1. りんごや夕焼けの色", "2. 葉っぱや草の色", "3. バナナやひまわりの色", "4. 雪や雲の色"],
    down: ["1. 頭の上にある、青い広がり"],
  },
];
type CwProg = { puzzle: number; cells: string[]; locked: number[] };
const toKatakana = (s: string): string => s.replace(/[\u3041-\u3096]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60));
export function CrosswordminiApp() {
  const [prog, setProg] = useLocal<CwProg>("webos.newgame2.crosswordmini.progress.v1", { puzzle: 0, cells: Array(25).fill(""), locked: [] });
  const puzzleIdx = CW_PUZZLES[prog.puzzle] ? prog.puzzle : 0;
  const puzzle = CW_PUZZLES[puzzleIdx];
  const cells = prog.cells.length === 25 ? prog.cells : Array(25).fill("");
  const locked = prog.locked ?? [];
  const [checked, setChecked] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const { stats, recordResult } = useGameStats("crosswordmini");
  const { log, addLog, clearLog } = useGameLog("crosswordmini");
  const fx = useFx();
  const doneRef = useRef(false);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const correctCount = puzzle.ans.filter((a, i) => a !== "" && cells[i] === a).length;
  const total = puzzle.ans.filter((a) => a !== "").length;
  const won = correctCount === total;
  const score = Math.max(0, correctCount * 10 - hintsUsed * 15);
  useEffect(() => {
    if (won) return;
    const id = setInterval(() => setElapsed((v) => v + 1), 1000);
    return () => clearInterval(id);
  }, [won]);
  useEffect(() => {
    if (won && !doneRef.current) {
      doneRef.current = true;
      recordResult("win");
      addLog(t("クリア"), score);
      fx(880, 0.15, "sine", 0.14);
      fx(1174, 0.2, "sine", 0.14, 0.15);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won]);
  const setCells = (nx: string[], nxLocked: number[]) => setProg({ puzzle: puzzleIdx, cells: nx, locked: nxLocked });
  const switchPuzzle = (i: number) => {
    setProg({ puzzle: i, cells: Array(25).fill(""), locked: [] });
    setChecked(false);
    setHintsUsed(0);
    setElapsed(0);
    doneRef.current = false;
  };
  const restart = () => { switchPuzzle(puzzleIdx); };
  const onInput = (i: number, raw: string) => {
    const v = toKatakana(raw).slice(-1);
    const nx = [...cells];
    nx[i] = v;
    setCells(nx, locked);
    setChecked(false);
    if (v) {
      for (let j = i + 1; j < 25; j++) {
        if (puzzle.ans[j] !== "" && !locked.includes(j)) { inputRefs.current[j]?.focus(); break; }
      }
    }
  };
  const doCheck = () => {
    setChecked(true);
    const nxLocked = [...locked];
    puzzle.ans.forEach((a, i) => { if (a !== "" && cells[i] === a && !nxLocked.includes(i)) nxLocked.push(i); });
    if (nxLocked.length !== locked.length) setCells(cells, nxLocked);
    fx(660, 0.08, "sine", 0.1);
  };
  const useHint = () => {
    if (won || hintsUsed >= 3) return;
    const cands: number[] = [];
    puzzle.ans.forEach((a, i) => { if (a !== "" && cells[i] !== a && !locked.includes(i)) cands.push(i); });
    if (!cands.length) return;
    const pick = cands[rand(cands.length)];
    const nx = [...cells];
    nx[pick] = puzzle.ans[pick];
    setCells(nx, [...locked, pick]);
    setHintsUsed(hintsUsed + 1);
    setChecked(false);
    fx(760, 0.1, "sine", 0.11);
  };
  const rank = rankOf(score, total * 10 - 20, total * 10 - 50, total * 10 - 90);
  return (
    <div className={ROOT}>
      <Head id="crosswordmini" icon="notebook-pen" title={t("ミニクロスワード")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("カギを読んで、カタカナでマスを埋めよう。ひらがなで打ってもカタカナになるよ。進捗は自動で保存されるよ。")}</p>
      <div>
        <div className={SECT}>{t("問題")}</div>
        <div className="mt-1 flex flex-wrap gap-2">
          {CW_PUZZLES.map((_, i) => (
            <button key={i} className={i === puzzleIdx ? BTN : BTN2} onClick={() => switchPuzzle(i)}>{t("問題")} {i + 1}</button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("正解")} v={`${correctCount} / ${total}`} />
        <Kpi k={t("経過時間")} v={`${elapsed}${t("秒")}`} />
        <Kpi k={t("スコア")} v={String(score)} />
        <Kpi k={t("ヒント残り")} v={String(3 - hintsUsed)} />
      </div>
      <div className="grid w-full max-w-[300px] grid-cols-5 gap-1">
        {puzzle.ans.map((a, i) =>
          a === "" ? (
            <div key={i} className="aspect-square rounded bg-slate-950" />
          ) : (
            <input key={i} value={cells[i]} maxLength={1} disabled={locked.includes(i)}
              ref={(el) => { inputRefs.current[i] = el; }}
              onChange={(e) => onInput(i, e.target.value)}
              className={`aspect-square w-full rounded text-center text-lg font-bold outline-none ring-1 ${locked.includes(i) ? "bg-emerald-800 text-emerald-100 ring-emerald-500" : checked ? (cells[i] === a ? "bg-emerald-700 ring-emerald-400" : "bg-slate-800 ring-red-400") : "bg-slate-800 ring-slate-600 focus:ring-sky-500"}`} />
          ),
        )}
      </div>
      <div className={CARD}>
        <div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">{t("ヨコのカギ")}</div>
        <ul className="list-inside list-disc text-sm text-slate-600 dark:text-slate-300">
          {puzzle.across.map((c) => <li key={c}>{t(c)}</li>)}
        </ul>
        <div className="mb-1 mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">{t("タテのカギ")}</div>
        <ul className="list-inside list-disc text-sm text-slate-600 dark:text-slate-300">
          {puzzle.down.map((c) => <li key={c}>{t(c)}</li>)}
        </ul>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN} onClick={doCheck}>{t("判定する")}</button>
        <button className={BTN2} onClick={useHint} disabled={hintsUsed >= 3 || won}>{t("ヒント（-15点）")}</button>
        <button className={BTN2} onClick={restart}>{t("リセット")}</button>
      </div>
      {won && <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">{<I18nText jp={"完成！全問正解！"} />} {t("スコア")} {score}／{t("ランク")} {rank}</div>}
      <StatsLine stats={stats} showBest={false} />
      <LogPanel appId="crosswordmini" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 3. アナグラム ---------------- */
const AN_WORDS: [string, string][] = [
  ["apple", "りんご"], ["grape", "ぶどう"], ["lemon", "レモン"], ["peach", "もも"],
  ["melon", "メロン"], ["banana", "バナナ"], ["orange", "オレンジ"], ["bird", "とり"],
  ["fish", "さかな"], ["star", "ほし"], ["moon", "つき"], ["cake", "ケーキ"],
];
function anShuffleWord(w: string): string[] {
  let s = shuffle(w.split(""));
  for (let i = 0; i < 10 && s.join("") === w; i++) s = shuffle(w.split(""));
  return s;
}
function anBuild(d: string, c: number): [string, string][] {
  const pool = AN_WORDS.filter(([w]) => (d === "easy" ? w.length <= 5 : d === "hard" ? w.length === 6 : true));
  return shuffle(pool).slice(0, Math.min(c, pool.length));
}
export function AnagramApp() {
  const [diff, setDiff] = useLocal<string>("webos.newgame2.anagram.diff.v1", "normal");
  const [qcount, setQcount] = useLocal<number>("webos.newgame2.anagram.count.v1", 8);
  const [timeAttack, setTimeAttack] = useLocal<boolean>("webos.newgame2.anagram.timeattack.v1", false);
  const limitOn = timeAttack || diff === "hard";
  const [order, setOrder] = useState(() => anBuild(diff, qcount));
  const [round, setRound] = useState(0);
  const [letters, setLetters] = useState<string[]>(() => anShuffleWord(order[0][0]));
  const [used, setUsed] = useState<number[]>([]);
  const [score, setScore] = useState(0);
  const [msg, setMsg] = useState("");
  const [finished, setFinished] = useState(false);
  const [streak, setStreak] = useState(0);
  const [hintUsedQ, setHintUsedQ] = useState(false);
  const [review, setReview] = useState<[string, string][]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [timeLeft, setTimeLeft] = useState(20);
  const { stats, recordScore } = useGameStats("anagram");
  const { log, addLog, clearLog } = useGameLog("anagram");
  const fx = useFx();
  const loggedRef = useRef(false);
  const word = order[round][0];
  const answer = used.map((i) => letters[i]).join("");
  useEffect(() => {
    if (finished) return;
    const id = setInterval(() => setElapsed((v) => v + 1), 1000);
    return () => clearInterval(id);
  }, [finished]);
  useEffect(() => {
    if (finished || !limitOn) return;
    setTimeLeft(20);
    const id = setInterval(() => setTimeLeft((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(id);
  }, [round, finished, limitOn]);
  const addReview = (pair: [string, string]) => {
    setReview((prev) => (prev.some((p) => p[0] === pair[0]) ? prev : [...prev, pair]));
  };
  const next = (ns: number) => {
    if (round + 1 >= order.length) {
      setFinished(true);
      recordScore(ns);
      if (!loggedRef.current) { loggedRef.current = true; addLog(t("終了"), ns); }
    } else {
      const nr = round + 1;
      setRound(nr);
      setLetters(anShuffleWord(order[nr][0]));
      setUsed([]);
      setHintUsedQ(false);
      setMsg("");
    }
  };
  useEffect(() => {
    if (limitOn && !finished && timeLeft === 0) {
      addReview(order[round]);
      setStreak(0);
      setMsg(t("時間切れ…"));
      next(score);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft]);
  const tapLetter = (i: number) => {
    if (finished || used.includes(i)) return;
    const nu = [...used, i];
    setUsed(nu);
    const ans = nu.map((x) => letters[x]).join("");
    if (ans.length === word.length) {
      if (ans === word) {
        const nstreak = streak + 1;
        setStreak(nstreak);
        let ns = score + 100;
        if (nstreak % 3 === 0) { ns += 50; setMsg(t("正解！3連続ボーナス +50！")); }
        else setMsg(t("正解！"));
        setScore(ns);
        fx(920, 0.1, "sine", 0.12);
        setTimeout(() => next(ns), 700);
      } else {
        addReview(order[round]);
        setStreak(0);
        setMsg(t("ちがう…もう一度並べ替えてみよう"));
        fx(240, 0.15, "sawtooth", 0.1);
        setUsed([]);
      }
    }
  };
  const useHint = () => {
    if (finished || hintUsedQ) return;
    setHintUsedQ(true);
    setScore(Math.max(0, score - 30));
    fx(660, 0.1, "sine", 0.1);
  };
  const skip = () => {
    if (finished) return;
    addReview(order[round]);
    setStreak(0);
    setMsg("");
    next(score);
  };
  const restart = (d: string, c: number) => {
    const no = anBuild(d, c);
    setOrder(no);
    setRound(0);
    setLetters(anShuffleWord(no[0][0]));
    setUsed([]);
    setScore(0);
    setMsg("");
    setFinished(false);
    setStreak(0);
    setHintUsedQ(false);
    setReview([]);
    setElapsed(0);
    setTimeLeft(20);
    loggedRef.current = false;
  };
  const rank = rankOf(score, order.length * 80, order.length * 60, order.length * 40);
  return (
    <div className={ROOT}>
      <Head id="anagram" icon="letter-text" title={t("アナグラム")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("バラバラの文字をタップして、正しい英単語に並べ替えよう。3連続正解でボーナスがつくよ。")}</p>
      <div>
        <div className={SECT}>{t("難易度")}</div>
        <div className="mt-1">
          <Tabs value={diff} onChange={(v) => { setDiff(v); restart(v, qcount); }} items={[
            { value: "easy", label: t("やさしい") },
            { value: "normal", label: t("ふつう") },
            { value: "hard", label: t("むずかしい") },
          ]} />
        </div>
        <div className={SECT}>{t("問題数")}</div>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <Tabs value={String(qcount)} onChange={(v) => { const c = Number(v); setQcount(c); restart(diff, c); }} items={[5, 8, 12].map((c) => ({ value: String(c), label: `${c}${t("問")}` }))} />
          <label className="flex items-center gap-2 text-sm"><Switch checked={timeAttack} onChange={setTimeAttack} label={t("タイムアタック（1問20秒）")} />{t("タイムアタック（1問20秒）")}</label>
        </div>
      </div>
      {!finished ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Kpi k={t("問題")} v={`${round + 1} / ${order.length}`} />
            <Kpi k={t("スコア")} v={String(score)} />
            <Kpi k={t("連続正解")} v={String(streak)} />
            <Kpi k={t("経過時間")} v={`${elapsed}${t("秒")}`} />
            {limitOn && <Kpi k={t("制限時間")} v={`${timeLeft}${t("秒")}`} />}
          </div>
          <p className="text-sm">{t("ヒント")}: <b>{t(order[round][1])}</b>{hintUsedQ && <>　{t("最初の文字は")} <b className="uppercase">{word[0]}</b></>}</p>
          <div className="flex min-h-12 flex-wrap items-center gap-1 rounded bg-slate-900 px-3 py-2 text-2xl font-bold tracking-widest">
            {answer || <span className="text-base font-normal text-slate-500">{t("文字をタップしてね")}</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            {letters.map((ch, i) => (
              <button key={i} disabled={used.includes(i)} onClick={() => tapLetter(i)}
                className="h-12 w-12 rounded bg-sky-700 text-xl font-bold uppercase text-white transition hover:bg-sky-600 disabled:opacity-25">
                {ch}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => setUsed([])}>{t("やり直す")}</button>
            <button className={BTN2} onClick={useHint} disabled={hintUsedQ}>{t("ヒント（-30点）")}</button>
            <button className={BTN2} onClick={skip}>{t("スキップ")}</button>
          </div>
          {msg && <p className="text-sm font-semibold text-amber-300">{msg}</p>}
        </>
      ) : (
        <div className="flex flex-col items-start gap-2">
          <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
            {<I18nText jp={"終了！スコア"} />} {score}／{t("ランク")} {rank}（{elapsed}{t("秒")}）
          </div>
          {review.length > 0 && (
            <div className={CARD}>
              <div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">{t("復習リスト")}</div>
              <ul className="list-inside list-disc text-sm text-slate-600 dark:text-slate-300">
                {review.map(([w, m]) => <li key={w}><b className="uppercase">{w}</b>：{t(m)}</li>)}
              </ul>
            </div>
          )}
          <button className={BTN} onClick={() => restart(diff, qcount)}>{t("もう一度")}</button>
        </div>
      )}
      <StatsLine stats={stats} />
      <LogPanel appId="anagram" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 4. 数当て ---------------- */
export function NumberguessApp() {
  const [rangeMax, setRangeMax] = useLocal<number>("webos.newgame2.numberguess.range.v1", 100);
  const [limitMode, setLimitMode] = useLocal<boolean>("webos.newgame2.numberguess.limit.v1", false);
  const [showRec, setShowRec] = useLocal<boolean>("webos.newgame2.numberguess.recommend.v1", false);
  const limitFor = (r: number) => (r === 50 ? 6 : r === 500 ? 10 : 8);
  const [target, setTarget] = useState(() => 1 + rand(rangeMax));
  const [guess, setGuess] = useState("");
  const [history, setHistory] = useState<{ n: number; hint: string; temp: string }[]>([]);
  const [wonGame, setWonGame] = useState(false);
  const [overGame, setOverGame] = useState(false);
  const [lo, setLo] = useState(1);
  const [hi, setHi] = useState(rangeMax);
  const { stats, recordScore } = useGameStats("numberguess");
  const { log, addLog, clearLog } = useGameLog("numberguess");
  const fx = useFx();
  const limit = limitFor(rangeMax);
  const winScore = Math.max(100, 1000 - history.length * 50);
  const submit = () => {
    const n = parseInt(guess, 10);
    if (isNaN(n) || n < 1 || n > rangeMax || wonGame || overGame) return;
    const diffAbs = Math.abs(n - target);
    const pct = diffAbs / rangeMax;
    const temp = n === target ? "" : pct <= 0.05 ? t("とても近い") : pct <= 0.15 ? t("近い") : t("遠い");
    const hint = n === target ? t("当たり！") : n < target ? t("もっと大きい") : t("もっと小さい");
    const nh = [...history, { n, hint, temp }];
    setHistory(nh);
    setGuess("");
    if (n < target) setLo((v) => Math.max(v, n + 1));
    if (n > target) setHi((v) => Math.min(v, n - 1));
    if (n === target) {
      setWonGame(true);
      recordScore(nh.length, true);
      addLog(t("正解"), Math.max(100, 1000 - nh.length * 50));
      fx(880, 0.15, "sine", 0.14);
      fx(1174, 0.2, "sine", 0.14, 0.15);
    } else {
      fx(n < target ? 520 : 380, 0.07, "sine", 0.1);
      if (limitMode && nh.length >= limit) {
        setOverGame(true);
        addLog(t("ゲームオーバー"), null);
        fx(220, 0.25, "sawtooth", 0.12);
      }
    }
  };
  const restart = (r: number) => { setTarget(1 + rand(r)); setHistory([]); setGuess(""); setWonGame(false); setOverGame(false); setLo(1); setHi(r); };
  const rankScore = Math.max(0, 100 - (history.length - 1) * 15);
  const rank = rankOf(rankScore, 90, 70, 45);
  const mid = Math.floor((lo + hi) / 2);
  const keyPad = (k: string) => {
    if (wonGame || overGame) return;
    if (k === "del") setGuess(guess.slice(0, -1));
    else if (k === "ok") submit();
    else if (guess.length < String(rangeMax).length) setGuess(guess + k);
  };
  return (
    <div className={ROOT}>
      <Head id="numberguess" icon="hash" title={t("数当て")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("秘密の数を当てる。ヒントと温度を頼りに少ない回数で当てよう。")}</p>
      <div>
        <div className={SECT}>{t("範囲")}</div>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <Tabs value={String(rangeMax)} onChange={(v) => { const r = Number(v); setRangeMax(r); restart(r); }} items={[50, 100, 500].map((r) => ({ value: String(r), label: `1〜${r}` }))} />
          <label className="flex items-center gap-2 text-sm"><Switch checked={limitMode} onChange={setLimitMode} label={t("回数制限")} />{t("回数制限")}</label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={showRec} onChange={setShowRec} label={t("おすすめ表示")} />{t("おすすめ表示")}</label>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("試行回数")} v={String(history.length)} />
        <Kpi k={t("候補範囲")} v={`${lo}〜${hi}`} />
        {limitMode && <Kpi k={t("残り回数")} v={String(Math.max(0, limit - history.length))} />}
        {showRec && !wonGame && <Kpi k={t("おすすめ")} v={String(mid)} />}
        {wonGame && <Kpi k={t("スコア")} v={String(winScore)} />}
      </div>
      <div>
        <div className={SECT}>{t("候補範囲バー")}</div>
        <div className="relative mt-1 h-4 w-full max-w-md overflow-hidden rounded bg-slate-200 dark:bg-slate-800 ring-1 ring-slate-600">
          <div className="absolute inset-y-0 bg-indigo-500/70" style={{ left: `${((lo - 1) / rangeMax) * 100}%`, width: `${((hi - lo + 1) / rangeMax) * 100}%` }} />
        </div>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">1 〜 {rangeMax}</p>
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <input className={IN} value={guess} inputMode="numeric" placeholder={`1〜${rangeMax}`}
          onChange={(e) => setGuess(e.target.value.replace(/[^0-9]/g, ""))} />
        <button type="submit" className={BTN} disabled={wonGame || overGame}>{t("当てる")}</button>
        <button type="button" className={BTN2} onClick={() => restart(rangeMax)}>{t("新しい数")}</button>
      </form>
      <div className="grid w-full max-w-[240px] grid-cols-3 gap-1.5">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "del", "0", "ok"].map((k) => (
          <button key={k} className={BTN2 + " py-2.5 font-mono text-base"} onClick={() => keyPad(k)}>
            {k === "del" ? t("消す") : k === "ok" ? t("決定") : k}
          </button>
        ))}
      </div>
      {wonGame && (
        <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
          {<I18nText jp={"正解！"} icon="party-popper" />} {history.length}{t("回で当てた！")} {t("スコア")} {winScore}／{t("ランク")} {rank}
        </div>
      )}
      {overGame && (
        <div className="rounded bg-red-900/60 px-3 py-2 text-sm font-semibold text-red-200">
          {t("ゲームオーバー。正解は")} {target} {t("だった")}
        </div>
      )}
      <div className="flex flex-col gap-1">
        {[...history].reverse().map((h, i) => (
          <div key={i} className="flex justify-between rounded bg-slate-100 px-3 py-1.5 text-sm dark:bg-slate-800">
            <span className="font-mono font-bold">{h.n}</span>
            <span>{h.hint}{h.temp && <span className="text-slate-500 dark:text-slate-400">（{h.temp}）</span>}</span>
          </div>
        ))}
      </div>
      <StatsLine stats={stats} bestLabel={t("最少回数")} />
      <LogPanel appId="numberguess" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 5. コードブレイカー ---------------- */
function ncSecret(digits: number, dup: boolean): string {
  if (dup) return Array.from({ length: digits }, () => String(rand(10))).join("");
  return shuffle(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]).slice(0, digits).join("");
}
function ncJudge(g: string, s: string): { hit: number; blow: number; hitPos: boolean[] } {
  const hitPos = g.split("").map((ch, i) => ch === s[i]);
  const hit = hitPos.filter(Boolean).length;
  const remG: string[] = [], remS: string[] = [];
  for (let i = 0; i < g.length; i++) if (!hitPos[i]) { remG.push(g[i]); remS.push(s[i]); }
  let blow = 0;
  for (const d of "0123456789") {
    blow += Math.min(remG.filter((c) => c === d).length, remS.filter((c) => c === d).length);
  }
  return { hit, blow, hitPos };
}
export function NumcodeApp() {
  const [digits, setDigits] = useLocal<number>("webos.newgame2.numcode.digits.v1", 4);
  const [dupMode, setDupMode] = useLocal<boolean>("webos.newgame2.numcode.dup.v1", false);
  const [maxSel, setMaxSel] = useLocal<number>("webos.newgame2.numcode.max.v1", 10);
  const MAX = maxSel;
  const [secret, setSecret] = useState(() => ncSecret(digits, dupMode));
  const [guess, setGuess] = useState("");
  const [history, setHistory] = useState<{ g: string; hit: number; blow: number; hitPos: boolean[] }[]>([]);
  const [state, setState] = useState<"play" | "win" | "lose" | "gaveup">("play");
  const [memo, setMemo] = useState<number[]>(Array(10).fill(0));
  const { stats, recordResult } = useGameStats("numcode");
  const { log, addLog, clearLog } = useGameLog("numcode");
  const fx = useFx();
  const submit = () => {
    if (state !== "play" || guess.length !== digits) return;
    if (!dupMode && new Set(guess).size !== digits) return;
    const { hit, blow, hitPos } = ncJudge(guess, secret);
    const nh = [...history, { g: guess, hit, blow, hitPos }];
    setHistory(nh);
    setGuess("");
    fx(hit > 0 ? 760 : 420, 0.07, "sine", 0.1);
    if (hit === digits) {
      setState("win");
      recordResult("win");
      addLog(t("解読成功"), Math.max(100, digits * 250 - nh.length * 50));
      fx(1174, 0.2, "sine", 0.14);
    } else if (MAX > 0 && nh.length >= MAX) {
      setState("lose");
      recordResult("lose");
      addLog(t("ゲームオーバー"), null);
      fx(220, 0.25, "sawtooth", 0.12);
    }
  };
  const giveUp = () => {
    if (state !== "play") return;
    setState("gaveup");
    addLog(t("ギブアップ"), null);
    fx(300, 0.2, "sawtooth", 0.1);
  };
  const restart = (d: number, dup: boolean) => { setSecret(ncSecret(d, dup)); setHistory([]); setGuess(""); setState("play"); setMemo(Array(10).fill(0)); };
  const rankScore = Math.max(0, 100 - (history.length - 1) * 12);
  const rank = rankOf(rankScore, 85, 65, 40);
  const keyPad = (k: string) => {
    if (state !== "play") return;
    if (k === "del") setGuess(guess.slice(0, -1));
    else if (k === "ok") submit();
    else if (guess.length < digits) setGuess(guess + k);
  };
  const cycleMemo = (d: number) => {
    const nx = [...memo];
    nx[d] = (nx[d] + 1) % 3;
    setMemo(nx);
  };
  return (
    <div className={ROOT}>
      <Head id="numcode" icon="lock-keyhole" title={t("コードブレイカー")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("秘密の数字を当てる。ヒット=場所も数字も一致、ブロー=数字だけ一致。")}</p>
      <div>
        <div className={SECT}>{t("設定")}</div>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <Tabs value={String(digits)} onChange={(v) => { const d = Number(v); setDigits(d); restart(d, dupMode); }} items={[3, 4, 5].map((d) => ({ value: String(d), label: `${d}${t("桁")}` }))} />
          <label className="flex items-center gap-2 text-sm"><Switch checked={dupMode} onChange={(v) => { setDupMode(v); restart(digits, v); }} label={t("重複あり")} />{t("重複あり")}</label>
        </div>
        <div className="mt-1">
          <Tabs value={String(maxSel)} onChange={(v) => setMaxSel(Number(v))} items={[8, 10, 0].map((m) => ({ value: String(m), label: m === 0 ? t("回数無制限") : `${m}${t("回")}` }))} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("試行")} v={String(history.length)} />
        <Kpi k={t("残り")} v={MAX > 0 ? String(Math.max(0, MAX - history.length)) : "∞"} />
        <Kpi k={t("桁数")} v={String(digits)} />
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <input className={IN + " font-mono tracking-widest"} value={guess} inputMode="numeric" placeholder={digits === 3 ? "123" : digits === 5 ? "12345" : "1234"} maxLength={digits}
          onChange={(e) => setGuess(e.target.value.replace(/[^0-9]/g, ""))} />
        <button type="submit" className={BTN} disabled={state !== "play"}>{t("判定")}</button>
        <button type="button" className={BTN2} onClick={() => restart(digits, dupMode)}>{t("リスタート")}</button>
      </form>
      {!dupMode && guess.length === digits && new Set(guess).size !== digits && <p className="text-xs text-amber-300">{t("重複なしモードでは同じ数字は使えないよ")}</p>}
      <div className="grid w-full max-w-[240px] grid-cols-3 gap-1.5">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "del", "0", "ok"].map((k) => (
          <button key={k} className={BTN2 + " py-2.5 font-mono text-base"} onClick={() => keyPad(k)}>
            {k === "del" ? t("消す") : k === "ok" ? t("決定") : k}
          </button>
        ))}
      </div>
      <div>
        <div className={SECT}>{t("数字メモ（タップで切替）")}</div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {Array.from({ length: 10 }, (_, d) => (
            <button key={d} onClick={() => cycleMemo(d)}
              className={`flex h-11 w-11 flex-col items-center justify-center rounded font-mono text-sm font-bold ring-1 ${memo[d] === 1 ? "bg-emerald-700 text-white ring-emerald-400" : memo[d] === 2 ? "bg-red-900/70 text-red-300 ring-red-500 line-through" : "bg-slate-800 ring-slate-600"}`}>
              {d}
              <span className="text-[9px] font-normal">{memo[d] === 1 ? t("ありそう") : memo[d] === 2 ? t("なさそう") : t("未確認")}</span>
            </button>
          ))}
        </div>
      </div>
      {state === "win" && <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">{<I18nText jp={"解読成功！"} />} {history.length}{t("回で当てた！")} {t("ランク")} {rank}</div>}
      {state === "lose" && <div className="rounded bg-red-900/60 px-3 py-2 text-sm font-semibold text-red-200">{t("ゲームオーバー。正解は")} {secret} {t("だった")}</div>}
      {state === "gaveup" && <div className="rounded bg-red-900/60 px-3 py-2 text-sm font-semibold text-red-200">{t("ギブアップ。正解は")} {secret} {t("だった")}</div>}
      {state === "play" && <div><button className={BTN2} onClick={giveUp}>{t("ギブアップ（答え表示）")}</button></div>}
      <div className="flex flex-col gap-1">
        {[...history].reverse().map((h, i) => (
          <div key={i} className="flex items-center justify-between rounded bg-slate-100 px-3 py-1.5 text-sm dark:bg-slate-800">
            <span className="font-mono text-base font-bold tracking-widest">
              {h.g.split("").map((ch, j) => (
                <span key={j} className={h.hitPos[j] ? "text-emerald-400 underline" : "text-slate-200"}>{ch}</span>
              ))}
            </span>
            <span><LucideGlyph name="target" size={13} /> {h.hit}　<LucideGlyph name="lightbulb" size={13} /> {h.blow}</span>
          </div>
        ))}
      </div>
      <StatsLine stats={stats} showBest={false} />
      <LogPanel appId="numcode" log={log} clearLog={clearLog} />
    </div>
  );
}
/* ---------------- 6. リズムゲーム ---------------- */
type RhNote = { id: number; lane: number; y: number };
type RhState = {
  notes: RhNote[]; score: number; combo: number; maxCombo: number; spawned: number;
  judged: string; playing: boolean; done: boolean; nextId: number; paused: boolean;
  perfect: number; good: number; miss: number; fall: number; spawnMs: number; spawnAcc: number; total: number;
};
const RH_DIFFS = [
  { fall: 1.3, spawn: 850 },
  { fall: 1.7, spawn: 620 },
  { fall: 2.2, spawn: 480 },
];
export function RhythmgameApp() {
  const G = useRef<RhState>({
    notes: [], score: 0, combo: 0, maxCombo: 0, spawned: 0, judged: "", playing: false,
    done: false, nextId: 1, paused: false, perfect: 0, good: 0, miss: 0,
    fall: 1.7, spawnMs: 620, spawnAcc: 0, total: 24,
  });
  const [, force] = useState(0);
  const rerender = () => force((x) => x + 1);
  const { stats, recordScore } = useGameStats("rhythmgame");
  const { log, addLog, clearLog } = useGameLog("rhythmgame");
  const fx = useFx();
  const fxRef = useRef(fx); fxRef.current = fx;
  const addLogRef = useRef(addLog); addLogRef.current = addLog;
  const recordRef = useRef(recordScore); recordRef.current = recordScore;
  const [diff, setDiff] = useLocal("webos.newgame2.rhythmgame.diff.v1", 1);
  const [totalNotes, setTotalNotes] = useLocal("webos.newgame2.rhythmgame.total.v1", 24);
  useEffect(() => {
    const id = setInterval(() => {
      const g = G.current;
      if (!g.playing || g.paused) return;
      g.spawnAcc += 40;
      if (g.spawned < g.total && g.spawnAcc >= g.spawnMs) {
        g.spawnAcc -= g.spawnMs;
        g.notes = [...g.notes, { id: g.nextId++, lane: rand(4), y: -4 }];
        g.spawned++;
      }
      g.notes = g.notes.map((n) => ({ ...n, y: n.y + g.fall }));
      const passed = g.notes.filter((n) => n.y > 104);
      if (passed.length) {
        g.combo = 0;
        g.miss += passed.length;
        g.judged = t("ミス…");
        g.notes = g.notes.filter((n) => n.y <= 104);
      }
      if (g.spawned >= g.total && g.notes.length === 0 && !g.done) {
        g.done = true;
        g.playing = false;
        recordRef.current(g.score);
        addLogRef.current(t("ゲーム終了"), g.score);
        fxRef.current(660, 0.2, "sine", 0.14);
      }
      rerender();
    }, 40);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const start = () => {
    const d = RH_DIFFS[diff] ?? RH_DIFFS[1];
    G.current = {
      notes: [], score: 0, combo: 0, maxCombo: 0, spawned: 0, judged: "", playing: true,
      done: false, nextId: 1, paused: false, perfect: 0, good: 0, miss: 0,
      fall: d.fall, spawnMs: d.spawn, spawnAcc: 0, total: totalNotes,
    };
    rerender();
  };
  const tapLane = (lane: number) => {
    const g = G.current;
    if (!g.playing || g.paused) return;
    const cands = g.notes.filter((n) => n.lane === lane && n.y > 62);
    if (!cands.length) { g.combo = 0; g.judged = t("空振り！"); rerender(); return; }
    const note = cands.reduce((a, b) => (Math.abs(b.y - 88) < Math.abs(a.y - 88) ? b : a));
    const d = Math.abs(note.y - 88);
    g.notes = g.notes.filter((n) => n.id !== note.id);
    if (d <= 7) { g.score += 100; g.perfect++; g.judged = t("パーフェクト！"); fxRef.current(1040, 0.07, "sine", 0.12); }
    else if (d <= 14) { g.score += 50; g.good++; g.judged = t("グッド"); fxRef.current(760, 0.07, "sine", 0.1); }
    else { g.combo = 0; g.miss++; g.judged = t("ミス…"); fxRef.current(220, 0.12, "sawtooth", 0.1); rerender(); return; }
    g.combo++;
    g.maxCombo = Math.max(g.maxCombo, g.combo);
    rerender();
  };
  const tapRef = useRef(tapLane); tapRef.current = tapLane;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typeof e.key !== "string") return;
      const lane = ["d", "f", "j", "k"].indexOf(e.key.toLowerCase());
      if (lane >= 0) tapRef.current(lane);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const g = G.current;
  const processed = g.perfect + g.good + g.miss;
  const accuracy = processed > 0 ? Math.round(((g.perfect + g.good * 0.5) / processed) * 1000) / 10 : null;
  return (
    <div className={ROOT}>
      <Head id="rhythmgame" icon="music" title={t("リズムゲーム")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("ノーツが下のラインに重なった瞬間にレーンをタップ！キーボードの D / F / J / K でも操作できる。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("スコア")} v={String(g.score)} />
        <Kpi k={t("コンボ")} v={String(g.combo)} />
        <Kpi k={t("残りノーツ")} v={String(g.total - g.spawned + g.notes.length)} />
        <Kpi k={t("正確率")} v={accuracy === null ? "―" : `${accuracy}%`} />
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className={LBL}>{t("難易度")}
          <select className={SEL} value={diff} disabled={g.playing} onChange={(e) => setDiff(Number(e.target.value))}>
            <option value={0}>{t("ゆっくり")}</option>
            <option value={1}>{t("ふつう")}</option>
            <option value={2}>{t("はやい")}</option>
          </select>
        </label>
        <label className={LBL}>{t("ノーツ数")}
          <select className={SEL} value={totalNotes} disabled={g.playing} onChange={(e) => setTotalNotes(Number(e.target.value))}>
            <option value={16}>16</option>
            <option value={24}>24</option>
            <option value={40}>40</option>
          </select>
        </label>
        {!g.playing && <button className={BTN} onClick={start}>{g.done ? t("もう一度") : t("スタート")}</button>}
        {g.playing && (
          <>
            <button className={BTN2} onClick={() => { G.current.paused = !G.current.paused; rerender(); }}>
              {g.paused ? t("再開") : t("一時停止")}
            </button>
            <button className={BTN2} onClick={start}>{t("最初から")}</button>
          </>
        )}
        <span className="font-semibold text-amber-300">{g.judged}</span>
      </div>
      {g.done && (
        <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
          {<I18nText jp={"終了！スコア"} />} {g.score}（{t("最大コンボ")} {g.maxCombo}）　{t("ランク")} {rankOf(g.score, g.total * 90, g.total * 70, g.total * 50)}
        </div>
      )}
      <div className={SECT}>{t("判定内訳")}</div>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("パーフェクト")} v={String(g.perfect)} />
        <Kpi k={t("グッド")} v={String(g.good)} />
        <Kpi k={t("ミス")} v={String(g.miss)} />
      </div>
      <div className="relative h-80 w-full max-w-md touch-none overflow-hidden rounded-xl bg-slate-900 ring-1 ring-slate-700">
        <div className="absolute inset-x-0 top-[88%] h-0.5 bg-amber-400" />
        {[1, 2, 3].map((i) => (
          <div key={i} className="absolute inset-y-0 w-px bg-slate-700" style={{ left: `${i * 25}%` }} />
        ))}
        {g.notes.map((n) => (
          <div key={n.id} className="absolute h-5 rounded bg-sky-400 ring-2 ring-sky-200"
            style={{ left: `calc(${n.lane * 25}% + 4px)`, width: "calc(25% - 8px)", top: `${n.y}%` }} />
        ))}
        {[0, 1, 2, 3].map((lane) => (
          <button key={lane} onClick={() => tapLane(lane)} aria-label={`lane ${lane}`}
            className="absolute inset-y-0 bg-transparent active:bg-white/10" style={{ left: `${lane * 25}%`, width: "25%" }} />
        ))}
        {g.paused && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/50 text-sm font-semibold">{t("一時停止中")}</div>
        )}
      </div>
      <StatsLine stats={stats} />
      <LogPanel appId="rhythmgame" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 7. ピアノタイル ---------------- */
type PtRow = { id: number; black: number };
export function PianotilesApp() {
  const [rows, setRows] = useState<PtRow[]>([]);
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(30);
  const [phase, setPhase] = useState<"idle" | "play" | "over">("idle");
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [missCount, setMissCount] = useState(0);
  const [lives, setLives] = useState(1);
  const [endReason, setEndReason] = useState("");
  const idRef = useRef(1);
  const { stats, recordScore } = useGameStats("pianotiles");
  const { log, addLog, clearLog } = useGameLog("pianotiles");
  const fx = useFx();
  const [timeLimit, setTimeLimit] = useLocal("webos.newgame2.pianotiles.time.v1", 30);
  const [mode, setMode] = useLocal<"sudden" | "life">("webos.newgame2.pianotiles.mode.v1", "sudden");
  const newRow = (): PtRow => ({ id: idRef.current++, black: rand(4) });
  useEffect(() => {
    if (phase !== "play" || paused) return;
    const id = setInterval(() => setTimeLeft((v) => v - 1), 1000);
    return () => clearInterval(id);
  }, [phase, paused]);
  useEffect(() => {
    if (phase === "play" && timeLeft <= 0) {
      setPhase("over");
      setFinalScore(score);
      setEndReason(t("時間切れ"));
      recordScore(score);
      addLog(t("時間切れ"), score);
      fx(660, 0.2, "sine", 0.14);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, phase]);
  const start = () => {
    idRef.current = 1;
    setRows([newRow(), newRow(), newRow(), newRow(), newRow()]);
    setScore(0);
    setTimeLeft(timeLimit);
    setFinalScore(null);
    setCombo(0);
    setMaxCombo(0);
    setMissCount(0);
    setLives(mode === "life" ? 3 : 1);
    setEndReason("");
    setPaused(false);
    setPhase("play");
  };
  const tapCell = (rowIdx: number, col: number) => {
    if (phase !== "play" || paused) return;
    const bottom = rows.length - 1;
    if (rowIdx !== bottom || rows[bottom].black !== col) {
      setMissCount((v) => v + 1);
      if (mode === "life" && lives > 1) {
        setLives((v) => v - 1);
        setCombo(0);
        fx(220, 0.15, "sawtooth", 0.1);
        return;
      }
      setPhase("over");
      setFinalScore(score);
      setEndReason(t("ミスで終了"));
      recordScore(score);
      addLog(t("ミスで終了"), score);
      fx(200, 0.3, "sawtooth", 0.13);
      return;
    }
    const ns = score + 1;
    setScore(ns);
    const nc = combo + 1;
    setCombo(nc);
    setMaxCombo((m) => Math.max(m, nc));
    fx(440 + (ns % 12) * 40, 0.09, "sine", 0.12);
    setRows((rs) => [newRow(), ...rs.slice(0, rs.length - 1)]);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typeof e.key !== "string") return;
      const col = ["d", "f", "j", "k"].indexOf(e.key.toLowerCase());
      if (col >= 0 && rows.length) tapCell(rows.length - 1, col);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, score, phase, paused, combo, lives, mode]);
  const elapsed = timeLimit - Math.max(timeLeft, 0);
  const perMin = elapsed > 0 ? Math.round(score / (elapsed / 60)) : 0;
  const bestDiff = stats.best !== null && stats.best !== undefined ? stats.best - score : null;
  return (
    <div className={ROOT}>
      <Head id="pianotiles" icon="piano" title={t("ピアノタイル")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("一番下の黒タイルをタップ。白タイルや違う段を押すとミス。キーボードの D / F / J / K でも操作できる。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("スコア")} v={String(score)} />
        <Kpi k={t("残り")} v={`${Math.max(timeLeft, 0)}${t("秒")}`} />
        <Kpi k={t("コンボ")} v={String(combo)} />
        <Kpi k={t("最大コンボ")} v={String(maxCombo)} />
        <Kpi k={t("ミス")} v={String(missCount)} />
        <Kpi k={t("速度（タイル/分）")} v={String(perMin)} />
        <Kpi k={t("ベストとの差")} v={bestDiff === null ? "―" : bestDiff > 0 ? `-${bestDiff}` : bestDiff < 0 ? `+${-bestDiff}` : "0"} />
        {mode === "life" && <Kpi k={t("ライフ")} v={String(lives)} />}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className={LBL}>{t("制限時間")}
          <select className={SEL} value={timeLimit} disabled={phase === "play"} onChange={(e) => setTimeLimit(Number(e.target.value))}>
            <option value={20}>20{t("秒")}</option>
            <option value={30}>30{t("秒")}</option>
            <option value={60}>60{t("秒")}</option>
          </select>
        </label>
        <label className={LBL}>{t("モード")}
          <select className={SEL} value={mode} disabled={phase === "play"} onChange={(e) => setMode(e.target.value as "sudden" | "life")}>
            <option value="sudden">{t("ミスで即終了")}</option>
            <option value="life">{t("ライフ3つ")}</option>
          </select>
        </label>
        {phase !== "play" && <button className={BTN} onClick={start}>{phase === "over" ? t("もう一度") : t("スタート")}</button>}
        {phase === "play" && (
          <button className={BTN2} onClick={() => setPaused((p) => !p)}>{paused ? t("再開") : t("一時停止")}</button>
        )}
      </div>
      {phase === "over" && finalScore !== null && (
        <div className="rounded bg-red-900/60 px-3 py-2 text-sm font-semibold text-red-200">
          {<I18nText jp={"終了！スコア"} />} {finalScore}（{endReason}）　{t("最大コンボ")} {maxCombo}　{t("ミス")} {missCount}　{t("ランク")} {rankOf(finalScore, timeLimit, Math.round(timeLimit * 0.7), Math.round(timeLimit * 0.45))}
        </div>
      )}
      <div className="relative mx-auto w-full max-w-[320px]">
        <div className="flex flex-col overflow-hidden rounded-xl ring-1 ring-slate-600">
          {(rows.length ? rows : Array.from({ length: 5 }, (_, i) => ({ id: -i, black: -1 }))).map((r, ri) => (
            <div key={r.id} className="grid grid-cols-4">
              {[0, 1, 2, 3].map((c) => (
                <button key={c} onClick={() => tapCell(ri, c)}
                  className={`h-16 border border-slate-700 ${r.black === c ? "bg-slate-950 active:bg-slate-700" : "bg-slate-100 active:bg-red-300"}`} />
              ))}
            </div>
          ))}
        </div>
        {paused && phase === "play" && (
          <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-slate-900/60 text-sm font-semibold">{t("一時停止中")}</div>
        )}
      </div>
      <StatsLine stats={stats} />
      <LogPanel appId="pianotiles" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 8. フルーツキャッチ ---------------- */
type FcItem = { id: number; x: number; y: number; emoji: string; kind: "fruit" | "bomb" | "gold" | "heart" };
const FC_FRUITS = ["🍎", "🍊", "🍇", "🍓", "🍑", "🍐"];
type FcState = {
  items: FcItem[]; basket: number; score: number; lives: number; playing: boolean; over: boolean;
  nextId: number; spawnTick: number; paused: boolean; fall: number; combo: number; ticks: number;
  counts: Record<string, number>; maxCombo: number; missed: number;
};
const FC_FALLS = [2.0, 2.6, 3.4];
export function FruitcatchApp() {
  const G = useRef<FcState>({
    items: [], basket: 50, score: 0, lives: 3, playing: false, over: false, nextId: 1,
    spawnTick: 0, paused: false, fall: 2.6, combo: 0, ticks: 0, counts: {}, maxCombo: 0, missed: 0,
  });
  const [, force] = useState(0);
  const rerender = () => force((x) => x + 1);
  const { stats, recordScore } = useGameStats("fruitcatch");
  const { log, addLog, clearLog } = useGameLog("fruitcatch");
  const fx = useFx();
  const fxRef = useRef(fx); fxRef.current = fx;
  const addLogRef = useRef(addLog); addLogRef.current = addLog;
  const recordRef = useRef(recordScore); recordRef.current = recordScore;
  const [diff, setDiff] = useLocal("webos.newgame2.fruitcatch.diff.v1", 1);
  useEffect(() => {
    const id = setInterval(() => {
      const g = G.current;
      if (!g.playing || g.paused) return;
      g.ticks++;
      g.spawnTick++;
      if (g.spawnTick >= 14) {
        g.spawnTick = 0;
        const r = Math.random();
        if (r < 0.18) {
          g.items = [...g.items, { id: g.nextId++, x: 4 + rand(92), y: -4, emoji: "💣", kind: "bomb" }];
        } else if (r < 0.26) {
          g.items = [...g.items, { id: g.nextId++, x: 4 + rand(92), y: -4, emoji: "🍋", kind: "gold" }];
        } else if (r < 0.31) {
          g.items = [...g.items, { id: g.nextId++, x: 4 + rand(92), y: -4, emoji: "❤️", kind: "heart" }];
        } else {
          const e = FC_FRUITS[rand(FC_FRUITS.length)];
          g.items = [...g.items, { id: g.nextId++, x: 4 + rand(92), y: -4, emoji: e, kind: "fruit" }];
        }
      }
      const next: FcItem[] = [];
      for (const it of g.items) {
        const ny = it.y + g.fall;
        if (ny >= 88) {
          if (Math.abs(it.x - g.basket) <= 11) {
            if (it.kind === "bomb") {
              g.lives--;
              g.combo = 0;
              fxRef.current(180, 0.25, "sawtooth", 0.14);
              if (g.lives <= 0) {
                g.playing = false;
                g.over = true;
                recordRef.current(g.score);
                addLogRef.current(t("ゲームオーバー"), g.score);
              }
            } else if (it.kind === "gold") {
              g.score += 50;
              g.combo++;
              g.maxCombo = Math.max(g.maxCombo, g.combo);
              g.counts[it.emoji] = (g.counts[it.emoji] ?? 0) + 1;
              fxRef.current(1320, 0.1, "sine", 0.12);
              if (g.combo % 10 === 0) { g.score += 50; fxRef.current(1560, 0.15, "sine", 0.12, 0.08); }
            } else if (it.kind === "heart") {
              g.lives = Math.min(5, g.lives + 1);
              g.combo++;
              g.maxCombo = Math.max(g.maxCombo, g.combo);
              g.counts[it.emoji] = (g.counts[it.emoji] ?? 0) + 1;
              fxRef.current(1180, 0.1, "sine", 0.12);
              if (g.combo % 10 === 0) { g.score += 50; fxRef.current(1560, 0.15, "sine", 0.12, 0.08); }
            } else {
              g.score += 10;
              g.combo++;
              g.maxCombo = Math.max(g.maxCombo, g.combo);
              g.counts[it.emoji] = (g.counts[it.emoji] ?? 0) + 1;
              fxRef.current(880, 0.06, "sine", 0.1);
              if (g.combo % 10 === 0) { g.score += 50; fxRef.current(1560, 0.15, "sine", 0.12, 0.08); }
            }
          } else if (it.kind !== "bomb") {
            g.missed++;
          }
          continue;
        }
        next.push({ ...it, y: ny });
      }
      g.items = next;
      rerender();
    }, 50);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const start = () => {
    G.current = {
      items: [], basket: 50, score: 0, lives: 3, playing: true, over: false, nextId: 1,
      spawnTick: 0, paused: false, fall: FC_FALLS[diff] ?? 2.6, combo: 0, ticks: 0, counts: {}, maxCombo: 0, missed: 0,
    };
    rerender();
  };
  const g = G.current;
  const elapsedSec = Math.floor(g.ticks / 20);
  const countKeys = [...FC_FRUITS, "🍋", "❤️"].filter((e) => (g.counts[e] ?? 0) > 0);
  return (
    <div className={ROOT}>
      <Head id="fruitcatch" icon="🧺" title={t("フルーツキャッチ")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("落ちてくる果物をカゴでキャッチ。爆弾を取るとライフが減る。金色のレモンは+50点、ハートでライフ回復。エリアをなぞるかボタンで移動。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("スコア")} v={String(g.score)} />
        <Kpi k={t("ライフ")} v={"❤️".repeat(Math.max(g.lives, 0)) || "―"} />
        <Kpi k={t("コンボ")} v={String(g.combo)} />
        <Kpi k={t("最大コンボ")} v={String(g.maxCombo)} />
        <Kpi k={t("見逃し")} v={String(g.missed)} />
        <Kpi k={t("経過時間（秒）")} v={String(elapsedSec)} />
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className={LBL}>{t("難易度")}
          <select className={SEL} value={diff} disabled={g.playing} onChange={(e) => setDiff(Number(e.target.value))}>
            <option value={0}>{t("ゆっくり")}</option>
            <option value={1}>{t("ふつう")}</option>
            <option value={2}>{t("はやい")}</option>
          </select>
        </label>
        {!g.playing && <button className={BTN} onClick={start}>{g.over ? t("もう一度") : t("スタート")}</button>}
        {g.playing && (
          <button className={BTN2} onClick={() => { G.current.paused = !G.current.paused; rerender(); }}>
            {g.paused ? t("再開") : t("一時停止")}
          </button>
        )}
      </div>
      {g.over && (
        <div className="rounded bg-red-900/60 px-3 py-2 text-sm font-semibold text-red-200">
          {<I18nText jp={"ゲームオーバー！スコア"} />} {g.score}　{t("ランク")} {rankOf(g.score, 300, 200, 120)}
        </div>
      )}
      <div className={SECT}>{t("取った果物の内訳")}</div>
      <div className="flex flex-wrap gap-2 text-sm">
        {countKeys.length ? countKeys.map((e) => (
          <span key={e} className="rounded-lg bg-slate-100 px-2 py-1 ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">{e} ×{g.counts[e]}</span>
        )) : <span className="text-slate-500 dark:text-slate-400">{t("まだ何も取っていない")}</span>}
      </div>
      <div className="relative h-80 w-full max-w-md touch-none overflow-hidden rounded-xl bg-gradient-to-b from-sky-900/60 to-slate-900 ring-1 ring-slate-700"
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          G.current.basket = Math.min(94, Math.max(6, ((e.clientX - rect.left) / rect.width) * 100));
          rerender();
        }}>
        {g.items.map((it) => (
          <div key={it.id} className={`absolute text-3xl ${it.kind === "gold" ? "drop-shadow-[0_0_6px_rgba(250,204,21,0.9)]" : ""}`} style={{ left: `${it.x}%`, top: `${it.y}%`, transform: "translateX(-50%)" }}>{it.emoji}</div>
        ))}
        <div className="absolute text-4xl" style={{ left: `${g.basket}%`, top: "88%", transform: "translateX(-50%)" }}>🧺</div>
        {g.paused && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/50 text-sm font-semibold">{t("一時停止中")}</div>
        )}
      </div>
      <div className="flex justify-center gap-3">
        <button className={BTN2 + " px-6 py-3 text-lg"} onClick={() => { G.current.basket = Math.max(6, G.current.basket - 12); rerender(); }}><LucideGlyph name="chevron-left" size={14} /></button>
        <button className={BTN2 + " px-6 py-3 text-lg"} onClick={() => { G.current.basket = Math.min(94, G.current.basket + 12); rerender(); }}><LucideGlyph name="chevron-right" size={14} /></button>
      </div>
      <StatsLine stats={stats} />
      <LogPanel appId="fruitcatch" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 9. 風船割り ---------------- */
type BpBalloon = { id: number; x: number; y: number; kind: "normal" | "star" | "bomb" };
type BpState = {
  items: BpBalloon[]; score: number; time: number; playing: boolean; over: boolean; nextId: number;
  spawnTick: number; paused: boolean; rise: number; combo: number; missed: number;
  cntNormal: number; cntStar: number; cntBomb: number; maxCombo: number;
};
export function BalloonpopApp() {
  const G = useRef<BpState>({
    items: [], score: 0, time: 300, playing: false, over: false, nextId: 1, spawnTick: 0,
    paused: false, rise: 1.1, combo: 0, missed: 0, cntNormal: 0, cntStar: 0, cntBomb: 0, maxCombo: 0,
  });
  const [, force] = useState(0);
  const rerender = () => force((x) => x + 1);
  const { stats, recordScore } = useGameStats("balloonpop");
  const { log, addLog, clearLog } = useGameLog("balloonpop");
  const fx = useFx();
  const fxRef = useRef(fx); fxRef.current = fx;
  const addLogRef = useRef(addLog); addLogRef.current = addLog;
  const recordRef = useRef(recordScore); recordRef.current = recordScore;
  const [timeLimit, setTimeLimit] = useLocal("webos.newgame2.balloonpop.time.v1", 30);
  const [rise, setRise] = useLocal("webos.newgame2.balloonpop.rise.v1", 1.1);
  useEffect(() => {
    const id = setInterval(() => {
      const g = G.current;
      if (!g.playing || g.paused) return;
      g.time--;
      g.spawnTick++;
      if (g.spawnTick >= 9) {
        g.spawnTick = 0;
        const r = Math.random();
        const kind: BpBalloon["kind"] = r < 0.1 ? "bomb" : Math.random() < 0.12 ? "star" : "normal";
        g.items = [...g.items, { id: g.nextId++, x: 4 + rand(88), y: 104, kind }];
      }
      const moved = g.items.map((b) => ({ ...b, y: b.y - g.rise }));
      const exited = moved.filter((b) => b.y <= -12);
      if (exited.length) {
        g.missed += exited.length;
        g.combo = 0;
      }
      g.items = moved.filter((b) => b.y > -12);
      if (g.time <= 0) {
        g.playing = false;
        g.over = true;
        recordRef.current(g.score);
        addLogRef.current(t("ゲーム終了"), g.score);
        fxRef.current(660, 0.2, "sine", 0.14);
      }
      rerender();
    }, 100);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const start = () => {
    G.current = {
      items: [], score: 0, time: timeLimit * 10, playing: true, over: false, nextId: 1, spawnTick: 0,
      paused: false, rise, combo: 0, missed: 0, cntNormal: 0, cntStar: 0, cntBomb: 0, maxCombo: 0,
    };
    rerender();
  };
  const pop = (id: number) => {
    const g = G.current;
    if (!g.playing || g.paused) return;
    const b = g.items.find((x) => x.id === id);
    if (!b) return;
    g.items = g.items.filter((x) => x.id !== id);
    if (b.kind === "bomb") {
      g.score -= 30;
      g.combo = 0;
      g.cntBomb++;
      fxRef.current(160, 0.25, "sawtooth", 0.14);
    } else {
      g.score += b.kind === "star" ? 50 : 10;
      if (b.kind === "star") g.cntStar++; else g.cntNormal++;
      g.combo++;
      g.maxCombo = Math.max(g.maxCombo, g.combo);
      if (g.combo % 5 === 0) g.score += 20;
      fxRef.current(b.kind === "star" ? 1200 : 700 + rand(300), 0.06, "square", 0.1);
    }
    rerender();
  };
  const g = G.current;
  return (
    <div className={ROOT}>
      <Head id="balloonpop" icon="🎈" title={t("風船割り")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("浮かぶ風船をタップで割ろう。星の風船は高得点。爆弾風船を割ると−30点なので注意。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("スコア")} v={String(g.score)} />
        <Kpi k={t("残り")} v={`${(Math.max(g.time, 0) / 10).toFixed(1)}${t("秒")}`} />
        <Kpi k={t("コンボ")} v={String(g.combo)} />
        <Kpi k={t("最大コンボ")} v={String(g.maxCombo)} />
        <Kpi k={t("見逃し")} v={String(g.missed)} />
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className={LBL}>{t("制限時間")}
          <select className={SEL} value={timeLimit} disabled={g.playing} onChange={(e) => setTimeLimit(Number(e.target.value))}>
            <option value={20}>20{t("秒")}</option>
            <option value={30}>30{t("秒")}</option>
            <option value={45}>45{t("秒")}</option>
          </select>
        </label>
        <label className={LBL}>{t("上昇速度")}
          <select className={SEL} value={rise} disabled={g.playing} onChange={(e) => setRise(Number(e.target.value))}>
            <option value={0.8}>{t("ゆっくり")}</option>
            <option value={1.1}>{t("ふつう")}</option>
            <option value={1.5}>{t("はやい")}</option>
          </select>
        </label>
        {!g.playing && <button className={BTN} onClick={start}>{g.over ? t("もう一度") : t("スタート")}</button>}
        {g.playing && (
          <button className={BTN2} onClick={() => { G.current.paused = !G.current.paused; rerender(); }}>
            {g.paused ? t("再開") : t("一時停止")}
          </button>
        )}
      </div>
      {g.over && (
        <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
          {<I18nText jp={"終了！スコア"} />} {g.score}　{t("ランク")} {rankOf(g.score, timeLimit * 12, timeLimit * 8, timeLimit * 5)}
        </div>
      )}
      <div className={SECT}>{t("割った内訳")}</div>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("通常")} v={String(g.cntNormal)} />
        <Kpi k={t("星")} v={String(g.cntStar)} />
        <Kpi k={t("爆弾")} v={String(g.cntBomb)} />
      </div>
      <div className="relative h-80 w-full max-w-md touch-none overflow-hidden rounded-xl bg-gradient-to-b from-sky-800/50 to-slate-900 ring-1 ring-slate-700">
        {g.items.map((b) => (
          <button key={b.id} onClick={() => pop(b.id)}
            className="absolute text-4xl transition-transform hover:scale-110"
            style={{ left: `${b.x}%`, top: `${b.y}%`, transform: "translateX(-50%)" }}>
            {b.kind === "star" ? "⭐" : b.kind === "bomb" ? "💣" : "🎈"}
          </button>
        ))}
        {!g.playing && !g.over && (
          <div className="flex h-full items-center justify-center text-sm text-slate-500 dark:text-slate-400">{t("スタートを押すと風船が浮かんでくる")}</div>
        )}
        {g.paused && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/50 text-sm font-semibold">{t("一時停止中")}</div>
        )}
      </div>
      <StatsLine stats={stats} />
      <LogPanel appId="balloonpop" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 10. 虫タップ ---------------- */
const BT_BUGS = ["🐛", "🐞", "🦋", "🪲", "🐜"];
export function BugtapApp() {
  const [active, setActive] = useState(-1);
  const [bug, setBug] = useState(BT_BUGS[0]);
  const [sakura, setSakura] = useState(false);
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(30);
  const [phase, setPhase] = useState<"idle" | "play" | "over">("idle");
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [missCount, setMissCount] = useState(0);
  const [hitCount, setHitCount] = useState(0);
  const [tapCount, setTapCount] = useState(0);
  const { stats, recordScore } = useGameStats("bugtap");
  const { log, addLog, clearLog } = useGameLog("bugtap");
  const fx = useFx();
  const [timeLimit, setTimeLimit] = useLocal("webos.newgame2.bugtap.time.v1", 30);
  const [size, setSize] = useLocal("webos.newgame2.bugtap.size.v1", 3);
  const [intervalMs, setIntervalMs] = useLocal("webos.newgame2.bugtap.interval.v1", 800);
  const moveBug = () => {
    setActive(rand(size * size));
    if (Math.random() < 0.15) {
      setSakura(true);
      setBug("🌸");
    } else {
      setSakura(false);
      setBug(BT_BUGS[rand(BT_BUGS.length)]);
    }
  };
  const moveRef = useRef(moveBug); moveRef.current = moveBug;
  useEffect(() => {
    if (phase !== "play" || paused) return;
    const timer = setInterval(() => setTimeLeft((v) => v - 1), 1000);
    const mover = setInterval(() => moveRef.current(), intervalMs);
    return () => { clearInterval(timer); clearInterval(mover); };
  }, [phase, paused, intervalMs]);
  useEffect(() => {
    if (phase === "play" && timeLeft <= 0) {
      setPhase("over");
      setActive(-1);
      setFinalScore(score);
      recordScore(score);
      addLog(t("ゲーム終了"), score);
      fx(660, 0.2, "sine", 0.14);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, phase]);
  const start = () => {
    setScore(0);
    setTimeLeft(timeLimit);
    setFinalScore(null);
    setCombo(0);
    setMaxCombo(0);
    setMissCount(0);
    setHitCount(0);
    setTapCount(0);
    setPaused(false);
    setPhase("play");
    moveBug();
  };
  const tap = (i: number) => {
    if (phase !== "play" || paused) return;
    setTapCount((v) => v + 1);
    if (i === active) {
      if (sakura) {
        setScore((s) => s - 1);
        setCombo(0);
        fx(220, 0.12, "sawtooth", 0.09);
      } else {
        setHitCount((v) => v + 1);
        setScore((s) => s + 1);
        const nc = combo + 1;
        setCombo(nc);
        setMaxCombo((m) => Math.max(m, nc));
        fx(950, 0.05, "square", 0.09);
      }
      moveBug();
    } else {
      setMissCount((v) => v + 1);
      setCombo(0);
      fx(220, 0.08, "sawtooth", 0.07);
    }
  };
  return (
    <div className={ROOT}>
      <Head id="bugtap" icon="🐞" title={t("虫タップ")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("現れた虫をすばやくタップ！桜（🌸）はお邪魔キャラで、タップすると−1点。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("捕まえた数")} v={String(score)} />
        <Kpi k={t("残り")} v={`${Math.max(timeLeft, 0)}${t("秒")}`} />
        <Kpi k={t("コンボ")} v={String(combo)} />
        <Kpi k={t("最大コンボ")} v={String(maxCombo)} />
        <Kpi k={t("ミス")} v={String(missCount)} />
        <Kpi k={t("正確率")} v={tapCount > 0 ? `${Math.round((hitCount / tapCount) * 100)}%` : "―"} />
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className={LBL}>{t("制限時間")}
          <select className={SEL} value={timeLimit} disabled={phase === "play"} onChange={(e) => setTimeLimit(Number(e.target.value))}>
            <option value={20}>20{t("秒")}</option>
            <option value={30}>30{t("秒")}</option>
            <option value={45}>45{t("秒")}</option>
          </select>
        </label>
        <label className={LBL}>{t("盤面")}
          <select className={SEL} value={size} disabled={phase === "play"} onChange={(e) => setSize(Number(e.target.value))}>
            <option value={3}>3×3</option>
            <option value={4}>4×4</option>
          </select>
        </label>
        <label className={LBL}>{t("難易度")}
          <select className={SEL} value={intervalMs} disabled={phase === "play"} onChange={(e) => setIntervalMs(Number(e.target.value))}>
            <option value={1200}>{t("ゆっくり")}</option>
            <option value={800}>{t("ふつう")}</option>
            <option value={500}>{t("はやい")}</option>
          </select>
        </label>
        {phase !== "play" && <button className={BTN} onClick={start}>{phase === "over" ? t("もう一度") : t("スタート")}</button>}
        {phase === "play" && (
          <button className={BTN2} onClick={() => setPaused((p) => !p)}>{paused ? t("再開") : t("一時停止")}</button>
        )}
      </div>
      {phase === "over" && finalScore !== null && (
        <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
          {<I18nText jp={"終了！"} />} {finalScore}{t("匹捕まえた！")}　{t("最大コンボ")} {maxCombo}　{t("正確率")} {tapCount > 0 ? `${Math.round((hitCount / tapCount) * 100)}%` : "―"}　{t("ランク")} {rankOf(finalScore, timeLimit, Math.round(timeLimit * 0.7), Math.round(timeLimit * 0.45))}
        </div>
      )}
      <div className="relative w-full max-w-[330px]">
        <div className={`grid gap-2 ${size === 4 ? "grid-cols-4" : "grid-cols-3"}`}>
          {Array.from({ length: size * size }, (_, i) => (
            <button key={i} onClick={() => tap(i)}
              className="flex aspect-square items-center justify-center rounded-xl bg-slate-800 text-4xl ring-1 ring-slate-700 transition hover:bg-slate-700">
              {phase === "play" && i === active ? bug : ""}
            </button>
          ))}
        </div>
        {paused && phase === "play" && (
          <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-slate-900/60 text-sm font-semibold">{t("一時停止中")}</div>
        )}
      </div>
      <StatsLine stats={stats} bestLabel={t("ベスト（匹）")} />
      <LogPanel appId="bugtap" log={log} clearLog={clearLog} />
    </div>
  );
}
/* ---------------- 11. 釣り ---------------- */
const FS_FISH: { name: string; pts: number; w: number }[] = [
  { name: "アジ", pts: 10, w: 30 }, { name: "サバ", pts: 15, w: 25 }, { name: "イカ", pts: 20, w: 15 },
  { name: "タコ", pts: 30, w: 8 }, { name: "タイ", pts: 40, w: 10 }, { name: "サケ", pts: 50, w: 8 },
  { name: "マグロ", pts: 100, w: 4 },
];
/* 釣り場ごとの重み倍率（FS_FISH と同じ並び） */
const FS_SPOTS: { id: string; label: string; mult: number[] }[] = [
  { id: "river", label: "川", mult: [2.2, 2.2, 0.8, 0.8, 0.6, 1.2, 0.3] },
  { id: "sea", label: "海", mult: [1, 1, 1, 1, 2.2, 1, 2.5] },
  { id: "lake", label: "湖", mult: [0.8, 0.8, 2.4, 2.4, 0.7, 0.8, 0.5] },
];
type FsCatch = { name: string; pts: number; at: number };
export function FishingApp() {
  const fx = useFx();
  const [phase, setPhase] = useState<"idle" | "bar">("idle");
  const [bar, setBar] = useState(0);
  const dirRef = useRef(1);
  const [msg, setMsg] = useState("");
  const [lastFish, setLastFish] = useState<string>("");
  const [total, setTotal] = useState(0);
  const [count, setCount] = useState(0);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [spot, setSpot] = useLocal<string>("webos.newgame2.fishing.spot.v1", "river");
  const [bait, setBait] = useLocal<string>("webos.newgame2.fishing.bait.v1", "normal");
  const [speed, setSpeed] = useLocal<number>("webos.newgame2.fishing.speed.v1", 2.6);
  const [catches, setCatches] = useLocal<FsCatch[]>("webos.newgame2.fishing.catches.v1", []);
  const [collection, setCollection] = useLocal<string[]>("webos.fishing.collection.v1", []);
  const { stats, recordScore } = useGameStats("fishing");
  const { log, addLog, clearLog } = useGameLog("fishing");
  const spotDef = FS_SPOTS.find((s) => s.id === spot) ?? FS_SPOTS[0];
  useEffect(() => {
    if (phase !== "bar") return;
    const id = setInterval(() => {
      setBar((v) => {
        let nv = v + dirRef.current * speed;
        if (nv >= 100) { nv = 100; dirRef.current = -1; }
        if (nv <= 0) { nv = 0; dirRef.current = 1; }
        return nv;
      });
    }, 30);
    return () => clearInterval(id);
  }, [phase, speed]);
  const cast = () => { setPhase("bar"); setMsg(""); setLastFish(""); };
  const hook = () => {
    setPhase("idle");
    const inZone = bar >= 40 && bar <= 60;
    const near = bar >= 28 && bar <= 72;
    if (!inZone && !(near && Math.random() < 0.4)) {
      setMsg(t("逃げられた…緑のゾーンで止めよう"));
      setCombo(0);
      fx(220, 0.2, "sawtooth", 0.1);
      return;
    }
    const weights = FS_FISH.map((f, i) => {
      let w = f.w * spotDef.mult[i];
      if (bait === "premium" && f.pts >= 40) w *= 2;
      return w;
    });
    const sumW = weights.reduce((s, v) => s + v, 0);
    let r = Math.random() * sumW;
    let fish = FS_FISH[0];
    for (let i = 0; i < FS_FISH.length; i++) { r -= weights[i]; if (r <= 0) { fish = FS_FISH[i]; break; } }
    const nt = total + fish.pts;
    setTotal(nt);
    setCount(count + 1);
    const nc = combo + 1;
    setCombo(nc);
    setBestCombo(Math.max(bestCombo, nc));
    setCatches([{ name: fish.name, pts: fish.pts, at: Date.now() }, ...catches].slice(0, 30));
    setLastFish(`${fish.name}（${fish.pts}${t("点")}）`);
    setMsg(t("🎣 釣れた！"));
    if (!collection.includes(fish.name)) setCollection([...collection, fish.name]);
    recordScore(nt);
    fx(880, 0.12, "sine", 0.12);
    fx(1174, 0.15, "sine", 0.12, 0.12);
  };
  const resetAll = () => {
    addLog(t("リセット"), total);
    setTotal(0);
    setCount(0);
    setCombo(0);
    setBestCombo(0);
    setCatches([]);
    setMsg("");
    setLastFish("");
    setPhase("idle");
  };
  const rank = rankOf(total, 500, 300, 150);
  const completePct = Math.round((collection.length / FS_FISH.length) * 100);
  return (
    <div className={ROOT}>
      <Head id="fishing" icon="🎣" title={t("釣り")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("キャストしたらバーが動く。緑のゾーンでフッキングすると魚が釣れる。釣り場と餌で釣れる魚が変わるよ。図鑑を完成させよう。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("釣果")} v={`${count}${t("匹")}`} />
        <Kpi k={t("合計")} v={`${total}${t("点")}`} />
        <Kpi k={t("売ると")} v={`💰${total * 10}${t("円")}`} />
        <Kpi k={t("コンボ")} v={`${combo}`} />
        <Kpi k={t("ランク")} v={rank} />
      </div>
      <div className={SECT}>{t("設定")}</div>
      <div className="flex flex-wrap items-end gap-3">
        <label className={LBL}>{t("釣り場")}
          <select className={SEL} value={spot} onChange={(e) => setSpot(e.target.value)}>
            <option value="river">{t("川")}</option>
            <option value="sea">{t("海")}</option>
            <option value="lake">{t("湖")}</option>
          </select>
        </label>
        <label className={LBL}>{t("餌")}
          <select className={SEL} value={bait} onChange={(e) => setBait(e.target.value)}>
            <option value="normal">{t("ふつうの餌")}</option>
            <option value="premium">{t("高級な餌")}</option>
          </select>
        </label>
        <label className={LBL}>{t("バーの速さ")}
          <select className={SEL} value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            <option value={1.8}>{t("ゆっくり")}</option>
            <option value={2.6}>{t("ふつう")}</option>
            <option value={3.6}>{t("はやい")}</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {phase === "idle" ? (
          <button className={BTN} onClick={cast}>{t("キャスト")}</button>
        ) : (
          <button className={BTN} onClick={hook}>{t("フッキング！")}</button>
        )}
        <button className={BTN2} onClick={resetAll}>{t("釣果をリセット")}</button>
        {combo >= 2 && <span className="text-sm font-semibold text-amber-300"><LucideGlyph name="flame" size={13} /> {combo} {t("連続成功！")}</span>}
      </div>
      {phase === "bar" && (
        <div className="relative h-8 w-full max-w-md overflow-hidden rounded bg-slate-200 dark:bg-slate-800 ring-1 ring-slate-600">
          <div className="absolute inset-y-0 bg-yellow-500/25" style={{ left: "28%", width: "44%" }} />
          <div className="absolute inset-y-0 bg-emerald-500/50" style={{ left: "40%", width: "20%" }} />
          <div className="absolute inset-y-0 w-1.5 bg-amber-400" style={{ left: `${bar}%` }} />
        </div>
      )}
      {msg && <p className="text-sm font-semibold text-amber-300">{msg} {lastFish}</p>}
      <div className={CARD}>
        <div className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">{t("魚図鑑")}（{collection.length} / {FS_FISH.length}・{t("完成度")} {completePct}%）</div>
        <div className="mb-2 h-2 overflow-hidden rounded bg-slate-200 dark:bg-slate-800">
          <div className="h-full bg-cyan-500 transition-all" style={{ width: `${completePct}%` }} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FS_FISH.map((f) => (
            <span key={f.name} className={`rounded px-2 py-1 text-sm ${collection.includes(f.name) ? "bg-sky-700 text-white" : "bg-slate-100 text-slate-500 dark:bg-slate-800"}`}>
              {collection.includes(f.name) ? `🐟 ${f.name}` : "？？？"}
            </span>
          ))}
        </div>
      </div>
      {catches.length > 0 && (
        <div className={CARD}>
          <div className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">{t("釣果履歴")}</div>
          <div className="flex flex-col gap-1">
            {catches.slice(0, 10).map((c, i) => (
              <div key={i} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span className="text-slate-500">{dtsShort(c.at)}</span>
                <span className="flex-1">🐟 {c.name}</span>
                <span className="font-mono">{c.pts}{t("点")}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <StatsLine stats={stats} bestLabel={t("ベスト釣果")} />
      <LogPanel appId="fishing" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 12. アーチェリー ---------------- */
function arGenWind(mode: string): number {
  const r = mode === "weak" ? 2 : mode === "strong" ? 9 : 5;
  return rand(r * 2 + 1) - r;
}
export function ArcheryApp() {
  const fx = useFx();
  const [shotsCount, setShotsCount] = useLocal<number>("webos.newgame2.archery.shots.v1", 5);
  const [windMode, setWindMode] = useLocal<string>("webos.newgame2.archery.wind.v1", "normal");
  const [zoom, setZoom] = useLocal<boolean>("webos.newgame2.archery.zoom.v1", false);
  const [wind, setWind] = useState(() => arGenWind(windMode));
  const [nextWind, setNextWind] = useState(() => arGenWind(windMode));
  const [power, setPower] = useState(50);
  const [landings, setLandings] = useState<number[]>([]);
  const [scores, setScores] = useState<number[]>([]);
  const { stats, recordScore } = useGameStats("archery");
  const { log, addLog, clearLog } = useGameLog("archery");
  const total = scores.reduce((s, v) => s + v, 0);
  const finished = scores.length >= shotsCount;
  const avg = scores.length ? Math.round((total / scores.length) * 10) / 10 : 0;
  const bestShot = scores.length ? Math.max(...scores) : 0;
  const bulls = scores.filter((s) => s === 10).length;
  const rank = rankOf(total, shotsCount * 9, shotsCount * 7, shotsCount * 5);
  const windText = (w: number) => (w > 0 ? `→ ${w}` : w < 0 ? `← ${-w}` : t("無風"));
  const shoot = () => {
    if (finished) return;
    const landing = Math.min(98, Math.max(2, power + wind * 2 + (rand(5) - 2)));
    const d = Math.abs(landing - 50);
    const pts = d <= 3 ? 10 : d <= 7 ? 8 : d <= 12 ? 6 : d <= 20 ? 4 : d <= 30 ? 2 : 0;
    const ns = [...scores, pts];
    setScores(ns);
    setLandings([...landings, landing]);
    fx(pts >= 8 ? 1040 : pts > 0 ? 700 : 260, 0.1, "sine", 0.12);
    if (ns.length >= shotsCount) {
      const nt = ns.reduce((s, v) => s + v, 0);
      recordScore(nt);
      addLog(t("終了"), nt);
    } else {
      setWind(nextWind);
      setNextWind(arGenWind(windMode));
    }
  };
  const restart = () => {
    setScores([]);
    setLandings([]);
    setWind(arGenWind(windMode));
    setNextWind(arGenWind(windMode));
    setPower(50);
  };
  const changeShots = (n: number) => {
    setShotsCount(n);
    setScores([]);
    setLandings([]);
    setWind(arGenWind(windMode));
    setNextWind(arGenWind(windMode));
  };
  const changeWindMode = (m: string) => {
    setWindMode(m);
    setNextWind(arGenWind(m));
  };
  const R = zoom ? 1.7 : 1;
  return (
    <div className={ROOT}>
      <Head id="archery" icon="🏹" title={t("アーチェリー")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("風で矢が流される。パワーを調整して的の中心（50）を狙おう。風が右なら左に流れる分を差し引くのがコツ。次の風の予報も見ておこう。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("風")} v={windText(wind)} />
        <Kpi k={t("次の風の予報")} v={windText(nextWind)} />
        <Kpi k={t("射")} v={`${scores.length} / ${shotsCount}`} />
        <Kpi k={t("合計")} v={`${total}${t("点")}`} />
        <Kpi k={t("平均")} v={scores.length ? `${avg}${t("点")}` : "―"} />
        <Kpi k={t("ベスト射")} v={scores.length ? `${bestShot}${t("点")}` : "―"} />
        <Kpi k={`10${t("点")}`} v={`${bulls}${t("回")}`} />
        <Kpi k={t("ランク")} v={finished ? rank : "―"} />
      </div>
      <div className={SECT}>{t("設定")}</div>
      <div className="flex flex-wrap items-end gap-3">
        <label className={LBL}>{t("射数")}
          <select className={SEL} value={shotsCount} onChange={(e) => changeShots(Number(e.target.value))}>
            <option value={5}>{t("5射")}</option>
            <option value={10}>{t("10射")}</option>
          </select>
        </label>
        <label className={LBL}>{t("風の強さ")}
          <select className={SEL} value={windMode} onChange={(e) => changeWindMode(e.target.value)}>
            <option value="weak">{t("弱い")}</option>
            <option value="normal">{t("ふつう")}</option>
            <option value="strong">{t("強い")}</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={zoom} onChange={setZoom} label={"🔍 " + t("的を拡大")} /><LucideGlyph name="search" size={14} /> {t("的を拡大")}</label>
      </div>
      <div className={`relative w-full max-w-md overflow-hidden rounded-xl bg-slate-800 ring-1 ring-slate-700 ${zoom ? "h-52" : "h-28"}`}>
        {[46, 36, 26, 16, 7].map((r, i) => (
          <div key={i} className="absolute rounded-full ring-1 ring-black/30"
            style={{
              width: r * 2 * R, height: r * 2 * R, left: `calc(50% - ${r * R}px)`, top: `calc(50% - ${r * R}px)`,
              backgroundColor: ["#f8fafc", "#1e293b", "#2563eb", "#dc2626", "#facc15"][i],
            }} />
        ))}
        {landings.map((x, i) => (
          <div key={i} className="absolute h-2.5 w-2.5 rounded-full bg-white ring-2 ring-black"
            style={{ left: `${x}%`, top: "50%", transform: "translate(-50%,-50%)" }} />
        ))}
      </div>
      <label className={LBL}>{t("パワー")}（{power}）
        <input type="range" min={10} max={90} value={power} disabled={finished}
          onChange={(e) => setPower(Number(e.target.value))} className="w-full max-w-md accent-sky-500" />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={BTN2} disabled={finished} onClick={() => setPower(Math.max(10, power - 5))}>{t("パワー")} −5</button>
        <button className={BTN2} disabled={finished} onClick={() => setPower(Math.min(90, power + 5))}>{t("パワー")} ＋5</button>
        {!finished ? <button className={BTN} onClick={shoot}>{t("射る")}</button> : <button className={BTN} onClick={restart}>{t("もう一度")}</button>}
        {finished && <button className={BTN2} onClick={restart}>{t("リスタート")}</button>}
      </div>
      {scores.length > 0 && (
        <div className={CARD}>
          <div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">{t("各射の記録")}</div>
          <div className="flex flex-col gap-1">
            {scores.map((s, i) => (
              <div key={i} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span className="w-10">{i + 1}{t("射目")}</span>
                <span className="flex-1">{t("中心からの距離")} {Math.abs(landings[i] - 50)}</span>
                <span className="font-mono">{s}{t("点")}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {finished && <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">{<I18nText jp={"終了！合計"} />} {total}{t("点")}（{t("ランク")} {rank}）</div>}
      <StatsLine stats={stats} />
      <LogPanel appId="archery" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 13. ボウリング ---------------- */
function bwScore(rolls: number[]): number {
  let total = 0, i = 0;
  for (let f = 0; f < 10; f++) {
    if (f < 9) {
      if (rolls[i] === 10) { total += 10 + (rolls[i + 1] ?? 0) + (rolls[i + 2] ?? 0); i += 1; }
      else if ((rolls[i] ?? 0) + (rolls[i + 1] ?? 0) === 10) { total += 10 + (rolls[i + 2] ?? 0); i += 2; }
      else { total += (rolls[i] ?? 0) + (rolls[i + 1] ?? 0); i += 2; }
    } else {
      total += (rolls[i] ?? 0) + (rolls[i + 1] ?? 0) + (rolls[i + 2] ?? 0);
    }
  }
  return total;
}
/* 表示用：フレームごとの投球と累計（ボーナス確定前は cum=null） */
function bwFrames(rolls: number[]): { balls: number[]; cum: number | null }[] {
  const frames: { balls: number[]; cum: number | null }[] = [];
  let i = 0, cum = 0, valid = true;
  for (let f = 0; f < 10; f++) {
    if (i >= rolls.length) { frames.push({ balls: [], cum: null }); continue; }
    if (f < 9) {
      if (rolls[i] === 10) {
        if (valid && rolls[i + 1] !== undefined && rolls[i + 2] !== undefined) {
          cum += 10 + rolls[i + 1] + rolls[i + 2];
          frames.push({ balls: [10], cum });
        } else { valid = false; frames.push({ balls: [10], cum: null }); }
        i += 1;
      } else if (rolls[i + 1] !== undefined) {
        const balls = [rolls[i], rolls[i + 1]];
        if (balls[0] + balls[1] === 10) {
          if (valid && rolls[i + 2] !== undefined) { cum += 10 + rolls[i + 2]; frames.push({ balls, cum }); }
          else { valid = false; frames.push({ balls, cum: null }); }
        } else {
          if (valid) { cum += balls[0] + balls[1]; frames.push({ balls, cum }); }
          else frames.push({ balls, cum: null });
        }
        i += 2;
      } else {
        frames.push({ balls: [rolls[i]], cum: null });
        i += 1;
      }
    } else {
      const balls = rolls.slice(i);
      if (valid) { cum += balls.reduce((s, v) => s + v, 0); frames.push({ balls, cum }); }
      else frames.push({ balls, cum: null });
      i = rolls.length;
    }
  }
  return frames;
}
type BwState = { rolls: number[]; frame: number; ball: number; standing: number; over: boolean; t1: number; t2: number };
const BW_INIT: BwState = { rolls: [], frame: 1, ball: 1, standing: 10, over: false, t1: -1, t2: -1 };
type BwThrow = { frame: number; ball: number; pins: number };
export function BowlingApp() {
  const fx = useFx();
  const [st, setSt] = useState<BwState>(BW_INIT);
  const [aim, setAim] = useState(5);
  const [power, setPower] = useState(70);
  const [lastMsg, setLastMsg] = useState("");
  const [throws, setThrows] = useState<BwThrow[]>([]);
  const [diff, setDiff] = useLocal<string>("webos.newgame2.bowling.diff.v1", "normal");
  const { stats, recordScore } = useGameStats("bowling");
  const { log, addLog, clearLog } = useGameLog("bowling");
  const throwBall = () => {
    if (st.over) return;
    const dev = Math.abs(aim - 5);
    const easy = diff === "easy";
    let k: number;
    if (dev <= 1 && power >= 72 && Math.random() < (easy ? 0.8 : 0.55)) k = st.standing;
    else if (easy) k = Math.max(0, Math.min(st.standing, Math.round(st.standing * (0.45 + (power / 100) * 0.8 - dev * 0.06) + (rand(3) - 1))));
    else k = Math.max(0, Math.min(st.standing, Math.round(st.standing * (0.3 + (power / 100) * 0.75 - dev * 0.1) + (rand(3) - 1))));
    const rolls = [...st.rolls, k];
    setThrows([...throws, { frame: Math.min(st.frame, 10), ball: st.ball, pins: k }]);
    let nx: BwState = { ...st, rolls };
    if (st.frame < 10) {
      if (st.ball === 1) {
        if (k === 10) { nx = { ...nx, frame: st.frame + 1, ball: 1, standing: 10 }; setLastMsg(t("ストライク！")); }
        else { nx = { ...nx, ball: 2, standing: 10 - k }; setLastMsg(`${k} ${t("本倒した")}`); }
      } else {
        const spare = st.standing === k;
        nx = { ...nx, frame: st.frame + 1, ball: 1, standing: 10 };
        setLastMsg(spare ? t("スペア！") : `${k} ${t("本倒した")}`);
      }
    } else {
      // 10フレーム目
      if (st.ball === 1) {
        nx = { ...nx, ball: 2, t1: k, standing: k === 10 ? 10 : 10 - k };
        setLastMsg(k === 10 ? t("ストライク！") : `${k} ${t("本倒した")}`);
      } else if (st.ball === 2) {
        const canThird = st.t1 === 10 || st.t1 + k === 10;
        if (!canThird) {
          nx = { ...nx, over: true };
          setLastMsg(`${k} ${t("本倒した")}`);
        } else {
          const standing3 = st.t1 === 10 ? (k === 10 ? 10 : 10 - k) : 10;
          nx = { ...nx, ball: 3, t2: k, standing: standing3 };
          setLastMsg(st.t1 + k === 10 && st.t1 !== 10 ? t("スペア！") : `${k} ${t("本倒した")}`);
        }
      } else {
        nx = { ...nx, over: true };
        setLastMsg(`${k} ${t("本倒した")}`);
      }
    }
    setSt(nx);
    fx(k === 10 ? 980 : 500 + k * 30, 0.1, "sine", 0.12);
    if (nx.over) {
      const fs = bwScore(rolls);
      recordScore(fs);
      addLog(t("ゲーム終了"), fs);
    }
  };
  const total = bwScore(st.rolls);
  const frames = bwFrames(st.rolls);
  let strikes = 0, spares = 0;
  frames.forEach((fr, fi) => {
    if (fi < 9) {
      if (fr.balls[0] === 10) strikes++;
      else if (fr.balls.length >= 2 && fr.balls[0] + fr.balls[1] === 10) spares++;
    } else {
      strikes += fr.balls.filter((b) => b === 10).length;
      if (fr.balls.length >= 2 && fr.balls[0] !== 10 && fr.balls[0] + fr.balls[1] === 10) spares++;
      if (fr.balls.length >= 3 && fr.balls[0] === 10 && fr.balls[1] !== 10 && fr.balls[1] + fr.balls[2] === 10) spares++;
    }
  });
  const maxScore = st.over ? total : bwScore([...st.rolls, ...Array(Math.max(0, 21 - st.rolls.length)).fill(10)]);
  const rank = rankOf(total, 200, 150, 100);
  const advice = st.over ? "" : st.standing === 10 && st.ball === 1
    ? t("フルピン。中央を強めに狙おう")
    : st.ball >= 2
      ? t("スペア狙い。残りピンの中央をまっすぐ狙おう")
      : st.standing <= 3
        ? t("残りわずか。ピンの列の中央を狙おう")
        : t("中央寄りにコントロールしよう");
  const ballText = (b: number | undefined, isFirst: boolean): string => {
    if (b === undefined) return "・";
    if (isFirst && b === 10) return "X";
    if (b === 0) return "−";
    return String(b);
  };
  return (
    <div className={ROOT}>
      <Head id="bowling" icon="🎳" title={t("ボウリング")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("狙い（中央がベスト）とパワーを調整して投球。全10フレームのスコア計算つき。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("フレーム")} v={`${Math.min(st.frame, 10)} / 10`} />
        <Kpi k={t("投球")} v={`${st.ball}`} />
        <Kpi k={t("残りピン")} v={`${st.standing}`} />
        <Kpi k={t("合計")} v={`${total}`} />
        <Kpi k={t("最大スコア")} v={`${maxScore}`} />
        <Kpi k={t("ランク")} v={st.over ? rank : "―"} />
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>🎳 {t("ストライク")} <b>{strikes}</b></span>
        <span><LucideGlyph name="target" size={13} /> {t("スペア")} <b>{spares}</b></span>
        <label className={LBL}>{t("難易度")}
          <select className={SEL} value={diff} onChange={(e) => setDiff(e.target.value)}>
            <option value="easy">{t("かんたん")}</option>
            <option value="normal">{t("ふつう")}</option>
          </select>
        </label>
      </div>
      <div className={SECT}>{t("スコアシート")}</div>
      <div className="grid grid-cols-5 gap-1 sm:grid-cols-10">
        {frames.map((fr, fi) => {
          const isSpare = fi < 9 && fr.balls.length >= 2 && fr.balls[0] !== 10 && fr.balls[0] + fr.balls[1] === 10;
          return (
            <div key={fi} className="rounded-lg bg-slate-800/60 px-1 py-1 text-center ring-1 ring-slate-700">
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{fi + 1}</div>
              <div className="font-mono text-xs font-semibold">
                {fi < 9
                  ? fr.balls[0] === 10 ? "― X" : `${ballText(fr.balls[0], true)} ${isSpare ? "/" : ballText(fr.balls[1], false)}`
                  : fr.balls.map((b, bi) => (b === 10 ? "X" : b === 0 ? "−" : String(b))).join(" ") || "・"}
              </div>
              <div className="font-mono text-xs text-slate-600 dark:text-slate-300">{fr.cum !== null ? fr.cum : "―"}</div>
            </div>
          );
        })}
      </div>
      <div className="flex max-w-md flex-wrap gap-1">
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} className={`text-xl ${i < st.standing ? "" : "opacity-20"}`}>🎳</span>
        ))}
      </div>
      <div className="grid max-w-md gap-2">
        <label className={LBL}>{t("狙い")}（{aim}）
          <input type="range" min={0} max={10} value={aim} disabled={st.over} onChange={(e) => setAim(Number(e.target.value))} className="w-full accent-sky-500" />
        </label>
        <div className="flex gap-2">
          <button className={BTN2} disabled={st.over} onClick={() => setAim(Math.max(0, aim - 1))}>{t("狙い")} −1</button>
          <button className={BTN2} disabled={st.over} onClick={() => setAim(Math.min(10, aim + 1))}>{t("狙い")} ＋1</button>
        </div>
        <label className={LBL}>{t("パワー")}（{power}）
          <input type="range" min={20} max={100} value={power} disabled={st.over} onChange={(e) => setPower(Number(e.target.value))} className="w-full accent-sky-500" />
        </label>
      </div>
      {advice && <p className="text-sm text-sky-300"><LucideGlyph name="lightbulb" size={13} /> {t("おすすめ")}: {advice}</p>}
      {lastMsg && <p className="text-sm font-semibold text-amber-300">{lastMsg}</p>}
      <div className="flex gap-2">
        {!st.over ? <button className={BTN} onClick={throwBall}>{t("投球")}</button>
          : <button className={BTN} onClick={() => { setSt(BW_INIT); setLastMsg(""); setThrows([]); }}>{t("もう一度")}</button>}
      </div>
      {st.over && <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">{<I18nText jp={"ゲーム終了！合計"} />} {total}{t("点")}（{t("ランク")} {rank}）</div>}
      {throws.length > 0 && (
        <div className={CARD}>
          <div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">{t("投球履歴")}</div>
          <div className="flex flex-col gap-1">
            {throws.map((th, i) => (
              <div key={i} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span className="flex-1">{th.frame}{t("フレーム")} {th.ball}{t("投目")}</span>
                <span className="font-mono">{th.pins}{t("本")}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <StatsLine stats={stats} />
      <LogPanel appId="bowling" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 14. パットゴルフ ---------------- */
const GP_HOLES = [
  { dist: 30, slope: 2, par: 2 }, { dist: 48, slope: -3, par: 3 }, { dist: 65, slope: 1, par: 3 },
  { dist: 40, slope: -1, par: 2 }, { dist: 55, slope: 3, par: 3 }, { dist: 72, slope: -2, par: 3 },
];
export function GolfputtApp() {
  const fx = useFx();
  const [hole, setHole] = useState(0);
  const [remaining, setRemaining] = useState(GP_HOLES[0].dist);
  const [angle, setAngle] = useState(0);
  const [power, setPower] = useState(30);
  const [strokes, setStrokes] = useState<number[]>([]);
  const [curStrokes, setCurStrokes] = useState(0);
  const [msg, setMsg] = useState("");
  const [practice, setPractice] = useLocal<boolean>("webos.newgame2.golfputt.practice.v1", false);
  const { stats, recordScore } = useGameStats("golfputt");
  const { log, addLog, clearLog } = useGameLog("golfputt");
  const finished = !practice && hole >= GP_HOLES.length;
  const totalStrokes = strokes.reduce((s, v) => s + v, 0) + curStrokes;
  const totalPar = GP_HOLES.reduce((s, h) => s + h.par, 0);
  const parText = (d: number): string =>
    d <= -2 ? t("イーグル！") : d === -1 ? t("バーディ！") : d === 0 ? t("パー") : d === 1 ? t("ボギー") : t("ダブルボギー以上");
  const advance = (nStrokes: number[], nh: number) => {
    setStrokes(nStrokes);
    setCurStrokes(0);
    setHole(nh);
    if (nh < GP_HOLES.length) {
      setRemaining(GP_HOLES[nh].dist);
      setPower(GP_HOLES[nh].dist);
      setAngle(0);
    }
  };
  const finishIfLast = (nStrokes: number[]): boolean => {
    if (hole + 1 >= GP_HOLES.length) {
      const tt = nStrokes.reduce((s, v) => s + v, 0);
      recordScore(tt, true);
      addLog(t("全ホール終了"), tt);
      return true;
    }
    return false;
  };
  const putt = () => {
    if (finished) return;
    const h = GP_HOLES[Math.min(hole, GP_HOLES.length - 1)];
    const lateral = angle + h.slope * 2;
    const distDiff = power - remaining;
    const ns = curStrokes + 1;
    if (Math.abs(distDiff) <= 4 && Math.abs(lateral) <= 3) {
      fx(1040, 0.15, "sine", 0.13);
      const label = parText(ns - h.par);
      if (practice) {
        setMsg(`${t("カップイン！")} ${label}（${t("練習モード")}）`);
        setCurStrokes(0);
        setRemaining(h.dist);
        setPower(h.dist);
        setAngle(0);
        return;
      }
      const nStrokes = [...strokes, ns];
      const last = finishIfLast(nStrokes);
      advance(nStrokes, hole + 1);
      setMsg(last ? `${t("カップイン！")} ${label}` : `${t("カップイン！次のホールへ")} ${label}`);
      return;
    }
    setCurStrokes(ns);
    const nr = Math.max(4, Math.abs(distDiff) + (Math.abs(lateral) > 3 ? 6 : 0));
    setRemaining(nr);
    setPower(Math.min(100, nr + 10));
    setMsg(Math.abs(lateral) > 3 ? t("横にそれた…角度を直そう") : distDiff > 0 ? t("強すぎた…") : t("弱すぎた…"));
    fx(340, 0.12, "sine", 0.1);
  };
  const skipHole = () => {
    if (finished) return;
    if (practice) {
      const nh = (hole + 1) % GP_HOLES.length;
      setHole(nh);
      setRemaining(GP_HOLES[nh].dist);
      setPower(GP_HOLES[nh].dist);
      setAngle(0);
      setCurStrokes(0);
      setMsg(t("ホールをスキップした"));
      return;
    }
    const nStrokes = [...strokes, curStrokes + 2];
    const last = finishIfLast(nStrokes);
    advance(nStrokes, hole + 1);
    setMsg(last ? t("ホールをスキップした（+2打）") : `${t("ホールをスキップした（+2打）")} ${t("次のホールへ")}`);
    fx(300, 0.12, "sine", 0.1);
  };
  const jumpHole = (i: number) => {
    setHole(i);
    setRemaining(GP_HOLES[i].dist);
    setPower(GP_HOLES[i].dist);
    setAngle(0);
    setCurStrokes(0);
    setMsg("");
  };
  const restart = () => {
    setHole(0); setRemaining(GP_HOLES[0].dist); setStrokes([]); setCurStrokes(0); setMsg(""); setAngle(0); setPower(30);
  };
  const h = GP_HOLES[Math.min(hole, GP_HOLES.length - 1)];
  const finalTotal = strokes.reduce((s, v) => s + v, 0);
  const rank = rankOf(-finalTotal, -(totalPar - 2), -(totalPar + 1), -(totalPar + 4));
  const bestDiff = stats.best !== null && stats.best !== undefined ? totalStrokes - Math.floor(stats.best) : null;
  return (
    <div className={ROOT}>
      <Head id="golfputt" icon="flag" title={t("パットゴルフ")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("傾斜でボールが曲がる。角度とパワーを合わせてカップインを目指そう。全6ホール、パーとの勝負も楽しんで。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("ホール")} v={finished ? `${GP_HOLES.length} / ${GP_HOLES.length}` : `${hole + 1} / ${GP_HOLES.length}`} />
        <Kpi k={t("パー")} v={finished ? `${totalPar}` : `${h.par}`} />
        <Kpi k={t("カップまで")} v={finished ? "―" : `${remaining}m`} />
        <Kpi k={t("打数")} v={`${totalStrokes}`} />
        <Kpi k={t("ベストとの差")} v={bestDiff === null ? "―" : bestDiff > 0 ? `+${bestDiff}` : `${bestDiff}`} />
        <Kpi k={t("ランク")} v={finished ? rank : "―"} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm"><Switch checked={practice} onChange={setPractice} label={"🏌️ " + t("練習モード")} />🏌️ {t("練習モード")}</label>
        {practice && <span className="text-xs text-slate-500 dark:text-slate-400">{t("記録されず、同じホールを繰り返し練習できる")}</span>}
      </div>
      {practice && (
        <div className="flex flex-wrap gap-1.5">
          {GP_HOLES.map((hh, i) => (
            <button key={i} className={i === hole ? BTN : BTN2} onClick={() => jumpHole(i)}>{t("ホール")} {i + 1}</button>
          ))}
        </div>
      )}
      {!finished ? (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span>{t("傾斜")} <b>{h.slope > 0 ? `${t("右に曲がる")} ${h.slope}` : h.slope < 0 ? `${t("左に曲がる")} ${-h.slope}` : t("なし")}</b></span>
            <span>{t("このホール")} <b>{curStrokes}</b> {t("打")}</span>
          </div>
          <div className="relative h-16 w-full max-w-md overflow-hidden rounded-full bg-emerald-900/70 ring-1 ring-emerald-700">
            <div className="absolute right-4 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-slate-950 ring-2 ring-white/60" />
            <div className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-white" />
            <div className="absolute inset-y-0 left-1/2 w-px bg-white/20" />
          </div>
          <div className="grid max-w-md gap-2">
            <label className={LBL}>{t("角度")}（{angle}）
              <input type="range" min={-10} max={10} value={angle} onChange={(e) => setAngle(Number(e.target.value))} className="w-full accent-sky-500" />
            </label>
            <div className="flex gap-2">
              <button className={BTN2} onClick={() => setAngle(Math.max(-10, angle - 1))}>{t("角度")} −1</button>
              <button className={BTN2} onClick={() => setAngle(Math.min(10, angle + 1))}>{t("角度")} ＋1</button>
            </div>
            <label className={LBL}>{t("パワー")}（{power}）
              <input type="range" min={5} max={100} value={power} onChange={(e) => setPower(Number(e.target.value))} className="w-full accent-sky-500" />
            </label>
            <div className="flex gap-2">
              <button className={BTN2} onClick={() => setPower(Math.max(5, power - 5))}>{t("パワー")} −5</button>
              <button className={BTN2} onClick={() => setPower(Math.min(100, power + 5))}>{t("パワー")} ＋5</button>
            </div>
          </div>
          {msg && <p className="text-sm font-semibold text-amber-300">{msg}</p>}
          <div className="flex flex-wrap gap-2">
            <button className={BTN} onClick={putt}>{t("パット")}</button>
            <button className={BTN2} onClick={skipHole}>{t("ホールスキップ（+2打）")}</button>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-start gap-2">
          <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
            {<I18nText jp={"全ホール終了！合計"} />} {finalTotal}{t("打")}（{t("パー")} {totalPar}・{t("ランク")} {rank}）
          </div>
          <button className={BTN} onClick={restart}>{t("もう一度")}</button>
        </div>
      )}
      {strokes.length > 0 && (
        <div className={CARD}>
          <div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">{t("ホールごとの結果")}</div>
          <div className="flex flex-col gap-1">
            {strokes.map((s, i) => (
              <div key={i} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span className="flex-1">{t("ホール")} {i + 1}（{t("パー")} {GP_HOLES[i].par}）</span>
                <span>{parText(s - GP_HOLES[i].par)}</span>
                <span className="font-mono">{s}{t("打")}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <StatsLine stats={stats} bestLabel={t("最少打数")} />
      <LogPanel appId="golfputt" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 15. レーシング ---------------- */
type RcCar = { id: number; lane: number; y: number };
type RcCoin = { id: number; lane: number; y: number };
type RcState = {
  cars: RcCar[]; coins: RcCoin[]; lane: number; dist: number; speed: number;
  playing: boolean; over: boolean; paused: boolean; nextId: number; spawnTick: number; coinTick: number;
  nitro: number; nitroTicks: number; passed: number; coinCount: number; accel: number; maxSpeed: number;
};
const RC_INIT: RcState = {
  cars: [], coins: [], lane: 1, dist: 0, speed: 2.2, playing: false, over: false, paused: false,
  nextId: 1, spawnTick: 0, coinTick: 0, nitro: 3, nitroTicks: 0, passed: 0, coinCount: 0, accel: 0.004, maxSpeed: 6,
};
export function RacingApp() {
  const fx = useFx();
  const fxRef = useRef(fx);
  fxRef.current = fx;
  const G = useRef<RcState>({ ...RC_INIT });
  const [, force] = useState(0);
  const rerender = () => force((x) => x + 1);
  const [diff, setDiff] = useLocal<string>("webos.newgame2.racing.diff.v1", "normal");
  const { stats, recordScore } = useGameStats("racing");
  const { log, addLog, clearLog } = useGameLog("racing");
  const recordRef = useRef<(v: number) => void>(recordScore);
  recordRef.current = recordScore;
  const logRef = useRef(addLog);
  logRef.current = addLog;
  useEffect(() => {
    const id = setInterval(() => {
      const g = G.current;
      if (!g.playing || g.paused) return;
      const nitroOn = g.nitroTicks > 0;
      if (nitroOn) g.nitroTicks--;
      const eff = g.speed + (nitroOn ? 2 : 0);
      g.dist += eff;
      g.speed = Math.min(g.maxSpeed, g.speed + g.accel);
      if (!nitroOn) {
        g.spawnTick++;
        if (g.spawnTick >= 26) {
          g.spawnTick = 0;
          g.cars = [...g.cars, { id: g.nextId++, lane: rand(3), y: -12 }];
        }
      }
      g.coinTick++;
      if (g.coinTick >= 34) {
        g.coinTick = 0;
        g.coins = [...g.coins, { id: g.nextId++, lane: rand(3), y: -12 }];
      }
      const nextCars: RcCar[] = [];
      for (const c of g.cars) {
        const ny = c.y + eff * 1.4;
        if (ny > 108) { g.passed++; continue; }
        if (c.lane === g.lane && ny > 76 && ny < 94) {
          g.playing = false;
          g.over = true;
          recordRef.current(Math.floor(g.dist));
          logRef.current(t("クラッシュ"), Math.floor(g.dist));
          fxRef.current(160, 0.35, "sawtooth", 0.15);
          nextCars.push({ ...c, y: ny });
          continue;
        }
        nextCars.push({ ...c, y: ny });
      }
      g.cars = nextCars;
      const nextCoins: RcCoin[] = [];
      for (const cn of g.coins) {
        const ny = cn.y + eff * 1.4;
        if (ny > 108) continue;
        if (cn.lane === g.lane && ny > 76 && ny < 94) {
          g.coinCount++;
          fxRef.current(1320, 0.07, "sine", 0.1);
          continue;
        }
        nextCoins.push({ ...cn, y: ny });
      }
      g.coins = nextCoins;
      rerender();
    }, 50);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const g = G.current;
      if (!g.playing || g.paused) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        g.lane = Math.max(0, g.lane - 1);
        fxRef.current(500, 0.04, "sine", 0.06);
        rerender();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        g.lane = Math.min(2, g.lane + 1);
        fxRef.current(500, 0.04, "sine", 0.06);
        rerender();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const start = () => {
    const params = diff === "slow"
      ? { speed: 1.8, accel: 0.002, maxSpeed: 6 }
      : diff === "fast"
        ? { speed: 2.8, accel: 0.004, maxSpeed: 7 }
        : { speed: 2.2, accel: 0.004, maxSpeed: 6 };
    G.current = { ...RC_INIT, ...params, playing: true };
    rerender();
  };
  const move = (d: number) => {
    const g = G.current;
    if (!g.playing || g.paused) return;
    g.lane = Math.min(2, Math.max(0, g.lane + d));
    fx(500, 0.04, "sine", 0.06);
    rerender();
  };
  const togglePause = () => {
    const g = G.current;
    if (!g.playing) return;
    g.paused = !g.paused;
    rerender();
  };
  const useNitro = () => {
    const g = G.current;
    if (!g.playing || g.paused || g.nitro <= 0 || g.nitroTicks > 0) return;
    g.nitro--;
    g.nitroTicks = 40;
    fx(180, 0.3, "sawtooth", 0.12);
    rerender();
  };
  const g = G.current;
  const distF = Math.floor(g.dist);
  const effSpeed = g.speed + (g.nitroTicks > 0 ? 2 : 0);
  const rank = rankOf(distF, 2000, 1200, 600);
  const bestLeft = stats.best !== null && stats.best !== undefined ? Math.max(0, Math.floor(stats.best) - distF) : null;
  return (
    <div className={ROOT}>
      <Head id="racing" icon="🏎️" title={t("レーシング")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("左右ボタンか←→キーでレーンを変えて、前の車を避け続けよう。コインを集めて、ニトロで一気に加速。だんだん速くなる。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("距離")} v={`${distF}m`} />
        <Kpi k={t("速度")} v={`${Math.round(effSpeed * 18)}km/h`} />
        <Kpi k={t("コイン")} v={`${g.coinCount}`} />
        <Kpi k={t("追い越し")} v={`${g.passed}${t("台")}`} />
        <Kpi k={t("ニトロ")} v={`${g.nitro}${t("回")}`} />
        <Kpi k={t("ベストまで")} v={bestLeft === null ? "―" : bestLeft > 0 ? `${bestLeft}m` : t("更新中！")} />
        <Kpi k={t("ランク")} v={g.over ? rank : "―"} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className={LBL}>{t("難易度")}
          <select className={SEL} value={diff} disabled={g.playing} onChange={(e) => setDiff(e.target.value)}>
            <option value="slow">{t("ゆっくり")}</option>
            <option value="normal">{t("ふつう")}</option>
            <option value="fast">{t("はやい")}</option>
          </select>
        </label>
        {!g.playing && <button className={BTN} onClick={start}>{g.over ? t("もう一度") : t("スタート")}</button>}
        {g.playing && (
          <>
            <button className={BTN2} onClick={togglePause}>{g.paused ? t("再開") : t("一時停止")}</button>
            <button className={BTN} onClick={useNitro} disabled={g.nitro <= 0 || g.nitroTicks > 0}>
              <LucideGlyph name="rocket" size={14} /> {t("ニトロ")}（{t("残り")} {g.nitro}）
            </button>
            {g.nitroTicks > 0 && <span className="text-sm font-semibold text-amber-300">{t("ニトロ発動中！")}</span>}
          </>
        )}
      </div>
      {g.over && (
        <div className="rounded bg-red-900/60 px-3 py-2 text-sm font-semibold text-red-200">
          {<I18nText jp={"クラッシュ！距離"} />} {distF}m（{t("コイン")} {g.coinCount}{t("枚")}・{t("追い越し")} {g.passed}{t("台")}・{t("ランク")} {rank}）
        </div>
      )}
      <div className="relative mx-auto h-96 w-full max-w-[300px] touch-none overflow-hidden rounded-xl bg-slate-800 ring-1 ring-slate-600">
        {[1, 2].map((i) => (
          <div key={i} className="absolute inset-y-0 border-l-2 border-dashed border-white/30" style={{ left: `${i * 33.33}%` }} />
        ))}
        {g.cars.map((c) => (
          <div key={c.id} className="absolute text-4xl" style={{ left: `${c.lane * 33.33 + 16.66}%`, top: `${c.y}%`, transform: "translateX(-50%)" }}>🚙</div>
        ))}
        {g.coins.map((cn) => (
          <div key={cn.id} className="absolute text-2xl" style={{ left: `${cn.lane * 33.33 + 16.66}%`, top: `${cn.y}%`, transform: "translateX(-50%)" }}>🪙</div>
        ))}
        <div className="absolute text-4xl transition-all duration-150" style={{ left: `${g.lane * 33.33 + 16.66}%`, top: "84%", transform: "translateX(-50%)" }}>🏎️</div>
        {g.paused && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/60 text-sm font-semibold">{t("一時停止中")}</div>
        )}
        {g.nitroTicks > 0 && (
          <div className="absolute inset-x-0 top-2 text-center text-sm font-bold text-amber-300"><LucideGlyph name="rocket" size={14} /> {t("ニトロ！")}</div>
        )}
      </div>
      <div className="flex justify-center gap-3">
        <button className={BTN2 + " px-8 py-3 text-xl"} onClick={() => move(-1)}><LucideGlyph name="chevron-left" size={14} /></button>
        <button className={BTN2 + " px-8 py-3 text-xl"} onClick={() => move(1)}><LucideGlyph name="chevron-right" size={14} /></button>
      </div>
      <StatsLine stats={stats} bestLabel={t("最長距離")} />
      <LogPanel appId="racing" log={log} clearLog={clearLog} />
    </div>
  );
}
/* ---------------- 16. ディフェンス ---------------- */
type DfKind = "normal" | "fast" | "hard";
type DfEnemy = { id: number; x: number; hp: number; maxHp: number; kind: DfKind; reward: number; speed: number };
type DfTower = { row: number; col: number; kind: number; lv?: number; spent?: number };
const DF_PATH_ROW = 2;
export function DefenseApp() {
  const G = useRef({
    enemies: [] as DfEnemy[], towers: [] as DfTower[], gold: 120, lives: 10,
    wave: 0, inWave: false, spawned: 0, toSpawn: 0, nextId: 1, over: false, tick: 0,
    paused: false, fast: false,
  });
  const [, force] = useState(0);
  const rerender = () => force((x) => x + 1);
  const [kind, setKind] = useState(0);
  const [sel, setSel] = useState<{ row: number; col: number } | null>(null);
  const [msg, setMsg] = useState("");
  const { stats, recordScore } = useGameStats("defense");
  const fx = useFx();
  const fxRef = useRef(fx);
  fxRef.current = fx;
  const { log, addLog, clearLog } = useGameLog("defense");
  const addLogRef = useRef(addLog);
  addLogRef.current = addLog;
  const TOWER_DEFS = [
    { cost: 50, dmg: 1, range: 1.8, emoji: "🏹" },
    { cost: 110, dmg: 3, range: 2.3, emoji: "🗼" },
  ];
  const twDmg = (tw: DfTower) => TOWER_DEFS[tw.kind].dmg + ((tw.lv ?? 1) - 1);
  const twRange = (tw: DfTower) => TOWER_DEFS[tw.kind].range + 0.2 * ((tw.lv ?? 1) - 1);
  useEffect(() => {
    const step = () => {
      const g = G.current;
      if (!g.inWave || g.over || g.paused) return;
      g.tick++;
      if (g.spawned < g.toSpawn && g.tick % 2 === 0) {
        let ek: DfKind = "normal";
        let hpMul = 1, reward = 12, speed = 0.32;
        if (g.wave >= 3) {
          const r = Math.random();
          if (r < 0.25) { ek = "fast"; hpMul = 0.5; reward = 8; speed = 0.32 * 1.6; }
          else if (r < 0.45) { ek = "hard"; hpMul = 2; reward = 20; speed = 0.32 * 0.7; }
        }
        const hp = Math.max(1, Math.round((3 + g.wave * 2) * hpMul));
        g.enemies = [...g.enemies, { id: g.nextId++, x: -1, hp, maxHp: hp, kind: ek, reward, speed }];
        g.spawned++;
      }
      // 移動
      let enemies = g.enemies.map((e) => ({ ...e, x: e.x + e.speed }));
      const leaked = enemies.filter((e) => e.x >= 7);
      if (leaked.length) {
        g.lives -= leaked.length;
        enemies = enemies.filter((e) => e.x < 7);
        fxRef.current(200, 0.15, "sawtooth", 0.1);
        if (g.lives <= 0) {
          g.over = true;
          g.inWave = false;
          g.enemies = enemies;
          recordScore(g.wave);
          addLogRef.current(t("陥落"), g.wave);
          rerender();
          return;
        }
      }
      // 攻撃
      for (const tw of g.towers) {
        const target = enemies.find((e) => e.hp > 0 && Math.hypot(tw.row - DF_PATH_ROW, tw.col - e.x) <= twRange(tw));
        if (target) target.hp -= twDmg(tw);
      }
      const dead = enemies.filter((e) => e.hp <= 0);
      if (dead.length) {
        g.gold += dead.reduce((s, e) => s + e.reward, 0);
        fxRef.current(760, 0.05, "sine", 0.07);
      }
      g.enemies = enemies.filter((e) => e.hp > 0);
      if (g.spawned >= g.toSpawn && g.enemies.length === 0) {
        g.inWave = false;
        g.gold += 30;
        setMsg(t("ウェーブクリア！ボーナス+30"));
        fxRef.current(980, 0.15, "sine", 0.12);
      }
    };
    const id = setInterval(() => {
      step();
      if (G.current.fast) step();
      rerender();
    }, 400);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const startWave = () => {
    const g = G.current;
    if (g.inWave || g.over) return;
    g.wave++;
    g.toSpawn = 5 + g.wave * 2;
    g.spawned = 0;
    g.tick = 0;
    g.inWave = true;
    g.paused = false;
    setMsg("");
    rerender();
  };
  const place = (row: number, col: number) => {
    const g = G.current;
    if (g.over) return;
    const existing = g.towers.find((tw) => tw.row === row && tw.col === col);
    if (existing) { setSel({ row, col }); return; }
    if (row === DF_PATH_ROW) return;
    const def = TOWER_DEFS[kind];
    if (g.gold < def.cost) { setMsg(t("お金が足りない！")); return; }
    g.gold -= def.cost;
    g.towers = [...g.towers, { row, col, kind, lv: 1, spent: def.cost }];
    setSel({ row, col });
    fx(600, 0.06, "sine", 0.1);
    rerender();
  };
  const selTower = sel ? G.current.towers.find((tw) => tw.row === sel.row && tw.col === sel.col) ?? null : null;
  const upgrade = () => {
    const g = G.current;
    if (!selTower) return;
    const lv = selTower.lv ?? 1;
    if (lv >= 3) return;
    const cost = TOWER_DEFS[selTower.kind].cost * lv;
    if (g.gold < cost) { setMsg(t("お金が足りない！")); return; }
    g.gold -= cost;
    g.towers = g.towers.map((tw) => (tw === selTower ? { ...tw, lv: lv + 1, spent: (tw.spent ?? TOWER_DEFS[tw.kind].cost) + cost } : tw));
    setMsg(t("タワーを強化した！"));
    fx(880, 0.08, "sine", 0.11);
    rerender();
  };
  const sell = () => {
    const g = G.current;
    if (!selTower) return;
    const refund = Math.floor((selTower.spent ?? TOWER_DEFS[selTower.kind].cost) * 0.5);
    g.gold += refund;
    g.towers = g.towers.filter((tw) => tw !== selTower);
    setSel(null);
    setMsg(`${t("タワーを売却した！")} +💰${refund}`);
    fx(700, 0.08, "sine", 0.1);
    rerender();
  };
  const reset = () => {
    G.current = { enemies: [], towers: [], gold: 120, lives: 10, wave: 0, inWave: false, spawned: 0, toSpawn: 0, nextId: 1, over: false, tick: 0, paused: false, fast: false };
    setSel(null);
    setMsg("");
    rerender();
  };
  const g = G.current;
  const nextWave = g.wave + 1;
  const nextCount = 5 + nextWave * 2;
  const nextHp = 3 + nextWave * 2;
  const kindEmoji = (k: DfKind) => (k === "fast" ? "🦇" : k === "hard" ? "🛡️" : "👾");
  return (
    <div className={ROOT}>
      <Head id="defense" icon="🏰" title={t("ディフェンス")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("真ん中の道を進む敵を、タワーで迎え撃つ。マスをタップでタワー配置、配置済みタワーをタップで選択して強化・売却。敵を通すとライフが減る。ウェーブ3から速い敵と硬い敵が混ざる。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k="💰" v={String(g.gold)} />
        <Kpi k="❤️" v={String(Math.max(g.lives, 0))} />
        <Kpi k={t("ウェーブ")} v={String(g.wave)} />
        <Kpi k={t("敵")} v={String(g.enemies.length)} />
      </div>
      <div className="flex flex-wrap gap-2">
        {TOWER_DEFS.map((d, i) => (
          <button key={i} className={kind === i ? BTN : BTN2} onClick={() => setKind(i)}>
            {d.emoji} {i === 0 ? t("弓タワー") : t("魔法タワー")} <LucideGlyph name="coins" size={12} />{d.cost}
          </button>
        ))}
        {!g.inWave && !g.over && <button className={BTN} onClick={startWave}>{t("ウェーブ開始")}</button>}
        {g.inWave && (
          <button className={BTN2} onClick={() => { G.current.paused = !G.current.paused; rerender(); }}>
            {g.paused ? t("再開") : t("一時停止")}
          </button>
        )}
        <label className="flex items-center gap-2 text-sm"><Switch checked={g.fast} onChange={(v) => { G.current.fast = v; rerender(); }} label={t("早送り")} />{t("早送り")} ×2</label>
        {g.over && <button className={BTN} onClick={reset}>{t("リスタート")}</button>}
      </div>
      {!g.inWave && !g.over && (
        <p className="text-xs text-slate-500 dark:text-slate-400">{t("次のウェーブ予告")}：{t("敵")} {nextCount}{t("体")}・{t("基準HP")} {nextHp}{nextWave >= 3 ? `・${t("特殊な敵が混ざる")}` : ""}</p>
      )}
      {msg && <p className="text-sm font-semibold text-amber-300">{msg}</p>}
      {g.over && (
        <div className="rounded bg-red-900/60 px-3 py-2 text-sm font-semibold text-red-200">
          {<I18nText jp={"陥落…到達ウェーブ"} />} {g.wave}（{t("ランク")} {rankOf(g.wave, 10, 7, 4)}）
        </div>
      )}
      <div className="grid w-full max-w-[420px] grid-cols-7 gap-1">
        {Array.from({ length: 5 }, (_, row) =>
          Array.from({ length: 7 }, (_, col) => {
            const tw = g.towers.find((x) => x.row === row && x.col === col);
            const foes = row === DF_PATH_ROW ? g.enemies.filter((e) => Math.floor(e.x) === col) : [];
            const inRange = selTower ? Math.hypot(row - selTower.row, col - selTower.col) <= twRange(selTower) : false;
            const isSel = selTower !== null && selTower.row === row && selTower.col === col;
            return (
              <button key={`${row}-${col}`} onClick={() => place(row, col)}
                className={`flex aspect-square flex-col items-center justify-center rounded text-lg ${row === DF_PATH_ROW ? "bg-amber-900/50" : "bg-slate-800 hover:bg-slate-700"} ${inRange ? "ring-2 ring-sky-400" : ""} ${isSel ? "ring-2 ring-amber-300" : ""}`}>
                {tw ? (
                  <>
                    <span>{TOWER_DEFS[tw.kind].emoji}</span>
                    <span className="text-[9px] text-amber-300">Lv{tw.lv ?? 1}</span>
                  </>
                ) : foes.length ? (
                  <>
                    <span>{kindEmoji(foes[0].kind)}</span>
                    <span className="text-[9px] text-red-300">{foes.map((f) => f.hp).join(",")}</span>
                  </>
                ) : row === DF_PATH_ROW && col === 6 ? "🏯" : ""}
              </button>
            );
          }),
        )}
      </div>
      {selTower && (
        <div className={CARD}>
          <div className={SECT}>{t("選択中のタワー")}</div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <span>{TOWER_DEFS[selTower.kind].emoji} Lv{selTower.lv ?? 1}／{t("攻撃力")} {twDmg(selTower)}／{t("射程")} {twRange(selTower).toFixed(1)}</span>
            {(selTower.lv ?? 1) < 3 ? (
              <button className={BTN2} onClick={upgrade} disabled={g.gold < TOWER_DEFS[selTower.kind].cost * (selTower.lv ?? 1)}>
                {t("強化")} <LucideGlyph name="coins" size={12} />{TOWER_DEFS[selTower.kind].cost * (selTower.lv ?? 1)}
              </button>
            ) : (
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("最大レベル")}</span>
            )}
            <button className={BTN2} onClick={sell}>
              {t("売却")} <LucideGlyph name="coins" size={12} />{Math.floor((selTower.spent ?? TOWER_DEFS[selTower.kind].cost) * 0.5)}
            </button>
          </div>
        </div>
      )}
      <StatsLine stats={stats} bestLabel={t("到達ウェーブ")} />
      <LogPanel appId="defense" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 17. 農場クリック ---------------- */
const FM_CROPS = [
  { name: "小麦", emoji: "🌾", cost: 10, sell: 25, growSec: 10 },
  { name: "ニンジン", emoji: "🥕", cost: 25, sell: 60, growSec: 25 },
  { name: "カボチャ", emoji: "🎃", cost: 60, sell: 160, growSec: 60 },
  { name: "トマト", emoji: "🍅", cost: 100, sell: 280, growSec: 90 },
];
type FmPlot = { crop: number; plantedAt: number } | null;
type FmState = { money: number; plots: FmPlot[]; unlocked: number };
type FmStats = { harvests: number; sales: number };
export function FarmingApp() {
  const [st, setSt] = useLocal<FmState>("webos.farming.v1", {
    money: 100, plots: [null, null, null, null, null, null], unlocked: 3,
  });
  const [fmStats, setFmStats] = useLocal<FmStats>("webos.newgame2.farming.stats.v1", { harvests: 0, sales: 0 });
  const [selCrop, setSelCrop] = useState(0);
  const [msg, setMsg] = useState("");
  const [, setTick] = useState(0);
  const { stats } = useGameStats("farming");
  const fx = useFx();
  const { log, addLog, clearLog } = useGameLog("farming");
  useEffect(() => {
    const id = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const now = Date.now();
  // 天気（日替わり・決定的）：雨の日は成長速度20%アップ
  const todayStr = dstr(new Date());
  let dateHash = 0;
  for (const ch of todayStr) dateHash += ch.charCodeAt(0);
  const rainy = dateHash % 2 === 0;
  const gFactor = rainy ? 1.2 : 1;
  const effElapsed = (p: { crop: number; plantedAt: number }) => ((now - p.plantedAt) / 1000) * gFactor;
  const isReady = (p: FmPlot) => !!p && effElapsed(p) >= FM_CROPS[p.crop].growSec;
  const tapPlot = (i: number) => {
    if (i >= st.unlocked) return;
    const p = st.plots[i];
    if (!p) {
      const c = FM_CROPS[selCrop];
      if (st.money < c.cost) { setMsg(t("お金が足りない！")); return; }
      const plots = [...st.plots];
      plots[i] = { crop: selCrop, plantedAt: Date.now() };
      setSt({ ...st, money: st.money - c.cost, plots });
      setMsg(`${c.emoji} ${t("植えた！")}`);
      fx(520, 0.06, "sine", 0.09);
      return;
    }
    const c = FM_CROPS[p.crop];
    if (effElapsed(p) >= c.growSec) {
      const plots = [...st.plots];
      plots[i] = null;
      setSt({ ...st, money: st.money + c.sell, plots });
      setFmStats((s) => ({ harvests: (s.harvests ?? 0) + 1, sales: (s.sales ?? 0) + c.sell }));
      setMsg(`${c.emoji} ${t("収穫！")} +💰${c.sell}`);
      fx(920, 0.1, "sine", 0.12);
    } else {
      setMsg(`${t("あと")} ${Math.ceil(c.growSec - effElapsed(p))} ${t("秒で収穫できる")}`);
    }
  };
  const harvestAll = () => {
    let count = 0, total = 0;
    const plots = st.plots.map((p, i) => {
      if (i < st.unlocked && isReady(p)) {
        count++;
        total += FM_CROPS[p!.crop].sell;
        return null;
      }
      return p;
    });
    if (!count) { setMsg(t("収穫できる作物がない")); return; }
    setSt({ ...st, money: st.money + total, plots });
    setFmStats((s) => ({ harvests: (s.harvests ?? 0) + count, sales: (s.sales ?? 0) + total }));
    setMsg(`${t("一括収穫！")} ${count}${t("個")} +💰${total}`);
    fx(920, 0.12, "sine", 0.12);
  };
  const plantAll = () => {
    const c = FM_CROPS[selCrop];
    let money = st.money, planted = 0;
    const plots = st.plots.map((p, i) => {
      if (i < st.unlocked && !p && money >= c.cost) {
        money -= c.cost;
        planted++;
        return { crop: selCrop, plantedAt: Date.now() };
      }
      return p;
    });
    if (!planted) { setMsg(t("植えられる区画がないか、お金が足りない")); return; }
    setSt({ ...st, money, plots });
    setMsg(`${c.emoji} ${t("一括で植えた！")} ${planted}${t("区画")}`);
    fx(520, 0.08, "sine", 0.1);
  };
  const fertilize = () => {
    if (st.money < 30) { setMsg(t("お金が足りない！")); return; }
    const growing = st.plots.some((p, i) => i < st.unlocked && p && !isReady(p));
    if (!growing) { setMsg(t("育成中の作物がない")); return; }
    const plots = st.plots.map((p, i) => {
      if (i >= st.unlocked || !p || isReady(p)) return p;
      const c = FM_CROPS[p.crop];
      const rem = c.growSec - effElapsed(p);
      const newElapsedEff = c.growSec - rem / 2;
      return { ...p, plantedAt: now - (newElapsedEff / gFactor) * 1000 };
    });
    setSt({ ...st, money: st.money - 30, plots });
    setMsg(t("肥料を使った！残り時間が半分になった"));
    fx(660, 0.1, "sine", 0.11);
  };
  const expandCost = 120 * st.unlocked;
  const expand = () => {
    if (st.unlocked >= 6 || st.money < expandCost) return;
    setSt({ ...st, money: st.money - expandCost, unlocked: st.unlocked + 1 });
    setMsg(t("畑を広げた！"));
    fx(760, 0.1, "sine", 0.11);
  };
  const resetAll = () => {
    addLog(t("リセット"), st.money);
    setSt({ money: 100, plots: [null, null, null, null, null, null], unlocked: 3 });
    setMsg("");
  };
  const expandPct = st.unlocked >= 6 ? 100 : Math.min(100, Math.floor((st.money / expandCost) * 100));
  return (
    <div className={ROOT}>
      <Head id="farming" icon="🌾" title={t("農場クリック")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("種を選んで畑に植え、育ったらタップで収穫・販売。稼いで畑を広げよう。雨の日は作物の育ちが20%速い。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k="💰" v={String(st.money)} />
        <Kpi k={t("畑")} v={`${st.unlocked} / 6`} />
        <Kpi k={t("天気")} v={rainy ? `🌧️ ${t("雨")}` : `☀️ ${t("晴れ")}`} />
        <Kpi k={t("総収穫")} v={String(fmStats.harvests ?? 0)} />
        <Kpi k={t("総売上")} v={`💰${fmStats.sales ?? 0}`} />
      </div>
      {st.unlocked < 6 ? (
        <div>
          <div className="mb-1 flex justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t("次の拡張まで")} <LucideGlyph name="coins" size={12} />{expandCost}</span>
            <span>{expandPct}%</span>
          </div>
          <div className="h-2.5 w-full max-w-md overflow-hidden rounded bg-slate-200 dark:bg-slate-800">
            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${expandPct}%` }} />
          </div>
        </div>
      ) : (
        <p className="text-xs text-emerald-300">{t("畑は最大まで拡張済み")}</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {st.unlocked < 6 && (
          <button className={BTN2} onClick={expand} disabled={st.money < expandCost}>{t("畑を拡張")} <LucideGlyph name="coins" size={12} />{expandCost}</button>
        )}
        <button className={BTN2} onClick={harvestAll}>{t("一括収穫")}</button>
        <button className={BTN2} onClick={plantAll}>{t("一括植え付け")}</button>
        <button className={BTN2} onClick={fertilize} disabled={st.money < 30}>🧪 {t("肥料")} <LucideGlyph name="coins" size={12} />30</button>
      </div>
      <div className={SECT}>{t("種を選ぶ")}</div>
      <div className="flex flex-wrap gap-2">
        {FM_CROPS.map((c, i) => (
          <button key={i} className={selCrop === i ? BTN : BTN2} onClick={() => setSelCrop(i)}>
            {c.emoji} {c.name}（{t("種")}<LucideGlyph name="coins" size={12} />{c.cost}→{t("売")}<LucideGlyph name="coins" size={12} />{c.sell}・{c.growSec}{t("秒")}）
          </button>
        ))}
      </div>
      {msg && <p className="text-sm font-semibold text-amber-300">{msg}</p>}
      <div className="grid w-full max-w-[360px] grid-cols-3 gap-2">
        {st.plots.map((p, i) => {
          const locked = i >= st.unlocked;
          const c = p ? FM_CROPS[p.crop] : null;
          const ready = isReady(p);
          const pct = p && c ? Math.min(100, Math.floor((effElapsed(p) / c.growSec) * 100)) : 0;
          const remain = p && c ? Math.max(0, Math.ceil(c.growSec - effElapsed(p))) : 0;
          return (
            <button key={i} onClick={() => tapPlot(i)} disabled={locked}
              className={`flex aspect-square flex-col items-center justify-center rounded-xl text-3xl ring-1 ${locked ? "bg-slate-900 opacity-40 ring-slate-800" : ready ? "bg-emerald-800 ring-emerald-400" : "bg-amber-950 ring-amber-800 hover:bg-amber-900"}`}>
              {locked ? "🔒" : !p ? "🟫" : ready ? c!.emoji : "🌱"}
              <span className="mt-1 text-[10px] text-slate-600 dark:text-slate-300">
                {locked ? t("未開放") : !p ? t("空き") : ready ? t("収穫！") : `${remain}${t("秒")}・${pct}%`}
              </span>
              {p && !ready && (
                <span className="mt-1 h-1.5 w-4/5 overflow-hidden rounded bg-slate-200 dark:bg-slate-800">
                  <span className="block h-full bg-emerald-400" style={{ width: `${pct}%` }} />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div>
        <button className={BTN2} onClick={resetAll}>{t("最初から")}</button>
      </div>
      <StatsLine stats={stats} showBest={false} />
      <LogPanel appId="farming" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 18. お店タイクーン ---------------- */
const TY_PRODUCTS = [
  { name: "パン", emoji: "🍞", cost: 50, base: 8 },
  { name: "ジュース", emoji: "🧃", cost: 80, base: 6 },
  { name: "ケーキ", emoji: "🍰", cost: 200, base: 3 },
  { name: "おにぎり", emoji: "🍙", cost: 30, base: 10 },
];
type TyDay = { day: number; revenue: number; sold: number };
export function TycoonminiApp() {
  const [money, setMoney] = useState(500);
  const [day, setDay] = useState(1);
  const [stock, setStock] = useState([0, 0, 0, 0]);
  const [price, setPrice] = useState([100, 160, 380, 60]);
  const [slog, setSlog] = useState("");
  const [comment, setComment] = useState("");
  const [history, setHistory] = useState<TyDay[]>([]);
  const { stats, recordResult } = useGameStats("tycoonmini");
  const fx = useFx();
  const { log, addLog, clearLog } = useGameLog("tycoonmini");
  const goalRef = useRef(false);
  const GOAL = 5000;
  const checkGoal = (nm: number) => {
    if (nm >= GOAL && !goalRef.current) {
      goalRef.current = true;
      recordResult("win");
      addLog(t("目標達成"), nm);
    }
  };
  const buy = (i: number, n: number) => {
    const cost = TY_PRODUCTS[i].cost * n;
    if (money < cost) { setSlog(t("お金が足りない！")); return; }
    setMoney(money - cost);
    const ns = [...stock];
    ns[i] += n;
    setStock(ns);
    fx(600, 0.05, "sine", 0.08);
  };
  const applyPreset = (mul: number) => {
    setPrice(TY_PRODUCTS.map((p) => Math.max(10, Math.round(p.cost * mul))));
    fx(520, 0.05, "sine", 0.08);
  };
  const openShop = () => {
    let revenue = 0;
    let soldTotal = 0;
    const lines: string[] = [];
    const ns = [...stock];
    const stockBefore = stock.reduce((s, v) => s + v, 0);
    TY_PRODUCTS.forEach((p, i) => {
      const ratio = price[i] / p.cost;
      const f = ratio <= 1.5 ? 1.2 : ratio <= 2 ? 1 : ratio <= 3 ? 0.5 : 0.15;
      const demand = Math.round(p.base * f * (0.6 + Math.random() * 0.8));
      const sold = Math.min(ns[i], demand);
      ns[i] -= sold;
      revenue += sold * price[i];
      soldTotal += sold;
      lines.push(`${p.emoji}${sold}${t("個")}`);
    });
    const nm = money + revenue;
    setStock(ns);
    setMoney(nm);
    setHistory((h) => [...h, { day, revenue, sold: soldTotal }].slice(-7));
    setDay(day + 1);
    setSlog(`${day}${t("日目の売上")} 💰${revenue}（${lines.join("・")}）`);
    if (stockBefore > 0 && soldTotal >= stockBefore) setComment(t("「大人気だった！」"));
    else if (revenue >= 2000) setComment(t("「好調な一日だった！」"));
    else if (revenue >= 800) setComment(t("「まずまずの売れ行きだった」"));
    else if (revenue > 0) setComment(t("「もう少し工夫が要りそう」"));
    else setComment(t("「今日は静かだった…」"));
    fx(880, 0.1, "sine", 0.11);
    checkGoal(nm);
  };
  const clearance = () => {
    const total = stock.reduce((s, v, i) => s + v * TY_PRODUCTS[i].cost, 0);
    if (total <= 0) { setSlog(t("在庫がない")); return; }
    const nm = money + total;
    setStock([0, 0, 0, 0]);
    setMoney(nm);
    setSlog(`${t("在庫一掃セール！")} +💰${total}`);
    fx(760, 0.1, "sine", 0.11);
    checkGoal(nm);
  };
  const restart = () => {
    addLog(t("リセット"), money);
    setMoney(500); setDay(1); setStock([0, 0, 0, 0]); setPrice([100, 160, 380, 60]); setSlog(""); setComment(""); setHistory([]); goalRef.current = false;
  };
  const goalPct = Math.min(100, Math.floor((money / GOAL) * 100));
  const rank = rankOf(-(day - 1), -5, -10, -20);
  return (
    <div className={ROOT}>
      <Head id="tycoonmini" icon="🏪" title={t("お店タイクーン")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("仕入れて、値段を決めて、営業ボタンで1日を回す。資金")} {GOAL} {t("円が目標。値段が高すぎると売れない。")}</p>
      <div className="flex flex-wrap gap-2">
        <Kpi k="💰" v={`${money} ${t("円")}`} />
        <Kpi k={t("日数")} v={`${day} ${t("日目")}`} />
        <Kpi k={t("目標")} v={`💰${GOAL}`} />
        <Kpi k={t("進捗")} v={`${goalPct}%`} />
      </div>
      <div>
        <div className="h-2.5 w-full max-w-md overflow-hidden rounded bg-slate-200 dark:bg-slate-800">
          <div className="h-full bg-amber-500 transition-all" style={{ width: `${goalPct}%` }} />
        </div>
      </div>
      {money >= GOAL && (
        <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
          {<I18nText jp={"目標達成！名店長！"} />}（{day - 1}{t("日で達成")}・{t("ランク")} {rank}）
        </div>
      )}
      <div className={SECT}>{t("価格プリセット（全商品）")}</div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN2} onClick={() => applyPreset(1.5)}>{t("安い")}（{t("原価")}×1.5）</button>
        <button className={BTN2} onClick={() => applyPreset(2)}>{t("標準")}（{t("原価")}×2）</button>
        <button className={BTN2} onClick={() => applyPreset(3)}>{t("強気")}（{t("原価")}×3）</button>
      </div>
      <div className="flex flex-col gap-2">
        {TY_PRODUCTS.map((p, i) => (
          <div key={i} className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{p.emoji} {p.name}</span>
              <span className="text-sm">{t("在庫")} <b>{stock[i]}</b>／{t("仕入")} <LucideGlyph name="coins" size={12} />{p.cost}／{t("価格")} <LucideGlyph name="coins" size={12} />{price[i]}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button className={BTN2} onClick={() => buy(i, 1)}>{t("仕入")} +1</button>
              <button className={BTN2} onClick={() => buy(i, 5)}>{t("仕入")} +5</button>
              <button className={BTN2} onClick={() => buy(i, 10)}>{t("仕入")} +10</button>
              <button className={BTN2} onClick={() => setPrice(price.map((v, j) => (j === i ? Math.max(10, v - 10) : v)))}>{t("価格")} -10</button>
              <button className={BTN2} onClick={() => setPrice(price.map((v, j) => (j === i ? v + 10 : v)))}>{t("価格")} +10</button>
            </div>
          </div>
        ))}
      </div>
      {slog && <p className="text-sm font-semibold text-amber-300">{slog}</p>}
      {comment && <p className="text-sm text-sky-300"><LucideGlyph name="speech" size={14} /> {t("客の声")}：{comment}</p>}
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={openShop}>{t("営業する（次の日へ）")}</button>
        <button className={BTN2} onClick={clearance}>{t("在庫一掃セール")}</button>
        <button className={BTN2} onClick={restart}>{t("最初から")}</button>
      </div>
      {history.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("日別売上の履歴")}</div>
          <div className="mt-1 flex flex-col gap-1">
            {[...history].reverse().map((h) => (
              <div key={h.day} className="flex justify-between text-sm text-slate-600 dark:text-slate-300">
                <span>{h.day}{t("日目")}</span>
                <span><LucideGlyph name="coins" size={12} />{h.revenue}／{h.sold}{t("個販売")}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <StatsLine stats={stats} showBest={false} />
      <LogPanel appId="tycoonmini" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 19. クリッカー ---------------- */
type IcState = {
  count: number; perClick: number; auto: number; clickCost: number; autoCost: number;
  mult?: number; prestige?: number; totalClicks?: number; totalEarned?: number;
};
const IC_MILESTONES = [100, 1000, 10000, 100000, 1000000];
function fmtIc(n: number): string {
  const v = Math.floor(n);
  if (v < 1000) return String(v);
  const trim = (x: number) => String(Math.round(x * 10) / 10);
  if (v < 1000000) return `${trim(v / 1000)}K`;
  if (v < 1000000000) return `${trim(v / 1000000)}M`;
  return `${trim(v / 1000000000)}B`;
}
export function IdleclickApp() {
  const [st, setSt] = useLocal<IcState>("webos.idleclick.v1", { count: 0, perClick: 1, auto: 0, clickCost: 50, autoCost: 100 });
  const [auto5Cost, setAuto5Cost] = useLocal<number>("webos.newgame2.idleclick.auto5cost.v1", 500);
  const [crit, setCrit] = useState(false);
  const { stats, recordScore } = useGameStats("idleclick");
  const fx = useFx();
  const { log, addLog, clearLog } = useGameLog("idleclick");
  const mult = st.mult ?? 1;
  const prestige = st.prestige ?? 0;
  const prestigeMul = 1 + prestige * 0.1;
  const totalClicks = st.totalClicks ?? 0;
  const totalEarned = st.totalEarned ?? 0;
  useEffect(() => {
    const id = setInterval(() => {
      setSt((p) => {
        if (p.auto <= 0) return p;
        const gain = p.auto * (1 + (p.prestige ?? 0) * 0.1);
        return { ...p, count: p.count + gain, totalEarned: (p.totalEarned ?? 0) + gain };
      });
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const click = () => {
    const isCrit = Math.random() < 0.1;
    const gain = st.perClick * mult * prestigeMul * (isCrit ? 5 : 1);
    setCrit(isCrit);
    setSt((p) => ({ ...p, count: p.count + gain, totalClicks: (p.totalClicks ?? 0) + 1, totalEarned: (p.totalEarned ?? 0) + gain }));
    fx(isCrit ? 1200 : 660, 0.03, "sine", isCrit ? 0.12 : 0.05);
  };
  const buyClick = () => {
    if (st.count < st.clickCost) return;
    const ns = { ...st, count: st.count - st.clickCost, perClick: st.perClick + 1, clickCost: Math.ceil(st.clickCost * 2.2) };
    setSt(ns);
    recordScore(Math.floor(ns.count + ns.perClick * 10));
    fx(880, 0.08, "sine", 0.1);
  };
  const buyAuto = () => {
    if (st.count < st.autoCost) return;
    const ns = { ...st, count: st.count - st.autoCost, auto: st.auto + 1, autoCost: Math.ceil(st.autoCost * 2.5) };
    setSt(ns);
    recordScore(Math.floor(ns.count + ns.auto * 50));
    fx(880, 0.08, "sine", 0.1);
  };
  const multCost = 1000 * mult * mult;
  const buyMult = () => {
    if (st.count < multCost) return;
    const ns = { ...st, count: st.count - multCost, mult: mult * 2 };
    setSt(ns);
    recordScore(Math.floor(ns.count + ns.perClick * 10));
    fx(1040, 0.1, "sine", 0.12);
  };
  const buyAuto5 = () => {
    if (st.count < auto5Cost) return;
    const ns = { ...st, count: st.count - auto5Cost, auto: st.auto + 5 };
    setSt(ns);
    setAuto5Cost(Math.ceil(auto5Cost * 2.5));
    recordScore(Math.floor(ns.count + ns.auto * 50));
    fx(1040, 0.1, "sine", 0.12);
  };
  const doPrestige = () => {
    if (totalEarned < 10000) return;
    addLog(t("転生"), prestige + 1);
    setSt({
      count: 0, perClick: 1, auto: 0, clickCost: 50, autoCost: 100,
      mult, prestige: prestige + 1, totalClicks, totalEarned,
    });
    setAuto5Cost(500);
    setCrit(false);
    fx(1174, 0.2, "sine", 0.13);
  };
  const resetAll = () => {
    addLog(t("リセット"), Math.floor(st.count));
    setSt({ count: 0, perClick: 1, auto: 0, clickCost: 50, autoCost: 100 });
    setAuto5Cost(500);
    setCrit(false);
  };
  const effClick = st.perClick * mult * prestigeMul;
  return (
    <div className={ROOT}>
      <Head id="idleclick" icon="👆" title={t("クリッカー")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("ボタンを押して数を増やし、アップグレードで自動化していく放置系ゲーム。10%の確率でクリティカル（×5）。総獲得10,000以上で転生すると永久ボーナスが付く。")}</p>
      <div className="text-center">
        <div className="text-4xl font-bold tabular-nums">{fmtIc(st.count)}</div>
        <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {t("クリック")} +{fmtIc(effClick)}／{t("自動")} +{fmtIc(st.auto * prestigeMul)}/{t("秒")}
          {mult > 1 && <>／{t("倍率")} ×{mult}</>}
          {prestige > 0 && <>／{t("転生ボーナス")} +{prestige * 10}%</>}
        </div>
        {crit && <div className="mt-1 text-sm font-bold text-amber-300">💥 {t("クリティカル！×5")}</div>}
      </div>
      <button onClick={click}
        className="mx-auto flex h-36 w-36 items-center justify-center rounded-full bg-sky-600 text-5xl shadow-lg ring-4 ring-sky-400/40 transition hover:bg-sky-500 active:scale-95">
        <LucideGlyph name="star" size={52} color="#fde047" />
      </button>
      <div className="flex flex-wrap gap-2">
        <Kpi k={t("総クリック数")} v={fmtIc(totalClicks)} />
        <Kpi k={t("総獲得数")} v={fmtIc(totalEarned)} />
        <Kpi k={t("転生")} v={`${prestige} ${t("回")}`} />
      </div>
      <div className={SECT}>{t("アップグレード")}</div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-2">
        <button className={BTN2 + " flex items-center justify-between"} onClick={buyClick} disabled={st.count < st.clickCost}>
          <span>👆 {t("クリック強化")}（+1/{t("回")}）</span>
          <span><LucideGlyph name="coins" size={12} />{fmtIc(st.clickCost)}{st.count < st.clickCost && <span className="text-xs text-slate-500 dark:text-slate-400">（{t("あと")} {fmtIc(st.clickCost - Math.floor(st.count))}）</span>}</span>
        </button>
        <button className={BTN2 + " flex items-center justify-between"} onClick={buyAuto} disabled={st.count < st.autoCost}>
          <span><LucideGlyph name="bot" size={14} /> {t("自動生産")}（+1/{t("秒")}）</span>
          <span><LucideGlyph name="coins" size={12} />{fmtIc(st.autoCost)}{st.count < st.autoCost && <span className="text-xs text-slate-500 dark:text-slate-400">（{t("あと")} {fmtIc(st.autoCost - Math.floor(st.count))}）</span>}</span>
        </button>
        <button className={BTN2 + " flex items-center justify-between"} onClick={buyMult} disabled={st.count < multCost}>
          <span><LucideGlyph name="x" size={13} /> {t("クリック倍率")} ×{mult} → ×{mult * 2}</span>
          <span><LucideGlyph name="coins" size={12} />{fmtIc(multCost)}</span>
        </button>
        <button className={BTN2 + " flex items-center justify-between"} onClick={buyAuto5} disabled={st.count < auto5Cost}>
          <span><LucideGlyph name="bot" size={14} /> {t("自動生産・上位")}（+5/{t("秒")}）</span>
          <span><LucideGlyph name="coins" size={12} />{fmtIc(auto5Cost)}</span>
        </button>
      </div>
      <div className={SECT}>{t("実績（総獲得）")}</div>
      <div className="flex flex-wrap gap-1.5">
        {IC_MILESTONES.map((m) => (
          <span key={m} className={`rounded px-2 py-1 text-sm ${totalEarned >= m ? "bg-amber-600 text-white" : "bg-slate-100 text-slate-500 dark:bg-slate-800"}`}>
            {totalEarned >= m ? "🏆" : "🔒"} {fmtIc(m)}
          </span>
        ))}
      </div>
      <div className={SECT}>{t("転生（プレステージ）")}</div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-600 dark:text-slate-300">{t("総獲得10,000以上で転生でき、永久ボーナス+10%/回が付く（倍率と記録は保持）")}</span>
        <button className={BTN2} onClick={doPrestige} disabled={totalEarned < 10000}>{t("転生する")}</button>
      </div>
      <StatsLine stats={stats} bestLabel={t("到達スコア")} />
      <div className="text-center">
        <button className={BTN2} onClick={resetAll}>{t("リセット")}</button>
      </div>
      <LogPanel appId="idleclick" log={log} clearLog={clearLog} />
    </div>
  );
}

/* ---------------- 20. ペット育成 ---------------- */
type PetState = { hunger: number; happy: number; clean: number; growth: number };
type PtMeta = {
  name: string;
  snackDate: string;
  snackCount: number;
  stageLog: { stage: string; at: number }[];
  sleeping: boolean;
  generation: number;
  care: { feed: number; play: number; clean: number };
};
const PT_META_INIT: PtMeta = {
  name: "", snackDate: "", snackCount: 0, stageLog: [], sleeping: false, generation: 1,
  care: { feed: 0, play: 0, clean: 0 },
};
const PT_STAGES = [
  { min: 0, emoji: "🥚", name: "たまご" },
  { min: 20, emoji: "🐣", name: "赤ちゃん" },
  { min: 60, emoji: "🐤", name: "子ども" },
  { min: 120, emoji: "🦅", name: "大人" },
];
export function PetgameApp() {
  const [pet, setPet] = useLocal<PetState>("webos.petgame.v1", { hunger: 70, happy: 70, clean: 70, growth: 0 });
  const [meta, setMeta] = useLocal<PtMeta>("webos.newgame2.petgame.meta.v1", PT_META_INIT);
  const [nameInput, setNameInput] = useState(meta.name ?? "");
  const [msg, setMsg] = useState("");
  const { stats, recordScore } = useGameStats("petgame");
  const fx = useFx();
  const { log, addLog, clearLog } = useGameLog("petgame");
  const adultRef = useRef(false);
  const metaRef = useRef(meta);
  metaRef.current = meta;
  const care = meta.care ?? { feed: 0, play: 0, clean: 0 };
  const stageLog = meta.stageLog ?? [];
  const sleeping = meta.sleeping ?? false;
  const generation = meta.generation ?? 1;
  const stage = [...PT_STAGES].reverse().find((s) => pet.growth >= s.min) ?? PT_STAGES[0];
  useEffect(() => {
    const id = setInterval(() => {
      if (metaRef.current.sleeping) return;
      setPet((p) => ({
        hunger: Math.max(0, p.hunger - 1),
        happy: Math.max(0, p.happy - 1),
        clean: Math.max(0, p.clean - 1),
        growth: p.growth,
      }));
    }, 10000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (pet.growth >= 120 && !adultRef.current) {
      adultRef.current = true;
      recordScore(pet.growth);
      addLog(t("大人に成長"), pet.growth);
      fx(880, 0.15, "sine", 0.13);
      fx(1174, 0.2, "sine", 0.13, 0.15);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pet.growth]);
  useEffect(() => {
    setMeta((m) => {
      const sl = m.stageLog ?? [];
      if (sl.some((s) => s.stage === stage.name)) return m;
      return { ...m, stageLog: [...sl, { stage: stage.name, at: Date.now() }] };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage.name]);
  const bumpCare = (k: "feed" | "play" | "clean") =>
    setMeta((m) => {
      const c = { feed: m.care?.feed ?? 0, play: m.care?.play ?? 0, clean: m.care?.clean ?? 0 };
      c[k] += 1;
      return { ...m, care: c };
    });
  const act = (kind: "feed" | "play" | "clean") => {
    if (sleeping) return;
    if (kind === "feed") {
      setPet((p) => ({ ...p, hunger: Math.min(100, p.hunger + 25), growth: p.growth + 2 }));
      setMsg(t("🍚 おいしそうに食べた！"));
      fx(700, 0.08, "sine", 0.1);
    } else if (kind === "play") {
      setPet((p) => ({ ...p, happy: Math.min(100, p.happy + 25), hunger: Math.max(0, p.hunger - 5), growth: p.growth + 3 }));
      setMsg(t("🎾 楽しそうに遊んだ！"));
      fx(880, 0.08, "sine", 0.1);
    } else {
      setPet((p) => ({ ...p, clean: Math.min(100, p.clean + 30), growth: p.growth + 1 }));
      setMsg(t("🛁 さっぱりきれいになった！"));
      fx(760, 0.08, "sine", 0.1);
    }
    bumpCare(kind);
  };
  const playKind = (kind: "jump" | "walk") => {
    if (sleeping) return;
    if (kind === "jump") {
      setPet((p) => ({ ...p, happy: Math.min(100, p.happy + 30), hunger: Math.max(0, p.hunger - 10), growth: p.growth + 4 }));
      setMsg(t("🪢 なわとびで元気いっぱい！"));
    } else {
      setPet((p) => ({ ...p, happy: Math.min(100, p.happy + 20), clean: Math.max(0, p.clean - 5), growth: p.growth + 3 }));
      setMsg(t("おさんぽ楽しかった！"));
    }
    bumpCare("play");
    fx(880, 0.08, "sine", 0.1);
  };
  const todayStr = dstr(new Date());
  const snackUsed = meta.snackDate === todayStr ? (meta.snackCount ?? 0) : 0;
  const snack = () => {
    if (sleeping) return;
    if (snackUsed >= 3) { setMsg(t("おやつは1日3回まで")); return; }
    setPet((p) => ({
      ...p,
      hunger: Math.min(100, p.hunger + 10),
      happy: Math.min(100, p.happy + 15),
      growth: p.growth + 1,
    }));
    setMeta((m) => ({ ...m, snackDate: todayStr, snackCount: snackUsed + 1 }));
    setMsg(t("🍪 おやつを喜んで食べた！"));
    fx(980, 0.08, "sine", 0.11);
  };
  const saveName = () => {
    setMeta((m) => ({ ...m, name: nameInput.trim() }));
    setMsg(t("名前を保存した！"));
    fx(760, 0.07, "sine", 0.1);
  };
  const nextGeneration = () => {
    addLog(t("世代交代"), generation + 1);
    setPet({ hunger: 70, happy: 70, clean: 70, growth: 0 });
    adultRef.current = false;
    setMeta((m) => ({ ...m, generation: (m.generation ?? 1) + 1, stageLog: [], sleeping: false, snackDate: "", snackCount: 0 }));
    setMsg(t("新しい卵を迎えた！"));
    fx(880, 0.12, "sine", 0.12);
  };
  const bar = (label: string, v: number, color: string) => (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-20">{label}</span>
      <div className="h-3 flex-1 overflow-hidden rounded bg-slate-200 dark:bg-slate-800">
        <div className="h-full transition-all" style={{ width: `${v}%`, backgroundColor: color }} />
      </div>
      <span className="w-8 text-right tabular-nums">{Math.round(v)}</span>
    </div>
  );
  const mood = Math.min(pet.hunger, pet.happy, pet.clean) < 25
    ? t("お世話を待っているみたい…")
    : t("ごきげんだね！");
  const healthAvg = Math.round((pet.hunger + pet.happy + pet.clean) / 3);
  const healthAdvice = sleeping
    ? t("おやすみ中。ゆっくり休ませてあげよう")
    : healthAvg >= 70
      ? t("とても元気！この調子でお世話しよう")
      : pet.hunger <= pet.happy && pet.hunger <= pet.clean
        ? t("おなかがすいているみたい。ごはんをあげよう")
        : pet.happy <= pet.clean
          ? t("遊び足りないみたい。遊んであげよう")
          : t("体が汚れているみたい。掃除してあげよう");
  return (
    <div className={ROOT}>
      <Head id="petgame" icon="paw-print" title={t("ペット育成")} right={<SoundBtn />} />
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("ごはん・遊び・掃除でお世話すると成長する。時間とともにステータスは減っていくよ。おやすみ中はステータスも成長も止まる。")}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("ペットの名前")}
          <input className={IN} value={nameInput} maxLength={12} placeholder={t("名前を入力")}
            onChange={(e) => setNameInput(e.target.value)} />
        </label>
        <button className={BTN2} onClick={saveName}>{t("名前を保存")}</button>
      </div>
      <div className="flex flex-col items-center gap-1 py-2">
        <div className="text-7xl">{sleeping ? "💤" : stage.emoji}</div>
        <div className="text-sm">
          {meta.name ? <b>{meta.name}</b> : <b>{t("ペット")}</b>}（{t("第")}{generation}{t("世代")}）・{t("成長段階")}: <b>{stage.name}</b>（{t("成長")} {pet.growth}）
        </div>
        <div className="text-sm text-slate-500 dark:text-slate-400">{sleeping ? t("おやすみ中…") : mood}</div>
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-2">
        {bar(t("おなか"), pet.hunger, "#f59e0b")}
        {bar(t("ごきげん"), pet.happy, "#ec4899")}
        {bar(t("きれいさ"), pet.clean, "#38bdf8")}
      </div>
      <div className={CARD}>
        <div className={SECT}><LucideGlyph name="stethoscope" size={14} /> {t("健康チェック")}</div>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          {t("平均ステータス")} <b>{healthAvg}</b>／100：{healthAdvice}
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {t("お世話の回数")}：🍚 {care.feed}／🎾 {care.play}／🛁 {care.clean}／🍪 {t("おやつ今日")} {snackUsed} / 3
        </p>
      </div>
      {msg && <p className="text-center text-sm font-semibold text-amber-300">{msg}</p>}
      <div className="flex flex-wrap justify-center gap-2">
        <button className={BTN} onClick={() => act("feed")} disabled={sleeping}>🍚 {t("ごはん")}</button>
        <button className={BTN} onClick={() => act("play")} disabled={sleeping}>🎾 {t("ボール遊び")}</button>
        <button className={BTN} onClick={() => playKind("jump")} disabled={sleeping}>🪢 {t("なわとび")}</button>
        <button className={BTN} onClick={() => playKind("walk")} disabled={sleeping}>🚶 {t("おさんぽ")}</button>
        <button className={BTN} onClick={() => act("clean")} disabled={sleeping}>🛁 {t("掃除")}</button>
        <button className={BTN2} onClick={snack} disabled={sleeping || snackUsed >= 3}>🍪 {t("おやつ")}（{snackUsed}/3）</button>
        {sleeping ? (
          <button className={BTN} onClick={() => setMeta((m) => ({ ...m, sleeping: false }))}><LucideGlyph name="sun" size={14} /> {t("起こす")}</button>
        ) : (
          <button className={BTN2} onClick={() => setMeta((m) => ({ ...m, sleeping: true }))}><LucideGlyph name="moon" size={14} /> {t("おやすみ")}</button>
        )}
      </div>
      {pet.growth >= 120 && (
        <div className="flex flex-col items-center gap-2">
          <div className="w-full rounded bg-emerald-900/60 px-3 py-2 text-center text-sm font-semibold text-emerald-200">{<I18nText jp={"大人に成長した！おめでとう！"} />}</div>
          <button className={BTN} onClick={nextGeneration}>🥚 {t("新しい卵を迎える（世代交代）")}</button>
        </div>
      )}
      {stageLog.length > 0 && (
        <div className={CARD}>
          <div className={SECT}><LucideGlyph name="book-open" size={14} /> {t("成長記録")}</div>
          <div className="mt-1 flex flex-col gap-1">
            {stageLog.map((s, i) => (
              <div key={i} className="flex justify-between text-sm text-slate-600 dark:text-slate-300">
                <span>{s.stage}</span>
                <span className="text-slate-500">{dtsShort(s.at)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <StatsLine stats={stats} bestLabel={t("成長記録")} />
      <div className="text-center">
        <button className={BTN2} onClick={() => { setPet({ hunger: 70, happy: 70, clean: 70, growth: 0 }); adultRef.current = false; }}>{t("新しいペット")}</button>
      </div>
      <LogPanel appId="petgame" log={log} clearLog={clearLog} />
    </div>
  );
}
