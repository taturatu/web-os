import { useEffect, useMemo, useState } from "react";

/** BMI calculator with category gauge and a small local history. */

interface Record {
  date: string;
  heightCm: number;
  weightKg: number;
  bmi: number;
}

const STORAGE_KEY = "webos.bmi.history";

function category(bmi: number): { label: string; color: string } {
  if (bmi < 18.5) return { label: "低体重", color: "#38bdf8" };
  if (bmi < 25) return { label: "普通体重", color: "#34d399" };
  if (bmi < 30) return { label: "肥満（1度）", color: "#fbbf24" };
  if (bmi < 35) return { label: "肥満（2度）", color: "#fb923c" };
  if (bmi < 40) return { label: "肥満（3度）", color: "#f87171" };
  return { label: "肥満（4度）", color: "#ef4444" };
}

export default function BmiApp() {
  const [height, setHeight] = useState("170");
  const [weight, setWeight] = useState("65");
  const [history, setHistory] = useState<Record[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as Record[];
    } catch { /* ignore */ }
    return [];
  });

  const bmi = useMemo(() => {
    const h = parseFloat(height) / 100;
    const w = parseFloat(weight);
    if (!h || !w || h <= 0 || w <= 0) return null;
    return w / (h * h);
  }, [height, weight]);

  const cat = bmi !== null ? category(bmi) : null;
  // Gauge position: BMI 14..40 mapped to 0..100%.
  const gaugePct = bmi !== null ? Math.max(0, Math.min(100, ((bmi - 14) / (40 - 14)) * 100)) : 0;

  const save = () => {
    if (bmi === null) return;
    const rec: Record = {
      date: new Date().toLocaleDateString(),
      heightCm: parseFloat(height),
      weightKg: parseFloat(weight),
      bmi: Math.round(bmi * 10) / 10,
    };
    setHistory((h) => [rec, ...h].slice(0, 20));
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch { /* ignore */ }
  }, [history]);

  const inputCls =
    "w-full rounded-lg bg-slate-800 px-3 py-2.5 text-lg outline-none ring-sky-500 focus:ring-2";

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto bg-slate-950 p-4 text-slate-100">
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-xs text-slate-400">身長 (cm)</span>
          <input value={height} onChange={(e) => setHeight(e.target.value)} inputMode="decimal" className={inputCls} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-slate-400">体重 (kg)</span>
          <input value={weight} onChange={(e) => setWeight(e.target.value)} inputMode="decimal" className={inputCls} />
        </label>
      </div>

      <div className="rounded-xl bg-slate-900 px-4 py-4 text-center">
        <div className="text-xs text-slate-400">あなたのBMI</div>
        <div className="mt-1 text-5xl font-bold tabular-nums">
          {bmi !== null ? bmi.toFixed(1) : "—"}
        </div>
        {cat && (
          <div className="mt-1 text-sm font-medium" style={{ color: cat.color }}>
            {cat.label}
          </div>
        )}
        {/* gauge */}
        <div className="relative mx-auto mt-4 h-3 max-w-sm rounded-full bg-gradient-to-r from-sky-400 via-emerald-400 via-40% to-red-500">
          {bmi !== null && (
            <div
              className="absolute -top-1 h-5 w-1.5 rounded bg-white shadow ring-1 ring-black/40"
              style={{ left: `calc(${gaugePct}% - 3px)` }}
            />
          )}
        </div>
        <div className="mx-auto mt-1 flex max-w-sm justify-between text-[10px] text-slate-500">
          <span>14</span><span>18.5</span><span>25</span><span>30</span><span>40</span>
        </div>
        {bmi !== null && (
          <p className="mt-2 text-xs text-slate-400">
            適正体重（BMI 22）の目安: {((22 * Math.pow(parseFloat(height) / 100, 2)) || 0).toFixed(1)} kg
          </p>
        )}
        <button
          onClick={save}
          disabled={bmi === null}
          className="mt-3 rounded-full bg-sky-600 px-5 py-1.5 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-40"
        >
          記録する
        </button>
      </div>

      {history.length > 0 && (
        <div className="rounded-xl bg-slate-900 px-4 py-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs text-slate-400">記録</span>
            <button onClick={() => setHistory([])} className="text-xs text-red-300 hover:underline">
              すべて消す
            </button>
          </div>
          <ul className="space-y-1 text-sm tabular-nums">
            {history.map((r, i) => (
              <li key={i} className="flex justify-between gap-2">
                <span className="text-slate-400">{r.date}</span>
                <span>{r.heightCm}cm / {r.weightKg}kg</span>
                <span className="font-medium">BMI {r.bmi.toFixed(1)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-[11px] text-slate-600">判定は日本肥満学会の基準（18.5未満: 低体重 / 25以上: 肥満）に基づきます。</p>
    </div>
  );
}
