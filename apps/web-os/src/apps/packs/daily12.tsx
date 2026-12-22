import { useEffect, useMemo, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily12";
import { I18nText } from "../../components/I18nText";

/* ---------- daily12 共通部品（daily11 と同型） ---------- */
const SECT = "text-xs font-semibold tracking-wide text-slate-400";
const ACC: Record<string, { chip: string; grad: string; bar: string }> = {
  sky: { chip: "bg-sky-500/15 text-sky-300 ring-sky-400/40", grad: "from-sky-500/20", bar: "bg-sky-500" },
  emerald: { chip: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/40", grad: "from-emerald-500/20", bar: "bg-emerald-500" },
  amber: { chip: "bg-amber-500/15 text-amber-300 ring-amber-400/40", grad: "from-amber-500/20", bar: "bg-amber-500" },
  rose: { chip: "bg-rose-500/15 text-rose-300 ring-rose-400/40", grad: "from-rose-500/20", bar: "bg-rose-500" },
  violet: { chip: "bg-violet-500/15 text-violet-300 ring-violet-400/40", grad: "from-violet-500/20", bar: "bg-violet-500" },
};
function Head({ icon, title, sub, acc }: { icon: string; title: string; sub: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (
    <div className="flex items-center gap-3">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-xl ring-1 ${a.chip}`}><NamedIcon name={icon} size={20} /></div>
      <div className="min-w-0">
        <div className={H}>{title}</div>
        <div className="truncate text-xs text-slate-400">{sub}</div>
      </div>
    </div>
  );
}
function Kpi({ k, v, acc }: { k: string; v: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (
    <div className={`rounded-2xl bg-gradient-to-br ${a.grad} to-transparent bg-slate-800/60 p-3 ring-1 ring-slate-600`}>
      <div className="text-[11px] text-slate-400">{k}</div>
      <div className="mt-0.5 break-all font-mono text-lg font-semibold leading-tight">{v}</div>
    </div>
  );
}
function CopyBtn({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button className={BTN2} onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); } catch { /* clipboard unavailable */ } }}>
      {ok ? <I18nText jp={"コピーしました"} /> : label}
    </button>
  );
}
const yen = (n: number) => "¥" + Math.round(n).toLocaleString("ja-JP");

/* ---------------- 借入返済プランナー ---------------- */
interface Debt { id: number; name: string; balance: number; rate: number; minPay: number }
function simulate(debts: Debt[], monthly: number, strategy: "avalanche" | "snowball") {
  const bal = new Map(debts.map((d) => [d.id, d.balance]));
  const order: string[] = [];
  let totalInterest = 0;
  let months = 0;
  while (months < 600 && [...bal.values()].some((b) => b > 0.005)) {
    months++;
    for (const d of debts) {
      const b = bal.get(d.id) ?? 0;
      if (b > 0) { const intr = (b * d.rate) / 100 / 12; totalInterest += intr; bal.set(d.id, b + intr); }
    }
    let budget = monthly;
    for (const d of debts) {
      const b = bal.get(d.id) ?? 0;
      if (b > 0 && budget > 0) { const pay = Math.min(b, d.minPay, budget); bal.set(d.id, b - pay); budget -= pay; }
    }
    const targets = debts.filter((d) => (bal.get(d.id) ?? 0) > 0.005).sort((a, b) => strategy === "avalanche" ? b.rate - a.rate || (bal.get(a.id) ?? 0) - (bal.get(b.id) ?? 0) : (bal.get(a.id) ?? 0) - (bal.get(b.id) ?? 0) || b.rate - a.rate);
    for (const d of targets) {
      if (budget <= 0) break;
      const b = bal.get(d.id) ?? 0;
      const pay = Math.min(b, budget); bal.set(d.id, b - pay); budget -= pay;
    }
    for (const d of debts) if ((bal.get(d.id) ?? 0) <= 0.005 && d.balance > 0 && !order.includes(d.name)) order.push(d.name);
    if (monthly <= debts.reduce((s, d) => s + d.minPay, 0) && months > 1 && totalInterest > 0 && [...bal.values()].reduce((a, b) => a + b, 0) >= debts.reduce((s, d) => s + d.balance, 0)) break;
  }
  const done = ![...bal.values()].some((b) => b > 0.005);
  return { months: (done ? months : null) as number | null, totalInterest, order };
}
export function DebtrepayApp() {
  const [debts, setDebts] = useLocal<Debt[]>("webos.debtrepay.debts.v1", []);
  const [plan, setPlan] = useLocal("webos.debtrepay.plan.v1", { monthly: "50000", strategy: "avalanche" as "avalanche" | "snowball" });
  const [form, setForm] = useState({ name: "", balance: "", rate: "", minPay: "" });
  const [editId, setEditId] = useState<number | null>(null);
  const totalBalance = debts.reduce((s, d) => s + d.balance, 0);
  const totalMin = debts.reduce((s, d) => s + d.minPay, 0);
  const weightedRate = totalBalance > 0 ? debts.reduce((s, d) => s + d.balance * d.rate, 0) / totalBalance : 0;
  const monthly = parseInt(plan.monthly, 10) || 0;
  const sim = useMemo(() => simulate(debts, monthly, plan.strategy), [debts, monthly, plan.strategy]);
  const simMinOnly = useMemo(() => simulate(debts, totalMin, plan.strategy), [debts, totalMin, plan.strategy]);
  const altStrategy = plan.strategy === "avalanche" ? "snowball" : "avalanche";
  const simAlt = useMemo(() => simulate(debts, monthly, altStrategy), [debts, monthly, altStrategy]);
  const altLabel = altStrategy === "avalanche" ? t("雪崩式（金利が高い順）") : t("雪だるま式（残高が少ない順）");
  const altInterestDiff = simAlt.totalInterest - sim.totalInterest;
  const savedInterest = simMinOnly.totalInterest - sim.totalInterest;
  const summary = useMemo(() => [
    `${t("借入返済プラン")}`,
    `${t("借入合計")}：${yen(totalBalance)}`,
    `${t("毎月の返済額")}：${yen(monthly)}`,
    `${t("完済までの目安")}：${sim.months ? `${sim.months}${t("か月")}` : t("返済が進みません")}`,
    `${t("利息の合計目安")}：${yen(sim.totalInterest)}`,
    ...debts.map((d) => `- ${d.name}：${yen(d.balance)}（${d.rate}%）`),
  ].join("\n"), [debts, totalBalance, monthly, sim]);
  const save = () => {
    const name = form.name.trim(); const balance = parseFloat(form.balance); const rate = parseFloat(form.rate) || 0; const minPay = parseFloat(form.minPay) || 0;
    if (!name || !Number.isFinite(balance) || balance <= 0) return;
    if (editId !== null) { setDebts((p) => p.map((d) => (d.id === editId ? { ...d, name, balance, rate, minPay } : d))); setEditId(null); }
    else setDebts((p) => [...p, { id: Date.now(), name, balance, rate, minPay }]);
    setForm({ name: "", balance: "", rate: "", minPay: "" });
  };
  const loadSample = () => { const b = Date.now(); setDebts([
    { id: b + 1, name: t("カードローン"), balance: 300000, rate: 15, minPay: 10000 },
    { id: b + 2, name: t("教育ローン"), balance: 800000, rate: 3.5, minPay: 15000 },
    { id: b + 3, name: t("自動車ローン"), balance: 500000, rate: 5, minPay: 12000 },
  ]); setEditId(null); };
  return (
    <div className={ROOT}>
      <Head icon="💳" title={t("借入返済プランナー")} sub={t("複数の借入を戦略的に返済する計画を立てる")} acc="rose" />
      <p className="text-xs text-slate-400">{t("複数の借入（残高・金利・最低返済額）を登録すると、毎月の返済額から完済までの期間と利息の合計を試算します。余った返済額を金利の高い順（雪崩式）か残高の少ない順（雪だるま式）に回す戦略を選べます。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={t("借入合計")} v={yen(totalBalance)} acc="rose" />
        <Kpi k={t("最低返済の合計")} v={yen(totalMin)} acc="rose" />
        <Kpi k={t("完済までの目安")} v={sim.months ? `${sim.months}${t("か月")}` : "—"} acc="rose" />
        <Kpi k={t("利息の合計目安")} v={yen(sim.totalInterest)} acc="rose" />
      </div>
      {debts.length > 0 && <p className="text-xs text-slate-400">{t("金利（年率%）")}：{weightedRate.toFixed(1)}%</p>}
      {debts.length > 0 && monthly > totalMin && savedInterest > 0 && <p className="text-xs text-emerald-300">{t("最低返済だけの場合より利息が約")}{yen(savedInterest)}{t("減る見込みです")}</p>}
      {debts.length > 1 && monthly > 0 && <p className="text-xs text-slate-400">{altLabel}：{t("利息の合計目安")} {yen(simAlt.totalInterest)}／{t("完済までの目安")} {simAlt.months ? `${simAlt.months}${t("か月")}` : "—"}{altInterestDiff > 0 && <span className="text-emerald-300">（-{yen(altInterestDiff)}）</span>}{altInterestDiff < 0 && <span className="text-rose-300">（+{yen(-altInterestDiff)}）</span>}</p>}
      {debts.length > 0 && sim.months === null && <p className="text-xs text-rose-300">{t("今の返済額では残高が減りません。毎月の返済額を増やしてください。")}</p>}
      {sim.order.length > 0 && <p className="text-xs text-slate-400">{t("完済の順番の目安")}：{sim.order.join(" → ")}</p>}
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("毎月の返済額（円）")}<input className={`${IN} w-36`} type="number" min={0} value={plan.monthly} onChange={(e) => setPlan((p) => ({ ...p, monthly: e.target.value }))} /></label>
        <label className={LBL}>{t("返済戦略")}
          <select className={`${IN} w-auto`} value={plan.strategy} onChange={(e) => setPlan((p) => ({ ...p, strategy: e.target.value as "avalanche" | "snowball" }))}>
            <option value="avalanche">{t("雪崩式（金利が高い順）")}</option>
            <option value="snowball">{t("雪だるま式（残高が少ない順）")}</option>
          </select>
        </label>
        <button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>
        <CopyBtn text={summary} label={t("プランをテキストでコピー")} />
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-rose-500/50">
        <div className={SECT}>{editId !== null ? t("借入を編集") : t("借入を追加")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={`${LBL} min-w-32 flex-1`}>{t("借入の名前")}<input className={IN} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder={t("例：カードローン")} /></label>
          <label className={LBL}>{t("残高（円）")}<input className={`${IN} w-32`} type="number" min={0} value={form.balance} onChange={(e) => setForm((f) => ({ ...f, balance: e.target.value }))} /></label>
          <label className={LBL}>{t("金利（年率%）")}<input className={`${IN} w-24`} type="number" min={0} step="0.1" value={form.rate} onChange={(e) => setForm((f) => ({ ...f, rate: e.target.value }))} /></label>
          <label className={LBL}>{t("最低返済額（円/月）")}<input className={`${IN} w-32`} type="number" min={0} value={form.minPay} onChange={(e) => setForm((f) => ({ ...f, minPay: e.target.value }))} /></label>
          <button className={BTN} onClick={save}>{editId !== null ? t("保存") : t("追加")}</button>
          {editId !== null && <button className={BTN2} onClick={() => { setEditId(null); setForm({ name: "", balance: "", rate: "", minPay: "" }); }}>{t("キャンセル")}</button>}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        {debts.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
            <span className="min-w-0 flex-1 truncate font-medium">{d.name}</span>
            <span className="font-mono text-sm">{yen(d.balance)}</span>
            <span className="text-xs text-slate-400">{d.rate}% ／ {t("最低")}{yen(d.minPay)}</span>
            <button className={BTN2} onClick={() => { setEditId(d.id); setForm({ name: d.name, balance: String(d.balance), rate: String(d.rate), minPay: String(d.minPay) }); }}>{t("編集")}</button>
            <button className="text-rose-400" aria-label={t("削除")} onClick={() => { if (window.confirm(t("この借入を削除しますか？"))) setDebts((p) => p.filter((x) => x.id !== d.id)); }}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {debts.length === 0 && <p className="text-sm text-slate-400">{t("借入がまだありません。上のフォームから追加するか、サンプルを読み込んでください。")}</p>}
      </div>
    </div>
  );
}

/* ---------------- カフェイン記録 ---------------- */
interface CafEntry { id: number; at: string; drink: string; mg: number }
const CAF_PRESETS: { name: string; mg: number }[] = [
  { name: "コーヒー", mg: 95 }, { name: "エスプレッソ", mg: 63 }, { name: "紅茶", mg: 47 },
  { name: "緑茶", mg: 30 }, { name: "コーラ", mg: 35 }, { name: "エナジードリンク", mg: 80 },
];
const nowLocal = () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
export function CaffeineApp() {
  const [entries, setEntries] = useLocal<CafEntry[]>("webos.caffeine.entries.v1", []);
  const [form, setForm] = useState({ at: nowLocal(), drink: "コーヒー", mg: "95" });
  const [filter, setFilter] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNowMs(Date.now()), 60000); return () => clearInterval(id); }, []);
  const todayStr = nowLocal().slice(0, 10);
  const todays = entries.filter((e) => e.at.startsWith(todayStr));
  const todayTotal = todays.reduce((s, e) => s + e.mg, 0);
  const remaining = entries.reduce((s, e) => { const tms = new Date(e.at).getTime(); if (Number.isNaN(tms) || tms > nowMs) return s; const hrs = (nowMs - tms) / 3600000; return hrs > 48 ? s : s + e.mg * Math.pow(0.5, hrs / 5); }, 0);
  const last = [...entries].sort((a, b) => b.at.localeCompare(a.at))[0];
  const lateIntake = todays.some((e) => parseInt(e.at.slice(11, 13), 10) >= 15);
  const sorted = [...entries].sort((a, b) => b.at.localeCompare(a.at));
  const filterKey = filter.trim();
  const filtered = filterKey ? sorted.filter((e) => e.drink.includes(filterKey)) : sorted;
  const drinkTotals = useMemo(() => {
    const m = new Map<string, { count: number; mg: number }>();
    for (const e of filtered) { const cur = m.get(e.drink) ?? { count: 0, mg: 0 }; cur.count += 1; cur.mg += e.mg; m.set(e.drink, cur); }
    return [...m.entries()].map(([drink, v]) => ({ drink, ...v })).sort((a, b) => b.mg - a.mg || b.count - a.count);
  }, [filtered]);
  const addAgain = (e: CafEntry) => setEntries((p) => [...p, { id: Date.now(), at: nowLocal(), drink: e.drink, mg: e.mg }]);
  const summary = `${t("今日のカフェイン")}：${todayTotal}mg（${todays.length}${t("件")}）／${t("体内残量の目安")}：${Math.round(remaining)}mg`;
  const add = () => {
    const mg = parseFloat(form.mg); if (!form.at || !Number.isFinite(mg) || mg <= 0) return;
    setEntries((p) => [...p, { id: Date.now(), at: form.at, drink: form.drink, mg }]);
  };
  const loadSample = () => { const b = Date.now(); const d = todayStr; setEntries([
    { id: b + 1, at: `${d}T08:00`, drink: t("コーヒー"), mg: 95 },
    { id: b + 2, at: `${d}T13:30`, drink: t("緑茶"), mg: 30 },
  ]); };
  return (
    <div className={ROOT}>
      <Head icon="coffee" title={t("カフェイン記録")} sub={t("摂取量と体内残量の目安を記録する")} acc="amber" />
      <p className="text-xs text-slate-400">{t("コーヒーやお茶などのカフェイン摂取を記録します。体内残量は半減期5時間として概算し、今日の合計と合わせて表示します。一般的な上限の目安（1日400mg）を超えた場合や、15時以降の摂取がある場合は注意を表示します。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今日の合計")} v={`${todayTotal}mg`} acc="amber" />
        <Kpi k={t("体内残量の目安")} v={`${Math.round(remaining)}mg`} acc="amber" />
        <Kpi k={t("今日の件数")} v={`${todays.length}`} acc="amber" />
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-slate-800 ring-1 ring-slate-700"><div className="h-full bg-amber-500" style={{ width: `${Math.min(100, Math.round((todayTotal / 400) * 100))}%` }} /></div>
      {todayTotal > 400 && <p className="text-xs text-rose-300">{t("今日の摂取量が一般的な上限の目安（400mg）を超えています。")}</p>}
      {lateIntake && <p className="text-xs text-amber-300">{t("15時以降の摂取があります。就寝に影響する場合があるのでご注意ください。")}</p>}
      {last && <p className="text-xs text-slate-400">{t("最後の摂取")}：{last.at.replace("T", " ")}（{last.drink} {last.mg}mg）</p>}
      <div className="flex flex-wrap gap-2">
        <button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>
        <CopyBtn text={summary} label={t("今日のまとめをコピー")} />
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-amber-500/50">
        <div className={SECT}>{t("摂取を記録")}</div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {CAF_PRESETS.map((p) => <button key={p.name} className={BTN2} onClick={() => setForm((f) => ({ ...f, drink: p.name, mg: String(p.mg) }))}>{t(p.name)} {p.mg}mg</button>)}
        </div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("日時")}<input className={`${IN} w-52`} type="datetime-local" value={form.at} onChange={(e) => setForm((f) => ({ ...f, at: e.target.value }))} /></label>
          <label className={LBL}>{t("飲み物")}<input className={`${IN} w-36`} value={form.drink} onChange={(e) => setForm((f) => ({ ...f, drink: e.target.value }))} /></label>
          <label className={LBL}>{t("カフェイン量（mg）")}<input className={`${IN} w-28`} type="number" min={0} value={form.mg} onChange={(e) => setForm((f) => ({ ...f, mg: e.target.value }))} /></label>
          <button className={BTN} onClick={add}>{t("追加")}</button>
        </div>
      </div>
      {entries.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("飲み物")}<input className={`${IN} w-44`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("コーヒー")} /></label>
          {filterKey && <span className="pb-2 text-xs text-slate-400">{filtered.length}{t("件")}</span>}
        </div>
      )}
      {drinkTotals.length > 0 && (drinkTotals.length > 1 || filterKey) && (
        <div className="flex flex-wrap gap-1.5">
          {drinkTotals.map((d) => (
            <button key={d.drink} className={BTN2} onClick={() => setFilter(filterKey === d.drink ? "" : d.drink)}>{d.drink} {d.mg}mg（{d.count}{t("件")}）</button>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        {filtered.slice(0, 30).map((e) => (
          <div key={e.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
            <span className="font-mono text-sm">{e.at.replace("T", " ")}</span>
            <span className="min-w-0 flex-1 truncate">{e.drink}</span>
            <span className="font-mono text-sm">{e.mg}mg</span>
            <button className={BTN2} onClick={() => addAgain(e)}>{t("追加")}</button>
            <button className="text-rose-400" aria-label={t("削除")} onClick={() => { if (window.confirm(t("この記録を削除しますか？"))) setEntries((p) => p.filter((x) => x.id !== e.id)); }}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {entries.length === 0 && <p className="text-sm text-slate-400">{t("記録がまだありません。上のフォームから追加するか、サンプルを読み込んでください。")}</p>}
      </div>
    </div>
  );
}

/* ---------------- プレゼン練習タイマー ---------------- */
interface Slide { id: number; title: string; targetSec: number; note: string }
interface RehearsalRun { id: number; at: string; totalSec: number; targetSec: number; perSlide: { title: string; sec: number; targetSec: number }[] }
const fmtSec = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export function RehearsalApp() {
  const [slides, setSlides] = useLocal<Slide[]>("webos.rehearsal.slides.v1", []);
  const [history, setHistory] = useLocal<RehearsalRun[]>("webos.rehearsal.history.v1", []);
  const [form, setForm] = useState({ title: "", targetMin: "1", note: "" });
  const [editId, setEditId] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [curIdx, setCurIdx] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [actuals, setActuals] = useState<number[]>([]);
  useEffect(() => { if (!running) return; const id = setInterval(() => setElapsed((v) => v + 1), 1000); return () => clearInterval(id); }, [running]);
  const totalTarget = slides.reduce((s, x) => s + x.targetSec, 0);
  const cur = slides[curIdx];
  const curTarget = cur?.targetSec ?? 0;
  const over = elapsed > curTarget;
  const addSlide = () => {
    const title = form.title.trim(); const targetSec = Math.max(10, Math.round((parseFloat(form.targetMin) || 0) * 60)); if (!title) return;
    if (editId !== null) { setSlides((p) => p.map((s) => (s.id === editId ? { ...s, title, targetSec, note: form.note } : s))); setEditId(null); }
    else setSlides((p) => [...p, { id: Date.now(), title, targetSec, note: form.note }]);
    setForm({ title: "", targetMin: "1", note: "" });
  };
  const nextSlide = () => {
    const nextActuals = [...actuals, elapsed];
    if (curIdx + 1 >= slides.length) {
      const total = nextActuals.reduce((a, b) => a + b, 0);
      setHistory((p) => [{ id: Date.now(), at: new Date().toLocaleString(), totalSec: total, targetSec: totalTarget, perSlide: slides.map((s, i) => ({ title: s.title, sec: nextActuals[i] ?? 0, targetSec: s.targetSec })) }, ...p].slice(0, 20));
      setRunning(false); setActuals([]); setCurIdx(0); setElapsed(0);
    } else { setActuals(nextActuals); setCurIdx(curIdx + 1); setElapsed(0); }
  };
  const resetRun = () => { setRunning(false); setActuals([]); setCurIdx(0); setElapsed(0); };
  const moveSlide = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= slides.length) return;
    setSlides((p) => { const next = [...p]; const [item] = next.splice(idx, 1); next.splice(target, 0, item); return next; });
  };
  const loadSample = () => { const b = Date.now(); setSlides([
    { id: b + 1, title: t("導入"), targetSec: 60, note: t("課題の背景") },
    { id: b + 2, title: t("提案内容"), targetSec: 180, note: t("解決策と効果") },
    { id: b + 3, title: t("まとめ"), targetSec: 60, note: t("次のアクション") },
  ]); setEditId(null); resetRun(); };
  const lastRun = history[0];
  const avgRunSec = history.length > 0 ? Math.round(history.reduce((s, h) => s + h.totalSec, 0) / history.length) : 0;
  const copyText = lastRun ? lastRun.perSlide.map((s) => `${s.title}：${fmtSec(s.sec)}（${t("目標")} ${fmtSec(s.targetSec)}）`).join("\n") : "";
  return (
    <div className={ROOT}>
      <Head icon="mic" title={t("プレゼン練習タイマー")} sub={t("スライドごとの目標時間で発表を練習する")} acc="violet" />
      <p className="text-xs text-slate-400">{t("スライドごとに目標時間を設定し、本番形式で通し練習ができます。各スライドの実績時間が記録され、目標との差が分かります。練習結果は履歴に保存されます。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("スライド数")} v={`${slides.length}`} acc="violet" />
        <Kpi k={t("目標の合計")} v={fmtSec(totalTarget)} acc="violet" />
        <Kpi k={t("練習回数")} v={`${history.length}`} acc="violet" />
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>
        {lastRun && <CopyBtn text={copyText} label={t("前回の結果をコピー")} />}
      </div>
      {slides.length > 0 && (
        <div className={`rounded-2xl p-4 ring-1 ${over && running ? "bg-rose-500/10 ring-rose-400" : "bg-slate-800/60 ring-violet-500/50"}`}>
          <div className={SECT}>{t("練習中")} {curIdx + 1} / {slides.length}</div>
          <div className="mt-1 text-lg font-semibold">{cur?.title}</div>
          {cur?.note && <div className="text-xs text-slate-400">{cur.note}</div>}
          <div className="mt-2 font-mono text-4xl font-bold">{fmtSec(elapsed)} <span className="text-base text-slate-400">／ {t("目標")} {fmtSec(curTarget)}</span></div>
          {over && <p className="mt-1 text-xs text-rose-300">{t("目標時間を超えています")}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button className={BTN} onClick={() => setRunning((r) => !r)}>{running ? t("一時停止") : t("開始")}</button>
            <button className={BTN2} onClick={nextSlide} disabled={!cur}>{curIdx + 1 >= slides.length ? t("終了して記録") : t("次のスライドへ")}</button>
            <button className={BTN2} onClick={resetRun}>{t("リセット")}</button>
          </div>
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-violet-500/50">
        <div className={SECT}>{editId !== null ? t("スライドを編集") : t("スライドを追加")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={`${LBL} min-w-32 flex-1`}>{t("タイトル")}<input className={IN} value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder={t("スライドのタイトル")} /></label>
          <label className={LBL}>{t("目標時間（分）")}<input className={`${IN} w-24`} type="number" min={0} step="0.5" value={form.targetMin} onChange={(e) => setForm((f) => ({ ...f, targetMin: e.target.value }))} /></label>
          <label className={`${LBL} min-w-32 flex-1`}>{t("メモ")}<input className={IN} value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} /></label>
          <button className={BTN} onClick={addSlide}>{editId !== null ? t("保存") : t("追加")}</button>
          {editId !== null && <button className={BTN2} onClick={() => { setEditId(null); setForm({ title: "", targetMin: "1", note: "" }); }}>{t("キャンセル")}</button>}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        {slides.map((s, i) => (
          <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
            <span className="text-xs text-slate-400">{i + 1}.</span>
            <span className="min-w-0 flex-1 truncate font-medium">{s.title}</span>
            <span className="font-mono text-sm">{fmtSec(s.targetSec)}</span>
            <button className={BTN2} aria-label="↑" disabled={running || i === 0} onClick={() => moveSlide(i, -1)}><LucideGlyph name="chevron-up" size={14} /></button>
            <button className={BTN2} aria-label="↓" disabled={running || i === slides.length - 1} onClick={() => moveSlide(i, 1)}><LucideGlyph name="chevron-down" size={14} /></button>
            <button className={BTN2} onClick={() => { setEditId(s.id); setForm({ title: s.title, targetMin: String(s.targetSec / 60), note: s.note }); }}>{t("編集")}</button>
            <button className="text-rose-400" aria-label={t("削除")} onClick={() => { if (window.confirm(t("このスライドを削除しますか？"))) setSlides((p) => p.filter((x) => x.id !== s.id)); }}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {slides.length === 0 && <p className="text-sm text-slate-400">{t("スライドがまだありません。上のフォームから追加するか、サンプルを読み込んでください。")}</p>}
      </div>
      {history.length > 0 && (
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
          <div className={SECT}>{t("練習履歴")}</div>
          {history.length > 1 && <p className="mt-1 text-xs text-slate-400">{t("平均")}：{fmtSec(avgRunSec)}</p>}
          <div className="mt-2 flex flex-col gap-1">
            {history.slice(0, 5).map((h) => (
              <div key={h.id} className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span className="min-w-0 flex-1">{h.at}：{fmtSec(h.totalSec)}（{t("目標")} {fmtSec(h.targetSec)}）{h.totalSec <= h.targetSec ? ` ✓ ${t("目標内")}` : ""}</span>
                <button className="text-rose-400" aria-label={t("削除")} onClick={() => { if (window.confirm(t("この記録を削除しますか？"))) setHistory((p) => p.filter((x) => x.id !== h.id)); }}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
          {lastRun && lastRun.perSlide.length > 0 && (
            <div className="mt-3 flex flex-col gap-1 border-t border-slate-700 pt-2">
              {lastRun.perSlide.map((s, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                  <span className="min-w-0 flex-1 truncate">{s.title}</span>
                  <span className="font-mono">{fmtSec(s.sec)}／{t("目標")} {fmtSec(s.targetSec)}</span>
                  <span className={s.sec > s.targetSec ? "font-mono text-rose-300" : "font-mono text-emerald-300"}>{s.sec > s.targetSec ? `+${fmtSec(s.sec - s.targetSec)}` : s.sec < s.targetSec ? `-${fmtSec(s.targetSec - s.sec)}` : "±0:00"}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
