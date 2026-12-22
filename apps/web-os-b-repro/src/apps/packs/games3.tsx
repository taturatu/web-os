import { useEffect, useRef, useState } from "react";
import { BTN, BTN2, H, IN, ROOT, beep, useLocal } from "./shared";

/* ---------------- 15パズル ---------------- */
function spSolvedBoard(): number[] {
  return [...Array(15).keys()].map((i) => i + 1).concat(0);
}
function spIsSolved(b: number[]): boolean {
  return b.every((v, i) => v === (i + 1) % 16);
}
function spShuffle(): number[] {
  const b = spSolvedBoard();
  let blank = 15;
  let prev = -1;
  for (let i = 0; i < 120; i++) {
    const r = Math.floor(blank / 4);
    const c = blank % 4;
    const opts: number[] = [];
    if (r > 0 && blank - 4 !== prev) opts.push(blank - 4);
    if (r < 3 && blank + 4 !== prev) opts.push(blank + 4);
    if (c > 0 && blank - 1 !== prev) opts.push(blank - 1);
    if (c < 3 && blank + 1 !== prev) opts.push(blank + 1);
    const pick = opts[Math.floor(Math.random() * opts.length)];
    b[blank] = b[pick];
    b[pick] = 0;
    prev = blank;
    blank = pick;
  }
  if (spIsSolved(b)) {
    // 偶然完成形に戻っていたら1手だけ崩す
    const r = Math.floor(blank / 4);
    const nb = r > 0 ? blank - 4 : blank + 4;
    b[blank] = b[nb];
    b[nb] = 0;
  }
  return b;
}
export function SlidePuzzleApp() {
  const [board, setBoard] = useState<number[]>(() => spShuffle());
  const [moves, setMoves] = useState(0);
  const [best, setBest] = useLocal<number | null>("slidepuzzle-best", null);
  const solved = spIsSolved(board) && moves > 0;
  const click = (idx: number) => {
    if (solved || board[idx] === 0) return;
    const blank = board.indexOf(0);
    const r1 = Math.floor(idx / 4), c1 = idx % 4;
    const r2 = Math.floor(blank / 4), c2 = blank % 4;
    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return;
    const b = [...board];
    b[blank] = b[idx];
    b[idx] = 0;
    const nm = moves + 1;
    setBoard(b);
    setMoves(nm);
    beep(520, 0.05, "sine", 0.08);
    if (spIsSolved(b)) {
      beep(880, 0.15, "sine", 0.15);
      beep(1174, 0.2, "sine", 0.15, 0.15);
      if (best === null || nm < best) setBest(nm);
    }
  };
  const restart = () => {
    setBoard(spShuffle());
    setMoves(0);
  };
  return (
    <div className={ROOT}>
      <div className={H}>🧩 15パズル</div>
      <p className="text-sm text-slate-300">
        空白の隣のタイルをタップしてスライドさせ、1〜15の順に並べよう。
      </p>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>手数: <b>{moves}</b></span>
        <span>ベスト: <b>{best === null ? "―" : `${best}手`}</b></span>
        <button className={BTN} onClick={restart}>シャッフル</button>
      </div>
      {solved && (
        <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
          🎉 完成！ {moves}手でクリア！
        </div>
      )}
      <div className="mx-auto grid w-full max-w-[340px] grid-cols-4 gap-1.5">
        {board.map((v, i) =>
          v === 0 ? (
            <div key={i} className="aspect-square rounded bg-slate-800" />
          ) : (
            <button
              key={i}
              onClick={() => click(i)}
              className="aspect-square rounded bg-sky-700 text-lg font-bold text-white transition hover:bg-sky-600 active:bg-sky-500"
            >
              {v}
            </button>
          ),
        )}
      </div>
    </div>
  );
}

/* ---------------- フラッドフィル ---------------- */
const FL_N = 12;
const FL_COLORS = ["#ef4444", "#3b82f6", "#22c55e", "#eab308", "#a855f7"];
const FL_NAMES = ["赤", "青", "緑", "黄", "紫"];
const FL_LIMIT = 25;
function flNewBoard(): number[] {
  return Array.from({ length: FL_N * FL_N }, () => Math.floor(Math.random() * FL_COLORS.length));
}
function flRegion(board: number[]): Set<number> {
  const target = board[0];
  const seen = new Set<number>([0]);
  const stack = [0];
  while (stack.length) {
    const i = stack.pop() as number;
    const r = Math.floor(i / FL_N), c = i % FL_N;
    const ns: number[] = [];
    if (r > 0) ns.push(i - FL_N);
    if (r < FL_N - 1) ns.push(i + FL_N);
    if (c > 0) ns.push(i - 1);
    if (c < FL_N - 1) ns.push(i + 1);
    for (const n of ns) {
      if (!seen.has(n) && board[n] === target) {
        seen.add(n);
        stack.push(n);
      }
    }
  }
  return seen;
}
export function FloodApp() {
  const [board, setBoard] = useState<number[]>(() => flNewBoard());
  const [left, setLeft] = useState(FL_LIMIT);
  const won = board.every((v) => v === board[0]);
  const over = !won && left <= 0;
  const pick = (color: number) => {
    if (won || over || board[0] === color) return;
    const region = flRegion(board);
    const b = board.map((v, i) => (region.has(i) ? color : v));
    setBoard(b);
    setLeft(left - 1);
    beep(440 + color * 60, 0.06, "sine", 0.1);
    if (b.every((v) => v === b[0])) {
      beep(880, 0.15, "sine", 0.15);
      beep(1174, 0.2, "sine", 0.15, 0.15);
    }
  };
  const restart = () => {
    setBoard(flNewBoard());
    setLeft(FL_LIMIT);
  };
  return (
    <div className={ROOT}>
      <div className={H}>🌊 フラッドフィル</div>
      <p className="text-sm text-slate-300">
        左上の領域の色を変えて広げていき、{FL_LIMIT}手以内に全面を一色にしよう。
      </p>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>残り手数: <b className={left <= 5 && !won ? "text-red-400" : ""}>{left}</b></span>
        <button className={BTN} onClick={restart}>新規盤面</button>
      </div>
      {won && (
        <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
          🎉 クリア！ {FL_LIMIT - left}手で全面一色にした！
        </div>
      )}
      {over && (
        <div className="rounded bg-red-900/60 px-3 py-2 text-sm font-semibold text-red-200">
          手数切れ…ゲームオーバー。「新規盤面」でもう一度！
        </div>
      )}
      <div className="w-full max-w-full overflow-x-auto">
        <div
          className="grid gap-0.5"
          style={{ gridTemplateColumns: `repeat(${FL_N}, minmax(0,1fr))`, width: "min(100%, 360px)" }}
        >
          {board.map((v, i) => (
            <div key={i} className="aspect-square rounded-sm" style={{ backgroundColor: FL_COLORS[v] }} />
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {FL_COLORS.map((c, i) => (
          <button
            key={i}
            onClick={() => pick(i)}
            disabled={won || over}
            className="h-11 w-11 rounded-full ring-2 ring-white/20 transition hover:scale-110 disabled:opacity-40"
            style={{ backgroundColor: c }}
            aria-label={FL_NAMES[i]}
          />
        ))}
      </div>
    </div>
  );
}

/* ---------------- ペグソリティア ---------------- */
function pegValid(r: number, c: number): boolean {
  return (r >= 2 && r <= 4) || (c >= 2 && c <= 4);
}
function pegInit(): number[] {
  // -1: 無効マス / 0: 空き / 1: ペグ
  const b: number[] = [];
  for (let r = 0; r < 7; r++)
    for (let c = 0; c < 7; c++) b.push(pegValid(r, c) ? 1 : -1);
  b[3 * 7 + 3] = 0;
  return b;
}
function pegHasMove(b: number[]): boolean {
  for (let r = 0; r < 7; r++)
    for (let c = 0; c < 7; c++) {
      if (b[r * 7 + c] !== 1) continue;
      for (const [dr, dc] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr > 6 || cc < 0 || cc > 6) continue;
        if (b[rr * 7 + cc] === 0 && b[(r + dr / 2) * 7 + (c + dc / 2)] === 1) return true;
      }
    }
  return false;
}
export function PegSolitaireApp() {
  const [board, setBoard] = useState<number[]>(() => pegInit());
  const [sel, setSel] = useState<number | null>(null);
  const pegs = board.filter((v) => v === 1).length;
  const stuck = !pegHasMove(board);
  const dests = new Set<number>();
  if (sel !== null) {
    const r = Math.floor(sel / 7), c = sel % 7;
    for (const [dr, dc] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || rr > 6 || cc < 0 || cc > 6) continue;
      if (board[rr * 7 + cc] === 0 && board[(r + dr / 2) * 7 + (c + dc / 2)] === 1) dests.add(rr * 7 + cc);
    }
  }
  const verdict =
    pegs === 1 && board[3 * 7 + 3] === 1
      ? "🏆 完璧！中央に1つだけ残した！"
      : pegs === 1
        ? "🏆 すごい！1つだけ残した！"
        : pegs <= 3
          ? "✨ お見事！あと少しで完璧。"
          : pegs <= 6
            ? "👍 なかなか良い結果。"
            : "これ以上動けない…もう一度挑戦しよう。";
  const click = (idx: number) => {
    if (stuck) return;
    const v = board[idx];
    if (v === 1) {
      setSel(idx === sel ? null : idx);
      beep(600, 0.04, "sine", 0.06);
      return;
    }
    if (v === 0 && sel !== null && dests.has(idx)) {
      const r = Math.floor(sel / 7), c = sel % 7;
      const rr = Math.floor(idx / 7), cc = idx % 7;
      const mid = ((r + rr) / 2) * 7 + (c + cc) / 2;
      const b = [...board];
      b[sel] = 0;
      b[mid] = 0;
      b[idx] = 1;
      setBoard(b);
      setSel(null);
      beep(740, 0.07, "sine", 0.1);
      if (!pegHasMove(b)) {
        const left = b.filter((x) => x === 1).length;
        beep(left <= 3 ? 980 : 330, 0.2, "sine", 0.14, 0.05);
      }
    }
  };
  const reset = () => {
    setBoard(pegInit());
    setSel(null);
  };
  return (
    <div className={ROOT}>
      <div className={H}>♟️ ペグソリティア</div>
      <p className="text-sm text-slate-300">
        ペグをタップ→隣のペグを飛び越えた先の空きマスをタップで移動。飛び越えたペグは消える。最後の1つを目指そう。
      </p>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>残りペグ: <b>{pegs}</b></span>
        <button className={BTN} onClick={reset}>リセット</button>
      </div>
      {stuck && (
        <div className="rounded bg-slate-800 px-3 py-2 text-sm font-semibold text-amber-200">
          {verdict}（残り{pegs}個）
        </div>
      )}
      <div className="w-full max-w-full overflow-x-auto">
        <div className="mx-auto grid w-full max-w-[340px] grid-cols-7 gap-1">
          {board.map((v, i) => {
            if (v === -1) return <div key={i} className="aspect-square" />;
            const isSel = sel === i;
            const isDest = dests.has(i);
            return (
              <button
                key={i}
                onClick={() => click(i)}
                className={`flex aspect-square items-center justify-center rounded-full text-xl transition ${
                  isDest
                    ? "bg-emerald-700/70 ring-2 ring-emerald-300"
                    : isSel
                      ? "bg-amber-600/60 ring-2 ring-amber-300"
                      : "bg-slate-800 hover:bg-slate-700"
                }`}
              >
                {v === 1 ? "🔴" : <span className="block h-2 w-2 rounded-full bg-slate-600" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ---------------- 色合わせ ---------------- */
type RGB = { r: number; g: number; b: number };
function cmRandom(): RGB {
  return {
    r: Math.floor(Math.random() * 256),
    g: Math.floor(Math.random() * 256),
    b: Math.floor(Math.random() * 256),
  };
}
function cmCloseness(a: RGB, b: RGB): number {
  const d = Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
  return Math.max(0, Math.round(100 - (d / 441.7) * 100));
}
export function ColorMatchApp() {
  const [target, setTarget] = useState<RGB>(() => cmRandom());
  const [mine, setMine] = useState<RGB>({ r: 128, g: 128, b: 128 });
  const [round, setRound] = useState(1);
  const [scores, setScores] = useState<number[]>([]);
  const [best, setBest] = useLocal<number | null>("colormatch-best", null);
  const finished = scores.length >= 3;
  const total = scores.reduce((s, v) => s + v, 0);
  const live = cmCloseness(target, mine);
  const decide = () => {
    if (finished) return;
    const s = live;
    const ns = [...scores, s];
    setScores(ns);
    beep(s >= 90 ? 980 : s >= 70 ? 740 : 440, 0.12, "sine", 0.12);
    if (ns.length >= 3) {
      const t = ns.reduce((a, v) => a + v, 0);
      if (best === null || t > best) setBest(t);
    } else {
      setRound(round + 1);
      setTarget(cmRandom());
      setMine({ r: 128, g: 128, b: 128 });
    }
  };
  const restart = () => {
    setScores([]);
    setRound(1);
    setTarget(cmRandom());
    setMine({ r: 128, g: 128, b: 128 });
  };
  const slider = (key: keyof RGB, label: string, color: string) => (
    <label className="flex items-center gap-2 text-sm">
      <span className="w-14 font-semibold" style={{ color }}>{label}</span>
      <input
        type="range"
        min={0}
        max={255}
        value={mine[key]}
        disabled={finished}
        onChange={(e) => setMine({ ...mine, [key]: Number(e.target.value) })}
        className="w-full max-w-xs flex-1 accent-sky-500"
      />
      <span className="w-8 text-right tabular-nums">{mine[key]}</span>
    </label>
  );
  return (
    <div className={ROOT}>
      <div className={H}>🎨 色合わせ</div>
      <p className="text-sm text-slate-300">
        お題の色に近づけて「決定」。3ラウンドの合計スコア（最大300）で競う。
      </p>
      <div className="text-sm">
        ラウンド <b>{Math.min(round, 3)} / 3</b>
        {scores.length > 0 && <span>　これまで: {scores.join("点・")}点</span>}
        <span>　ベスト: <b>{best === null ? "―" : `${best}点`}</b></span>
      </div>
      <div className="flex flex-wrap gap-4">
        <div className="flex flex-col items-center gap-1">
          <div
            className="h-28 w-28 rounded-lg ring-1 ring-white/20"
            style={{ backgroundColor: `rgb(${target.r},${target.g},${target.b})` }}
          />
          <span className="text-xs text-slate-400">お題</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <div
            className="h-28 w-28 rounded-lg ring-1 ring-white/20"
            style={{ backgroundColor: `rgb(${mine.r},${mine.g},${mine.b})` }}
          />
          <span className="text-xs text-slate-400">あなたの色</span>
        </div>
        <div className="flex items-center text-lg">
          近さ: <b className="ml-1">{finished ? scores[scores.length - 1] : live}%</b>
        </div>
      </div>
      <div className="flex max-w-md flex-col gap-2">
        {slider("r", "R 赤", "#f87171")}
        {slider("g", "G 緑", "#4ade80")}
        {slider("b", "B 青", "#60a5fa")}
      </div>
      {finished ? (
        <div className="flex flex-col items-start gap-2">
          <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
            🏁 結果: 合計 {total}点（{scores.join(" + ")}）
            {total >= 270 ? "　神の目！" : total >= 210 ? "　なかなかの色彩感覚！" : "　次はもっと近づけよう。"}
          </div>
          <button className={BTN} onClick={restart}>もう一度</button>
        </div>
      ) : (
        <div>
          <button className={BTN} onClick={decide}>決定</button>
        </div>
      )}
    </div>
  );
}

/* ---------------- 反射神経テスト ---------------- */
type RxPhase = "idle" | "waiting" | "ready" | "foul" | "done";
export function ReactionApp() {
  const [phase, setPhase] = useState<RxPhase>("idle");
  const [results, setResults] = useState<number[]>([]);
  const [last, setLast] = useState<number | null>(null);
  const [best, setBest] = useLocal<number | null>("reaction-best", null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startRef = useRef(0);
  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );
  const beginRound = () => {
    setPhase("waiting");
    setLast(null);
    timerRef.current = setTimeout(
      () => {
        startRef.current = performance.now();
        setPhase("ready");
      },
      1000 + Math.random() * 3000,
    );
  };
  const startAll = () => {
    setResults([]);
    beginRound();
  };
  const tap = () => {
    if (phase === "idle" && results.length > 0 && results.length < 5) {
      beginRound();
      return;
    }
    if (phase === "waiting") {
      if (timerRef.current) clearTimeout(timerRef.current);
      setPhase("foul");
      beep(220, 0.2, "sawtooth", 0.12);
      return;
    }
    if (phase === "ready") {
      const ms = Math.round(performance.now() - startRef.current);
      const nr = [...results, ms];
      setResults(nr);
      setLast(ms);
      beep(880, 0.1, "sine", 0.12);
      if (nr.length >= 5) {
        const avg = Math.round(nr.reduce((s, v) => s + v, 0) / nr.length);
        if (best === null || avg < best) setBest(avg);
        setPhase("done");
      } else {
        setPhase("idle");
      }
    }
  };
  const avg = results.length ? Math.round(results.reduce((s, v) => s + v, 0) / results.length) : null;
  return (
    <div className={ROOT}>
      <div className={H}>⚡ 反射神経テスト</div>
      <p className="text-sm text-slate-300">
        「計測開始」→赤い画面で待機→緑になったら即タップ。5回の平均で競う。
      </p>
      <div className="text-sm">
        計測: <b>{results.length} / 5</b>回
        {avg !== null && <span>　現在の平均: <b>{avg}ms</b></span>}
        <span>　ベスト平均: <b>{best === null ? "―" : `${best}ms`}</b></span>
      </div>
      <button
        onClick={tap}
        className={`flex h-56 w-full max-w-md items-center justify-center rounded-xl px-4 text-center text-lg font-bold text-white transition ${
          phase === "waiting"
            ? "bg-red-600"
            : phase === "ready"
              ? "bg-green-500"
              : phase === "foul"
                ? "bg-amber-600"
                : "bg-slate-700"
        }`}
      >
        {phase === "idle" && (results.length === 0 ? "下のボタンで開始" : `前回 ${last}ms ― タップで次の計測へ`)}
        {phase === "waiting" && "待て…（緑になるまで触らない）"}
        {phase === "ready" && "今だ！タップ！"}
        {phase === "foul" && "フライング！タップでこの回をやり直し"}
        {phase === "done" && `🏁 平均 ${avg}ms（${results.join(" / ")}）`}
      </button>
      <div className="flex gap-2">
        {phase === "idle" && results.length > 0 && results.length < 5 && (
          <button className={BTN} onClick={beginRound}>次の計測</button>
        )}
        {(phase === "idle" && results.length === 0) || phase === "done" ? (
          <button className={BTN} onClick={startAll}>{phase === "done" ? "もう一度" : "計測開始"}</button>
        ) : null}
        {phase === "foul" && (
          <button className={BTN} onClick={beginRound}>やり直す</button>
        )}
        {(phase === "waiting" || phase === "ready") && (
          <button
            className={BTN2}
            onClick={() => {
              if (timerRef.current) clearTimeout(timerRef.current);
              setPhase("idle");
            }}
          >
            中止
          </button>
        )}
      </div>
      {phase === "idle" && results.length > 0 && results.length < 5 && last !== null && (
        <p className="text-sm text-emerald-300">反応時間: {last}ms</p>
      )}
    </div>
  );
}

/* ---------------- 的当て ---------------- */
type AimTarget = { x: number; y: number; size: number };
function aimNewTarget(): AimTarget {
  return {
    x: Math.random() * 82,
    y: Math.random() * 78,
    size: 34 + Math.floor(Math.random() * 30),
  };
}
export function AimApp() {
  const [playing, setPlaying] = useState(false);
  const [timeLeft, setTimeLeft] = useState(300); // 0.1秒単位 = 30秒
  const [score, setScore] = useState(0);
  const [target, setTarget] = useState<AimTarget>(() => aimNewTarget());
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const [best, setBest] = useLocal<number>("aim-best", 0);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setTimeLeft((t) => t - 1), 100);
    return () => clearInterval(id);
  }, [playing]);
  useEffect(() => {
    if (playing && timeLeft <= 0) {
      setPlaying(false);
      setFinalScore(score);
      if (score > best) setBest(score);
      beep(660, 0.2, "sine", 0.14);
    }
  }, [timeLeft, playing, score, best, setBest]);
  const start = () => {
    setScore(0);
    setTimeLeft(300);
    setFinalScore(null);
    setTarget(aimNewTarget());
    setPlaying(true);
  };
  const hit = () => {
    if (!playing) return;
    setScore((s) => s + 1);
    setTarget(aimNewTarget());
    beep(990, 0.05, "square", 0.08);
  };
  return (
    <div className={ROOT}>
      <div className={H}>🎯 的当て</div>
      <p className="text-sm text-slate-300">30秒間で的を何個タップできるか挑戦。</p>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>スコア: <b>{score}</b></span>
        <span>ベスト: <b>{best}</b></span>
        <span>残り: <b>{(Math.max(timeLeft, 0) / 10).toFixed(1)}秒</b></span>
        {!playing && (
          <button className={BTN} onClick={start}>{finalScore !== null ? "もう一度" : "スタート"}</button>
        )}
      </div>
      <div className="h-2 w-full max-w-xl overflow-hidden rounded bg-slate-800">
        <div
          className="h-full bg-sky-500 transition-all duration-100"
          style={{ width: `${(Math.max(timeLeft, 0) / 300) * 100}%` }}
        />
      </div>
      {finalScore !== null && !playing && (
        <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
          🏁 終了！ スコア {finalScore}個{finalScore >= best && finalScore > 0 ? "（ベスト更新！）" : ""}
        </div>
      )}
      <div className="relative h-72 w-full max-w-xl touch-none overflow-hidden rounded-xl bg-slate-800 ring-1 ring-slate-700">
        {playing ? (
          <button
            onClick={hit}
            aria-label="的"
            className="absolute rounded-full bg-red-500 shadow-lg ring-4 ring-red-300/70 transition-transform hover:scale-105"
            style={{
              left: `${target.x}%`,
              top: `${target.y}%`,
              width: target.size,
              height: target.size,
            }}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            {finalScore !== null ? "おつかれさま！もう一度遊ぶにはスタート" : "スタートを押すと的が現れる"}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- タワースタック ---------------- */
const ST_W = 300;
const ST_H = 22;
type StBlock = { x: number; w: number };
export function StackerApp() {
  const [blocks, setBlocks] = useState<StBlock[]>([]);
  const [pos, setPos] = useState(0);
  const [curW, setCurW] = useState(120);
  const [running, setRunning] = useState(false);
  const [over, setOver] = useState(false);
  const [best, setBest] = useLocal<number>("stacker-best", 0);
  const posRef = useRef(0);
  const dirRef = useRef(1);
  const speedRef = useRef(2.2);
  const widthRef = useRef(120);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      let p = posRef.current + dirRef.current * speedRef.current;
      const max = ST_W - widthRef.current;
      if (p >= max) {
        p = max;
        dirRef.current = -1;
      } else if (p <= 0) {
        p = 0;
        dirRef.current = 1;
      }
      posRef.current = p;
      setPos(p);
    }, 16);
    return () => clearInterval(id);
  }, [running]);
  const start = () => {
    setBlocks([]);
    setOver(false);
    widthRef.current = 120;
    setCurW(120);
    posRef.current = 0;
    setPos(0);
    dirRef.current = 1;
    speedRef.current = 2.2;
    setRunning(true);
  };
  const drop = () => {
    if (!running || over) return;
    const below: StBlock = blocks.length ? blocks[blocks.length - 1] : { x: 0, w: ST_W };
    const left = Math.max(posRef.current, below.x);
    const right = Math.min(posRef.current + widthRef.current, below.x + below.w);
    const w = right - left;
    if (w <= 0) {
      setRunning(false);
      setOver(true);
      if (blocks.length > best) setBest(blocks.length);
      beep(220, 0.25, "sawtooth", 0.12);
      return;
    }
    const nb = [...blocks, { x: left, w }];
    setBlocks(nb);
    widthRef.current = w;
    setCurW(w);
    posRef.current = 0;
    setPos(0);
    dirRef.current = 1;
    speedRef.current = Math.min(6, speedRef.current + 0.25);
    beep(500 + nb.length * 30, 0.06, "sine", 0.1);
  };
  const shift = Math.max(0, (blocks.length - 11) * ST_H);
  return (
    <div className={ROOT}>
      <div className={H}>🏗️ タワースタック</div>
      <p className="text-sm text-slate-300">
        左右に動くブロックをタイミングよく落とそう。下の段と重なった部分だけ残る。
      </p>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>段数: <b>{blocks.length}</b></span>
        <span>ベスト: <b>{best}段</b></span>
        {!running && (
          <button className={BTN} onClick={start}>{over || blocks.length ? "リスタート" : "スタート"}</button>
        )}
        {running && (
          <button className={BTN} onClick={drop}>落とす</button>
        )}
      </div>
      {over && (
        <div className="rounded bg-red-900/60 px-3 py-2 text-sm font-semibold text-red-200">
          💥 外れてしまった…結果: {blocks.length}段{blocks.length >= best && blocks.length > 0 ? "（ベストタイ！）" : ""}
        </div>
      )}
      {!running && !over && blocks.length === 0 && (
        <p className="text-sm text-slate-400">スタートを押すとブロックが動き出す。画面タップでも落とせる。</p>
      )}
      <div
        className="relative mx-auto w-full overflow-hidden rounded-xl bg-slate-800 ring-1 ring-slate-700"
        style={{ maxWidth: ST_W, height: 300 }}
        onClick={drop}
      >
        {/* 土台 */}
        <div className="absolute bottom-0 left-0 h-2 w-full bg-slate-600" />
        {blocks.map((b, i) => (
          <div
            key={i}
            className="absolute rounded-sm bg-sky-500 ring-1 ring-sky-300/60"
            style={{
              left: b.x,
              width: b.w,
              height: ST_H - 2,
              bottom: 8 + i * ST_H - shift,
            }}
          />
        ))}
        {running && (
          <div
            className="absolute rounded-sm bg-amber-400 ring-1 ring-amber-200"
            style={{
              left: pos,
              width: curW,
              height: ST_H - 2,
              bottom: 8 + blocks.length * ST_H - shift,
            }}
          />
        )}
      </div>
    </div>
  );
}

/* ---------------- まちがい探し ---------------- */
const OO_PAIRS: [string, string][] = [
  ["🍎", "🍏"],
  ["😀", "😁"],
  ["🍊", "🍋"],
  ["🌞", "🌝"],
  ["🐱", "😽"],
  ["🍇", "🫐"],
  ["⭐", "🌟"],
  ["🍓", "🍒"],
];
type OoRound = { base: string; odd: string; oddIdx: number };
function ooNewRound(): OoRound {
  const [base, odd] = OO_PAIRS[Math.floor(Math.random() * OO_PAIRS.length)];
  return { base, odd, oddIdx: Math.floor(Math.random() * 25) };
}
export function OddOneApp() {
  const [playing, setPlaying] = useState(false);
  const [timeLeft, setTimeLeft] = useState(600); // 0.1秒単位 = 60秒
  const [roundLeft, setRoundLeft] = useState(60); // 0.1秒単位
  const [solved, setSolved] = useState(0);
  const [round, setRound] = useState<OoRound>(() => ooNewRound());
  const [flash, setFlash] = useState("");
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const [best, setBest] = useLocal<number>("oddone-best", 0);
  const nextRound = (solvedCount: number) => {
    setRound(ooNewRound());
    setRoundLeft(Math.max(20, 60 - solvedCount * 3));
  };
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setTimeLeft((t) => t - 1);
      setRoundLeft((t) => t - 1);
    }, 100);
    return () => clearInterval(id);
  }, [playing]);
  useEffect(() => {
    if (playing && timeLeft <= 0) {
      setPlaying(false);
      setFinalScore(solved);
      if (solved > best) setBest(solved);
      beep(660, 0.2, "sine", 0.14);
    }
  }, [timeLeft, playing, solved, best, setBest]);
  useEffect(() => {
    if (playing && roundLeft <= 0) {
      setFlash("⏰ 時間切れ！ペナルティ -3秒");
      setTimeLeft((t) => t - 30);
      nextRound(solved);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundLeft, playing]);
  const start = () => {
    setSolved(0);
    setTimeLeft(600);
    setFinalScore(null);
    setFlash("");
    nextRound(0);
    setPlaying(true);
  };
  const tapCell = (idx: number) => {
    if (!playing) return;
    if (idx === round.oddIdx) {
      const ns = solved + 1;
      setSolved(ns);
      setFlash("⭕ 正解！");
      beep(920, 0.07, "sine", 0.11);
      nextRound(ns);
    } else {
      setFlash("❌ ミス！ペナルティ -3秒");
      setTimeLeft((t) => t - 30);
      beep(240, 0.15, "sawtooth", 0.1);
    }
  };
  return (
    <div className={ROOT}>
      <div className={H}>🔍 まちがい探し</div>
      <p className="text-sm text-slate-300">
        25個の中に1つだけ違う絵文字がある。60秒で何問解けるか挑戦。ミスや時間切れで -3秒。
      </p>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>解いた数: <b>{solved}</b></span>
        <span>ベスト: <b>{best}問</b></span>
        <span>残り: <b className={timeLeft <= 100 && playing ? "text-red-400" : ""}>{(Math.max(timeLeft, 0) / 10).toFixed(1)}秒</b></span>
        <span>この問題: {(Math.max(roundLeft, 0) / 10).toFixed(1)}秒</span>
        {!playing && (
          <button className={BTN} onClick={start}>{finalScore !== null ? "もう一度" : "スタート"}</button>
        )}
      </div>
      <div className="h-2 w-full max-w-md overflow-hidden rounded bg-slate-800">
        <div className="h-full bg-emerald-500 transition-all duration-100" style={{ width: `${(Math.max(timeLeft, 0) / 600) * 100}%` }} />
      </div>
      {flash && playing && <p className="text-sm font-semibold text-amber-300">{flash}</p>}
      {finalScore !== null && !playing && (
        <div className="rounded bg-emerald-900/60 px-3 py-2 text-sm font-semibold text-emerald-200">
          🏁 終了！ {finalScore}問解けた{finalScore >= best && finalScore > 0 ? "（ベスト更新！）" : ""}
        </div>
      )}
      <div className="grid w-full max-w-md grid-cols-5 gap-1.5">
        {Array.from({ length: 25 }, (_, i) => (
          <button
            key={`${round.oddIdx}-${round.base}-${i}`}
            onClick={() => tapCell(i)}
            disabled={!playing}
            className="flex aspect-square items-center justify-center rounded bg-slate-800 text-2xl transition hover:bg-slate-700 disabled:opacity-70"
          >
            {i === round.oddIdx ? round.odd : round.base}
          </button>
        ))}
      </div>
      {!playing && finalScore === null && (
        <p className="text-sm text-slate-400">スタートを押すと問題が出る。ラウンドごとに制限時間が少しずつ短くなる。</p>
      )}
    </div>
  );
}

/* ---------------- 数字記憶 ---------------- */
type NmPhase = "idle" | "show" | "input" | "over";
function nmGen(digits: number): string {
  let s = String(1 + Math.floor(Math.random() * 9));
  for (let i = 1; i < digits; i++) s += String(Math.floor(Math.random() * 10));
  return s;
}
export function NumberMemoryApp() {
  const [phase, setPhase] = useState<NmPhase>("idle");
  const [level, setLevel] = useState(1);
  const [num, setNum] = useState("");
  const [answer, setAnswer] = useState("");
  const [best, setBest] = useLocal<number>("numbermemory-best", 0);
  const digits = level + 2;
  const showMs = 1200 + digits * 450;
  useEffect(() => {
    if (phase !== "show") return;
    const id = setTimeout(() => setPhase("input"), showMs);
    return () => clearTimeout(id);
  }, [phase, showMs, num]);
  const startLevel = (lv: number) => {
    setLevel(lv);
    setNum(nmGen(lv + 2));
    setAnswer("");
    setPhase("show");
  };
  const start = () => startLevel(1);
  const submit = () => {
    if (phase !== "input") return;
    if (answer.trim() === num) {
      beep(880, 0.1, "sine", 0.12);
      beep(1174, 0.12, "sine", 0.12, 0.1);
      startLevel(level + 1);
    } else {
      const cleared = level - 1;
      if (cleared > best) setBest(cleared);
      setPhase("over");
      beep(220, 0.25, "sawtooth", 0.12);
    }
  };
  return (
    <div className={ROOT}>
      <div className={H}>🔢 数字記憶</div>
      <p className="text-sm text-slate-300">
        表示された数字を覚えて、隠れたら入力。正解するたびに桁数が増えていく。
      </p>
      <div className="text-sm">
        レベル: <b>{level}</b>（{digits}桁）　ベストレベル: <b>{best}</b>
      </div>
      {phase === "idle" && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-slate-400">レベル1は3桁から。何レベルまで進めるか挑戦しよう。</p>
          <button className={BTN} onClick={start}>スタート</button>
        </div>
      )}
      {phase === "show" && (
        <div className="flex flex-col items-center gap-2 rounded-xl bg-slate-800 px-4 py-8">
          <div className="text-4xl font-bold tracking-[0.3em] text-white">{num}</div>
          <p className="text-xs text-slate-400">覚えて…（{(showMs / 1000).toFixed(1)}秒表示）</p>
        </div>
      )}
      {phase === "input" && (
        <form
          className="flex flex-col items-start gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <p className="text-sm">数字は隠れた。思い出して入力しよう。</p>
          <div className="flex gap-2">
            <input
              className={IN}
              value={answer}
              onChange={(e) => setAnswer(e.target.value.replace(/[^0-9]/g, ""))}
              inputMode="numeric"
              autoFocus
              placeholder={`${digits}桁の数字`}
            />
            <button type="submit" className={BTN}>回答</button>
          </div>
        </form>
      )}
      {phase === "over" && (
        <div className="flex flex-col items-start gap-2">
          <div className="rounded bg-red-900/60 px-3 py-2 text-sm font-semibold text-red-200">
            💥 ゲームオーバー。正解は「{num}」。到達レベル {level}（クリア {level - 1} レベル）
            {level - 1 >= best && level - 1 > 0 ? "　ベスト更新！" : ""}
          </div>
          <button className={BTN} onClick={start}>もう一度</button>
        </div>
      )}
    </div>
  );
}
