import { useEffect, useMemo, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";

import { t } from "../lib/i18n";
import "./i18n/BmiApp";
/** BMI calculator (B04): gauge, healthy range, target BMI, body-fat
 * estimate (Deurenberg), history chart + stats + CSV. Storage keys are
 * unchanged (webos.bmi.history / .height / .weight); age/sex live in a
 * new key (webos.bmi.profile). */

interface Record {
  date: string;
  heightCm: number;
  weightKg: number;
  bmi: number;
}

const STORAGE_KEY = "webos.bmi.history";

const CATS: { label: string; min: number; max: number; color: string }[] = [
  { label: "低体重", min: 0, max: 18.5, color: "#38bdf8" },
  { label: "普通体重", min: 18.5, max: 25, color: "#34d399" },
  { label: "肥満（1度）", min: 25, max: 30, color: "#fbbf24" },
  { label: "肥満（2度）", min: 30, max: 35, color: "#fb923c" },
  { label: "肥満（3度）", min: 35, max: 40, color: "#f87171" },
  { label: "肥満（4度）", min: 40, max: Infinity, color: "#ef4444" },
];
function category(bmi: number): { label: string; color: string } {
  const c = CATS.find((x) => bmi >= x.min && bmi < x.max) ?? CATS[CATS.length - 1];
  return { label: t(c.label), color: c.color };
}

function load(key: string, fallback: string): string {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}

export default function BmiApp() {
  const [height, setHeight] = useState(() => load("webos.bmi.height", "170"));
  const [weight, setWeight] = useState(() => load("webos.bmi.weight", "65"));
  const [profile, setProfile] = useState<{ age: string; sex: "m" | "f"; targetBmi: string }>(() => {
    try { return { age: "49", sex: "m", targetBmi: "22", ...(JSON.parse(localStorage.getItem("webos.bmi.profile") || "{}") as object) }; } catch { return { age: "49", sex: "m", targetBmi: "22" }; }
  });
  useEffect(() => {
    try {
      localStorage.setItem("webos.bmi.height", height);
      localStorage.setItem("webos.bmi.weight", weight);
      localStorage.setItem("webos.bmi.profile", JSON.stringify(profile));
    } catch { /* ignore */ }
  }, [height, weight, profile]);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<Record[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as Record[];
    } catch { /* ignore */ }
    return [];
  });
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(history)); } catch { /* ignore */ }
  }, [history]);

  const calc = useMemo(() => {
    const h = parseFloat(height) / 100;
    const w = parseFloat(weight);
    if (!h || !w || h <= 0 || w <= 0) return null;
    const bmi = w / (h * h);
    const age = parseFloat(profile.age) || 0;
    const bodyFat = age > 0 ? 1.2 * bmi + 0.23 * age - 10.8 * (profile.sex === "m" ? 1 : 0) - 5.4 : null;
    const targetBmi = parseFloat(profile.targetBmi) || 22;
    return {
      bmi,
      prime: bmi / 25,
      rangeLo: 18.5 * h * h,
      rangeHi: 25 * h * h,
      ideal: 22 * h * h,
      targetW: targetBmi * h * h,
      bodyFat,
    };
  }, [height, weight, profile]);

  const cat = calc !== null ? category(calc.bmi) : null;
  const gaugePct = calc !== null ? Math.max(0, Math.min(100, ((calc.bmi - 14) / (40 - 14)) * 100)) : 0;

  const save = () => {
    if (calc === null) return;
    const rec: Record = {
      date: new Date().toLocaleDateString(),
      heightCm: parseFloat(height),
      weightKg: parseFloat(weight),
      bmi: Math.round(calc.bmi * 10) / 10,
    };
    setHistory((h) => [rec, ...h].slice(0, 60));
  };

  const stats = useMemo(() => {
    if (!history.length) return null;
    const vals = history.map((r) => r.bmi);
    return {
      avg: vals.reduce((s, v) => s + v, 0) / vals.length,
      min: Math.min(...vals),
      max: Math.max(...vals),
      change: history[0].bmi - history[history.length - 1].bmi,
    };
  }, [history]);

  const exportCsv = () => {
    try {
      const text = "date,height_cm,weight_kg,bmi\n" + [...history].reverse().map((r) => `${r.date},${r.heightCm},${r.weightKg},${r.bmi}`).join("\n");
      const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url; a.download = "bmi-history.csv"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch { /* ignore */ }
  };

  const inputCls = "w-full rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2.5 text-lg outline-none ring-sky-500 focus:ring-2";
  const smallCls = "w-full rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm outline-none ring-sky-500 focus:ring-2";
  const statCard = (label: string, value: string, sub?: string) => (
    <div className="rounded-xl bg-slate-50 dark:bg-slate-900 px-3 py-3">
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-0.5 text-lg font-bold leading-tight">{value}</div>
      {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
    </div>
  );

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto bg-slate-100 p-4 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500 dark:text-slate-400">{t("身長 (cm)")}</span>
          <input value={height} onChange={(e) => setHeight(e.target.value)} inputMode="decimal" className={inputCls} />
          <input
            type="range" min={100} max={210} step={0.5}
            value={Number.isFinite(parseFloat(height)) ? parseFloat(height) : 170}
            onChange={(e) => setHeight(e.target.value)}
            className="mt-1.5 w-full accent-sky-500"
            aria-label={t("身長 (cm)")}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500 dark:text-slate-400">{t("体重 (kg)")}</span>
          <input value={weight} onChange={(e) => setWeight(e.target.value)} inputMode="decimal" className={inputCls} />
          <input
            type="range" min={20} max={200} step={0.1}
            value={Number.isFinite(parseFloat(weight)) ? parseFloat(weight) : 65}
            onChange={(e) => setWeight(String(Math.round(Number(e.target.value) * 10) / 10))}
            className="mt-1.5 w-full accent-sky-500"
            aria-label={t("体重 (kg)")}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500 dark:text-slate-400">{t("年齢")}</span>
          <input value={profile.age} onChange={(e) => setProfile((p) => ({ ...p, age: e.target.value }))} inputMode="numeric" className={inputCls} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500 dark:text-slate-400">{t("性別")}</span>
          <select value={profile.sex} onChange={(e) => setProfile((p) => ({ ...p, sex: e.target.value as "m" | "f" }))} className={inputCls}>
            <option value="m">{t("男性")}</option>
            <option value="f">{t("女性")}</option>
          </select>
        </label>
      </div>

      <div className="rounded-xl bg-slate-50 dark:bg-slate-900 px-4 py-4 text-center">
        <div className="text-xs text-slate-500 dark:text-slate-400">{t("あなたのBMI")}</div>
        <div className="mt-1 text-5xl font-bold tabular-nums">
          {calc !== null ? calc.bmi.toFixed(1) : "—"}
        </div>
        {cat && (
          <div className="mt-1 text-sm font-medium" style={{ color: cat.color }}>
            {cat.label}
          </div>
        )}
        <div className="relative mx-auto mt-4 h-3 max-w-sm rounded-full bg-gradient-to-r from-sky-400 via-emerald-400 via-40% to-red-500">
          {calc !== null && (
            <div
              className="absolute -top-1 h-5 w-1.5 rounded bg-white shadow ring-1 ring-black/40"
              style={{ left: `calc(${gaugePct}% - 3px)` }}
            />
          )}
        </div>
        <div className="mx-auto mt-1 flex max-w-sm justify-between text-[10px] text-slate-500">
          <span>14</span><span>18.5</span><span>25</span><span>30</span><span>40</span>
        </div>
        {calc !== null && (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {t("適正体重（BMI 22）の目安:")}{calc.ideal.toFixed(1)} kg
            {(() => {
              const diff = parseFloat(weight) - calc.ideal;
              if (!Number.isFinite(diff) || Math.abs(diff) < 0.05) return "";
              return diff > 0 ? t("（あと {diff} kg で適正体重）", { "diff": diff.toFixed(1) }) : t("（適正体重まであと {diff} kg）", { "diff": Math.abs(diff).toFixed(1) });
            })()}
          </p>
        )}
        <div className="mt-3 flex items-center justify-center gap-2">
          <button
            onClick={save}
            disabled={calc === null}
            className="rounded-full bg-sky-600 px-5 py-1.5 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-40"
          >
            {t("記録する")}</button>
          <button
            onClick={() => {
              if (calc === null || cat === null) return;
              const text = `BMI ${calc.bmi.toFixed(1)}（${cat.label}）／${t("身長 (cm)")}: ${height}／${t("体重 (kg)")}: ${weight}／${t("適正体重の範囲")}: ${calc.rangeLo.toFixed(1)}〜${calc.rangeHi.toFixed(1)} kg`;
              void navigator.clipboard.writeText(text).then(
                () => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); },
                () => { setCopied(false); },
              );
            }}
            disabled={calc === null}
            className="rounded-full bg-slate-200 px-4 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-300 disabled:opacity-40 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {copied ? t("コピーしました") : t("結果をコピー")}</button>
        </div>
      </div>

      {calc !== null && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {statCard(t("適正体重の範囲"), `${calc.rangeLo.toFixed(1)}〜${calc.rangeHi.toFixed(1)} kg`, t("BMI 18.5〜25"))}
          {statCard(t("体脂肪率の推定"), calc.bodyFat !== null ? `${calc.bodyFat.toFixed(1)} %` : "—", t("BMIと年齢からの目安"))}
          {statCard("BMI Prime", calc.prime.toFixed(2), t("25で割った値"))}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900 px-3 py-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{t("目標BMIから逆算した体重")}</div>
            <div className="mt-0.5 flex items-center gap-2">
              <input value={profile.targetBmi} onChange={(e) => setProfile((p) => ({ ...p, targetBmi: e.target.value }))} inputMode="decimal" className={`${smallCls} w-16`} />
              <span className="text-lg font-bold">→ {calc.targetW.toFixed(1)} kg</span>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-xl bg-slate-50 dark:bg-slate-900 px-4 py-3">
        <div className="mb-2 text-xs text-slate-500 dark:text-slate-400">{t("分類表")}</div>
        <div className="flex flex-wrap gap-1">
          {CATS.map((c) => {
            const active = calc !== null && calc.bmi >= c.min && calc.bmi < c.max;
            return (
              <span key={c.label} className={`rounded px-2 py-1 text-xs ${active ? "font-bold text-slate-950" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"}`} style={active ? { background: c.color } : undefined}>
                {t(c.label)}（{c.min === 0 ? "〜" : c.min}{c.max === Infinity ? "〜" : `〜${c.max}`}）
              </span>
            );
          })}
        </div>
      </div>

      {history.length > 0 && (
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900 px-4 py-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("記録")}</span>
            <span className="flex gap-3">
              <button onClick={exportCsv} className="text-xs text-sky-300 hover:underline">{t("CSVで書き出す")}</button>
              <button onClick={() => setHistory([])} className="text-xs text-red-300 hover:underline">{t("すべて消す")}</button>
            </span>
          </div>
          {stats && (
            <div className="mb-2 text-xs text-slate-500 dark:text-slate-400">
              {t("平均 BMI {avg}／最小 {min}／最大 {max}／初回から {change}", { "avg": stats.avg.toFixed(1), "min": stats.min.toFixed(1), "max": stats.max.toFixed(1), "change": `${stats.change > 0 ? "+" : ""}${stats.change.toFixed(1)}` })}
            </div>
          )}
          {history.length > 1 && (() => {
            const chrono = [...history].reverse();
            const vals = chrono.map((r) => r.bmi);
            const mn = Math.min(...vals), mx = Math.max(...vals);
            return (
              <svg viewBox="0 0 300 80" className="mb-2 w-full max-w-md rounded bg-slate-950">
                <polyline fill="none" stroke="#38bdf8" strokeWidth="2" points={chrono.map((r, i) => `${(i / (chrono.length - 1)) * 280 + 10},${70 - ((r.bmi - mn) / Math.max(0.5, mx - mn)) * 50}`).join(" ")} />
                {chrono.map((r, i) => <circle key={i} cx={(i / (chrono.length - 1)) * 280 + 10} cy={70 - ((r.bmi - mn) / Math.max(0.5, mx - mn)) * 50} r="2.5" fill="#7dd3fc" />)}
              </svg>
            );
          })()}
          <ul className="space-y-1 text-sm tabular-nums">
            {history.map((r, i) => (
              <li key={i} className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{r.date}</span>
                <span>{r.heightCm}cm / {r.weightKg}kg</span>
                {(() => {
                  const prev = history[i + 1];
                  if (!prev) return null;
                  const d = Math.round((r.weightKg - prev.weightKg) * 10) / 10;
                  if (d === 0) return <span className="text-[11px] text-slate-400">±0kg</span>;
                  return (
                    <span className={`text-[11px] ${d > 0 ? "text-amber-500" : "text-emerald-500"}`}>
                      {t("前回比")} {d > 0 ? "+" : ""}{d}kg
                    </span>
                  );
                })()}
                <span className="font-medium">BMI {r.bmi.toFixed(1)}</span>
                <span className="text-xs" style={{ color: category(r.bmi).color }}>{category(r.bmi).label}</span>
                <button onClick={() => setHistory((h) => h.filter((_, j) => j !== i))} className="text-rose-400"><LucideGlyph name="x" size={14} /></button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-[11px] text-slate-400">{t("判定は日本肥満学会の基準（18.5未満: 低体重 / 25以上: 肥満）に基づきます。体脂肪率は推定の目安です。")}</p>
    </div>
  );
}
