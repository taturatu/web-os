import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph, StarRating } from "../../components/AppIcon";
import { AppHeader, BTN, BTN2, CARD as KIT_CARD, H, IN, LBL, ROOT, SECT as KIT_SECT, SEL, Switch, Tabs, beep, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-newhealth";

/* 健康・運動パック（2026-11-30）：記録とタイマー中心の新規アプリ18本。
   記録は useLocal で保存し、日付ごとの履歴と簡易集計まで動く。
   医療的な診断・断定はせず「目安」「記録」に留める。
   B15（2026-12-01）で全18本を完全改修：デザイン刷新（アプリ別アクセント色の
   ヘッダー／KPIカード／セクション構成）＋実用機能を各10個以上追加。
   既存の保存キー（webos.workoutlog.*／webos.plank.*／webos.runlog.*／
   webos.cyclelog.*／webos.sleeplog.*／webos.moodlog.*／webos.symptom.*／
   webos.hospitallog.*／webos.hearing.*／webos.calog.*／webos.bodytemp.*／
   webos.heartrate.*／webos.stepslog.*／webos.balance.*／webos.squat.*）は
   形式不変で維持し、追加分は新規キー（webos.newhealth.*）と
   optional フィールドのみを使う。日付はすべてローカル日付で扱う。 */

/* D15: local CARD/SECT now alias the shared WebUI kit (light/dark). */
const CARD = KIT_CARD;
const NUM = IN + " w-full font-mono";
const SECT = KIT_SECT;
const num = (s: string) => {
  const v = parseFloat(s);
  return isNaN(v) ? 0 : v;
};
const fmt = (v: number, d = 1): string => {
  if (!isFinite(v)) return "—";
  const p = 10 ** d;
  return String(Math.round(v * p) / p);
};
const dstr = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = (): string => dstr(new Date());
const parseD = (s: string) => new Date(s + "T00:00:00");
const addDays = (s: string, n: number) => {
  const d = parseD(s);
  d.setDate(d.getDate() + n);
  return dstr(d);
};
const diffDays = (a: string, b: string) => Math.round((parseD(a).getTime() - parseD(b).getTime()) / 86400000);
const mmss = (sec: number): string => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
/** 日付文字列の集合から、今日（無ければ昨日）までの連続日数を数える。 */
const streakOf = (dates: Iterable<string>): number => {
  const set = new Set(dates);
  let n = 0;
  const d = new Date();
  if (!set.has(dstr(d))) d.setDate(d.getDate() - 1);
  while (set.has(dstr(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
};
function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 py-1 last:border-0 dark:border-slate-700/50">
      <span className="text-xs text-slate-500 dark:text-slate-400">{k}</span>
      <span className="font-mono text-sm tabular-nums">{v}</span>
    </div>
  );
}
const EMPTY = <div className="text-sm text-slate-500 dark:text-slate-400">{t("まだ記録がありません")}</div>;
function saveTextFile(name: string, text: string, type = "text/plain") {
  try {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch { /* download unavailable */ }
}
const csvCell = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
const toCsv = (rows: string[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\n");

/* ---------- B15 共通部品（このファイル内専用） ---------- */
const ACC: Record<string, { chip: string; grad: string; bar: string }> = {
  violet: { chip: "bg-violet-500/15 text-violet-700 dark:text-violet-300 ring-violet-400/40", grad: "from-violet-500/20", bar: "bg-violet-500" },
  sky: { chip: "bg-sky-500/15 text-sky-700 dark:text-sky-300 ring-sky-400/40", grad: "from-sky-500/20", bar: "bg-sky-500" },
  emerald: { chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-emerald-400/40", grad: "from-emerald-500/20", bar: "bg-emerald-500" },
  amber: { chip: "bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-amber-400/40", grad: "from-amber-500/20", bar: "bg-amber-500" },
  cyan: { chip: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 ring-cyan-400/40", grad: "from-cyan-500/20", bar: "bg-cyan-500" },
  rose: { chip: "bg-rose-500/15 text-rose-700 dark:text-rose-300 ring-rose-400/40", grad: "from-rose-500/20", bar: "bg-rose-500" },
  teal: { chip: "bg-teal-500/15 text-teal-700 dark:text-teal-300 ring-teal-400/40", grad: "from-teal-500/20", bar: "bg-teal-500" },
  lime: { chip: "bg-lime-500/15 text-lime-700 dark:text-lime-300 ring-lime-400/40", grad: "from-lime-500/20", bar: "bg-lime-500" },
  orange: { chip: "bg-orange-500/15 text-orange-700 dark:text-orange-300 ring-orange-400/40", grad: "from-orange-500/20", bar: "bg-orange-500" },
  fuchsia: { chip: "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 ring-fuchsia-400/40", grad: "from-fuchsia-500/20", bar: "bg-fuchsia-500" },
};
/* D15: header is the kit AppHeader — no emoji icon tile (icon/acc kept
   in the signature so existing call sites stay untouched). */
function Head({ title, sub }: { icon: string; title: string; sub: string; acc: string }) {
  return <AppHeader title={title} sub={sub} />;
}
function Kpi({ k, v, acc }: { k: string; v: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (
    <div className={`rounded-2xl bg-gradient-to-br ${a.grad} to-transparent bg-white p-3 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-600`}>
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{k}</div>
      <div className="mt-0.5 break-all font-mono text-lg font-semibold leading-tight tabular-nums">{v}</div>
    </div>
  );
}
function CopyBtn({ text, label }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className={BTN2} onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1200); } catch { /* clipboard unavailable */ }
    }}>{done ? t("コピーしました") : (label ?? t("コピー"))}</button>
  );
}
function Bar({ pct, acc }: { pct: number; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (
    <div className="h-2 overflow-hidden rounded bg-slate-200 dark:bg-slate-900">
      <div className={`h-full ${a.bar}`} style={{ width: Math.max(0, Math.min(100, pct)) + "%" }} />
    </div>
  );
}
/** 汎用カウントダウンタイマー（終了時に beep。soundRef が false の間は無音）。 */
function useCountdown(onDone?: () => void, soundRef?: { current: boolean }) {
  const [remain, setRemain] = useState(0);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running) return;
    if (remain <= 0) {
      setRunning(false);
      if (soundRef?.current !== false) beep(1320, 0.35);
      onDone?.();
      return;
    }
    const id = setTimeout(() => setRemain((r) => r - 1), 1000);
    return () => clearTimeout(id);
  }, [running, remain]);
  const start = (sec: number) => { setRemain(sec); setRunning(true); };
  const stop = () => setRunning(false);
  const reset = () => { setRunning(false); setRemain(0); };
  return { remain, running, start, stop, reset, setRemain };
}
/** 汎用カウントアップタイマー（秒）。 */
function useCountUp() {
  const [sec, setSec] = useState(0);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [running]);
  const reset = () => { setRunning(false); setSec(0); };
  return { sec, running, setRunning, reset, setSec };
}

/* ---------------- ストレッチ ---------------- */
const STRETCH_PARTS: { id: string; name: string; steps: { name: string; sec: number }[] }[] = [
  { id: "neck", name: "首", steps: [
    { name: "首を右に倒す", sec: 20 }, { name: "首を左に倒す", sec: 20 }, { name: "首をゆっくり回す", sec: 30 },
  ] },
  { id: "shoulder", name: "肩", steps: [
    { name: "肩を大きく回す", sec: 30 }, { name: "肩甲骨を寄せる", sec: 20 }, { name: "腕を胸の前で引く", sec: 20 },
  ] },
  { id: "waist", name: "腰", steps: [
    { name: "腰を左右にひねる", sec: 30 }, { name: "前屈で背中を伸ばす", sec: 30 }, { name: "猫のポーズで丸める", sec: 20 },
  ] },
  { id: "leg", name: "脚", steps: [
    { name: "もも裏を伸ばす", sec: 30 }, { name: "ふくらはぎを伸ばす", sec: 30 }, { name: "股関節を開く", sec: 20 },
  ] },
];
type StretchLog = { date: string; part: string; sec: number };
export function StretchApp() {
  const [log, setLog] = useLocal<StretchLog[]>("webos.newhealth.stretch.log.v1", []);
  const [fav, setFav] = useLocal("webos.newhealth.stretch.fav.v1", "");
  const [soundOn, setSoundOn] = useLocal("webos.newhealth.stretch.sound.v1", true);
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;
  const [part, setPart] = useState(() => STRETCH_PARTS.find((p) => p.id === fav) ?? STRETCH_PARTS[0]);
  const [idx, setIdx] = useState(0);
  const [extra, setExtra] = useState(0);
  const [auto, setAuto] = useState(false);
  const idxRef = useRef(idx);
  idxRef.current = idx;
  const partRef = useRef(part);
  partRef.current = part;
  const autoRef = useRef(auto);
  autoRef.current = auto;
  const timerRef = useRef<ReturnType<typeof useCountdown> | null>(null);
  const recordSession = () => {
    const p = partRef.current;
    const sec = p.steps.reduce((s, x) => s + x.sec, 0);
    setLog((prev) => [{ date: today(), part: p.name, sec }, ...prev]);
  };
  const timer = useCountdown(() => {
    if (!autoRef.current) return;
    const p = partRef.current;
    const i = idxRef.current;
    if (i < p.steps.length - 1) {
      setIdx(i + 1);
      setExtra(0);
      setTimeout(() => timerRef.current?.start(p.steps[i + 1].sec), 60);
    } else {
      setAuto(false);
      recordSession();
    }
  }, soundRef);
  timerRef.current = timer;
  const step = part.steps[idx];
  const effSec = Math.max(5, step.sec + extra);
  const shown = timer.remain > 0 || timer.running ? timer.remain : effSec;
  const selectPart = (p: typeof part) => { setPart(p); setIdx(0); setExtra(0); setAuto(false); timer.reset(); };
  const td = today();
  const todayLog = log.filter((l) => l.date === td);
  const todaySec = todayLog.reduce((s, l) => s + l.sec, 0);
  const weekSec = log.filter((l) => diffDays(td, l.date) >= 0 && diffDays(td, l.date) < 7).reduce((s, l) => s + l.sec, 0);
  const streak = streakOf(log.map((l) => l.date));
  const logText = log.map((l) => `${l.date} ${t(l.part)} ${mmss(l.sec)}`).join("\n");
  const startAuto = () => { setIdx(0); setExtra(0); setAuto(true); timer.start(part.steps[0].sec); };
  return (
    <div className={ROOT}>
      <Head icon="🧘" title={t("ストレッチ")} sub={t("部位別の手順とタイマー")} acc="teal" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今日の実施")} v={`${todayLog.length}${t("回")}・${mmss(todaySec)}`} acc="teal" />
        <Kpi k={t("直近7日の合計")} v={mmss(weekSec)} acc="teal" />
        <Kpi k={t("連続日数")} v={`${streak}${t("日")}`} acc="teal" />
      </div>
      <div className="flex flex-wrap gap-2">
        {STRETCH_PARTS.map((p) => (
          <button key={p.id} className={part.id === p.id ? BTN : BTN2} onClick={() => selectPart(p)}>{t(p.name)}{fav === p.id ? " ★" : ""}</button>
        ))}
        <button className={BTN2} onClick={() => setFav(part.id === fav ? "" : part.id)}>{fav === part.id ? t("お気に入りを外す") : t("この部位をお気に入りに")}</button>
      </div>
      <div className={CARD}>
        <div className="mb-1 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>{t("手順")} {idx + 1} / {part.steps.length}</span>
          <span>{t("全体の進み具合")} {Math.round(((idx + (timer.running || timer.remain > 0 ? (effSec - timer.remain) / effSec : 0)) / part.steps.length) * 100)}%</span>
        </div>
        <Bar pct={((idx + (timer.running || timer.remain > 0 ? (effSec - timer.remain) / effSec : 0)) / part.steps.length) * 100} acc="teal" />
        <div className="mt-2 text-lg font-semibold">{t(step.name)}</div>
        <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t("目安")} {effSec}{t("秒")}</div>
        <div className="my-3 text-center font-mono text-5xl">{shown}{t("秒")}</div>
        <div className="mb-2"><Bar pct={effSec > 0 ? ((effSec - shown) / effSec) * 100 : 0} acc="teal" /></div>
        <div className="flex flex-wrap justify-center gap-2">
          <button className={BTN2} disabled={idx <= 0} onClick={() => { setIdx(idx - 1); setExtra(0); setAuto(false); timer.reset(); }}>{t("前の手順へ")}</button>
          {!timer.running
            ? <button className={BTN} onClick={() => timer.start(timer.remain > 0 ? timer.remain : effSec)}>{t("開始")}</button>
            : <button className={BTN2} onClick={timer.stop}>{t("一時停止")}</button>}
          <button className={BTN2} onClick={() => { setAuto(false); timer.reset(); }}>{t("リセット")}</button>
          <button className={BTN2} disabled={idx >= part.steps.length - 1}
            onClick={() => { setIdx(idx + 1); setExtra(0); setAuto(false); timer.reset(); }}>{t("次の手順へ")}</button>
        </div>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <button className={BTN2} onClick={() => setExtra(extra - 10)}>−10{t("秒")}</button>
          <button className={BTN2} onClick={() => setExtra(extra + 10)}>＋10{t("秒")}</button>
          <button className={auto ? BTN : BTN2} onClick={() => (auto ? setAuto(false) : startAuto())}>{auto ? t("通し再生を止める") : t("最初から通しで開始")}</button>
          <button className={BTN2} onClick={() => setSoundOn(!soundOn)}>{soundOn ? t("終了音：オン") : t("終了音：オフ")}</button>
        </div>
        {idx === part.steps.length - 1 && timer.remain === 0 && !timer.running && (
          <div className="mt-2 text-center text-sm text-emerald-300">{t("最後の手順です。おつかれさまでした")}</div>
        )}
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("手順一覧")}</div>
        <div className="mt-1">
          {part.steps.map((s, i) => (
            <Row key={i} k={`${i + 1}. ${t(s.name)}`} v={`${s.sec}${t("秒")}`} />
          ))}
        </div>
      </div>
      <div className={CARD}>
        <div className="mb-1 flex items-center justify-between">
          <span className={SECT}>{t("実施の記録")}</span>
          <span className="flex gap-2">
            <button className={BTN2} onClick={recordSession}>{t("この部位を記録")}</button>
            <CopyBtn text={logText} />
            <button className={BTN2} onClick={() => saveTextFile("stretch-log.csv", toCsv([[t("日付"), t("部位"), t("秒")], ...log.map((l) => [l.date, t(l.part), String(l.sec)])]), "text/csv")}>{t("CSV保存")}</button>
          </span>
        </div>
        {log.slice(0, 10).map((l, i) => <Row key={i} k={`${l.date} ${t(l.part)}`} v={mmss(l.sec)} />)}
        {log.length === 0 && EMPTY}
      </div>
    </div>
  );
}

/* ---------------- 筋トレ記録 ---------------- */
type WorkoutEntry = { date: string; name: string; reps: number; sets: number; weight: number };
const WORKOUT_PRESETS = ["腕立て伏せ", "スクワット", "腹筋", "懸垂", "ダンベルカール", "レッグレイズ"];
export function WorkoutlogApp() {
  const [entries, setEntries] = useLocal<WorkoutEntry[]>("webos.workoutlog.entries.v1", []);
  const [customPresets, setCustomPresets] = useLocal<string[]>("webos.newhealth.workout.presets.v1", []);
  const [date, setDate] = useState(today());
  const [name, setName] = useState(WORKOUT_PRESETS[0]);
  const [reps, setReps] = useState("10");
  const [sets, setSets] = useState("3");
  const [weight, setWeight] = useState("0");
  const [newPreset, setNewPreset] = useState("");
  const [editTarget, setEditTarget] = useState<WorkoutEntry | null>(null);
  const [query, setQuery] = useState("");
  const [month, setMonth] = useState("");
  const [sort, setSort] = useState<"date" | "volume">("date");
  const presets = [...WORKOUT_PRESETS, ...customPresets];
  const volume = (e: WorkoutEntry) => e.reps * e.sets * (e.weight > 0 ? e.weight : 1);
  const totals = useMemo(() => {
    const m = new Map<string, number>();
    entries.forEach((e) => m.set(e.name, (m.get(e.name) ?? 0) + e.reps * e.sets));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [entries]);
  const bests = useMemo(() => {
    const m = new Map<string, { maxWeight: number; maxReps: number }>();
    entries.forEach((e) => {
      const cur = m.get(e.name) ?? { maxWeight: 0, maxReps: 0 };
      cur.maxWeight = Math.max(cur.maxWeight, e.weight);
      cur.maxReps = Math.max(cur.maxReps, e.reps * e.sets);
      m.set(e.name, cur);
    });
    return [...m.entries()];
  }, [entries]);
  const td = today();
  const weekStart = addDays(td, -6);
  const todayVol = entries.filter((e) => e.date === td).reduce((s, e) => s + volume(e), 0);
  const weekVol = entries.filter((e) => e.date >= weekStart && e.date <= td).reduce((s, e) => s + volume(e), 0);
  const streak = streakOf(entries.map((e) => e.date));
  const shown = useMemo(() => {
    let list = entries.filter((e) => (!query || e.name.includes(query)) && (!month || e.date.startsWith(month)));
    if (sort === "volume") list = [...list].sort((a, b) => volume(b) - volume(a));
    return list;
  }, [entries, query, month, sort]);
  const fillForm = (e: WorkoutEntry) => { setDate(e.date); setName(e.name); setReps(String(e.reps)); setSets(String(e.sets)); setWeight(String(e.weight)); };
  const add = () => {
    if (!name.trim()) return;
    const entry: WorkoutEntry = { date, name: name.trim(), reps: num(reps), sets: num(sets), weight: num(weight) };
    if (editTarget) {
      setEntries(entries.map((e) => (e === editTarget ? entry : e)));
      setEditTarget(null);
    } else {
      setEntries([entry, ...entries]);
    }
  };
  const allText = entries.map((e) => `${e.date} ${e.name} ${e.reps}×${e.sets}${e.weight > 0 ? ` ${e.weight}kg` : ""}`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="weight" title={t("筋トレ記録")} sub={t("種目・回数・セット・重量の記録")} acc="orange" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今日のボリューム")} v={todayVol.toLocaleString()} acc="orange" />
        <Kpi k={t("直近7日のボリューム")} v={weekVol.toLocaleString()} acc="orange" />
        <Kpi k={t("連続日数")} v={`${streak}${t("日")}`} acc="orange" />
      </div>
      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <button key={p} className={name === p ? BTN : BTN2} onClick={() => setName(p)}>{t(p)}</button>
        ))}
      </div>
      <div className="flex gap-2">
        <input className={IN + " flex-1"} value={newPreset} onChange={(e) => setNewPreset(e.target.value)} placeholder={t("種目を追加")} />
        <button className={BTN2} onClick={() => { const v = newPreset.trim(); if (v && !presets.includes(v)) { setCustomPresets([...customPresets, v]); setName(v); } setNewPreset(""); }}>{t("種目を追加")}</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className={LBL}>{t("日付")}<input type="date" className={IN} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className={LBL}>{t("種目")}<input className={IN} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className={LBL}>{t("回数")}<input className={NUM} value={reps} inputMode="numeric" onChange={(e) => setReps(e.target.value)} /></label>
        <label className={LBL}>{t("セット数")}<input className={NUM} value={sets} inputMode="numeric" onChange={(e) => setSets(e.target.value)} /></label>
        <label className={LBL}>{t("重量（kg）")}<input className={NUM} value={weight} inputMode="decimal" onChange={(e) => setWeight(e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={add}>{editTarget ? t("更新") : `＋ ${t("追加")}`}</button>
        {editTarget && <button className={BTN2} onClick={() => setEditTarget(null)}>{t("編集をやめる")}</button>}
        <CopyBtn text={allText} label={t("記録をコピー")} />
        <button className={BTN2} onClick={() => saveTextFile("workout-log.csv", toCsv([[t("日付"), t("種目"), t("回数"), t("セット数"), t("重量（kg）")], ...entries.map((e) => [e.date, e.name, String(e.reps), String(e.sets), String(e.weight)])]), "text/csv")}>{t("CSV保存")}</button>
      </div>
      {totals.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("種目別の合計回数")}</div>
          <div className="mt-1">{totals.map(([n, v]) => <Row key={n} k={n} v={`${v}${t("回")}`} />)}</div>
          <div className={`mt-2 ${SECT}`}>{t("種目別のベスト")}</div>
          <div className="mt-1">{bests.map(([n, b]) => <Row key={n} k={n} v={`${t("最大")} ${b.maxReps}${t("回")}${b.maxWeight > 0 ? ` / ${b.maxWeight}kg` : ""}`} />)}</div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input className={IN + " flex-1"} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("種目を検索")} />
        <input type="month" className={IN} value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t("月で絞り込み")} />
        <button className={sort === "date" ? BTN : BTN2} onClick={() => setSort("date")}>{t("日付順")}</button>
        <button className={sort === "volume" ? BTN : BTN2} onClick={() => setSort("volume")}>{t("ボリューム順")}</button>
      </div>
      <div className="flex flex-col gap-2">
        {shown.map((e, i) => (
          <div key={i} className="flex items-center gap-2 rounded-2xl bg-white px-3 py-2 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-700">
            <span className="text-xs text-slate-500 dark:text-slate-400">{e.date}</span>
            <span className="flex-1 text-sm">{e.name} {e.reps}{t("回")} × {e.sets}{t("セット")}{e.weight > 0 ? ` / ${e.weight}kg` : ""}<span className="text-xs text-slate-500 dark:text-slate-400">（{t("ボリューム")} {volume(e).toLocaleString()}）</span></span>
            <button className={BTN2} onClick={() => { setEditTarget(e); fillForm(e); }}>{t("編集")}</button>
            <button className={BTN2} onClick={() => setEntries([{ ...e }, ...entries])}>{t("複製")}</button>
            <button className={BTN2} onClick={() => setEntries(entries.filter((x) => x !== e))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {shown.length === 0 && EMPTY}
      </div>
    </div>
  );
}

/* ---------------- プランクタイマー ---------------- */
type PlankEntry = { date: string; sec: number };
export function PlankApp() {
  const [records, setRecords] = useLocal<PlankEntry[]>("webos.plank.records.v1", []);
  const [goal, setGoal] = useLocal("webos.newhealth.plank.goal.v1", "180");
  const [tickOn, setTickOn] = useLocal("webos.newhealth.plank.tick.v1", true);
  const [target, setTarget] = useState("60");
  const [mode, setMode] = useState<"up" | "down">("down");
  const [restSec, setRestSec] = useState("30");
  const up = useCountUp();
  const rest = useCountdown();
  const T = Math.max(1, Math.floor(num(target)));
  useEffect(() => {
    if (mode === "down" && up.running && up.sec >= T) {
      up.setRunning(false);
      beep(1320, 0.4);
    }
  }, [up.sec, up.running, mode, T]);
  useEffect(() => {
    if (tickOn && mode === "down" && up.running) {
      const left = T - up.sec;
      if (left <= 10 && left > 0) beep(660, 0.06, "sine", 0.06);
    }
  }, [up.sec, up.running, mode, T, tickOn]);
  const best = records.reduce((m, r) => Math.max(m, r.sec), 0);
  const shown = mode === "down" ? Math.max(0, T - up.sec) : up.sec;
  const td = today();
  const todayRecs = records.filter((r) => r.date === td);
  const todayTotal = todayRecs.reduce((s, r) => s + r.sec, 0);
  const weekTotal = records.filter((r) => diffDays(td, r.date) >= 0 && diffDays(td, r.date) < 7).reduce((s, r) => s + r.sec, 0);
  const avg = records.length ? records.reduce((s, r) => s + r.sec, 0) / records.length : 0;
  const streak = streakOf(records.map((r) => r.date));
  const G = Math.max(1, num(goal));
  const recent = [...records].slice(0, 14).reverse();
  const maxRec = Math.max(1, ...recent.map((r) => r.sec));
  const save = () => {
    if (up.sec <= 0) return;
    setRecords([{ date: today(), sec: up.sec }, ...records]);
    up.reset();
    const rs = Math.floor(num(restSec));
    if (rs > 0) rest.start(rs);
  };
  return (
    <div className={ROOT}>
      <Head icon="timer" title={t("プランクタイマー")} sub={t("目標秒数のカウントと記録")} acc="cyan" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今日の合計")} v={mmss(todayTotal)} acc="cyan" />
        <Kpi k={t("直近7日の合計")} v={mmss(weekTotal)} acc="cyan" />
        <Kpi k={t("連続日数")} v={`${streak}${t("日")}`} acc="cyan" />
      </div>
      <div>
        <Tabs value={mode} onChange={setMode} items={[
          { value: "down", label: t("カウントダウン") },
          { value: "up", label: t("カウントアップ") },
        ]} />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("目標時間（秒）")}
          <input className={NUM} value={target} inputMode="numeric" onChange={(e) => setTarget(e.target.value)} />
        </label>
        {[30, 60, 90, 120, 180].map((s) => (
          <button key={s} className={T === s ? BTN : BTN2} onClick={() => setTarget(String(s))}>{s}{t("秒")}</button>
        ))}
      </div>
      <div className={CARD}>
        <div className="text-center font-mono text-6xl">{mmss(shown)}</div>
        <div className="mt-1 text-center text-xs text-slate-500 dark:text-slate-400">{t("経過")} {mmss(up.sec)}</div>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {!up.running
            ? <button className={BTN} onClick={() => up.setRunning(true)}>{t("開始")}</button>
            : <button className={BTN2} onClick={() => up.setRunning(false)}>{t("一時停止")}</button>}
          <button className={BTN} onClick={save}>{t("停止して記録")}</button>
          <button className={BTN2} onClick={up.reset}>{t("リセット")}</button>
          <button className={BTN2} onClick={() => setTickOn(!tickOn)}>{tickOn ? t("残り10秒の音：オン") : t("残り10秒の音：オフ")}</button>
        </div>
        {(rest.running || rest.remain > 0) && (
          <div className="mt-3 text-center text-sm text-cyan-300">{t("休憩中")} {mmss(rest.remain)}</div>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("セット間の休憩（秒）")}
          <input className={NUM} value={restSec} inputMode="numeric" onChange={(e) => setRestSec(e.target.value)} />
        </label>
        <label className={LBL}>{t("1日の目標（秒）")}
          <input className={NUM} value={goal} inputMode="numeric" onChange={(e) => setGoal(e.target.value)} />
        </label>
      </div>
      <div className={CARD}>
        <Row k={t("今日のセット数")} v={`${todayRecs.length}${t("セット")}`} />
        <Row k={t("今日の目標達成率")} v={`${Math.min(100, Math.round((todayTotal / G) * 100))}%`} />
        <div className="mt-1"><Bar pct={(todayTotal / G) * 100} acc="cyan" /></div>
        <Row k={t("ベスト記録")} v={best ? mmss(best) : "—"} />
        <Row k={t("平均")} v={records.length ? mmss(avg) : "—"} />
      </div>
      {recent.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("直近のグラフ")}</div>
          <div className="mt-2 flex h-24 items-end gap-1">
            {recent.map((r, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[9px] text-slate-500 dark:text-slate-300">{r.sec}</span>
                <div className="w-full rounded-t bg-cyan-500" style={{ height: `${Math.max(3, (r.sec / maxRec) * 100)}%` }} />
                <span className="text-[9px] text-slate-500">{r.date.slice(5)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className={CARD}>
        <div className="mb-1 flex items-center justify-between">
          <span className={SECT}>{t("記録")}</span>
          <button className={BTN2} onClick={() => saveTextFile("plank-log.csv", toCsv([[t("日付"), t("秒")], ...records.map((r) => [r.date, String(r.sec)])]), "text/csv")}>{t("CSV保存")}</button>
        </div>
        {records.slice(0, 14).map((r, i) => (
          <div key={i} className="flex items-center gap-2 border-b border-slate-200 py-1 last:border-0 dark:border-slate-700/50">
            <span className="flex-1 text-xs text-slate-500 dark:text-slate-400">{r.date}</span>
            <span className="font-mono text-sm">{mmss(r.sec)}</span>
            <button className={BTN2} onClick={() => setRecords(records.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {records.length === 0 && EMPTY}
      </div>
    </div>
  );
}

/* ---------------- ランニング記録 ---------------- */
type RunEntry = { date: string; km: number; min: number };
const paceStr = (km: number, min: number): string => {
  if (km <= 0) return "—";
  const p = min / km;
  return `${Math.floor(p)}:${String(Math.round((p % 1) * 60)).padStart(2, "0")} /km`;
};
export function RunlogApp() {
  const [entries, setEntries] = useLocal<RunEntry[]>("webos.runlog.entries.v1", []);
  const [weight, setWeight] = useLocal("webos.newhealth.run.weight.v1", "60");
  const [monthGoal, setMonthGoal] = useLocal("webos.newhealth.run.goal.v1", "50");
  const [date, setDate] = useState(today());
  const [km, setKm] = useState("5");
  const [min, setMin] = useState("30");
  const [editTarget, setEditTarget] = useState<RunEntry | null>(null);
  const [month, setMonth] = useState("");
  const [sort, setSort] = useState<"date" | "km" | "pace">("date");
  const monthNow = today().slice(0, 7);
  const monthKm = entries.filter((e) => e.date.startsWith(monthNow)).reduce((s, e) => s + e.km, 0);
  const weekKm = entries.filter((e) => diffDays(today(), e.date) >= 0 && diffDays(today(), e.date) < 7).reduce((s, e) => s + e.km, 0);
  const totKm = entries.reduce((s, e) => s + e.km, 0);
  const totMin = entries.reduce((s, e) => s + e.min, 0);
  const bestPace = entries.filter((e) => e.km > 0).reduce((b, e) => (b === null || e.min / e.km < b ? e.min / e.km : b), null as number | null);
  const longest = entries.reduce((m, e) => Math.max(m, e.km), 0);
  const W = Math.max(1, num(weight));
  const kcalOf = (e: RunEntry) => Math.round(W * e.km * 1.05);
  const MG = Math.max(1, num(monthGoal));
  const byMonth = useMemo(() => {
    const m = new Map<string, { km: number; n: number }>();
    entries.forEach((e) => {
      const k = e.date.slice(0, 7);
      const cur = m.get(k) ?? { km: 0, n: 0 };
      cur.km += e.km; cur.n += 1;
      m.set(k, cur);
    });
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [entries]);
  const shown = useMemo(() => {
    let list = month ? entries.filter((e) => e.date.startsWith(month)) : [...entries];
    if (sort === "km") list = [...list].sort((a, b) => b.km - a.km);
    if (sort === "pace") list = [...list].sort((a, b) => (a.km > 0 ? a.min / a.km : 1e9) - (b.km > 0 ? b.min / b.km : 1e9));
    return list;
  }, [entries, month, sort]);
  const recent = [...entries].slice(0, 10).reverse();
  const maxKm = Math.max(1, ...recent.map((e) => e.km));
  const fillForm = (e: RunEntry) => { setDate(e.date); setKm(String(e.km)); setMin(String(e.min)); };
  const add = () => {
    const entry: RunEntry = { date, km: num(km), min: num(min) };
    if (editTarget) { setEntries(entries.map((e) => (e === editTarget ? entry : e))); setEditTarget(null); }
    else setEntries([entry, ...entries]);
  };
  return (
    <div className={ROOT}>
      <Head icon="🏃" title={t("ランニング記録")} sub={t("距離と時間、ペースの記録")} acc="lime" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今月の合計距離")} v={`${fmt(monthKm)} km`} acc="lime" />
        <Kpi k={t("直近7日の距離")} v={`${fmt(weekKm)} km`} acc="lime" />
        <Kpi k={t("最長距離")} v={`${fmt(longest)} km`} acc="lime" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className={LBL}>{t("日付")}<input type="date" className={IN} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className={LBL}>{t("距離（km）")}<input className={NUM} value={km} inputMode="decimal" onChange={(e) => setKm(e.target.value)} /></label>
        <label className={LBL}>{t("時間（分）")}<input className={NUM} value={min} inputMode="decimal" onChange={(e) => setMin(e.target.value)} /></label>
      </div>
      <div className={CARD}>
        <Row k={t("ペース")} v={paceStr(num(km), num(min))} />
        <Row k={t("消費カロリー目安")} v={`${Math.round(W * num(km) * 1.05)} kcal`} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={add}>{editTarget ? t("更新") : `＋ ${t("追加")}`}</button>
        {editTarget && <button className={BTN2} onClick={() => setEditTarget(null)}>{t("編集をやめる")}</button>}
        <button className={BTN2} onClick={() => saveTextFile("run-log.csv", toCsv([[t("日付"), "km", t("分")], ...entries.map((e) => [e.date, String(e.km), String(e.min)])]), "text/csv")}>{t("CSV保存")}</button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("体重（kg）")}
          <input className={NUM} value={weight} inputMode="decimal" onChange={(e) => setWeight(e.target.value)} />
        </label>
        <label className={LBL}>{t("今月の目標距離（km）")}
          <input className={NUM} value={monthGoal} inputMode="decimal" onChange={(e) => setMonthGoal(e.target.value)} />
        </label>
      </div>
      <div className={CARD}>
        <Row k={t("今月の目標達成率")} v={`${Math.min(100, Math.round((monthKm / MG) * 100))}%`} />
        <div className="mt-1"><Bar pct={(monthKm / MG) * 100} acc="lime" /></div>
        <Row k={t("全体の平均ペース")} v={totKm > 0 ? paceStr(totKm, totMin) : "—"} />
        <Row k={t("ベストペース")} v={bestPace !== null ? paceStr(1, bestPace) : "—"} />
      </div>
      {byMonth.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("月別集計")}</div>
          <div className="mt-1">{byMonth.map(([k, v]) => <Row key={k} k={k} v={`${fmt(v.km)} km / ${v.n}${t("回")}`} />)}</div>
        </div>
      )}
      {recent.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("距離のグラフ")}</div>
          <div className="mt-2 flex h-24 items-end gap-1">
            {recent.map((e, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[9px] text-slate-500 dark:text-slate-300">{fmt(e.km)}</span>
                <div className="w-full rounded-t bg-lime-500" style={{ height: `${Math.max(3, (e.km / maxKm) * 100)}%` }} />
                <span className="text-[9px] text-slate-500">{e.date.slice(5)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input type="month" className={IN} value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t("月で絞り込み")} />
        <button className={sort === "date" ? BTN : BTN2} onClick={() => setSort("date")}>{t("日付順")}</button>
        <button className={sort === "km" ? BTN : BTN2} onClick={() => setSort("km")}>{t("距離順")}</button>
        <button className={sort === "pace" ? BTN : BTN2} onClick={() => setSort("pace")}>{t("ペース順")}</button>
      </div>
      <div className="flex flex-col gap-2">
        {shown.map((e, i) => (
          <div key={i} className="flex items-center gap-2 rounded-2xl bg-white px-3 py-2 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-700">
            <span className="text-xs text-slate-500 dark:text-slate-400">{e.date}</span>
            <span className="flex-1 text-sm">{fmt(e.km)} km / {fmt(e.min, 0)}{t("分")}（{paceStr(e.km, e.min)}）<span className="text-xs text-slate-500 dark:text-slate-400"> {kcalOf(e)} kcal</span></span>
            <button className={BTN2} onClick={() => { setEditTarget(e); fillForm(e); }}>{t("編集")}</button>
            <button className={BTN2} onClick={() => setEntries([{ ...e }, ...entries])}>{t("複製")}</button>
            <button className={BTN2} onClick={() => setEntries(entries.filter((x) => x !== e))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {shown.length === 0 && EMPTY}
      </div>
    </div>
  );
}

/* ---------------- サイクリング記録 ---------------- */
type CycleEntry = { date: string; km: number; min: number };
export function CyclelogApp() {
  const [entries, setEntries] = useLocal<CycleEntry[]>("webos.cyclelog.entries.v1", []);
  const [weight, setWeight] = useLocal("webos.newhealth.cycle.weight.v1", "60");
  const [monthGoal, setMonthGoal] = useLocal("webos.newhealth.cycle.goal.v1", "100");
  const [date, setDate] = useState(today());
  const [km, setKm] = useState("20");
  const [min, setMin] = useState("60");
  const [editTarget, setEditTarget] = useState<CycleEntry | null>(null);
  const [month, setMonth] = useState("");
  const [sort, setSort] = useState<"date" | "km" | "speed">("date");
  const monthNow = today().slice(0, 7);
  const monthKm = entries.filter((e) => e.date.startsWith(monthNow)).reduce((s, e) => s + e.km, 0);
  const weekKm = entries.filter((e) => diffDays(today(), e.date) >= 0 && diffDays(today(), e.date) < 7).reduce((s, e) => s + e.km, 0);
  const totKm = entries.reduce((s, e) => s + e.km, 0);
  const totMin = entries.reduce((s, e) => s + e.min, 0);
  const fastest = entries.filter((e) => e.min > 0).reduce((m, e) => Math.max(m, (e.km / e.min) * 60), 0);
  const longest = entries.reduce((m, e) => Math.max(m, e.km), 0);
  const W = Math.max(1, num(weight));
  const kcalOf = (e: CycleEntry) => Math.round(W * (e.min / 60) * 6.8);
  const MG = Math.max(1, num(monthGoal));
  const speed = num(min) > 0 ? (num(km) / num(min)) * 60 : 0;
  const byMonth = useMemo(() => {
    const m = new Map<string, { km: number; n: number }>();
    entries.forEach((e) => {
      const k = e.date.slice(0, 7);
      const cur = m.get(k) ?? { km: 0, n: 0 };
      cur.km += e.km; cur.n += 1;
      m.set(k, cur);
    });
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [entries]);
  const shown = useMemo(() => {
    let list = month ? entries.filter((e) => e.date.startsWith(month)) : [...entries];
    if (sort === "km") list = [...list].sort((a, b) => b.km - a.km);
    if (sort === "speed") list = [...list].sort((a, b) => (b.min > 0 ? b.km / b.min : 0) - (a.min > 0 ? a.km / a.min : 0));
    return list;
  }, [entries, month, sort]);
  const recent = [...entries].slice(0, 10).reverse();
  const maxKm = Math.max(1, ...recent.map((e) => e.km));
  const fillForm = (e: CycleEntry) => { setDate(e.date); setKm(String(e.km)); setMin(String(e.min)); };
  const add = () => {
    const entry: CycleEntry = { date, km: num(km), min: num(min) };
    if (editTarget) { setEntries(entries.map((e) => (e === editTarget ? entry : e))); setEditTarget(null); }
    else setEntries([entry, ...entries]);
  };
  return (
    <div className={ROOT}>
      <Head icon="🚴" title={t("サイクリング記録")} sub={t("距離と時間、平均速度の記録")} acc="sky" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今月の合計距離")} v={`${fmt(monthKm)} km`} acc="sky" />
        <Kpi k={t("直近7日の距離")} v={`${fmt(weekKm)} km`} acc="sky" />
        <Kpi k={t("最高速度")} v={`${fmt(fastest)} km/h`} acc="sky" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className={LBL}>{t("日付")}<input type="date" className={IN} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className={LBL}>{t("距離（km）")}<input className={NUM} value={km} inputMode="decimal" onChange={(e) => setKm(e.target.value)} /></label>
        <label className={LBL}>{t("時間（分）")}<input className={NUM} value={min} inputMode="decimal" onChange={(e) => setMin(e.target.value)} /></label>
      </div>
      <div className={CARD}>
        <Row k={t("平均速度")} v={`${fmt(speed)} km/h`} />
        <Row k={t("消費カロリー目安")} v={`${Math.round(W * (num(min) / 60) * 6.8)} kcal`} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={add}>{editTarget ? t("更新") : `＋ ${t("追加")}`}</button>
        {editTarget && <button className={BTN2} onClick={() => setEditTarget(null)}>{t("編集をやめる")}</button>}
        <button className={BTN2} onClick={() => saveTextFile("cycle-log.csv", toCsv([[t("日付"), "km", t("分")], ...entries.map((e) => [e.date, String(e.km), String(e.min)])]), "text/csv")}>{t("CSV保存")}</button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("体重（kg）")}
          <input className={NUM} value={weight} inputMode="decimal" onChange={(e) => setWeight(e.target.value)} />
        </label>
        <label className={LBL}>{t("今月の目標距離（km）")}
          <input className={NUM} value={monthGoal} inputMode="decimal" onChange={(e) => setMonthGoal(e.target.value)} />
        </label>
      </div>
      <div className={CARD}>
        <Row k={t("今月の目標達成率")} v={`${Math.min(100, Math.round((monthKm / MG) * 100))}%`} />
        <div className="mt-1"><Bar pct={(monthKm / MG) * 100} acc="sky" /></div>
        <Row k={t("全体の平均速度")} v={totMin > 0 ? `${fmt((totKm / totMin) * 60)} km/h` : "—"} />
        <Row k={t("最長距離")} v={`${fmt(longest)} km`} />
      </div>
      {byMonth.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("月別集計")}</div>
          <div className="mt-1">{byMonth.map(([k, v]) => <Row key={k} k={k} v={`${fmt(v.km)} km / ${v.n}${t("回")}`} />)}</div>
        </div>
      )}
      {recent.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("距離のグラフ")}</div>
          <div className="mt-2 flex h-24 items-end gap-1">
            {recent.map((e, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[9px] text-slate-500 dark:text-slate-300">{fmt(e.km)}</span>
                <div className="w-full rounded-t bg-sky-500" style={{ height: `${Math.max(3, (e.km / maxKm) * 100)}%` }} />
                <span className="text-[9px] text-slate-500">{e.date.slice(5)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input type="month" className={IN} value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t("月で絞り込み")} />
        <button className={sort === "date" ? BTN : BTN2} onClick={() => setSort("date")}>{t("日付順")}</button>
        <button className={sort === "km" ? BTN : BTN2} onClick={() => setSort("km")}>{t("距離順")}</button>
        <button className={sort === "speed" ? BTN : BTN2} onClick={() => setSort("speed")}>{t("速度順")}</button>
      </div>
      <div className="flex flex-col gap-2">
        {shown.map((e, i) => (
          <div key={i} className="flex items-center gap-2 rounded-2xl bg-white px-3 py-2 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-700">
            <span className="text-xs text-slate-500 dark:text-slate-400">{e.date}</span>
            <span className="flex-1 text-sm">{fmt(e.km)} km / {fmt(e.min, 0)}{t("分")}（{e.min > 0 ? fmt((e.km / e.min) * 60) : "—"} km/h）<span className="text-xs text-slate-500 dark:text-slate-400"> {kcalOf(e)} kcal</span></span>
            <button className={BTN2} onClick={() => { setEditTarget(e); fillForm(e); }}>{t("編集")}</button>
            <button className={BTN2} onClick={() => setEntries([{ ...e }, ...entries])}>{t("複製")}</button>
            <button className={BTN2} onClick={() => setEntries(entries.filter((x) => x !== e))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {shown.length === 0 && EMPTY}
      </div>
    </div>
  );
}

/* ---------------- 睡眠記録 ---------------- */
type SleepEntry = { date: string; bed: string; wake: string; quality?: number; memo?: string };
const sleepHours = (bed: string, wake: string): number => {
  const [bh, bm] = bed.split(":").map(Number);
  const [wh, wm] = wake.split(":").map(Number);
  if ([bh, bm, wh, wm].some((v) => isNaN(v))) return 0;
  let mins = wh * 60 + wm - (bh * 60 + bm);
  if (mins <= 0) mins += 24 * 60;
  return mins / 60;
};
export function SleeplogApp() {
  const [entries, setEntries] = useLocal<SleepEntry[]>("webos.sleeplog.entries.v1", []);
  const [goal, setGoal] = useLocal("webos.newhealth.sleep.goal.v1", "7.5");
  const [date, setDate] = useState(today());
  const [bed, setBed] = useState("23:30");
  const [wake, setWake] = useState("06:30");
  const [quality, setQuality] = useState(3);
  const [memo, setMemo] = useState("");
  const [editTarget, setEditTarget] = useState<SleepEntry | null>(null);
  const [month, setMonth] = useState("");
  const G = Math.max(1, num(goal));
  const week = entries.slice(0, 7);
  const weekAvg = week.length ? week.reduce((s, e) => s + sleepHours(e.bed, e.wake), 0) / week.length : 0;
  const monthEntries = entries.filter((e) => e.date.startsWith(today().slice(0, 7)));
  const monthAvg = monthEntries.length ? monthEntries.reduce((s, e) => s + sleepHours(e.bed, e.wake), 0) / monthEntries.length : 0;
  const hours = entries.map((e) => sleepHours(e.bed, e.wake));
  const longest = hours.length ? Math.max(...hours) : 0;
  const shortest = hours.length ? Math.min(...hours) : 0;
  const debt = week.reduce((s, e) => s + Math.max(0, G - sleepHours(e.bed, e.wake)), 0);
  const bedAvg = (() => {
    if (!entries.length) return "—";
    const mins = entries.map((e) => {
      const [h, m] = e.bed.split(":").map(Number);
      return (h * 60 + m - 720 + 1440) % 1440;
    });
    const avg = mins.reduce((s, v) => s + v, 0) / mins.length;
    const total = (avg + 720) % 1440;
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(Math.round(total % 60)).padStart(2, "0")}`;
  })();
  const streak = streakOf(entries.map((e) => e.date));
  const shown = month ? entries.filter((e) => e.date.startsWith(month)) : entries;
  const recent = [...entries].slice(0, 14).reverse();
  const maxH = Math.max(G, ...recent.map((e) => sleepHours(e.bed, e.wake)), 1);
  const fillForm = (e: SleepEntry) => { setDate(e.date); setBed(e.bed); setWake(e.wake); setQuality(e.quality ?? 3); setMemo(e.memo ?? ""); };
  const add = () => {
    const entry: SleepEntry = { date, bed, wake, quality, memo: memo.trim() || undefined };
    if (editTarget) { setEntries(entries.map((e) => (e === editTarget ? entry : e))); setEditTarget(null); }
    else setEntries([entry, ...entries].sort((a, b) => (a.date < b.date ? 1 : -1)));
    setMemo("");
  };
  return (
    <div className={ROOT}>
      <Head icon="moon" title={t("睡眠記録")} sub={t("就寝・起床と睡眠時間の記録")} acc="violet" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("直近7件の平均")} v={week.length ? `${fmt(weekAvg)}${t("時間")}` : "—"} acc="violet" />
        <Kpi k={t("今月の平均")} v={monthEntries.length ? `${fmt(monthAvg)}${t("時間")}` : "—"} acc="violet" />
        <Kpi k={t("連続日数")} v={`${streak}${t("日")}`} acc="violet" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className={LBL}>{t("日付")}<input type="date" className={IN} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className={LBL}>{t("就寝")}<input type="time" className={IN} value={bed} onChange={(e) => setBed(e.target.value)} /></label>
        <label className={LBL}>{t("起床")}<input type="time" className={IN} value={wake} onChange={(e) => setWake(e.target.value)} /></label>
      </div>
      <div>
        <div className={LBL}>{t("眠りの質")}</div>
        <div className="mt-1 flex gap-2">
          {[1, 2, 3, 4, 5].map((q) => (
            <button key={q} className={quality === q ? BTN : BTN2} onClick={() => setQuality(q)}><StarRating score={q} size={11} /></button>
          ))}
        </div>
      </div>
      <label className={LBL}>{t("メモ")}
        <input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} />
      </label>
      <div className={CARD}><Row k={t("睡眠時間")} v={`${fmt(sleepHours(bed, wake))}${t("時間")}`} /></div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={add}>{editTarget ? t("更新") : `＋ ${t("追加")}`}</button>
        {editTarget && <button className={BTN2} onClick={() => setEditTarget(null)}>{t("編集をやめる")}</button>}
        <button className={BTN2} onClick={() => saveTextFile("sleep-log.csv", toCsv([[t("日付"), t("就寝"), t("起床"), t("睡眠時間"), t("眠りの質"), t("メモ")], ...entries.map((e) => [e.date, e.bed, e.wake, fmt(sleepHours(e.bed, e.wake)), String(e.quality ?? ""), e.memo ?? ""])]), "text/csv")}>{t("CSV保存")}</button>
      </div>
      <label className={LBL}>{t("目標睡眠時間")}
        <input className={NUM} value={goal} inputMode="decimal" onChange={(e) => setGoal(e.target.value)} />
      </label>
      <div className={CARD}>
        <Row k={t("最長")} v={entries.length ? `${fmt(longest)}${t("時間")}` : "—"} />
        <Row k={t("最短")} v={entries.length ? `${fmt(shortest)}${t("時間")}` : "—"} />
        <Row k={t("直近7件の睡眠負債")} v={`${fmt(debt)}${t("時間")}`} />
        <Row k={t("平均の就寝時刻")} v={bedAvg} />
      </div>
      {recent.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("睡眠時間のグラフ")}</div>
          <div className="mt-2 flex h-24 items-end gap-1">
            {recent.map((e, i) => {
              const h = sleepHours(e.bed, e.wake);
              return (
                <div key={i} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-[9px] text-slate-500 dark:text-slate-300">{fmt(h)}</span>
                  <div className={`w-full rounded-t ${h >= G ? "bg-violet-500" : "bg-slate-500"}`} style={{ height: `${Math.max(3, (h / maxH) * 100)}%` }} />
                  <span className="text-[9px] text-slate-500">{e.date.slice(5)}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-1 text-[10px] text-slate-500">{t("濃い色は目標以上")}</div>
        </div>
      )}
      <input type="month" className={IN} value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t("月で絞り込み")} />
      <div className={CARD}>
        {shown.slice(0, 14).map((e, i) => {
          const h = sleepHours(e.bed, e.wake);
          return (
            <div key={i} className="flex items-center gap-2 border-b border-slate-200 py-1 last:border-0 dark:border-slate-700/50">
              <span className="text-xs text-slate-500 dark:text-slate-400">{e.date}</span>
              <span className="flex-1 text-sm">{e.bed} → {e.wake}{e.quality ? ` ${"★".repeat(e.quality)}` : ""}{e.memo ? ` ${e.memo}` : ""}</span>
              <span className="font-mono text-sm">{fmt(h)}{t("時間")}</span>
              {h >= G && <span className="text-xs text-emerald-300"><LucideGlyph name="check" size={13} /> {t("達成")}</span>}
              <button className={BTN2} onClick={() => { setEditTarget(e); fillForm(e); }}>{t("編集")}</button>
              <button className={BTN2} onClick={() => setEntries(entries.filter((x) => x !== e))}><LucideGlyph name="x" size={13} /></button>
            </div>
          );
        })}
        {shown.length === 0 && EMPTY}
      </div>
    </div>
  );
}

/* ---------------- 気分記録 ---------------- */
type MoodEntry = { date: string; mood: number; memo: string };
const MOODS = [
  { lv: 1, label: "悪い", emoji: "😖" },
  { lv: 2, label: "少し悪い", emoji: "😕" },
  { lv: 3, label: "普通", emoji: "😐" },
  { lv: 4, label: "良い", emoji: "🙂" },
  { lv: 5, label: "とても良い", emoji: "😄" },
];
const WD_KEYS = ["日曜日", "月曜日", "火曜日", "水曜日", "木曜日", "金曜日", "土曜日"];
export function MoodlogApp() {
  const [entries, setEntries] = useLocal<MoodEntry[]>("webos.moodlog.entries.v1", []);
  const [date, setDate] = useState(today());
  const [mood, setMood] = useState(3);
  const [memo, setMemo] = useState("");
  const [ym, setYm] = useState(today().slice(0, 7));
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [moodFilter, setMoodFilter] = useState(0);
  const byDate = useMemo(() => new Map(entries.map((e) => [e.date, e])), [entries]);
  const pickDate = (d: string) => {
    setDate(d);
    const e = byDate.get(d);
    if (e) { setMood(e.mood); setMemo(e.memo); }
  };
  const save = () => {
    setEntries([...entries.filter((e) => e.date !== date), { date, mood, memo }].sort((a, b) => (a.date < b.date ? 1 : -1)));
    setMemo("");
  };
  const [yy, mo] = ym.split("-").map(Number);
  const firstDow = new Date(yy, mo - 1, 1).getDay();
  const daysInMonth = new Date(yy, mo, 0).getDate();
  const cells: (number | null)[] = [...Array(firstDow).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const shiftMonth = (d: number) => {
    const nd = new Date(yy, mo - 1 + d, 1);
    setYm(`${nd.getFullYear()}-${String(nd.getMonth() + 1).padStart(2, "0")}`);
  };
  const monthEntries = entries.filter((e) => e.date.startsWith(ym));
  const monthAvg = monthEntries.length ? monthEntries.reduce((s, e) => s + e.mood, 0) / monthEntries.length : 0;
  const prevYm = (() => { const d = new Date(yy, mo - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; })();
  const prevEntries = entries.filter((e) => e.date.startsWith(prevYm));
  const prevAvg = prevEntries.length ? prevEntries.reduce((s, e) => s + e.mood, 0) / prevEntries.length : null;
  const wdAvg = WD_KEYS.map((w, i) => {
    const list = entries.filter((e) => parseD(e.date).getDay() === i);
    return { w, avg: list.length ? list.reduce((s, e) => s + e.mood, 0) / list.length : null };
  });
  const dist = MOODS.map((m) => ({ ...m, n: monthEntries.filter((e) => e.mood === m.lv).length }));
  const tags = useMemo(() => {
    const m = new Map<string, number>();
    entries.forEach((e) => (e.memo.match(/#[^\s#]+/g) ?? []).forEach((x) => m.set(x, (m.get(x) ?? 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [entries]);
  const best = entries.length ? entries.reduce((b, e) => (e.mood > b.mood ? e : b)) : null;
  const worst = entries.length ? entries.reduce((b, e) => (e.mood < b.mood ? e : b)) : null;
  const streak = streakOf(entries.map((e) => e.date));
  const shown = entries.filter((e) => (!query || e.memo.includes(query)) && (!tag || e.memo.includes(tag)) && (!moodFilter || e.mood === moodFilter));
  const recent = [...entries].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-30);
  return (
    <div className={ROOT}>
      <Head icon="cloud-sun" title={t("気分記録")} sub={t("5段階の気分とメモ")} acc="amber" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("表示月の平均")} v={monthEntries.length ? fmt(monthAvg) : "—"} acc="amber" />
        <Kpi k={t("先月の平均")} v={prevAvg !== null ? fmt(prevAvg) : "—"} acc="amber" />
        <Kpi k={t("連続日数")} v={`${streak}${t("日")}`} acc="amber" />
      </div>
      <label className={LBL}>{t("日付")}<input type="date" className={IN} value={date} onChange={(e) => pickDate(e.target.value)} /></label>
      <div>
        <div className={LBL}>{t("今日の気分")}</div>
        <div className="mt-1 flex flex-wrap gap-2">
          {MOODS.map((m) => (
            <button key={m.lv} className={mood === m.lv ? BTN : BTN2} onClick={() => setMood(m.lv)}>
              {m.emoji} {t(m.label)}
            </button>
          ))}
        </div>
      </div>
      <label className={LBL}>{t("メモ")}
        <input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={save}>{t("保存")}</button>
        <button className={BTN2} onClick={() => saveTextFile("mood-log.csv", toCsv([[t("日付"), t("気分"), t("メモ")], ...entries.map((e) => [e.date, String(e.mood), e.memo])]), "text/csv")}>{t("CSV保存")}</button>
      </div>
      <div className={CARD}>
        <div className="mb-2 flex items-center justify-between">
          <button className={BTN2} onClick={() => shiftMonth(-1)}><LucideGlyph name="chevron-left" size={14} /></button>
          <span className="text-sm">{yy} / {mo}</span>
          <button className={BTN2} onClick={() => shiftMonth(1)}><LucideGlyph name="chevron-right" size={14} /></button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {WD_KEYS.map((w, i) => (
            <div key={i} className="text-xs text-slate-500">{t(w).slice(0, 1)}</div>
          ))}
          {cells.map((d, i) => {
            if (d === null) return <div key={i} />;
            const ds = `${ym}-${String(d).padStart(2, "0")}`;
            const e = byDate.get(ds);
            return (
              <button key={i} onClick={() => pickDate(ds)} className={`rounded py-1 ${ds === today() ? "ring-1 ring-sky-500" : "bg-black/5 dark:bg-slate-900/40"} ${ds === date ? "outline outline-1 outline-amber-400" : ""}`}>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">{d}</div>
                <div className="text-base leading-none">{e ? MOODS[e.mood - 1].emoji : "・"}</div>
              </button>
            );
          })}
        </div>
        <div className="mt-2 text-[10px] text-slate-500">{t("日付を押すとその日の記録を読み込みます")}</div>
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("表示月の内訳")}</div>
        <div className="mt-1">
          {dist.map((m) => <Row key={m.lv} k={`${m.emoji} ${t(m.label)}`} v={`${m.n}${t("日")}`} />)}
        </div>
        <div className={`mt-2 ${SECT}`}>{t("曜日別の平均")}</div>
        <div className="mt-1">
          {wdAvg.map(({ w, avg }) => <Row key={w} k={t(w)} v={avg !== null ? fmt(avg) : "—"} />)}
        </div>
        <Row k={t("一番良かった日")} v={best ? `${best.date} ${MOODS[best.mood - 1].emoji}` : "—"} />
        <Row k={t("一番悪かった日")} v={worst ? `${worst.date} ${MOODS[worst.mood - 1].emoji}` : "—"} />
      </div>
      {recent.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("気分の推移")}</div>
          <div className="mt-2 flex h-24 items-end gap-1">
            {recent.map((e, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <div className="w-full rounded-t bg-amber-500" style={{ height: `${(e.mood / 5) * 100}%` }} title={`${e.date} ${e.mood}`} />
                <span className="text-[9px] text-slate-500">{e.date.slice(8)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button className={!tag ? BTN : BTN2} onClick={() => setTag("")}>{t("タグなし")}</button>
          {tags.map(([x, n]) => (
            <button key={x} className={tag === x ? BTN : BTN2} onClick={() => setTag(x)}>{x}（{n}）</button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button className={moodFilter === 0 ? BTN : BTN2} onClick={() => setMoodFilter(0)}>{t("すべて")}</button>
        {MOODS.map((m) => (
          <button key={m.lv} className={moodFilter === m.lv ? BTN : BTN2} onClick={() => setMoodFilter(m.lv)}>{m.emoji} {t(m.label)}</button>
        ))}
      </div>
      <input className={IN} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("メモを検索")} />
      <div className="flex flex-col gap-2">
        {shown.slice(0, 14).map((e, i) => (
          <div key={i} className="flex items-center gap-2 rounded-2xl bg-white px-3 py-2 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-700">
            <span className="text-xs text-slate-500 dark:text-slate-400">{e.date}</span>
            <span>{MOODS[e.mood - 1].emoji}</span>
            <span className="flex-1 text-sm">{e.memo}</span>
            <button className={BTN2} onClick={() => pickDate(e.date)}>{t("編集")}</button>
            <button className={BTN2} onClick={() => setEntries(entries.filter((x) => x !== e))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {shown.length === 0 && EMPTY}
      </div>
    </div>
  );
}

/* ---------------- 体調メモ ---------------- */
type SymptomEntry = { date: string; symptoms: string[]; memo: string; level?: number; temp?: string };
const SYMPTOMS = ["頭痛", "発熱感", "咳", "鼻水", "のどの痛み", "だるさ", "腹痛", "めまい"];
const LEVELS = ["軽い", "ふつう", "つらい"];
export function SymptomApp() {
  const [entries, setEntries] = useLocal<SymptomEntry[]>("webos.symptom.entries.v1", []);
  const [custom, setCustom] = useLocal<string[]>("webos.newhealth.symptom.custom.v1", []);
  const [date, setDate] = useState(today());
  const [sel, setSel] = useState<string[]>([]);
  const [memo, setMemo] = useState("");
  const [level, setLevel] = useState(2);
  const [temp, setTemp] = useState("");
  const [newSymptom, setNewSymptom] = useState("");
  const [query, setQuery] = useState("");
  const [month, setMonth] = useState("");
  const allSymptoms = [...SYMPTOMS, ...custom];
  const toggle = (s: string) => setSel(sel.includes(s) ? sel.filter((x) => x !== s) : [...sel, s]);
  const loadEntry = (e: SymptomEntry) => { setDate(e.date); setSel(e.symptoms); setMemo(e.memo); setLevel(e.level ?? 2); setTemp(e.temp ?? ""); };
  const save = () => {
    setEntries([...entries.filter((e) => e.date !== date), { date, symptoms: sel, memo, level, temp: temp || undefined }].sort((a, b) => (a.date < b.date ? 1 : -1)));
    setSel([]);
    setMemo("");
    setTemp("");
  };
  const freq = useMemo(() => {
    const m = new Map<string, number>();
    entries.forEach((e) => e.symptoms.forEach((s) => m.set(s, (m.get(s) ?? 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [entries]);
  const last7 = entries.filter((e) => diffDays(today(), e.date) >= 0 && diffDays(today(), e.date) < 7 && e.symptoms.length > 0).length;
  const shown = entries.filter((e) => (!month || e.date.startsWith(month)) && (!query || e.memo.includes(query) || e.symptoms.some((s) => s.includes(query))));
  const allText = entries.map((e) => `${e.date} ${e.symptoms.map((s) => t(s)).join("、") || t("症状なし")}${e.temp ? ` ${e.temp}℃` : ""} ${e.memo}`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="thermometer" title={t("体調メモ")} sub={t("症状とメモの日々の記録")} acc="rose" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("記録日数")} v={`${entries.length}${t("日")}`} acc="rose" />
        <Kpi k={t("直近7日で症状があった日")} v={`${last7}${t("日")}`} acc="rose" />
        <Kpi k={t("一番多い症状")} v={freq.length ? t(freq[0][0]) : "—"} acc="rose" />
      </div>
      <label className={LBL}>{t("日付")}<input type="date" className={IN} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <div>
        <div className={LBL}>{t("症状（複数選択）")}</div>
        <div className="mt-1 flex flex-wrap gap-2">
          {allSymptoms.map((s) => (
            <button key={s} className={sel.includes(s) ? BTN : BTN2} onClick={() => toggle(s)}>{t(s)}</button>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <input className={IN + " flex-1"} value={newSymptom} onChange={(e) => setNewSymptom(e.target.value)} placeholder={t("症状を追加")} />
        <button className={BTN2} onClick={() => { const v = newSymptom.trim(); if (v && !allSymptoms.includes(v)) setCustom([...custom, v]); setNewSymptom(""); }}>{t("症状を追加")}</button>
      </div>
      <div>
        <div className={LBL}>{t("つらさ")}</div>
        <div className="mt-1 flex gap-2">
          {LEVELS.map((l, i) => (
            <button key={l} className={level === i + 1 ? BTN : BTN2} onClick={() => setLevel(i + 1)}>{t(l)}</button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className={LBL}>{t("体温（℃）")}<input className={NUM} value={temp} inputMode="decimal" onChange={(e) => setTemp(e.target.value)} /></label>
        <label className={LBL}>{t("メモ")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={save}>{t("保存")}</button>
        <CopyBtn text={allText} label={t("記録をコピー")} />
        <button className={BTN2} onClick={() => saveTextFile("symptom-log.csv", toCsv([[t("日付"), t("症状"), t("つらさ"), t("体温（℃）"), t("メモ")], ...entries.map((e) => [e.date, e.symptoms.join("、"), e.level ? LEVELS[e.level - 1] : "", e.temp ?? "", e.memo])]), "text/csv")}>{t("CSV保存")}</button>
      </div>
      {freq.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("症状の頻度")}</div>
          <div className="mt-1">{freq.map(([s, n]) => <Row key={s} k={t(s)} v={`${n}${t("回")}`} />)}</div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <input className={IN + " flex-1"} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("メモ・症状を検索")} />
        <input type="month" className={IN} value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t("月で絞り込み")} />
      </div>
      <div className="flex flex-col gap-2">
        {shown.map((e, i) => (
          <div key={i} className="rounded-2xl bg-white px-3 py-2 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-700">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">{e.date}</span>
              <span className="flex-1 text-sm">{e.symptoms.map((s) => t(s)).join("、") || t("症状なし")}</span>
              {e.level ? <span className="text-xs text-amber-300">{t(LEVELS[e.level - 1])}</span> : null}
              {e.temp ? <span className="font-mono text-xs">{e.temp}℃</span> : null}
              <button className={BTN2} onClick={() => loadEntry(e)}>{t("編集")}</button>
              <button className={BTN2} onClick={() => setEntries(entries.filter((x) => x !== e))}><LucideGlyph name="x" size={13} /></button>
            </div>
            {e.memo && <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{e.memo}</div>}
          </div>
        ))}
        {shown.length === 0 && EMPTY}
      </div>
      <div className="text-xs text-slate-500">{t("記録用メモです。つらい症状が続く場合は医療機関に相談してください")}</div>
    </div>
  );
}

/* ---------------- 通院記録 ---------------- */
type HospitalEntry = { hospital: string; dept: string; next: string; memo?: string; items?: string };
type VisitEntry = { hospital: string; date: string; note: string };
const DEPTS = ["内科", "外科", "歯科", "眼科", "耳鼻科", "皮膚科", "整形外科", "小児科"];
export function HospitallogApp() {
  const [entries, setEntries] = useLocal<HospitalEntry[]>("webos.hospitallog.entries.v1", []);
  const [visits, setVisits] = useLocal<VisitEntry[]>("webos.newhealth.hospital.visits.v1", []);
  const [hospital, setHospital] = useState("");
  const [dept, setDept] = useState("");
  const [next, setNext] = useState(today());
  const [memo, setMemo] = useState("");
  const [items, setItems] = useState("");
  const [editTarget, setEditTarget] = useState<HospitalEntry | null>(null);
  const [query, setQuery] = useState("");
  const sorted = useMemo(() => [...entries].sort((a, b) => (a.next < b.next ? -1 : 1)), [entries]);
  const daysLeft = (d: string) => Math.round((new Date(d + "T00:00:00").getTime() - new Date(today() + "T00:00:00").getTime()) / 86400000);
  const soon = entries.filter((e) => { const d = daysLeft(e.next); return d >= 0 && d <= 7; }).length;
  const fillForm = (e: HospitalEntry) => { setHospital(e.hospital); setDept(e.dept); setNext(e.next); setMemo(e.memo ?? ""); setItems(e.items ?? ""); };
  const add = () => {
    if (!hospital.trim()) return;
    const entry: HospitalEntry = { hospital: hospital.trim(), dept: dept.trim(), next, memo: memo.trim() || undefined, items: items.trim() || undefined };
    if (editTarget) { setEntries(entries.map((e) => (e === editTarget ? entry : e))); setEditTarget(null); }
    else setEntries([...entries, entry]);
    setHospital("");
    setDept("");
    setMemo("");
    setItems("");
  };
  const complete = (e: HospitalEntry) => {
    setVisits([{ hospital: e.hospital, date: today(), note: e.dept }, ...visits]);
    setEntries(entries.filter((x) => x !== e));
  };
  const shown = sorted.filter((e) => !query || e.hospital.includes(query) || e.dept.includes(query));
  const allText = entries.map((e) => `${e.hospital} ${e.dept} ${t("次回")} ${e.next}`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="🏥" title={t("通院記録")} sub={t("病院と次回予約日の管理")} acc="emerald" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("登録数")} v={`${entries.length}${t("件")}`} acc="emerald" />
        <Kpi k={t("7日以内の予約")} v={`${soon}${t("件")}`} acc="emerald" />
        <Kpi k={t("受診の履歴")} v={`${visits.length}${t("件")}`} acc="emerald" />
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={LBL}>{t("病院名")}<input className={IN} value={hospital} onChange={(e) => setHospital(e.target.value)} /></label>
        <label className={LBL}>{t("診療科")}<input className={IN} value={dept} onChange={(e) => setDept(e.target.value)} /></label>
        <label className={LBL}>{t("次回予約日")}<input type="date" className={IN} value={next} onChange={(e) => setNext(e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        {DEPTS.map((d) => (
          <button key={d} className={dept === d ? BTN : BTN2} onClick={() => setDept(d)}>{t(d)}</button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("メモ")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} /></label>
        <label className={LBL}>{t("持ち物・薬メモ")}<input className={IN} value={items} onChange={(e) => setItems(e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={add}>{editTarget ? t("更新") : `＋ ${t("追加")}`}</button>
        {editTarget && <button className={BTN2} onClick={() => setEditTarget(null)}>{t("編集をやめる")}</button>}
        <CopyBtn text={allText} label={t("記録をコピー")} />
        <button className={BTN2} onClick={() => saveTextFile("hospital-log.csv", toCsv([[t("病院名"), t("診療科"), t("次回予約日"), t("メモ")], ...entries.map((e) => [e.hospital, e.dept, e.next, e.memo ?? ""])]), "text/csv")}>{t("CSV保存")}</button>
      </div>
      <input className={IN} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("病院・診療科を検索")} />
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("予約が近い順に表示します")}</div>
      <div className="flex flex-col gap-2">
        {shown.map((e, i) => {
          const dl = daysLeft(e.next);
          return (
            <div key={i} className="rounded-2xl bg-white px-3 py-2 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-700">
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <div className="text-sm">{e.hospital}{e.dept ? `（${e.dept}）` : ""}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{e.next}{e.memo ? ` ／ ${e.memo}` : ""}{e.items ? ` ／ ${e.items}` : ""}</div>
                </div>
                <span className={`text-sm ${dl < 0 ? "text-slate-500" : dl <= 7 ? "text-amber-300" : "text-slate-200"}`}>
                  {dl < 0 ? t("過ぎています") : dl === 0 ? t("今日") : `${t("あと")}${dl}${t("日")}`}
                </span>
                <button className={BTN2} onClick={() => complete(e)}>{t("受診した")}</button>
                <button className={BTN2} onClick={() => { setEditTarget(e); fillForm(e); }}>{t("編集")}</button>
                <button className={BTN2} onClick={() => setEntries(entries.filter((x) => x !== e))}><LucideGlyph name="x" size={13} /></button>
              </div>
            </div>
          );
        })}
        {shown.length === 0 && EMPTY}
      </div>
      {visits.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("受診の履歴")}</div>
          <div className="mt-1">
            {visits.slice(0, 10).map((v, i) => (
              <div key={i} className="flex items-center gap-2 border-b border-slate-200 py-1 last:border-0 dark:border-slate-700/50">
                <span className="flex-1 text-xs text-slate-500 dark:text-slate-400">{`${v.date} ${v.hospital}`}</span>
                <span className="font-mono text-sm">{v.note}</span>
                <button className={BTN2} onClick={() => setVisits(visits.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 視力チェック ---------------- */
const VISION_DIRS = [
  { label: "右上", angle: 315, arrow: "↗" }, { label: "上", angle: 270, arrow: "↑" }, { label: "左上", angle: 225, arrow: "↖" },
  { label: "右", angle: 0, arrow: "→" }, { label: "左", angle: 180, arrow: "←" },
  { label: "右下", angle: 45, arrow: "↘" }, { label: "下", angle: 90, arrow: "↓" }, { label: "左下", angle: 135, arrow: "↙" },
];
type VisionLog = { date: string; correct: number; total: number; eye: string };
const EYE_MODES = ["両目", "右目", "左目"];
export function VisionApp() {
  const [history, setHistory] = useLocal<VisionLog[]>("webos.newhealth.vision.log.v1", []);
  const [started, setStarted] = useState(false);
  const [round, setRound] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [dirIdx, setDirIdx] = useState(0);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [total, setTotal] = useState(10);
  const [difficulty, setDifficulty] = useState<"easy" | "normal" | "hard">("normal");
  const [eye, setEye] = useState(EYE_MODES[0]);
  const [saved, setSaved] = useState(false);
  const done = started && round >= total;
  const decay = difficulty === "easy" ? 2 : difficulty === "hard" ? 4 : 3;
  const newDir = (prev: number) => {
    let n = Math.floor(Math.random() * VISION_DIRS.length);
    if (n === prev) n = (n + 3) % VISION_DIRS.length;
    return n;
  };
  const begin = () => { setStarted(true); setRound(0); setCorrect(0); setAnswers([]); setSaved(false); setDirIdx(Math.floor(Math.random() * VISION_DIRS.length)); };
  const quit = () => { setStarted(false); setRound(0); setCorrect(0); setAnswers([]); };
  const answer = (i: number) => {
    const ok = i === dirIdx;
    if (ok) setCorrect((c) => c + 1);
    setAnswers((a) => [...a, ok]);
    if (round + 1 < total) setDirIdx((p) => newDir(p));
    setRound((r) => r + 1);
  };
  useEffect(() => {
    if (done && !saved) {
      setHistory((h) => [{ date: today(), correct, total, eye }, ...h]);
      setSaved(true);
    }
  }, [done, saved]);
  const dir = VISION_DIRS[dirIdx];
  const R = Math.max(16, 44 - round * decay);
  const C = 2 * Math.PI * R;
  const gap = C * 0.22;
  const rate = total ? Math.round((correct / total) * 100) : 0;
  const best = history.reduce((m, h) => Math.max(m, h.total ? Math.round((h.correct / h.total) * 100) : 0), 0);
  const prev = history.length >= 2 ? Math.round((history[1].correct / history[1].total) * 100) : null;
  const recent = [...history].slice(0, 10).reverse();
  const resultText = `${today()} ${t("視力チェック")} ${correct}/${total}（${rate}%）${t(eye)}`;
  return (
    <div className={ROOT}>
      <Head icon="eye" title={t("視力チェック")} sub={t("切れ目の方向を答える簡易チェック")} acc="fuchsia" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("ベスト")} v={history.length ? `${best}%` : "—"} acc="fuchsia" />
        <Kpi k={t("前回の結果")} v={prev !== null ? `${prev}%` : "—"} acc="fuchsia" />
        <Kpi k={t("実施回数")} v={`${history.length}${t("回")}`} acc="fuchsia" />
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("ランドルト環の切れ目の方向を答える簡易チェックです")}</div>
      {!started && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className={LBL}>{t("問題数")}</span>
            {[5, 10, 20].map((n) => (
              <button key={n} className={total === n ? BTN : BTN2} onClick={() => setTotal(n)}>{n}{t("問")}</button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={LBL}>{t("難易度")}</span>
            <button className={difficulty === "easy" ? BTN : BTN2} onClick={() => setDifficulty("easy")}>{t("やさしい")}</button>
            <button className={difficulty === "normal" ? BTN : BTN2} onClick={() => setDifficulty("normal")}>{t("ふつう")}</button>
            <button className={difficulty === "hard" ? BTN : BTN2} onClick={() => setDifficulty("hard")}>{t("むずかしい")}</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={LBL}>{t("使う目")}</span>
            {EYE_MODES.map((e) => (
              <button key={e} className={eye === e ? BTN : BTN2} onClick={() => setEye(e)}>{t(e)}</button>
            ))}
          </div>
          {eye !== EYE_MODES[0] && <div className="text-xs text-amber-300">{t("反対の目を手で軽くおおってください")}</div>}
          <button className={BTN} onClick={begin}>{t("スタート")}</button>
        </>
      )}
      {started && !done && (
        <>
          <div className="flex items-center justify-between text-sm text-slate-500 dark:text-slate-400">
            <span>{t("問題")} {round + 1} / {total}：{t("どちらに切れ目がありますか")}</span>
            <button className={BTN2} onClick={quit}>{t("やめる")}</button>
          </div>
          <div className={CARD + " flex items-center justify-center py-6"}>
            <svg width="140" height="140" viewBox="0 0 140 140">
              <g transform={`rotate(${dir.angle} 70 70)`}>
                <circle cx="70" cy="70" r={R} fill="none" stroke="#e2e8f0" strokeWidth={Math.max(5, R * 0.32)}
                  strokeDasharray={`${C - gap} ${gap}`} strokeDashoffset={gap / 2} />
              </g>
            </svg>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {VISION_DIRS.map((d, i) => (
              <button key={d.label} className={BTN2 + " py-3 text-xl"} onClick={() => answer(i)}>{d.arrow}</button>
            ))}
          </div>
        </>
      )}
      {done && (
        <div className={CARD}>
          <Row k={t("正解数")} v={`${correct} / ${total}`} />
          <Row k={t("正解率")} v={`${rate}%`} />
          <Row k={t("目安")} v={rate >= 80 ? t("よく見えている目安です") : rate >= 50 ? t("ふつうの目安です") : t("見えにくい目安です")} />
          <div className="mt-2 flex flex-wrap gap-1">
            {answers.map((a, i) => (
              <span key={i} className={`rounded px-1.5 py-0.5 text-xs ${a ? "bg-emerald-600/40 text-emerald-200" : "bg-rose-600/40 text-rose-200"}`}>{i + 1}{a ? "○" : "×"}</span>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className={BTN} onClick={begin}>{t("もう一度")}</button>
            <CopyBtn text={resultText} label={t("結果をコピー")} />
          </div>
        </div>
      )}
      {recent.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("正解率の推移")}</div>
          <div className="mt-2 flex h-24 items-end gap-1">
            {recent.map((h, i) => {
              const r = h.total ? Math.round((h.correct / h.total) * 100) : 0;
              return (
                <div key={i} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-[9px] text-slate-500 dark:text-slate-300">{r}%</span>
                  <div className="w-full rounded-t bg-fuchsia-500" style={{ height: `${Math.max(3, r)}%` }} />
                  <span className="text-[9px] text-slate-500">{h.date.slice(5)}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex justify-end">
            <button className={BTN2} onClick={() => saveTextFile("vision-log.csv", toCsv([[t("日付"), t("正解数"), t("問題数"), t("使う目")], ...history.map((h) => [h.date, String(h.correct), String(h.total), h.eye])]), "text/csv")}>{t("CSV保存")}</button>
          </div>
        </div>
      )}
      <div className="text-xs text-slate-500">{t("これは目安であり診断ではありません。気になる場合は医療機関に相談してください")}</div>
    </div>
  );
}

/* ---------------- 聴力チェック ---------------- */
const HEARING_FREQS = [250, 500, 1000, 2000, 4000, 8000];
type HearingLog = { date: string; heard: number; checked: number };
export function HearingApp() {
  const [results, setResults] = useLocal<Record<string, boolean>>("webos.hearing.results.v1", {});
  const [history, setHistory] = useLocal<HearingLog[]>("webos.newhealth.hearing.log.v1", []);
  const [vol, setVol] = useLocal("webos.newhealth.hearing.vol.v1", "0.2");
  const [dur, setDur] = useLocal("webos.newhealth.hearing.dur.v1", "1.2");
  const [played, setPlayed] = useState<number | null>(null);
  const [onlyUnchecked, setOnlyUnchecked] = useState(false);
  const [testOrder, setTestOrder] = useState<number[] | null>(null);
  const [testIdx, setTestIdx] = useState(0);
  const V = Math.min(0.4, Math.max(0.03, num(vol) || 0.2));
  const D = Math.max(0.3, num(dur) || 1.2);
  const play = (f: number) => {
    beep(f, D, "sine", V);
    setPlayed(f);
  };
  const playAll = () => {
    HEARING_FREQS.forEach((f, i) => beep(f, D, "sine", V, i * (D + 0.4)));
    setPlayed(HEARING_FREQS[HEARING_FREQS.length - 1]);
  };
  const mark = (f: number, heard: boolean) => {
    setResults({ ...results, [String(f)]: heard });
    setPlayed(null);
    if (testOrder) {
      if (testIdx + 1 < testOrder.length) { setTestIdx(testIdx + 1); play(testOrder[testIdx + 1]); }
      else setTestOrder(null);
    }
  };
  const startTest = () => {
    const order = [...HEARING_FREQS];
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    setTestOrder(order);
    setTestIdx(0);
    play(order[0]);
  };
  const heardCount = HEARING_FREQS.filter((f) => results[String(f)]).length;
  const checkedCount = HEARING_FREQS.filter((f) => String(f) in results).length;
  const bands = [
    { label: "低音", freqs: [250, 500] },
    { label: "中音", freqs: [1000, 2000] },
    { label: "高音", freqs: [4000, 8000] },
  ].map((b) => ({ ...b, heard: b.freqs.filter((f) => results[String(f)]).length, checked: b.freqs.filter((f) => String(f) in results).length }));
  const prev = history.length ? history[0] : null;
  const saveHistory = () => {
    if (checkedCount === 0) return;
    setHistory([{ date: today(), heard: heardCount, checked: checkedCount }, ...history]);
  };
  const shownFreqs = onlyUnchecked ? HEARING_FREQS.filter((f) => !(String(f) in results)) : HEARING_FREQS;
  const resultText = HEARING_FREQS.map((f) => `${f}Hz ${String(f) in results ? (results[String(f)] ? t("聞こえた") : t("聞こえなかった")) : "—"}`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="ear" title={t("聴力チェック")} sub={t("周波数ごとの聞こえ方の目安")} acc="violet" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("聞こえた数")} v={`${heardCount} / ${checkedCount || HEARING_FREQS.length}`} acc="violet" />
        <Kpi k={t("前回の記録")} v={prev ? `${prev.heard} / ${prev.checked}` : "—"} acc="violet" />
        <Kpi k={t("履歴")} v={`${history.length}${t("件")}`} acc="violet" />
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("周波数の違う音を再生し、聞こえたかを記録する簡易チェックです。音量に注意してください")}</div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("音量")}（{Math.round(V * 100)}%）
          <input type="range" min={3} max={40} value={Math.round(V * 100)} onChange={(e) => setVol(String(Number(e.target.value) / 100))} />
        </label>
        <div>
          <div className={LBL}>{t("再生の長さ")}</div>
          <div className="mt-1 flex gap-2">
            {[0.6, 1.2, 2].map((d) => (
              <button key={d} className={D === d ? BTN : BTN2} onClick={() => setDur(String(d))}>{d}{t("秒")}</button>
            ))}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={startTest}>{t("ランダムテスト開始")}</button>
        <button className={BTN2} onClick={playAll}>{t("全部を順に再生")}</button>
        <button className={onlyUnchecked ? BTN : BTN2} onClick={() => setOnlyUnchecked(!onlyUnchecked)}>{t("未チェックだけ表示")}</button>
      </div>
      {testOrder && (
        <div className="rounded-2xl bg-violet-500/15 px-3 py-2 text-sm text-violet-200">
          {t("テスト中")} {testIdx + 1} / {testOrder.length}：{testOrder[testIdx]} Hz {t("を再生しました")}
        </div>
      )}
      <div className="flex flex-col gap-2">
        {shownFreqs.map((f) => (
          <div key={f} className={CARD + " flex flex-wrap items-center gap-2"}>
            <span className="w-20 font-mono text-sm">{f} Hz</span>
            <button className={BTN} onClick={() => play(f)}><LucideGlyph name="play" size={11} /> {t("再生")}</button>
            <button className={results[String(f)] === true ? BTN : BTN2} disabled={played !== f && results[String(f)] === undefined}
              onClick={() => mark(f, true)}>{t("聞こえた")}</button>
            <button className={results[String(f)] === false ? BTN : BTN2} disabled={played !== f && results[String(f)] === undefined}
              onClick={() => mark(f, false)}>{t("聞こえなかった")}</button>
            {String(f) in results && <span className="text-sm">{results[String(f)] ? "⭕" : "✕"}</span>}
          </div>
        ))}
        {shownFreqs.length === 0 && <div className="text-sm text-slate-500 dark:text-slate-400">{t("全部チェック済みです")}</div>}
      </div>
      <div className={CARD}>
        <Row k={t("聞こえた数")} v={`${heardCount} / ${checkedCount || HEARING_FREQS.length}`} />
        {bands.map((b) => <Row key={b.label} k={t(b.label)} v={b.checked ? `${b.heard} / ${b.checked}` : "—"} />)}
        <Row k={t("目安")} v={checkedCount === 0 ? "—" : heardCount >= 5 ? t("よく聞こえている目安です") : heardCount >= 3 ? t("ふつうの目安です") : t("聞こえにくい目安です")} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={saveHistory}>{t("結果を履歴に保存")}</button>
        <CopyBtn text={resultText} label={t("結果をコピー")} />
        <button className={BTN2} onClick={() => saveTextFile("hearing-log.csv", toCsv([[t("日付"), t("聞こえた数"), t("チェック数")], ...history.map((h) => [h.date, String(h.heard), String(h.checked)])]), "text/csv")}>{t("CSV保存")}</button>
        <button className={BTN2} onClick={() => { setResults({}); setPlayed(null); }}>{t("記録を消す")}</button>
      </div>
      {history.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("履歴")}</div>
          <div className="mt-1">{history.slice(0, 8).map((h, i) => <Row key={i} k={h.date} v={`${h.heard} / ${h.checked}`} />)}</div>
        </div>
      )}
      <div className="text-xs text-slate-500">{t("これは目安であり診断ではありません。気になる場合は医療機関に相談してください")}</div>
    </div>
  );
}

/* ---------------- カロリー記録 ---------------- */
type CalEntry = { date: string; name: string; kcal: number; meal?: string };
const MEALS = ["朝食", "昼食", "夕食", "間食"];
export function CalogApp() {
  const [entries, setEntries] = useLocal<CalEntry[]>("webos.calog.entries.v1", []);
  const [goal, setGoal] = useLocal("webos.calog.goal.v1", "2000");
  const [name, setName] = useState("");
  const [kcal, setKcal] = useState("500");
  const [meal, setMeal] = useState(MEALS[0]);
  const [date, setDate] = useState(today());
  const [editTarget, setEditTarget] = useState<CalEntry | null>(null);
  const [query, setQuery] = useState("");
  const [mealFilter, setMealFilter] = useState("");
  const td = today();
  const todayEntries = entries.filter((e) => e.date === td);
  const todayTotal = todayEntries.reduce((s, e) => s + e.kcal, 0);
  const G = Math.max(1, num(goal));
  const ratio = Math.min(100, Math.round((todayTotal / G) * 100));
  const remain = G - todayTotal;
  const weekEntries = entries.filter((e) => diffDays(td, e.date) >= 0 && diffDays(td, e.date) < 7);
  const weekTotal = weekEntries.reduce((s, e) => s + e.kcal, 0);
  const weekDays = new Set(weekEntries.map((e) => e.date)).size;
  const byDay = useMemo(() => {
    const m = new Map<string, number>();
    entries.forEach((e) => m.set(e.date, (m.get(e.date) ?? 0) + e.kcal));
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [entries]);
  const achievedDays = byDay.filter(([d, v]) => d.startsWith(td.slice(0, 7)) && v <= G && v > 0).length;
  const mealTotals = MEALS.map((m) => ({ m, kcal: todayEntries.filter((e) => (e.meal ?? MEALS[1]) === m).reduce((s, e) => s + e.kcal, 0) }));
  const frequent = useMemo(() => {
    const m = new Map<string, { n: number; kcal: number }>();
    entries.forEach((e) => {
      const cur = m.get(e.name) ?? { n: 0, kcal: e.kcal };
      cur.n += 1;
      m.set(e.name, cur);
    });
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 5);
  }, [entries]);
  const fillForm = (e: CalEntry) => { setDate(e.date); setName(e.name); setKcal(String(e.kcal)); setMeal(e.meal ?? MEALS[0]); };
  const add = () => {
    if (!name.trim()) return;
    const entry: CalEntry = { date, name: name.trim(), kcal: num(kcal), meal };
    if (editTarget) { setEntries(entries.map((e) => (e === editTarget ? entry : e))); setEditTarget(null); }
    else setEntries([entry, ...entries]);
    setName("");
  };
  const shown = entries.filter((e) => (!query || e.name.includes(query)) && (!mealFilter || (e.meal ?? MEALS[1]) === mealFilter));
  return (
    <div className={ROOT}>
      <Head icon="🍚" title={t("カロリー記録")} sub={t("食事のカロリーと目標の管理")} acc="lime" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今日の合計")} v={`${todayTotal.toLocaleString()} kcal`} acc="lime" />
        <Kpi k={t("残り")} v={`${remain.toLocaleString()} kcal`} acc="lime" />
        <Kpi k={t("直近7日の平均")} v={weekDays ? `${Math.round(weekTotal / weekDays).toLocaleString()} kcal` : "—"} acc="lime" />
      </div>
      <label className={LBL}>{t("1日の目標（kcal）")}
        <input className={NUM} value={goal} inputMode="numeric" onChange={(e) => setGoal(e.target.value)} />
      </label>
      <div className={CARD}>
        <Row k={t("今日の合計")} v={`${todayTotal.toLocaleString()} kcal`} />
        <Row k={t("目標比")} v={`${ratio}%`} />
        <div className="mt-2"><Bar pct={ratio} acc="lime" /></div>
        <div className="mt-2">
          {mealTotals.map(({ m, kcal: k }) => <Row key={m} k={t(m)} v={`${k.toLocaleString()} kcal`} />)}
        </div>
        <Row k={t("今月の目標内日数")} v={`${achievedDays}${t("日")}`} />
      </div>
      {frequent.length > 0 && (
        <div>
          <div className={SECT}>{t("よく食べるもの")}</div>
          <div className="mt-1 flex flex-wrap gap-2">
            {frequent.map(([n, v]) => (
              <button key={n} className={BTN2} onClick={() => { setName(n); setKcal(String(v.kcal)); }}>{n}（{v.kcal}kcal）</button>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {MEALS.map((m) => (
          <button key={m} className={meal === m ? BTN : BTN2} onClick={() => setMeal(m)}>{t(m)}</button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className={LBL}>{t("日付")}<input type="date" className={IN} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className={LBL}>{t("食事名")}<input className={IN} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className={LBL}>kcal<input className={NUM} value={kcal} inputMode="numeric" onChange={(e) => setKcal(e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={add}>{editTarget ? t("更新") : `＋ ${t("追加")}`}</button>
        {editTarget && <button className={BTN2} onClick={() => setEditTarget(null)}>{t("編集をやめる")}</button>}
        <button className={BTN2} onClick={() => saveTextFile("calorie-log.csv", toCsv([[t("日付"), t("食事名"), "kcal", t("区分")], ...entries.map((e) => [e.date, e.name, String(e.kcal), e.meal ?? ""])]), "text/csv")}>{t("CSV保存")}</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={mealFilter === "" ? BTN : BTN2} onClick={() => setMealFilter("")}>{t("すべて")}</button>
        {MEALS.map((m) => (
          <button key={m} className={mealFilter === m ? BTN : BTN2} onClick={() => setMealFilter(m)}>{t(m)}</button>
        ))}
      </div>
      <input className={IN} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("食事を検索")} />
      <div className="flex flex-col gap-2">
        {shown.slice(0, 20).map((e, i) => (
          <div key={i} className="flex items-center gap-2 rounded-2xl bg-white px-3 py-2 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-700">
            <span className="text-xs text-slate-500 dark:text-slate-400">{e.date}</span>
            {e.meal && <span className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-700 text-[10px]">{t(e.meal)}</span>}
            <span className="flex-1 text-sm">{e.name}</span>
            <span className="font-mono text-sm">{e.kcal} kcal</span>
            <button className={BTN2} onClick={() => { setEditTarget(e); fillForm(e); }}>{t("編集")}</button>
            <button className={BTN2} onClick={() => setEntries([{ ...e }, ...entries])}>{t("複製")}</button>
            <button className={BTN2} onClick={() => setEntries(entries.filter((x) => x !== e))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {shown.length === 0 && EMPTY}
      </div>
      {byDay.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("日別の合計")}</div>
          <div className="mt-1">{byDay.slice(0, 7).map(([d, v]) => <Row key={d} k={d} v={`${v.toLocaleString()} kcal`} />)}</div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 体温記録 ---------------- */
type TempEntry = { date: string; temp: number; time?: string; memo?: string };
export function BodytempApp() {
  const [entries, setEntries] = useLocal<TempEntry[]>("webos.bodytemp.entries.v1", []);
  const [base, setBase] = useLocal("webos.newhealth.bodytemp.base.v1", "36.5");
  const [date, setDate] = useState(today());
  const [temp, setTemp] = useState("36.5");
  const [time, setTime] = useState("");
  const [memo, setMemo] = useState("");
  const [editTarget, setEditTarget] = useState<TempEntry | null>(null);
  const [month, setMonth] = useState("");
  const [range, setRange] = useState(14);
  const add = () => {
    const v = num(temp);
    if (v < 30 || v > 45) return;
    const entry: TempEntry = { date, temp: v, time: time || undefined, memo: memo.trim() || undefined };
    if (editTarget) { setEntries(entries.map((e) => (e === editTarget ? entry : e))); setEditTarget(null); }
    else setEntries([entry, ...entries].sort((a, b) => (a.date < b.date ? 1 : -1)));
    setMemo("");
  };
  const fillForm = (e: TempEntry) => { setDate(e.date); setTemp(String(e.temp)); setTime(e.time ?? ""); setMemo(e.memo ?? ""); };
  const avg = entries.length ? entries.reduce((s, e) => s + e.temp, 0) / entries.length : 0;
  const maxV = entries.length ? Math.max(...entries.map((e) => e.temp)) : 0;
  const minV = entries.length ? Math.min(...entries.map((e) => e.temp)) : 0;
  const feverDays = new Set(entries.filter((e) => e.temp >= 37.5).map((e) => e.date)).size;
  const B = num(base) || 36.5;
  const streak = streakOf(entries.map((e) => e.date));
  const recent = [...entries].slice(0, range).reverse();
  const maxT = Math.max(37.5, ...recent.map((e) => e.temp));
  const minT = Math.min(36, ...recent.map((e) => e.temp));
  const shown = month ? entries.filter((e) => e.date.startsWith(month)) : entries;
  const allText = entries.map((e) => `${e.date}${e.time ? ` ${e.time}` : ""} ${fmt(e.temp)}℃`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="thermometer" title={t("体温記録")} sub={t("体温の記録と推移")} acc="amber" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("平均")} v={entries.length ? `${fmt(avg)} ℃` : "—"} acc="amber" />
        <Kpi k={t("最高・最低")} v={entries.length ? `${fmt(maxV)} / ${fmt(minV)}` : "—"} acc="amber" />
        <Kpi k={t("37.5℃以上の日")} v={`${feverDays}${t("日")}`} acc="amber" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className={LBL}>{t("日付")}<input type="date" className={IN} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className={LBL}>{t("体温（℃）")}<input className={NUM} value={temp} inputMode="decimal" onChange={(e) => setTemp(e.target.value)} /></label>
        <label className={LBL}>{t("時刻")}<input type="time" className={IN} value={time} onChange={(e) => setTime(e.target.value)} /></label>
        <label className={LBL}>{t("メモ")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={add}>{editTarget ? t("更新") : `＋ ${t("追加")}`}</button>
        {editTarget && <button className={BTN2} onClick={() => setEditTarget(null)}>{t("編集をやめる")}</button>}
        <CopyBtn text={allText} label={t("記録をコピー")} />
        <button className={BTN2} onClick={() => saveTextFile("bodytemp-log.csv", toCsv([[t("日付"), t("時刻"), t("体温（℃）"), t("メモ")], ...entries.map((e) => [e.date, e.time ?? "", String(e.temp), e.memo ?? ""])]), "text/csv")}>{t("CSV保存")}</button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("平熱（℃）")}
          <input className={NUM} value={base} inputMode="decimal" onChange={(e) => setBase(e.target.value)} />
        </label>
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("連続日数")} {streak}{t("日")}</span>
      </div>
      {recent.length > 0 && (
        <div className={CARD}>
          <div className="mb-2 flex items-center justify-between">
            <span className={SECT}>{t("直近のグラフ")}</span>
            <Tabs value={String(range)} onChange={(v) => setRange(Number(v))} items={[7, 14, 30].map((n) => ({ value: String(n), label: `${n}${t("件")}` }))} />
          </div>
          <div className="flex h-28 items-end gap-1">
            {recent.map((e, i) => {
              const h = maxT > minT ? 15 + ((e.temp - minT) / (maxT - minT)) * 85 : 50;
              return (
                <div key={i} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-[9px] text-slate-500 dark:text-slate-300">{fmt(e.temp)}</span>
                  <div className={`w-full rounded-t ${e.temp >= 37.5 ? "bg-amber-500" : "bg-sky-500"}`} style={{ height: `${h}%` }} />
                  <span className="text-[9px] text-slate-500">{e.date.slice(5)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <input type="month" className={IN} value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t("月で絞り込み")} />
      <div className="flex flex-col gap-2">
        {shown.slice(0, 20).map((e, i) => (
          <div key={i} className="flex items-center gap-2 rounded-2xl bg-white px-3 py-2 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-700">
            <span className="flex-1 text-xs text-slate-500 dark:text-slate-400">{e.date}{e.time ? ` ${e.time}` : ""}{e.memo ? ` ／ ${e.memo}` : ""}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{e.temp - B >= 0 ? "+" : ""}{fmt(e.temp - B)}℃</span>
            <span className="font-mono text-sm">{fmt(e.temp)} ℃</span>
            <button className={BTN2} onClick={() => { setEditTarget(e); fillForm(e); }}>{t("編集")}</button>
            <button className={BTN2} onClick={() => setEntries([{ ...e }, ...entries])}>{t("複製")}</button>
            <button className={BTN2} onClick={() => setEntries(entries.filter((x) => x !== e))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {shown.length === 0 && EMPTY}
      </div>
    </div>
  );
}

/* ---------------- 心拍メモ ---------------- */
type HrEntry = { date: string; bpm: number; scene?: string; memo?: string };
const hrZone = (bpm: number): string => {
  if (bpm <= 0) return "—";
  if (bpm < 60) return "低めの目安";
  if (bpm <= 80) return "一般的な目安";
  if (bpm <= 100) return "やや高めの目安";
  return "高めの目安";
};
const HR_SCENES = ["起床時", "運動後", "就寝前", "その他"];
const HR_ZONES = ["低めの目安", "一般的な目安", "やや高めの目安", "高めの目安"];
export function HeartrateApp() {
  const [entries, setEntries] = useLocal<HrEntry[]>("webos.heartrate.entries.v1", []);
  const [date, setDate] = useState(today());
  const [bpm, setBpm] = useState("68");
  const [scene, setScene] = useState(HR_SCENES[0]);
  const [memo, setMemo] = useState("");
  const [editTarget, setEditTarget] = useState<HrEntry | null>(null);
  const [month, setMonth] = useState("");
  const [sceneFilter, setSceneFilter] = useState("");
  const add = () => {
    const v = Math.floor(num(bpm));
    if (v < 20 || v > 250) return;
    const entry: HrEntry = { date, bpm: v, scene, memo: memo.trim() || undefined };
    if (editTarget) { setEntries(entries.map((e) => (e === editTarget ? entry : e))); setEditTarget(null); }
    else setEntries([entry, ...entries].sort((a, b) => (a.date < b.date ? 1 : -1)));
    setMemo("");
  };
  const fillForm = (e: HrEntry) => { setDate(e.date); setBpm(String(e.bpm)); setScene(e.scene ?? HR_SCENES[0]); setMemo(e.memo ?? ""); };
  const avg = entries.length ? entries.reduce((s, e) => s + e.bpm, 0) / entries.length : 0;
  const maxV = entries.length ? Math.max(...entries.map((e) => e.bpm)) : 0;
  const minV = entries.length ? Math.min(...entries.map((e) => e.bpm)) : 0;
  const weekEntries = entries.filter((e) => diffDays(today(), e.date) >= 0 && diffDays(today(), e.date) < 7);
  const weekAvg = weekEntries.length ? weekEntries.reduce((s, e) => s + e.bpm, 0) / weekEntries.length : null;
  const monthEntries = entries.filter((e) => e.date.startsWith(today().slice(0, 7)));
  const monthAvg = monthEntries.length ? monthEntries.reduce((s, e) => s + e.bpm, 0) / monthEntries.length : null;
  const zoneCounts = HR_ZONES.map((z) => ({ z, n: entries.filter((e) => hrZone(e.bpm) === z).length }));
  const streak = streakOf(entries.map((e) => e.date));
  const recent = [...entries].slice(0, 14).reverse();
  const maxB = Math.max(100, ...recent.map((e) => e.bpm));
  const shown = entries.filter((e) => (!month || e.date.startsWith(month)) && (!sceneFilter || (e.scene ?? HR_SCENES[0]) === sceneFilter));
  const allText = entries.map((e) => `${e.date} ${e.bpm} bpm ${t(hrZone(e.bpm))}`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="heart" title={t("心拍メモ")} sub={t("安静時心拍の記録と目安")} acc="rose" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("平均")} v={entries.length ? `${fmt(avg, 0)} bpm` : "—"} acc="rose" />
        <Kpi k={t("最高・最低")} v={entries.length ? `${maxV} / ${minV}` : "—"} acc="rose" />
        <Kpi k={t("連続日数")} v={`${streak}${t("日")}`} acc="rose" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className={LBL}>{t("日付")}<input type="date" className={IN} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className={LBL}>{t("安静時心拍（bpm）")}<input className={NUM} value={bpm} inputMode="numeric" onChange={(e) => setBpm(e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        {HR_SCENES.map((s) => (
          <button key={s} className={scene === s ? BTN : BTN2} onClick={() => setScene(s)}>{t(s)}</button>
        ))}
      </div>
      <label className={LBL}>{t("メモ")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} /></label>
      <div className={CARD}><Row k={t("ゾーン目安")} v={t(hrZone(Math.floor(num(bpm))))} /></div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={add}>{editTarget ? t("更新") : `＋ ${t("追加")}`}</button>
        {editTarget && <button className={BTN2} onClick={() => setEditTarget(null)}>{t("編集をやめる")}</button>}
        <CopyBtn text={allText} label={t("記録をコピー")} />
        <button className={BTN2} onClick={() => saveTextFile("heartrate-log.csv", toCsv([[t("日付"), "bpm", t("場面"), t("メモ")], ...entries.map((e) => [e.date, String(e.bpm), e.scene ?? "", e.memo ?? ""])]), "text/csv")}>{t("CSV保存")}</button>
      </div>
      <div className={CARD}>
        <Row k={t("直近7日の平均")} v={weekAvg !== null ? `${fmt(weekAvg, 0)} bpm` : "—"} />
        <Row k={t("今月の平均")} v={monthAvg !== null ? `${fmt(monthAvg, 0)} bpm` : "—"} />
        {zoneCounts.map(({ z, n }) => <Row key={z} k={t(z)} v={`${n}${t("件")}`} />)}
      </div>
      {recent.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("心拍の推移")}</div>
          <div className="mt-2 flex h-24 items-end gap-1">
            {recent.map((e, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[9px] text-slate-500 dark:text-slate-300">{e.bpm}</span>
                <div className="w-full rounded-t bg-rose-500" style={{ height: `${Math.max(3, (e.bpm / maxB) * 100)}%` }} />
                <span className="text-[9px] text-slate-500">{e.date.slice(5)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input type="month" className={IN} value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t("月で絞り込み")} />
        <button className={sceneFilter === "" ? BTN : BTN2} onClick={() => setSceneFilter("")}>{t("すべて")}</button>
        {HR_SCENES.map((s) => (
          <button key={s} className={sceneFilter === s ? BTN : BTN2} onClick={() => setSceneFilter(s)}>{t(s)}</button>
        ))}
      </div>
      <div className={CARD}>
        {shown.slice(0, 14).map((e, i) => (
          <div key={i} className="flex items-center gap-2 border-b border-slate-200 py-1 last:border-0 dark:border-slate-700/50">
            <span className="flex-1 text-xs text-slate-500 dark:text-slate-400">{e.date}{e.scene ? ` ${t(e.scene)}` : ""}{e.memo ? ` ／ ${e.memo}` : ""}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t(hrZone(e.bpm))}</span>
            <span className="font-mono text-sm">{e.bpm} bpm</span>
            <button className={BTN2} onClick={() => { setEditTarget(e); fillForm(e); }}>{t("編集")}</button>
            <button className={BTN2} onClick={() => setEntries(entries.filter((x) => x !== e))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {shown.length === 0 && EMPTY}
      </div>
      <div className="text-xs text-slate-500">{t("ゾーンは一般的な目安です。気になる場合は医療機関に相談してください")}</div>
    </div>
  );
}

/* ---------------- 歩数記録 ---------------- */
type StepsEntry = { date: string; steps: number };
export function StepslogApp() {
  const [entries, setEntries] = useLocal<StepsEntry[]>("webos.stepslog.entries.v1", []);
  const [goal, setGoal] = useLocal("webos.stepslog.goal.v1", "8000");
  const [stride, setStride] = useLocal("webos.newhealth.steps.stride.v1", "70");
  const [date, setDate] = useState(today());
  const [steps, setSteps] = useState("6000");
  const [range, setRange] = useState(7);
  const G = Math.max(1, num(goal));
  const strideM = Math.max(0.1, (num(stride) || 70) / 100);
  const kmOf = (s: number) => (s * strideM) / 1000;
  const kcalOf = (s: number) => Math.round(s * 0.04);
  const add = () => {
    setEntries([...entries.filter((e) => e.date !== date), { date, steps: Math.floor(num(steps)) }].sort((a, b) => (a.date < b.date ? 1 : -1)));
  };
  const loadDate = (d: string) => {
    setDate(d);
    const e = entries.find((x) => x.date === d);
    if (e) setSteps(String(e.steps));
  };
  const days: { date: string; steps: number }[] = Array.from({ length: range }, (_, i) => {
    const ds = addDays(today(), -(range - 1 - i));
    return { date: ds, steps: entries.find((e) => e.date === ds)?.steps ?? 0 };
  });
  const periodTotal = days.reduce((s, e) => s + e.steps, 0);
  const achieved = days.filter((e) => e.steps >= G).length;
  const maxSteps = Math.max(G, ...days.map((e) => e.steps));
  const monthEntries = entries.filter((e) => e.date.startsWith(today().slice(0, 7)));
  const monthTotal = monthEntries.reduce((s, e) => s + e.steps, 0);
  const monthAvg = monthEntries.length ? monthTotal / monthEntries.length : 0;
  const monthAchieved = monthEntries.filter((e) => e.steps >= G).length;
  const bestDay = entries.length ? entries.reduce((b, e) => (e.steps > b.steps ? e : b)) : null;
  const achieveStreak = (() => {
    const ok = new Set(entries.filter((e) => e.steps >= G).map((e) => e.date));
    let n = 0;
    let d = today();
    if (!ok.has(d)) d = addDays(d, -1);
    while (ok.has(d)) { n++; d = addDays(d, -1); }
    return n;
  })();
  const tdEntry = entries.find((e) => e.date === today());
  const allText = entries.map((e) => `${e.date} ${e.steps.toLocaleString()}${t("歩")} ${fmt(kmOf(e.steps))}km`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="footprints" title={t("歩数記録")} sub={t("歩数と目標達成の記録")} acc="emerald" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今日")} v={tdEntry ? `${tdEntry.steps.toLocaleString()}${t("歩")}` : "—"} acc="emerald" />
        <Kpi k={t("今月の合計")} v={`${monthTotal.toLocaleString()}${t("歩")}`} acc="emerald" />
        <Kpi k={t("連続達成")} v={`${achieveStreak}${t("日")}`} acc="emerald" />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("目標歩数")}
          <input className={NUM} value={goal} inputMode="numeric" onChange={(e) => setGoal(e.target.value)} />
        </label>
        {[5000, 8000, 10000].map((g) => (
          <button key={g} className={G === g ? BTN : BTN2} onClick={() => setGoal(String(g))}>{g.toLocaleString()}</button>
        ))}
        <label className={LBL}>{t("歩幅（cm）")}
          <input className={NUM} value={stride} inputMode="numeric" onChange={(e) => setStride(e.target.value)} />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className={LBL}>{t("日付")}<input type="date" className={IN} value={date} onChange={(e) => loadDate(e.target.value)} /></label>
        <label className={LBL}>{t("歩数")}<input className={NUM} value={steps} inputMode="numeric" onChange={(e) => setSteps(e.target.value)} /></label>
      </div>
      <div className={CARD}>
        <Row k={t("距離換算")} v={`${fmt(kmOf(Math.floor(num(steps))))} km`} />
        <Row k={t("消費カロリー目安")} v={`${kcalOf(Math.floor(num(steps)))} kcal`} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={add}><LucideGlyph name="plus" size={13} /> {t("追加")}</button>
        <CopyBtn text={allText} label={t("記録をコピー")} />
        <button className={BTN2} onClick={() => saveTextFile("steps-log.csv", toCsv([[t("日付"), t("歩数"), "km"], ...entries.map((e) => [e.date, String(e.steps), fmt(kmOf(e.steps))])]), "text/csv")}>{t("CSV保存")}</button>
      </div>
      <div className={CARD}>
        <div className="mb-2 flex items-center justify-between">
          <span className={SECT}>{t("グラフ")}</span>
          <Tabs value={String(range)} onChange={(v) => setRange(Number(v))} items={[7, 14, 30].map((n) => ({ value: String(n), label: `${n}${t("日")}` }))} />
        </div>
        <div className="flex h-28 items-end gap-1">
          {days.map((e, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-[9px] text-slate-500 dark:text-slate-300">{e.steps ? e.steps.toLocaleString() : ""}</span>
              <div className={`w-full rounded-t ${e.steps >= G ? "bg-emerald-500" : "bg-sky-500"}`} style={{ height: `${Math.max(2, (e.steps / maxSteps) * 100)}%` }} />
              <span className="text-[9px] text-slate-500">{e.date.slice(5)}</span>
            </div>
          ))}
        </div>
        <div className="mt-2">
          <Row k={t("今日の目標達成率")} v={tdEntry ? `${Math.min(100, Math.round((tdEntry.steps / G) * 100))}%` : "—"} />
          <div className="mt-1"><Bar pct={tdEntry ? (tdEntry.steps / G) * 100 : 0} acc="emerald" /></div>
          <Row k={t("残り")} v={tdEntry && tdEntry.steps >= G ? t("達成") : `${t("あと")}${Math.max(0, G - (tdEntry?.steps ?? 0)).toLocaleString()}${t("歩")}`} />
          <Row k={t("期間の合計")} v={`${periodTotal.toLocaleString()}${t("歩")}（${fmt(kmOf(periodTotal))} km）`} />
          <Row k={t("目標達成")} v={`${achieved} / ${range}${t("日")}`} />
          <Row k={t("今月の平均")} v={monthEntries.length ? `${Math.round(monthAvg).toLocaleString()}${t("歩")}` : "—"} />
          <Row k={t("今月の達成率")} v={monthEntries.length ? `${Math.round((monthAchieved / monthEntries.length) * 100)}%` : "—"} />
          <Row k={t("最高記録")} v={bestDay ? `${bestDay.date} ${bestDay.steps.toLocaleString()}${t("歩")}` : "—"} />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        {entries.slice(0, 10).map((e, i) => (
          <div key={i} className="flex items-center gap-2 rounded-2xl bg-white px-3 py-2 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-700">
            <span className="flex-1 text-xs text-slate-500 dark:text-slate-400">{e.date}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{fmt(kmOf(e.steps))} km</span>
            {e.steps >= G && <span className="text-xs text-emerald-300"><LucideGlyph name="check" size={13} /> {t("達成")}</span>}
            <span className="font-mono text-sm">{e.steps.toLocaleString()}{t("歩")}</span>
            <button className={BTN2} onClick={() => loadDate(e.date)}>{t("編集")}</button>
            <button className={BTN2} onClick={() => setEntries(entries.filter((x) => x !== e))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {entries.length === 0 && EMPTY}
      </div>
    </div>
  );
}

/* ---------------- ヨガガイド ---------------- */
const YOGA_POSES: { name: string; how: string; breath: number }[] = [
  { name: "山のポーズ", how: "両足をそろえて立ち、背筋を伸ばして手のひらを前に向ける", breath: 30 },
  { name: "木のポーズ", how: "片足の裏をもう一方の太ももにつけ、両手を胸の前で合わせる", breath: 30 },
  { name: "戦士のポーズ", how: "足を大きく開いて前膝を曲げ、両腕を水平に伸ばす", breath: 20 },
  { name: "猫牛のポーズ", how: "四つんばいで息を吸って背中を反らし、吐いて丸める動きを繰り返す", breath: 40 },
  { name: "子どものポーズ", how: "正座から前に倒れて額を床につけ、腕を前に伸ばして力を抜く", breath: 40 },
  { name: "しかばねのポーズ", how: "仰向けに寝て手足を軽く開き、全身の力を抜いて呼吸する", breath: 60 },
];
type YogaLog = { date: string; name: string; sec: number };
export function YogaApp() {
  const [log, setLog] = useLocal<YogaLog[]>("webos.newhealth.yoga.log.v1", []);
  const [favs, setFavs] = useLocal<string[]>("webos.newhealth.yoga.favs.v1", []);
  const [soundOn, setSoundOn] = useLocal("webos.newhealth.yoga.sound.v1", true);
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;
  const [poseIdx, setPoseIdx] = useState(0);
  const [extra, setExtra] = useState(0);
  const [course, setCourse] = useState(false);
  const idxRef = useRef(poseIdx);
  idxRef.current = poseIdx;
  const courseRef = useRef(course);
  courseRef.current = course;
  const timerRef = useRef<ReturnType<typeof useCountdown> | null>(null);
  const recordPose = (i: number) => {
    const p = YOGA_POSES[i];
    setLog((prev) => [{ date: today(), name: p.name, sec: p.breath }, ...prev]);
  };
  const timer = useCountdown(() => {
    if (!courseRef.current) return;
    const i = idxRef.current;
    recordPose(i);
    if (i < YOGA_POSES.length - 1) {
      setPoseIdx(i + 1);
      setExtra(0);
      setTimeout(() => timerRef.current?.start(YOGA_POSES[i + 1].breath), 60);
    } else {
      setCourse(false);
    }
  }, soundRef);
  timerRef.current = timer;
  const pose = YOGA_POSES[poseIdx];
  const effBreath = Math.max(5, pose.breath + extra);
  const shown = timer.remain > 0 || timer.running ? timer.remain : effBreath;
  const selectPose = (i: number) => { setPoseIdx(i); setExtra(0); setCourse(false); timer.reset(); };
  const startCourse = () => { setPoseIdx(0); setExtra(0); setCourse(true); timer.start(YOGA_POSES[0].breath); };
  const td = today();
  const todaySec = log.filter((l) => l.date === td).reduce((s, l) => s + l.sec, 0);
  const streak = streakOf(log.map((l) => l.date));
  const isFav = favs.includes(pose.name);
  const logText = log.map((l) => `${l.date} ${t(l.name)} ${l.sec}${t("秒")}`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="🧘‍♀️" title={t("ヨガガイド")} sub={t("ポーズと呼吸タイマーのガイド")} acc="teal" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今日の実施")} v={`${mmss(todaySec)}`} acc="teal" />
        <Kpi k={t("実施回数")} v={`${log.length}${t("回")}`} acc="teal" />
        <Kpi k={t("連続日数")} v={`${streak}${t("日")}`} acc="teal" />
      </div>
      <div className="flex flex-wrap gap-2">
        {YOGA_POSES.map((p, i) => (
          <button key={p.name} className={poseIdx === i ? BTN : BTN2}
            onClick={() => selectPose(i)}>{t(p.name)}{favs.includes(p.name) ? " ★" : ""}</button>
        ))}
      </div>
      <div className={CARD}>
        <div className="flex items-center justify-between">
          <div className="text-lg font-semibold">{t(pose.name)}</div>
          <span className="text-xs text-slate-500 dark:text-slate-400">{poseIdx + 1} / {YOGA_POSES.length}</span>
        </div>
        <div className="mt-1 text-sm text-slate-500 dark:text-slate-300">{t(pose.how)}</div>
        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("呼吸の目安")} {effBreath}{t("秒")}</div>
        <div className="my-3 text-center font-mono text-5xl">{shown}{t("秒")}</div>
        <div className="flex flex-wrap justify-center gap-2">
          <button className={BTN2} disabled={poseIdx <= 0} onClick={() => selectPose(poseIdx - 1)}>{t("前のポーズ")}</button>
          {!timer.running
            ? <button className={BTN} onClick={() => timer.start(timer.remain > 0 ? timer.remain : effBreath)}>{t("呼吸タイマー開始")}</button>
            : <button className={BTN2} onClick={timer.stop}>{t("一時停止")}</button>}
          <button className={BTN2} onClick={() => { setCourse(false); timer.reset(); }}>{t("リセット")}</button>
          <button className={BTN2} disabled={poseIdx >= YOGA_POSES.length - 1} onClick={() => selectPose(poseIdx + 1)}>{t("次のポーズ")}</button>
        </div>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <button className={BTN2} onClick={() => setExtra(extra - 10)}>−10{t("秒")}</button>
          <button className={BTN2} onClick={() => setExtra(extra + 10)}>＋10{t("秒")}</button>
          <button className={course ? BTN : BTN2} onClick={() => (course ? setCourse(false) : startCourse())}>{course ? t("コースを止める") : t("コースで通しに行う")}</button>
          <button className={BTN2} onClick={() => recordPose(poseIdx)}>{t("実施を記録")}</button>
          <button className={BTN2} onClick={() => setFavs(isFav ? favs.filter((f) => f !== pose.name) : [...favs, pose.name])}>{isFav ? t("お気に入りを外す") : t("お気に入り")}</button>
          <button className={BTN2} onClick={() => setSoundOn(!soundOn)}>{soundOn ? t("終了音：オン") : t("終了音：オフ")}</button>
        </div>
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("ポーズ一覧")}</div>
        <div className="mt-1">
          {YOGA_POSES.map((p, i) => <Row key={p.name} k={`${i + 1}. ${t(p.name)}`} v={`${p.breath}${t("秒")}`} />)}
        </div>
      </div>
      <div className={CARD}>
        <div className="mb-1 flex items-center justify-between">
          <span className={SECT}>{t("実施の記録")}</span>
          <span className="flex gap-2">
            <CopyBtn text={logText} />
            <button className={BTN2} onClick={() => saveTextFile("yoga-log.csv", toCsv([[t("日付"), t("ポーズ"), t("秒")], ...log.map((l) => [l.date, l.name, String(l.sec)])]), "text/csv")}>{t("CSV保存")}</button>
          </span>
        </div>
        {log.slice(0, 10).map((l, i) => <Row key={i} k={`${l.date} ${t(l.name)}`} v={`${l.sec}${t("秒")}`} />)}
        {log.length === 0 && EMPTY}
      </div>
      <div className="text-xs text-slate-500">{t("無理のない範囲で、呼吸を止めずに行ってください")}</div>
    </div>
  );
}

/* ---------------- バランスチェック ---------------- */
type BalanceEntry = { date: string; side: string; sec: number };
export function BalanceApp() {
  const [records, setRecords] = useLocal<BalanceEntry[]>("webos.balance.records.v1", []);
  const [goal, setGoal] = useLocal("webos.newhealth.balance.goal.v1", "30");
  const [side, setSide] = useState<"left" | "right">("left");
  const up = useCountUp();
  const G = Math.max(1, num(goal));
  const bestFor = (s: string) => records.filter((r) => r.side === s).reduce((m, r) => Math.max(m, r.sec), 0);
  const avgFor = (s: string) => {
    const list = records.filter((r) => r.side === s);
    return list.length ? list.reduce((m, r) => m + r.sec, 0) / list.length : 0;
  };
  const countFor = (s: string) => records.filter((r) => r.side === s).length;
  const save = () => {
    if (up.sec <= 0) return;
    setRecords([{ date: today(), side, sec: up.sec }, ...records]);
    up.reset();
  };
  const td = today();
  const todayRecs = records.filter((r) => r.date === td);
  const todayTotal = todayRecs.reduce((s, r) => s + r.sec, 0);
  const streak = streakOf(records.map((r) => r.date));
  const bestAll = records.reduce((m, r) => Math.max(m, r.sec), 0);
  const rank = bestAll <= 0 ? "—" : bestAll < 10 ? t("これから伸ばす目安") : bestAll < 20 ? t("ふつうの目安") : bestAll < 30 ? t("しっかり保てる目安") : t("抜群の目安");
  const diff = Math.abs(bestFor("left") - bestFor("right"));
  const recent = [...records].slice(0, 10).reverse();
  const maxRec = Math.max(1, ...recent.map((r) => r.sec));
  const allText = records.map((r) => `${r.date} ${r.side === "left" ? t("左足") : t("右足")} ${mmss(r.sec)}`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="scale" title={t("バランスチェック")} sub={t("片足立ちの時間を記録")} acc="sky" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今日の合計")} v={mmss(todayTotal)} acc="sky" />
        <Kpi k={t("左右のベスト差")} v={records.length ? mmss(diff) : "—"} acc="sky" />
        <Kpi k={t("連続日数")} v={`${streak}${t("日")}`} acc="sky" />
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("片足立ちの時間を測って記録します。転倒に注意し、支えの近くで行ってください")}</div>
      <div className="flex gap-2">
        <button className={side === "left" ? BTN : BTN2} onClick={() => setSide("left")}>{t("左足")}</button>
        <button className={side === "right" ? BTN : BTN2} onClick={() => setSide("right")}>{t("右足")}</button>
      </div>
      <div className={CARD}>
        <div className="text-center font-mono text-6xl">{mmss(up.sec)}</div>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {!up.running
            ? <button className={BTN} onClick={() => up.setRunning(true)}>{t("開始")}</button>
            : <button className={BTN2} onClick={() => up.setRunning(false)}>{t("一時停止")}</button>}
          <button className={BTN} onClick={save}>{t("停止して記録")}</button>
          <button className={BTN2} onClick={up.reset}>{t("リセット")}</button>
        </div>
      </div>
      <label className={LBL}>{t("目標時間（秒）")}
        <input className={NUM} value={goal} inputMode="numeric" onChange={(e) => setGoal(e.target.value)} />
      </label>
      <div className={CARD}>
        <Row k={`${t("左足")} ${t("ベスト")}`} v={bestFor("left") ? mmss(bestFor("left")) : "—"} />
        <Row k={`${t("右足")} ${t("ベスト")}`} v={bestFor("right") ? mmss(bestFor("right")) : "—"} />
        <Row k={`${t("左足")} ${t("平均")}`} v={countFor("left") ? mmss(avgFor("left")) : "—"} />
        <Row k={`${t("右足")} ${t("平均")}`} v={countFor("right") ? mmss(avgFor("right")) : "—"} />
        <Row k={`${t("左足")} ${t("回数")}`} v={`${countFor("left")}${t("回")}`} />
        <Row k={`${t("右足")} ${t("回数")}`} v={`${countFor("right")}${t("回")}`} />
        <Row k={t("今日の実施")} v={`${todayRecs.length}${t("回")}`} />
        <Row k={t("目安ランク")} v={rank} />
      </div>
      {recent.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("直近のグラフ")}</div>
          <div className="mt-2 flex h-24 items-end gap-1">
            {recent.map((r, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[9px] text-slate-500 dark:text-slate-300">{r.sec}</span>
                <div className={`w-full rounded-t ${r.side === "left" ? "bg-sky-500" : "bg-violet-500"}`} style={{ height: `${Math.max(3, (r.sec / maxRec) * 100)}%` }} />
                <span className="text-[9px] text-slate-500">{r.side === "left" ? t("左足") : t("右足")}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className={CARD}>
        <div className="mb-1 flex items-center justify-between">
          <span className={SECT}>{t("記録")}</span>
          <span className="flex gap-2">
            <CopyBtn text={allText} />
            <button className={BTN2} onClick={() => saveTextFile("balance-log.csv", toCsv([[t("日付"), t("左右"), t("秒")], ...records.map((r) => [r.date, r.side, String(r.sec)])]), "text/csv")}>{t("CSV保存")}</button>
          </span>
        </div>
        {records.slice(0, 12).map((r, i) => (
          <div key={i} className="flex items-center gap-2 border-b border-slate-200 py-1 last:border-0 dark:border-slate-700/50">
            <span className="flex-1 text-xs text-slate-500 dark:text-slate-400">{`${r.date} ${r.side === "left" ? t("左足") : t("右足")}`}</span>
            {r.sec >= G && <span className="text-xs text-emerald-300"><LucideGlyph name="check" size={13} /> {t("目標達成")}</span>}
            <span className="font-mono text-sm">{mmss(r.sec)}</span>
            <button className={BTN2} onClick={() => setRecords(records.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {records.length === 0 && EMPTY}
      </div>
    </div>
  );
}

/* ---------------- スクワットカウンター ---------------- */
type SquatEntry = { date: string; count: number };
export function SquatApp() {
  const [records, setRecords] = useLocal<SquatEntry[]>("webos.squat.records.v1", []);
  const [setGoal, setSetGoal] = useLocal("webos.newhealth.squat.goal.v1", "20");
  const [soundOn, setSoundOn] = useLocal("webos.newhealth.squat.sound.v1", true);
  const [count, setCount] = useState(0);
  const [restSec, setRestSec] = useState(60);
  const up = useCountUp();
  const rest = useCountdown();
  const td = today();
  const todayRecs = records.filter((r) => r.date === td);
  const todayTotal = todayRecs.reduce((s, r) => s + r.count, 0);
  const weekTotal = records.filter((r) => diffDays(td, r.date) >= 0 && diffDays(td, r.date) < 7).reduce((s, r) => s + r.count, 0);
  const monthTotal = records.filter((r) => r.date.startsWith(td.slice(0, 7))).reduce((s, r) => s + r.count, 0);
  const bestSet = records.reduce((m, r) => Math.max(m, r.count), 0);
  const streak = streakOf(records.map((r) => r.date));
  const SG = Math.max(1, num(setGoal));
  const pace = up.sec > 0 ? count / (up.sec / 60) : 0;
  const bump = (n: number) => {
    setCount((c) => {
      const next = Math.max(0, c + n);
      if (soundOn && n > 0 && next > 0 && next % 10 === 0) beep(990, 0.08, "sine", 0.08);
      return next;
    });
    if (!up.running && up.sec === 0) up.setRunning(true);
  };
  const saveSet = () => {
    if (count <= 0) return;
    setRecords([{ date: td, count }, ...records]);
    beep(880, 0.15);
    setCount(0);
    up.reset();
    if (restSec > 0) rest.start(restSec);
  };
  const allText = records.map((r) => `${r.date} ${r.count}${t("回")}`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="🦵" title={t("スクワットカウンター")} sub={t("タップで数えてセットを記録")} acc="orange" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今日の合計")} v={`${todayTotal + count}${t("回")}`} acc="orange" />
        <Kpi k={t("直近7日の合計")} v={`${weekTotal}${t("回")}`} acc="orange" />
        <Kpi k={t("ベストセット")} v={bestSet ? `${bestSet}${t("回")}` : "—"} acc="orange" />
      </div>
      <div className={CARD}>
        <div className="text-center text-xs text-slate-500 dark:text-slate-400">{t("セット")} {todayRecs.length + 1}</div>
        <div className="text-center font-mono text-7xl">{count}</div>
        <div className="mt-1 text-center text-xs text-slate-500 dark:text-slate-400">
          {t("経過")} {mmss(up.sec)}{pace > 0 ? ` ／ ${t("ペース")} ${fmt(pace, 0)}${t("回/分")}` : ""}
        </div>
        <div className="mx-auto mt-2 max-w-xs">
          <Bar pct={(count / SG) * 100} acc="orange" />
          <div className="mt-1 text-center text-[11px] text-slate-500 dark:text-slate-400">{t("目標")} {SG}{t("回")}（{Math.min(100, Math.round((count / SG) * 100))}%）{count >= SG ? ` ✓ ${t("目標達成")}` : ""}</div>
        </div>
        <button className="mt-3 w-full rounded-2xl bg-sky-600 py-6 text-xl font-bold text-white hover:bg-sky-500 active:bg-sky-700"
          onClick={() => bump(1)}>
          {t("タップでカウント")}
        </button>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button className={BTN2} onClick={() => bump(5)}>＋5</button>
          <button className={BTN2} onClick={() => bump(10)}>＋10</button>
          <button className={BTN2} onClick={() => bump(-1)}>−1</button>
          <button className={BTN2} onClick={() => { setCount(0); up.reset(); }}>{t("リセット")}</button>
          <button className={BTN} onClick={saveSet}>{t("セットを記録")}</button>
          <button className={BTN2} onClick={() => setSoundOn(!soundOn)}>{soundOn ? t("カウント音：オン") : t("カウント音：オフ")}</button>
        </div>
        {(rest.running || rest.remain > 0) && (
          <div className="mt-3 text-center text-sm text-orange-300">{t("休憩中")} {mmss(rest.remain)}</div>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("1セットの目標（回）")}
          <input className={NUM} value={setGoal} inputMode="numeric" onChange={(e) => setSetGoal(e.target.value)} />
        </label>
        <div>
          <div className={LBL}>{t("セット間の休憩")}</div>
          <div className="mt-1 flex gap-2">
            {[0, 30, 60, 90].map((s) => (
              <button key={s} className={restSec === s ? BTN : BTN2} onClick={() => setRestSec(s)}>{s === 0 ? t("なし") : `${s}${t("秒")}`}</button>
            ))}
          </div>
        </div>
      </div>
      <div className={CARD}>
        <Row k={t("今日の合計")} v={`${todayTotal + count}${t("回")}`} />
        <Row k={t("今月の合計")} v={`${monthTotal}${t("回")}`} />
        <Row k={t("連続日数")} v={`${streak}${t("日")}`} />
        <div className="mt-1 flex items-center justify-between">
          <span className={SECT}>{t("記録")}</span>
          <span className="flex gap-2">
            <CopyBtn text={allText} />
            <button className={BTN2} onClick={() => saveTextFile("squat-log.csv", toCsv([[t("日付"), t("回数")], ...records.map((r) => [r.date, String(r.count)])]), "text/csv")}>{t("CSV保存")}</button>
          </span>
        </div>
        {records.slice(0, 12).map((r, i) => (
          <div key={i} className="flex items-center gap-2 border-b border-slate-200 py-1 last:border-0 dark:border-slate-700/50">
            <span className="flex-1 text-xs text-slate-500 dark:text-slate-400">{r.date}</span>
            <span className="font-mono text-sm">{r.count}{t("回")}</span>
            <button className={BTN2} onClick={() => setRecords(records.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {records.length === 0 && EMPTY}
      </div>
    </div>
  );
}
