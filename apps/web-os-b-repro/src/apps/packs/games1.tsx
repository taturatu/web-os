import { useEffect, useRef, useState } from "react";
import { BTN, BTN2, H, IN, ROOT, beep, useLocal } from "./shared";

/* ---------------- サイモン ---------------- */
const SIMON_COLORS = [
  { id: 0, cls: "bg-emerald-500", freq: 329.63 }, { id: 1, cls: "bg-rose-500", freq: 261.63 },
  { id: 2, cls: "bg-amber-400", freq: 392.0 }, { id: 3, cls: "bg-sky-500", freq: 440.0 },
];
export function SimonApp() {
  const [seq, setSeq] = useState<number[]>([]);
  const [inputIdx, setInputIdx] = useState(0);
  const [flash, setFlash] = useState(-1);
  const [msg, setMsg] = useState("スタートを押して、光る順番を覚えよう");
  const [playing, setPlaying] = useState(false);
  const [best, setBest] = useLocal("webos.simon.best", 0);
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };
  useEffect(() => () => { timers.current.forEach((t) => clearTimeout(t)); }, []);
  const playSeq = (s: number[]) => {
    setPlaying(true);
    s.forEach((c, i) => {
      later(() => { setFlash(c); beep(SIMON_COLORS[c].freq, 0.3, "sine", 0.2); }, 600 * (i + 1));
      later(() => setFlash(-1), 600 * (i + 1) + 350);
    });
    later(() => { setPlaying(false); setMsg("あなたの番！同じ順に押してね"); }, 600 * s.length + 400);
  };
  const start = () => {
    timers.current.forEach((t) => clearTimeout(t));
    timers.current = [];
    setFlash(-1);
    const s = [Math.floor(Math.random() * 4)];
    setSeq(s);
    setInputIdx(0);
    setMsg("よく見て覚えてね…");
    playSeq(s);
  };
  const press = (c: number) => {
    if (playing || seq.length === 0) return;
    beep(SIMON_COLORS[c].freq, 0.25, "sine", 0.2);
    setFlash(c);
    later(() => setFlash(-1), 200);
    if (c !== seq[inputIdx]) {
      setBest((b) => Math.max(b, seq.length));
      setMsg(`ゲームオーバー！レベル ${seq.length} まで到達。スタートでもう一度遊べます`);
      setSeq([]);
      return;
    }
    if (inputIdx + 1 === seq.length) {
      const s = [...seq, Math.floor(Math.random() * 4)];
      setSeq(s);
      setInputIdx(0);
      setMsg(`レベル ${s.length}！`);
      later(() => playSeq(s), 700);
    } else setInputIdx(inputIdx + 1);
  };
  return (
    <div className={ROOT}>
      <div className={H}>🔴 サイモン（色と音の記憶）</div>
      <div className="text-sm">{msg}</div>
      <div className="mx-auto grid w-full max-w-[340px] grid-cols-2 gap-2">
        {SIMON_COLORS.map((c) => (
          <button key={c.id} onClick={() => press(c.id)} className={`${c.cls} h-32 rounded-xl transition ${flash === c.id ? "brightness-150 scale-105" : "brightness-75"}`} />
        ))}
      </div>
      <button className={BTN} onClick={start}>スタート</button>
      <div className="text-center text-sm text-slate-400">現在レベル：{seq.length}／ベスト：{best}</div>
    </div>
  );
}

/* ---------------- ライツアウト ---------------- */
function toggleAt(grid: boolean[], i: number): boolean[] {
  const g = [...grid];
  const r = Math.floor(i / 5), c = i % 5;
  for (const [dr, dc] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const rr = r + dr, cc = c + dc;
    if (rr >= 0 && rr < 5 && cc >= 0 && cc < 5) g[rr * 5 + cc] = !g[rr * 5 + cc];
  }
  return g;
}
export function LightsOutApp() {
  const [grid, setGrid] = useState<boolean[]>(() => Array(25).fill(false));
  const [moves, setMoves] = useState(0);
  const [started, setStarted] = useState(false);
  const newGame = () => {
    let g = Array(25).fill(false) as boolean[];
    for (let i = 0; i < 12; i++) g = toggleAt(g, Math.floor(Math.random() * 25));
    setGrid(g);
    setMoves(0);
    setStarted(true);
  };
  const won = started && grid.every((v) => !v);
  return (
    <div className={ROOT}>
      <div className={H}>💡 ライツアウト</div>
      <p className="text-sm text-slate-400">マスを押すと自分と上下左右が反転。全て消灯させよう。</p>
      {!started && <p className="text-center text-sm text-amber-300">まず「新しい問題」を押してください</p>}
      <div className="mx-auto grid w-full max-w-[340px] grid-cols-5 gap-1.5">
        {grid.map((on, i) => (
          <button key={i} disabled={!started || won} onClick={() => { setGrid((g) => toggleAt(g, i)); setMoves((m) => m + 1); }}
            className={`aspect-square rounded ${on ? "bg-amber-300" : "bg-slate-700"} disabled:opacity-60`} />
        ))}
      </div>
      <div className="flex items-center justify-center gap-3">
        <span className="text-sm">{moves} 手</span>
        <button className={BTN} onClick={newGame}>新しい問題</button>
        {won && <span className="text-lg text-emerald-300">🎉 クリア！</span>}
      </div>
    </div>
  );
}

/* ---------------- マスターマインド ---------------- */
const MM_COLORS = ["🔴", "🔵", "🟢", "🟡", "🟣", "🟠"];
export function MastermindApp() {
  const [answer, setAnswer] = useState<number[]>(() => Array.from({ length: 4 }, () => Math.floor(Math.random() * 6)));
  const [guess, setGuess] = useState<number[]>([0, 0, 0, 0]);
  const [history, setHistory] = useState<{ g: number[]; hit: number; blow: number }[]>([]);
  const [won, setWon] = useState(false);
  const lost = !won && history.length >= 10;
  const over = won || lost;
  const submit = () => {
    if (over) return;
    let hit = 0;
    const aLeft: number[] = [], gLeft: number[] = [];
    guess.forEach((g, i) => { if (g === answer[i]) hit++; else { aLeft.push(answer[i]); gLeft.push(g); } });
    let blow = 0;
    for (const g of gLeft) { const j = aLeft.indexOf(g); if (j >= 0) { blow++; aLeft.splice(j, 1); } }
    setHistory((p) => [{ g: [...guess], hit, blow }, ...p]);
    if (hit === 4) setWon(true);
  };
  const reset = () => { setAnswer(Array.from({ length: 4 }, () => Math.floor(Math.random() * 6))); setHistory([]); setWon(false); };
  return (
    <div className={ROOT}>
      <div className={H}>🎯 マスターマインド</div>
      <p className="text-sm text-slate-400">隠れた4色の並びを当てよう。🎯=場所も色も一致、◎=色だけ一致。10回まで挑戦できます（残り {Math.max(0, 10 - history.length)} 回）。</p>
      <div className="flex flex-wrap items-center gap-2">
        {guess.map((g, i) => (
          <button key={i} disabled={over} className="rounded bg-slate-800 px-3 py-2 text-3xl disabled:opacity-50" onClick={() => setGuess((p) => p.map((x, j) => j === i ? (x + 1) % 6 : x))}>{MM_COLORS[g]}</button>
        ))}
        <button className={BTN} onClick={submit} disabled={over}>判定</button>
        <button className={BTN2} onClick={reset}>リセット</button>
      </div>
      <div className="text-xs text-slate-500">色ボタンをタップで色が切り替わります（同じ色が複数ある場合もあります）</div>
      {won && <div className="text-xl text-emerald-300">🎉 正解！ {history.length} 回で当てました</div>}
      {lost && <div className="text-xl text-rose-300">ゲームオーバー…正解は {answer.map((a) => MM_COLORS[a]).join(" ")} でした。リセットでもう一度！</div>}
      <div className="flex flex-col gap-1">
        {history.map((h, i) => (
          <div key={i} className="flex items-center gap-2 rounded bg-slate-800 px-2 py-1 text-lg">
            <span>{h.g.map((g) => MM_COLORS[g]).join(" ")}</span>
            <span className="text-sm">🎯 {h.hit} ／ ◎ {h.blow}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- ハングマン ---------------- */
const HANG_WORDS: [string, string][] = [
  ["ELEPHANT", "大きな動物"], ["COMPUTER", "これで遊んでる"], ["RAINBOW", "雨上がりの空"], ["LIBRARY", "本がたくさん"],
  ["MOUNTAIN", "高いところ"], ["SANDWICH", "パンにはさむ"], ["TELESCOPE", "星を見る道具"], ["BUTTERFLY", "春の虫"],
  ["CHOCOLATE", "甘いお菓子"], ["ADVENTURE", "わくわくする旅"], ["PENGUIN", "南極の鳥"], ["GUITAR", "弦楽器"],
];
export function HangmanApp() {
  const [wi, setWi] = useState(() => Math.floor(Math.random() * HANG_WORDS.length));
  const [used, setUsed] = useState<string[]>([]);
  const word = HANG_WORDS[wi][0];
  const misses = used.filter((l) => !word.includes(l)).length;
  const won = word.split("").every((l) => used.includes(l));
  const lost = misses >= 6;
  const reset = () => { setWi(Math.floor(Math.random() * HANG_WORDS.length)); setUsed([]); };
  return (
    <div className={ROOT}>
      <div className={H}>🔤 ハングマン</div>
      <div className="text-sm text-slate-400">ヒント：{HANG_WORDS[wi][1]}／ミス {misses} / 6</div>
      <svg viewBox="0 0 120 110" className="mx-auto h-40">
        <line x1="10" y1="105" x2="70" y2="105" stroke="#94a3b8" strokeWidth="3" />
        <line x1="25" y1="105" x2="25" y2="10" stroke="#94a3b8" strokeWidth="3" />
        <line x1="25" y1="10" x2="80" y2="10" stroke="#94a3b8" strokeWidth="3" />
        <line x1="80" y1="10" x2="80" y2="25" stroke="#94a3b8" strokeWidth="3" />
        {misses >= 1 && <circle cx="80" cy="33" r="8" fill="none" stroke="#f8fafc" strokeWidth="2.5" />}
        {misses >= 2 && <line x1="80" y1="41" x2="80" y2="65" stroke="#f8fafc" strokeWidth="2.5" />}
        {misses >= 3 && <line x1="80" y1="48" x2="66" y2="58" stroke="#f8fafc" strokeWidth="2.5" />}
        {misses >= 4 && <line x1="80" y1="48" x2="94" y2="58" stroke="#f8fafc" strokeWidth="2.5" />}
        {misses >= 5 && <line x1="80" y1="65" x2="68" y2="82" stroke="#f8fafc" strokeWidth="2.5" />}
        {misses >= 6 && <line x1="80" y1="65" x2="92" y2="82" stroke="#f8fafc" strokeWidth="2.5" />}
      </svg>
      <div className="text-center font-mono text-3xl tracking-[0.3em]">
        {word.split("").map((l, i) => <span key={i}>{used.includes(l) || lost ? l : "_"}</span>)}
      </div>
      {won && <div className="text-center text-xl text-emerald-300">🎉 正解！</div>}
      {lost && <div className="text-center text-xl text-rose-300">残念…正解は {word}</div>}
      <div className="mx-auto flex w-full max-w-md flex-wrap justify-center gap-1.5">
        {"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((l) => (
          <button key={l} disabled={used.includes(l) || won || lost} onClick={() => setUsed((p) => [...p, l])}
            className={`w-9 rounded py-1 font-mono ${used.includes(l) ? (word.includes(l) ? "bg-emerald-700" : "bg-rose-900 text-slate-500") : "bg-slate-700 hover:bg-slate-600"}`}>{l}</button>
        ))}
      </div>
      <button className={BTN} onClick={reset}>新しい単語</button>
    </div>
  );
}

/* ---------------- ワードル風 ---------------- */
const WORDLE_ANSWERS = ["APPLE", "BRAVE", "CRANE", "DREAM", "EAGLE", "FLAME", "GRAPE", "HEART", "IVORY", "JUICE", "KOALA", "LEMON", "MANGO", "NIGHT", "OCEAN", "PIANO", "QUEEN", "RIVER", "STONE", "TIGER", "ULTRA", "VIVID", "WATER", "YOUTH", "ZEBRA", "CLOUD", "SPICE", "TRAIN", "MOUSE", "LIGHT"];
export function WordleApp() {
  const [answer, setAnswer] = useState(() => WORDLE_ANSWERS[Math.floor(Math.random() * WORDLE_ANSWERS.length)]);
  const [guesses, setGuesses] = useState<string[]>([]);
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const won = guesses[guesses.length - 1] === answer;
  const over = won || guesses.length >= 6;
  const judge = (g: string): string[] => {
    const res = Array(5).fill("bg-slate-600");
    const rest = answer.split("");
    g.split("").forEach((c, i) => { if (c === answer[i]) { res[i] = "bg-emerald-600"; rest[i] = ""; } });
    g.split("").forEach((c, i) => {
      if (res[i] === "bg-emerald-600") return;
      const j = rest.indexOf(c);
      if (j >= 0) { res[i] = "bg-amber-500"; rest[j] = ""; }
    });
    return res;
  };
  const submit = () => {
    if (cur.length !== 5) { setMsg("5文字で入力してください"); return; }
    setGuesses((p) => [...p, cur.toUpperCase()]);
    setCur("");
    setMsg("");
  };
  const reset = () => { setAnswer(WORDLE_ANSWERS[Math.floor(Math.random() * WORDLE_ANSWERS.length)]); setGuesses([]); setCur(""); setMsg(""); };
  return (
    <div className={ROOT}>
      <div className={H}>🟩 ワードル風（5文字英単語）</div>
      <div className="mx-auto flex flex-col gap-1">
        {guesses.map((g, gi) => (
          <div key={gi} className="flex gap-1">
            {g.split("").map((c, i) => <span key={i} className={`flex h-11 w-11 items-center justify-center rounded font-mono text-xl font-bold ${judge(g)[i]}`}>{c}</span>)}
          </div>
        ))}
        {!over && (
          <div className="flex gap-1">
            {Array.from({ length: 5 }, (_, i) => <span key={i} className="flex h-11 w-11 items-center justify-center rounded bg-slate-800 font-mono text-xl">{cur[i] ?? ""}</span>)}
          </div>
        )}
      </div>
      {won && <div className="text-center text-xl text-emerald-300">🎉 正解！ {guesses.length} 回で当てました</div>}
      {!won && guesses.length >= 6 && <div className="text-center text-rose-300">正解は {answer} でした</div>}
      {msg && <div className="text-center text-amber-300">{msg}</div>}
      {!over ? (
        <>
          <div className="flex justify-center gap-2">
            <input className={`${IN} w-40 text-center font-mono uppercase`} maxLength={5} value={cur} onChange={(e) => setCur(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} onKeyDown={(e) => e.key === "Enter" && submit()} />
            <button className={BTN} onClick={submit}>推測</button>
          </div>
          {/* 画面キーボード（物理キーボードなしでもタップだけで遊べるように） */}
          <div className="mx-auto flex w-full max-w-md flex-col items-center gap-1.5">
            {["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"].map((row, ri) => (
              <div key={ri} className="flex justify-center gap-1.5">
                {ri === 2 && <button className="w-12 rounded bg-slate-600 px-1 font-mono text-sm" onClick={submit}>決定</button>}
                {row.split("").map((l) => (
                  <button key={l} className="w-8 rounded bg-slate-700 py-2 font-mono hover:bg-slate-600" onClick={() => setCur((p) => (p.length < 5 ? p + l : p))}>{l}</button>
                ))}
                {ri === 2 && <button className="w-12 rounded bg-slate-600 px-1 font-mono text-sm" onClick={() => setCur((p) => p.slice(0, -1))}>⌫</button>}
              </div>
            ))}
          </div>
        </>
      ) : <button className={BTN} onClick={reset}>もう一度</button>}
      <p className="text-center text-xs text-slate-500">緑=場所も一致／黄=文字は含む／灰=含まない</p>
    </div>
  );
}

/* ---------------- 数独 ---------------- */
function solvedGrid(): number[] {
  const base = Array.from({ length: 81 }, (_, i) => {
    const r = Math.floor(i / 9), c = i % 9;
    return ((r * 3 + Math.floor(r / 3) + c) % 9) + 1;
  });
  const shuffle = <T,>(arr: T[]) => arr.sort(() => Math.random() - 0.5);
  const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  let g = base.map((v) => digits[v - 1]);
  const swapRows = (r1: number, r2: number) => {
    for (let c = 0; c < 9; c++) { const a = r1 * 9 + c, b = r2 * 9 + c; [g[a], g[b]] = [g[b], g[a]]; }
  };
  for (let band = 0; band < 3; band++) { swapRows(band * 3, band * 3 + Math.floor(Math.random() * 3)); }
  return g;
}
function makePuzzle(remove: number): { sol: number[]; puzzle: (number | null)[] } {
  const sol = solvedGrid();
  const puzzle: (number | null)[] = [...sol];
  let removed = 0;
  const order = Array.from({ length: 81 }, (_, i) => i).sort(() => Math.random() - 0.5);
  for (const i of order) { if (removed >= remove) break; puzzle[i] = null; removed++; }
  return { sol, puzzle };
}
export function SudokuApp() {
  const [init] = useState(() => makePuzzle(40));
  const [sol, setSol] = useState<number[]>(init.sol);
  const [puzzle, setPuzzle] = useState<(number | null)[]>(init.puzzle);
  const [givens, setGivens] = useState<boolean[]>(() => init.puzzle.map((v) => v !== null));
  const [sel, setSel] = useState(0);
  const [diff, setDiff] = useState(40);
  const newGame = (remove = diff) => {
    const p = makePuzzle(remove);
    setSol(p.sol);
    setPuzzle(p.puzzle);
    setGivens(p.puzzle.map((v) => v !== null));
    setSel(0);
  };
  const wrong = puzzle.map((v, i) => v !== null && v !== sol[i]);
  const complete = puzzle.length === 81 && puzzle.every((v, i) => v === sol[i]);
  const put = (n: number | null) => {
    if (givens[sel] || complete) return;
    setPuzzle((p) => p.map((v, i) => i === sel ? n : v));
  };
  return (
    <div className={ROOT}>
      <div className={H}>🔢 数独</div>
      <div className="flex items-center gap-2">
        <select className={IN} value={diff} onChange={(e) => setDiff(parseInt(e.target.value))}>
          <option value={30}>簡単</option><option value={40}>普通</option><option value={50}>難しい</option>
        </select>
        <button className={BTN} onClick={() => newGame()}>新しい問題</button>
        {complete && <span className="text-emerald-300">🎉 完成！</span>}
      </div>
      <div className="mx-auto max-w-full overflow-x-auto">
        <div className="grid w-fit grid-cols-9 gap-0 border-2 border-slate-400">
          {puzzle.map((v, i) => {
            const r = Math.floor(i / 9), c = i % 9;
            return (
              <button key={i} onClick={() => setSel(i)}
                className={`flex h-9 w-9 items-center justify-center border border-slate-700 font-mono ${givens[i] ? "font-bold text-slate-300" : ""} ${c % 3 === 2 ? "border-r-2 border-r-slate-400" : ""} ${r % 3 === 2 ? "border-b-2 border-b-slate-400" : ""} ${sel === i ? "bg-sky-700" : "bg-slate-800"} ${wrong[i] ? "text-rose-400" : ""}`}>
                {v ?? ""}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-1">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <button key={n} className={BTN2} disabled={givens[sel] || complete} onClick={() => put(n)}>{n}</button>
        ))}
        <button className={BTN2} disabled={givens[sel] || complete} onClick={() => put(null)}>消す</button>
      </div>
      <p className="text-xs text-slate-500">マスを選んで数字を入れてください。最初から入っている太字の数字は変更できません。間違いは赤字になります（ヒント代わり）。</p>
    </div>
  );
}

/* ---------------- ノノグラム ---------------- */
const NONO: Record<string, string[]> = {
  "ハート (5×5)": ["01110", "11111", "11111", "01110", "00100"],
  "家 (10×10)": ["0001110000", "0011111000", "0111111100", "1111111111", "1111111111", "0110011000", "0110011000", "0110011000", "0111111000", "0111111000"],
  "猫 (10×10)": ["1100000011", "1110000111", "1111111111", "1011111101", "1111111111", "0111111110", "0011111100", "0011111100", "0001111000", "0000110000"],
};
function clues(line: string): string {
  const out: number[] = [];
  let run = 0;
  for (const ch of line) { if (ch === "1") run++; else if (run) { out.push(run); run = 0; } }
  if (run) out.push(run);
  return out.length ? out.join(" ") : "0";
}
export function NonogramApp() {
  const [name, setName] = useState("ハート (5×5)");
  const sol = NONO[name].map((r) => r.split("").map((c) => c === "1"));
  const size = sol.length;
  const [grid, setGrid] = useState<boolean[][]>(() => NONO["ハート (5×5)"].map((r) => r.split("").map(() => false)));
  const switchPuzzle = (n: string) => {
    setName(n);
    setGrid(NONO[n].map((r) => r.split("").map(() => false)));
  };
  const won = grid.length === size && grid.every((row, r) => row.every((v, c) => v === sol[r][c]));
  return (
    <div className={ROOT}>
      <div className={H}>⬛ ノノグラム（お絵かきロジック）</div>
      <div className="flex flex-wrap gap-1">
        {Object.keys(NONO).map((n) => <button key={n} className={name === n ? BTN : BTN2} onClick={() => switchPuzzle(n)}>{n}</button>)}
        <button className={BTN2} onClick={() => switchPuzzle(name)}>リセット</button>
      </div>
      {/* 10×10は390px幅ではセル約30pxが物理上限のため tap-dense（基盤の最小高さ40pxで盤面が縦に崩れるのを防ぐ） */}
      <div className="tap-dense mx-auto max-w-full overflow-x-auto">
        <div className="flex">
          <div style={{ width: 44 }} />
          {Array.from({ length: size }, (_, c) => (
            <div key={c} className="flex items-end justify-center text-[10px] text-slate-400" style={{ width: size === 5 ? 40 : 30, height: 44 }}>
              <span style={{ writingMode: "vertical-rl" }}>{clues(NONO[name].map((r) => r[c]).join(""))}</span>
            </div>
          ))}
        </div>
        {sol.map((row, r) => (
          <div key={r} className="flex items-center">
            <div className="pr-1 text-right text-[10px] text-slate-400" style={{ width: 44 }}>{clues(NONO[name][r])}</div>
            {row.map((_, c) => (
              <button key={c} disabled={won} onClick={() => setGrid((g) => g.map((gr, gr2) => gr2 === r ? gr.map((v, gc) => gc === c ? !v : v) : gr))}
                className={`border border-slate-600 ${grid[r]?.[c] ? "bg-sky-400" : "bg-slate-800"}`} style={{ width: size === 5 ? 40 : 30, height: size === 5 ? 40 : 30 }} />
            ))}
          </div>
        ))}
      </div>
      {won && <div className="text-center text-xl text-emerald-300">🎉 完成！</div>}
    </div>
  );
}

/* ---------------- ハノイの塔 ---------------- */
export function HanoiApp() {
  const [n, setN] = useState(4);
  const [pegs, setPegs] = useState<number[][]>([[4, 3, 2, 1], [], []]);
  const [held, setHeld] = useState<number | null>(null);
  const [moves, setMoves] = useState(0);
  const reset = (dn = n) => { setPegs([Array.from({ length: dn }, (_, i) => dn - i), [], []]); setHeld(null); setMoves(0); };
  const clickPeg = (p: number) => {
    if (pegs[2].length === n) return;
    if (held === null) {
      if (pegs[p].length) setHeld(p);
      return;
    }
    if (held === p) { setHeld(null); return; }
    const disk = pegs[held][pegs[held].length - 1];
    const top = pegs[p][pegs[p].length - 1];
    if (top === undefined || disk < top) {
      setPegs((prev) => {
        const next = prev.map((peg) => [...peg]);
        next[held].pop();
        next[p].push(disk);
        return next;
      });
      setMoves((m) => m + 1);
    }
    setHeld(null);
  };
  const won = pegs[2].length === n;
  return (
    <div className={ROOT}>
      <div className={H}>🗼 ハノイの塔</div>
      <div className="flex items-center gap-2">
        <select className={IN} value={n} onChange={(e) => { const v = parseInt(e.target.value); setN(v); reset(v); }}>
          {[3, 4, 5, 6].map((v) => <option key={v} value={v}>円盤 {v} 枚</option>)}
        </select>
        <span className="text-sm">{moves} 手（最短 {Math.pow(2, n) - 1} 手）</span>
        <button className={BTN2} onClick={() => reset()}>リセット</button>
        {won && <span className="text-emerald-300">🎉 完成！</span>}
      </div>
      <div className="flex flex-1 items-end justify-around gap-2 pb-2">
        {pegs.map((peg, p) => (
          <button key={p} onClick={() => clickPeg(p)} className={`flex h-48 flex-1 flex-col-reverse items-center gap-1 rounded bg-slate-800 p-2 ${held === p ? "ring-2 ring-amber-400" : ""}`}>
            {peg.map((d) => (
              <div key={d} className="flex h-6 items-center justify-center rounded bg-gradient-to-r from-amber-500 to-orange-500 text-xs font-bold text-slate-900" style={{ width: `${(d / n) * 90 + 8}%` }}>{d}</div>
            ))}
            <div className="text-xs text-slate-500">棒 {p + 1}{held === p ? "（持ち上げ中）" : ""}</div>
          </button>
        ))}
      </div>
      <p className="text-sm text-slate-400">棒をタップして円盤を持ち上げ、置きたい棒をタップ。大きい円盤の上に小さい円盤しか置けません。全部を右端へ移そう。</p>
    </div>
  );
}
