import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { beep, useLocal } from "./packs/shared";

import { t } from "../lib/i18n";
import "./i18n/MemoryApp";
import { I18nText } from "../components/I18nText";
/**
 * 神経衰弱 (1.4): difficulty levels, timer, per-level best (kept in
 * webos.memory.best.v1), emoji themes, start preview, combo / miss
 * counters, limited hints, progress bar, sound, pause, result copy.
 * Pause hides the board faces (no memorising while paused), and the
 * win panel offers replay / next-level buttons directly.
 */

const THEMES: Record<string, { label: string; pool: string[] }> = {
  fruit: { label: t("果物"), pool: ["🍎", "🍋", "🍇", "🍓", "🥝", "🍑", "🫐", "🍒", "🍍", "🍉", "🍐", "🍊"] },
  animal: { label: t("動物"), pool: ["🐶", "🐱", "🐰", "🦊", "🐼", "🐨", "🦁", "🐸", "🐵", "🦉", "🐷", "🦄"] },
  vehicle: { label: t("乗り物"), pool: ["🚗", "🚌", "🚃", "✈️", "🚢", "🚲", "🏍️", "🚁", "🚀", "🛵", "🚕", "🚓"] },
  flag: { label: t("国旗"), pool: ["🇯🇵", "🇺🇸", "🇬🇧", "🇫🇷", "🇩🇪", "🇮🇹", "🇪🇸", "🇰🇷", "🇧🇷", "🇨🇦", "🇦🇺", "🇮🇳"] },
};
const LEVELS = [6, 8, 12] as const;
type Level = (typeof LEVELS)[number];
const BEST_KEY = "webos.memory.best.v1";
const HINT_MAX = 3;

interface Card {
  id: number;
  emoji: string;
  open: boolean;
  matched: boolean;
}

type BestMap = Record<string, { moves: number; seconds: number }>;

function shuffle(level: Level, pool: string[]): Card[] {
  const emojis = pool.slice(0, level);
  const deck = [...emojis, ...emojis].map((emoji, i) => ({ id: i, emoji, open: false, matched: false }));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function loadBest(): BestMap {
  try {
    const parsed = JSON.parse(localStorage.getItem(BEST_KEY) ?? "{}") as BestMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function fmt(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? t("{m}分{sec}秒", { "m": m, "sec": String(s).padStart(2, "0") }) : t("{s}秒", { "s": s });
}

export default function MemoryApp() {
  const [themeId, setThemeId] = useLocal<string>("webos.memory.theme.v1", "fruit");
  const [sound, setSound] = useLocal<boolean>("webos.memory.sound.v1", true);
  const [previewSec, setPreviewSec] = useLocal<number>("webos.memory.preview.v1", 3);
  const theme = THEMES[themeId] ?? THEMES.fruit;
  const [level, setLevel] = useState<Level>(8);
  const [cards, setCards] = useState<Card[]>(() => shuffle(8, THEMES.fruit.pool));
  const [picked, setPicked] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [misses, setMisses] = useState(0);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [lock, setLock] = useState(false);
  const [started, setStarted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [previewLeft, setPreviewLeft] = useState(0);
  const [hints, setHints] = useState(HINT_MAX);
  const [hintPair, setHintPair] = useState<number[]>([]);
  const [best, setBest] = useState<BestMap>(() => loadBest());
  const [newRecord, setNewRecord] = useState(false);
  const [copied, setCopied] = useState(false);
  const elapsedRef = useRef(0);
  elapsedRef.current = elapsed;

  const matchedCount = useMemo(() => cards.filter((c) => c.matched).length, [cards]);
  const won = matchedCount === cards.length && cards.length > 0;
  const remainingPairs = level - matchedCount / 2;
  const previewing = previewLeft > 0;

  // timer: ticks only while playing, not paused / previewing / won
  useEffect(() => {
    if (!started || won || paused || previewing) return;
    const id = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [started, won, paused, previewing]);

  // preview countdown
  useEffect(() => {
    if (previewLeft <= 0) return;
    const id = setTimeout(() => setPreviewLeft((p) => p - 1), 1000);
    return () => clearTimeout(id);
  }, [previewLeft]);

  // record the best on win (existing format preserved)
  useEffect(() => {
    if (!won) return;
    const seconds = elapsedRef.current;
    const key = String(level);
    const prev = best[key];
    if (!prev || moves < prev.moves || (moves === prev.moves && seconds < prev.seconds)) {
      const next = { ...best, [key]: { moves, seconds } };
      setBest(next);
      setNewRecord(true);
      try {
        localStorage.setItem(BEST_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
    if (sound) beep(880, 0.2, "triangle", 0.12);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won]);

  useEffect(() => {
    if (picked.length !== 2) return;
    setLock(true);
    const [a, b] = picked;
    const isMatch = cards[a].emoji === cards[b].emoji;
    const timer = setTimeout(() => {
      if (isMatch) {
        setCards((cs) => cs.map((c, i) => (i === a || i === b ? { ...c, matched: true } : c)));
        setCombo((c) => {
          const nc = c + 1;
          setBestCombo((bc) => Math.max(bc, nc));
          return nc;
        });
        if (sound) beep(920, 0.1, "sine", 0.1);
      } else {
        setCards((cs) => cs.map((c, i) => (i === a || i === b ? { ...c, open: false } : c)));
        setMisses((m) => m + 1);
        setCombo(0);
        if (sound) beep(220, 0.1, "sine", 0.08);
      }
      setPicked([]);
      setLock(false);
    }, 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked]);

  const restart = (lv: Level, pool: string[] = theme.pool) => {
    setLevel(lv);
    setCards(shuffle(lv, pool));
    setPicked([]);
    setMoves(0);
    setMisses(0);
    setCombo(0);
    setBestCombo(0);
    setLock(false);
    setStarted(false);
    setPaused(false);
    setElapsed(0);
    setNewRecord(false);
    setCopied(false);
    setHints(HINT_MAX);
    setHintPair([]);
    setPreviewLeft(previewSec);
  };

  const flip = (i: number) => {
    if (lock || paused || previewing || cards[i].open || cards[i].matched || picked.length >= 2) return;
    if (!started) setStarted(true);
    if (picked.length === 0) setMoves((m) => m + 1);
    setCards((cs) => cs.map((c, j) => (j === i ? { ...c, open: true } : c)));
    setPicked((p) => [...p, i]);
    if (sound) beep(600, 0.05, "sine", 0.06);
  };

  const useHint = () => {
    if (hints <= 0 || won || previewing || paused) return;
    const byEmoji = new Map<string, number[]>();
    cards.forEach((c, i) => {
      if (!c.matched) {
        const arr = byEmoji.get(c.emoji) ?? [];
        arr.push(i);
        byEmoji.set(c.emoji, arr);
      }
    });
    const pair = [...byEmoji.values()].find((arr) => arr.length >= 2);
    if (!pair) return;
    setHintPair(pair.slice(0, 2));
    setHints((h) => h - 1);
    if (sound) beep(980, 0.12, "sine", 0.1);
    setTimeout(() => setHintPair([]), 1200);
  };

  const copyResult = async () => {
    const text = `${t("神経衰弱")} ${level}${t("ペア")}: ${moves} ${t("手")} / ${fmt(elapsed)} / ${t("ミス {n}回", { n: misses })}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const bestForLevel = best[String(level)];
  const nextLevel = LEVELS[LEVELS.indexOf(level) + 1] as Level | undefined;
  const pct = Math.round((matchedCount / Math.max(1, cards.length)) * 100);

  return (
    <div className="flex h-full flex-col items-center overflow-y-auto bg-slate-900 p-4 text-slate-100">
      {/* Header */}
      <div className="mb-2 flex w-full max-w-md items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/20 text-lg ring-1 ring-violet-400/40">🃏</span>
        <h1 className="text-base font-bold">{t("神経衰弱")}</h1>
        <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium ${won ? "bg-emerald-600" : paused ? "bg-amber-600" : previewing ? "bg-cyan-600" : "bg-white/10"}`}>
          {won ? <I18nText jp={"全ペア制覇！"} /> : paused ? t("一時停止中") : previewing ? t("プレビュー中") : t("プレイ中")}
        </span>
      </div>
      {/* Control bar: level / theme / preview length */}
      <div className="mb-2 flex w-full max-w-md flex-wrap items-center gap-1.5">
        <div className="flex overflow-hidden rounded-lg ring-1 ring-white/15">
          {LEVELS.map((lv) => (
            <button key={lv} className={`px-3 py-1.5 text-sm ${lv === level ? "bg-sky-600 font-bold" : "bg-white/5 hover:bg-white/10"}`} onClick={() => restart(lv)}>
              {lv}{t("ペア")}
            </button>
          ))}
        </div>
        <div className="flex overflow-hidden rounded-lg ring-1 ring-white/15">
          {Object.entries(THEMES).map(([id, th]) => (
            <button key={id} className={`px-2 py-1.5 text-xs ${id === themeId ? "bg-violet-600 font-bold" : "bg-white/5 hover:bg-white/10"}`} onClick={() => { setThemeId(id); restart(level, th.pool); }}>
              {t(th.label)}
            </button>
          ))}
        </div>
        <button className="rounded-lg bg-white/10 px-3 py-1.5 text-sm font-medium hover:bg-white/20" onClick={() => restart(level)}>
          {t("リスタート")}
        </button>
      </div>
      <div className="mb-2 flex w-full max-w-md flex-wrap items-center gap-1.5 text-xs">
        <span className="flex items-center gap-1">
          {t("プレビュー")}
          <span className="flex overflow-hidden rounded-lg ring-1 ring-white/15">
            {[0, 2, 4].map((s) => (
              <button key={s} className={`px-2 py-1 ${s === previewSec ? "bg-sky-600 font-bold" : "bg-white/5"}`} onClick={() => setPreviewSec(s)}>
                {s === 0 ? t("オフ") : t("{s}秒", { s })}
              </button>
            ))}
          </span>
        </span>
        <button className="rounded-full bg-white/5 px-2.5 py-1 ring-1 ring-white/15" onClick={() => setSound(!sound)}>{t("効果音")}: {sound ? t("オン") : t("オフ")}</button>
        <button className="rounded-full bg-white/5 px-2.5 py-1 ring-1 ring-white/15" onClick={() => setPaused((p) => !p)} disabled={!started || won}>{paused ? t("再開") : t("一時停止")}</button>
        <button className="rounded-full bg-white/5 px-2.5 py-1 ring-1 ring-white/15" onClick={useHint} disabled={hints <= 0 || won}>{t("ヒント（残り{count}）", { count: hints })}</button>
      </div>
      {/* Status chips */}
      <div className="mb-1 grid w-full max-w-md grid-cols-4 gap-1.5 text-center text-xs">
        <div className="rounded-lg bg-white/5 px-1 py-1.5 ring-1 ring-white/10">{t("手数")}<div className="font-mono text-sm font-bold">{moves}</div></div>
        <div className="rounded-lg bg-white/5 px-1 py-1.5 ring-1 ring-white/10"><span className="flex justify-center"><LucideGlyph name="timer" size={14} /></span><div className="font-mono text-sm font-bold">{fmt(elapsed)}</div></div>
        <div className="rounded-lg bg-white/5 px-1 py-1.5 ring-1 ring-white/10">{t("ミス")}<div className="font-mono text-sm font-bold">{misses}</div></div>
        <div className="rounded-lg bg-white/5 px-1 py-1.5 ring-1 ring-white/10">{t("コンボ")}<div className="font-mono text-sm font-bold">{combo > 0 ? `×${combo}` : "—"}</div></div>
      </div>
      <div className="mb-1 flex w-full max-w-md items-center justify-between text-xs text-slate-400">
        <span>{t("ペア")}{matchedCount / 2} / {level}（{t("残り{n}ペア", { n: remainingPairs })}）</span>
        <span>{bestCombo > 0 ? t("最大コンボ ×{n}", { n: bestCombo }) : ""}</span>
      </div>
      {/* Progress bar */}
      <div className="mb-2 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-white/10">
        <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
      </div>
      <div className="mb-2 w-full max-w-md text-center text-xs text-slate-500">
        {bestForLevel
          ? t("ベスト記録（{level}ペア）: {moves}手・{time}", { "level": level, "moves": bestForLevel.moves, "time": fmt(bestForLevel.seconds) })
          : t("ベスト記録（{level}ペア）: まだありません", { "level": level })}
      </div>
      {previewing && <p className="mb-2 text-sm font-bold text-cyan-300">{t("覚えよう！ 残り{n}秒", { n: previewLeft })}</p>}
      {won && (
        <div className="mb-3 text-center">
          <p className="text-xl font-bold text-amber-300">
            {<I18nText jp={"全ペア制覇！"} />}{moves} {t("手・")}{fmt(elapsed)}
            {newRecord && <span className="ml-2 rounded bg-amber-400/20 px-2 py-0.5 text-sm">{t("新記録！")}</span>}
          </p>
          <p className="mt-1 text-sm text-slate-400">{t("ミス {n}回", { n: misses })} / {t("最大コンボ ×{n}", { n: bestCombo })}</p>
          <button className="mt-2 rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20" onClick={copyResult}>
            {copied ? t("コピーしました") : t("結果をコピー")}
          </button>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            <button className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-bold hover:bg-emerald-500" onClick={() => restart(level)}>
              {t("もう一度プレイ")}
            </button>
            {nextLevel && (
              <button className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-bold hover:bg-sky-500" onClick={() => restart(nextLevel)}>
                {t("次の難易度（{level}ペア）", { "level": nextLevel })}
              </button>
            )}
          </div>
        </div>
      )}
      {/* Board container */}
      <div className={`grid w-full max-w-md gap-2 rounded-2xl bg-black/30 p-2 ring-1 ring-white/10 ${level === 12 ? "grid-cols-4 sm:grid-cols-6" : "grid-cols-4"} ${paused && !won ? "pointer-events-none opacity-60 blur-[2px]" : ""}`}>
        {cards.map((c, i) => {
          const showFace = (c.open || c.matched || previewing) && !paused;
          const isHint = hintPair.includes(i);
          const endgame = remainingPairs <= 2 && !c.matched;
          return (
            <button
              key={c.id}
              className={`flex aspect-square items-center justify-center rounded-xl text-4xl transition ${
                showFace ? "bg-white/15" : "bg-gradient-to-br from-sky-600 to-violet-600 hover:brightness-125"
              } ${c.matched ? "ring-2 ring-emerald-400" : ""} ${isHint ? "ring-4 ring-cyan-300 animate-pulse" : ""} ${endgame && !showFace ? "ring-2 ring-amber-400/70" : ""} ${level === 12 ? "text-3xl" : ""}`}
              onClick={() => flip(i)}
            >
              {showFace ? c.emoji : "🂠"}
            </button>
          );
        })}
      </div>
      {paused && !won && <p className="mt-3 text-center text-sm font-bold text-amber-300">{t("一時停止中")}<span className="block text-xs font-normal text-slate-400">{t("盤面は隠れています。上の「再開」で続けられます")}</span></p>}
    </div>
  );
}
