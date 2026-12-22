import { useEffect, useMemo, useRef, useState } from "react";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";

/* ---------------- 消費カロリー（BMR/TDEE） ---------------- */
export function TdeeApp() {
  const [sex, setSex] = useState<"m" | "f">("m");
  const [age, setAge] = useState("49");
  const [h, setH] = useState("170");
  const [w, setW] = useState("70");
  const [act, setAct] = useState(1.55);
  const r = useMemo(() => {
    const A = parseFloat(age) || 0, Hh = parseFloat(h) || 0, W = parseFloat(w) || 0;
    if (!(A > 0) || !(Hh > 0) || !(W > 0)) return null;
    const bmr = 10 * W + 6.25 * Hh - 5 * A + (sex === "m" ? 5 : -161);
    return { bmr, tdee: bmr * act, lose: bmr * act - 500, gain: bmr * act + 300 };
  }, [sex, age, h, w, act]);
  return (
    <div className={ROOT}>
      <div className={H}>🔥 消費カロリー計算（BMR / TDEE）</div>
      <div className="grid max-w-lg grid-cols-2 gap-2 sm:grid-cols-4">
        <label className={LBL}>性別<select className={IN} value={sex} onChange={(e) => setSex(e.target.value as "m" | "f")}><option value="m">男性</option><option value="f">女性</option></select></label>
        <label className={LBL}>年齢<input className={IN} type="number" value={age} onChange={(e) => setAge(e.target.value)} /></label>
        <label className={LBL}>身長（cm）<input className={IN} type="number" value={h} onChange={(e) => setH(e.target.value)} /></label>
        <label className={LBL}>体重（kg）<input className={IN} type="number" value={w} onChange={(e) => setW(e.target.value)} /></label>
      </div>
      <label className={LBL}>活動レベル<select className={IN} value={act} onChange={(e) => setAct(parseFloat(e.target.value))}>
        <option value={1.2}>ほぼ運動なし（デスクワーク）</option><option value={1.375}>軽い運動（週1-3回）</option>
        <option value={1.55}>中程度（週3-5回）</option><option value={1.725}>激しい（週6-7回）</option><option value={1.9}>アスリート級</option>
      </select></label>
      {!r && <p className="text-sm text-amber-300">年齢・身長・体重に正の数値を入力してください。</p>}
      {r && (
        <div className="flex flex-col gap-1 text-sm">
          <div>基礎代謝（BMR）：<b>{Math.round(r.bmr)} kcal</b></div>
          <div>総消費カロリー（TDEE）：<b className="text-lg">{Math.round(r.tdee)} kcal</b></div>
          <div>減量の目安：{Math.round(r.lose)} kcal／増量の目安：{Math.round(r.gain)} kcal</div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 体脂肪率（米海軍式） ---------------- */
export function BodyFatApp() {
  const [sex, setSex] = useState<"m" | "f">("m");
  const [h, setH] = useState("170");
  const [neck, setNeck] = useState("38");
  const [waist, setWaist] = useState("85");
  const [hip, setHip] = useState("95");
  const bf = useMemo(() => {
    const Hh = parseFloat(h) || 0, N = parseFloat(neck) || 0, W = parseFloat(waist) || 0, Hp = parseFloat(hip) || 0;
    if (!(Hh > 0) || !(N > 0) || !(W > 0)) return null;
    if (sex === "f" && !(Hp > 0)) return null;
    const arg = sex === "m" ? W - N : W + Hp - N;
    if (!(arg > 0)) return null;
    const v = sex === "m"
      ? 86.01 * Math.log10(arg) - 70.041 * Math.log10(Hh) + 30.3
      : 163.205 * Math.log10(arg) - 97.684 * Math.log10(Hh) - 78.387;
    return Number.isFinite(v) ? v : null;
  }, [sex, h, neck, waist, hip]);
  return (
    <div className={ROOT}>
      <div className={H}>📏 体脂肪率計算（周囲径法）</div>
      <div className="grid max-w-lg grid-cols-2 gap-2 sm:grid-cols-4">
        <label className={LBL}>性別<select className={IN} value={sex} onChange={(e) => setSex(e.target.value as "m" | "f")}><option value="m">男性</option><option value="f">女性</option></select></label>
        <label className={LBL}>身長（cm）<input className={IN} type="number" value={h} onChange={(e) => setH(e.target.value)} /></label>
        <label className={LBL}>首周り（cm）<input className={IN} type="number" value={neck} onChange={(e) => setNeck(e.target.value)} /></label>
        <label className={LBL}>腹囲（cm）<input className={IN} type="number" value={waist} onChange={(e) => setWaist(e.target.value)} /></label>
      </div>
      {sex === "f" && <label className={LBL}>ヒップ（cm）<input className={IN} type="number" value={hip} onChange={(e) => setHip(e.target.value)} /></label>}
      {bf !== null && isFinite(bf) && <div className="text-lg">推定体脂肪率：<b>{bf.toFixed(1)}%</b><span className="ml-2 text-sm text-slate-400">{bf < 15 ? "アスリート〜フィットネス" : bf < 25 ? "標準" : "やや高め"}</span></div>}
      {bf === null && <p className="text-sm text-amber-300">計算できません。身長・首周り・腹囲に正の数値を入れ、腹囲が首周りより大きいことを確認してください{sex === "f" ? "（女性はヒップも必要です）" : ""}。</p>}
      <p className="text-xs text-slate-500">※周囲径からの推定値です。体組成計の実測とは差があります。</p>
    </div>
  );
}

/* ---------------- ランペース ---------------- */
export function PaceApp() {
  const [dist, setDist] = useState("10");
  const [time, setTime] = useState("50:00");
  const r = useMemo(() => {
    const d = parseFloat(dist) || 0;
    const parts = time.split(":").map((x) => parseFloat(x) || 0);
    const sec = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 60;
    if (!(d > 0) || !(sec > 0)) return null;
    const paceSec = sec / d;
    const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
    return { pace: fmt(paceSec), speed: (d / (sec / 3600)).toFixed(1), marathon: fmt(paceSec * 42.195), half: fmt(paceSec * 21.0975) };
  }, [dist, time]);
  return (
    <div className={ROOT}>
      <div className={H}>🏃 ランニングペース計算</div>
      <div className="grid max-w-md grid-cols-2 gap-2">
        <label className={LBL}>距離（km）<input className={IN} type="number" value={dist} onChange={(e) => setDist(e.target.value)} /></label>
        <label className={LBL}>タイム（分:秒 or 時:分:秒）<input className={IN} value={time} onChange={(e) => setTime(e.target.value)} /></label>
      </div>
      {!r && <p className="text-sm text-amber-300">距離（正の数値）とタイム（例：50:00）を入力してください。</p>}
      {r && (
        <div className="flex flex-col gap-1 text-sm">
          <div>ペース：<b className="text-lg">{r.pace} /km</b>（時速 {r.speed} km）</div>
          <div>このペースだと ハーフ：{r.half}／フルマラソン：{r.marathon}</div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 体重記録 ---------------- */
interface WEntry { date: string; kg: number }
export function WeightLogApp() {
  const [log, setLog] = useLocal<WEntry[]>("webos.weightlog", []);
  const [kg, setKg] = useState("");
  const [err, setErr] = useState("");
  const sorted = [...log].sort((a, b) => a.date.localeCompare(b.date));
  const add = () => {
    const v = parseFloat(kg);
    if (!Number.isFinite(v) || v <= 0 || v > 500) { setErr("体重は 0〜500kg の数値で入力してください"); return; }
    setErr("");
    const today = new Date().toISOString().slice(0, 10);
    setLog((p) => [...p.filter((e) => e.date !== today), { date: today, kg: v }]);
    setKg("");
  };
  const min = Math.min(...sorted.map((e) => e.kg), Infinity);
  const max = Math.max(...sorted.map((e) => e.kg), -Infinity);
  return (
    <div className={ROOT}>
      <div className={H}>⚖️ 体重記録</div>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>今日の体重（kg）<input className={IN} type="number" step="0.1" value={kg} onChange={(e) => setKg(e.target.value)} /></label>
        <button className={BTN} onClick={add}>記録</button>
      </div>
      {err && <p className="text-sm text-rose-300">{err}</p>}
      {sorted.length === 0 && <p className="text-sm text-slate-400">まだ記録がありません。今日の体重を入力して「記録」を押してください。</p>}
      {sorted.length > 1 && (
        <svg viewBox="0 0 300 90" className="w-full max-w-md rounded bg-slate-800">
          <polyline fill="none" stroke="#38bdf8" strokeWidth="2" points={sorted.map((e, i) => `${(i / (sorted.length - 1)) * 280 + 10},${80 - ((e.kg - min) / Math.max(0.1, max - min)) * 60}`).join(" ")} />
          {sorted.map((e, i) => <circle key={e.date} cx={(i / (sorted.length - 1)) * 280 + 10} cy={80 - ((e.kg - min) / Math.max(0.1, max - min)) * 60} r="2.5" fill="#7dd3fc" />)}
        </svg>
      )}
      <div className="flex flex-col gap-0.5 text-sm">
        {sorted.slice(-10).reverse().map((e) => (
          <div key={e.date} className="flex justify-between rounded bg-slate-800 px-2 py-0.5"><span>{e.date}</span><span>{e.kg} kg</span></div>
        ))}
      </div>
      {sorted.length > 0 && <div className="text-xs text-slate-400">最新 {sorted[sorted.length - 1].kg} kg／最軽 {min} kg／最重 {max} kg</div>}
    </div>
  );
}

/* ---------------- 血圧記録 ---------------- */
interface BpEntry { date: string; sys: number; dia: number }
export function BpLogApp() {
  const [log, setLog] = useLocal<BpEntry[]>("webos.bplog", []);
  const [sys, setSys] = useState("");
  const [dia, setDia] = useState("");
  const [err, setErr] = useState("");
  const add = () => {
    const s = parseInt(sys), d = parseInt(dia);
    if (!Number.isFinite(s) || !Number.isFinite(d) || s <= 0 || d <= 0 || s > 300 || d > 200) { setErr("最高・最低の両方に妥当な数値を入力してください"); return; }
    setErr("");
    setLog((p) => [{ date: new Date().toLocaleString("ja-JP", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }), sys: s, dia: d }, ...p]);
    setSys(""); setDia("");
  };
  const judge = (s: number, d: number) => s < 120 && d < 80 ? ["正常血圧", "text-emerald-300"] : s < 130 && d < 85 ? ["正常高値", "text-lime-300"] : s < 140 && d < 90 ? ["高値血圧", "text-amber-300"] : ["高血圧（要相談）", "text-rose-300"] as const;
  const avg = log.length ? { s: Math.round(log.reduce((a, e) => a + e.sys, 0) / log.length), d: Math.round(log.reduce((a, e) => a + e.dia, 0) / log.length) } : null;
  return (
    <div className={ROOT}>
      <div className={H}>❤️ 血圧記録</div>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>最高（収縮期）<input className={IN} type="number" value={sys} onChange={(e) => setSys(e.target.value)} placeholder="120" /></label>
        <label className={LBL}>最低（拡張期）<input className={IN} type="number" value={dia} onChange={(e) => setDia(e.target.value)} placeholder="80" /></label>
        <button className={BTN} onClick={add}>記録</button>
      </div>
      {err && <p className="text-sm text-rose-300">{err}</p>}
      {log.length === 0 && <p className="text-sm text-slate-400">まだ記録がありません。</p>}
      {avg && <div className="text-sm">平均：{avg.s} / {avg.d} mmHg（{log.length}件）</div>}
      <div className="flex flex-col gap-1">
        {log.slice(0, 20).map((e, i) => { const [label, cls] = judge(e.sys, e.dia); return (
          <div key={i} className="flex items-center gap-2 rounded bg-slate-800 px-2 py-1 text-sm">
            <span className="text-slate-400">{e.date}</span><span className="font-mono">{e.sys} / {e.dia}</span>
            <span className={cls}>{label}</span>
            <button className="ml-auto px-2.5 text-rose-400" onClick={() => setLog((p) => p.filter((_, j) => j !== i))}>✕</button>
          </div>); })}
      </div>
      <p className="text-xs text-slate-500">※判定は家庭血圧の目安です。気になる場合は医師に相談してください。</p>
    </div>
  );
}

/* ---------------- 水分補給 ---------------- */
export function WaterLogApp() {
  const today = new Date().toISOString().slice(0, 10);
  const [data, setData] = useLocal<Record<string, number>>("webos.waterlog", {});
  const [goal, setGoal] = useLocal("webos.watergoal", 2000);
  const safeGoal = Number.isFinite(goal) && goal > 0 ? goal : 2000;
  const ml = data[today] ?? 0;
  return (
    <div className={ROOT}>
      <div className={H}>💧 水分補給トラッカー</div>
      <div className="text-center">
        <div className="text-5xl font-bold text-sky-300">{ml} <span className="text-xl">ml</span></div>
        <div className="text-sm text-slate-400">目標 {safeGoal} ml の {Math.min(100, Math.round((ml / safeGoal) * 100))}%</div>
      </div>
      <div className="mx-auto h-5 w-full max-w-md overflow-hidden rounded bg-slate-800">
        <div className="h-full bg-sky-500 transition-all" style={{ width: `${Math.min(100, (ml / safeGoal) * 100)}%` }} />
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {[100, 200, 350, 500].map((v) => <button key={v} className={BTN} onClick={() => setData((p) => ({ ...p, [today]: (p[today] ?? 0) + v }))}>+{v}ml</button>)}
        <button className={BTN2} onClick={() => setData((p) => ({ ...p, [today]: 0 }))}>リセット</button>
      </div>
      <label className={LBL}>1日の目標（ml）<input className={IN} type="number" value={goal} onChange={(e) => setGoal(parseInt(e.target.value) || 2000)} /></label>
    </div>
  );
}

/* ---------------- 睡眠サイクル ---------------- */
export function SleepCalcApp() {
  const [wake, setWake] = useState("06:30");
  const calc = (base: string, cycles: number[], addMin: number) => {
    const [h, m] = base.split(":").map((x) => parseInt(x) || 0);
    return cycles.map((c) => {
      const t = new Date();
      t.setHours(h, m + addMin + c * 90, 0, 0);
      return t.toTimeString().slice(0, 5);
    });
  };
  return (
    <div className={ROOT}>
      <div className={H}>😴 睡眠サイクル計算</div>
      <p className="text-sm text-slate-400">睡眠は約90分サイクル。サイクルの切れ目で起きるとスッキリしやすいと言われています（入眠まで約14分想定）。</p>
      <label className={LBL}>起きたい時刻<input className={IN} type="time" value={wake} onChange={(e) => setWake(e.target.value)} /></label>
      {!/^\d{1,2}:\d{2}/.test(wake) && <p className="text-sm text-amber-300">起きたい時刻を入力してください。</p>}
      <div className="text-sm">その時刻に起きるなら、寝る時刻の候補：</div>
      <div className="flex flex-wrap gap-2">
        {calc(wake, [-6, -5, -4, -3], -14).map((t, i) => (
          <span key={i} className={`rounded px-3 py-1.5 font-mono ${i === 1 ? "bg-emerald-600" : "bg-slate-700"}`}>{t}（{[6, 5, 4, 3][i]}サイクル）</span>
        ))}
      </div>
      <div className="text-sm">今すぐ寝るなら、起きる時刻の候補：</div>
      <div className="flex flex-wrap gap-2">
        {calc(new Date().toTimeString().slice(0, 5), [3, 4, 5, 6], 14).map((t, i) => (
          <span key={i} className={`rounded px-3 py-1.5 font-mono ${i === 2 ? "bg-emerald-600" : "bg-slate-700"}`}>{t}（{[3, 4, 5, 6][i]}サイクル）</span>
        ))}
      </div>
    </div>
  );
}

/* ---------------- 呼吸エクササイズ ---------------- */
export function BreathingApp() {
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState("準備");
  const [scale, setScale] = useState(1);
  const [count, setCount] = useState(0);
  const timer = useRef<number | null>(null);
  const stop = () => { if (timer.current) clearInterval(timer.current); timer.current = null; setRunning(false); setPhase("準備"); setScale(1); };
  const start = () => {
    setRunning(true);
    let step = 0;
    const phases: [string, number][] = [["吸う", 1.6], ["止める", 1.6], ["吐く", 1.6], ["止める", 1]];
    setPhase(phases[0][0]); setScale(phases[0][1]);
    timer.current = window.setInterval(() => {
      step = (step + 1) % 4;
      if (step === 0) setCount((c) => c + 1);
      setPhase(phases[step][0]);
      setScale(phases[step][1]);
    }, 4000);
  };
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);
  return (
    <div className={ROOT}>
      <div className={H}>🌬️ 呼吸エクササイズ（ボックス呼吸 4-4-4-4）</div>
      <div className="flex flex-1 flex-col items-center justify-center gap-6">
        <div className="flex h-44 w-44 items-center justify-center rounded-full bg-sky-500/30 ring-4 ring-sky-400/50 transition-transform duration-[4000ms] ease-in-out" style={{ transform: `scale(${scale})` }}>
          <span className="text-2xl font-bold">{phase}</span>
        </div>
        <div className="text-sm text-slate-400">{count} サイクル完了</div>
        {running ? <button className={BTN2} onClick={stop}>止める</button> : <button className={BTN} onClick={start}>はじめる</button>}
      </div>
    </div>
  );
}
