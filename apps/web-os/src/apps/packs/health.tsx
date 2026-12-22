import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { AppHeader, BTN, BTN2, H, IN, LBL, ROOT, SEL, Switch, Tabs, beep, useLocal } from "./shared";

import { t as tr } from "../../lib/i18n";
import "../i18n/pack-health";

/* ---------- B04 共通部品 ---------- */
export function localKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3">
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-0.5 text-lg font-bold leading-tight">{value}</div>
      {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
    </div>
  );
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
      <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">{title}</div>
      {children}
    </div>
  );
}
function downloadText(name: string, text: string) {
  try {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch { /* download unavailable */ }
}
async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch { return false; }
}

/* ---------------- 消費カロリー（BMR/TDEE） ---------------- */
interface TdeeSnap { date: string; bmr: number; tdee: number; goal: number }
const BMR_STD: Record<string, number[]> = {
  // 年齢帯ごとの基礎代謝基準値（kcal/kg/日）の目安： [18-29, 30-49, 50-64, 65-74, 75+]
  m: [23.7, 22.5, 21.5, 21.5, 20.7],
  f: [22.1, 21.9, 20.7, 20.7, 20.7],
};
export function TdeeApp() {
  const [form, setForm] = useLocal("webos.tdee.v1", { sex: "m" as "m" | "f", age: "49", h: "170", w: "70", act: 1.55 });
  const [extra, setExtra] = useLocal("webos.tdee.v2", { formula: "mifflin" as "mifflin" | "harris" | "katch", bf: "20", macro: "balanced" as "balanced" | "highp" | "lowcarb", goalAdj: -500, targetW: "65", customAct: "" });
  const [snaps, setSnaps] = useLocal<TdeeSnap[]>("webos.tdee.snaps", []);
  const [msg, setMsg] = useState("");
  const { sex, age, h, w, act } = form;
  const set = (patch: Partial<typeof form>) => setForm((p) => ({ ...p, ...patch }));
  const setX = (patch: Partial<typeof extra>) => setExtra((p) => ({ ...p, ...patch }));
  const actEff = extra.customAct !== "" && Number.isFinite(parseFloat(extra.customAct)) && parseFloat(extra.customAct) > 0 ? parseFloat(extra.customAct) : act;
  const r = useMemo(() => {
    const A = parseFloat(age) || 0, Hh = parseFloat(h) || 0, W = parseFloat(w) || 0;
    if (!(A > 0) || !(Hh > 0) || !(W > 0)) return null;
    let bmr: number;
    if (extra.formula === "harris") {
      bmr = sex === "m" ? 66.47 + 13.75 * W + 5.003 * Hh - 6.755 * A : 655.1 + 9.563 * W + 1.85 * Hh - 4.676 * A;
    } else if (extra.formula === "katch") {
      const bf = parseFloat(extra.bf);
      if (!Number.isFinite(bf) || bf <= 0 || bf >= 70) return null;
      bmr = 370 + 21.6 * W * (1 - bf / 100);
    } else {
      bmr = 10 * W + 6.25 * Hh - 5 * A + (sex === "m" ? 5 : -161);
    }
    const tdee = bmr * actEff;
    const goal = Math.round(tdee + extra.goalAdj);
    const ratios = extra.macro === "highp" ? { p: 0.3, f: 0.25, c: 0.45 } : extra.macro === "lowcarb" ? { p: 0.3, f: 0.45, c: 0.25 } : { p: 0.2, f: 0.25, c: 0.55 };
    const macro = { p: Math.round((goal * ratios.p) / 4), f: Math.round((goal * ratios.f) / 9), c: Math.round((goal * ratios.c) / 4) };
    const bmi = W / Math.pow(Hh / 100, 2);
    const band = A < 30 ? 0 : A < 50 ? 1 : A < 65 ? 2 : A < 75 ? 3 : 4;
    const stdBmr = BMR_STD[sex][band] * W;
    const tw = parseFloat(extra.targetW) || 0;
    const days = tw > 0 && extra.goalAdj !== 0 && Math.sign(tw - W) === Math.sign(extra.goalAdj) ? Math.ceil(Math.abs(tw - W) * 7700 / Math.abs(extra.goalAdj)) : null;
    return { bmr, tdee, goal, macro, bmi, stdBmr, days, water: Math.round(W * 35), perMeal: Math.round(goal / 3), weekly: Math.round(extra.goalAdj * 7 / 7700 * 10) / 10 };
  }, [sex, age, h, w, actEff, extra]);
  const summary = r ? tr("基礎代謝 {bmr} kcal／総消費 {tdee} kcal／目標 {goal} kcal（タンパク質 {p}g・脂質 {f}g・炭水化物 {c}g）", { "bmr": Math.round(r.bmr), "tdee": Math.round(r.tdee), "goal": r.goal, "p": r.macro.p, "f": r.macro.f, "c": r.macro.c }) : "";
  return (
    <div className={ROOT}>
      <AppHeader title={tr("消費カロリー計算（BMR / TDEE）")} />
      <div className="grid max-w-xl grid-cols-2 gap-2 sm:grid-cols-4">
        <label className={LBL}>{tr("性別")}<select className={SEL} value={sex} onChange={(e) => set({ sex: e.target.value as "m" | "f" })}><option value="m">{tr("男性")}</option><option value="f">{tr("女性")}</option></select></label>
        <label className={LBL}>{tr("年齢")}<input className={IN} type="number" value={age} onChange={(e) => set({ age: e.target.value })} /></label>
        <label className={LBL}>{tr("身長（cm）")}<input className={IN} type="number" value={h} onChange={(e) => set({ h: e.target.value })} /></label>
        <label className={LBL}>{tr("体重（kg）")}<input className={IN} type="number" value={w} onChange={(e) => set({ w: e.target.value })} /></label>
      </div>
      <div className="grid max-w-xl grid-cols-2 gap-2">
        <label className={LBL}>{tr("活動レベル")}<select className={SEL} value={act} onChange={(e) => set({ act: parseFloat(e.target.value) })}>
          <option value={1.2}>{tr("ほぼ運動なし（デスクワーク）")}</option><option value={1.375}>{tr("軽い運動（週1-3回）")}</option>
          <option value={1.55}>{tr("中程度（週3-5回）")}</option><option value={1.725}>{tr("激しい（週6-7回）")}</option><option value={1.9}>{tr("アスリート級")}</option>
        </select></label>
        <label className={LBL}>{tr("活動量の倍率（直接指定・任意）")}<input className={IN} type="number" step="0.05" min="1" max="2.2" value={extra.customAct} placeholder="1.55" onChange={(e) => setX({ customAct: e.target.value })} /></label>
        <label className={LBL}>{tr("計算式")}<select className={SEL} value={extra.formula} onChange={(e) => setX({ formula: e.target.value as typeof extra.formula })}>
          <option value="mifflin">{tr("ミフリン式（標準）")}</option><option value="harris">{tr("ハリス・ベネディクト式")}</option><option value="katch">{tr("キャッチ式（体脂肪率から）")}</option>
        </select></label>
        {extra.formula === "katch" && <label className={LBL}>{tr("体脂肪率（%）")}<input className={IN} type="number" value={extra.bf} onChange={(e) => setX({ bf: e.target.value })} /></label>}
        <label className={LBL}>{tr("目標")}<select className={SEL} value={extra.goalAdj} onChange={(e) => setX({ goalAdj: parseInt(e.target.value) })}>
          <option value={-500}>{tr("減量（速め）")}</option><option value={-250}>{tr("減量（ゆるやか）")}</option>
          <option value={0}>{tr("維持")}</option><option value={250}>{tr("増量（ゆるやか）")}</option><option value={500}>{tr("増量（速め）")}</option>
        </select></label>
        <label className={LBL}>{tr("目標体重（kg・任意）")}<input className={IN} type="number" value={extra.targetW} onChange={(e) => setX({ targetW: e.target.value })} /></label>
      </div>
      {!r && <p className="text-sm text-amber-300">{tr("年齢・身長・体重に正の数値を入力してください。")}{extra.formula === "katch" ? tr("キャッチ式では体脂肪率も必要です。") : ""}</p>}
      {r && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label={tr("基礎代謝（BMR）")} value={`${Math.round(r.bmr).toLocaleString()} kcal`} sub={tr("同年代の平均目安 {std} kcal", { "std": Math.round(r.stdBmr).toLocaleString() })} />
            <Stat label={tr("総消費カロリー（TDEE）")} value={`${Math.round(r.tdee).toLocaleString()} kcal`} sub={tr("活動量の倍率 {act} 倍", { "act": actEff })} />
            <Stat label={tr("目標の摂取カロリー")} value={`${r.goal.toLocaleString()} kcal`} sub={extra.goalAdj === 0 ? tr("維持が目標です") : tr("週あたり約 {weekly} kg の変化ペース", { "weekly": r.weekly })} />
            <Stat label="BMI" value={r.bmi.toFixed(1)} sub={tr("推奨水分量 約 {water} ml／日", { "water": r.water.toLocaleString() })} />
          </div>
          <Section title={tr("栄養バランス（PFC）の目安")}>
            <div className="flex flex-wrap items-center gap-2">
              <select className={SEL} value={extra.macro} onChange={(e) => setX({ macro: e.target.value as typeof extra.macro })}>
                <option value="balanced">{tr("バランス型")}</option><option value="highp">{tr("高タンパク型")}</option><option value="lowcarb">{tr("糖質控えめ型")}</option>
              </select>
              <span className="text-sm">{tr("タンパク質")} <b>{r.macro.p} g</b>／{tr("脂質")} <b>{r.macro.f} g</b>／{tr("炭水化物")} <b>{r.macro.c} g</b></span>
            </div>
            <div className="flex h-3 overflow-hidden rounded">
              <div className="bg-rose-400" style={{ width: `${extra.macro === "highp" || extra.macro === "lowcarb" ? 30 : 20}%` }} />
              <div className="bg-amber-400" style={{ width: `${extra.macro === "lowcarb" ? 45 : 25}%` }} />
              <div className="bg-sky-400 flex-1" />
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{tr("1食あたりの目安：約 {perMeal} kcal（3食均等のとき）", { "perMeal": r.perMeal.toLocaleString() })}</div>
          </Section>
          {r.days !== null && <p className="text-sm">{tr("目標体重 {targetW} kg までは、このペースで約 {days} 日の目安です。", { "targetW": extra.targetW, "days": r.days.toLocaleString() })}</p>}
          <div className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => setSnaps((p) => [{ date: localKey(), bmr: Math.round(r.bmr), tdee: Math.round(r.tdee), goal: r.goal }, ...p].slice(0, 30))}>{tr("この結果を履歴に保存")}</button>
            <button className={BTN2} onClick={async () => setMsg(await copyText(summary) ? tr("コピーしました") : tr("コピーに失敗しました"))}>{tr("結果をコピー")}</button>
            {msg && <span className="self-center text-sm text-emerald-300">{msg}</span>}
          </div>
          {snaps.length > 0 && (
            <Section title={tr("計算の履歴")}>
              <div className="flex items-center justify-end text-xs">
                <button className="text-rose-600 dark:text-rose-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setSnaps([])}>{tr("すべて消す")}</button>
              </div>
              <div className="flex flex-col gap-0.5 text-sm">
                {snaps.slice(0, 10).map((s, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5">
                    <span>{s.date}</span><span>BMR {s.bmr.toLocaleString()}／TDEE {s.tdee.toLocaleString()}／{tr("目標")} {s.goal.toLocaleString()} kcal</span>
                    <button className="text-sky-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={async () => setMsg(await copyText(`${s.date} BMR ${s.bmr.toLocaleString()}／TDEE ${s.tdee.toLocaleString()}／${tr("目標")} ${s.goal.toLocaleString()} kcal`) ? tr("コピーしました") : tr("コピーに失敗しました"))}>{tr("結果をコピー")}</button>
                    <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setSnaps((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
                  </div>
                ))}
              </div>
            </Section>
          )}
        </>
      )}
      <p className="text-xs text-slate-500">{tr("※いずれも一般的な計算式による目安です。入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- 体脂肪率（米海軍式） ---------------- */
interface BfEntry { date: string; bf: number }
const BF_CATS: Record<string, { label: string; max: number }[]> = {
  m: [
    { label: "必須脂肪", max: 5 }, { label: "アスリート", max: 13 }, { label: "フィットネス", max: 17 }, { label: "標準", max: 24 }, { label: "高め", max: Infinity },
  ],
  f: [
    { label: "必須脂肪", max: 13 }, { label: "アスリート", max: 20 }, { label: "フィットネス", max: 24 }, { label: "標準", max: 31 }, { label: "高め", max: Infinity },
  ],
};
export function BodyFatApp() {
  const [form, setForm] = useLocal("webos.bodyfat.v1", { sex: "m" as "m" | "f", h: "170", neck: "38", waist: "85", hip: "95" });
  const [bx, setBx] = useLocal("webos.bodyfat.v2", { age: "49", w: "", recDate: "" });
  const { sex, h, neck, waist, hip } = form;
  const set = (patch: Partial<typeof form>) => setForm((p) => ({ ...p, ...patch }));
  const setB = (patch: Partial<typeof bx>) => setBx((p) => ({ ...p, ...patch }));
  const [history, setHistory] = useLocal<BfEntry[]>("webos.bodyfat.history", []);
  const [importMsg, setImportMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const importCsv = (f: File) => {
    f.text().then((text) => {
      const rows: BfEntry[] = [];
      for (const line of text.split(/\r?\n/).slice(1)) {
        const [d, v] = line.split(",");
        const bfv = parseFloat(v);
        if (/^\d{4}-\d{2}-\d{2}$/.test(d?.trim() ?? "") && Number.isFinite(bfv) && bfv > 0 && bfv < 100) rows.push({ date: d.trim(), bf: Math.round(bfv * 10) / 10 });
      }
      if (!rows.length) { setImportMsg(tr("読み込める行がありませんでした")); return; }
      setHistory((p) => { const map = new Map(p.map((e) => [e.date, e])); for (const r of rows) map.set(r.date, r); return [...map.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 90); });
      setImportMsg(tr("{count}件を読み込みました", { "count": rows.length }));
    }).catch(() => setImportMsg(tr("読み込みに失敗しました")));
  };
  const calc = useMemo(() => {
    const Hh = parseFloat(h) || 0, N = parseFloat(neck) || 0, W = parseFloat(waist) || 0, Hp = parseFloat(hip) || 0;
    if (!(Hh > 0) || !(N > 0) || !(W > 0)) return null;
    if (sex === "f" && !(Hp > 0)) return null;
    const arg = sex === "m" ? W - N : W + Hp - N;
    if (!(arg > 0)) return null;
    const v = sex === "m"
      ? 86.01 * Math.log10(arg) - 70.041 * Math.log10(Hh) + 30.3
      : 163.205 * Math.log10(arg) - 97.684 * Math.log10(Hh) - 78.387;
    if (!Number.isFinite(v)) return null;
    const Wt = parseFloat(bx.w) || 0, A = parseFloat(bx.age) || 0;
    const bmi = Wt > 0 ? Wt / Math.pow(Hh / 100, 2) : null;
    const deurenberg = bmi !== null && A > 0 ? 1.2 * bmi + 0.23 * A - 10.8 * (sex === "m" ? 1 : 0) - 5.4 : null;
    return {
      bf: v, bmi, deurenberg,
      fatKg: Wt > 0 ? Wt * v / 100 : null,
      leanKg: Wt > 0 ? Wt * (1 - v / 100) : null,
      whtr: W / Hh,
      cat: BF_CATS[sex].find((c) => v <= c.max) ?? BF_CATS[sex][BF_CATS[sex].length - 1],
    };
  }, [sex, h, neck, waist, hip, bx.w, bx.age]);
  const sortedHist = [...history].sort((a, b) => a.date.localeCompare(b.date));
  const avgHist = sortedHist.length ? sortedHist.reduce((s, e) => s + e.bf, 0) / sortedHist.length : null;
  const exportCsv = () => downloadText("bodyfat.csv", "date,bodyfat_percent\n" + sortedHist.map((e) => `${e.date},${e.bf}`).join("\n"));
  return (
    <div className={ROOT}>
      <AppHeader title={tr("体脂肪率計算（周囲径法）")} />
      <div className="grid max-w-xl grid-cols-2 gap-2 sm:grid-cols-4">
        <label className={LBL}>{tr("性別")}<select className={SEL} value={sex} onChange={(e) => set({ sex: e.target.value as "m" | "f" })}><option value="m">{tr("男性")}</option><option value="f">{tr("女性")}</option></select></label>
        <label className={LBL}>{tr("身長（cm）")}<input className={IN} type="number" value={h} onChange={(e) => set({ h: e.target.value })} /></label>
        <label className={LBL}>{tr("首周り（cm）")}<input className={IN} type="number" value={neck} onChange={(e) => set({ neck: e.target.value })} /></label>
        <label className={LBL}>{tr("腹囲（cm）")}<input className={IN} type="number" value={waist} onChange={(e) => set({ waist: e.target.value })} /></label>
        {sex === "f" && <label className={LBL}>{tr("ヒップ（cm）")}<input className={IN} type="number" value={hip} onChange={(e) => set({ hip: e.target.value })} /></label>}
        <label className={LBL}>{tr("体重（kg・任意）")}<input className={IN} type="number" value={bx.w} onChange={(e) => setB({ w: e.target.value })} /></label>
        <label className={LBL}>{tr("年齢（任意）")}<input className={IN} type="number" value={bx.age} onChange={(e) => setB({ age: e.target.value })} /></label>
      </div>
      {calc === null && <p className="text-sm text-amber-300">{tr("計算できません。身長・首周り・腹囲に正の数値を入れ、腹囲が首周りより大きいことを確認してください")}{sex === "f" ? tr("（女性はヒップも必要です）") : ""}。</p>}
      {calc && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label={tr("推定体脂肪率（周囲径法）")} value={`${calc.bf.toFixed(1)}%`} sub={tr(calc.cat.label)} />
            <Stat label={tr("別式の推定（BMI・年齢から）")} value={calc.deurenberg !== null ? `${calc.deurenberg.toFixed(1)}%` : "—"} sub={calc.deurenberg !== null ? tr("周囲径法との差 {diff}%", { "diff": Math.abs(calc.bf - calc.deurenberg).toFixed(1) }) : tr("体重と年齢を入れると表示されます")} />
            <Stat label={tr("脂肪量／除脂肪体重")} value={calc.fatKg !== null ? `${calc.fatKg.toFixed(1)} kg / ${calc.leanKg!.toFixed(1)} kg` : "—"} sub={tr("体重を入れると表示されます")} />
            <Stat label={tr("腹囲身長比")} value={calc.whtr.toFixed(2)} sub={tr("0.5未満が目安とされます")} />
          </div>
          <Section title={tr("分類の目安")}>
            <div className="flex flex-wrap gap-1">
              {BF_CATS[sex].map((c, i) => {
                const lo = i === 0 ? 0 : BF_CATS[sex][i - 1].max + 1;
                const active = calc.cat.label === c.label;
                return <span key={c.label} className={`rounded px-2 py-1 text-xs ${active ? "bg-sky-600 font-bold" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"}`}>{tr(c.label)} {c.max === Infinity ? `${lo}%〜` : `${lo}〜${c.max}%`}</span>;
              })}
            </div>
          </Section>
          <div className="flex flex-wrap items-end gap-2">
            <label className={LBL}>{tr("記録日")}<input className={IN} type="date" value={bx.recDate} onChange={(e) => setB({ recDate: e.target.value })} /></label>
            <button className={BTN} onClick={() => setHistory((p) => [{ date: bx.recDate || localKey(), bf: Math.round(calc.bf * 10) / 10 }, ...p].slice(0, 90))}>{tr("この結果を記録")}</button>
            {history.length > 0 && <button className={BTN2} onClick={exportCsv}>{tr("CSVで書き出す")}</button>}
            <button className={BTN2} onClick={() => fileRef.current?.click()}>{tr("CSVを読み込む")}</button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv(f); e.target.value = ""; }} />
            {importMsg && <span className="self-center text-sm text-emerald-300">{importMsg}</span>}
          </div>
        </>
      )}
      {sortedHist.length > 1 && (() => {
        const vals = sortedHist.map((e) => e.bf);
        const mn = Math.min(...vals), mx = Math.max(...vals);
        return (
          <Section title={tr("履歴グラフ")}>
            <svg viewBox="0 0 300 90" className="w-full max-w-md rounded bg-slate-100 dark:bg-slate-900">
              <polyline fill="none" stroke="#38bdf8" strokeWidth="2" points={sortedHist.map((e, i) => `${(i / (sortedHist.length - 1)) * 280 + 10},${80 - ((e.bf - mn) / Math.max(0.5, mx - mn)) * 60}`).join(" ")} />
              {sortedHist.map((e, i) => <circle key={i} cx={(i / (sortedHist.length - 1)) * 280 + 10} cy={80 - ((e.bf - mn) / Math.max(0.5, mx - mn)) * 60} r="2.5" fill="#7dd3fc" />)}
            </svg>
          </Section>
        );
      })()}
      {history.length > 0 && (
        <Section title={tr("記録（新しい順）")}>
          <div className="flex flex-col gap-0.5 text-sm">
            {history.slice(0, 10).map((e, i) => (
              <div key={i} className="flex items-center justify-between rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5">
                <span>{e.date}</span><span>{e.bf.toFixed(1)}%</span>
                <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setHistory((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr("平均 {avg}%／最新と前回の差 {diff}%", { "avg": avgHist !== null ? avgHist.toFixed(1) : "—", "diff": history.length > 1 ? (history[0].bf - history[1].bf).toFixed(1) : "0.0" })}</span>
            <button className="text-rose-600 dark:text-rose-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setHistory([])}>{tr("すべて消す")}</button>
          </div>
        </Section>
      )}
      <details className="rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3 text-sm text-slate-600 dark:text-slate-300">
        <summary className="cursor-pointer text-xs font-semibold text-slate-600 dark:text-slate-300">{tr("測り方のガイド")}</summary>
        <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{tr("首周りは喉の下、腹囲はおへその高さで、息を吐いた状態で測ります。ヒップは一番太い部分です。同じ条件で測ると変化を比べやすくなります。")}</p>
      </details>
      <p className="text-xs text-slate-500">{tr("※周囲径やBMIからの推定値です。体組成計の実測とは差があります。")}</p>
    </div>
  );
}

/* ---------------- ランペース ---------------- */
interface PaceSnap { date: string; text: string }
const RACE_DISTS = [5, 10, 21.0975, 42.195, 50, 100];
export function PaceApp() {
  const [form, setForm] = useLocal("webos.pace.v1", { dist: "10", time: "50:00" });
  const [x, setX] = useLocal("webos.pace.v2", { mode: "pace" as "pace" | "predict" | "target", unit: "km" as "km" | "mi", weight: "65", age: "49", splitStep: 1, neg: 0, hms: { h: "0", m: "50", s: "0" }, useHms: false });
  const [snaps, setSnaps] = useLocal<PaceSnap[]>("webos.pace.snaps", []);
  const [msg, setMsg] = useState("");
  const { dist, time } = form;
  const set = (patch: Partial<typeof form>) => setForm((p) => ({ ...p, ...patch }));
  const setX2 = (patch: Partial<typeof x>) => setX((p) => ({ ...p, ...patch }));
  const parseTime = (s: string) => {
    const parts = s.split(":").map((v) => parseFloat(v) || 0);
    return parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 60;
  };
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const fmtH = (s: number) => s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}` : fmt(s);
  const timeStr = x.useHms ? `${parseInt(x.hms.h) || 0}:${String(parseInt(x.hms.m) || 0).padStart(2, "0")}:${String(parseInt(x.hms.s) || 0).padStart(2, "0")}` : time;
  const sec = parseTime(timeStr);
  const dKm = x.unit === "mi" ? (parseFloat(dist) || 0) * 1.60934 : (parseFloat(dist) || 0);
  const r = useMemo(() => {
    if (!(dKm > 0) || !(sec > 0)) return null;
    const paceSec = sec / dKm;
    const splits: { label: string; t: string }[] = [];
    const step = x.splitStep;
    for (let km = step; km < dKm; km += step) splits.push({ label: `${Math.round(km * 10) / 10}km`, t: fmtH(paceSec * km * (1 - (x.neg / 100) * (km / dKm - 0.5) * 2)) });
    splits.push({ label: "", t: fmtH(sec) });
    const wt = parseFloat(x.weight) || 0;
    const ageN = parseFloat(x.age) || 0;
    const maxHr = ageN > 0 ? 220 - ageN : null;
    return {
      pace: fmt(paceSec), paceMi: fmt(paceSec * 1.60934), speed: (dKm / (sec / 3600)).toFixed(1),
      splits, kcal: wt > 0 ? Math.round(wt * dKm * 1.05) : null, maxHr,
      predict: RACE_DISTS.map((rd) => ({ d: rd, t: fmtH(sec * Math.pow(rd / dKm, 1.06)) })),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dKm, sec, x.splitStep, x.neg, x.weight, x.age]);
  const distLabel = (d: number) => d === 21.0975 ? tr("ハーフ") : d === 42.195 ? tr("フル") : `${d}km`;
  const splitText = r ? r.splits.map((s) => `${s.label} ${s.t}`).join(" / ") : "";
  return (
    <div className={ROOT}>
      <AppHeader title={tr("ランニングペース計算")} />
      <div className="flex flex-wrap gap-1">
        <Tabs value={x.mode} onChange={(v) => setX2({ mode: v as typeof x.mode })} items={([["pace", tr("ペース計算")], ["predict", tr("タイム予測")], ["target", tr("目標ペース")]] as const).map(([m, label]) => ({ value: m, label }))} />
        <span className="ml-2 flex overflow-hidden rounded ring-1 ring-slate-600">
          {(["km", "mi"] as const).map((u) => (
            <button key={u} className={`px-2.5 py-1.5 text-sm ${x.unit === u ? "bg-sky-600 text-white" : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"} transition active:scale-[0.98]`} onClick={() => setX2({ unit: u })}>{u === "km" ? "km" : tr("マイル")}</button>
          ))}
        </span>
      </div>
      <div className="grid max-w-xl grid-cols-2 gap-2">
        <label className={LBL}>{x.mode === "target" ? tr("レースの距離") : tr("距離")}（{x.unit === "km" ? "km" : tr("マイル")}）<input className={IN} type="number" value={dist} onChange={(e) => set({ dist: e.target.value })} /></label>
        {!x.useHms && <label className={LBL}>{x.mode === "target" ? tr("目標タイム（分:秒 or 時:分:秒）") : tr("タイム（分:秒 or 時:分:秒）")}<input className={IN} value={time} onChange={(e) => set({ time: e.target.value })} /></label>}
        <label className={LBL}>{tr("体重（kg・任意）")}<input className={IN} type="number" value={x.weight} onChange={(e) => setX2({ weight: e.target.value })} /></label>
        <label className={LBL}>{tr("年齢（任意）")}<input className={IN} type="number" value={x.age} onChange={(e) => setX2({ age: e.target.value })} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {[["5", "5km"], ["10", "10km"], ["21.0975", tr("ハーフ")], ["42.195", tr("フル")]].map(([v, label]) => (
          <button key={v} className={BTN2} onClick={() => set({ dist: x.unit === "mi" ? String(Math.round(parseFloat(v) / 1.60934 * 100) / 100) : v })}>{label}</button>
        ))}
        <label className="ml-2 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          <Switch checked={x.useHms} onChange={(v) => setX2({ useHms: v })} label={tr("時・分・秒で入力")} />{tr("時・分・秒で入力")}
        </label>
        {x.useHms && (
          <span className="flex items-center gap-1">
            <input className={`${IN} w-16`} type="number" value={x.hms.h} onChange={(e) => setX2({ hms: { ...x.hms, h: e.target.value } })} />{tr("時間")}
            <input className={`${IN} w-16`} type="number" value={x.hms.m} onChange={(e) => setX2({ hms: { ...x.hms, m: e.target.value } })} />{tr("分")}
            <input className={`${IN} w-16`} type="number" value={x.hms.s} onChange={(e) => setX2({ hms: { ...x.hms, s: e.target.value } })} />{tr("秒")}
          </span>
        )}
      </div>
      {!r && <p className="text-sm text-amber-300">{tr("距離（正の数値）とタイム（例：50:00）を入力してください。")}</p>}
      {r && x.mode !== "predict" && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label={x.mode === "target" ? tr("必要なペース") : tr("ペース")} value={`${r.pace} /km`} sub={`${r.paceMi} /${tr("マイル")}`} />
            <Stat label={tr("平均速度")} value={`${r.speed} km/h`} />
            <Stat label={tr("消費カロリーの目安")} value={r.kcal !== null ? `${r.kcal} kcal` : "—"} sub={tr("体重を入れると表示されます")} />
            <Stat label={tr("最大心拍数の目安")} value={r.maxHr !== null ? `${r.maxHr} bpm` : "—"} sub={r.maxHr !== null ? tr("ゾーン3（有酸素）は約 {z} bpm", { "z": Math.round(r.maxHr * 0.7) }) : tr("年齢を入れると表示されます")} />
          </div>
          <Section title={tr("通過タイム（スプリット）")}>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{tr("間隔")}</span>
              <Tabs value={String(x.splitStep)} onChange={(v) => setX2({ splitStep: Number(v) })} items={[1, 5].map((s) => ({ value: String(s), label: `${s}km` }))} />
              <span className="ml-2">{tr("後半の上げ幅")}</span>
              <Tabs value={String(x.neg)} onChange={(v) => setX2({ neg: Number(v) })} items={[0, 1, 2].map((n) => ({ value: String(n), label: n === 0 ? tr("均等") : `-${n}%` }))} />
            </div>
            <div className="flex flex-wrap gap-1">
              {r.splits.map((s) => (
                <span key={s.label || "goal"} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 font-mono text-xs">{s.label === "" ? tr("ゴール") : s.label} {s.t}</span>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button className={BTN2} onClick={async () => setMsg(await copyText(splitText) ? tr("コピーしました") : tr("コピーに失敗しました"))}>{tr("スプリットをコピー")}</button>
              <button className={BTN2} onClick={() => setSnaps((p) => [{ date: localKey(), text: `${distLabel(dKm)} ${fmtH(sec)}（${r.pace}/km）` }, ...p].slice(0, 20))}>{tr("この結果を履歴に保存")}</button>
              {msg && <span className="self-center text-sm text-emerald-300">{msg}</span>}
            </div>
          </Section>
        </>
      )}
      {r && x.mode === "predict" && (
        <Section title={tr("この記録からの予測タイム（リーゲル式）")}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {r.predict.map((p) => (
              <div key={p.d} className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{distLabel(p.d)}</div>
                <div className="font-mono text-lg font-bold">{p.t}</div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={async () => setMsg(await copyText(r.predict.map((p) => `${distLabel(p.d)} ${p.t}`).join(" / ")) ? tr("コピーしました") : tr("コピーに失敗しました"))}>{tr("予測タイムをコピー")}</button>
            {msg && <span className="self-center text-sm text-emerald-300">{msg}</span>}
          </div>
          <p className="text-xs text-slate-500">{tr("※走力換算の目安です。距離が離れるほど誤差が大きくなります。")}</p>
        </Section>
      )}
      {snaps.length > 0 && (
        <Section title={tr("保存した結果")}>
          <div className="flex flex-col gap-0.5 text-sm">
            {snaps.slice(0, 8).map((s, i) => (
              <div key={i} className="flex items-center justify-between rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5">
                <span>{s.date}</span><span>{s.text}</span>
                <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setSnaps((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
        </Section>
      )}
      <p className="text-xs text-slate-500">{tr("入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- 体重記録 ---------------- */
interface WEntry { date: string; kg: number; memo?: string }
export function WeightLogApp() {
  const [log, setLog] = useLocal<WEntry[]>("webos.weightlog", []);
  const [target, setTarget] = useLocal("webos.weightlog.target", 0);
  const [heightCm, setHeightCm] = useLocal("webos.weightlog.height", 0);
  const [kg, setKg] = useState("");
  const [date, setDate] = useState(localKey());
  const [memo, setMemo] = useState("");
  const [err, setErr] = useState("");
  const [range, setRange] = useState<0 | 30 | 90>(0);
  const [editDate, setEditDate] = useState<string | null>(null);
  const [importMsg, setImportMsg] = useState("");
  const [copyMsg, setCopyMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const sorted = [...log].sort((a, b) => a.date.localeCompare(b.date));
  const bmiOf = (v: number) => heightCm > 0 ? v / Math.pow(heightCm / 100, 2) : null;
  const add = () => {
    const v = parseFloat(kg);
    if (!Number.isFinite(v) || v <= 0 || v > 500) { setErr(tr("体重は 0〜500kg の数値で入力してください")); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { setErr(tr("日付を選んでください")); return; }
    setErr("");
    setLog((p) => [...p.filter((e) => e.date !== date), { date, kg: v, ...(memo.trim() ? { memo: memo.trim() } : {}) }].sort((a, b) => a.date.localeCompare(b.date)));
    setKg(""); setMemo(""); setEditDate(null);
  };
  const shown = range === 0 ? sorted : sorted.filter((e) => e.date >= localKey(new Date(Date.now() - (range - 1) * 86400000)));
  const min = Math.min(...shown.map((e) => e.kg), Infinity);
  const max = Math.max(...shown.map((e) => e.kg), -Infinity);
  const ma7 = (idx: number) => {
    const from = Math.max(0, idx - 6);
    const slice = sorted.slice(from, idx + 1);
    return slice.reduce((s, e) => s + e.kg, 0) / slice.length;
  };
  const latest = sorted[sorted.length - 1];
  const streak = (() => {
    if (!sorted.length) return 0;
    const dates = new Set(sorted.map((e) => e.date));
    let n = 0; const d = new Date();
    if (!dates.has(localKey(d))) d.setDate(d.getDate() - 1);
    while (dates.has(localKey(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  })();
  const months = useMemo(() => {
    const map = new Map<string, WEntry[]>();
    for (const e of sorted) { const k = e.date.slice(0, 7); if (!map.has(k)) map.set(k, []); map.get(k)!.push(e); }
    return [...map.entries()].slice(-6).reverse().map(([k, es]) => ({ k, avg: es.reduce((s, e) => s + e.kg, 0) / es.length, change: es[es.length - 1].kg - es[0].kg, n: es.length }));
  }, [sorted]);
  const exportCsv = () => downloadText("weightlog.csv", "date,kg,memo\n" + sorted.map((e) => `${e.date},${e.kg},${(e.memo ?? "").replace(/,/g, " ")}`).join("\n"));
  const importCsv = (f: File) => {
    f.text().then((text) => {
      const rows: WEntry[] = [];
      for (const line of text.split(/\r?\n/).slice(1)) {
        const [d, v, ...rest] = line.split(",");
        const kgv = parseFloat(v);
        if (/^\d{4}-\d{2}-\d{2}$/.test(d?.trim() ?? "") && Number.isFinite(kgv) && kgv > 0 && kgv <= 500) rows.push({ date: d.trim(), kg: kgv, ...(rest.join(",").trim() ? { memo: rest.join(",").trim() } : {}) });
      }
      if (!rows.length) { setImportMsg(tr("読み込める行がありませんでした")); return; }
      setLog((p) => { const map = new Map(p.map((e) => [e.date, e])); for (const r of rows) map.set(r.date, r); return [...map.values()].sort((a, b) => a.date.localeCompare(b.date)); });
      setImportMsg(tr("{count}件を読み込みました", { "count": rows.length }));
    }).catch(() => setImportMsg(tr("読み込みに失敗しました")));
  };
  const d = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v * 10) / 10} kg`;
  return (
    <div className={ROOT}>
      <AppHeader title={tr("体重記録")} />
      {latest && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label={tr("最新")} value={`${latest.kg} kg`} sub={latest.date} />
          <Stat label={tr("7日移動平均")} value={`${Math.round(ma7(sorted.length - 1) * 10) / 10} kg`} />
          <Stat label={tr("目標まで")} value={target > 0 ? `${Math.round(Math.abs(latest.kg - target) * 10) / 10} kg` : "—"} sub={target > 0 ? tr("目標 {target} kg", { "target": target }) : tr("目標を設定すると表示されます")} />
          <Stat label={tr("連続記録")} value={tr("{days} 日", { "days": streak })} sub={tr("記録は {count} 件", { "count": sorted.length })} />
        </div>
      )}
      {target > 0 && latest && (
        <div>
          <div className="mb-1 flex justify-between text-xs text-slate-500 dark:text-slate-400"><span>{tr("目標への進み具合")}</span><span>{sorted[0].date} {sorted[0].kg}kg → {latest.kg}kg ／ {tr("目標")} {target}kg</span></div>
          <div className="h-3 overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
            <div className="h-full bg-emerald-500" style={{ width: `${Math.max(0, Math.min(100, sorted[0].kg === target ? 100 : (sorted[0].kg - latest.kg) / (sorted[0].kg - target) * 100))}%` }} />
          </div>
        </div>
      )}
      <Section title={editDate ? tr("記録を編集") : tr("記録する")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("日付")}<input className={IN} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className={LBL}>{tr("体重（kg）")}<input className={IN} type="number" step="0.1" value={kg} onChange={(e) => setKg(e.target.value)} /></label>
          <label className={LBL}>{tr("メモ（任意）")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} /></label>
          <button className={BTN} onClick={add}>{editDate ? tr("上書き保存") : tr("記録")}</button>
          {editDate && <button className={BTN2} onClick={() => { setEditDate(null); setKg(""); setMemo(""); }}>{tr("キャンセル")}</button>}
        </div>
        {err && <p className="text-sm text-rose-600 dark:text-rose-300">{err}</p>}
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("目標体重（kg）")}<input className={IN} type="number" step="0.1" value={target || ""} placeholder="65" onChange={(e) => setTarget(parseFloat(e.target.value) || 0)} /></label>
          <label className={LBL}>{tr("身長（cm・BMI用）")}<input className={IN} type="number" value={heightCm || ""} placeholder="170" onChange={(e) => setHeightCm(parseFloat(e.target.value) || 0)} /></label>
        </div>
      </Section>
      {sorted.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{tr("まだ記録がありません。今日の体重を入力して「記録」を押してください。")}</p>}
      {shown.length > 1 && (
        <Section title={tr("グラフ")}>
          <div className="flex gap-1">
            <Tabs value={String(range)} onChange={(v) => setRange(Number(v) as 0 | 30 | 90)} items={([["0", tr("全期間")], ["30", tr("30日")], ["90", tr("90日")]] as const).map(([v, label]) => ({ value: v, label }))} />
          </div>
          <svg viewBox="0 0 300 90" className="w-full max-w-md rounded bg-slate-100 dark:bg-slate-900">
            <polyline fill="none" stroke="#38bdf8" strokeWidth="2" points={shown.map((e, i) => `${(i / (shown.length - 1)) * 280 + 10},${80 - ((e.kg - min) / Math.max(0.1, max - min)) * 60}`).join(" ")} />
            <polyline fill="none" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="4 3" points={shown.map((e) => { const gi = sorted.indexOf(e); return `${(shown.indexOf(e) / (shown.length - 1)) * 280 + 10},${80 - ((ma7(gi) - min) / Math.max(0.1, max - min)) * 60}`; }).join(" ")} />
            {shown.map((e, i) => <circle key={e.date} cx={(i / (shown.length - 1)) * 280 + 10} cy={80 - ((e.kg - min) / Math.max(0.1, max - min)) * 60} r="2.5" fill="#7dd3fc" />)}
          </svg>
          <div className="text-xs text-slate-500">{tr("青：体重／黄（破線）：7日移動平均")}{sorted.length > 0 ? `　${tr("最軽")} ${min} kg／${tr("最重")} ${max} kg` : ""}</div>
        </Section>
      )}
      {sorted.length > 0 && (
        <Section title={tr("記録一覧")}>
          <div className="flex flex-col gap-0.5 text-sm">
            {[...sorted].reverse().slice(0, 14).map((e) => {
              const b = bmiOf(e.kg);
              return (
                <div key={e.date} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5">
                  <span className="text-slate-500 dark:text-slate-400">{e.date}</span><span>{e.kg} kg</span>
                  {b !== null && <span className="text-xs text-slate-500">BMI {b.toFixed(1)}</span>}
                  {e.memo && <span className="min-w-0 flex-1 truncate text-xs text-slate-500 dark:text-slate-400">{e.memo}</span>}
                  <button className="ml-auto text-sky-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => { setEditDate(e.date); setDate(e.date); setKg(String(e.kg)); setMemo(e.memo ?? ""); }}>{tr("編集")}</button>
                  <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setLog((p) => p.filter((x) => x.date !== e.date))}><LucideGlyph name="x" size={13} /></button>
                </div>
              );
            })}
          </div>
          {sorted.length > 1 && <div className="text-sm">{tr("前回から")}{d(latest.kg - sorted[sorted.length - 2].kg)}{tr("／記録開始から")}{d(latest.kg - sorted[0].kg)}</div>}
          <div className="flex flex-wrap gap-2">
            {latest && <button className={BTN2} onClick={async () => setCopyMsg(await copyText(`${latest.date} ${latest.kg} kg／${tr("7日移動平均")} ${Math.round(ma7(sorted.length - 1) * 10) / 10} kg${target > 0 ? `／${tr("目標まで")} ${Math.round(Math.abs(latest.kg - target) * 10) / 10} kg（${tr("目標 {target} kg", { "target": target })}）` : ""}／${tr("記録は {count} 件", { "count": sorted.length })}`) ? tr("コピーしました") : tr("コピーに失敗しました"))}>{tr("結果をコピー")}</button>}
            {copyMsg && <span className="self-center text-sm text-emerald-300">{copyMsg}</span>}
            <button className={BTN2} onClick={exportCsv}>{tr("CSVで書き出す")}</button>
            <button className={BTN2} onClick={() => fileRef.current?.click()}>{tr("CSVを読み込む")}</button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv(f); e.target.value = ""; }} />
            {importMsg && <span className="self-center text-sm text-emerald-300">{importMsg}</span>}
          </div>
        </Section>
      )}
      {months.length > 0 && (
        <Section title={tr("月別サマリー")}>
          <div className="flex flex-col gap-0.5 text-sm">
            {months.map((m) => (
              <div key={m.k} className="flex justify-between rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5">
                <span>{m.k.replace("-", "/")}</span>
                <span>{tr("平均")} {Math.round(m.avg * 10) / 10} kg（{d(m.change)}／{m.n}{tr("件）")}</span>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

/* ---------------- 血圧記録 ---------------- */
interface BpEntry { date: string; sys: number; dia: number; pulse?: number; slot?: string; memo?: string; ts?: string }
export function BpLogApp() {
  const [log, setLog] = useLocal<BpEntry[]>("webos.bplog", []);
  const [sys, setSys] = useState("");
  const [dia, setDia] = useState("");
  const [pulse, setPulse] = useState("");
  const [slot, setSlot] = useState<"am" | "pm">("am");
  const [memo, setMemo] = useState("");
  const [err, setErr] = useState("");
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [filter, setFilter] = useState<"all" | "am" | "pm">("all");
  const [importMsg, setImportMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const add = () => {
    const s = parseInt(sys), d2 = parseInt(dia), pu = parseInt(pulse);
    if (!Number.isFinite(s) || !Number.isFinite(d2) || s <= 0 || d2 <= 0 || s > 300 || d2 > 200) { setErr(tr("最高・最低の両方に妥当な数値を入力してください")); return; }
    setErr("");
    const entry: BpEntry = {
      date: new Date().toLocaleString("ja-JP", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }),
      sys: s, dia: d2, slot, ts: new Date().toISOString(),
      ...(Number.isFinite(pu) && pu > 0 ? { pulse: pu } : {}),
      ...(memo.trim() ? { memo: memo.trim() } : {}),
    };
    if (editIdx !== null) {
      setLog((p) => p.map((e, i) => i === editIdx ? { ...entry, date: e.date, ts: e.ts } : e));
      setEditIdx(null);
    } else {
      setLog((p) => [entry, ...p]);
    }
    setSys(""); setDia(""); setPulse(""); setMemo("");
  };
  const judge = (s: number, d2: number) => s < 120 && d2 < 80 ? [tr("正常血圧"), "text-emerald-300"] : s < 130 && d2 < 85 ? [tr("正常高値"), "text-lime-300"] : s < 140 && d2 < 90 ? [tr("高値血圧"), "text-amber-300"] : [tr("高血圧（要相談）"), "text-rose-600 dark:text-rose-300"] as const;
  const avgOf = (es: BpEntry[]) => es.length ? { s: Math.round(es.reduce((a, e) => a + e.sys, 0) / es.length), d: Math.round(es.reduce((a, e) => a + e.dia, 0) / es.length) } : null;
  const avg = avgOf(log);
  const avgAm = avgOf(log.filter((e) => e.slot === "am"));
  const avgPm = avgOf(log.filter((e) => e.slot === "pm"));
  const avgRecent = avgOf(log.slice(0, 7));
  const avgPrev = avgOf(log.slice(7, 14));
  const maxE = log.length ? log.reduce((a, e) => e.sys > a.sys ? e : a) : null;
  const minE = log.length ? log.reduce((a, e) => e.sys < a.sys ? e : a) : null;
  const shown = log.map((e, i) => ({ e, i })).filter(({ e }) => filter === "all" || e.slot === filter);
  const charted = [...log].reverse().slice(-30);
  const exportCsv = () => downloadText("bplog.csv", "date,sys,dia,pulse,slot,memo\n" + [...log].reverse().map((e) => `${e.ts ?? e.date},${e.sys},${e.dia},${e.pulse ?? ""},${e.slot ?? ""},${(e.memo ?? "").replace(/,/g, " ")}`).join("\n"));
  const importCsv = (f: File) => {
    f.text().then((text) => {
      const rows: BpEntry[] = [];
      for (const line of text.split(/\r?\n/).slice(1)) {
        const [dRaw, sRaw, diaRaw, puRaw, slotRaw, ...rest] = line.split(",");
        const s = parseInt(sRaw), d2 = parseInt(diaRaw), pu = parseInt(puRaw);
        if (!Number.isFinite(s) || !Number.isFinite(d2) || s <= 0 || d2 <= 0 || s > 300 || d2 > 200) continue;
        const raw = (dRaw ?? "").trim();
        const parsed = raw ? new Date(raw) : null;
        const hasTs = !!parsed && Number.isFinite(parsed.getTime()) && raw.includes("T");
        const slotV = (slotRaw ?? "").trim();
        rows.push({
          date: hasTs ? parsed!.toLocaleString("ja-JP", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : (raw || new Date().toLocaleString("ja-JP", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })),
          sys: s, dia: d2,
          ...(slotV === "am" || slotV === "pm" ? { slot: slotV } : {}),
          ...(hasTs ? { ts: parsed!.toISOString() } : {}),
          ...(Number.isFinite(pu) && pu > 0 ? { pulse: pu } : {}),
          ...(rest.join(",").trim() ? { memo: rest.join(",").trim() } : {}),
        });
      }
      if (!rows.length) { setImportMsg(tr("読み込める行がありませんでした")); return; }
      // 書き出しは古い順、記録は新しい順なので、読み込んだ行は逆順にして先頭へ足す
      setLog((p) => [...[...rows].reverse(), ...p]);
      setImportMsg(tr("{count}件を読み込みました", { "count": rows.length }));
    }).catch(() => setImportMsg(tr("読み込みに失敗しました")));
  };
  return (
    <div className={ROOT}>
      <AppHeader title={tr("血圧記録")} />
      {avg && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label={tr("全体の平均")} value={`${avg.s} / ${avg.d}`} sub={`mmHg（${log.length}${tr("件）")}`} />
          <Stat label={tr("朝の平均")} value={avgAm ? `${avgAm.s} / ${avgAm.d}` : "—"} sub={tr("夜の平均")} />
          <Stat label={tr("夜の平均")} value={avgPm ? `${avgPm.s} / ${avgPm.d}` : "—"} />
          <Stat label={tr("最高／最低（収縮期）")} value={maxE && minE ? `${maxE.sys} / ${minE.sys}` : "—"} sub={tr("直近7件の平均 {s} / {d}", { "s": avgRecent?.s ?? "—", "d": avgRecent?.d ?? "—" })} />
        </div>
      )}
      <Section title={editIdx !== null ? tr("記録を編集") : tr("記録する")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("最高（収縮期）")}<input className={IN} type="number" value={sys} onChange={(e) => setSys(e.target.value)} placeholder="120" /></label>
          <label className={LBL}>{tr("最低（拡張期）")}<input className={IN} type="number" value={dia} onChange={(e) => setDia(e.target.value)} placeholder="80" /></label>
          <label className={LBL}>{tr("脈拍（任意）")}<input className={IN} type="number" value={pulse} onChange={(e) => setPulse(e.target.value)} placeholder="70" /></label>
          <span className="flex overflow-hidden rounded ring-1 ring-slate-600">
            {([["am", tr("朝")], ["pm", tr("夜")]] as const).map(([v, label]) => (
              <button key={v} className={`px-3 py-1.5 text-sm ${slot === v ? "bg-sky-600" : "bg-slate-700"} transition active:scale-[0.98]`} onClick={() => setSlot(v)}>{label}</button>
            ))}
          </span>
          <label className={LBL}>{tr("メモ（任意）")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} /></label>
          <button className={BTN} onClick={add}>{editIdx !== null ? tr("上書き保存") : tr("記録")}</button>
          {editIdx !== null && <button className={BTN2} onClick={() => setEditIdx(null)}>{tr("キャンセル")}</button>}
        </div>
        {err && <p className="text-sm text-rose-600 dark:text-rose-300">{err}</p>}
        {parseInt(sys) >= 180 || parseInt(dia) >= 110 ? <p className="text-sm text-amber-300">{tr("入力値がかなり高めです。体調が気になる場合は、医療機関への相談をおすすめします。")}</p> : null}
      </Section>
      {log.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{tr("まだ記録がありません。")}</p>}
      {charted.length > 1 && (() => {
        const vals = charted.flatMap((e) => [e.sys, e.dia]);
        const mn = Math.min(...vals) - 5, mx = Math.max(...vals) + 5;
        const px = (i: number) => (i / (charted.length - 1)) * 280 + 10;
        const py = (v: number) => 80 - ((v - mn) / (mx - mn)) * 60;
        return (
          <Section title={tr("グラフ（新しい記録が右）")}>
            <svg viewBox="0 0 300 90" className="w-full max-w-md rounded bg-slate-100 dark:bg-slate-900">
              <polyline fill="none" stroke="#fb7185" strokeWidth="2" points={charted.map((e, i) => `${px(i)},${py(e.sys)}`).join(" ")} />
              <polyline fill="none" stroke="#38bdf8" strokeWidth="2" points={charted.map((e, i) => `${px(i)},${py(e.dia)}`).join(" ")} />
            </svg>
            <div className="text-xs text-slate-500">{tr("赤：最高（収縮期）／青：最低（拡張期）")}</div>
          </Section>
        );
      })()}
      {log.length > 0 && (
        <Section title={tr("記録一覧")}>
          <div className="flex flex-wrap items-center gap-1">
            <Tabs value={filter} onChange={(v) => setFilter(v as typeof filter)} items={([["all", tr("すべて")], ["am", tr("朝")], ["pm", tr("夜")]] as const).map(([v, label]) => ({ value: v, label }))} />
            <button className={`${BTN2} ml-auto`} onClick={exportCsv}>{tr("CSVで書き出す")}</button>
            <button className={BTN2} onClick={() => fileRef.current?.click()}>{tr("CSVを読み込む")}</button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv(f); e.target.value = ""; }} />
            {importMsg && <span className="self-center text-sm text-emerald-300">{importMsg}</span>}
          </div>
          {avgPrev && avgRecent && <div className="text-xs text-slate-500 dark:text-slate-400">{tr("直近7件 {rs} / {rd} mmHg／その前7件 {ps} / {pd} mmHg", { "rs": avgRecent.s, "rd": avgRecent.d, "ps": avgPrev.s, "pd": avgPrev.d })}</div>}
          <div className="flex flex-col gap-1">
            {shown.slice(0, 20).map(({ e, i }) => { const [label, cls] = judge(e.sys, e.dia); return (
              <div key={i} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm">
                <span className="text-slate-500 dark:text-slate-400">{e.date}</span>
                {e.slot && <span className="rounded bg-slate-700 px-1.5 py-0.5 text-[10px]">{e.slot === "am" ? tr("朝") : tr("夜")}</span>}
                <span className="font-mono">{e.sys} / {e.dia}</span>
                {e.pulse !== undefined && <span className="text-xs text-slate-500 dark:text-slate-400">{tr("脈拍")} {e.pulse}</span>}
                <span className={cls}>{label}</span>
                {e.memo && <span className="min-w-0 truncate text-xs text-slate-500">{e.memo}</span>}
                <button className="ml-auto text-sky-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => { setEditIdx(i); setSys(String(e.sys)); setDia(String(e.dia)); setPulse(e.pulse ? String(e.pulse) : ""); setSlot(e.slot === "pm" ? "pm" : "am"); setMemo(e.memo ?? ""); }}>{tr("編集")}</button>
                <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setLog((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
              </div>); })}
          </div>
        </Section>
      )}
      <p className="text-xs text-slate-500">{tr("※判定は家庭血圧の目安です。気になる場合は医師に相談してください。")}</p>
    </div>
  );
}

/* ---------------- 水分補給 ---------------- */
export function WaterLogApp() {
  const today = localKey();
  const [data, setData] = useLocal<Record<string, number>>("webos.waterlog", {});
  const [goal, setGoal] = useLocal("webos.watergoal", 2000);
  const [cup, setCup] = useLocal("webos.waterlog.cup", 200);
  const [lastAdd, setLastAdd] = useLocal<{ date: string; ml: number }>("webos.waterlog.lastadd", { date: "", ml: 0 });
  const [custom, setCustom] = useState("");
  const [msg, setMsg] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [reminderMin, setReminderMin] = useLocal("webos.waterlog.reminder", 0);
  const [editDay, setEditDay] = useState<string | null>(null);
  const [editVal, setEditVal] = useState("");
  const safeGoal = Number.isFinite(goal) && goal > 0 ? goal : 2000;
  const ml = data[today] ?? 0;
  const addMl = (v: number) => { setData((p) => ({ ...p, [today]: Math.max(0, (p[today] ?? 0) + v) })); if (v > 0) setLastAdd({ date: today, ml: v }); };
  useEffect(() => {
    if (!reminderMin || reminderMin <= 0) return;
    const t = window.setInterval(() => beep(1320, 0.15), reminderMin * 60000);
    return () => clearInterval(t);
  }, [reminderMin]);
  const days30: { key: string; label: string; ml: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const dt = new Date(); dt.setDate(dt.getDate() - i);
    const key = localKey(dt);
    days30.push({ key, label: `${dt.getMonth() + 1}/${dt.getDate()}`, ml: data[key] ?? 0 });
  }
  const monthTotal = days30.reduce((s, x) => s + x.ml, 0);
  const achievedDays = days30.filter((x) => x.ml >= safeGoal).length;
  const streak = (() => { let n = 0; for (let i = days30.length - 1; i >= 0; i--) { if (days30[i].ml >= safeGoal) n++; else if (i === days30.length - 1) continue; else break; } return n; })();
  const week = days30.slice(-7);
  const weekAchieved = week.filter((x) => x.ml >= safeGoal).length;
  const remain = Math.max(0, safeGoal - ml);
  const exportCsv = () => downloadText("waterlog.csv", "date,ml\n" + Object.entries(data).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k},${v}`).join("\n"));
  return (
    <div className={ROOT}>
      <AppHeader title={tr("水分補給トラッカー")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={tr("今日の摂取量")} value={`${ml.toLocaleString()} ml`} sub={tr("目標 {goal} ml の {pct}%", { "goal": safeGoal.toLocaleString(), "pct": Math.min(100, Math.round((ml / safeGoal) * 100)) })} />
        <Stat label={tr("目標まであと")} value={`${remain.toLocaleString()} ml`} sub={remain > 0 ? tr("コップ約 {cups} 杯分", { "cups": Math.ceil(remain / Math.max(1, cup)) }) : tr("目標達成です")} />
        <Stat label={tr("連続達成")} value={tr("{days} 日", { "days": streak })} sub={tr("直近7日の達成 {n}/7 日", { "n": weekAchieved })} />
        <Stat label={tr("過去30日")} value={`${monthTotal.toLocaleString()} ml`} sub={tr("1日平均 {avg} ml／達成 {days} 日", { "avg": Math.round(monthTotal / 30).toLocaleString(), "days": achievedDays })} />
      </div>
      <div className="mx-auto h-5 w-full max-w-md overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
        <div className="h-full bg-sky-500 transition-all" style={{ width: `${Math.min(100, (ml / safeGoal) * 100)}%` }} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN2} onClick={async () => setMsg(await copyText(`${today} ${tr("今日の摂取量")} ${ml.toLocaleString()} ml／${tr("目標 {goal} ml の {pct}%", { "goal": safeGoal.toLocaleString(), "pct": Math.min(100, Math.round((ml / safeGoal) * 100)) })}／${tr("目標まであと")} ${remain.toLocaleString()} ml`) ? tr("コピーしました") : tr("コピーに失敗しました"))}>{tr("結果をコピー")}</button>
        {msg && <span className="self-center text-sm text-emerald-300">{msg}</span>}
      </div>
      <Section title={tr("飲んだ量を足す")}>
        <div className="flex flex-wrap justify-center gap-2">
          {[100, 200, 350, 500].map((v) => <button key={v} className={BTN} onClick={() => addMl(v)}>+{v}ml</button>)}
          <button className={BTN} onClick={() => addMl(cup)}>{tr("コップ1杯")}+{cup}ml</button>
        </div>
        <div className="flex flex-wrap items-end justify-center gap-2">
          <label className={LBL}>{tr("量を指定（ml）")}<input className={IN} type="number" value={custom} onChange={(e) => setCustom(e.target.value)} /></label>
          <button className={BTN2} onClick={() => { const v = parseInt(custom); if (Number.isFinite(v) && v !== 0) { addMl(v); setCustom(""); } }}>{tr("足す")}</button>
          <button className={BTN2} disabled={lastAdd.date !== today || lastAdd.ml <= 0} onClick={() => { addMl(-lastAdd.ml); setLastAdd({ date: "", ml: 0 }); }}>{tr("直前の追加を取り消す")}</button>
          <button className={BTN2} onClick={() => setData((p) => ({ ...p, [today]: 0 }))}>{tr("今日をリセット")}</button>
        </div>
      </Section>
      <Section title={tr("設定")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("1日の目標（ml）")}<input className={IN} type="number" value={goal} onChange={(e) => setGoal(parseInt(e.target.value) || 2000)} /></label>
          <label className={LBL}>{tr("体重（kg）")}<input className={IN} type="number" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} /></label>
          <button className={BTN2} onClick={() => { const w = parseFloat(weightKg); if (w > 0) setGoal(Math.round(w * 35 / 50) * 50); }}>{tr("体重から目標を設定（体重×35ml）")}</button>
          <label className={LBL}>{tr("コップ1杯（ml）")}<input className={IN} type="number" value={cup} onChange={(e) => setCup(parseInt(e.target.value) || 200)} /></label>
          <label className={LBL}>{tr("リマインダー（この画面を開いている間）")}<select className={SEL} value={reminderMin} onChange={(e) => setReminderMin(parseInt(e.target.value))}>
            <option value={0}>{tr("なし")}</option><option value={30}>{tr("30分ごと")}</option><option value={60}>{tr("1時間ごと")}</option><option value={120}>{tr("2時間ごと")}</option>
          </select></label>
        </div>
      </Section>
      <Section title={tr("過去30日")}>
        <div className="flex flex-col gap-1">
          {[...days30].reverse().map((x) => (
            <div key={x.key} className="flex items-center gap-2 text-sm">
              <span className="w-12">{x.label}</span>
              <div className="h-3 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
                <div className={`h-full rounded ${x.ml >= safeGoal ? "bg-emerald-500" : "bg-sky-500"}`} style={{ width: `${Math.min(100, (x.ml / safeGoal) * 100)}%` }} />
              </div>
              {editDay === x.key ? (
                <span className="flex items-center gap-1">
                  <input className={`${IN} w-20`} type="number" value={editVal} onChange={(e) => setEditVal(e.target.value)} />
                  <button className={BTN2} onClick={() => { const v = parseInt(editVal); if (Number.isFinite(v) && v >= 0) setData((p) => ({ ...p, [x.key]: v })); setEditDay(null); }}>{tr("保存")}</button>
                </span>
              ) : (
                <>
                  <span>{x.ml} ml</span>
                  <button className="text-sky-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => { setEditDay(x.key); setEditVal(String(x.ml)); }}>{tr("修正")}</button>
                </>
              )}
            </div>
          ))}
        </div>
        <div><button className={BTN2} onClick={exportCsv}>{tr("CSVで書き出す")}</button></div>
      </Section>
    </div>
  );
}

/* ---------------- 睡眠サイクル ---------------- */
export function SleepCalcApp() {
  const [form, setForm] = useLocal("webos.sleepcalc.v1", { wake: "06:30", latency: 14 });
  const [x, setX] = useLocal("webos.sleepcalc.v2", { cycle: 90, mode: "wake" as "wake" | "bed" | "nap", bed: "23:00", ageBand: "adult" as "teen" | "adult" | "senior", holidayWake: "07:30" });
  const { wake, latency } = form;
  const setWake = (v: string) => setForm((p) => ({ ...p, wake: v }));
  const setX2 = (patch: Partial<typeof x>) => setX((p) => ({ ...p, ...patch }));
  const [copied, setCopied] = useState("");
  const hm = (base: string, addMin: number) => {
    const [h, m] = base.split(":").map((v) => parseInt(v) || 0);
    const t = new Date(); t.setHours(h, m + addMin, 0, 0);
    return t.toTimeString().slice(0, 5);
  };
  const durLabel = (cycles: number) => { const mins = cycles * x.cycle; return tr("{h}時間{m}分", { "h": Math.floor(mins / 60), "m": mins % 60 }); };
  const bedCands = [6, 5, 4, 3].map((c) => ({ c, t: hm(wake, -(latency + c * x.cycle)) }));
  const wakeCands = [3, 4, 5, 6].map((c) => ({ c, t: hm(new Date().toTimeString().slice(0, 5), latency + c * x.cycle) }));
  const fromBed = [3, 4, 5, 6].map((c) => ({ c, t: hm(x.bed, latency + c * x.cycle) }));
  const napCands = [1, 2].map((c) => ({ c, t: hm(new Date().toTimeString().slice(0, 5), latency + c * x.cycle) }));
  const recSleep = x.ageBand === "teen" ? tr("8〜10時間") : x.ageBand === "senior" ? tr("7〜8時間") : tr("7〜9時間");
  const copyAll = async (cands: { c: number; t: string }[]) => setCopied(await copyText(cands.map(({ c, t }) => `${t}（${c}${tr("サイクル・")}${durLabel(c)}）`).join(" / ")) ? tr("コピーしました") : tr("コピーに失敗しました"));
  const candRow = (cands: { c: number; t: string }[], best: number) => (
    <div className="flex flex-wrap gap-2">
      {cands.map(({ c, t }) => (
        <button key={c} onClick={async () => setCopied(await copyText(t) ? tr("{time} をコピーしました", { "time": t }) : tr("コピーに失敗しました"))} className={`rounded px-3 py-1.5 font-mono ${c === best ? "bg-emerald-600" : "bg-slate-700"} transition active:scale-[0.98]`}>
          {t}<span className="ml-1 text-xs">（{c}{tr("サイクル・")}{durLabel(c)}）</span>
        </button>
      ))}
    </div>
  );
  return (
    <div className={ROOT}>
      <AppHeader title={tr("睡眠サイクル計算")} />
      <p className="text-sm text-slate-500 dark:text-slate-400">{tr("睡眠は約90分サイクル。サイクルの切れ目で起きるとスッキリしやすいと言われています（入眠までの時間は下で変えられます）。")}</p>
      <div className="flex flex-wrap gap-1">
        <Tabs value={x.mode} onChange={(v) => setX2({ mode: v as typeof x.mode })} items={([["wake", tr("起床から逆算")], ["bed", tr("就寝から計算")], ["nap", tr("昼寝")]] as const).map(([m, label]) => ({ value: m, label }))} />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        {x.mode === "wake" && <label className={LBL}>{tr("起きたい時刻")}<input className={IN} type="time" value={wake} onChange={(e) => setWake(e.target.value)} /></label>}
        {x.mode === "wake" && <label className={LBL}>{tr("休日の起きたい時刻")}<input className={IN} type="time" value={x.holidayWake} onChange={(e) => setX2({ holidayWake: e.target.value })} /></label>}
        {x.mode === "bed" && <label className={LBL}>{tr("寝る時刻")}<input className={IN} type="time" value={x.bed} onChange={(e) => setX2({ bed: e.target.value })} /></label>}
        <label className={LBL}>{tr("入眠までの想定（分）")}<select className={SEL} value={latency} onChange={(e) => setForm((p) => ({ ...p, latency: parseInt(e.target.value) || 14 }))}>
          <option value={5}>{tr("すぐ寝つく（5分）")}</option><option value={14}>{tr("ふつう（14分）")}</option><option value={30}>{tr("寝つきにくい（30分）")}</option>
        </select></label>
        <label className={LBL}>{tr("1サイクルの長さ（分）")}<input className={IN} type="number" min={70} max={120} value={x.cycle} onChange={(e) => setX2({ cycle: Math.max(70, Math.min(120, parseInt(e.target.value) || 90)) })} /></label>
        <label className={LBL}>{tr("年齢層")}<select className={SEL} value={x.ageBand} onChange={(e) => setX2({ ageBand: e.target.value as typeof x.ageBand })}>
          <option value="teen">{tr("10代")}</option><option value="adult">{tr("成人")}</option><option value="senior">{tr("65歳以上")}</option>
        </select></label>
      </div>
      {x.mode === "wake" && (
        <>
          <div className="text-sm">{tr("その時刻に起きるなら、寝る時刻の候補：")}</div>
          {candRow(bedCands, 5)}
          <div><button className={BTN2} onClick={() => copyAll(bedCands)}>{tr("結果をコピー")}</button></div>
          <div className="text-sm">{tr("休日の起床（{time}）なら、寝る時刻の候補：", { "time": x.holidayWake })}</div>
          {candRow([6, 5, 4, 3].map((c) => ({ c, t: hm(x.holidayWake, -(latency + c * x.cycle)) })), 5)}
          <p className="text-sm text-slate-600 dark:text-slate-300">{tr("おすすめ（5サイクル）で寝るなら、布団に入る時刻は {time} ごろです。", { "time": hm(wake, -(latency + 5 * x.cycle)) })}</p>
        </>
      )}
      {x.mode === "bed" && (
        <>
          <div className="text-sm">{tr("その時刻に寝るなら、起きる時刻の候補：")}</div>
          {candRow(fromBed, 5)}
          <div><button className={BTN2} onClick={() => copyAll(fromBed)}>{tr("結果をコピー")}</button></div>
        </>
      )}
      {x.mode === "nap" && (
        <>
          <div className="text-sm">{tr("今すぐ寝るなら、起きる時刻の候補：")}</div>
          {candRow(napCands, 1)}
          <div className="text-sm">{tr("長めの昼寝・仮眠の起床候補：")}</div>
          {candRow(wakeCands, 5)}
        </>
      )}
      {copied && <p className="text-sm text-emerald-300">{copied}</p>}
      <Section title={tr("24時間のイメージ")}>
        <div className="relative h-6 overflow-hidden rounded bg-slate-100 dark:bg-slate-900">
          {bedCands.map(({ c, t }) => {
            const [hh, mm] = t.split(":").map(Number);
            const startPct = ((hh * 60 + mm) / 1440) * 100;
            const widthPct = (c * x.cycle / 1440) * 100;
            return <div key={c} className={`absolute top-0 h-full ${c === 5 ? "bg-emerald-500/70" : "bg-sky-500/40"}`} style={{ left: `${startPct}%`, width: `${Math.min(widthPct, 100 - startPct)}%` }} title={`${t}〜`} />;
          })}
          <div className="absolute top-0 h-full w-0.5 bg-amber-300" style={{ left: `${(() => { const [hh, mm] = wake.split(":").map(Number); return ((hh * 60 + mm) / 1440) * 100; })()}%` }} />
        </div>
        <div className="flex justify-between text-[10px] text-slate-500"><span>0:00</span><span>6:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{tr("推奨睡眠時間の目安（{band}）：{rec}", { "band": x.ageBand === "teen" ? tr("10代") : x.ageBand === "senior" ? tr("65歳以上") : tr("成人"), "rec": recSleep })}</p>
      </Section>
      <p className="text-xs text-slate-500">{tr("候補のボタンを押すと時刻をコピーできます。起きたい時刻と入眠の想定は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- 呼吸エクササイズ ---------------- */
type BreathPhase = [string, number, number];
interface BreathPattern { label: string; phases: BreathPhase[] }
const BREATH_PATTERNS: Record<string, BreathPattern> = {
  box: { label: "ボックス呼吸 4-4-4-4", phases: [["吸う", 4, 1.6], ["止める", 4, 1.6], ["吐く", 4, 1], ["止める", 4, 1]] },
  relax: { label: "リラックス 4-7-8", phases: [["吸う", 4, 1.6], ["止める", 7, 1.6], ["吐く", 8, 1]] },
  calm: { label: "クールダウン 4-2-6", phases: [["吸う", 4, 1.6], ["止める", 2, 1.6], ["吐く", 6, 1]] },
  sleep: { label: "安眠 4-2-8", phases: [["吸う", 4, 1.6], ["止める", 2, 1.6], ["吐く", 8, 1]] },
  focus: { label: "集中 6-2-4", phases: [["吸う", 6, 1.6], ["止める", 2, 1.6], ["吐く", 4, 1]] },
};
interface BreathLog { date: string; pattern: string; cycles: number; minutes: number }
export function BreathingApp() {
  const [patternKey, setPatternKey] = useLocal("webos.breathing.pattern", "box");
  const [totalCycles, setTotalCycles] = useLocal("webos.breathing.total", 0);
  const [custom, setCustom] = useLocal<BreathPattern>("webos.breathing.custom", { label: "カスタム", phases: [["吸う", 4, 1.6], ["止める", 4, 1.6], ["吐く", 4, 1], ["止める", 0, 1]] });
  const [settings, setSettings] = useLocal("webos.breathing.settings", { sound: true, vibrate: false, speed: 1, goalMin: 5, dailyGoal: 10 });
  const [logs, setLogs] = useLocal<BreathLog[]>("webos.breathing.logs", []);
  const allPatterns: Record<string, BreathPattern> = { ...BREATH_PATTERNS, custom };
  const pattern = allPatterns[patternKey] ?? BREATH_PATTERNS.box;
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState("準備");
  const [secsLeft, setSecsLeft] = useState(0);
  const [scale, setScale] = useState(1);
  const [count, setCount] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const timer = useRef<number | null>(null);
  const stateRef = useRef({ count: 0, elapsed: 0 });
  const todayMin = logs.filter((l) => l.date === localKey()).reduce((s, l) => s + l.minutes, 0);
  const totalMin = logs.reduce((s, l) => s + l.minutes, 0);
  const weekMin = logs.filter((l) => l.date >= localKey(new Date(Date.now() - 6 * 86400000))).reduce((s, l) => s + l.minutes, 0);
  const stop = (completed = false) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setRunning(false); setPhase("準備"); setScale(1); setSecsLeft(0);
    const mins = Math.round(stateRef.current.elapsed / 60 * 10) / 10;
    if (stateRef.current.count > 0 || mins >= 0.5) {
      setLogs((p) => [{ date: localKey(), pattern: pattern.label, cycles: stateRef.current.count, minutes: mins }, ...p].slice(0, 60));
    }
    if (completed) beep(1046, 0.4);
    stateRef.current = { count: 0, elapsed: 0 };
    setCount(0); setElapsed(0);
  };
  const start = () => {
    setRunning(true);
    stateRef.current = { count: 0, elapsed: 0 };
    let step = 0;
    const runStep = () => {
      const [name, durRaw, sc] = pattern.phases[step];
      const dur = Math.max(0, Math.round(durRaw / settings.speed));
      setPhase(name); setScale(sc); setSecsLeft(dur);
      if (settings.sound) beep(name === "吸う" ? 660 : name === "吐く" ? 440 : 550, 0.12);
      if (settings.vibrate) { try { navigator.vibrate?.(30); } catch { /* unsupported */ } }
      if (dur === 0) { step = (step + 1) % pattern.phases.length; runStep(); return; }
      let remain = dur;
      const tick = () => {
        timer.current = window.setTimeout(() => {
          remain -= 1;
          stateRef.current.elapsed += 1;
          setElapsed(stateRef.current.elapsed);
          setSecsLeft(Math.max(0, remain));
          if (settings.goalMin > 0 && stateRef.current.elapsed >= settings.goalMin * 60) { stop(true); return; }
          if (remain > 0) { tick(); return; }
          step = (step + 1) % pattern.phases.length;
          if (step === 0) { stateRef.current.count += 1; setCount(stateRef.current.count); setTotalCycles((t) => t + 1); }
          runStep();
        }, 1000);
      };
      tick();
    };
    runStep();
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const setS = (patch: Partial<typeof settings>) => setSettings((p) => ({ ...p, ...patch }));
  const setCustomPhase = (i: number, sec: number) => setCustom((p) => ({ ...p, phases: p.phases.map((ph, j) => j === i ? [ph[0], Math.max(0, Math.min(30, sec)), ph[2]] as BreathPhase : ph) }));
  const goalPct = settings.goalMin > 0 ? Math.min(100, (elapsed / (settings.goalMin * 60)) * 100) : 0;
  return (
    <div className={ROOT}>
      <AppHeader title={tr("呼吸エクササイズ")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={tr("今日の実施")} value={tr("{min} 分", { "min": todayMin })} sub={tr("1日の目標 {goal} 分", { "goal": settings.dailyGoal })} />
        <Stat label={tr("累計サイクル")} value={String(totalCycles)} />
        <Stat label={tr("累計時間")} value={tr("{min} 分", { "min": Math.round(totalMin) })} sub={tr("記録 {count} 件", { "count": logs.length })} />
        <Stat label={tr("今回の経過")} value={`${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`} sub={tr("{count} サイクル完了", { "count": count })} />
      </div>
      <div className="flex flex-wrap gap-1">
        {Object.entries(allPatterns).map(([k, p]) => (
          <button key={k} className={patternKey === k ? BTN : BTN2} disabled={running} onClick={() => setPatternKey(k)}>{tr(p.label)}</button>
        ))}
      </div>
      {patternKey === "custom" && !running && (
        <Section title={tr("カスタムパターンの編集（秒）")}>
          <div className="flex flex-wrap gap-2">
            {custom.phases.map((ph, i) => (
              <label key={i} className={LBL}>{tr(ph[0])}<input className={IN} type="number" min={0} max={30} value={ph[1]} onChange={(e) => setCustomPhase(i, parseInt(e.target.value) || 0)} /></label>
            ))}
          </div>
          <p className="text-xs text-slate-500">{tr("0秒にしたフェーズは飛ばされます")}</p>
        </Section>
      )}
      <div className="flex flex-1 flex-col items-center justify-center gap-5">
        <div className="relative flex h-44 w-44 items-center justify-center">
          <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
            <circle cx="50" cy="50" r="46" fill="none" strokeWidth="4" className="stroke-white/10" />
            <circle cx="50" cy="50" r="46" fill="none" strokeWidth="4" strokeLinecap="round" className="stroke-emerald-400" strokeDasharray={2 * Math.PI * 46} strokeDashoffset={2 * Math.PI * 46 * (1 - goalPct / 100)} />
          </svg>
          <div className="flex h-36 w-36 items-center justify-center rounded-full bg-sky-500/30 ring-4 ring-sky-400/50 transition-transform ease-linear" style={{ transform: `scale(${scale})`, transitionDuration: `${Math.max(1, secsLeft) * 1000}ms` }}>
            <span className="text-center">
              <span className="block text-2xl font-bold">{tr(phase)}</span>
              {running && secsLeft > 0 && <span className="block font-mono text-lg">{secsLeft}</span>}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {running ? <button className={BTN2} onClick={() => stop(false)}>{tr("止める")}</button> : <button className={BTN} onClick={start}>{tr("はじめる")}</button>}
          <label className={LBL}>{tr("自動終了（分）")}<input className={IN} type="number" min={0} max={120} value={settings.goalMin} disabled={running} onChange={(e) => setS({ goalMin: parseInt(e.target.value) || 0 })} /></label>
          <label className={LBL}>{tr("速さ")}<select className={SEL} value={settings.speed} disabled={running} onChange={(e) => setS({ speed: parseFloat(e.target.value) })}>
            <option value={0.8}>{tr("ゆっくり")}</option><option value={1}>{tr("標準")}</option><option value={1.25}>{tr("速め")}</option>
          </select></label>
          <label className="flex items-center gap-1 text-sm"><Switch checked={settings.sound} onChange={(v) => setS({ sound: v })} label={tr("切替音")} />{tr("切替音")}</label>
          <label className="flex items-center gap-1 text-sm"><Switch checked={settings.vibrate} onChange={(v) => setS({ vibrate: v })} label={tr("振動")} />{tr("振動")}</label>
          <label className={LBL}>{tr("1日の目標（分）")}<input className={IN} type="number" min={0} value={settings.dailyGoal} onChange={(e) => setS({ dailyGoal: parseInt(e.target.value) || 0 })} /></label>
        </div>
      </div>
      {logs.length > 0 && (
        <Section title={tr("実施ログ")}>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr("直近7日の合計 {min} 分（1日平均 {avg} 分）", { "min": Math.round(weekMin * 10) / 10, "avg": Math.round(weekMin / 7 * 10) / 10 })}</span>
            <button className="text-rose-600 dark:text-rose-300 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setLogs([])}>{tr("すべて消す")}</button>
          </div>
          <div className="flex flex-col gap-0.5 text-sm">
            {logs.slice(0, 8).map((l, i) => (
              <div key={i} className="flex items-center justify-between gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5">
                <span>{l.date}</span><span>{tr(l.pattern)}</span><span>{l.cycles}{tr("サイクル・")}{l.minutes}{tr("分")}</span>
                <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" onClick={() => setLogs((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}
