import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily15";
import { I18nText } from "../../components/I18nText";

/* ---------- daily15 共通部品（daily14 と同型） ---------- */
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
const pad2 = (n: number) => String(n).padStart(2, "0");
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const thisYm = () => todayStr().slice(0, 7);
const shiftYm = (ym: string, n: number) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, (m ?? 1) - 1 + n, 1); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; };
const fmtN = (n: number, d = 1) => n.toLocaleString("ja-JP", { minimumFractionDigits: 0, maximumFractionDigits: d });
const fmtYen = (n: number) => `${Math.round(n).toLocaleString("ja-JP")}`;

/* ---------------- CO2排出量計算 ---------------- */
interface FactorDef { id: string; label: string; unit: string; factor: number; cat: string }
const CO2_CATS = ["エネルギー", "移動", "くらし"] as const;
const CO2_FACTORS: FactorDef[] = [
  { id: "elec", label: "電気", unit: "kWh", factor: 0.457, cat: "エネルギー" },
  { id: "gas", label: "都市ガス", unit: "m3", factor: 2.23, cat: "エネルギー" },
  { id: "lpg", label: "プロパンガス", unit: "kg", factor: 3.0, cat: "エネルギー" },
  { id: "kerosene", label: "灯油", unit: "L", factor: 2.49, cat: "エネルギー" },
  { id: "gasoline", label: "ガソリン", unit: "L", factor: 2.32, cat: "エネルギー" },
  { id: "water", label: "水道", unit: "m3", factor: 0.19, cat: "くらし" },
  { id: "waste", label: "燃えるゴミ", unit: "kg", factor: 0.3, cat: "くらし" },
  { id: "car", label: "車での移動", unit: "km", factor: 0.17, cat: "移動" },
  { id: "train", label: "電車での移動", unit: "km", factor: 0.02, cat: "移動" },
  { id: "bus", label: "バスでの移動", unit: "km", factor: 0.05, cat: "移動" },
  { id: "flight", label: "飛行機での移動", unit: "km", factor: 0.11, cat: "移動" },
];
const factorById = (id: string) => CO2_FACTORS.find((f) => f.id === id) ?? CO2_FACTORS[0];
interface Co2Record { id: number; date: string; factorId: string; qty: number }
const co2Of = (r: Co2Record) => r.qty * factorById(r.factorId).factor;

export function CarbonfootApp() {
  const [records, setRecords] = useLocal<Co2Record[]>("webos.carbonfoot.records.v1", []);
  const [viewYm, setViewYm] = useState(thisYm());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({ date: todayStr(), factorId: "elec", qty: "100" });
  const monthRecs = useMemo(() => records.filter((r) => r.date.startsWith(viewYm)), [records, viewYm]);
  const total = monthRecs.reduce((s, r) => s + co2Of(r), 0);
  const prevTotal = useMemo(() => records.filter((r) => r.date.startsWith(shiftYm(viewYm, -1))).reduce((s, r) => s + co2Of(r), 0), [records, viewYm]);
  const diffPct = prevTotal > 0 ? ((total - prevTotal) / prevTotal) * 100 : null;
  const daysElapsed = useMemo(() => {
    const [y, m] = viewYm.split("-").map(Number);
    if (viewYm === thisYm()) return new Date().getDate();
    return new Date(y, m, 0).getDate();
  }, [viewYm]);
  const perDay = daysElapsed > 0 ? total / daysElapsed : 0;
  const cedar = (total * 12) / 8.8;
  const catTotals = useMemo(() => CO2_CATS.map((cat) => {
    const sum = monthRecs.filter((r) => factorById(r.factorId).cat === cat).reduce((s, r) => s + co2Of(r), 0);
    return { cat, sum };
  }), [monthRecs]);
  const sorted = [...monthRecs].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const formFactor = factorById(form.factorId);
  const formQty = parseFloat(form.qty);
  const formCo2 = Number.isFinite(formQty) && formQty > 0 ? formQty * formFactor.factor : 0;
  const summary = useMemo(() => [
    `${t("CO2排出量計算")}（${viewYm}）`,
    `${t("月の合計")}：${fmtN(total)} kg-CO2`,
    `${t("1日平均")}：${fmtN(perDay)} kg`,
    ...catTotals.map((c) => `${t(c.cat)}：${fmtN(c.sum)} kg`),
    `※ ${t("排出係数は目安です")}`,
  ].join("\n"), [viewYm, total, perDay, catTotals]);
  const addRecord = () => {
    if (!form.date || !Number.isFinite(formQty) || formQty <= 0) return;
    if (editingId !== null) {
      setRecords((p) => p.map((r) => (r.id === editingId ? { ...r, date: form.date, factorId: form.factorId, qty: formQty } : r)));
      setEditingId(null);
    } else {
      setRecords((p) => [...p, { id: Date.now(), date: form.date, factorId: form.factorId, qty: formQty }]);
    }
    setViewYm(form.date.slice(0, 7));
  };
  const startEdit = (r: Co2Record) => {
    setEditingId(r.id);
    setForm({ date: r.date, factorId: r.factorId, qty: String(r.qty) });
  };
  const cancelEdit = () => {
    setEditingId(null);
    setForm({ date: todayStr(), factorId: "elec", qty: "100" });
  };
  const duplicateRecord = (r: Co2Record) => {
    setRecords((p) => [...p, { id: Date.now(), date: todayStr(), factorId: r.factorId, qty: r.qty }]);
    setViewYm(thisYm());
  };
  const loadSample = () => {
    const ym = viewYm;
    const mk = (day: number, factorId: string, qty: number, i: number): Co2Record => ({ id: Date.now() + i, date: `${ym}-${pad2(day)}`, factorId, qty });
    setRecords((p) => [...p, mk(3, "elec", 210, 1), mk(5, "gas", 18, 2), mk(8, "car", 240, 3), mk(12, "train", 160, 4), mk(15, "water", 11, 5), mk(20, "waste", 9, 6)]);
  };
  return (
    <div className={ROOT}>
      <Head icon="earth" title={t("CO2排出量計算")} sub={t("活動量に排出係数をかけてCO2排出量の目安を集計")} acc="emerald" />
      <p className="text-xs text-slate-400">{t("電気やガス、移動などの活動量を記録すると、排出係数をかけたCO2排出量の目安を月ごとに集計します。係数は環境省などの公表値をもとにした目安で、実際の排出量とは異なります。記録はこの端末に保存されます。")}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("表示する月")}<input className={IN} type="month" value={viewYm} onChange={(e) => { if (e.target.value) setViewYm(e.target.value); }} /></label>
        <button className={BTN2} onClick={() => setViewYm(shiftYm(viewYm, -1))}>{t("前月")}</button>
        <button className={BTN2} onClick={() => setViewYm(shiftYm(viewYm, 1))}>{t("翌月")}</button>
        <button className={BTN2} onClick={() => setViewYm(thisYm())}>{t("今月")}</button>
        <CopyBtn text={summary} label={t("集計をテキストでコピー")} />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={t("月の合計")} v={`${fmtN(total)} kg`} acc="emerald" />
        <Kpi k={t("前月比")} v={diffPct === null ? "—" : `${diffPct >= 0 ? "+" : ""}${fmtN(diffPct)}%`} acc="emerald" />
        <Kpi k={t("1日平均")} v={`${fmtN(perDay)} kg`} acc="emerald" />
        <Kpi k={t("杉の木換算（年）")} v={`${fmtN(cedar)} ${t("本")}`} acc="emerald" />
      </div>
      <p className="text-xs text-slate-400">{t("杉の木換算は、杉1本が1年間に吸収するCO2を約8.8kgとして、この月のペースを1年続けた場合の本数に換算した目安です。")}</p>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("カテゴリ別内訳")}</div>
        <div className="mt-2 flex flex-col gap-2">
          {catTotals.map((c) => (
            <div key={c.cat} className="flex items-center gap-2">
              <span className="w-20 shrink-0 text-xs text-slate-300">{t(c.cat)}</span>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-900">
                <div className="h-full bg-emerald-500" style={{ width: `${total > 0 ? Math.max(2, (c.sum / total) * 100) : 0}%` }} />
              </div>
              <span className="w-24 shrink-0 text-right font-mono text-xs">{fmtN(c.sum)} kg（{total > 0 ? fmtN((c.sum / total) * 100, 0) : 0}%）</span>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{editingId !== null ? t("記録を編集") : t("活動を記録する")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("日付")}<input className={IN} type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} /></label>
          <label className={LBL}>{t("活動")}
            <select className={`${IN} w-auto`} value={form.factorId} onChange={(e) => setForm((f) => ({ ...f, factorId: e.target.value }))}>
              {CO2_FACTORS.map((f) => <option key={f.id} value={f.id}>{t(f.label)}（{f.factor} kg/{f.unit}）</option>)}
            </select>
          </label>
          <label className={LBL}>{t("数量")}（{formFactor.unit}）<input className={`${IN} w-24`} type="number" min={0} step="any" value={form.qty} onChange={(e) => setForm((f) => ({ ...f, qty: e.target.value }))} /></label>
          <span className="font-mono text-sm text-emerald-300">→ {fmtN(formCo2)} kg-CO2</span>
          <button className={BTN} onClick={addRecord}>{editingId !== null ? t("更新する") : t("追加する")}</button>
          {editingId !== null && <button className={BTN2} onClick={cancelEdit}>{t("編集をやめる")}</button>}
          <button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>
        </div>
        <p className="mt-2 text-xs text-slate-500">{t("排出係数は目安です")}：{CO2_FACTORS.map((f) => `${t(f.label)} ${f.factor}`).join(" / ")}（kg-CO2/単位）</p>
      </div>
      {sorted.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <div className={SECT}>{t("この月の記録")}</div>
          {sorted.map((r) => { const f = factorById(r.factorId); return (
            <div key={r.id} className="flex items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-1.5 ring-1 ring-slate-700">
              <span className="text-xs text-slate-400">{r.date}</span>
              <span className="flex-1 text-sm">{t(f.label)}</span>
              <span className="text-xs text-slate-400">{fmtN(r.qty)} {f.unit}</span>
              <span className="font-mono text-sm">{fmtN(co2Of(r))} kg</span>
              <button className={BTN2} onClick={() => startEdit(r)}>{t("編集")}</button>
              <button className={BTN2} onClick={() => duplicateRecord(r)}>{t("コピー")}</button>
              <button className="text-rose-400" aria-label={t("削除")} onClick={() => { if (editingId === r.id) cancelEdit(); setRecords((p) => p.filter((x) => x.id !== r.id)); }}><LucideGlyph name="x" size={13} /></button>
            </div>
          ); })}
        </div>
      ) : (
        <p className="text-sm text-slate-400">{t("この月の記録はまだありません。活動を追加するか、サンプルを読み込んでください。")}</p>
      )}
    </div>
  );
}

/* ---------------- 光熱費記録 ---------------- */
interface BillRecord { id: number; ym: string; elecKwh: number; elecYen: number; gasM3: number; gasYen: number; waterM3: number; waterYen: number }
const billTotal = (r: BillRecord) => r.elecYen + r.gasYen + r.waterYen;
const emptyBillForm = { ym: thisYm(), elecKwh: "", elecYen: "", gasM3: "", gasYen: "", waterM3: "", waterYen: "" };

export function UtilitybillApp() {
  const [records, setRecords] = useLocal<BillRecord[]>("webos.utilitybill.records.v1", []);
  const [form, setForm] = useState(emptyBillForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [asc, setAsc] = useState(false);
  const sorted = useMemo(() => [...records].sort((a, b) => b.ym.localeCompare(a.ym)), [records]);
  const listRecs = useMemo(() => (asc ? [...sorted].reverse() : sorted), [sorted, asc]);
  const allTotal = useMemo(() => sorted.reduce((s, r) => s + billTotal(r), 0), [sorted]);
  const latest = sorted[0];
  const prev = latest ? records.find((r) => r.ym === shiftYm(latest.ym, -1)) : undefined;
  const lastYear = latest ? records.find((r) => r.ym === shiftYm(latest.ym, -12)) : undefined;
  const yearRecs = useMemo(() => (latest ? records.filter((r) => r.ym.startsWith(latest.ym.slice(0, 4))) : []), [records, latest]);
  const yearSum = (pick: (r: BillRecord) => number) => yearRecs.reduce((s, r) => s + pick(r), 0);
  const yearAvg = yearRecs.length > 0 ? yearSum(billTotal) / yearRecs.length : 0;
  const chart = useMemo(() => [...records].sort((a, b) => a.ym.localeCompare(b.ym)).slice(-12), [records]);
  const maxChart = Math.max(1, ...chart.map(billTotal));
  const unitPrice = (yen: number, use: number) => (use > 0 ? `${fmtN(yen / use)} ${t("円/単位")}` : "—");
  const summary = useMemo(() => [
    t("光熱費記録"),
    ...sorted.map((r) => `${r.ym}：${t("合計")} ${fmtYen(billTotal(r))}${t("円")}（${t("電気")} ${fmtYen(r.elecYen)}${t("円")} / ${t("ガス")} ${fmtYen(r.gasYen)}${t("円")} / ${t("水道")} ${fmtYen(r.waterYen)}${t("円")}）`),
  ].join("\n"), [sorted]);
  const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : 0; };
  const save = () => {
    if (!form.ym) return;
    const rec: BillRecord = { id: editingId ?? Date.now(), ym: form.ym, elecKwh: num(form.elecKwh), elecYen: num(form.elecYen), gasM3: num(form.gasM3), gasYen: num(form.gasYen), waterM3: num(form.waterM3), waterYen: num(form.waterYen) };
    setRecords((p) => (editingId !== null ? p.map((r) => (r.id === editingId ? rec : r)) : [...p.filter((r) => r.ym !== rec.ym), rec]));
    setEditingId(null);
    setForm(emptyBillForm);
  };
  const startEdit = (r: BillRecord) => {
    setEditingId(r.id);
    setForm({ ym: r.ym, elecKwh: String(r.elecKwh || ""), elecYen: String(r.elecYen || ""), gasM3: String(r.gasM3 || ""), gasYen: String(r.gasYen || ""), waterM3: String(r.waterM3 || ""), waterYen: String(r.waterYen || "") });
  };
  const copyToNextMonth = (r: BillRecord) => {
    setEditingId(null);
    setForm({ ym: shiftYm(r.ym, 1), elecKwh: String(r.elecKwh || ""), elecYen: String(r.elecYen || ""), gasM3: String(r.gasM3 || ""), gasYen: String(r.gasYen || ""), waterM3: String(r.waterM3 || ""), waterYen: String(r.waterYen || "") });
  };
  const loadSample = () => {
    const base = thisYm();
    const rows: BillRecord[] = [0, 1, 2, 3, 4, 5].map((i) => {
      const ym = shiftYm(base, -i);
      const elecKwh = 240 + i * 18; const gasM3 = 16 + i * 2; const waterM3 = 12 + (i % 3);
      return { id: Date.now() + i, ym, elecKwh, elecYen: Math.round(elecKwh * 31), gasM3, gasYen: Math.round(gasM3 * 175 + 1000), waterM3, waterYen: Math.round(waterM3 * 210 + 1200) };
    });
    setRecords((p) => [...p.filter((r) => !rows.some((x) => x.ym === r.ym)), ...rows]);
  };
  const numField = (label: string, key: keyof typeof form, unit: string) => (
    <label className={LBL}>{label}（{unit}）<input className={`${IN} w-24`} type="number" min={0} step="any" value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} /></label>
  );
  return (
    <div className={ROOT}>
      <Head icon="lightbulb" title={t("光熱費記録")} sub={t("電気・ガス・水道の使用量と料金を月ごとに記録")} acc="amber" />
      <p className="text-xs text-slate-400">{t("電気・ガス・水道の使用量と料金を月ごとに記録します。使用量あたりの単価や前月・前年同月との比較、年間の合計と推移を確認できます。汎用の家計簿とは別に、光熱費だけを細かく見るための記録です。データはこの端末に保存されます。")}</p>
      {latest && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Kpi k={`${t("最新月の合計")}（${latest.ym}）`} v={`${fmtYen(billTotal(latest))} ${t("円")}`} acc="amber" />
          <Kpi k={t("前月比")} v={prev ? `${billTotal(latest) - billTotal(prev) >= 0 ? "+" : ""}${fmtYen(billTotal(latest) - billTotal(prev))} ${t("円")}` : "—"} acc="amber" />
          <Kpi k={t("前年同月比")} v={lastYear ? `${billTotal(latest) - billTotal(lastYear) >= 0 ? "+" : ""}${fmtYen(billTotal(latest) - billTotal(lastYear))} ${t("円")}` : "—"} acc="amber" />
          <Kpi k={t("月の平均（年内）")} v={`${fmtYen(yearAvg)} ${t("円")}`} acc="amber" />
        </div>
      )}
      {latest && (
        <div className="grid grid-cols-3 gap-2">
          <Kpi k={`${t("電気")} ${t("単価")}`} v={unitPrice(latest.elecYen, latest.elecKwh)} acc="amber" />
          <Kpi k={`${t("ガス")} ${t("単価")}`} v={unitPrice(latest.gasYen, latest.gasM3)} acc="amber" />
          <Kpi k={`${t("水道")} ${t("単価")}`} v={unitPrice(latest.waterYen, latest.waterM3)} acc="amber" />
        </div>
      )}
      {chart.length > 0 && (
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
          <div className={SECT}>{t("直近12か月の料金推移")}</div>
          <div className="mt-2 flex h-28 items-end gap-1.5">
            {chart.map((r) => (
              <div key={r.id} className="flex flex-1 flex-col items-center gap-1" title={`${r.ym} ${fmtYen(billTotal(r))}`}>
                <span className="text-[10px] text-slate-400">{fmtYen(billTotal(r))}</span>
                <div className="w-full rounded-t bg-amber-500/80" style={{ height: `${Math.max(4, (billTotal(r) / maxChart) * 72)}px` }} />
                <span className="text-[10px] text-slate-500">{r.ym.slice(5)}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-400">{t("年間の合計")}：{t("電気")} {fmtYen(yearSum((r) => r.elecYen))}{t("円")}／{t("ガス")} {fmtYen(yearSum((r) => r.gasYen))}{t("円")}／{t("水道")} {fmtYen(yearSum((r) => r.waterYen))}{t("円")}</p>
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{editingId !== null ? t("記録を編集") : t("月を記録する")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("年月")}<input className={IN} type="month" value={form.ym} onChange={(e) => setForm((f) => ({ ...f, ym: e.target.value }))} /></label>
          {numField(t("電気使用量"), "elecKwh", "kWh")}
          {numField(t("電気料金"), "elecYen", t("円"))}
          {numField(t("ガス使用量"), "gasM3", "m3")}
          {numField(t("ガス料金"), "gasYen", t("円"))}
          {numField(t("水道使用量"), "waterM3", "m3")}
          {numField(t("水道料金"), "waterYen", t("円"))}
          <button className={BTN} onClick={save}>{editingId !== null ? t("更新する") : t("追加する")}</button>
          {editingId !== null && <button className={BTN2} onClick={() => { setEditingId(null); setForm(emptyBillForm); }}>{t("編集をやめる")}</button>}
          <button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>
          <CopyBtn text={summary} label={t("記録をテキストでコピー")} />
        </div>
        <p className="mt-1 text-xs text-slate-500">{t("同じ年月を追加すると、その月の記録は置き換わります。空欄は0として扱います。")}</p>
      </div>
      {sorted.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className={SECT}>{t("月別一覧")}</div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">{sorted.length}{t("件")}・{t("合計")} {fmtYen(allTotal)}{t("円")}</span>
              <button className={BTN2} onClick={() => setAsc((v) => !v)}>{t("並び替え")}：{asc ? t("古い順") : t("新しい順")}</button>
            </div>
          </div>
          {listRecs.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-1.5 ring-1 ring-slate-700">
              <span className="font-mono text-sm font-semibold">{r.ym}</span>
              <span className="flex-1 text-xs text-slate-400">{t("電気")} {fmtN(r.elecKwh, 0)}kWh・{fmtYen(r.elecYen)}{t("円")}　{t("ガス")} {fmtN(r.gasM3, 0)}m3・{fmtYen(r.gasYen)}{t("円")}　{t("水道")} {fmtN(r.waterM3, 0)}m3・{fmtYen(r.waterYen)}{t("円")}</span>
              <span className="font-mono text-sm">{fmtYen(billTotal(r))}{t("円")}</span>
              <button className={BTN2} onClick={() => copyToNextMonth(r)}>{t("コピー")}</button>
              <button className={BTN2} onClick={() => startEdit(r)}>{t("編集")}</button>
              <button className="text-rose-400" aria-label={t("削除")} onClick={() => setRecords((p) => p.filter((x) => x.id !== r.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-400">{t("記録がまだありません。検針票の数字を追加するか、サンプルを読み込んでください。")}</p>
      )}
    </div>
  );
}

/* ---------------- 会議コスト計算 ---------------- */
interface MeetRecord { id: number; at: string; sec: number; people: number; hourly: number; cost: number }
const fmtClock = (sec: number) => { const s = Math.max(0, Math.floor(sec)); return `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor((s % 3600) / 60))}:${pad2(s % 60)}`; };

export function MeetingcostApp() {
  const [settings, setSettings] = useLocal("webos.meetingcost.settings.v1", { people: 5, hourly: 2500 });
  const [history, setHistory] = useLocal<MeetRecord[]>("webos.meetingcost.history.v1", []);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const baseRef = useRef(0);
  const startRef = useRef(0);
  useEffect(() => {
    if (!running) return;
    startRef.current = Date.now();
    const id = setInterval(() => setElapsed(baseRef.current + (Date.now() - startRef.current) / 1000), 250);
    return () => { baseRef.current = baseRef.current + (Date.now() - startRef.current) / 1000; clearInterval(id); };
  }, [running]);
  const cost = (elapsed / 3600) * settings.hourly * settings.people;
  const perMin = (settings.hourly * settings.people) / 60;
  const nowYm = thisYm();
  const [viewYm, setViewYm] = useState(nowYm);
  const isThisMonth = viewYm === nowYm;
  const monthRecs = useMemo(() => history.filter((r) => r.at.startsWith(viewYm)), [history, viewYm]);
  const monthTotal = monthRecs.reduce((s, r) => s + r.cost, 0);
  const monthSec = monthRecs.reduce((s, r) => s + r.sec, 0);
  const avgCost = history.length > 0 ? history.reduce((s, r) => s + r.cost, 0) / history.length : 0;
  const summary = useMemo(() => [
    t("会議コスト計算"),
    `${isThisMonth ? t("今月の合計コスト") : `${viewYm} ${t("合計")}`}：${fmtYen(monthTotal)}${t("円")}（${monthRecs.length}${t("件")}）`,
    ...[...monthRecs].sort((a, b) => b.at.localeCompare(a.at)).map((r) => `${r.at.replace("T", " ")}：${fmtClock(r.sec)}／${r.people}${t("人")}／${fmtYen(r.cost)}${t("円")}`),
  ].join("\n"), [monthRecs, monthTotal, viewYm, isThisMonth]);
  const toggleRun = () => setRunning((v) => !v);
  const reset = () => { setRunning(false); baseRef.current = 0; setElapsed(0); };
  const finish = () => {
    if (elapsed < 1) return;
    const sec = Math.floor(elapsed);
    setHistory((p) => [{ id: Date.now(), at: `${todayStr()}T${pad2(new Date().getHours())}:${pad2(new Date().getMinutes())}`, sec, people: settings.people, hourly: settings.hourly, cost: (sec / 3600) * settings.hourly * settings.people }, ...p]);
    reset();
  };
  const salaryPresets: { label: string; hourly: number }[] = [
    { label: `${t("月給")}30${t("万円")}`, hourly: 1875 },
    { label: `${t("月給")}40${t("万円")}`, hourly: 2500 },
    { label: `${t("月給")}50${t("万円")}`, hourly: 3125 },
    { label: `${t("月給")}60${t("万円")}`, hourly: 3750 },
  ];
  return (
    <div className={ROOT}>
      <Head icon="banknote" title={t("会議コスト計算")} sub={t("会議の経過時間から累計の人件費をリアルタイム表示")} acc="violet" />
      <p className="text-xs text-slate-400">{t("参加人数と平均時給を設定して会議を始めると、経過時間に合わせて累計の人件費が秒単位で増えていきます。終わった会議は履歴に保存でき、月の合計や会議あたりの平均を確認できます。設定と履歴はこの端末に保存されます。")}</p>
      <div className="rounded-2xl bg-slate-800/60 p-4 ring-1 ring-slate-700">
        <div className="text-center font-mono text-4xl font-bold tracking-wider">{fmtClock(elapsed)}</div>
        <div className="mt-1 text-center font-mono text-3xl font-semibold text-violet-300">¥{fmtYen(cost)}</div>
        <div className="mt-1 text-center text-xs text-slate-400">{t("1分あたり")} {fmtYen(perMin)} {t("円")}／{settings.people}{t("人")} × {fmtYen(settings.hourly)}{t("円/時")}</div>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button className={BTN} onClick={toggleRun}>{running ? t("一時停止") : elapsed > 0 ? t("再開する") : t("開始する")}</button>
          <button className={BTN2} onClick={reset} disabled={elapsed === 0 && !running}>{t("リセット")}</button>
          <button className={BTN2} onClick={finish} disabled={elapsed < 1}>{t("終了して履歴に保存")}</button>
        </div>
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("参加者と時給の設定")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("参加人数")}<input className={`${IN} w-24`} type="number" min={1} max={200} value={settings.people} onChange={(e) => setSettings((s) => ({ ...s, people: Math.max(1, parseInt(e.target.value) || 1) }))} /></label>
          <label className={LBL}>{t("平均時給（円）")}<input className={`${IN} w-28`} type="number" min={0} step={50} value={settings.hourly} onChange={(e) => setSettings((s) => ({ ...s, hourly: Math.max(0, parseInt(e.target.value) || 0) }))} /></label>
          <span className="text-xs text-slate-400">{t("月給からの換算（月160時間として）")}：</span>
          {salaryPresets.map((p) => (
            <button key={p.label} className={`rounded-full px-2.5 py-1 text-xs ring-1 ${settings.hourly === p.hourly ? "bg-violet-600 text-white ring-violet-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setSettings((s) => ({ ...s, hourly: p.hourly }))}>{p.label}（{fmtYen(p.hourly)}{t("円/時")}）</button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN2} onClick={() => setViewYm(shiftYm(viewYm, -1))}>{t("前月")}</button>
        <button className={BTN2} onClick={() => setViewYm(shiftYm(viewYm, 1))}>{t("翌月")}</button>
        <button className={BTN2} onClick={() => setViewYm(nowYm)}>{t("今月")}</button>
        <span className="font-mono text-sm text-slate-300">{viewYm}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={isThisMonth ? t("今月の合計コスト") : `${viewYm} ${t("合計")}`} v={`${fmtYen(monthTotal)} ${t("円")}`} acc="violet" />
        <Kpi k={isThisMonth ? t("今月の会議数") : viewYm} v={`${monthRecs.length} ${t("件")}`} acc="violet" />
        <Kpi k={isThisMonth ? `${t("今月")} ${t("合計時間")}` : t("合計時間")} v={fmtClock(monthSec)} acc="violet" />
        <Kpi k={t("会議あたり平均")} v={`${fmtYen(avgCost)} ${t("円")}`} acc="violet" />
      </div>
      {history.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className={SECT}>{t("会議の履歴")}</div>
            <div className="flex items-center gap-2">
              <CopyBtn text={summary} label={t("履歴をテキストでコピー")} />
              <button className={BTN2} onClick={() => setHistory([])}>{t("履歴をすべて消す")}</button>
            </div>
          </div>
          {monthRecs.length === 0 && <p className="text-sm text-slate-400">{t("履歴はまだありません。会議を終了すると、ここに保存されます。")}</p>}
          {[...monthRecs].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20).map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-1.5 ring-1 ring-slate-700">
              <span className="text-xs text-slate-400">{r.at.replace("T", " ")}</span>
              <span className="font-mono text-sm">{fmtClock(r.sec)}</span>
              <span className="text-xs text-slate-400">{r.people}{t("人")} × {fmtYen(r.hourly)}{t("円/時")}</span>
              <span className="flex-1 text-right font-mono text-sm">{fmtYen(r.cost)}{t("円")}</span>
              <button className="text-rose-400" aria-label={t("削除")} onClick={() => setHistory((p) => p.filter((x) => x.id !== r.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-400">{t("履歴はまだありません。会議を終了すると、ここに保存されます。")}</p>
      )}
    </div>
  );
}
