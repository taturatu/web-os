import { useEffect, useRef, useState } from "react";
import { BTN, BTN2, H, ROOT, beep, useLocal } from "./shared";

/* ---------------- 五目並べ ---------------- */
const G_SIZE = 15;
function gomokuScore(board: (0 | 1 | 2)[][], r: number, c: number, player: number): number {
  const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
  let score = 0;
  for (const [dr, dc] of dirs) {
    let count = 1, open = 0;
    for (const s of [1, -1]) {
      let rr = r + dr * s, cc = c + dc * s;
      while (rr >= 0 && rr < G_SIZE && cc >= 0 && cc < G_SIZE && board[rr][cc] === player) { count++; rr += dr * s; cc += dc * s; }
      if (rr >= 0 && rr < G_SIZE && cc >= 0 && cc < G_SIZE && board[rr][cc] === 0) open++;
    }
    score += count >= 5 ? 100000 : count === 4 ? (open === 2 ? 10000 : 1000) : count === 3 ? (open === 2 ? 500 : 60) : count === 2 ? (open === 2 ? 40 : 8) : 1;
  }
  return score;
}
function gomokuWinner(board: (0 | 1 | 2)[][]): number {
  for (let r = 0; r < G_SIZE; r++) for (let c = 0; c < G_SIZE; c++) {
    const v = board[r][c];
    if (!v) continue;
    for (const [dr, dc] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      let ok = true;
      for (let k = 1; k < 5; k++) {
        const rr = r + dr * k, cc = c + dc * k;
        if (rr < 0 || rr >= G_SIZE || cc < 0 || cc >= G_SIZE || board[rr][cc] !== v) { ok = false; break; }
      }
      if (ok) return v;
    }
  }
  return 0;
}
export function GomokuApp() {
  const [board, setBoard] = useState<(0 | 1 | 2)[][]>(() => Array.from({ length: G_SIZE }, () => Array(G_SIZE).fill(0)));
  const [over, setOver] = useState("");
  const place = (r: number, c: number) => {
    if (over || board[r][c]) return;
    const b = board.map((row) => [...row]);
    b[r][c] = 1;
    if (gomokuWinner(b) === 1) { setBoard(b); setOver("🎉 あなたの勝ち！"); return; }
    if (b.every((row) => row.every((v) => v !== 0))) { setBoard(b); setOver("引き分けです"); return; }
    // AI
    let best = -1, br = -1, bc = -1;
    for (let rr = 0; rr < G_SIZE; rr++) for (let cc = 0; cc < G_SIZE; cc++) {
      if (b[rr][cc]) continue;
      const s = gomokuScore(b, rr, cc, 2) * 1.0 + gomokuScore(b, rr, cc, 1) * 0.9 + Math.random() * 2;
      if (s > best) { best = s; br = rr; bc = cc; }
    }
    if (br >= 0) b[br][bc] = 2;
    setBoard(b);
    if (gomokuWinner(b) === 2) setOver("CPUの勝ち…もう一度！");
    else if (b.every((row) => row.every((v) => v !== 0))) setOver("引き分けです");
  };
  return (
    <div className={ROOT}>
      <div className={H}>⚫ 五目並べ（vs CPU）</div>
      <div className="flex items-center gap-3">
        <span className="text-sm">あなた＝黒。5つ並べれば勝ち。</span>
        <button className={BTN2} onClick={() => { setBoard(Array.from({ length: G_SIZE }, () => Array(G_SIZE).fill(0))); setOver(""); }}>リセット</button>
        {over && <span className="font-bold">{over}</span>}
      </div>
      {/* 15×15は390px幅ではセル約23pxが物理上限のため tap-dense（基盤の最小高さ40pxで盤面が縦に崩壊するのを防ぐ）。セルは幅いっぱいになる最大サイズにした */}
      <div className="tap-dense mx-auto grid w-fit max-w-full gap-0 overflow-x-auto rounded bg-amber-200 p-1" style={{ gridTemplateColumns: `repeat(${G_SIZE}, 23px)` }}>
        {board.map((row, r) => row.map((v, c) => (
          <button key={`${r}-${c}`} onClick={() => place(r, c)} className="flex h-[23px] w-[23px] items-center justify-center border border-amber-700/40">
            {v !== 0 && <span className={`h-[18px] w-[18px] rounded-full ${v === 1 ? "bg-slate-900" : "bg-white ring-1 ring-slate-400"}`} />}
          </button>
        )))}
      </div>
    </div>
  );
}

/* ---------------- 四目並べ ---------------- */
function c4Winner(b: (0 | 1 | 2)[][]): number {
  for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) {
    const v = b[r][c];
    if (!v) continue;
    for (const [dr, dc] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      let ok = true;
      for (let k = 1; k < 4; k++) {
        const rr = r + dr * k, cc = c + dc * k;
        if (rr < 0 || rr >= 6 || cc < 0 || cc >= 7 || b[rr][cc] !== v) { ok = false; break; }
      }
      if (ok) return v;
    }
  }
  return 0;
}
function c4Drop(b: (0 | 1 | 2)[][], col: number, player: 1 | 2): number {
  for (let r = 5; r >= 0; r--) if (!b[r][col]) { b[r][col] = player; return r; }
  return -1;
}
export function Connect4App() {
  const [board, setBoard] = useState<(0 | 1 | 2)[][]>(() => Array.from({ length: 6 }, () => Array(7).fill(0)));
  const [over, setOver] = useState("");
  const drop = (col: number) => {
    if (over) return;
    const b = board.map((row) => [...row]);
    if (c4Drop(b, col, 1) < 0) return;
    if (c4Winner(b) === 1) { setBoard(b); setOver("🎉 あなたの勝ち！"); return; }
    if (b[0].every((v) => v !== 0)) { setBoard(b); setOver("引き分けです"); return; }
    // AI: win > block > center-ish random
    let chosen = -1;
    for (const player of [2, 1] as const) {
      for (let c = 0; c < 7; c++) {
        const t = b.map((row) => [...row]);
        if (c4Drop(t, c, player) >= 0 && c4Winner(t) === player) { chosen = c; break; }
      }
      if (chosen >= 0) break;
    }
    if (chosen < 0) {
      const open = [3, 2, 4, 1, 5, 0, 6].filter((c) => !b[0][c]);
      if (open.length) chosen = open[Math.floor(Math.random() * open.length)];
    }
    if (chosen >= 0) c4Drop(b, chosen, 2);
    setBoard(b);
    if (c4Winner(b) === 2) setOver("CPUの勝ち…");
    else if (b[0].every((v) => v !== 0)) setOver("引き分けです");
  };
  return (
    <div className={ROOT}>
      <div className={H}>🔴 四目並べ（vs CPU）</div>
      <div className="flex items-center gap-3">
        <span className="text-sm">あなた＝赤。列をクリックして落下。縦・横・斜め4つで勝ち。</span>
        <button className={BTN2} onClick={() => { setBoard(Array.from({ length: 6 }, () => Array(7).fill(0))); setOver(""); }}>リセット</button>
        {over && <span className="font-bold">{over}</span>}
      </div>
      <div className="mx-auto grid w-fit max-w-full grid-cols-7 gap-1 rounded bg-sky-800 p-2">
        {board.map((row, r) => row.map((v, c) => (
          <button key={`${r}-${c}`} onClick={() => drop(c)} className={`h-11 w-11 rounded-full ${v === 1 ? "bg-rose-500" : v === 2 ? "bg-amber-400" : "bg-slate-100"}`} />
        )))}
      </div>
    </div>
  );
}

/* ---------------- フラッピー風 ---------------- */
export function FlappyApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const state = useRef({ y: 150, v: 0, pipes: [] as { x: number; gap: number }[], score: 0, alive: false, started: false });
  const [score, setScore] = useState(0);
  const [best, setBest] = useLocal("webos.flappy.best", 0);
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const loop = () => {
      const s = state.current;
      if (s.started && s.alive) {
        s.v += 0.45;
        s.y += s.v;
        for (const p of s.pipes) p.x -= 2.4;
        if (s.pipes.length === 0 || s.pipes[s.pipes.length - 1].x < 220) s.pipes.push({ x: 360, gap: 60 + Math.random() * 140 });
        s.pipes = s.pipes.filter((p) => p.x > -50);
        for (const p of s.pipes) {
          if (p.x < 62 && p.x > 18 && (s.y - 12 < p.gap || s.y + 12 > p.gap + 110)) s.alive = false;
          if (Math.abs(p.x - 40) < 1.3) { s.score++; setScore(s.score); beep(1320, 0.07); }
        }
        if (s.y > 310 || s.y < 0) s.alive = false;
        if (!s.alive) {
          setBest((b) => Math.max(b, s.score));
        }
      }
      ctx.fillStyle = "#0ea5e9";
      ctx.fillRect(0, 0, 360, 320);
      ctx.fillStyle = "#0369a1";
      for (const p of s.pipes) {
        ctx.fillRect(p.x, 0, 46, p.gap);
        ctx.fillRect(p.x, p.gap + 110, 46, 320 - p.gap - 110);
      }
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.arc(50, s.y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "bold 20px sans-serif";
      ctx.fillText(String(s.score), 170, 30);
      if (!s.started) { ctx.font = "16px sans-serif"; ctx.fillText("クリック / スペースでスタート", 70, 160); }
      if (s.started && !s.alive) { ctx.font = "bold 22px sans-serif"; ctx.fillText("GAME OVER", 110, 150); ctx.font = "14px sans-serif"; ctx.fillText("クリックでリトライ", 120, 180); }
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);
  const flap = () => {
    const s = state.current;
    if (!s.started) { s.started = true; s.alive = true; }
    if (!s.alive) { s.y = 150; s.v = 0; s.pipes = []; s.score = 0; setScore(0); s.alive = true; return; }
    s.v = -7.5;
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.code === "Space") { e.preventDefault(); flap(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className={ROOT}>
      <div className={H}>🐤 フラッピー風ゲーム</div>
      <canvas ref={canvasRef} width={360} height={320} className="mx-auto h-auto w-full max-w-[360px] cursor-pointer rounded" onPointerDown={flap} />
      <button className="mx-auto w-full max-w-[360px] rounded-xl bg-amber-500 py-4 text-lg font-bold text-slate-900 active:bg-amber-400" onPointerDown={flap}>🐤 羽ばたく（タップ）</button>
      <div className="text-center text-sm text-slate-400">スコア {score}／ベスト {best}（キャンバスやボタンへのタップで羽ばたく）</div>
    </div>
  );
}

/* ---------------- ポン ---------------- */
export function PongApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({ bx: 200, by: 130, vx: 3, vy: 2, py: 100, cy: 100, ps: 0, cs: 0, on: false, winner: "" });
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const loop = () => {
      const s = st.current;
      if (s.on) {
        s.bx += s.vx;
        s.by += s.vy;
        if (s.by < 6 || s.by > 254) s.vy *= -1;
        s.cy = Math.max(0, Math.min(200, s.cy + Math.sign(s.by - (s.cy + 30)) * 2.4));
        if (s.bx < 16 && s.vx < 0 && s.by > s.py && s.by < s.py + 60) { s.vx = Math.abs(s.vx) * 1.03; beep(660, 0.05); }
        if (s.bx > 384 && s.vx > 0 && s.by > s.cy && s.by < s.cy + 60) { s.vx = -Math.abs(s.vx) * 1.03; beep(660, 0.05); }
        if (s.bx < 0) { s.cs++; s.bx = 200; s.by = 130; s.vx = 3; if (s.cs >= 10) { s.winner = "CPUの勝ち…"; s.on = false; } }
        if (s.bx > 400) { s.ps++; s.bx = 200; s.by = 130; s.vx = -3; if (s.ps >= 10) { s.winner = "🎉 あなたの勝ち！"; s.on = false; } }
      }
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, 400, 260);
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(6, s.py, 8, 60);
      ctx.fillRect(386, s.cy, 8, 60);
      ctx.beginPath();
      ctx.arc(s.bx, s.by, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = "bold 22px monospace";
      ctx.fillText(`${s.ps} : ${s.cs}`, 175, 28);
      if (s.winner) { ctx.font = "bold 24px sans-serif"; ctx.fillText(s.winner, 110, 130); ctx.font = "14px sans-serif"; ctx.fillText("クリックで再戦", 150, 160); }
      else if (!s.on) { ctx.font = "14px sans-serif"; ctx.fillText("クリックで開始（10点先取）", 115, 160); }
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className={ROOT}>
      <div className={H}>🏓 ポン（vs CPU）</div>
      <canvas ref={canvasRef} width={400} height={260} className="mx-auto h-auto w-full max-w-[400px] touch-none rounded"
        onPointerMove={(e) => { const rect = e.currentTarget.getBoundingClientRect(); st.current.py = Math.max(0, Math.min(200, ((e.clientY - rect.top) / rect.height) * 260 - 30)); }}
        onPointerDown={() => { const s = st.current; if (s.winner) { s.ps = 0; s.cs = 0; s.bx = 200; s.by = 130; s.vx = 3; s.vy = 2; s.winner = ""; s.on = true; } else s.on = !s.on; }} />
      <div className="text-center text-sm text-slate-400">マウス／指で左パドルを移動。クリックで開始・停止。10点先取で勝ち。</div>
    </div>
  );
}

/* ---------------- もぐらたたき ---------------- */
export function MoleApp() {
  const [active, setActive] = useState(-1);
  const [score, setScore] = useState(0);
  const [left, setLeft] = useState(0);
  const [finished, setFinished] = useState(false);
  const [best, setBest] = useLocal("webos.mole.best", 0);
  const timers = useRef<number[]>([]);
  const running = left > 0;
  const start = () => {
    timers.current.forEach(clearInterval);
    setScore(0);
    setLeft(30);
    setFinished(false);
    const spawn = window.setInterval(() => setActive(Math.floor(Math.random() * 9)), 750);
    const count = window.setInterval(() => setLeft((v) => {
      if (v <= 1) { clearInterval(spawn); clearInterval(count); setActive(-1); setFinished(true); return 0; }
      return v - 1;
    }), 1000);
    timers.current = [spawn, count];
  };
  useEffect(() => () => timers.current.forEach(clearInterval), []);
  useEffect(() => { if (finished) setBest((b) => Math.max(b, score)); }, [finished, score]);
  return (
    <div className={ROOT}>
      <div className={H}>🔨 もぐらたたき（30秒）</div>
      <div className="flex flex-wrap items-center gap-3">
        <button className={BTN} onClick={start} disabled={running}>スタート</button>
        <span>残り {left} 秒</span><span>スコア {score}</span><span className="text-slate-400">ベスト {best}</span>
        {finished && <span className="font-bold text-emerald-300">終了！スコア {score}</span>}
      </div>
      <div className="mx-auto grid w-full max-w-[340px] grid-cols-3 gap-2">
        {Array.from({ length: 9 }, (_, i) => (
          <button key={i} onPointerDown={() => { if (active === i) { setScore((s) => s + 1); setActive(-1); beep(880, 0.06); } }}
            className={`flex h-20 items-center justify-center rounded-xl text-4xl ${active === i ? "bg-amber-600" : "bg-slate-800"}`}>
            {active === i ? "🦔" : "🕳️"}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------- スロット ---------------- */
const SLOT_SYMS = ["🍒", "🍋", "🔔", "⭐", "💎", "7️⃣"];
export function SlotsApp() {
  const [reels, setReels] = useState(["🍒", "🍋", "🔔"]);
  const [credits, setCredits] = useLocal("webos.slots.credits", 100);
  const [msg, setMsg] = useState("スピン1回 = 10クレジット");
  const [spinning, setSpinning] = useState(false);
  const timers = useRef<number[]>([]);
  useEffect(() => () => { timers.current.forEach((t) => { clearInterval(t); clearTimeout(t); }); }, []);
  const spin = () => {
    if (spinning || credits < 10) return;
    setCredits((c) => c - 10);
    setSpinning(true);
    setMsg("…");
    const final = [0, 1, 2].map(() => SLOT_SYMS[Math.floor(Math.random() * SLOT_SYMS.length)]);
    [0, 1, 2].forEach((i) => {
      const iv = window.setInterval(() => {
        setReels((p) => p.map((r, j) => j === i ? SLOT_SYMS[Math.floor(Math.random() * SLOT_SYMS.length)] : r));
      }, 80);
      timers.current.push(iv);
      timers.current.push(window.setTimeout(() => {
        clearInterval(iv);
        setReels((p) => p.map((r, j) => j === i ? final[i] : r));
        if (i === 2) {
          setSpinning(false);
          const [a, b, c] = final;
          let win = 0;
          if (a === b && b === c) win = a === "7️⃣" ? 777 : a === "💎" ? 300 : 100;
          else if (a === b || b === c || a === c) win = 20;
          if (win) { setCredits((cr) => cr + win); setMsg(`🎉 ${win} クレジット獲得！`); beep(1040, 0.2); }
          else setMsg("はずれ…");
        }
      }, 500 + i * 400));
    });
  };
  return (
    <div className={ROOT}>
      <div className={H}>🎰 スロットマシン</div>
      <div className="text-center">
        <div className="mb-1 text-sm text-slate-400">クレジット：{credits}</div>
        <div className="flex justify-center gap-2 text-5xl sm:text-6xl">
          {reels.map((r, i) => <span key={i} className="rounded bg-slate-800 px-3 py-3 sm:px-4">{r}</span>)}
        </div>
        <div className="mt-2 h-6">{msg}</div>
        <button className={BTN} onClick={spin} disabled={spinning || credits < 10}>スピン（10）</button>
        {credits < 10 && <button className={`${BTN2} ml-2`} onClick={() => setCredits(100)}>クレジット補充</button>}
      </div>
      <p className="text-center text-xs text-slate-500">3つ揃い：7️⃣=777／💎=300／他=100、2つ揃い=20</p>
    </div>
  );
}

/* ---------------- ブラックジャック ---------------- */
type BJCard = { s: string; v: number; label: string };
function bjDeck(): BJCard[] {
  const suits = ["♠", "♥", "♦", "♣"];
  const cards: BJCard[] = [];
  for (const s of suits) for (let n = 1; n <= 13; n++) {
    cards.push({ s, v: Math.min(n, 10), label: n === 1 ? "A" : n === 11 ? "J" : n === 12 ? "Q" : n === 13 ? "K" : String(n) });
  }
  return cards.sort(() => Math.random() - 0.5);
}
function bjScore(hand: BJCard[]): number {
  let total = hand.reduce((sum, c) => sum + c.v, 0);
  let aces = hand.filter((c) => c.label === "A").length;
  while (total + 10 <= 21 && aces > 0) { total += 10; aces--; }
  return total;
}
export function BlackjackApp() {
  const [deck, setDeck] = useState<BJCard[]>([]);
  const [player, setPlayer] = useState<BJCard[]>([]);
  const [dealer, setDealer] = useState<BJCard[]>([]);
  const [phase, setPhase] = useState<"idle" | "play" | "done">("idle");
  const [msg, setMsg] = useState("配るボタンで開始");
  const [wins, setWins] = useLocal("webos.blackjack.wins", 0);
  const [games, setGames] = useLocal("webos.blackjack.games", 0);
  const deal = () => {
    const d = bjDeck();
    setPlayer([d[0], d[2]]);
    setDealer([d[1], d[3]]);
    setDeck(d.slice(4));
    setPhase("play");
    setMsg("ヒットかスタンドを選んでください");
  };
  const hit = () => {
    if (!deck.length) return;
    const p = [...player, deck[0]];
    setPlayer(p);
    setDeck(deck.slice(1));
    if (bjScore(p) > 21) { setPhase("done"); setMsg("バースト…ディーラーの勝ち"); setGames((g) => g + 1); }
  };
  const stand = () => {
    const d = [...dealer];
    const rest = [...deck];
    while (bjScore(d) < 17 && rest.length) d.push(rest.shift()!);
    setDealer(d);
    setDeck(rest);
    setPhase("done");
    setGames((g) => g + 1);
    const ps = bjScore(player), ds = bjScore(d);
    if (ds > 21) { setMsg("ディーラーがバースト！あなたの勝ち 🎉"); setWins((w) => w + 1); }
    else if (ps > ds) { setMsg("あなたの勝ち 🎉"); setWins((w) => w + 1); }
    else if (ps < ds) setMsg("ディーラーの勝ち");
    else setMsg("引き分け（プッシュ）");
  };
  const Hand = ({ cards, hideSecond }: { cards: BJCard[]; hideSecond?: boolean }) => (
    <div className="flex flex-wrap gap-1">
      {cards.map((c, i) => (
        <span key={i} className={`flex h-16 w-12 items-center justify-center rounded bg-white font-mono text-lg font-bold ${c.s === "♥" || c.s === "♦" ? "text-rose-600" : "text-slate-900"}`}>
          {hideSecond && i === 1 ? "?" : `${c.label}${c.s}`}
        </span>
      ))}
    </div>
  );
  return (
    <div className={ROOT}>
      <div className={H}>🃏 ブラックジャック</div>
      <div className="text-sm text-slate-400">戦績：{wins} 勝 / {games} 戦</div>
      <div>
        <div className="mb-1 text-xs text-slate-400">ディーラー {phase === "done" ? `（${bjScore(dealer)}）` : ""}</div>
        <Hand cards={dealer} hideSecond={phase === "play"} />
      </div>
      <div>
        <div className="mb-1 text-xs text-slate-400">あなた（{player.length ? bjScore(player) : 0}）</div>
        <Hand cards={player} />
      </div>
      <div className="text-lg">{msg}</div>
      <div className="flex gap-2">
        {phase !== "play" && <button className={BTN} onClick={deal}>カードを配る</button>}
        {phase === "play" && <><button className={BTN} onClick={hit}>ヒット</button><button className={BTN2} onClick={stand}>スタンド</button></>}
      </div>
    </div>
  );
}

/* ---------------- ハイ＆ロー ---------------- */
const SUITS = ["♠", "♥", "♦", "♣"];
function drawCard(exclude: string[]): { label: string; suit: string; rank: number } {
  for (;;) {
    const rank = 1 + Math.floor(Math.random() * 13);
    const suit = SUITS[Math.floor(Math.random() * 4)];
    const label = rank === 1 ? "A" : rank === 11 ? "J" : rank === 12 ? "Q" : rank === 13 ? "K" : String(rank);
    const key = `${rank}-${suit}`;
    if (!exclude.includes(key)) return { label, suit, rank };
  }
}
export function HighLowApp() {
  const [cur, setCur] = useState(() => drawCard([]));
  const [used, setUsed] = useState<string[]>([]);
  const [streak, setStreak] = useState(0);
  const [best, setBest] = useLocal("webos.highlow.best", 0);
  const [msg, setMsg] = useState("次のカードは高い？低い？");
  const guess = (high: boolean) => {
    const exhausted = used.length >= 51;
    const next = drawCard(exhausted ? [`${cur.rank}-${cur.suit}`] : [...used, `${cur.rank}-${cur.suit}`]);
    const ok = high ? next.rank >= cur.rank : next.rank <= cur.rank;
    if (ok) {
      const ns = streak + 1;
      setStreak(ns);
      setMsg(`⭕ ${next.label}！ ${ns}連勝中`);
      if (ns > best) setBest(ns);
      beep(980, 0.1);
    } else {
      setMsg(`❌ ${next.label} でした…連勝ストップ`);
      setStreak(0);
      beep(220, 0.25, "sawtooth");
    }
    setUsed(exhausted ? [] : [...used, `${cur.rank}-${cur.suit}`]);
    setCur(next);
  };
  const CardView = ({ rank, suit, label }: { rank: number; suit: string; label: string }) => (
    <span className={`flex h-28 w-20 items-center justify-center rounded-lg bg-white font-mono text-3xl font-bold ${suit === "♥" || suit === "♦" ? "text-rose-600" : "text-slate-900"}`}>{label}{suit}<span className="sr-only">{rank}</span></span>
  );
  return (
    <div className={ROOT}>
      <div className={H}>🎴 ハイ＆ロー</div>
      <div className="flex flex-col items-center gap-4 py-2">
        <CardView {...cur} />
        <div>{msg}</div>
        <div className="text-sm text-slate-400">連勝 {streak}／ベスト {best}（同じ数字は当たり扱い）</div>
        <div className="flex gap-2">
          <button className={BTN} onClick={() => guess(true)}>⬆ 高い（HIGH）</button>
          <button className={BTN} onClick={() => guess(false)}>⬇ 低い（LOW）</button>
        </div>
      </div>
    </div>
  );
}
