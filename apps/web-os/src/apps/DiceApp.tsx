import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";

import { t } from "../lib/i18n";
import "./i18n/DiceApp";
import { I18nText } from "../components/I18nText";
/**
 * Dice roller + roulette wheel for quick decisions and party games.
 *
 * 1.3 (B06 renovation): polyhedral dice (d4–d100), roll statistics
 * (count / average / max / min / doubles) persisted across sessions,
 * a doubles callout, clearable longer history, a coin toss with
 * tallies, a unique-number draw, roulette presets, roulette result
 * history, remove-the-winner respins, candidate shuffle and
 * copy-result buttons. Layout became rounded cards in a grid.
 *
 * 1.4 (2026-12-02): pressing the Space key rolls the dice (ignored
 * while typing in a field, so the roulette candidate editor and
 * the draw inputs keep their normal space behaviour).
 *
 * 1.5: one-tap dice presets (1d6 / 2d6 / 3d6 / 1d20 / 1d100) and
 * history entries now record the dice notation (e.g. "2d6: 3 + 4
 * = 7") so past rolls stay readable after switching dice type.
 */

const FACES = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
const STATS_KEY = "webos.dice.stats.v1";
const COIN_KEY = "webos.dice.coin.v1";
const WHEEL_HIST_KEY = "webos.dice.wheel-history.v1";

interface DiceStats {
  rolls: number;
  totalSum: number;
  max: number;
  min: number;
  doubles: number;
}

function randInt(max: number): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % max;
}
function rollSides(sides: number): number {
  return randInt(sides) + 1;
}

function loadStats(): DiceStats {
  try {
    const raw = JSON.parse(localStorage.getItem(STATS_KEY) || "{}") as Partial<DiceStats>;
    return {
      rolls: raw.rolls ?? 0,
      totalSum: raw.totalSum ?? 0,
      max: raw.max ?? 0,
      min: raw.min ?? 0,
      doubles: raw.doubles ?? 0,
    };
  } catch {
    return { rolls: 0, totalSum: 0, max: 0, min: 0, doubles: 0 };
  }
}

export default function DiceApp() {
  const [sides, setSides] = useState(6);
  const [diceCount, setDiceCount] = useState(2);
  const [dice, setDice] = useState<number[]>([3, 4]);
  const [rolling, setRolling] = useState(false);
  const [lastDoubles, setLastDoubles] = useState(false);
  const [history, setHistory] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("webos.dice.history.v1") || "[]") as string[]; } catch { return []; }
  });
  const [stats, setStats] = useState<DiceStats>(loadStats);
  const [copied, setCopied] = useState("");

  const [itemsText, setItemsText] = useState(() => {
    try { return localStorage.getItem("webos.dice.items.v1") || t("ラーメン\n寿司\nカレー\nパスタ\n焼肉\nサラダ"); } catch { return t("ラーメン\n寿司\nカレー\nパスタ\n焼肉\nサラダ"); }
  });
  const [winner, setWinner] = useState("");
  const [spinning, setSpinning] = useState(false);
  const [wheelHistory, setWheelHistory] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(WHEEL_HIST_KEY) || "[]") as string[]; } catch { return []; }
  });
  const wheelRef = useRef<HTMLDivElement>(null);
  const rotationRef = useRef(0);

  const [coin, setCoin] = useState<{ heads: number; tails: number }>(() => {
    try { return JSON.parse(localStorage.getItem(COIN_KEY) || '{"heads":0,"tails":0}') as { heads: number; tails: number }; } catch { return { heads: 0, tails: 0 }; }
  });
  const [coinFace, setCoinFace] = useState<"heads" | "tails" | null>(null);
  const [coinFlipping, setCoinFlipping] = useState(false);

  const [drawMax, setDrawMax] = useState(100);
  const [drawCount, setDrawCount] = useState(3);
  const [drawn, setDrawn] = useState<number[]>([]);

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(t("コピーしました"));
    } catch {
      setCopied(t("コピーできませんでした"));
    }
    window.setTimeout(() => setCopied(""), 2000);
  };

  const rollDice = () => {
    if (rolling) return;
    setRolling(true);
    setLastDoubles(false);
    let ticks = 0;
    const timer = setInterval(() => {
      setDice(Array.from({ length: diceCount }, () => rollSides(sides)));
      if (++ticks >= 8) {
        clearInterval(timer);
        const final = Array.from({ length: diceCount }, () => rollSides(sides));
        setDice(final);
        setRolling(false);
        const total = final.reduce((a, b) => a + b, 0);
        const isDoubles = final.length > 1 && final.every((v) => v === final[0]);
        setLastDoubles(isDoubles);
        setHistory((h) => {
          const nextH = [`${diceCount}d${sides}: ${final.join(" + ")} = ${total}`, ...h].slice(0, 20);
          try { localStorage.setItem("webos.dice.history.v1", JSON.stringify(nextH)); } catch { /* ignore */ }
          return nextH;
        });
        setStats((s) => {
          const next: DiceStats = {
            rolls: s.rolls + 1,
            totalSum: s.totalSum + total,
            max: s.rolls === 0 ? total : Math.max(s.max, total),
            min: s.rolls === 0 ? total : Math.min(s.min, total),
            doubles: s.doubles + (isDoubles ? 1 : 0),
          };
          try { localStorage.setItem(STATS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
          return next;
        });
      }
    }, 70);
  };

  // Space key rolls the dice (1.4). rollDice is recreated every
  // render, so the listener goes through a ref to always call the
  // latest closure (current sides / count / rolling state).
  const rollRef = useRef(rollDice);
  rollRef.current = rollDice;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      e.preventDefault();
      rollRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const clearHistory = () => {
    setHistory([]);
    try { localStorage.removeItem("webos.dice.history.v1"); } catch { /* ignore */ }
  };
  const resetStats = () => {
    const zero: DiceStats = { rolls: 0, totalSum: 0, max: 0, min: 0, doubles: 0 };
    setStats(zero);
    try { localStorage.setItem(STATS_KEY, JSON.stringify(zero)); } catch { /* ignore */ }
  };

  const items = itemsText.split("\n").map((s) => s.trim()).filter(Boolean);
  const setItems = (text: string) => {
    setItemsText(text);
    try { localStorage.setItem("webos.dice.items.v1", text); } catch { /* ignore */ }
  };

  const spin = () => {
    if (spinning || items.length < 2) return;
    setSpinning(true);
    setWinner("");
    const winIdx = randInt(items.length);
    const segDeg = 360 / items.length;
    // Land the winner's segment center at the top pointer (0deg = top).
    const target = 360 * 6 + (360 - (winIdx * segDeg + segDeg / 2));
    const start = rotationRef.current % 360;
    const total = start + target + 360 * 2;
    rotationRef.current = total;
    if (wheelRef.current) {
      wheelRef.current.style.transition = "transform 3.2s cubic-bezier(0.12, 0.8, 0.08, 1)";
      wheelRef.current.style.transform = `rotate(${total}deg)`;
    }
    setTimeout(() => {
      const w = items[winIdx];
      setWinner(w);
      setSpinning(false);
      setWheelHistory((h) => {
        const next = [w, ...h].slice(0, 10);
        try { localStorage.setItem(WHEEL_HIST_KEY, JSON.stringify(next)); } catch { /* ignore */ }
        return next;
      });
    }, 3300);
  };

  const removeWinner = () => {
    if (!winner) return;
    const next = items.filter((x) => x !== winner);
    setItems(next.join("\n"));
    setWinner("");
  };

  const shuffleItems = () => {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randInt(i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    setItems(arr.join("\n"));
  };

  const flipCoin = () => {
    if (coinFlipping) return;
    setCoinFlipping(true);
    let ticks = 0;
    const timer = setInterval(() => {
      setCoinFace(randInt(2) === 0 ? "heads" : "tails");
      if (++ticks >= 10) {
        clearInterval(timer);
        const final = randInt(2) === 0 ? "heads" : "tails";
        setCoinFace(final);
        setCoinFlipping(false);
        setCoin((c) => {
          const next = { heads: c.heads + (final === "heads" ? 1 : 0), tails: c.tails + (final === "tails" ? 1 : 0) };
          try { localStorage.setItem(COIN_KEY, JSON.stringify(next)); } catch { /* ignore */ }
          return next;
        });
      }
    }, 80);
  };

  const drawNumbers = () => {
    const max = Math.max(2, Math.floor(drawMax) || 2);
    const count = Math.min(Math.max(1, Math.floor(drawCount) || 1), max, 20);
    const pool = new Set<number>();
    while (pool.size < count) pool.add(rollSides(max));
    setDrawn([...pool].sort((a, b) => a - b));
  };

  const colors = ["#0ea5e9", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316"];
  const seg = items.length ? 360 / items.length : 360;
  const gradient = items.length
    ? `conic-gradient(${items.map((_, i) => `${colors[i % colors.length]} ${i * seg}deg ${(i + 1) * seg}deg`).join(", ")})`
    : "#334155";
  const total = dice.reduce((a, b) => a + b, 0);

  const dicePresets: Array<{ sides: number; count: number }> = [
    { sides: 6, count: 1 },
    { sides: 6, count: 2 },
    { sides: 6, count: 3 },
    { sides: 20, count: 1 },
    { sides: 100, count: 1 },
  ];
  const applyDicePreset = (p: { sides: number; count: number }) => {
    if (rolling) return;
    setSides(p.sides);
    setDiceCount(p.count);
    setDice(Array.from({ length: p.count }, () => rollSides(p.sides)));
    setLastDoubles(false);
  };

  const presets: Array<{ label: string; text: string }> = [
    { label: t("食事"), text: t("ラーメン\n寿司\nカレー\nパスタ\n焼肉\nサラダ") },
    { label: t("はい・いいえ"), text: t("はい\nいいえ") },
    { label: t("やること"), text: t("勉強\n運動\n読書\nゲーム\n掃除\n散歩") },
    { label: t("景品"), text: t("特賞\nA賞\nB賞\nC賞\n参加賞") },
  ];

  const card = "rounded-3xl bg-white/5 p-4 ring-1 ring-white/10";

  return (
    <div className="h-full overflow-y-auto bg-slate-950 p-4 text-slate-800 dark:text-slate-100">
      {copied && <p className="mb-3 rounded-full bg-emerald-900/70 px-3 py-1 text-center text-xs text-emerald-200">{copied}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* dice */}
        <section className={card}>
          <h2 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">{<I18nText jp={"サイコロ"} />}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-slate-500 dark:text-slate-400">{t("種類")}</label>
            <select
              value={sides}
              onChange={(e) => {
                const n = Number(e.target.value);
                setSides(n);
                setDice(Array.from({ length: diceCount }, () => rollSides(n)));
                setLastDoubles(false);
              }}
              className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm outline-none"
            >
              {[4, 6, 8, 10, 12, 20, 100].map((n) => (
                <option key={n} value={n}>{t("{n}面", { "n": n })}</option>
              ))}
            </select>
            <label className="text-xs text-slate-500 dark:text-slate-400">{t("個数")}</label>
            <select
              value={diceCount}
              onChange={(e) => {
                const n = Number(e.target.value);
                setDiceCount(n);
                setDice(Array.from({ length: n }, () => rollSides(sides)));
                setLastDoubles(false);
              }}
              className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm outline-none"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>{n}{t("個")}</option>
              ))}
            </select>
            <button
              onClick={rollDice}
              disabled={rolling}
              className="rounded-full bg-sky-600 px-5 py-1.5 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
            >
              {t("振る")}</button>
            <button
              onClick={() => void copyText(`${dice.join(" + ")} = ${total}`)}
              className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20"
            >
              {t("結果をコピー")}</button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">{t("よく使う")}</span>
            {dicePresets.map((p) => {
              const active = sides === p.sides && diceCount === p.count;
              return (
                <button
                  key={`${p.count}d${p.sides}`}
                  onClick={() => applyDicePreset(p)}
                  disabled={rolling}
                  aria-pressed={active}
                  className={`rounded-full px-3 py-1 text-[11px] disabled:opacity-40 ${active ? "bg-sky-600 font-semibold text-white" : "bg-white/10 hover:bg-white/20"}`}
                >
                  {p.count}d{p.sides}
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {sides === 6 ? (
              <span className="flex gap-2 text-6xl leading-none">
                {dice.map((d, i) => (
                  <span key={i} className={rolling ? "animate-pulse" : ""}>{FACES[d - 1]}</span>
                ))}
              </span>
            ) : (
              dice.map((d, i) => (
                <span key={i} className={`flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-2xl font-bold ring-1 ring-white/15 ${rolling ? "animate-pulse" : ""}`}>
                  {d}
                </span>
              ))
            )}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">{t("スペースキーでも振れます")}</p>
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            {t("合計:")}<span className="text-lg font-semibold text-slate-800 dark:text-slate-100">{total}</span>
            {lastDoubles && <span className="ml-3 rounded-full bg-amber-500/90 px-3 py-0.5 text-xs font-bold text-black">{<I18nText jp={"ゾロ目！"} />}</span>}
          </p>
          {stats.rolls > 0 && (
            <div className="mt-3 rounded-2xl bg-black/30 p-3 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <span>{t("振った回数")}: <b className="text-slate-700 dark:text-slate-200">{stats.rolls}</b></span>
                <span>{t("平均")}: <b className="text-slate-700 dark:text-slate-200">{(stats.totalSum / stats.rolls).toFixed(1)}</b></span>
                <span>{t("最大")}: <b className="text-slate-700 dark:text-slate-200">{stats.max}</b></span>
                <span>{t("最小")}: <b className="text-slate-700 dark:text-slate-200">{stats.min}</b></span>
                <span>{t("ゾロ目")}: <b className="text-slate-700 dark:text-slate-200">{stats.doubles}{t("回")}</b></span>
              </div>
              <button onClick={resetStats} className="mt-2 rounded-full bg-white/10 px-3 py-1 text-[11px] hover:bg-white/20">
                {t("統計をリセット")}</button>
            </div>
          )}
          {history.length > 0 && (
            <div className="mt-3">
              <div className="mb-1 flex items-center">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t("履歴")}</span>
                <button onClick={clearHistory} className="ml-auto rounded-full bg-white/10 px-3 py-1 text-[11px] hover:bg-white/20">
                  {t("履歴を消す")}</button>
              </div>
              <ul className="space-y-0.5 text-xs text-slate-500">
                {history.map((h, i) => <li key={i}>{h}</li>)}
              </ul>
            </div>
          )}
        </section>

        {/* roulette */}
        <section className={card}>
          <h2 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">{<I18nText jp={"ルーレット"} />}</h2>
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
              {spinning ? t("回転中…") : t("回す")}
            </button>
            {winner && (
              <div className="mt-2">
                <p className="flex items-center gap-1.5 text-lg font-bold text-amber-300"><LucideGlyph name="party-popper" size={18} /> {winner}</p>
                <div className="mt-1 flex justify-center gap-2">
                  <button onClick={removeWinner} className="rounded-full bg-white/10 px-3 py-1 text-[11px] hover:bg-white/20">
                    {t("この候補を除いて続ける")}</button>
                  <button onClick={() => void copyText(winner)} className="rounded-full bg-white/10 px-3 py-1 text-[11px] hover:bg-white/20">
                    {t("結果をコピー")}</button>
                </div>
              </div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button key={p.label} onClick={() => { setItems(p.text); setWinner(""); }} className="rounded-full bg-white/10 px-3 py-1 text-[11px] hover:bg-white/20">
                {p.label}
              </button>
            ))}
            <button onClick={shuffleItems} disabled={items.length < 2} className="rounded-full bg-white/10 px-3 py-1 text-[11px] hover:bg-white/20 disabled:opacity-40">
              {t("候補をシャッフル")}</button>
          </div>
          <label className="mt-3 block">
            <span className="mb-1 block text-xs text-slate-500 dark:text-slate-400">{t("候補（1行に1つ・2つ以上）")} — {items.length}{t("件")}</span>
            <textarea
              value={itemsText}
              onChange={(e) => setItems(e.target.value)}
              rows={6}
              className="w-full resize-none rounded-2xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
            />
          </label>
          {wheelHistory.length > 0 && (
            <p className="mt-2 text-xs text-slate-500">
              {t("最近の結果")}: {wheelHistory.join(" / ")}
            </p>
          )}
        </section>

        {/* coin toss */}
        <section className={card}>
          <h2 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">{<I18nText jp={"コイントス"} />}</h2>
          <div className="flex items-center gap-4">
            <span className={`flex h-20 w-20 items-center justify-center rounded-full text-3xl ring-4 ${coinFace === "heads" ? "bg-amber-400 ring-amber-200" : coinFace === "tails" ? "bg-slate-400 ring-slate-200" : "bg-slate-700 ring-white/10"} ${coinFlipping ? "animate-spin" : ""}`}>
              {coinFace === "heads" ? <LucideGlyph name="crown" size={28} /> : coinFace === "tails" ? <LucideGlyph name="moon" size={28} /> : "?"}
            </span>
            <div>
              <p className="text-lg font-bold">
                {coinFace === "heads" ? t("表") : coinFace === "tails" ? t("裏") : t("まだ投げていません")}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("表")}: {coin.heads}{t("回")} ／ {t("裏")}: {coin.tails}{t("回")}
              </p>
              <div className="mt-2 flex gap-2">
                <button onClick={flipCoin} disabled={coinFlipping} className="rounded-full bg-amber-600 px-5 py-1.5 text-sm font-semibold hover:bg-amber-500 disabled:opacity-40">
                  {t("投げる")}</button>
                <button
                  onClick={() => { setCoin({ heads: 0, tails: 0 }); try { localStorage.setItem(COIN_KEY, JSON.stringify({ heads: 0, tails: 0 })); } catch { /* ignore */ } }}
                  className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20"
                >
                  {t("集計をリセット")}</button>
              </div>
            </div>
          </div>
        </section>

        {/* number draw */}
        <section className={card}>
          <h2 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">{<I18nText jp={"数字の抽選"} />}</h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <label className="flex items-center gap-1">
              1 〜
              <input type="number" min={2} max={10000} value={drawMax} onChange={(e) => setDrawMax(Number(e.target.value))} className="w-20 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm text-slate-800 dark:text-slate-100 outline-none" />
            </label>
            <label className="flex items-center gap-1">
              {t("個数")}
              <input type="number" min={1} max={20} value={drawCount} onChange={(e) => setDrawCount(Number(e.target.value))} className="w-16 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm text-slate-800 dark:text-slate-100 outline-none" />
            </label>
            <button onClick={drawNumbers} className="rounded-full bg-violet-600 px-5 py-1.5 text-sm font-semibold hover:bg-violet-500">
              {t("抽選する")}</button>
            {drawn.length > 0 && (
              <button onClick={() => void copyText(drawn.join(", "))} className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20">
                {t("結果をコピー")}</button>
            )}
          </div>
          {drawn.length > 0 ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {drawn.map((n) => (
                <span key={n} className="flex h-14 w-14 items-center justify-center rounded-full bg-violet-500/80 text-xl font-bold ring-2 ring-violet-300/50">{n}</span>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-500">{t("重ならない数字をランダムに選びます（ビンゴや順番決めに）")}</p>
          )}
        </section>
      </div>
    </div>
  );
}
