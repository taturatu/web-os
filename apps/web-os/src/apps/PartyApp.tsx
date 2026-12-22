import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";

import { t } from "../lib/i18n";
import "./i18n/PartyApp";
import { I18nText } from "../components/I18nText";

/**
 * Party game hub — Wave 4 (2026-12-13).
 *
 * Pass-and-play games for a single device: Gomoku (2P + simple AI),
 * Word Wolf, drawing telephone, and a buzzer quiz with built-in
 * questions. Everything is real, playable state machines — pass the
 * device around, play to a result screen. Scores persist under
 * webos.party.*.
 */

const btnCls =
  "rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50";
const ghostBtnCls =
  "rounded-lg border border-black/15 px-3 py-1.5 text-sm font-medium hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10 disabled:opacity-50";
const cardCls =
  "flex flex-col items-start gap-1 rounded-xl border border-black/10 bg-white/70 p-4 text-left shadow-sm hover:bg-white dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10";
const inputCls =
  "rounded-lg border border-black/15 bg-white px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-white/15 dark:bg-white/10";

/* ================= Gomoku ================= */

const G_SIZE = 15;
type GCell = 0 | 1 | 2; // 0 empty, 1 black, 2 white

function gWinner(board: GCell[]): GCell {
  return gWinLine(board).length > 0 ? board[gWinLine(board)[0]] : 0;
}

/** Indices of the first completed five-in-a-row, or [] when there is none. */
function gWinLine(board: GCell[]): number[] {
  const dirs: Array<[number, number]> = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];
  for (let y = 0; y < G_SIZE; y++) {
    for (let x = 0; x < G_SIZE; x++) {
      const c = board[y * G_SIZE + x];
      if (!c) continue;
      for (const [dx, dy] of dirs) {
        const line = [y * G_SIZE + x];
        for (let k = 1; k < 5; k++) {
          const nx = x + dx * k;
          const ny = y + dy * k;
          if (nx < 0 || ny < 0 || nx >= G_SIZE || ny >= G_SIZE) break;
          if (board[ny * G_SIZE + nx] !== c) break;
          line.push(ny * G_SIZE + nx);
        }
        if (line.length >= 5) return line;
      }
    }
  }
  return [];
}

/** Score a hypothetical stone at idx for `player`: line potential. */
function gScore(board: GCell[], idx: number, player: GCell): number {
  const opp: GCell = player === 1 ? 2 : 1;
  const x = idx % G_SIZE;
  const y = Math.floor(idx / G_SIZE);
  const dirs: Array<[number, number]> = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];
  let total = 0;
  for (const [dx, dy] of dirs) {
    let count = 1;
    let open = 0;
    for (const s of [1, -1] as const) {
      let k = 1;
      while (true) {
        const nx = x + dx * k * s;
        const ny = y + dy * k * s;
        if (nx < 0 || ny < 0 || nx >= G_SIZE || ny >= G_SIZE) break;
        const c = board[ny * G_SIZE + nx];
        if (c === player) {
          count++;
          k++;
          continue;
        }
        if (c === 0) open++;
        break;
      }
    }
    void opp;
    if (count >= 5) total += 1_000_000;
    else if (count === 4) total += open === 2 ? 100_000 : 10_000;
    else if (count === 3) total += open === 2 ? 5_000 : 500;
    else if (count === 2) total += open === 2 ? 200 : 20;
    else total += open === 2 ? 10 : 1;
  }
  // Slight center preference to break ties sensibly.
  total += Math.max(0, 7 - Math.abs(x - 7) - Math.abs(y - 7));
  return total;
}

function gAiMove(board: GCell[]): number {
  let best = -1;
  let bestScore = -1;
  for (let i = 0; i < board.length; i++) {
    if (board[i] !== 0) continue;
    // Only consider cells near existing stones (plus center on empty board).
    const x = i % G_SIZE;
    const y = Math.floor(i / G_SIZE);
    let near = board.every((c) => c === 0);
    if (!near) {
      near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < G_SIZE && ny < G_SIZE && board[ny * G_SIZE + nx] !== 0) {
            near = true;
            break;
          }
        }
      }
    }
    if (!near) continue;
    const attack = gScore(board, i, 2);
    const defense = gScore(board, i, 1);
    const score = attack * 1.05 + defense + Math.random() * 4;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

function Gomoku() {
  const [mode, setMode] = useState<"2p" | "ai">("2p");
  const [board, setBoard] = useState<GCell[]>(() => new Array<GCell>(G_SIZE * G_SIZE).fill(0));
  const [turn, setTurn] = useState<GCell>(1);
  const [history, setHistory] = useState<number[]>([]);
  const winner = gWinner(board);
  const winLine = winner ? gWinLine(board) : [];
  const lastMove = history.length > 0 ? history[history.length - 1] : -1;
  const draw = winner === 0 && history.length === G_SIZE * G_SIZE;

  const reset = (m: "2p" | "ai") => {
    setMode(m);
    setBoard(new Array<GCell>(G_SIZE * G_SIZE).fill(0));
    setTurn(1);
    setHistory([]);
  };

  const place = (idx: number, byAi = false) => {
    if (winner || draw) return;
    if (board[idx] !== 0) return;
    if (mode === "ai" && turn === 2 && !byAi) return;
    const next = [...board];
    next[idx] = turn;
    setBoard(next);
    setHistory([...history, idx]);
    setTurn(turn === 1 ? 2 : 1);
  };

  useEffect(() => {
    if (mode !== "ai" || turn !== 2 || winner || draw) return;
    const timer = window.setTimeout(() => {
      const mv = gAiMove(board);
      if (mv >= 0) place(mv, true);
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, turn, board, winner, draw]);

  const undo = () => {
    if (history.length === 0) return;
    const steps = mode === "ai" && history.length >= 2 ? 2 : 1;
    const next = [...board];
    const hist = [...history];
    let lastTurn: GCell = turn;
    for (let i = 0; i < steps && hist.length > 0; i++) {
      const idx = hist.pop()!;
      lastTurn = next[idx];
      next[idx] = 0;
    }
    setBoard(next);
    setHistory(hist);
    setTurn(lastTurn);
  };

  const status = winner
    ? mode === "ai"
      ? winner === 1
        ? t("あなたの勝ち！")
        : t("AIの勝ち！")
      : winner === 1
        ? t("黒の勝ち！")
        : t("白の勝ち！")
    : draw
      ? t("引き分けです")
      : mode === "ai"
        ? turn === 1
          ? t("あなたの番です（黒）")
          : t("AIの番です（白）")
        : turn === 1
          ? t("黒の番です")
          : t("白の番です");

  return (
    <div className="flex flex-col items-center gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={mode === "2p" ? btnCls : ghostBtnCls} onClick={() => reset("2p")}>
          {t("2人対戦")}
        </button>
        <button type="button" className={mode === "ai" ? btnCls : ghostBtnCls} onClick={() => reset("ai")}>
          {t("AI対戦")}
        </button>
        <button type="button" className={ghostBtnCls} onClick={() => reset(mode)}>
          {t("最初から")}
        </button>
        <button type="button" className={ghostBtnCls} onClick={undo} disabled={history.length === 0}>
          {t("一手戻す")}
        </button>
      </div>
      <p className="text-base font-semibold">{status}</p>
      {history.length > 0 && (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("{n}手目", { n: history.length })}</p>
      )}
      <div
        className="grid w-full max-w-md gap-0 rounded-lg bg-amber-200 p-1.5 dark:bg-amber-900/60"
        style={{ gridTemplateColumns: `repeat(${G_SIZE}, minmax(0,1fr))` }}
      >
        {board.map((c, i) => (
          <button
            key={i}
            type="button"
            aria-label={`cell-${i}`}
            onClick={() => place(i)}
            className={`flex aspect-square items-center justify-center border border-amber-700/30 ${
              winLine.includes(i) ? "bg-rose-500/40" : ""
            }`}
          >
            {c !== 0 && (
              <span
                className={`${
                  c === 1
                    ? "block h-[78%] w-[78%] rounded-full bg-slate-900 shadow"
                    : "block h-[78%] w-[78%] rounded-full bg-white shadow ring-1 ring-black/20"
                } ${i === lastMove ? "outline outline-2 outline-offset-1 outline-rose-600" : ""} ${
                  winLine.includes(i) ? "ring-2 ring-rose-600" : ""
                }`}
              />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ================= Word Wolf ================= */

const WOLF_TOPICS: Array<{ category: string; pairs: Array<[string, string]> }> = [
  {
    category: "食べ物",
    pairs: [
      ["ラーメン", "うどん"],
      ["寿司", "刺身"],
      ["カレー", "ハヤシライス"],
      ["プリン", "ゼリー"],
      ["焼肉", "ステーキ"],
    ],
  },
  {
    category: "動物",
    pairs: [
      ["犬", "オオカミ"],
      ["猫", "ライオン"],
      ["うさぎ", "カンガルー"],
      ["ペンギン", "アザラシ"],
      ["馬", "シマウマ"],
    ],
  },
  {
    category: "場所",
    pairs: [
      ["海", "プール"],
      ["学校", "塾"],
      ["コンビニ", "スーパー"],
      ["映画館", "カラオケ"],
      ["山", "森"],
    ],
  },
  {
    category: "乗り物",
    pairs: [
      ["電車", "バス"],
      ["自転車", "バイク"],
      ["飛行機", "ヘリコプター"],
      ["船", "ヨット"],
      ["新幹線", "特急"],
    ],
  },
];

type WolfPhase = "setup" | "reveal" | "discuss" | "vote" | "result";

function WordWolf() {
  const [players, setPlayers] = useState(4);
  const [category, setCategory] = useState(WOLF_TOPICS[0].category);
  const [minutes, setMinutes] = useState(3);
  const [phase, setPhase] = useState<WolfPhase>("setup");
  const [pair, setPair] = useState<[string, string]>(["", ""]);
  const [wolfIdx, setWolfIdx] = useState(0);
  const [revealIdx, setRevealIdx] = useState(0);
  const [wordShown, setWordShown] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(180);
  const [timerOn, setTimerOn] = useState(false);
  const [voted, setVoted] = useState<number | null>(null);

  useEffect(() => {
    if (!timerOn) return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          setTimerOn(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerOn]);

  const start = () => {
    const topic = WOLF_TOPICS.find((x) => x.category === category) ?? WOLF_TOPICS[0];
    const p = topic.pairs[Math.floor(Math.random() * topic.pairs.length)];
    // Randomly decide which of the pair is the villagers' word.
    const flipped = Math.random() < 0.5;
    setPair(flipped ? [p[1], p[0]] : p);
    setWolfIdx(Math.floor(Math.random() * players));
    setRevealIdx(0);
    setWordShown(false);
    setVoted(null);
    setSecondsLeft(minutes * 60);
    setTimerOn(false);
    setPhase("reveal");
  };

  const mmss = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`;

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4 p-4">
      {phase === "setup" && (
        <>
          <div className="flex items-center gap-3">
            <label className="text-sm font-medium">{t("プレイヤー数")}</label>
            <select className={inputCls} value={players} onChange={(e) => setPlayers(Number(e.target.value))}>
              {[3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-sm font-medium">{t("お題カテゴリ")}</label>
            <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
              {WOLF_TOPICS.map((x) => (
                <option key={x.category} value={x.category}>
                  {t(x.category)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-sm font-medium">{t("議論時間")}</label>
            <select className={inputCls} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              {[1, 2, 3, 5].map((n) => (
                <option key={n} value={n}>
                  {t("{n}分", { n })}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className={btnCls} onClick={start}>
            {t("ゲーム開始")}
          </button>
        </>
      )}

      {phase === "reveal" && (
        <div className="flex flex-col items-center gap-4 py-6 text-center">
          <p className="text-lg font-semibold">{t("プレイヤー{n}さんに端末を渡してください", { n: revealIdx + 1 })}</p>
          {wordShown ? (
            <>
              <p className="rounded-xl bg-black/5 px-5 py-4 text-xl font-bold dark:bg-white/10">
                {t("あなたの言葉は「{word}」です", { word: revealIdx === wolfIdx ? pair[1] : pair[0] })}
              </p>
              <button
                type="button"
                className={btnCls}
                onClick={() => {
                  setWordShown(false);
                  if (revealIdx + 1 >= players) setPhase("discuss");
                  else setRevealIdx(revealIdx + 1);
                }}
              >
                {t("隠して次へ")}
              </button>
            </>
          ) : (
            <button type="button" className={btnCls} onClick={() => setWordShown(true)}>
              {t("タップして自分の言葉を見る")}
            </button>
          )}
        </div>
      )}

      {phase === "discuss" && (
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <p className="font-medium">{t("全員が言葉を確認しました")}</p>
          <div className="font-mono text-5xl font-bold tabular-nums">{mmss}</div>
          <div className="flex gap-2">
            <button type="button" className={btnCls} onClick={() => setTimerOn((v) => !v)}>
              {timerOn ? t("一時停止") : t("スタート")}
            </button>
            <button
              type="button"
              className={ghostBtnCls}
              onClick={() => {
                setTimerOn(false);
                setSecondsLeft(minutes * 60);
              }}
            >
              {t("リセット")}
            </button>
          </div>
          <button type="button" className={ghostBtnCls} onClick={() => setPhase("vote")}>
            {t("投票へ進む")}
          </button>
        </div>
      )}

      {phase === "vote" && (
        <div className="flex flex-col gap-3">
          <p className="font-medium">{t("誰がウルフだと思いますか？タップで投票してください")}</p>
          <div className="grid grid-cols-2 gap-2">
            {Array.from({ length: players }, (_, i) => (
              <button
                key={i}
                type="button"
                className={cardCls}
                onClick={() => {
                  setVoted(i);
                  setPhase("result");
                }}
              >
                <span className="font-semibold">{t("プレイヤー{n}", { n: i + 1 })}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {phase === "result" && (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <p className="text-lg font-bold">
            {voted === wolfIdx ? t("村人の勝ち！ウルフを当てました") : t("ウルフの勝ち！逃げ切りました")}
          </p>
          <p>{t("ウルフはプレイヤー{n}さんでした", { n: wolfIdx + 1 })}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("村人の言葉「{a}」／ウルフの言葉「{b}」", { a: pair[0], b: pair[1] })}</p>
          <button type="button" className={btnCls} onClick={() => setPhase("setup")}>
            {t("もう一度遊ぶ")}
          </button>
        </div>
      )}
    </div>
  );
}

/* ================= Drawing telephone ================= */

type DrawEntry =
  | { type: "title"; text: string }
  | { type: "draw"; img: string };

const DRAW_COLORS = ["#111827", "#dc2626", "#2563eb", "#16a34a", "#f59e0b", "#9333ea"];

function DrawingTel() {
  const [players, setPlayers] = useState(4);
  const [startTitle, setStartTitle] = useState("");
  const [entries, setEntries] = useState<DrawEntry[]>([]);
  const [phase, setPhase] = useState<"setup" | "draw" | "guess" | "reveal">("setup");
  const [guess, setGuess] = useState("");
  const [color, setColor] = useState(DRAW_COLORS[0]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);

  // Turn number = entries count: even entries count -> next is a drawing.
  const turnPlayer = (entries.length % players) + 1;
  const currentTitle = (() => {
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i];
      if (e.type === "title") return e.text;
    }
    return startTitle;
  })();
  const lastDraw = (() => {
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i];
      if (e.type === "draw") return e.img;
    }
    return null;
  })();
  // Chain length: each player acts once per round; two rounds (draw+guess each) by default.
  const totalSteps = players * 2;

  const begin = () => {
    if (!startTitle.trim()) return;
    setEntries([{ type: "title", text: startTitle.trim() }]);
    setPhase("draw");
  };

  const canvasPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  useEffect(() => {
    if (phase === "draw") clearCanvas();
  }, [phase, entries.length]);

  const finishDraw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const next = [...entries, { type: "draw", img: canvas.toDataURL("image/png") } as DrawEntry];
    setEntries(next);
    setPhase(next.length - 1 >= totalSteps ? "reveal" : "guess");
  };

  const finishGuess = () => {
    if (!guess.trim()) return;
    const next = [...entries, { type: "title", text: guess.trim() } as DrawEntry];
    setEntries(next);
    setGuess("");
    setPhase(next.length - 1 >= totalSteps ? "reveal" : "draw");
  };

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4 p-4">
      {phase === "setup" && (
        <>
          <div className="flex items-center gap-3">
            <label className="text-sm font-medium">{t("プレイヤー数")}</label>
            <select className={inputCls} value={players} onChange={(e) => setPlayers(Number(e.target.value))}>
              {[3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-sm font-medium">{t("最初の題名")}</label>
            <input
              className={`${inputCls} flex-1`}
              value={startTitle}
              onChange={(e) => setStartTitle(e.target.value)}
              placeholder={t("題名を入力してください")}
            />
          </div>
          <button type="button" className={btnCls} onClick={begin} disabled={!startTitle.trim()}>
            {t("チェーン開始")}
          </button>
        </>
      )}

      {phase === "draw" && (
        <>
          <p className="font-medium">{t("プレイヤー{n}さん：題名を見て絵を描いてください", { n: turnPlayer })}</p>
          <p className="rounded-lg bg-black/5 px-3 py-2 text-lg font-bold dark:bg-white/10">
            {t("題名は「{title}」です", { title: currentTitle })}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {DRAW_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => setColor(c)}
                className={`h-7 w-7 rounded-full ring-2 ${color === c ? "ring-rose-500" : "ring-black/10"}`}
                style={{ backgroundColor: c }}
              />
            ))}
            <button type="button" className={ghostBtnCls} onClick={clearCanvas}>
              {t("消す")}
            </button>
          </div>
          <canvas
            ref={canvasRef}
            width={640}
            height={480}
            className="w-full touch-none rounded-lg border border-black/15 bg-white"
            onPointerDown={(e) => {
              drawingRef.current = true;
              lastRef.current = canvasPos(e);
              (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!drawingRef.current || !lastRef.current) return;
              const ctx = canvasRef.current?.getContext("2d");
              if (!ctx) return;
              const p = canvasPos(e);
              ctx.strokeStyle = color;
              ctx.lineWidth = 5;
              ctx.lineCap = "round";
              ctx.beginPath();
              ctx.moveTo(lastRef.current.x, lastRef.current.y);
              ctx.lineTo(p.x, p.y);
              ctx.stroke();
              lastRef.current = p;
            }}
            onPointerUp={() => {
              drawingRef.current = false;
              lastRef.current = null;
            }}
          />
          <button type="button" className={btnCls} onClick={finishDraw}>
            {t("描けたら次へ")}
          </button>
        </>
      )}

      {phase === "guess" && (
        <>
          <p className="font-medium">{t("プレイヤー{n}さん：絵を見て題名を当ててください", { n: turnPlayer })}</p>
          {lastDraw && <img src={lastDraw} alt="drawing" className="w-full rounded-lg border border-black/15 bg-white" />}
          <div className="flex gap-2">
            <input
              className={`${inputCls} flex-1`}
              value={guess}
              onChange={(e) => setGuess(e.target.value)}
              placeholder={t("題名を入力してください")}
            />
            <button type="button" className={btnCls} onClick={finishGuess} disabled={!guess.trim()}>
              {t("題名を当てる")}
            </button>
          </div>
        </>
      )}

      {phase === "reveal" && (
        <>
          <h3 className="text-lg font-bold">{t("答え合わせ")}</h3>
          <p>{t("最初の題名は「{title}」でした", { title: entries[0]?.type === "title" ? entries[0].text : "" })}</p>
          <div className="flex flex-col gap-3">
            {entries.map((e, i) =>
              e.type === "title" ? (
                <p key={i} className="rounded-lg bg-black/5 px-3 py-2 font-semibold dark:bg-white/10">
                  {e.text}
                </p>
              ) : (
                <img key={i} src={e.img} alt={`drawing-${i}`} className="w-full rounded-lg border border-black/15 bg-white" />
              ),
            )}
          </div>
          <button
            type="button"
            className={btnCls}
            onClick={() => {
              setEntries([]);
              setStartTitle("");
              setPhase("setup");
            }}
          >
            {t("もう一度遊ぶ")}
          </button>
        </>
      )}
    </div>
  );
}

/* ================= Buzzer quiz ================= */

interface QuizQ {
  q: string;
  choices: string[];
  answer: number;
}

// Built-in question set (general knowledge, Japanese).
const QUIZ: QuizQ[] = [
  { q: "日本の首都はどこでしょう？", choices: ["大阪", "東京", "京都", "札幌"], answer: 1 },
  { q: "水の化学式はどれでしょう？", choices: ["CO2", "O2", "H2O", "NaCl"], answer: 2 },
  { q: "富士山の標高は約何メートル？", choices: ["2,776m", "3,776m", "4,776m", "5,776m"], answer: 1 },
  { q: "1年は何週間でしょう（約）？", choices: ["48週間", "50週間", "52週間", "54週間"], answer: 2 },
  { q: "パンダの主食はどれでしょう？", choices: ["笹（竹）", "魚", "肉", "果物だけ"], answer: 0 },
  { q: "地球から一番近い恒星は？", choices: ["月", "火星", "太陽", "金星"], answer: 2 },
  { q: "将棋の駒の数は全部で何枚？", choices: ["20枚", "30枚", "40枚", "50枚"], answer: 2 },
  { q: "英語で「ありがとう」は？", choices: ["Hello", "Thank you", "Sorry", "Please"], answer: 1 },
  { q: "日本の通貨の単位は？", choices: ["ウォン", "ドル", "ユーロ", "円"], answer: 3 },
  { q: "光の速さは約何km/秒？", choices: ["3万km", "30万km", "300万km", "3,000万km"], answer: 1 },
  { q: "人間の骨の数は大人で約何本？", choices: ["106本", "206本", "306本", "406本"], answer: 1 },
  { q: "オリンピックは何年に一度開催される？", choices: ["2年", "3年", "4年", "5年"], answer: 2 },
];

const QUIZ_SCORES_KEY = "webos.party.quizScores.v1";

function readQuizBest(): Record<string, number> {
  try {
    const raw = localStorage.getItem(QUIZ_SCORES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function BuzzerQuiz() {
  const [best, setBest] = useState<Record<string, number>>(readQuizBest);
  const [players, setPlayers] = useState(2);
  const [started, setStarted] = useState(false);
  const [order, setOrder] = useState<number[]>([]);
  const [qIdx, setQIdx] = useState(0);
  const [scores, setScores] = useState<number[]>([]);
  const [buzzer, setBuzzer] = useState<number | null>(null);
  const [lockedOut, setLockedOut] = useState<number[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [answered, setAnswered] = useState(false);
  const [finished, setFinished] = useState(false);

  const start = () => {
    const idxs = QUIZ.map((_, i) => i);
    for (let i = idxs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
    }
    setOrder(idxs.slice(0, 10));
    setScores(new Array<number>(players).fill(0));
    setQIdx(0);
    setBuzzer(null);
    setLockedOut([]);
    setFeedback(null);
    setAnswered(false);
    setFinished(false);
    setStarted(true);
  };

  const persistBest = (finalScores: number[]) => {
    try {
      const prev = readQuizBest();
      finalScores.forEach((s, i) => {
        const key = `player${i + 1}`;
        if (s > (prev[key] ?? -Infinity)) prev[key] = s;
      });
      localStorage.setItem(QUIZ_SCORES_KEY, JSON.stringify(prev));
      setBest(prev);
    } catch {
      /* storage unavailable */
    }
  };

  const question = order.length > 0 ? QUIZ[order[qIdx]] : null;

  const answer = (choice: number) => {
    if (buzzer === null || !question || answered) return;
    if (choice === question.answer) {
      const next = scores.map((s, i) => (i === buzzer ? s + 10 : s));
      setScores(next);
      setFeedback(t("正解！ +10点"));
      setAnswered(true);
    } else {
      const next = scores.map((s, i) => (i === buzzer ? s - 5 : s));
      setScores(next);
      const locked = [...lockedOut, buzzer];
      setLockedOut(locked);
      setBuzzer(null);
      if (locked.length >= players) {
        setFeedback(t("正解は「{answer}」でした", { answer: question.choices[question.answer] }));
        setAnswered(true);
      } else {
        setFeedback(t("不正解… -5点。他の人は押せます"));
      }
    }
  };

  const nextQuestion = () => {
    if (qIdx + 1 >= order.length) {
      setFinished(true);
      persistBest(scores);
      return;
    }
    setQIdx(qIdx + 1);
    setBuzzer(null);
    setLockedOut([]);
    setFeedback(null);
    setAnswered(false);
  };

  if (!started) {
    return (
      <div className="mx-auto flex w-full max-w-lg flex-col gap-4 p-4">
        <div className="flex items-center gap-3">
          <label className="text-sm font-medium">{t("プレイヤー数")}</label>
          <select className={inputCls} value={players} onChange={(e) => setPlayers(Number(e.target.value))}>
            {[2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
        {Array.from({ length: players }, (_, i) => best[`player${i + 1}`]).some(
          (v) => typeof v === "number",
        ) && (
          <div className="rounded-xl bg-black/5 px-4 py-3 dark:bg-white/10">
            <p className="text-sm font-semibold">{t("これまでの最高得点")}</p>
            <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {Array.from({ length: players }, (_, i) => {
                const v = best[`player${i + 1}`];
                return typeof v === "number" ? (
                  <li key={i}>
                    {t("プレイヤー{n}", { n: i + 1 })}: {t("{n}点", { n: v })}
                  </li>
                ) : null;
              })}
            </ul>
          </div>
        )}
        <button type="button" className={btnCls} onClick={start}>
          {t("ゲーム開始")}
        </button>
      </div>
    );
  }

  if (finished) {
    const max = Math.max(...scores);
    const winners = scores.map((s, i) => (s === max ? i : -1)).filter((i) => i >= 0);
    return (
      <div className="mx-auto flex w-full max-w-lg flex-col items-center gap-3 p-4 text-center">
        <h3 className="text-lg font-bold">{t("最終結果")}</h3>
        <p className="text-xl font-bold">
          {winners.length === 1 ? t("優勝はプレイヤー{n}さん！", { n: winners[0] + 1 }) : t("同点です")}
        </p>
        <ul className="flex flex-col gap-1">
          {scores.map((s, i) => (
            <li key={i}>
              {t("プレイヤー{n}", { n: i + 1 })}: {t("{n}点", { n: s })}
              {typeof best[`player${i + 1}`] === "number" && (
                <span className="text-sm text-slate-500 dark:text-slate-400">
                  {" "}
                  ({t("これまでの最高得点")}: {t("{n}点", { n: best[`player${i + 1}`] })})
                </span>
              )}
            </li>
          ))}
        </ul>
        <button type="button" className={btnCls} onClick={start}>
          {t("もう一度遊ぶ")}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{t("問題 {n} / {total}", { n: qIdx + 1, total: order.length })}</span>
        <span className="ml-auto flex gap-2 text-sm">
          {scores.map((s, i) => (
            <span key={i} className="rounded-full bg-black/5 px-2 py-0.5 dark:bg-white/10">
              {t("プレイヤー{n}", { n: i + 1 })}: {s}
            </span>
          ))}
        </span>
      </div>
      <p className="rounded-xl bg-black/5 px-4 py-3 text-lg font-semibold dark:bg-white/10">{question?.q}</p>

      {buzzer === null && !answered && (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("早押し！分かったら自分のボタンを押してください")}</p>
          <div className="grid grid-cols-2 gap-2">
            {scores.map((_, i) => (
              <button
                key={i}
                type="button"
                disabled={lockedOut.includes(i)}
                onClick={() => setBuzzer(i)}
                className="rounded-xl bg-rose-600 px-4 py-4 text-lg font-bold text-white hover:bg-rose-700 disabled:opacity-40"
              >
                {t("プレイヤー{n}", { n: i + 1 })}
              </button>
            ))}
          </div>
        </>
      )}

      {buzzer !== null && question && (
        <>
          <p className="font-medium">{t("プレイヤー{n}さんの回答", { n: buzzer + 1 })}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {question.choices.map((c, i) => (
              <button key={i} type="button" className={cardCls} onClick={() => answer(i)}>
                <span className="font-medium">{c}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {feedback && <p className="text-center font-semibold">{feedback}</p>}
      {answered && (
        <button type="button" className={btnCls} onClick={nextQuestion}>
          {qIdx + 1 >= order.length ? t("最終結果") : t("次の問題へ")}
        </button>
      )}
    </div>
  );
}

/* ================= Hub ================= */

type GameId = "gomoku" | "wolf" | "draw" | "quiz";

export default function PartyApp() {
  const [game, setGame] = useState<GameId | null>(null);

  return (
    <div className="h-full overflow-y-auto bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <header className="flex items-center gap-2 border-b border-black/10 px-4 py-2.5 dark:border-white/10">
        <h1 className="text-base font-bold">{<I18nText jp={"パーティゲーム"} />}</h1>
        {game && (
          <button type="button" className={`${ghostBtnCls} ml-auto`} onClick={() => setGame(null)}>
            <span className="inline-flex items-center gap-1"><LucideGlyph name="chevron-left" size={13} /> {t("ハブに戻る")}</span>
          </button>
        )}
      </header>

      {game === null ? (
        <div className="mx-auto flex max-w-2xl flex-col gap-4 p-5">
          <p className="text-sm text-slate-600 dark:text-slate-300">{t("1台の端末を回して遊ぶ、パス＆プレイのゲーム集です。")}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button type="button" className={cardCls} onClick={() => setGame("gomoku")}>
              <span className="text-lg font-bold">⚫ {t("五目並べ")}</span>
              <span className="text-sm text-slate-500 dark:text-slate-400">{t("先に5つ並べたら勝ち（2人／AI対戦）")}</span>
            </button>
            <button type="button" className={cardCls} onClick={() => setGame("wolf")}>
              <span className="text-lg font-bold">🐺 {t("ワードウルフ")}</span>
              <span className="text-sm text-slate-500 dark:text-slate-400">{t("1人だけ違う言葉。話し合ってウルフを当てよう")}</span>
            </button>
            <button type="button" className={cardCls} onClick={() => setGame("draw")}>
              <span className="inline-flex items-center gap-1.5 text-lg font-bold"><LucideGlyph name="palette" size={18} /> {t("お絵描き伝言")}</span>
              <span className="text-sm text-slate-500 dark:text-slate-400">{t("描く→当てるを繰り返す伝言ゲーム")}</span>
            </button>
            <button type="button" className={cardCls} onClick={() => setGame("quiz")}>
              <span className="inline-flex items-center gap-1.5 text-lg font-bold"><LucideGlyph name="bell" size={18} /> {t("早押しクイズ")}</span>
              <span className="text-sm text-slate-500 dark:text-slate-400">{t("早押しで回答。正解+10点、不正解-5点")}</span>
            </button>
          </div>
        </div>
      ) : game === "gomoku" ? (
        <Gomoku />
      ) : game === "wolf" ? (
        <WordWolf />
      ) : game === "draw" ? (
        <DrawingTel />
      ) : (
        <BuzzerQuiz />
      )}
    </div>
  );
}
