import { useEffect, useRef, useState } from "react";
import {
  AppHeader,
  BTN,
  BTN2,
  CHIP,
  H,
  MUTED,
  ROOT,
  beep,
  useGameStats,
  useLocal,
} from "./shared";
import { t } from "../../lib/i18n";

const ri = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1));

/* ================= C1: かんかくストップウォッチ ================= */

const SENSE_TARGETS = [4, 6, 9, 12];

export function SensewatchApp() {
  const [course, setCourse] = useState<number | 0>(6); // 0 = ランダム
  const [target, setTarget] = useState(6);
  const [phase, setPhase] = useState<"ready" | "run" | "done">("ready");
  const [result, setResult] = useState<{ actual: number; score: number } | null>(null);
  const [best, setBest] = useLocal<Record<string, number>>("webos.sensewatch.best.v1", {});
  const startRef = useRef(0);

  const start = () => {
    setTarget(course === 0 ? SENSE_TARGETS[ri(0, 3)] : course);
    setResult(null);
    startRef.current = performance.now();
    setPhase("run");
  };
  const stop = () => {
    const actual = (performance.now() - startRef.current) / 1000;
    const diff = Math.abs(actual - target);
    const score = Math.max(0, Math.round(100 - (diff / target) * 100));
    setResult({ actual, score });
    setPhase("done");
    const key = String(course);
    if (score > (best[key] ?? -1)) setBest({ ...best, [key]: score });
    beep(score >= 80 ? 880 : 440, 0.15);
  };
  const verdict = (score: number) =>
    score >= 97 ? t("神業です！") : score >= 90 ? t("すごい！ほぼぴったり") : score >= 75 ? t("なかなか正確") : score >= 50 ? t("惜しい、あと少し") : t("感覚を研ぎ澄ましましょう");

  return (
    <div className={ROOT}>
      <AppHeader title={t("かんかくストップウォッチ")} sub={t("表示を見ずに、お題の秒数ぴたりで止めましょう")} />
      <div className="flex flex-wrap gap-1.5">
        {SENSE_TARGETS.map((s) => (
          <button key={s} type="button" className={course === s ? BTN : CHIP} onClick={() => setCourse(s)}>
            {s}秒
          </button>
        ))}
        <button type="button" className={course === 0 ? BTN : CHIP} onClick={() => setCourse(0)}>
          {t("ランダム")}
        </button>
      </div>
      <div className="rounded-[var(--wos-radius-lg)] bg-white p-6 text-center shadow-[var(--wos-shadow)] ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
        {phase === "ready" && (
          <>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {course === 0 ? t("お題はスタートしてから分かります") : t("お題は {n} 秒", { n: course })}
            </p>
            <button type="button" className={`${BTN} mt-4 px-8 py-3 text-lg`} onClick={start}>
              {t("スタート")}
            </button>
          </>
        )}
        {phase === "run" && (
          <>
            <p className="font-mono text-6xl font-bold" aria-hidden>
              ？？
            </p>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              {t("お題は {n} 秒 — ぴったりだと思ったらストップ", { n: target })}
            </p>
            <button type="button" className={`${BTN} mt-4 px-8 py-3 text-lg`} onClick={stop}>
              {t("ストップ！")}
            </button>
          </>
        )}
        {phase === "done" && result && (
          <>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t("お題 {t} 秒 ／ あなた {a} 秒（ずれ {d} 秒）", {
                t: target,
                a: result.actual.toFixed(2),
                d: Math.abs(result.actual - target).toFixed(2),
              })}
            </p>
            <p className="mt-1 font-mono text-6xl font-bold">{result.score}<span className="text-2xl">{t("点")}</span></p>
            <p className="mt-1 text-sm font-semibold text-sky-500">{verdict(result.score)}</p>
            <button type="button" className={`${BTN} mt-4`} onClick={start}>
              {t("もう一度")}
            </button>
          </>
        )}
        <p className={`mt-4 ${MUTED}`}>
          {t("このコースの最良記録：{best}", { best: best[String(course)] !== undefined ? `${best[String(course)]}点` : "—" })}
        </p>
      </div>
    </div>
  );
}

/* ================= C2: そっくりグリッド ================= */

const SAME_PAIRS: [string, string][] = [
  ["😀", "😃"],
  ["😺", "😸"],
  ["🌕", "🌔"],
  ["🍓", "🍒"],
  ["🐙", "🦑"],
  ["🌸", "💮"],
  ["🍀", "☘️"],
  ["🐶", "🐕"],
];

export function SamegridApp() {
  const [size, setSize] = useState(4);
  const [pairIdx, setPairIdx] = useState(0);
  const [oddPos, setOddPos] = useState(() => ri(0, 15));
  const [streak, setStreak] = useState(0);
  const [timerOn, setTimerOn] = useState(false);
  const [timeLeft, setTimeLeft] = useState(30);
  const [over, setOver] = useState(false);
  const { stats, recordScore } = useGameStats("samegrid");

  const regen = (s: number, currentStreak: number) => {
    setPairIdx(ri(0, SAME_PAIRS.length - 1));
    setOddPos(ri(0, s * s - 1));
    if (currentStreak > 0 && currentStreak % 3 === 0) {
      setSize(Math.min(7, s + 1));
    }
  };

  useEffect(() => {
    if (!timerOn || over) return;
    const id = window.setInterval(() => {
      setTimeLeft((s) => {
        if (s <= 1) {
          window.clearInterval(id);
          setOver(true);
          recordScore(streak);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerOn, over]);

  const tap = (i: number) => {
    if (over) return;
    if (i === oddPos) {
      const ns = streak + 1;
      setStreak(ns);
      beep(880, 0.1);
      regen(size, ns);
    } else {
      beep(220, 0.2, "sawtooth", 0.08);
      recordScore(streak);
      setStreak(0);
      setSize(4);
      regen(4, 0);
      if (timerOn) {
        setTimeLeft(30);
      }
    }
  };

  const restart = () => {
    setStreak(0);
    setSize(4);
    setOver(false);
    setTimeLeft(30);
    regen(4, 0);
  };

  const [base, odd] = SAME_PAIRS[pairIdx];
  return (
    <div className={ROOT}>
      <AppHeader
        title={t("そっくりグリッド")}
        sub={t("1マスだけ違うものを探しましょう")}
        actions={
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={timerOn} onChange={(e) => { setTimerOn(e.target.checked); setTimeLeft(30); setOver(false); }} />
            {t("時間制限（30秒）")}
          </label>
        }
      />
      <div className="flex items-center gap-3 text-sm">
        <span>{t("連続正解")} <b className="text-lg">{streak}</b></span>
        <span className={MUTED}>{t("盤面")} {size}×{size}</span>
        <span className={MUTED}>{t("ベスト")} {stats.best ?? 0}</span>
        {timerOn && <span className={`ml-auto font-mono font-bold ${timeLeft <= 5 ? "text-rose-500" : ""}`}>{timeLeft}s</span>}
      </div>
      {over ? (
        <div className="rounded-[var(--wos-radius-lg)] bg-white p-6 text-center shadow-[var(--wos-shadow)] ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
          <p className="text-lg font-bold">{t("時間切れ！記録は {n} 連続正解", { n: streak })}</p>
          <button type="button" className={`${BTN} mt-3`} onClick={restart}>{t("もう一度")}</button>
        </div>
      ) : (
        <div
          className="mx-auto grid w-full max-w-sm gap-1"
          style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: size * size }, (_, i) => (
            <button
              key={`${pairIdx}-${oddPos}-${i}-${size}`}
              type="button"
              onClick={() => tap(i)}
              className="flex aspect-square items-center justify-center rounded-lg bg-white text-3xl shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-50 active:scale-95 dark:bg-slate-800/60 dark:ring-slate-700"
              aria-label={t("マス {n}", { n: i + 1 })}
            >
              {i === oddPos ? odd : base}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {SAME_PAIRS.map((p, i) => (
          <button
            key={i}
            type="button"
            className={CHIP}
            onClick={() => { setPairIdx(i); setOddPos(ri(0, size * size - 1)); }}
          >
            {p[0]}
          </button>
        ))}
        <span className={MUTED}>{t("題材セットの切替")}</span>
      </div>
    </div>
  );
}

/* ================= C3: 探知機ごっこ ================= */

const SONAR_SIZE = 6;
const SONAR_MAX = 8;

export function SonarplayApp() {
  const [treasure, setTreasure] = useState(() => ({ x: ri(0, 5), y: ri(0, 5) }));
  const [probes, setProbes] = useState<{ x: number; y: number; arrow: string; band: string }[]>([]);
  const [found, setFound] = useState(false);
  const { stats, recordScore } = useGameStats("sonarplay");
  const left = SONAR_MAX - probes.length;
  const over = !found && left <= 0;

  const probe = (x: number, y: number) => {
    if (found || over || probes.some((p) => p.x === x && p.y === y)) return;
    if (x === treasure.x && y === treasure.y) {
      setFound(true);
      recordScore(50 + left * 10);
      beep(1040, 0.2);
      return;
    }
    const dx = treasure.x - x;
    const dy = treasure.y - y;
    const arrow =
      dy < 0 && dx === 0 ? "↑" : dy > 0 && dx === 0 ? "↓" : dx < 0 && dy === 0 ? "←" : dx > 0 && dy === 0 ? "→"
      : dy < 0 && dx > 0 ? "↗" : dy < 0 && dx < 0 ? "↖" : dy > 0 && dx > 0 ? "↘" : "↙";
    const dist = Math.hypot(dx, dy);
    const band = dist <= 1.5 ? t("すごく近い！") : dist <= 3 ? t("近い") : dist <= 4.5 ? t("ふつう") : t("遠い");
    setProbes([...probes, { x, y, arrow, band }]);
    beep(520, 0.08);
  };

  const reset = () => {
    setTreasure({ x: ri(0, 5), y: ri(0, 5) });
    setProbes([]);
    setFound(false);
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("探知機ごっこ")} sub={t("反応を頼りに宝のマスを当てる（探知は8回まで）")} />
      <div className="flex items-center gap-3 text-sm">
        <span>{t("残り探知")} <b className="text-lg">{found ? left : left}</b> / {SONAR_MAX}</span>
        <span className={MUTED}>{t("ベスト")} {stats.best ?? 0}</span>
        <button type="button" className={`${BTN2} ml-auto`} onClick={reset}>{t("新しい宝")}</button>
      </div>
      <div className="mx-auto grid w-full max-w-sm grid-cols-6 gap-1">
        {Array.from({ length: SONAR_SIZE * SONAR_SIZE }, (_, i) => {
          const x = i % SONAR_SIZE;
          const y = Math.floor(i / SONAR_SIZE);
          const p = probes.find((q) => q.x === x && q.y === y);
          const isTreasure = (found || over) && x === treasure.x && y === treasure.y;
          return (
            <button
              key={i}
              type="button"
              onClick={() => probe(x, y)}
              className={`flex aspect-square flex-col items-center justify-center rounded-lg text-lg ring-1 transition active:scale-95 ${
                isTreasure
                  ? "bg-amber-400 text-2xl ring-amber-500"
                  : p
                    ? "bg-sky-100 ring-sky-300 dark:bg-sky-900/40 dark:ring-sky-700"
                    : "bg-white ring-slate-200 hover:bg-slate-50 dark:bg-slate-800/60 dark:ring-slate-700"
              }`}
              aria-label={`${x + 1},${y + 1}`}
            >
              {isTreasure ? "💎" : p ? (
                <>
                  <span>{p.arrow}</span>
                  <span className="text-[9px] leading-none text-slate-500 dark:text-slate-400">{p.band}</span>
                </>
              ) : "・"}
            </button>
          );
        })}
      </div>
      {found && (
        <p className="text-center text-lg font-bold text-amber-500">
          {t("発見！ 得点 {n}（残り探知が多いほど高い）", { n: 50 + left * 10 })}
        </p>
      )}
      {over && (
        <p className="text-center text-lg font-bold text-rose-500">
          {t("探知が尽きました…宝は光っているマスでした")}
        </p>
      )}
    </div>
  );
}

/* ================= C4: シュート読み合い ================= */

const ZONE_LABELS = ["左上", "中上", "右上", "左下", "中下", "右下"];

export function ZonereadApp() {
  const [mode, setMode] = useState<"shoot" | "keep">("shoot");
  const [round, setRound] = useState(1);
  const [youScore, setYouScore] = useState(0);
  const [cpuScore, setCpuScore] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  const [history, setHistory] = useState<number[]>([]); // player's past zones (shoot) or dives (keep)
  const [finished, setFinished] = useState(false);
  const [sudden, setSudden] = useState(false);
  const cpuBiasRef = useRef<number[]>([1, 1, 1, 1, 1, 1].map(() => 0.6 + Math.random()));

  const weightedPick = (weights: number[]) => {
    const totalW = weights.reduce((s, w) => s + w, 0);
    let r = Math.random() * totalW;
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r <= 0) return i;
    }
    return weights.length - 1;
  };

  const play = (zone: number) => {
    if (finished) return;
    let cpuZone: number;
    if (mode === "shoot") {
      // Keeper reads the shooter's habits: zones used often get covered more.
      const weights = [0, 1, 2, 3, 4, 5].map((z) => 1 + history.filter((h) => h === z).length * 1.4 + Math.random() * 0.8);
      cpuZone = weightedPick(weights);
    } else {
      // Shooter has its own bias profile, drifting slightly each kick.
      cpuZone = weightedPick(cpuBiasRef.current);
      cpuBiasRef.current = cpuBiasRef.current.map((w, i) => w + (i === zone ? 0.15 : 0));
    }
    const goal = zone !== cpuZone;
    let you = youScore;
    let cpu = cpuScore;
    if (mode === "shoot") {
      if (goal) you += 1;
      else cpu += 1;
    } else {
      if (goal) cpu += 1;
      else you += 1;
    }
    setYouScore(you);
    setCpuScore(cpu);
    setHistory([...history, zone]);
    setLog([
      mode === "shoot"
        ? goal
          ? t("{r}本目：{z}に決めた！⚽", { r: round, z: ZONE_LABELS[zone] })
          : t("{r}本目：{z}を狙ったがキーパーに止められた", { r: round, z: ZONE_LABELS[zone] })
        : goal
          ? t("{r}本目：相手は{z}に決めてきた…", { r: round, z: ZONE_LABELS[cpuZone] })
          : t("{r}本目：{z}へのシュートを止めた！🧤", { r: round, z: ZONE_LABELS[cpuZone] }),
      ...log,
    ]);
    beep(goal ? 760 : 240, 0.15);
    if (!sudden && round >= 4) {
      if (you !== cpu) setFinished(true);
      else setSudden(true);
    }
    if (sudden && you !== cpu) setFinished(true);
    setRound((r) => r + 1);
  };

  const reset = () => {
    setRound(1);
    setYouScore(0);
    setCpuScore(0);
    setLog([]);
    setHistory([]);
    setFinished(false);
    setSudden(false);
    cpuBiasRef.current = [1, 1, 1, 1, 1, 1].map(() => 0.6 + Math.random());
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("シュート読み合い")} sub={t("6ゾーンの読み合いPK戦（4本ずつ、同点はサドンデス）")} />
      <div className="flex gap-1.5">
        <button type="button" className={mode === "shoot" ? BTN : BTN2} onClick={() => { setMode("shoot"); reset(); }}>
          ⚽ {t("蹴る側")}
        </button>
        <button type="button" className={mode === "keep" ? BTN : BTN2} onClick={() => { setMode("keep"); reset(); }}>
          🧤 {t("守る側")}
        </button>
        <button type="button" className={`${BTN2} ml-auto`} onClick={reset}>{t("最初から")}</button>
      </div>
      <div className="rounded-[var(--wos-radius-lg)] bg-emerald-700 p-4 text-white shadow-[var(--wos-shadow)]">
        <p className="text-center text-sm">
          {sudden && !finished ? t("サドンデス {r} 本目", { r: round - 4 }) : t("{r} 本目", { r: Math.min(round, 4) })}
          {" — "}
          {mode === "shoot" ? t("狙うゾーンを選んでください") : t("跳ぶゾーンを選んでください")}
        </p>
        <p className="mt-1 text-center font-mono text-3xl font-bold">
          {t("あなた")} {youScore} - {cpuScore} CPU
        </p>
        <div className="mx-auto mt-3 grid max-w-sm grid-cols-3 gap-1.5">
          {ZONE_LABELS.map((label, i) => (
            <button
              key={i}
              type="button"
              disabled={finished}
              onClick={() => play(i)}
              className="rounded-lg bg-white/15 px-2 py-4 text-sm font-semibold ring-1 ring-white/40 backdrop-blur transition hover:bg-white/30 active:scale-95 disabled:opacity-50"
            >
              {label}
            </button>
          ))}
        </div>
        {finished && (
          <p className="mt-3 text-center text-xl font-bold">
            {youScore > cpuScore ? t("🏆 あなたの勝ち！") : t("CPUの勝ち…")}
          </p>
        )}
      </div>
      {log.length > 0 && (
        <ul className="space-y-0.5 text-sm text-slate-500 dark:text-slate-400">
          {log.map((l, i) => <li key={i}>{l}</li>)}
        </ul>
      )}
    </div>
  );
}

/* ================= C5: ダーツ得点板 ================= */

const DART_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

function dartScoreAt(x: number, y: number): { label: string; score: number } {
  const dx = x - 100;
  const dy = y - 100;
  const r = Math.hypot(dx, dy);
  if (r > 96) return { label: "ミス", score: 0 };
  if (r <= 8) return { label: "ブル（50）", score: 50 };
  if (r <= 18) return { label: "ブル（25）", score: 25 };
  let angle = Math.atan2(dy, dx) * (180 / Math.PI) + 90 + 9;
  if (angle < 0) angle += 360;
  const sector = DART_ORDER[Math.floor(angle / 18) % 20];
  if (r >= 84) return { label: `ダブル ${sector}`, score: sector * 2 };
  if (r >= 46 && r <= 56) return { label: `トリプル ${sector}`, score: sector * 3 };
  return { label: `${sector}`, score: sector };
}

export function DartboardApp() {
  const [mode, setMode] = useState<"501" | "countup">("501");
  const [darts, setDarts] = useState<{ label: string; score: number }[]>([]);
  const [rounds, setRounds] = useState<{ label: string; score: number }[][]>([]);
  const [remaining, setRemaining] = useState(501);
  const [finished, setFinished] = useState(false);
  const [bust, setBust] = useState(false);
  const roundStartRemaining = useRef(501);

  const throwDart = (e: React.MouseEvent<SVGSVGElement>) => {
    if (finished || darts.length >= 3) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 200;
    const y = ((e.clientY - rect.top) / rect.height) * 200;
    const hit = dartScoreAt(x, y);
    const next = [...darts, hit];
    if (mode === "501") {
      const roundSum = next.reduce((s, d) => s + d.score, 0);
      const left = roundStartRemaining.current - roundSum;
      if (left < 0 || left === 1) {
        setBust(true);
        setDarts(next);
        beep(200, 0.25, "sawtooth", 0.08);
        return;
      }
      if (left === 0) {
        setDarts(next);
        setRemaining(0);
        setFinished(true);
        beep(980, 0.25);
        return;
      }
      setRemaining(left);
    }
    setDarts(next);
    beep(660, 0.08);
  };

  const nextRound = () => {
    const closed = bust ? darts.map((d) => ({ ...d, score: 0, label: `${d.label}（バスト）` })) : darts;
    setRounds([...rounds, closed]);
    if (mode === "501") {
      if (bust) setRemaining(roundStartRemaining.current);
      roundStartRemaining.current = bust ? roundStartRemaining.current : remaining;
    }
    setDarts([]);
    setBust(false);
    if (mode === "countup" && rounds.length + 1 >= 8) setFinished(true);
  };

  const totalCountup = [...rounds.flat(), ...darts].reduce((s, d) => s + d.score, 0);
  const reset = () => {
    setDarts([]);
    setRounds([]);
    setRemaining(501);
    setFinished(false);
    setBust(false);
    roundStartRemaining.current = 501;
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("ダーツ得点板")} sub={t("的をタップして投げます（3投1組）")} />
      <div className="flex gap-1.5">
        <button type="button" className={mode === "501" ? BTN : BTN2} onClick={() => { setMode("501"); reset(); }}>
          501
        </button>
        <button type="button" className={mode === "countup" ? BTN : BTN2} onClick={() => { setMode("countup"); reset(); }}>
          {t("カウントアップ")}
        </button>
        <button type="button" className={`${BTN2} ml-auto`} onClick={reset}>{t("最初から")}</button>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {mode === "501" ? (
          <span>{t("残り")} <b className="font-mono text-2xl">{remaining}</b></span>
        ) : (
          <span>{t("合計")} <b className="font-mono text-2xl">{totalCountup}</b> <span className={MUTED}>({rounds.length + 1}/8 {t("ラウンド")})</span></span>
        )}
        <span className={MUTED}>{t("この組")}: {darts.map((d) => d.label).join(" / ") || "—"}</span>
        {bust && <span className="font-semibold text-rose-500">{t("バスト！この組は無効")}</span>}
        {finished && <span className="font-semibold text-emerald-500">{mode === "501" ? t("🎯 上がり！") : t("終了！")}</span>}
      </div>
      <svg
        viewBox="0 0 200 200"
        className="mx-auto w-full max-w-xs cursor-crosshair"
        onClick={throwDart}
        role="img"
        aria-label={t("ダーツボード")}
      >
        <circle cx="100" cy="100" r="98" fill="#1f2937" />
        {DART_ORDER.map((n, i) => {
          const a0 = (i * 18 - 99) * (Math.PI / 180);
          const a1 = ((i + 1) * 18 - 99) * (Math.PI / 180);
          const seg = (r0: number, r1: number, fill: string, key: string) => (
            <path
              key={key}
              d={`M ${100 + r0 * Math.cos(a0)} ${100 + r0 * Math.sin(a0)} L ${100 + r1 * Math.cos(a0)} ${100 + r1 * Math.sin(a0)} A ${r1} ${r1} 0 0 1 ${100 + r1 * Math.cos(a1)} ${100 + r1 * Math.sin(a1)} L ${100 + r0 * Math.cos(a1)} ${100 + r0 * Math.sin(a1)} A ${r0} ${r0} 0 0 0 ${100 + r0 * Math.cos(a0)} ${100 + r0 * Math.sin(a0)} Z`}
              fill={fill}
            />
          );
          const dark = i % 2 === 0;
          const tx = 100 + 90 * Math.cos((a0 + a1) / 2);
          const ty = 100 + 90 * Math.sin((a0 + a1) / 2);
          return (
            <g key={n}>
              {seg(18, 46, dark ? "#111827" : "#f5f0e6", `s1-${n}`)}
              {seg(56, 84, dark ? "#111827" : "#f5f0e6", `s2-${n}`)}
              {seg(84, 96, dark ? "#dc2626" : "#16a34a", `d-${n}`)}
              {seg(46, 56, dark ? "#dc2626" : "#16a34a", `t-${n}`)}
              <text x={tx} y={ty} textAnchor="middle" dominantBaseline="middle" fontSize="8" fill="#fff" fontWeight="bold">
                {n}
              </text>
            </g>
          );
        })}
        <circle cx="100" cy="100" r="18" fill="#16a34a" />
        <circle cx="100" cy="100" r="8" fill="#dc2626" />
      </svg>
      <div className="flex gap-1.5">
        <button type="button" className={BTN} disabled={darts.length === 0 || finished} onClick={nextRound}>
          {t("この組を確定")}
        </button>
        <span className={MUTED}>{t("残り {n} 投", { n: 3 - darts.length })}</span>
      </div>
      {rounds.length > 0 && (
        <ul className="space-y-0.5 text-sm text-slate-500 dark:text-slate-400">
          {rounds.map((r, i) => (
            <li key={i}>
              R{i + 1}: {r.map((d) => d.label).join(" / ")} = {r.reduce((s, d) => s + d.score, 0)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ================= C6: 数字おぼえ ================= */

const NUM_COURSES = {
  pi: {
    label: "円周率",
    stream: "141592653589793238462643383279502884197169399375105820974944592307816406286208998628034825342117067982148086513282306647",
    head: "3.",
  },
  squares: {
    label: "平方数（1²〜30²）",
    stream: Array.from({ length: 30 }, (_, i) => String((i + 1) ** 2)).join(""),
    head: "",
  },
  fib: {
    label: "フィボナッチ数",
    stream: (() => {
      const out: string[] = [];
      let a = 0;
      let b = 1;
      for (let i = 0; i < 30; i++) {
        out.push(String(a));
        [a, b] = [b, a + b];
      }
      return out.join("");
    })(),
    head: "",
  },
} as const;

type NumCourse = keyof typeof NUM_COURSES;

export function NummemoryApp() {
  const [course, setCourse] = useState<NumCourse>("pi");
  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [lastRun, setLastRun] = useState<number | null>(null);
  const [best, setBest] = useLocal<Record<string, number>>("webos.numrecall.best.v1", {});
  const data = NUM_COURSES[course];

  const start = () => {
    setPos(0);
    setPlaying(true);
    setLastRun(null);
  };

  const tap = (d: string) => {
    if (!playing) return;
    if (data.stream[pos] === d) {
      const np = pos + 1;
      setPos(np);
      beep(700, 0.05, "sine", 0.05);
      if (np >= data.stream.length) {
        setPlaying(false);
        setLastRun(np);
        if (np > (best[course] ?? 0)) setBest({ ...best, [course]: np });
      }
    } else {
      setPlaying(false);
      setLastRun(pos);
      if (pos > (best[course] ?? 0)) setBest({ ...best, [course]: pos });
      beep(200, 0.25, "sawtooth", 0.08);
    }
  };

  const switchCourse = (c: NumCourse) => {
    setCourse(c);
    setPos(0);
    setPlaying(false);
    setLastRun(null);
  };

  return (
    <div className={ROOT}>
      <AppHeader title={t("数字おぼえ")} sub={t("数字の並びを1桁ずつ思い出して押していきます")} />
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(NUM_COURSES) as NumCourse[]).map((c) => (
          <button key={c} type="button" className={course === c ? BTN : CHIP} onClick={() => switchCourse(c)}>
            {NUM_COURSES[c].label}
          </button>
        ))}
      </div>
      <div className="rounded-[var(--wos-radius-lg)] bg-white p-4 shadow-[var(--wos-shadow)] ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
        <p className="break-all font-mono text-lg leading-relaxed">
          <span className="text-slate-400">{data.head}</span>
          <span className="font-bold text-sky-500">{data.stream.slice(0, pos)}</span>
          <span className="text-slate-300 dark:text-slate-600">{"?".repeat(Math.min(24, data.stream.length - pos))}</span>
        </p>
        <p className="mt-2 text-sm">
          {playing ? (
            <>{t("{n} 桁目まで正解", { n: pos })}</>
          ) : lastRun !== null ? (
            <span className="font-semibold">
              {t("記録 {n} 桁", { n: lastRun })}
              {best[course] !== undefined && (
                <span className={MUTED}>
                  {" "}
                  / {t("最長 {best} 桁", { best: best[course] })}
                  {lastRun > 0 && `（${lastRun >= (best[course] ?? 0) ? t("最長タイ以上") : t("最長まで あと {d} 桁", { d: (best[course] ?? 0) - lastRun })}）`}
                </span>
              )}
            </span>
          ) : (
            <span className={MUTED}>{t("最長記録：{best} 桁", { best: best[course] ?? 0 })}</span>
          )}
        </p>
        {!playing && (
          <button type="button" className={`${BTN} mt-3`} onClick={start}>
            {lastRun !== null ? t("もう一度挑戦") : t("挑戦をはじめる")}
          </button>
        )}
        <div className="mx-auto mt-3 grid max-w-xs grid-cols-3 gap-1.5">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", ""].map((d, i) =>
            d ? (
              <button
                key={i}
                type="button"
                disabled={!playing}
                onClick={() => tap(d)}
                className="rounded-xl bg-slate-100 py-3 font-mono text-xl font-bold ring-1 ring-slate-200 transition hover:bg-slate-200 active:scale-95 disabled:opacity-40 dark:bg-slate-700/60 dark:ring-slate-600 dark:hover:bg-slate-700"
              >
                {d}
              </button>
            ) : (
              <span key={i} />
            ),
          )}
        </div>
      </div>
      <p className={MUTED}>
        {t("間違えた桁で終了です。平方数は 1, 4, 9, 16, 25…、フィボナッチは 0, 1, 1, 2, 3, 5, 8… をつなげた並びです。")}
      </p>
    </div>
  );
}

