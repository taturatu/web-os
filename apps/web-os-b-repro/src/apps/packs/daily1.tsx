import { useEffect, useRef, useState } from "react";
import { BTN, BTN2, H, IN, LBL, ROOT, beep, useLocal } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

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
export function SokobanApp() {
  const phone = usePhoneLayout();
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const [levelIdx, setLevelIdx] = useState(0);
  const [state, setState] = useState<SokState>(() => parseLevel(LEVELS[0]));
  const [history, setHistory] = useState<SokState[]>([]);
  const [moves, setMoves] = useState(0);
  const [best, setBest] = useLocal<Record<string, number>>("webos.sokoban.best", {});
  const rows = LEVELS[levelIdx];
  const height = rows.length, width = Math.max(...rows.map((r) => r.length));
  const won = [...state.goals].every((g) => state.boxes.has(g)) && state.goals.size > 0;
  useEffect(() => {
    if (won) {
      beep(880, 0.15); beep(1174, 0.2, "sine", 0.15, 0.15);
      setBest((b) => {
        const cur = b[String(levelIdx)];
        return cur && cur <= moves ? b : { ...b, [String(levelIdx)]: moves };
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won]);
  const load = (idx: number) => { setLevelIdx(idx); setState(parseLevel(LEVELS[idx])); setHistory([]); setMoves(0); };
  const move = (dx: number, dy: number) => {
    if (won) return;
    const [px, py] = state.player.split(",").map(Number);
    const nx = px + dx; const ny = py + dy;
    const nk = keyOf(nx, ny);
    if (state.walls.has(nk)) return;
    let boxes = state.boxes;
    if (boxes.has(nk)) {
      const bx = nx + dx; const by = ny + dy;
      const bk = keyOf(bx, by);
      if (state.walls.has(bk) || boxes.has(bk)) return;
      boxes = new Set(boxes); boxes.delete(nk); boxes.add(bk);
    }
    setHistory((h) => [...h.slice(-99), state]);
    setState({ ...state, boxes, player: nk });
    setMoves((m) => m + 1);
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1)); setState(prev); setMoves((m) => Math.max(0, m - 1));
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
      const d = map[e.key];
      if (d) { e.preventDefault(); move(d[0], d[1]); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <div className={ROOT}>
      <div className={H}>📦 倉庫番</div>
      <div className="flex flex-wrap items-center gap-2">
        {LEVELS.map((_, i) => (
          <button key={i} className={i === levelIdx ? BTN : BTN2} onClick={() => load(i)}>レベル{i + 1}{best[String(i)] ? `（最少${best[String(i)]}手）` : ""}</button>
        ))}
        <button className={BTN2} onClick={() => load(levelIdx)}>↺ リセット</button>
        <button className={BTN2} onClick={undo} disabled={!history.length}>↩ 戻す</button>
        <span className="text-sm">{moves} 手</span>
        {won && <span className="font-bold text-emerald-300">🎉 クリア！</span>}
      </div>
      <div
        className={`mx-auto grid w-fit gap-0.5 ${phone ? "touch-none" : ""}`}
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
          const cell = state.walls.has(k) ? "🧱" : state.player === k ? "🧑" : state.boxes.has(k) ? (state.goals.has(k) ? "✅" : "📦") : state.goals.has(k) ? "🎯" : "";
          return <div key={k} className={`flex ${phone ? "h-8 w-8 text-base" : "h-9 w-9 text-lg"} items-center justify-center rounded ${state.goals.has(k) && !state.boxes.has(k) ? "bg-amber-900/40" : "bg-slate-800"}`}>{cell}</div>;
        }))}
      </div>
      <div className="mx-auto grid w-fit grid-cols-3 gap-1">
        <span /><button className={BTN2} onClick={() => move(0, -1)}>↑</button><span />
        <button className={BTN2} onClick={() => move(-1, 0)}>←</button><button className={BTN2} onClick={() => move(0, 1)}>↓</button><button className={BTN2} onClick={() => move(1, 0)}>→</button>
      </div>
      <p className="text-center text-xs text-slate-500">箱を全部🎯の上へ運ぼう。下の十字キーや盤面のスワイプでも動けます（矢印キー／WASDも可）。箱は押すだけ（引けない）ので詰まったら「戻す」かリセット。</p>
    </div>
  );
}

/* ---------------- 買い物リスト ---------------- */
interface ShopItem { id: number; name: string; qty: number; price: number; checked: boolean }
export function ShoppingListApp() {
  const phone = usePhoneLayout();
  const [items, setItems] = useLocal<ShopItem[]>("webos.shoppinglist", [
    { id: 1, name: "牛乳", qty: 1, price: 220, checked: false },
    { id: 2, name: "卵 10個", qty: 1, price: 280, checked: false },
  ]);
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1");
  const [price, setPrice] = useState("");
  const total = items.reduce((s, i) => s + i.qty * i.price, 0);
  const bought = items.filter((i) => i.checked).reduce((s, i) => s + i.qty * i.price, 0);
  const add = () => {
    if (!name.trim()) return;
    setItems((p) => [...p, { id: Date.now(), name: name.trim(), qty: Math.max(1, parseInt(qty) || 1), price: Math.max(0, parseInt(price) || 0), checked: false }]);
    setName(""); setQty("1"); setPrice("");
  };
  return (
    <div className={ROOT}>
      <div className={H}>🛒 買い物リスト</div>
      <div className="flex flex-wrap gap-2">
        <input className={`${IN} min-w-32 flex-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder="品名（例：納豆）" onKeyDown={(e) => e.key === "Enter" && add()} />
        <input className={`${IN} w-20`} type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} placeholder="個数" />
        <input className={`${IN} w-24`} type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="単価(円)" />
        <button className={BTN} onClick={add}>追加</button>
      </div>
      <div className="flex flex-col gap-1">
        {items.length === 0 && <p className="text-sm text-slate-400">リストは空です。上の欄から追加してください。</p>}
        {items.map((i) => (
          <div key={i.id} className="flex items-center gap-2 rounded bg-slate-800 px-3 py-2">
            <input type="checkbox" checked={i.checked} onChange={() => setItems((p) => p.map((x) => x.id === i.id ? { ...x, checked: !x.checked } : x))} className="h-4 w-4" />
            <span className={`flex-1 ${i.checked ? "text-slate-500 line-through" : ""}`}>{i.name} ×{i.qty}</span>
            <span className="font-mono text-sm">{i.price ? `¥${(i.qty * i.price).toLocaleString()}` : "―"}</span>
            <button className={`text-rose-400 ${phone ? "px-3 text-lg" : ""}`} aria-label={`${i.name}を削除`} onClick={() => setItems((p) => p.filter((x) => x.id !== i.id))}>✕</button>
          </div>
        ))}
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-3 border-t border-slate-700 pt-2 text-sm">
        <span>合計見込み <b className="text-lg">¥{total.toLocaleString()}</b></span>
        <span className="text-slate-400">購入済み ¥{bought.toLocaleString()} ／ 残り ¥{(total - bought).toLocaleString()}</span>
        <button className={BTN2} onClick={() => setItems((p) => p.filter((i) => !i.checked))}>購入済みを消す</button>
        <button className={BTN2} onClick={() => setItems([])}>全消去</button>
      </div>
    </div>
  );
}

/* ---------------- インターバルタイマー ---------------- */
export function IntervalTimerApp() {
  const [workSec, setWorkSec] = useLocal("webos.interval.work", 30);
  const [restSec, setRestSec] = useLocal("webos.interval.rest", 10);
  const [rounds, setRounds] = useLocal("webos.interval.rounds", 8);
  const [phase, setPhase] = useState<"idle" | "work" | "rest" | "done">("idle");
  const [round, setRound] = useState(1);
  const [remain, setRemain] = useState(workSec);
  const [running, setRunning] = useState(false);
  const endAt = useRef(0);
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const roundRef = useRef(round); roundRef.current = round;
  const startPhase = (p: "work" | "rest", r: number, dur: number) => {
    setPhase(p); setRound(r); setRemain(dur); endAt.current = Date.now() + dur * 1000; setRunning(true);
  };
  const start = () => startPhase("work", 1, workSec);
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => {
      const left = Math.max(0, Math.round((endAt.current - Date.now()) / 1000));
      setRemain(left);
      if (left > 0) return;
      // phase transition
      if (phaseRef.current === "work") {
        beep(660, 0.15);
        if (roundRef.current >= rounds) { setPhase("done"); setRunning(false); beep(880, 0.3, "sine", 0.15, 0.1); }
        else startPhase("rest", roundRef.current, restSec);
      } else if (phaseRef.current === "rest") {
        beep(990, 0.15);
        startPhase("work", roundRef.current + 1, workSec);
      }
    }, 200);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, rounds, workSec, restSec]);
  const pauseResume = () => {
    if (running) { setRunning(false); }
    else if (phase === "work" || phase === "rest") { endAt.current = Date.now() + remain * 1000; setRunning(true); }
  };
  const reset = () => { setRunning(false); setPhase("idle"); setRound(1); setRemain(workSec); };
  const totalPhases = rounds * 2 - 1;
  const donePhases = phase === "done" ? totalPhases : phase === "idle" ? 0 : (round - 1) * 2 + (phase === "rest" ? 1 : 0);
  return (
    <div className={ROOT}>
      <div className={H}>🏃 インターバルタイマー</div>
      <div className="flex flex-wrap gap-3">
        <label className={LBL}>運動（秒）<input className={IN} type="number" min={1} value={workSec} disabled={running} onChange={(e) => { setWorkSec(Math.max(1, parseInt(e.target.value) || 1)); if (phase === "idle") setRemain(Math.max(1, parseInt(e.target.value) || 1)); }} /></label>
        <label className={LBL}>休憩（秒）<input className={IN} type="number" min={0} value={restSec} disabled={running} onChange={(e) => setRestSec(Math.max(0, parseInt(e.target.value) || 0))} /></label>
        <label className={LBL}>ラウンド数<input className={IN} type="number" min={1} value={rounds} disabled={running} onChange={(e) => setRounds(Math.max(1, parseInt(e.target.value) || 1))} /></label>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-2">
        <div className={`text-xl font-bold ${phase === "work" ? "text-emerald-300" : phase === "rest" ? "text-sky-300" : "text-slate-300"}`}>
          {phase === "idle" ? "待機中" : phase === "work" ? `💪 運動中（${round}/${rounds}）` : phase === "rest" ? `💤 休憩（${round}/${rounds}）` : "🎉 完了！おつかれさま"}
        </div>
        <div className="font-mono text-7xl font-bold">{Math.floor(remain / 60)}:{String(remain % 60).padStart(2, "0")}</div>
        <div className="h-2 w-64 overflow-hidden rounded bg-slate-800"><div className="h-full bg-sky-500 transition-all" style={{ width: `${(donePhases / totalPhases) * 100}%` }} /></div>
        <div className="flex gap-2">
          {phase === "idle" || phase === "done" ? <button className={BTN} onClick={start}>▶ スタート</button> : <button className={BTN} onClick={pauseResume}>{running ? "⏸ 一時停止" : "▶ 再開"}</button>}
          <button className={BTN2} onClick={reset}>↺ リセット</button>
        </div>
      </div>
      <p className="text-center text-xs text-slate-500">フェーズが切り替わると音が鳴ります。設定は自動保存されます。</p>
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
export function CipherApp() {
  const [mode, setMode] = useState<"caesar" | "rot13" | "atbash" | "reverse" | "vigenere">("caesar");
  const [input, setInput] = useState("Hello, Web OS!");
  const [shift, setShift] = useState(3);
  const [key, setKey] = useState("KEY");
  const [decode, setDecode] = useState(false);
  const [copied, setCopied] = useState("");
  const output = mode === "caesar" ? caesar(input, decode ? -shift : shift)
    : mode === "rot13" ? caesar(input, 13)
    : mode === "atbash" ? atbash(input)
    : mode === "reverse" ? [...input].reverse().join("")
    : vigenere(input, key, decode);
  const TA = "min-h-24 w-full rounded bg-slate-900 p-2 text-sm text-slate-100 outline-none ring-1 ring-slate-700 focus:ring-sky-500";
  return (
    <div className={ROOT}>
      <div className={H}>🕵️ 暗号ツール</div>
      <div className="flex flex-wrap gap-2">
        {([["caesar", "シーザー"], ["rot13", "ROT13"], ["atbash", "アトバシュ"], ["reverse", "逆順"], ["vigenere", "ヴィジュネル"]] as const).map(([m, label]) => (
          <button key={m} className={mode === m ? BTN : BTN2} onClick={() => setMode(m)}>{label}</button>
        ))}
        <label className="ml-2 flex items-center gap-1 text-sm"><input type="checkbox" checked={decode} onChange={(e) => setDecode(e.target.checked)} /> 復号する</label>
      </div>
      {mode === "caesar" && <label className={LBL}>ずらす数：{shift}<input type="range" min={1} max={25} value={shift} onChange={(e) => setShift(parseInt(e.target.value))} /></label>}
      {mode === "vigenere" && <label className={LBL}>鍵（英字）<input className={IN} value={key} onChange={(e) => setKey(e.target.value)} /></label>}
      {(mode === "rot13" || mode === "atbash" || mode === "reverse") && <p className="text-xs text-slate-500">この方式は暗号化と復号が同じ操作です（「復号する」は無効）。</p>}
      <label className={LBL}>入力<textarea className={TA} value={input} onChange={(e) => setInput(e.target.value)} /></label>
      <label className={LBL}>出力<textarea className={TA} readOnly value={output} /></label>
      <div className="flex items-center gap-2">
        <button className={BTN} onClick={async () => { try { await navigator.clipboard.writeText(output); setCopied("コピーしました"); } catch { setCopied("コピーに失敗しました"); } }}>📋 出力をコピー</button>
        <button className={BTN2} onClick={() => { setInput(output); setDecode((d) => !d); }}>出力を入力へ（反転）</button>
        {copied && <span className="text-sm text-emerald-300">{copied}</span>}
      </div>
      <p className="text-xs text-slate-500">英字のみ変換します（日本語・数字・記号はそのまま）。古典暗号の学習・パズル用です。</p>
    </div>
  );
}
