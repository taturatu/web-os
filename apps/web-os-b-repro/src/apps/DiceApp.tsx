import { useRef, useState } from "react";

/** Dice roller + roulette wheel for quick decisions and party games. */

const FACES = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];

function rollOne(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return (buf[0] % 6) + 1;
}

export default function DiceApp() {
  const [diceCount, setDiceCount] = useState(2);
  const [dice, setDice] = useState<number[]>([3, 4]);
  const [rolling, setRolling] = useState(false);
  const [history, setHistory] = useState<string[]>([]);

  const [itemsText, setItemsText] = useState("ラーメン\n寿司\nカレー\nパスタ\n焼肉\nサラダ");
  const [winner, setWinner] = useState("");
  const [spinning, setSpinning] = useState(false);
  const wheelRef = useRef<HTMLDivElement>(null);
  const rotationRef = useRef(0);

  const rollDice = () => {
    if (rolling) return;
    setRolling(true);
    let ticks = 0;
    const timer = setInterval(() => {
      setDice(Array.from({ length: diceCount }, rollOne));
      if (++ticks >= 8) {
        clearInterval(timer);
        const final = Array.from({ length: diceCount }, rollOne);
        setDice(final);
        setRolling(false);
        setHistory((h) =>
          [`${final.join(" + ")} = ${final.reduce((a, b) => a + b, 0)}`, ...h].slice(0, 8),
        );
      }
    }, 70);
  };

  const items = itemsText.split("\n").map((s) => s.trim()).filter(Boolean);

  const spin = () => {
    if (spinning || items.length < 2) return;
    setSpinning(true);
    setWinner("");
    const idxBuf = new Uint32Array(1);
    crypto.getRandomValues(idxBuf);
    const winIdx = idxBuf[0] % items.length;
    const seg = 360 / items.length;
    // Land the winner's segment center at the top pointer (0deg = top).
    const target = 360 * 6 + (360 - (winIdx * seg + seg / 2));
    const start = rotationRef.current % 360;
    const total = start + target + 360 * 2;
    rotationRef.current = total;
    if (wheelRef.current) {
      wheelRef.current.style.transition = "transform 3.2s cubic-bezier(0.12, 0.8, 0.08, 1)";
      wheelRef.current.style.transform = `rotate(${total}deg)`;
    }
    setTimeout(() => {
      setWinner(items[winIdx]);
      setSpinning(false);
    }, 3300);
  };

  const colors = ["#0ea5e9", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316"];
  const seg = items.length ? 360 / items.length : 360;
  const gradient = items.length
    ? `conic-gradient(${items.map((_, i) => `${colors[i % colors.length]} ${i * seg}deg ${(i + 1) * seg}deg`).join(", ")})`
    : "#334155";

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto bg-slate-950 p-4 text-slate-100 lg:flex-row">
      {/* dice */}
      <section className="flex-1">
        <h2 className="mb-2 text-sm font-semibold text-slate-300">🎲 サイコロ</h2>
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-400">個数</label>
          <select
            value={diceCount}
            onChange={(e) => {
              const n = Number(e.target.value);
              setDiceCount(n);
              setDice(Array.from({ length: n }, rollOne));
            }}
            className="rounded-lg bg-slate-800 px-2 py-1.5 text-sm outline-none"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>{n}個</option>
            ))}
          </select>
          <button
            onClick={rollDice}
            disabled={rolling}
            className="rounded-full bg-sky-600 px-5 py-1.5 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
          >
            振る
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-6xl leading-none">
          {dice.map((d, i) => (
            <span key={i} className={rolling ? "animate-pulse" : ""}>{FACES[d - 1]}</span>
          ))}
        </div>
        <p className="mt-2 text-sm text-slate-400">
          合計: <span className="text-lg font-semibold text-slate-100">{dice.reduce((a, b) => a + b, 0)}</span>
        </p>
        {history.length > 0 && (
          <ul className="mt-2 space-y-0.5 text-xs text-slate-500">
            {history.map((h, i) => <li key={i}>{h}</li>)}
          </ul>
        )}
      </section>

      {/* roulette */}
      <section className="flex-1">
        <h2 className="mb-2 text-sm font-semibold text-slate-300">🎡 ルーレット</h2>
        <div className="relative mx-auto h-52 w-52">
          <div className="absolute left-1/2 top-0 z-10 -translate-x-1/2 text-lg">▼</div>
          <div
            ref={wheelRef}
            className="h-full w-full rounded-full ring-4 ring-white/20"
            style={{ background: gradient }}
          >
            {items.map((item, i) => (
              <span
                key={i}
                className="absolute left-1/2 top-1/2 max-w-20 truncate text-[11px] font-semibold text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.7)]"
                style={{
                  transform: `rotate(${i * seg + seg / 2}deg) translateY(-5.2rem) translateX(-50%)`,
                  transformOrigin: "center",
                }}
              >
                {item}
              </span>
            ))}
          </div>
        </div>
        <div className="mt-3 text-center">
          <button
            onClick={spin}
            disabled={spinning || items.length < 2}
            className="rounded-full bg-emerald-600 px-6 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
          >
            {spinning ? "回転中…" : "回す"}
          </button>
          {winner && (
            <p className="mt-2 text-lg font-bold text-amber-300">🎉 {winner}</p>
          )}
        </div>
        <label className="mt-3 block">
          <span className="mb-1 block text-xs text-slate-400">候補（1行に1つ・2つ以上）</span>
          <textarea
            value={itemsText}
            onChange={(e) => setItemsText(e.target.value)}
            rows={6}
            className="w-full resize-none rounded-lg bg-slate-800 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
          />
        </label>
      </section>
    </div>
  );
}
