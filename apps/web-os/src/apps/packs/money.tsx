import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { AppHeader, BTN, BTN2, CARD as KIT_CARD, H, IN, LBL, ROOT, SECT as KIT_SECT, SEL, Switch, Tabs, useLocal, yen } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

import { t } from "../../lib/i18n";
import "../i18n/pack-money";
import { I18nText } from "../../components/I18nText";
/* 結果コピー（money pack 共通） */
function CopyResult({ text, label = t("結果をコピー") }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch { /* clipboard unavailable */ }
  };
  return <button className={BTN2} onClick={copy}>{done ? <I18nText jp={"コピーしました"} /> : label}</button>;
}

/* 統計サマリーカード＋セクションカード（money pack 共通の見せ方） */
const STATGRID = "grid grid-cols-2 gap-3 sm:grid-cols-4";
/* D00: money-pack CARD/CARDT now build on the shared WebUI kit (light/dark). */
const CARD = KIT_CARD + " flex flex-col gap-3";
const CARDT = KIT_SECT;
function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "rose" | "emerald" | "sky" | "amber" }) {
  const color = tone === "rose" ? "text-rose-600 dark:text-rose-300" : tone === "emerald" ? "text-emerald-600 dark:text-emerald-300" : tone === "sky" ? "text-sky-600 dark:text-sky-300" : tone === "amber" ? "text-amber-600 dark:text-amber-300" : "";
  return (
    <div className="rounded-2xl bg-white px-3.5 py-3 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800/60 dark:shadow-none dark:ring-slate-700/60">
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
      <div className={`truncate text-lg font-bold leading-tight tabular-nums ${color}`}>{value}</div>
      {sub && <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">{sub}</div>}
    </div>
  );
}
function Bar({ pct, tone = "sky" }: { pct: number; tone?: "sky" | "emerald" | "rose" | "amber" }) {
  const c = tone === "emerald" ? "bg-emerald-500" : tone === "rose" ? "bg-rose-500" : tone === "amber" ? "bg-amber-500" : "bg-sky-500";
  return <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"><div className={`h-full rounded-full transition-all duration-200 ${c}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></div>;
}

/* ---------------- 家計簿 ---------------- */
interface Exp { id: number; date: string; cat: string; memo: string; amount: number; kind?: "out" | "in" }
/* カテゴリ名は描画時に解決する（モジュールスコープで t() を呼ぶと言語が固定化されるため） */
function catList(): string[] {
  return [t("食費"), t("交通"), t("住居"), t("光熱費"), t("通信"), t("娯楽"), t("医療"), t("教育"), t("その他")];
}
export function ExpenseApp() {
  const [items, setItems] = useLocal<Exp[]>("webos.expense.items", []);
  const [budget, setBudget] = useLocal("webos.expense.budget", "");
  const [catBudgets, setCatBudgets] = useLocal<Record<string, string>>("webos.expense.catbudgets", {});
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [day, setDay] = useState(() => String(new Date().getDate()));
  const [cat, setCat] = useState(() => catList()[0]);
  const [memo, setMemo] = useState("");
  const [amount, setAmount] = useState("");
  const [kind, setKind] = useState<"out" | "in">("out");
  const [msg, setMsg] = useState("");
  const [editId, setEditId] = useState<number | null>(null);
  const [view, setView] = useState<"month" | "year">("month");
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [kindFilter, setKindFilter] = useState<"all" | "out" | "in">("all");
  const [sort, setSort] = useState<"date" | "amount">("date");
  const [listLimit, setListLimit] = useState(50);
  const [showCatBudget, setShowCatBudget] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const cats = catList();
  const shown = useMemo(() => items.filter((i) => i.date.startsWith(month)), [items, month]);
  const outTotal = shown.filter((i) => i.kind !== "in").reduce((s, i) => s + i.amount, 0);
  const inTotal = shown.filter((i) => i.kind === "in").reduce((s, i) => s + i.amount, 0);
  const total = outTotal;
  const prevMonth = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(y, (m ?? 1) - 2, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }, [month]);
  const prevTotal = items.filter((i) => i.date.startsWith(prevMonth) && i.kind !== "in").reduce((s, i) => s + i.amount, 0);
  const allOut = items.filter((i) => i.kind !== "in").reduce((s, i) => s + i.amount, 0);
  const allIn = items.filter((i) => i.kind === "in").reduce((s, i) => s + i.amount, 0);
  const budgetN = Math.max(0, parseFloat(budget) || 0);
  const daysInMonth = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    return new Date(y || 2000, m || 1, 0).getDate();
  }, [month]);
  const isCurMonth = month === new Date().toISOString().slice(0, 7);
  const elapsedDays = isCurMonth ? new Date().getDate() : daysInMonth;
  const dailyAvg = elapsedDays > 0 ? outTotal / elapsedDays : 0;
  const filtered = useMemo(() => {
    let list = shown.filter((i) =>
      (catFilter === "all" || i.cat === catFilter) &&
      (kindFilter === "all" || (kindFilter === "in") === (i.kind === "in")) &&
      (query.trim() === "" || i.memo.includes(query.trim()) || i.cat.includes(query.trim())));
    if (sort === "amount") list = [...list].sort((a, b) => b.amount - a.amount);
    return list;
  }, [shown, catFilter, kindFilter, query, sort]);
  /* 絞り込み条件が変わったら表示件数を初期値に戻す（一覧が50件で切れていることに気づけるよう件数も出す） */
  useEffect(() => { setListLimit(50); }, [month, query, catFilter, kindFilter, sort]);
  const byDay = useMemo(() => {
    const m = new Map<string, { out: number; inn: number }>();
    for (const i of shown) {
      const e = m.get(i.date) ?? { out: 0, inn: 0 };
      if (i.kind === "in") e.inn += i.amount; else e.out += i.amount;
      m.set(i.date, e);
    }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [shown]);
  const yearData = useMemo(() => {
    const y = month.slice(0, 4);
    const rows: { ym: string; out: number; inn: number }[] = [];
    for (let m = 1; m <= 12; m++) {
      const ym = `${y}-${String(m).padStart(2, "0")}`;
      const its = items.filter((i) => i.date.startsWith(ym));
      rows.push({ ym, out: its.filter((i) => i.kind !== "in").reduce((s, i) => s + i.amount, 0), inn: its.filter((i) => i.kind === "in").reduce((s, i) => s + i.amount, 0) });
    }
    return rows;
  }, [items, month]);
  const yearOut = yearData.reduce((s, r) => s + r.out, 0);
  const yearIn = yearData.reduce((s, r) => s + r.inn, 0);
  const freqMemos = useMemo(() => {
    const m = new Map<string, { count: number; cat: string; amount: number }>();
    for (const i of items) {
      const e = m.get(i.memo);
      if (e) { e.count++; } else m.set(i.memo, { count: 1, cat: i.cat, amount: i.amount });
    }
    return [...m.entries()].filter(([, v]) => v.count >= 2).sort((a, b) => b[1].count - a[1].count).slice(0, 6);
  }, [items]);
  const exportCsv = () => {
    const rows = [[t("日付"), t("カテゴリ"), t("メモ"), t("金額"), t("種別")], ...shown.map((i) => [i.date, i.cat, i.memo, String(i.amount), i.kind === "in" ? t("収入") : t("支出")])];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv" }));
    a.download = `expense-${month}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const importCsv = async (f: File) => {
    const text = await f.text();
    const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
    const added: Exp[] = [];
    lines.forEach((line, idx) => {
      const cells: string[] = [];
      let cur = "", inQ = false;
      for (let k = 0; k < line.length; k++) {
        const ch = line[k];
        if (inQ) {
          if (ch === '"') { if (line[k + 1] === '"') { cur += '"'; k++; } else inQ = false; }
          else cur += ch;
        } else if (ch === '"') inQ = true;
        else if (ch === ",") { cells.push(cur); cur = ""; }
        else cur += ch;
      }
      cells.push(cur);
      const [d, c, mm, am, kd] = cells;
      const amt = parseFloat(am ?? "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d ?? "") || !amt || amt <= 0) return;
      added.push({ id: Date.now() + idx, date: d, cat: c || cats[cats.length - 1], memo: mm || c || "", amount: amt, kind: kd === t("収入") || kd === "in" ? "in" : "out" });
    });
    if (added.length) {
      setItems((p) => [...added, ...p].sort((x, y) => y.date.localeCompare(x.date) || y.id - x.id));
      setMsg(t("{count}件を読み込みました", { count: added.length }));
    } else setMsg(t("読み込める行がありませんでした"));
  };
  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of shown) if (i.kind !== "in") m.set(i.cat, (m.get(i.cat) ?? 0) + i.amount);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [shown]);
  const save = () => {
    const a = parseFloat(amount);
    if (!a || a <= 0) { setMsg(t("金額は0より大きい数で入力してください")); return; }
    const d = Math.min(daysInMonth, Math.max(1, parseInt(day) || new Date().getDate()));
    setMsg("");
    if (editId !== null) {
      setItems((p) => p.map((x) => x.id === editId ? { ...x, date: `${month}-${String(d).padStart(2, "0")}`, cat, memo: memo || cat, amount: a, kind } : x)
        .sort((x, y) => y.date.localeCompare(x.date) || y.id - x.id));
      setEditId(null);
    } else {
      setItems((p) => [{ id: Date.now(), date: `${month}-${String(d).padStart(2, "0")}`, cat, memo: memo || cat, amount: a, kind }, ...p].sort((x, y) => y.date.localeCompare(x.date) || y.id - x.id));
    }
    setMemo(""); setAmount("");
  };
  const startEdit = (i: Exp) => {
    setEditId(i.id);
    setMonth(i.date.slice(0, 7)); setDay(String(parseInt(i.date.slice(8)) || 1));
    setCat(i.cat); setMemo(i.memo); setAmount(String(i.amount)); setKind(i.kind === "in" ? "in" : "out");
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("家計簿")} />
      <div className={STATGRID}>
        <Stat label={t("支出合計")} value={yen(outTotal)} sub={prevTotal > 0 ? `${t("前月")} ${yen(prevTotal)}（${outTotal >= prevTotal ? "+" : ""}${yen(outTotal - prevTotal)}）` : `${shown.length}${t("件")}`} tone="rose" />
        <Stat label={t("収入合計")} value={yen(inTotal)} tone="emerald" />
        <Stat label={t("収支")} value={yen(inTotal - outTotal)} tone={inTotal - outTotal >= 0 ? "emerald" : "rose"} />
        <Stat label={t("1日平均の支出")} value={yen(dailyAvg)} sub={budgetN > 0 ? `${t("予算残り")} ${yen(budgetN - outTotal)}` : t("全期間の支出 {amount}", { amount: yen(allOut) })} tone="sky" />
      </div>
      {budgetN > 0 && (
        <div className={CARD}>
          <div className="flex items-center justify-between text-sm">
            <span className={CARDT}>{t("今月の予算")}</span>
            <span>{yen(outTotal)} / {yen(budgetN)}（{Math.round((outTotal / budgetN) * 100)}%）</span>
          </div>
          <Bar pct={(outTotal / budgetN) * 100} tone={outTotal > budgetN ? "rose" : outTotal / budgetN > 0.8 ? "amber" : "emerald"} />
          {outTotal > budgetN
            ? <p className="text-sm text-rose-600 dark:text-rose-300">{t("予算を {amount} 超過しています", { amount: yen(outTotal - budgetN) })}</p>
            : <p className="text-sm text-slate-500 dark:text-slate-400">{t("あと {amount} 使えます", { amount: yen(budgetN - outTotal) })}</p>}
        </div>
      )}
      <div className={CARD}>
        <div className={CARDT}>{editId !== null ? t("記録を編集") : t("記録を追加")}</div>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("月")}<input type="month" className={IN} value={month} onChange={(e) => setMonth(e.target.value)} /></label>
          <label className={LBL}>{t("日")}<input className={IN} type="number" min={1} max={31} value={day} onChange={(e) => setDay(e.target.value)} /></label>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t("種別")}</span>
            <Tabs
              items={[{ value: "out", label: t("支出") }, { value: "in", label: t("収入") }]}
              value={kind}
              onChange={(v) => setKind(v)}
            />
          </div>
          <label className={LBL}>{t("カテゴリ")}<select className={SEL} value={cat} onChange={(e) => setCat(e.target.value)}>{cats.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className={LBL}>{t("メモ")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t("スーパー")} /></label>
          <label className={LBL}>{t("金額")}<input className={IN} type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1200" /></label>
          <button className={BTN} onClick={save}>{editId !== null ? t("保存") : t("追加")}</button>
          {editId !== null && <button className={BTN2} onClick={() => { setEditId(null); setMemo(""); setAmount(""); }}>{t("キャンセル")}</button>}
        </div>
        {freqMemos.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t("よく使うメモ")}</span>
            {freqMemos.map(([m, v]) => (
              <button key={m} className={BTN2} onClick={() => { setMemo(m); setCat(v.cat); setAmount(String(v.amount)); }}>{m}</button>
            ))}
          </div>
        )}
        {msg && <p className="text-sm text-rose-600 dark:text-rose-300">{msg}</p>}
      </div>
      <div className={CARD}>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("月予算（円）")}<input className={IN} type="number" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="200000" /></label>
          <label className={LBL}>{t("検索")}<input className={IN} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("メモで検索")} /></label>
          <label className={LBL}>{t("カテゴリで絞り込み")}<select className={SEL} value={catFilter} onChange={(e) => setCatFilter(e.target.value)}><option value="all">{t("すべて")}</option>{cats.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
          <label className={LBL}>{t("種別で絞り込み")}<select className={SEL} value={kindFilter} onChange={(e) => setKindFilter(e.target.value as "all" | "out" | "in")}><option value="all">{t("すべて")}</option><option value="out">{t("支出")}</option><option value="in">{t("収入")}</option></select></label>
          <label className={LBL}>{t("並び替え")}<select className={SEL} value={sort} onChange={(e) => setSort(e.target.value as "date" | "amount")}><option value="date">{t("日付順")}</option><option value="amount">{t("金額順")}</option></select></label>
          <Tabs
            items={[{ value: "month", label: t("月表示") }, { value: "year", label: t("年表示") }]}
            value={view}
            onChange={(v) => setView(v)}
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {shown.length > 0 && <button className={BTN2} onClick={exportCsv}>{t("CSVで書き出す")}</button>}
          <button className={BTN2} onClick={() => fileRef.current?.click()}>{t("CSVを読み込む")}</button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); e.target.value = ""; }} />
          <button className={BTN2} onClick={() => setShowCatBudget((v) => !v)}>{t("カテゴリ別予算")}</button>
          <span className="self-center text-xs text-slate-500">{t("全期間")}{t("支出")} {yen(allOut)}／{t("収入")} {yen(allIn)}</span>
        </div>
        {showCatBudget && (
          <div className="flex flex-col gap-1">
            {cats.map((c) => (
              <label key={c} className="flex items-center gap-2 text-sm">
                <span className="w-16">{c}</span>
                <input className={`${IN} w-32`} type="number" value={catBudgets[c] ?? ""} onChange={(e) => setCatBudgets((p) => ({ ...p, [c]: e.target.value }))} placeholder={t("予算なし")} />
                {catBudgets[c] && <span className="text-xs text-slate-500 dark:text-slate-400">{yen(byCat.find(([k]) => k === c)?.[1] ?? 0)} / {yen(parseFloat(catBudgets[c]) || 0)}</span>}
              </label>
            ))}
          </div>
        )}
      </div>
      {view === "year" ? (
        <div className={CARD}>
          <div className={CARDT}>{month.slice(0, 4)}{t("年の月別合計")}（{t("支出")} {yen(yearOut)}／{t("収入")} {yen(yearIn)}）</div>
          <div className="flex flex-col gap-1">
            {yearData.map((r) => (
              <button key={r.ym} className="flex min-h-10 items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-sm transition hover:bg-slate-50 dark:hover:bg-white/5" onClick={() => { setMonth(r.ym); setView("month"); }}>
                <span className="w-14">{r.ym.slice(5)}{t("月")}</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-900"><div className="h-full rounded-full bg-rose-400" style={{ width: `${yearOut ? Math.max(0, (r.out / yearOut) * 100) : 0}%` }} /></div>
                <span className="tabular-nums">{yen(r.out)}</span>
                {r.inn > 0 && <span className="text-emerald-600 dark:text-emerald-300">+{yen(r.inn)}</span>}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          {byCat.length > 0 && (
            <div className={CARD}>
              <div className={CARDT}>{t("カテゴリ別の支出")}</div>
              <div className="flex flex-col gap-1">
                {byCat.map(([c, v]) => {
                  const cb = parseFloat(catBudgets[c] ?? "") || 0;
                  return (
                    <div key={c} className="flex items-center gap-2 text-sm">
                      <span className="w-16">{c}</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-900"><div className={`h-full rounded-full ${cb > 0 && v > cb ? "bg-rose-500" : "bg-sky-500"}`} style={{ width: `${total ? Math.max(4, (v / total) * 100) : 4}%` }} /></div>
                      <span className="tabular-nums">{yen(v)}</span>
                      {cb > 0 && <span className={`text-xs ${v > cb ? "text-rose-600 dark:text-rose-300" : "text-slate-500 dark:text-slate-400"}`}>/ {yen(cb)}</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {byDay.length > 0 && (
            <div className={CARD}>
              <div className={CARDT}>{t("日別合計")}</div>
              <div className="flex max-h-40 flex-col gap-0.5 overflow-auto">
                {byDay.map(([d, v]) => (
                  <div key={d} className="flex min-h-9 items-center justify-between rounded-[10px] px-2.5 py-1.5 text-sm transition hover:bg-slate-50 dark:hover:bg-white/5"><span>{d.slice(5)}</span><span className="tabular-nums">{v.inn > 0 && <span className="mr-2 text-emerald-600 dark:text-emerald-300">+{yen(v.inn)}</span>}{yen(v.out)}</span></div>
                ))}
              </div>
            </div>
          )}
          {shown.length === 0 && <p className="text-sm text-slate-500">{t("この月の記録はまだありません。")}</p>}
          {shown.length > 0 && filtered.length === 0 && <p className="text-sm text-slate-500">{t("条件に合う記録がありません。")}</p>}
          {filtered.length > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">{Math.min(listLimit, filtered.length)} / {filtered.length}{t("件")}</p>}
          <div className="flex flex-col gap-1">
            {filtered.slice(0, listLimit).map((i) => (
              <div key={i.id} className="flex min-h-10 items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-sm ring-1 ring-slate-200 transition hover:bg-slate-50 dark:ring-slate-700/60 dark:hover:bg-white/5">
                <span className="text-slate-500 dark:text-slate-400">{i.date.slice(5)}</span><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 dark:bg-white/10 dark:text-slate-200 dark:ring-white/10">{i.cat}</span>
                <span className="flex-1 truncate">{i.memo}</span>
                <span className={`tabular-nums ${i.kind === "in" ? "text-emerald-600 dark:text-emerald-300" : ""}`}>{i.kind === "in" ? "+" : ""}{yen(i.amount)}</span>
                <button className="text-sky-600 hover:underline dark:text-sky-300" onClick={() => startEdit(i)}>{t("編集")}</button>
                <button className="text-rose-500 hover:underline dark:text-rose-400" onClick={() => setItems((p) => p.filter((x) => x.id !== i.id))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
          {filtered.length > listLimit && <button className={BTN2} onClick={() => setListLimit((v) => v + 50)}>{t("もっと見る")}</button>}
        </>
      )}
    </div>
  );
}

/* ---------------- ローン計算 ---------------- */
interface LoanRow { m: number; pay: number; prin: number; intr: number; bal: number }
function loanSchedule(P: number, ratePct: number, months: number, mode: "equal" | "principal", extra: number, bonus: number, rateChange?: { afterMonth: number; ratePct: number }): LoanRow[] {
  const rows: LoanRow[] = [];
  let bal = P;
  let mr = (ratePct / 100) / 12;
  const basePay = mode === "equal"
    ? (mr === 0 ? P / Math.max(1, months) : (P * mr * Math.pow(1 + mr, months)) / (Math.pow(1 + mr, months) - 1))
    : 0;
  const prinBase = P / Math.max(1, months);
  for (let m = 1; m <= months && bal > 0.5; m++) {
    if (rateChange && m === rateChange.afterMonth + 1) mr = (rateChange.ratePct / 100) / 12;
    const intr = bal * mr;
    let prin = mode === "equal" ? basePay - intr : prinBase;
    let pay = intr + prin;
    // ボーナス払い（6か月ごと）と毎月の繰上を元金へ追加
    const bonusNow = bonus > 0 && m % 6 === 0 ? bonus : 0;
    prin += extra + bonusNow;
    pay += extra + bonusNow;
    if (prin >= bal) { pay = bal + intr; prin = bal; }
    bal -= prin;
    rows.push({ m, pay, prin, intr, bal: Math.max(0, bal) });
  }
  return rows;
}
export function LoanApp() {
  const phone = usePhoneLayout();
  const [form, setForm] = useLocal("webos.loan.v1", { principal: "30000000", rate: "1.0", years: "35" });
  const { principal, rate, years } = form;
  const [mode, setMode] = useState<"equal" | "principal">("equal");
  const [extra, setExtra] = useState("");
  const [bonus, setBonus] = useState("");
  const [startYm, setStartYm] = useState(() => new Date().toISOString().slice(0, 7));
  const [income, setIncome] = useState("");
  const [price, setPrice] = useState("");
  const [down, setDown] = useState("");
  const [targetPay, setTargetPay] = useState("");
  const [rateB, setRateB] = useState("1.5");
  const [yearsB, setYearsB] = useState("25");
  const [changeAfter, setChangeAfter] = useState("");
  const [newRate, setNewRate] = useState("");
  const [schedMode, setSchedMode] = useState<"month" | "year">("year");
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((p) => ({ ...p, [k]: e.target.value }));
  const P = parseFloat(principal) || 0, rateN = parseFloat(rate) || 0, monthsN = Math.max(0, Math.round((parseFloat(years) || 0) * 12));
  const rc = changeAfter !== "" && newRate !== "" ? { afterMonth: Math.round((parseFloat(changeAfter) || 0) * 12), ratePct: parseFloat(newRate) || 0 } : undefined;
  const rows = useMemo(() => (P > 0 && monthsN > 0 ? loanSchedule(P, rateN, monthsN, mode, 0, 0, rc) : []), [P, rateN, monthsN, mode, rc]);
  const rowsExtra = useMemo(() => (P > 0 && monthsN > 0 && ((parseFloat(extra) || 0) > 0 || (parseFloat(bonus) || 0) > 0) ? loanSchedule(P, rateN, monthsN, mode, parseFloat(extra) || 0, parseFloat(bonus) || 0, rc) : []), [P, rateN, monthsN, mode, extra, bonus, rc]);
  const rowsB = useMemo(() => (P > 0 ? loanSchedule(P, parseFloat(rateB) || 0, Math.max(1, Math.round((parseFloat(yearsB) || 0) * 12)), mode, 0, 0) : []), [P, rateB, yearsB, mode]);
  const sum = (rs: LoanRow[]) => ({ total: rs.reduce((s, r) => s + r.pay, 0), intr: rs.reduce((s, r) => s + r.intr, 0), months: rs.length, firstPay: rs[0]?.pay ?? 0, lastPay: rs[rs.length - 1]?.pay ?? 0 });
  const r = rows.length ? sum(rows) : null;
  const rE = rowsExtra.length ? sum(rowsExtra) : null;
  const rB = rowsB.length ? sum(rowsB) : null;
  const yearly = useMemo(() => {
    const out: { y: number; pay: number; prin: number; intr: number; bal: number }[] = [];
    for (const row of rows) {
      if (row.m % 12 === 0 || row.m === rows.length) {
        const slice = rows.slice(Math.max(0, row.m - 12), row.m);
        out.push({ y: Math.ceil(row.m / 12), pay: slice.reduce((s, x) => s + x.pay, 0), prin: slice.reduce((s, x) => s + x.prin, 0), intr: slice.reduce((s, x) => s + x.intr, 0), bal: row.bal });
      }
    }
    return out;
  }, [rows]);
  const payoff = useMemo(() => {
    if (!r) return "";
    const [y, m] = startYm.split("-").map(Number);
    const d = new Date((y || 2000), (m || 1) - 1 + r.months - 1, 1);
    return t("{year}年{month}月", { year: d.getFullYear(), month: d.getMonth() + 1 });
  }, [r, startYm]);
  const maxPrincipal = useMemo(() => {
    const tp = parseFloat(targetPay) || 0;
    if (!tp || !monthsN) return 0;
    const mr = (rateN / 100) / 12;
    return mr === 0 ? tp * monthsN : (tp * (Math.pow(1 + mr, monthsN) - 1)) / (mr * Math.pow(1 + mr, monthsN));
  }, [targetPay, rateN, monthsN]);
  const burden = income && r ? ((r.firstPay * 12) / (parseFloat(income) || 1)) * 100 : null;
  const exportSchedCsv = () => {
    if (!rows.length) return;
    const lines = [[t("回"), t("返済額"), t("元金"), t("利息"), t("残高")], ...rows.map((row) => [String(row.m), String(Math.round(row.pay)), String(Math.round(row.prin)), String(Math.round(row.intr)), String(Math.round(row.bal))])];
    const csv = lines.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv" }));
    a.download = "loan-schedule.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("ローン返済計算（元利均等）")} />
      <div className={CARD}>
        <div className="flex gap-1">
          <Tabs value={mode} onChange={(v) => setMode(v as typeof mode)} items={[{ value: "equal", label: t("元利均等") }, { value: "principal", label: t("元金均等") }]} />
        </div>
        <div className={`grid max-w-md gap-2 ${phone ? "grid-cols-1" : "grid-cols-3"}`}>
          <label className={LBL}>{t("借入額（円）")}<input className={IN} type="number" value={principal} onChange={set("principal")} /></label>
          <label className={LBL}>{t("年利（%）")}<input className={IN} type="number" step="0.1" value={rate} onChange={set("rate")} /></label>
          <label className={LBL}>{t("期間（年）")}<input className={IN} type="number" value={years} onChange={set("years")} /></label>
        </div>
        <div className="flex flex-wrap gap-1">
          {[10000000, 20000000, 30000000, 50000000].map((v) => (
            <button key={v} className={BTN2} onClick={() => setForm((p) => ({ ...p, principal: String(v) }))}>{v / 10000}{t("万円")}</button>
          ))}
          <span className="self-center text-xs text-slate-500">{t("入力は自動保存されます")}</span>
        </div>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("物件価格（円）")}<input className={IN} type="number" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
          <label className={LBL}>{t("頭金（円）")}<input className={IN} type="number" value={down} onChange={(e) => setDown(e.target.value)} /></label>
          <button className={BTN2} onClick={() => { const v = Math.max(0, (parseFloat(price) || 0) - (parseFloat(down) || 0)); if (v > 0) setForm((p) => ({ ...p, principal: String(v) })); }}>{t("借入額に反映")}</button>
          <label className={LBL}>{t("返済開始月")}<input type="month" className={IN} value={startYm} onChange={(e) => setStartYm(e.target.value)} /></label>
        </div>
      </div>
      {!r && <p className="text-sm text-rose-300">{t("借入額と期間（年）を入力してください（0は不可）。")}</p>}
      {r && (
        <>
          <div className={STATGRID}>
            <Stat label={mode === "equal" ? t("毎月の返済額") : t("初回の返済額")} value={yen(r.firstPay)} sub={mode === "principal" ? `${t("最終回")} ${yen(r.lastPay)}` : `${t("完済")} ${payoff}`} tone="sky" />
            <Stat label={t("総返済額")} value={yen(r.total)} />
            <Stat label={t("利息合計")} value={yen(r.intr)} sub={`${t("利息の割合")} ${r.total ? Math.round((r.intr / r.total) * 100) : 0}%`} tone="rose" />
            <Stat label={t("返済回数")} value={t("{months}回", { months: r.months })} sub={burden !== null ? `${t("返済負担率")} ${burden.toFixed(1)}%` : payoff} />
          </div>
          <div className={CARD}>
            <div className={CARDT}>{t("総返済額の内訳")}</div>
            <div className="flex h-4 overflow-hidden rounded">
              <div className="h-full bg-sky-500" style={{ width: `${r.total ? (P / r.total) * 100 : 0}%` }} />
              <div className="h-full bg-rose-400" style={{ width: `${r.total ? (r.intr / r.total) * 100 : 0}%` }} />
            </div>
            <div className="flex gap-4 text-xs text-slate-500 dark:text-slate-400"><span>■ {t("元金")} {yen(P)}</span><span>■ {t("利息")} {yen(r.intr)}</span></div>
            <CopyResult text={t("ローン返済計算（元利均等）\n借入額 {principal}／年利 {rate}%／期間 {years}年\n毎月の返済額 {monthly}\n総返済額 {total}（利息 {interest}）", { "principal": yen(P), "rate": rate, "years": years, "monthly": yen(r.firstPay), "total": yen(r.total), "interest": yen(r.intr) })} />
          </div>
          <div className={CARD}>
            <div className={CARDT}>{t("繰上返済・ボーナス払いの試算")}</div>
            <div className="flex flex-wrap items-end gap-2 phone-stack">
              <label className={LBL}>{t("毎月の繰上返済（円）")}<input className={IN} type="number" value={extra} onChange={(e) => setExtra(e.target.value)} /></label>
              <label className={LBL}>{t("ボーナス払い（年2回・1回分、円）")}<input className={IN} type="number" value={bonus} onChange={(e) => setBonus(e.target.value)} /></label>
              <label className={LBL}>{t("年収（円）")}<input className={IN} type="number" value={income} onChange={(e) => setIncome(e.target.value)} /></label>
            </div>
            {rE
              ? <p className="text-sm">{t("期間は {months} か月短縮、利息は {amount} 減ります", { months: r.months - rE.months, amount: yen(r.intr - rE.intr) })}</p>
              : <p className="text-sm text-slate-500 dark:text-slate-400">{t("繰上返済かボーナス払いを入力すると効果を表示します")}</p>}
            {burden !== null && <p className="text-sm text-slate-500 dark:text-slate-400">{t("返済負担率（年間返済額÷年収）")}：{burden.toFixed(1)}%</p>}
          </div>
          <div className={CARD}>
            <div className={CARDT}>{t("金利が途中で変わる場合")}</div>
            <div className="flex flex-wrap items-end gap-2 phone-stack">
              <label className={LBL}>{t("何年後に")}<input className={IN} type="number" value={changeAfter} onChange={(e) => setChangeAfter(e.target.value)} /></label>
              <label className={LBL}>{t("新しい年利（%）")}<input className={IN} type="number" step="0.1" value={newRate} onChange={(e) => setNewRate(e.target.value)} /></label>
            </div>
            {rc && <p className="text-sm text-slate-500 dark:text-slate-400">{t("上の結果には金利変更が反映されています")}</p>}
          </div>
          <div className={CARD}>
            <div className={CARDT}>{t("条件を変えた場合との比較")}</div>
            <div className="flex flex-wrap items-end gap-2 phone-stack">
              <label className={LBL}>{t("年利B（%）")}<input className={IN} type="number" step="0.1" value={rateB} onChange={(e) => setRateB(e.target.value)} /></label>
              <label className={LBL}>{t("期間B（年）")}<input className={IN} type="number" value={yearsB} onChange={(e) => setYearsB(e.target.value)} /></label>
            </div>
            {rB && <p className="text-sm">{t("条件B：毎月 {pay}／利息 {intr}", { pay: yen(rB.firstPay), intr: yen(rB.intr) })}<br />{t("今の条件との差：毎月 {pay}／利息 {intr}", { pay: `${rB.firstPay - r.firstPay >= 0 ? "+" : ""}${yen(rB.firstPay - r.firstPay)}`, intr: `${rB.intr - r.intr >= 0 ? "+" : ""}${yen(rB.intr - r.intr)}` })}</p>}
          </div>
          <div className={CARD}>
            <div className={CARDT}>{t("借入可能額の逆算")}</div>
            <div className="flex flex-wrap items-end gap-2 phone-stack">
              <label className={LBL}>{t("毎月返せる額（円）")}<input className={IN} type="number" value={targetPay} onChange={(e) => setTargetPay(e.target.value)} /></label>
              {maxPrincipal > 0 && <p className="text-sm">{t("借入可能額の目安")}：<b>{yen(maxPrincipal)}</b>（{t("年利")} {rate}%／{years}{t("年")}）</p>}
            </div>
          </div>
          <div className={CARD}>
            <div className="flex items-center gap-2">
              <span className={CARDT}>{t("返済表")}</span>
              <Tabs value={schedMode} onChange={(v) => setSchedMode(v as typeof schedMode)} items={[{ value: "month", label: t("月ごと") }, { value: "year", label: t("年ごと") }]} />
              <button className={BTN2} onClick={exportSchedCsv}>{t("返済表をCSVで書き出す")}</button>
            </div>
            {schedMode === "year" ? (
              <div className="flex flex-col gap-1">
                {yearly.map((y) => (
                  <div key={y.y} className="flex items-center gap-2 text-sm">
                    <span className="w-12">{y.y}{t("年目")}</span>
                    <div className="h-3 flex-1 overflow-hidden rounded bg-slate-200 dark:bg-slate-900"><div className="h-full rounded bg-sky-500" style={{ width: `${Math.max(0, (y.bal / P) * 100)}%` }} /></div>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{t("残高")} {yen(y.bal)}</span>
                    <span className="hidden sm:inline">{t("利息")} {yen(y.intr)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="max-h-64 overflow-auto">
                <table className="w-full text-right text-xs">
                  <thead><tr className="text-slate-500 dark:text-slate-400"><th className="text-left">{t("回")}</th><th>{t("返済額")}</th><th>{t("元金")}</th><th>{t("利息")}</th><th>{t("残高")}</th></tr></thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.m} className="border-t border-slate-700/50"><td className="text-left">{row.m}</td><td>{yen(row.pay)}</td><td>{yen(row.prin)}</td><td>{yen(row.intr)}</td><td>{yen(row.bal)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/* ---------------- 複利計算 ---------------- */
interface CompoundHist { id: number; date: string; p0: string; monthly: string; rate: string; years: string; balance: number }
export function CompoundApp() {
  const phone = usePhoneLayout();
  const [form, setForm] = useLocal("webos.compound.v1", { p0: "1000000", monthly: "30000", rate: "5", years: "20" });
  const [history, setHistory] = useLocal<CompoundHist[]>("webos.compound.history", []);
  const { p0, monthly, rate, years } = form;
  const [goal, setGoal] = useState("");
  const [inflation, setInflation] = useState("");
  const [rateB, setRateB] = useState("");
  const [stepUp, setStepUp] = useState("");
  const [taxOn, setTaxOn] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((p) => ({ ...p, [k]: e.target.value }));
  const sim = (ratePct: number, yrs: number, monthlyAmt: number, stepPct: number) => {
    const P = parseFloat(p0) || 0, ar = ratePct / 100;
    const out: { y: number; bal: number; paid: number; simple: number }[] = [];
    let bal = P, paid = P, simpleIntr = 0;
    for (let y = 1; y <= yrs; y++) {
      const mAmt = monthlyAmt * Math.pow(1 + stepPct / 100, y - 1);
      for (let m = 0; m < 12; m++) {
        simpleIntr += paid * (ar / 12);
        bal = bal * (1 + ar / 12) + mAmt;
        paid += mAmt;
      }
      out.push({ y, bal, paid, simple: paid + simpleIntr });
    }
    return out;
  };
  const Y = Math.min(60, parseInt(years) || 0);
  const rows = useMemo(() => sim(parseFloat(rate) || 0, Y, parseFloat(monthly) || 0, parseFloat(stepUp) || 0), [p0, monthly, rate, years, stepUp]);
  const rowsB = useMemo(() => (rateB !== "" ? sim(parseFloat(rateB) || 0, Y, parseFloat(monthly) || 0, parseFloat(stepUp) || 0) : []), [p0, monthly, rateB, years, stepUp]);
  const last = rows[rows.length - 1];
  const lastB = rowsB[rowsB.length - 1];
  const gain = last ? last.bal - last.paid : 0;
  const afterTax = last ? last.paid + gain * (1 - 0.20315) : 0;
  const realVal = last && inflation !== "" ? last.bal / Math.pow(1 + (parseFloat(inflation) || 0) / 100, last.y) : null;
  const doubleYear = rows.find((r) => r.paid > 0 && r.bal >= r.paid * 2)?.y;
  const goalYears = useMemo(() => {
    const g = parseFloat(goal) || 0;
    if (!g) return null;
    const long = sim(parseFloat(rate) || 0, 100, parseFloat(monthly) || 0, parseFloat(stepUp) || 0);
    return long.find((r) => r.bal >= g)?.y ?? null;
  }, [goal, p0, monthly, rate, stepUp]);
  const requiredMonthly = useMemo(() => {
    const g = parseFloat(goal) || 0;
    if (!g || !Y) return null;
    let lo = 0, hi = g;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      const rr = sim(parseFloat(rate) || 0, Y, mid, 0);
      if ((rr[rr.length - 1]?.bal ?? 0) >= g) hi = mid; else lo = mid;
    }
    return hi;
  }, [goal, p0, rate, years]);
  const requiredRate = useMemo(() => {
    const g = parseFloat(goal) || 0;
    if (!g || !Y) return null;
    let lo = 0, hi = 50;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      const rr = sim(mid, Y, parseFloat(monthly) || 0, 0);
      if ((rr[rr.length - 1]?.bal ?? 0) >= g) hi = mid; else lo = mid;
    }
    return hi >= 49.9 ? null : hi;
  }, [goal, p0, monthly, years]);
  const saveHist = () => {
    if (!last) return;
    setHistory((p) => [{ id: Date.now(), date: new Date().toISOString().slice(0, 10), p0, monthly, rate, years, balance: Math.round(last.bal) }, ...p].slice(0, 10));
  };
  const reuseHist = (h: CompoundHist) => setForm({ p0: h.p0, monthly: h.monthly, rate: h.rate, years: h.years });
  return (
    <div className={ROOT}>
      <AppHeader title={t("複利・積立シミュレーション")} />
      <div className={CARD}>
        <div className={`grid max-w-lg gap-2 ${phone ? "grid-cols-1" : "grid-cols-4"}`}>
          <label className={LBL}>{t("元本（円）")}<input className={IN} type="number" value={p0} onChange={set("p0")} /></label>
          <label className={LBL}>{t("毎月積立（円）")}<input className={IN} type="number" value={monthly} onChange={set("monthly")} /></label>
          <label className={LBL}>{t("年利（%）")}<input className={IN} type="number" step="0.1" value={rate} onChange={set("rate")} /></label>
          <label className={LBL}>{t("年数")}<input className={IN} type="number" value={years} onChange={set("years")} /></label>
        </div>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("積立の増額率（年ごと、%）")}<input className={IN} type="number" step="0.5" value={stepUp} onChange={(e) => setStepUp(e.target.value)} placeholder="0" /></label>
          <label className="flex items-center gap-1 text-sm"><Switch checked={taxOn} onChange={(v) => setTaxOn(v)} label={t("税引後で表示（運用益に20.315%）")} />{t("税引後で表示（運用益に20.315%）")}</label>
        </div>
        <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
      </div>
      {!last && <p className="text-sm text-rose-300">{t("年数を1以上で入力してください。")}</p>}
      {last && (
        <>
          <div className={STATGRID}>
            <Stat label={t("{y}年後の残高", { y: last.y })} value={yen(taxOn ? afterTax : last.bal)} sub={taxOn ? `${t("税引前")} ${yen(last.bal)}` : undefined} tone="emerald" />
            <Stat label={t("拠出累計")} value={yen(last.paid)} />
            <Stat label={t("運用益")} value={yen(gain)} sub={`${t("運用益の割合")} ${last.bal ? Math.round((gain / last.bal) * 100) : 0}%`} tone="sky" />
            <Stat label={t("単利だった場合")} value={yen(last.simple)} sub={`${t("複利との差")} ${yen(last.bal - last.simple)}`} />
          </div>
          <div className="flex flex-wrap gap-1">
            <CopyResult text={t("複利・積立シミュレーション\n元本 {principal}／毎月 {monthly}／年利 {rate}%\n{last.y}年後 {balance}（元本合計 {paid}、運用益 {gain}）", { "principal": yen(parseFloat(p0) || 0), "monthly": yen(parseFloat(monthly) || 0), "rate": rate, "last.y": last.y, "balance": yen(last.bal), "paid": yen(last.paid), "gain": yen(last.bal - last.paid) })} />
            <button className={BTN2} onClick={saveHist}>{t("履歴に保存")}</button>
          </div>
          <div className={CARD}>
            <div className={CARDT}>{t("残高の推移（年ごと）")}</div>
            <div className="flex flex-col gap-1">
              {rows.map((r) => (
                <div key={r.y} className="flex items-center gap-2 text-sm">
                  <span className="w-12">{r.y}{t("年目")}</span>
                  <div className="h-3 flex-1 overflow-hidden rounded bg-slate-200 dark:bg-slate-900"><div className="h-full rounded bg-emerald-500" style={{ width: `${Math.max(1, (r.bal / last.bal) * 100)}%` }} /></div>
                  <span>{yen(r.bal)}</span>
                </div>
              ))}
            </div>
            {doubleYear && <p className="text-sm text-slate-500 dark:text-slate-400">{t("拠出額の2倍に届くのは {y} 年目です", { y: doubleYear })}</p>}
            <button className={BTN2} onClick={() => setShowTable((v) => !v)}>{showTable ? t("内訳表を閉じる") : t("年ごとの内訳表")}</button>
            {showTable && (
              <div className="max-h-64 overflow-auto">
                <table className="w-full text-right text-xs">
                  <thead><tr className="text-slate-500 dark:text-slate-400"><th className="text-left">{t("年")}</th><th>{t("拠出累計")}</th><th>{t("運用益")}</th><th>{t("残高")}</th></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.y} className="border-t border-slate-700/50"><td className="text-left">{r.y}</td><td>{yen(r.paid)}</td><td>{yen(r.bal - r.paid)}</td><td>{yen(r.bal)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <div className={CARD}>
            <div className={CARDT}>{t("条件の比較と調整")}</div>
            <div className="flex flex-wrap items-end gap-2 phone-stack">
              <label className={LBL}>{t("比較する年利（%）")}<input className={IN} type="number" step="0.1" value={rateB} onChange={(e) => setRateB(e.target.value)} placeholder="3" /></label>
              <label className={LBL}>{t("インフレ率（年、%）")}<input className={IN} type="number" step="0.1" value={inflation} onChange={(e) => setInflation(e.target.value)} placeholder="2" /></label>
            </div>
            {lastB && <p className="text-sm">{t("年利 {rate}% の場合", { rate: rateB })}：{yen(lastB.bal)}（{t("今の条件との差")} {lastB.bal - last.bal >= 0 ? "+" : ""}{yen(lastB.bal - last.bal)}）</p>}
            {realVal !== null && <p className="text-sm">{t("インフレ調整後の実質額")}：<b>{yen(realVal)}</b>（{t("今の金額の感覚で")}）</p>}
          </div>
          <div className={CARD}>
            <div className={CARDT}>{t("目標額からの逆算")}</div>
            <div className="flex flex-wrap items-end gap-2 phone-stack">
              <label className={LBL}>{t("目標額（円）")}<input className={IN} type="number" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="10000000" /></label>
            </div>
            {(parseFloat(goal) || 0) > 0 && (
              <div className="flex flex-col gap-1 text-sm">
                <p>{goalYears ? t("今の条件では {y} 年で到達します", { y: goalYears }) : t("今の条件では100年以内に到達しません")}</p>
                {requiredMonthly !== null && <p>{t("{y}年で届くには毎月 {amount} の積立が必要です", { y: Y, amount: yen(requiredMonthly) })}</p>}
                {requiredRate !== null
                  ? <p>{t("積立を変えずに {y} 年で届くには年利 {rate}% が必要です", { y: Y, rate: requiredRate.toFixed(2) })}</p>
                  : <p>{t("積立を変えただけでは届きません（年利50%でも不足）")}</p>}
              </div>
            )}
          </div>
          {history.length > 0 && (
            <div className={CARD}>
              <div className="flex items-center justify-between">
                <div className={CARDT}>{t("履歴")}</div>
                <button className={BTN2} onClick={() => setHistory([])}>{t("履歴をすべて削除")}</button>
              </div>
              <div className="flex flex-col gap-1">
                {history.map((h) => (
                  <div key={h.id} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm">
                    <span className="text-slate-500 dark:text-slate-400">{h.date}</span>
                    <span className="flex-1">{yen(parseFloat(h.p0) || 0)}／{yen(parseFloat(h.monthly) || 0)}／{h.rate}%／{h.years}{t("年")} → {yen(h.balance)}</span>
                    <button className={BTN2} onClick={() => reuseHist(h)}>{t("再利用")}</button>
                    <button className="text-rose-400" onClick={() => setHistory((p) => p.filter((x) => x.id !== h.id))}><LucideGlyph name="x" size={13} /></button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------- 税金計算 ---------------- */
const TAX_BRACKETS: [number, number, number][] = [
  [1950000, 0.05, 0], [3300000, 0.1, 97500], [6950000, 0.2, 427500],
  [9000000, 0.23, 636000], [18000000, 0.33, 1536000], [40000000, 0.4, 2796000], [Infinity, 0.45, 4796000],
];
function salaryDeduction(inc: number): number {
  if (inc <= 0) return 0;
  if (inc <= 1625000) return 550000;
  if (inc <= 1800000) return inc * 0.4 - 100000;
  if (inc <= 3600000) return inc * 0.3 + 80000;
  if (inc <= 6600000) return inc * 0.2 + 440000;
  if (inc <= 8500000) return inc * 0.1 + 1100000;
  return 1950000;
}
function incomeTaxOf(taxable: number): number {
  const b = TAX_BRACKETS.find(([lim]) => taxable <= lim) ?? TAX_BRACKETS[TAX_BRACKETS.length - 1];
  return Math.max(0, Math.floor(taxable * b[1] - b[2]));
}
export function TaxCalcApp() {
  const [form, setForm] = useLocal("webos.taxcalc.v1", { amount: "1100", income: "6000000" });
  const { amount, income } = form;
  const [mode, setMode] = useState<"incl" | "excl">("incl");
  const [taxRateSel, setTaxRateSel] = useState("10");
  const [dep, setDep] = useState("0");
  const [spouse, setSpouse] = useState(false);
  const [otherDed, setOtherDed] = useState("");
  const [targetTake, setTargetTake] = useState("");
  const ratePct = Math.max(0, parseFloat(taxRateSel) || 0) / 100;
  const tax = useMemo(() => {
    const a = Math.max(0, parseFloat(amount) || 0);
    return mode === "incl" ? { excl: a / (1 + ratePct), tax: a - a / (1 + ratePct) } : { excl: a, tax: a * ratePct };
  }, [amount, mode, ratePct]);
  const calc = (incRaw: number) => {
    const inc = Math.max(0, incRaw);
    const salDed = salaryDeduction(inc);
    const emp = Math.max(0, inc - salDed);
    const health = inc * 0.0495, pension = inc * 0.0915, unemp = inc * 0.006;
    const social = health + pension + unemp;
    const ded = 480000 + social + (spouse ? 380000 : 0) + (parseInt(dep) || 0) * 380000 + (parseFloat(otherDed) || 0);
    const taxable = Math.max(0, emp - ded);
    const it = incomeTaxOf(taxable);
    const recon = Math.floor(it * 0.021);
    const dedR = 330000 + social + (spouse ? 330000 : 0) + (parseInt(dep) || 0) * 330000 + (parseFloat(otherDed) || 0);
    const taxableR = Math.max(0, emp - dedR);
    const resident = Math.max(0, Math.floor(taxableR * 0.1) - 2500) + (inc > 0 ? 5000 : 0);
    const take = inc - social - it - recon - resident;
    return { inc, salDed, emp, health, pension, unemp, social, taxable, it, recon, resident, take };
  };
  const c = useMemo(() => calc(parseFloat(income) || 0), [income, dep, spouse, otherDed]);
  const bracketRows = useMemo(() => {
    const rows: { label: string; rate: number; amt: number; taxAmt: number }[] = [];
    let prev = 0;
    for (const [lim, r] of TAX_BRACKETS) {
      if (c.taxable <= prev) break;
      const amt = Math.min(c.taxable, lim) - prev;
      rows.push({ label: lim === Infinity ? `${yen(prev)}〜` : `${yen(prev)}〜${yen(lim)}`, rate: r * 100, amt, taxAmt: amt * r });
      prev = lim;
    }
    return rows;
  }, [c.taxable]);
  const furusato = useMemo(() => {
    const marginal = (TAX_BRACKETS.find(([lim]) => c.taxable <= lim)?.[1] ?? 0.45);
    const residentIncomePart = Math.max(0, c.resident - 5000);
    return Math.floor((residentIncomePart * 0.2) / (0.9 - marginal * 1.021)) + 2000;
  }, [c]);
  const reverseGross = useMemo(() => {
    const target = parseFloat(targetTake) || 0;
    if (!target) return null;
    let lo = target, hi = target * 2 + 1000000;
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2;
      if (calc(mid).take >= target) hi = mid; else lo = mid;
    }
    return hi;
  }, [targetTake, dep, spouse, otherDed]);
  const tableRows = useMemo(() => [3000000, 4000000, 5000000, 6000000, 7000000, 8000000, 10000000, 12000000].map((v) => ({ v, ...calc(v) })), [dep, spouse, otherDed]);
  return (
    <div className={ROOT}>
      <AppHeader title={t("税金計算")} />
      <div className={CARD}>
        <div className={CARDT}>{t("消費税")}</div>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("金額（円）")}<input className={IN} type="number" value={amount} onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))} /></label>
          <div className="flex gap-1">
            <Tabs value={mode} onChange={(v) => setMode(v as typeof mode)} items={[{ value: "incl", label: t("税込から") }, { value: "excl", label: t("税抜から") }]} />
          </div>
          <label className={LBL}>{t("税率")}<select className={SEL} value={taxRateSel} onChange={(e) => setTaxRateSel(e.target.value)}><option value="10">10%（{t("標準")}）</option><option value="8">8%（{t("軽減税率")}）</option><option value="5">5%</option><option value="0">0%</option></select></label>
        </div>
        <div className={STATGRID}>
          <Stat label={t("税抜")} value={yen(tax.excl)} />
          <Stat label={t("消費税")} value={yen(tax.tax)} sub={`${taxRateSel}%`} tone="rose" />
          <Stat label={t("税込")} value={yen(tax.excl + tax.tax)} tone="sky" />
          <Stat label={t("手取り（年収から）")} value={yen(c.take)} sub={`${t("月あたり約")} ${yen(c.take / 12)}`} tone="emerald" />
        </div>
      </div>
      <div className={CARD}>
        <div className={CARDT}>{t("年収から所得税・住民税・手取りの概算")}</div>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("年収（円）")}<input className={IN} type="number" value={income} onChange={(e) => setForm((p) => ({ ...p, income: e.target.value }))} /></label>
          <label className={LBL}>{t("扶養家族の人数")}<input className={IN} type="number" min={0} value={dep} onChange={(e) => setDep(e.target.value)} /></label>
          <label className="flex items-center gap-1 text-sm"><Switch checked={spouse} onChange={(v) => setSpouse(v)} label={t("配偶者控除あり")} />{t("配偶者控除あり")}</label>
          <label className={LBL}>{t("その他の控除（円）")}<input className={IN} type="number" value={otherDed} onChange={(e) => setOtherDed(e.target.value)} placeholder="0" /></label>
        </div>
        <div className={STATGRID}>
          <Stat label={t("所得税（復興税込み）")} value={yen(c.it + c.recon)} sub={`${t("本体")} ${yen(c.it)}`} tone="rose" />
          <Stat label={t("住民税（概算）")} value={yen(c.resident)} tone="rose" />
          <Stat label={t("社会保険料（概算）")} value={yen(c.social)} tone="amber" />
          <Stat label={t("ふるさと納税の上限目安")} value={yen(furusato)} tone="sky" />
        </div>
        <div className="flex flex-col gap-0.5 text-sm">
          <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">{t("給与所得控除")}</span><span>{yen(c.salDed)}</span></div>
          <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">{t("課税所得")}</span><span>{yen(c.taxable)}</span></div>
          <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">{t("健康保険（概算）")}</span><span>{yen(c.health)}</span></div>
          <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">{t("厚生年金（概算）")}</span><span>{yen(c.pension)}</span></div>
          <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">{t("雇用保険（概算）")}</span><span>{yen(c.unemp)}</span></div>
        </div>
        {bracketRows.length > 0 && (
          <div>
            <div className="mb-1 text-xs font-semibold text-slate-500 dark:text-slate-400">{t("所得税の累進内訳")}</div>
            <div className="flex flex-col gap-0.5">
              {bracketRows.map((b, i) => (
                <div key={i} className="flex justify-between rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm"><span>{b.label}（{b.rate}%）</span><span>{yen(b.taxAmt)}</span></div>
              ))}
            </div>
          </div>
        )}
        <CopyResult text={t("税金計算\n金額 {amount}：税抜 {excl}／消費税 {tax}／税込 {incl}\n年収 {income} の所得税（概算）{incomeTax}", { "amount": yen(parseFloat(amount) || 0), "excl": yen(tax.excl), "tax": yen(tax.tax), "incl": yen(tax.excl + tax.tax), "income": yen(parseFloat(income) || 0), "incomeTax": yen(c.it + c.recon) })} />
      </div>
      <div className={CARD}>
        <div className={CARDT}>{t("手取りからの逆算")}</div>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("欲しい手取り（年、円）")}<input className={IN} type="number" value={targetTake} onChange={(e) => setTargetTake(e.target.value)} placeholder="4000000" /></label>
          {reverseGross !== null && <p className="text-sm">{t("必要な年収の目安")}：<b>{yen(reverseGross)}</b></p>}
        </div>
      </div>
      <div className={CARD}>
        <div className={CARDT}>{t("年収別の手取り一覧")}</div>
        <div className="overflow-auto">
          <table className="w-full text-right text-xs">
            <thead><tr className="text-slate-500 dark:text-slate-400"><th className="text-left">{t("年収")}</th><th>{t("所得税")}</th><th>{t("住民税")}</th><th>{t("社会保険料")}</th><th>{t("手取り")}</th></tr></thead>
            <tbody>
              {tableRows.map((r) => (
                <tr key={r.v} className={`cursor-pointer border-t border-slate-700/50 transition hover:bg-slate-50 dark:hover:bg-white/5 ${r.v === (parseFloat(income) || 0) ? "bg-sky-50 font-semibold dark:bg-sky-900/30" : ""}`} onClick={() => setForm((p) => ({ ...p, income: String(r.v) }))}><td className="text-left">{yen(r.v)}</td><td>{yen(r.it + r.recon)}</td><td>{yen(r.resident)}</td><td>{yen(r.social)}</td><td>{yen(r.take)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-xs text-slate-500">{t("※概算です。正確な計算は税務署・税理士に確認してください。")}</p>
    </div>
  );
}

/* ---------------- 割り勘 ---------------- */
interface SplitMember { name: string; weight: string }
interface SplitHist { id: number; date: string; total: number; people: number; per: number }
interface SettleMember { name: string; paid: string }
interface SettleHist { id: number; date: string; members: SettleMember[]; total: number; transfers: number }
export interface SettleEntry { name: string; paid: number }
export interface SettleTransfer { from: string; to: string; amount: number }
export interface SettleBalance { name: string; paid: number; share: number; balance: number }
export interface SettleResult { total: number; per: number; balances: SettleBalance[]; transfers: SettleTransfer[] }
/* 貸し借り精算（純関数）：全員の支払額を均等割りし、差額を貪欲法で最小件数近くにまとめる。
   金額は整数円に丸め、負担額の端数（合計÷人数の余り）は先頭から1円ずつ配って合計を一致させる。 */
export function computeSettlement(entries: SettleEntry[]): SettleResult {
  const n = entries.length;
  if (n === 0) return { total: 0, per: 0, balances: [], transfers: [] };
  const paids = entries.map((e) => Math.max(0, Math.round(e.paid) || 0));
  const total = paids.reduce((s, v) => s + v, 0);
  const base = Math.floor(total / n);
  const rem = total - base * n;
  const balances = entries.map((e, i) => {
    const share = base + (i < rem ? 1 : 0);
    return { name: e.name, paid: paids[i], share, balance: paids[i] - share };
  });
  const creditors = balances.filter((b) => b.balance > 0).map((b) => ({ name: b.name, amt: b.balance })).sort((a, b) => b.amt - a.amt);
  const debtors = balances.filter((b) => b.balance < 0).map((b) => ({ name: b.name, amt: -b.balance })).sort((a, b) => b.amt - a.amt);
  const transfers: SettleTransfer[] = [];
  let ci = 0, di = 0;
  while (ci < creditors.length && di < debtors.length) {
    const amt = Math.min(creditors[ci].amt, debtors[di].amt);
    if (amt > 0) transfers.push({ from: debtors[di].name, to: creditors[ci].name, amount: amt });
    creditors[ci].amt -= amt;
    debtors[di].amt -= amt;
    if (creditors[ci].amt === 0) ci++;
    if (debtors[di].amt === 0) di++;
  }
  return { total, per: total / n, balances, transfers };
}
export function SplitBillApp() {
  const phone = usePhoneLayout();
  const [form, setForm] = useLocal("webos.splitbill.v1", { total: "10000", people: "4", unit: "100", round: "ceil" as "ceil" | "round" | "floor" });
  const { total, people, unit, round } = form;
  const [members, setMembers] = useLocal<SplitMember[]>("webos.splitbill.members", []);
  const [history, setHistory] = useLocal<SplitHist[]>("webos.splitbill.history", []);
  const [mode, setMode] = useLocal<"split" | "settle">("webos.splitbill.mode", "split");
  const [settleMembers, setSettleMembers] = useLocal<SettleMember[]>("webos.splitbill.settle", [{ name: "", paid: "" }, { name: "", paid: "" }]);
  const [settleHistory, setSettleHistory] = useLocal<SettleHist[]>("webos.splitbill.settleHistory", []);
  const [orgMult, setOrgMult] = useState("1");
  const [taxAdd, setTaxAdd] = useState(false);
  const [tipPct, setTipPct] = useState("");
  const [payer, setPayer] = useState("");
  const [remainderTo, setRemainderTo] = useState<"first" | "all" | "none">("first");
  const [newName, setNewName] = useState("");
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((p) => ({ ...p, [k]: e.target.value }));
  const fn = round === "ceil" ? Math.ceil : round === "floor" ? Math.floor : Math.round;
  const u = Math.max(1, parseInt(unit) || 1);
  const roundU = (v: number) => fn(v / u) * u;
  const baseTotal = (parseFloat(total) || 0) * (taxAdd ? 1.1 : 1) * (1 + (parseFloat(tipPct) || 0) / 100);
  const useMembers = members.length >= 2;
  const shares = useMemo(() => {
    if (useMembers) {
      const ws = members.map((m) => Math.max(0.1, parseFloat(m.weight) || 1));
      const sumW = ws.reduce((s, w) => s + w, 0);
      let assigned = 0;
      const list = members.map((m, i) => {
        const raw = (baseTotal * ws[i]) / sumW;
        const per = roundU(raw);
        assigned += per;
        return { name: m.name || `${i + 1}${t("人目")}`, raw, per };
      });
      const diff = assigned - baseTotal;
      if (remainderTo === "first" && list.length) list[0] = { ...list[0], per: Math.max(0, list[0].per - diff) };
      return list;
    }
    const n = Math.max(1, parseInt(people) || 1);
    const om = Math.max(1, parseFloat(orgMult) || 1);
    if (om > 1 && n >= 2) {
      const base = baseTotal / (n - 1 + om);
      const org = roundU(base * om);
      const other = roundU(base);
      return [
        { name: t("幹事"), raw: base * om, per: org },
        ...Array.from({ length: n - 1 }, (_, i) => ({ name: `${i + 2}${t("人目")}`, raw: base, per: other })),
      ];
    }
    const raw = baseTotal / n;
    const per = roundU(raw);
    return Array.from({ length: n }, (_, i) => ({ name: `${i + 1}${t("人目")}`, raw, per }));
  }, [members, useMembers, baseTotal, people, orgMult, remainderTo, round, unit]);
  const collect = shares.reduce((s, x) => s + x.per, 0);
  const diff = collect - baseTotal;
  const equalPer = shares[0]?.per ?? 0;
  const shareText = useMemo(() => {
    const lines = shares.map((s) => `${s.name}：${yen(s.per)}`);
    const payerLine = payer ? `\n${t("{name}さんが全額立て替えました。他の人は {name} さんへ自分の分を払ってください。", { name: payer })}` : "";
    return `${t("割り勘")}：${yen(baseTotal)}（${shares.length}${t("人")}）\n${lines.join("\n")}${payerLine}`;
  }, [shares, baseTotal, payer]);
  const settlement = useMemo(() => computeSettlement(settleMembers.map((m, i) => ({ name: m.name.trim() || `${i + 1}${t("人目")}`, paid: parseFloat(m.paid) || 0 }))), [settleMembers]);
  const settleText = useMemo(() => {
    const lines = settlement.balances.map((b) => t("{name}：支払 {paid}／負担 {share}／差額 {diff}", { name: b.name, paid: yen(b.paid), share: yen(b.share), diff: (b.balance > 0 ? "+" : b.balance < 0 ? "-" : "") + yen(Math.abs(b.balance)) }));
    const tLines = settlement.transfers.length ? settlement.transfers.map((x) => `${x.from} → ${x.to} ${yen(x.amount)}`) : [t("貸し借りはありません")];
    return `${t("貸し借り精算")}：${yen(settlement.total)}（${settlement.balances.length}${t("人")}）\n${lines.join("\n")}\n${t("送金の内訳")}\n${tLines.join("\n")}`;
  }, [settlement]);
  const saveHistory = () => {
    setHistory((p) => [{ id: Date.now(), date: new Date().toISOString().slice(0, 10), total: Math.round(baseTotal), people: shares.length, per: equalPer }, ...p].slice(0, 20));
  };
  const saveSettleHistory = () => {
    if (settlement.total <= 0) return;
    setSettleHistory((p) => [{ id: Date.now(), date: new Date().toISOString().slice(0, 10), members: settleMembers.map((m) => ({ ...m })), total: settlement.total, transfers: settlement.transfers.length }, ...p].slice(0, 20));
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("割り勘計算")} />
      <Tabs value={mode} onChange={(v) => setMode(v as typeof mode)} items={([["split", t("割り勘")], ["settle", t("貸し借り精算")]] as const).map(([v, label]) => ({ value: v, label }))} />
      {mode === "settle" ? (<>
      <div className={STATGRID}>
        <Stat label={t("支払った合計")} value={yen(settlement.total)} tone="sky" />
        <Stat label={t("人数（メンバー）")} value={`${settleMembers.length}${t("人")}`} />
        <Stat label={t("1人あたりの負担額")} value={yen(settlement.per)} />
        <Stat label={t("送金件数")} value={`${settlement.transfers.length}${t("件")}`} />
      </div>
      <div className={CARD}>
        <div className={CARDT}>{t("貸し借り精算")}</div>
        {settleMembers.length < 2 && <p className="text-xs text-amber-300">{t("メンバーが2人以上で精算が有効になります")}</p>}
        <div className="flex flex-col gap-1">
          {settleMembers.map((m, i) => (
            <div key={i} className="flex flex-wrap items-end gap-2">
              <label className={LBL}>{t("名前")}<input className={`${IN} w-28`} value={m.name} placeholder={`${i + 1}${t("人目")}`} onChange={(e) => setSettleMembers((p) => p.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} /></label>
              <label className={LBL}>{t("支払った金額（円）")}<input className={`${IN} w-28`} type="number" value={m.paid} placeholder="0" onChange={(e) => setSettleMembers((p) => p.map((x, j) => j === i ? { ...x, paid: e.target.value } : x))} /></label>
              <button className="text-rose-400" onClick={() => setSettleMembers((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          <button className={BTN} onClick={() => setSettleMembers((p) => [...p, { name: "", paid: "" }])}>{t("メンバーを追加")}</button>
          {settleMembers.length > 0 && <button className={BTN2} onClick={() => setSettleMembers([])}>{t("メンバーをクリア")}</button>}
        </div>
        <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
      </div>
      <div className={CARD}>
        <div className={CARDT}>{t("各自の差額")}</div>
        <div className="flex flex-col gap-1">
          {settlement.balances.map((b, i) => (
            <div key={i} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm">
              <span className="w-24 truncate">{b.name}</span>
              <span className="flex-1 text-xs text-slate-500 dark:text-slate-400">{t("支払った金額（円）")} {yen(b.paid)}／{t("負担額")} {yen(b.share)}</span>
              <span className={b.balance > 0 ? "text-emerald-300" : b.balance < 0 ? "text-rose-300" : "text-slate-500 dark:text-slate-400"}>{b.balance === 0 ? t("差額なし") : `${b.balance > 0 ? "+" : "-"}${yen(Math.abs(b.balance))}（${b.balance > 0 ? t("受け取り") : t("支払い")}）`}</span>
            </div>
          ))}
        </div>
        <div className={CARDT}>{t("送金の内訳")}</div>
        {settlement.transfers.length === 0 ? <p className="text-sm text-slate-500 dark:text-slate-400">{t("貸し借りはありません")}</p> : (
          <div className="flex flex-col gap-1">
            {settlement.transfers.map((x, i) => (
              <div key={i} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm">
                <span className="flex-1">{x.from} → {x.to}</span>
                <span>{yen(x.amount)}</span>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-1">
          <CopyResult text={settleText} label={t("結果をコピー")} />
          <button className={BTN2} onClick={saveSettleHistory} disabled={settlement.total <= 0}>{t("履歴に保存")}</button>
        </div>
      </div>
      {settleHistory.length > 0 && (
        <div className={CARD}>
          <div className="flex items-center justify-between">
            <div className={CARDT}>{t("履歴")}</div>
            <button className={BTN2} onClick={() => setSettleHistory([])}>{t("履歴をすべて削除")}</button>
          </div>
          <div className="flex flex-col gap-1">
            {settleHistory.map((h) => (
              <div key={h.id} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm">
                <span className="text-slate-500 dark:text-slate-400">{h.date}</span>
                <span className="flex-1">{yen(h.total)}／{h.members.length}{t("人")}／{t("送金件数")} {h.transfers}{t("件")}</span>
                <button className={BTN2} onClick={() => setSettleMembers(h.members.map((m) => ({ ...m })))}>{t("再利用")}</button>
                <button className="text-rose-400" onClick={() => setSettleHistory((p) => p.filter((x) => x.id !== h.id))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
        </div>
      )}
      </>) : (<>
      <div className={STATGRID}>
        <Stat label={t("割り勘の対象額")} value={yen(baseTotal)} sub={taxAdd || tipPct ? `${t("元の合計")} ${yen(parseFloat(total) || 0)}` : undefined} tone="sky" />
        <Stat label={useMembers ? t("人数（メンバー）") : t("人数")} value={`${shares.length}${t("人")}`} />
        <Stat label={t("集まる合計")} value={yen(collect)} sub={diff >= 0 ? t("余り {diff}", { diff: yen(diff) }) : t("不足 {diff}", { diff: yen(-diff) })} tone={diff >= 0 ? "emerald" : "rose"} />
        <Stat label={t("1人あたり（端数なし）")} value={yen(baseTotal / Math.max(1, shares.length))} />
      </div>
      <div className={CARD}>
        <div className={`grid max-w-md gap-2 ${phone ? "grid-cols-1" : "grid-cols-3"}`}>
          <label className={LBL}>{t("合計（円）")}<input className={IN} type="number" value={total} onChange={set("total")} /></label>
          <label className={LBL}>{t("人数")}<input className={IN} type="number" value={people} onChange={set("people")} disabled={useMembers} /></label>
          <label className={LBL}>{t("丸め単位（円）")}<input className={IN} type="number" value={unit} onChange={set("unit")} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("人数プリセット")}</span>
          {[2, 3, 4, 5, 6, 8, 10].map((n) => (
            <button key={n} className={BTN2} onClick={() => { setForm((p) => ({ ...p, people: String(n) })); setMembers([]); }}>{n}{t("人")}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("端数の扱い")}</span>
          <Tabs value={round} onChange={(v) => setForm((p) => ({ ...p, round: v as typeof round }))} items={([["ceil", t("切り上げ")], ["round", t("四捨五入")], ["floor", t("切り捨て")]] as const).map(([v, label]) => ({ value: v, label }))} />
          <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">{t("端数の負担")}</span>
          <Tabs value={remainderTo} onChange={(v) => setRemainderTo(v as typeof remainderTo)} items={([["first", t("先頭の人")], ["all", t("そのまま")], ["none", t("調整しない")]] as const).map(([v, label]) => ({ value: v, label }))} />
        </div>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className="flex items-center gap-1 text-sm"><Switch checked={taxAdd} onChange={(v) => setTaxAdd(v)} label={t("税抜金額に消費税10%を足す")} />{t("税抜金額に消費税10%を足す")}</label>
          <label className={LBL}>{t("チップ・サービス料（%）")}<input className={IN} type="number" value={tipPct} onChange={(e) => setTipPct(e.target.value)} placeholder="0" /></label>
          <label className={LBL}>{t("幹事の負担倍率")}<select className={SEL} value={orgMult} onChange={(e) => setOrgMult(e.target.value)}><option value="1">{t("みんな同じ")}</option><option value="1.5">1.5{t("倍")}</option><option value="2">2{t("倍")}</option><option value="3">3{t("倍")}</option></select></label>
          <label className={LBL}>{t("立て替えた人の名前")}<input className={IN} value={payer} onChange={(e) => setPayer(e.target.value)} placeholder={t("幹事")} /></label>
        </div>
        <p className="text-xs text-slate-500">{t("入力は自動保存されます")}</p>
      </div>
      <div className={CARD}>
        <div className={CARDT}>{t("メンバー別の金額")}</div>
        <div className="flex flex-col gap-1">
          {shares.map((s, i) => (
            <div key={i} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm">
              <span className="w-24 truncate">{s.name}</span>
              <div className="h-3 flex-1 overflow-hidden rounded bg-slate-200 dark:bg-slate-900"><div className="h-full rounded bg-sky-500" style={{ width: `${collect ? Math.max(2, (s.per / collect) * 100) : 2}%` }} /></div>
              <span>{yen(s.per)}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          <CopyResult text={shareText} label={t("結果をコピー")} />
          <button className={BTN2} onClick={saveHistory}>{t("履歴に保存")}</button>
        </div>
        {payer && <p className="text-sm text-slate-500 dark:text-slate-400">{t("{name}さんが全額立て替えました。他の人は {name} さんへ自分の分を払ってください。", { name: payer })}</p>}
      </div>
      <div className={CARD}>
        <div className={CARDT}>{t("傾斜配分（メンバーと割合）")}</div>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("名前")}<input className={IN} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t("田中")} /></label>
          <button className={BTN} onClick={() => { if (newName.trim()) { setMembers((p) => [...p, { name: newName.trim(), weight: "1" }]); setNewName(""); } }}>{t("メンバーを追加")}</button>
          {members.length > 0 && <button className={BTN2} onClick={() => setMembers([])}>{t("メンバーをクリア")}</button>}
        </div>
        {members.length === 1 && <p className="text-xs text-amber-300">{t("メンバーが2人以上で傾斜配分が有効になります")}</p>}
        <div className="flex flex-col gap-1">
          {members.map((m, i) => (
            <div key={i} className="flex items-center gap-2 text-sm">
              <span className="w-24 truncate">{m.name}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("割合")}</span>
              <input className={`${IN} w-20`} type="number" step="0.5" min={0.1} value={m.weight} onChange={(e) => setMembers((p) => p.map((x, j) => j === i ? { ...x, weight: e.target.value } : x))} />
              <button className="text-rose-400" onClick={() => setMembers((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
      </div>
      {history.length > 0 && (
        <div className={CARD}>
          <div className={CARDT}>{t("割り勘の履歴")}</div>
          <div className="flex flex-col gap-1">
            {history.map((h) => (
              <div key={h.id} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm">
                <span className="text-slate-500 dark:text-slate-400">{h.date}</span>
                <span className="flex-1">{yen(h.total)}／{h.people}{t("人")}／1{t("人")} {yen(h.per)}</span>
                <button className={BTN2} onClick={() => setForm((p) => ({ ...p, total: String(h.total), people: String(h.people) }))}>{t("再利用")}</button>
                <button className="text-rose-400" onClick={() => setHistory((p) => p.filter((x) => x.id !== h.id))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
        </div>
      )}
      </>)}
    </div>
  );
}

/* ---------------- 割引計算 ---------------- */
interface DiscHist { id: number; date: string; price: string; off1: string; off2: string; off3: string; coupon: string; final: number; saved: number }
export function DiscountApp() {
  const phone = usePhoneLayout();
  const [form, setForm] = useLocal("webos.discount.v1", { price: "3980", off1: "20", off2: "0" });
  const { price, off1, off2 } = form;
  const [off3, setOff3] = useState("");
  const [coupon, setCoupon] = useState("");
  const [wari, setWari] = useState("");
  const [points, setPoints] = useState("");
  const [taxMode, setTaxMode] = useState<"excl" | "incl">("incl");
  const [taxRateSel, setTaxRateSel] = useState("10");
  const [revFinal, setRevFinal] = useState("");
  const [revOff, setRevOff] = useState("30");
  const [origP, setOrigP] = useState("");
  const [finalP, setFinalP] = useState("");
  const [ua, setUa] = useState({ price: "", qty: "" });
  const [ub, setUb] = useState({ price: "", qty: "" });
  const [buyX, setBuyX] = useState("3");
  const [getY, setGetY] = useState("1");
  const [budget, setBudget] = useState("");
  const [discHistory, setDiscHistory] = useLocal<DiscHist[]>("webos.discount.history", []);
  const p = Math.max(0, parseFloat(price) || 0);
  const clampOff = (v: number) => Math.min(100, Math.max(0, v));
  const o1 = clampOff(parseFloat(off1) || 0), o2 = clampOff(parseFloat(off2) || 0), o3 = clampOff(parseFloat(off3) || 0);
  const afterPct = p * (1 - o1 / 100) * (1 - o2 / 100) * (1 - o3 / 100);
  const afterCoupon = Math.max(0, afterPct - (parseFloat(coupon) || 0));
  const combinedOff = p > 0 ? (1 - afterCoupon / p) * 100 : 0;
  const taxRate = (parseFloat(taxRateSel) || 0) / 100;
  const finalIncl = taxMode === "excl" ? afterCoupon * (1 + taxRate) : afterCoupon;
  const finalExcl = taxMode === "incl" ? afterCoupon / (1 + taxRate) : afterCoupon;
  const effective = finalIncl * (1 - (clampOff(parseFloat(points) || 0)) / 100);
  const revOrig = (parseFloat(revFinal) || 0) > 0 && clampOff(parseFloat(revOff) || 0) < 100 ? (parseFloat(revFinal) || 0) / (1 - clampOff(parseFloat(revOff) || 0) / 100) : null;
  const rateFromPrices = (parseFloat(origP) || 0) > 0 ? (1 - (parseFloat(finalP) || 0) / (parseFloat(origP) || 1)) * 100 : null;
  const unitA = (parseFloat(ua.qty) || 0) > 0 ? (parseFloat(ua.price) || 0) / (parseFloat(ua.qty) || 1) : null;
  const unitB = (parseFloat(ub.qty) || 0) > 0 ? (parseFloat(ub.price) || 0) / (parseFloat(ub.qty) || 1) : null;
  const bx = Math.max(1, parseInt(buyX) || 1), gy = Math.max(0, parseInt(getY) || 0);
  const bulkPer = bx + gy > 0 ? (p * bx) / (bx + gy) : p;
  const budgetN = parseFloat(budget) || 0;
  const saveDiscHistory = () => {
    if (p <= 0) return;
    setDiscHistory((prev) => [{ id: Date.now(), date: new Date().toISOString().slice(0, 10), price, off1, off2, off3, coupon, final: Math.round(afterCoupon), saved: Math.round(p - afterCoupon) }, ...prev].slice(0, 20));
  };
  const reuseDiscHistory = (h: DiscHist) => {
    setForm((f) => ({ ...f, price: h.price, off1: h.off1, off2: h.off2 }));
    setOff3(h.off3);
    setCoupon(h.coupon);
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("割引計算")} />
      <div className={STATGRID}>
        <Stat label={t("最終価格（税込）")} value={yen(finalIncl)} sub={`${t("税抜")} ${yen(finalExcl)}`} tone="emerald" />
        <Stat label={t("値引き額")} value={yen(p - afterCoupon)} sub={`${t("合計割引率")} ${combinedOff.toFixed(1)}%`} tone="rose" />
        <Stat label={t("ポイント込みの実質価格")} value={yen(effective)} sub={(parseFloat(points) || 0) > 0 ? `${points}% ${t("還元")}` : t("ポイント未設定")} tone="sky" />
        <Stat label={t("まとめ買いの1個あたり")} value={yen(bulkPer)} sub={`${bx}${t("個買うと")}${gy}${t("個無料")}`} />
      </div>
      <div className={CARD}>
        <div className={`grid max-w-lg gap-2 ${phone ? "grid-cols-1" : "grid-cols-3"}`}>
          <label className={LBL}>{t("価格（円）")}<input className={IN} type="number" value={price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} /></label>
          <label className={LBL}>{t("割引1（%）")}<input className={IN} type="number" value={off1} onChange={(e) => setForm((f) => ({ ...f, off1: e.target.value }))} /></label>
          <label className={LBL}>{t("追加割引（%）")}<input className={IN} type="number" value={off2} onChange={(e) => setForm((f) => ({ ...f, off2: e.target.value }))} /></label>
          <label className={LBL}>{t("追加割引2（%）")}<input className={IN} type="number" value={off3} onChange={(e) => setOff3(e.target.value)} /></label>
          <label className={LBL}>{t("クーポン（円引き）")}<input className={IN} type="number" value={coupon} onChange={(e) => setCoupon(e.target.value)} placeholder="0" /></label>
          <label className={LBL}>{t("ポイント還元（%）")}<input className={IN} type="number" value={points} onChange={(e) => setPoints(e.target.value)} placeholder="0" /></label>
        </div>
        <div className="flex flex-wrap gap-1 phone-wrap">
          {[10, 20, 30, 50].map((v) => <button key={v} className={BTN2} onClick={() => setForm((f) => ({ ...f, off1: String(v) }))}>{v}% OFF</button>)}
          <span className="mx-1 self-center text-xs text-slate-500 dark:text-slate-400">{t("割表記")}</span>
          {[1, 2, 3, 5].map((w) => <button key={w} className={BTN2} onClick={() => { setWari(String(w)); setForm((f) => ({ ...f, off1: String(w * 10) })); }}>{w}{t("割引")}</button>)}
          {wari && <span className="self-center text-xs text-slate-500 dark:text-slate-400">{wari}{t("割引")} = {parseFloat(wari) * 10}% OFF</span>}
        </div>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <div className="flex gap-1">
            <Tabs value={taxMode} onChange={(v) => setTaxMode(v as typeof taxMode)} items={[{ value: "incl", label: t("価格は税込") }, { value: "excl", label: t("価格は税抜") }]} />
          </div>
          <label className={LBL}>{t("税率")}<select className={SEL} value={taxRateSel} onChange={(e) => setTaxRateSel(e.target.value)}><option value="10">10%</option><option value="8">8%</option></select></label>
          <label className={LBL}>{t("予算（円）")}<input className={IN} type="number" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="3000" /></label>
          {budgetN > 0 && <p className="text-sm">{finalIncl <= budgetN ? <span className="text-emerald-300">{t("予算内です（あと {amount}）", { amount: yen(budgetN - finalIncl) })}</span> : <span className="text-rose-300">{t("予算を {amount} 超えています", { amount: yen(finalIncl - budgetN) })}</span>}</p>}
        </div>
        {(parseFloat(off1) < 0 || parseFloat(off1) > 100 || parseFloat(off2) < 0 || parseFloat(off2) > 100) && <p className="text-sm text-amber-300">{t("割引率は0〜100%の範囲で計算しています。")}</p>}
        <div className="text-lg">{yen(p)} → <b className="text-emerald-300">{yen(afterCoupon)}</b>（{yen(p - afterCoupon)} {t("お得）")}</div>
        <div className="flex flex-wrap gap-1">
          <CopyResult text={t("割引計算：{price} → {after}（{saved} お得）", { "price": yen(p), "after": yen(afterCoupon), "saved": yen(p - afterCoupon) })} />
          <button className={BTN2} onClick={saveDiscHistory} disabled={p <= 0}>{t("履歴に保存")}</button>
        </div>
      </div>
      <div className={CARD}>
        <div className={CARDT}>{t("逆算ツール")}</div>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("割引後の価格（円）")}<input className={IN} type="number" value={revFinal} onChange={(e) => setRevFinal(e.target.value)} /></label>
          <label className={LBL}>{t("割引率（%）")}<input className={IN} type="number" value={revOff} onChange={(e) => setRevOff(e.target.value)} /></label>
          {revOrig !== null && <p className="text-sm">{t("元の価格")}：<b>{yen(revOrig)}</b></p>}
          {revOrig !== null && <button className={BTN2} onClick={() => setForm((f) => ({ ...f, price: String(Math.round(revOrig)) }))}>{t("価格に反映")}</button>}
        </div>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("元の価格（円）")}<input className={IN} type="number" value={origP} onChange={(e) => setOrigP(e.target.value)} /></label>
          <label className={LBL}>{t("売値（円）")}<input className={IN} type="number" value={finalP} onChange={(e) => setFinalP(e.target.value)} /></label>
          {rateFromPrices !== null && <p className="text-sm">{t("割引率")}：<b>{rateFromPrices.toFixed(1)}% OFF</b></p>}
          {rateFromPrices !== null && rateFromPrices > 0 && rateFromPrices <= 100 && <button className={BTN2} onClick={() => setForm((f) => ({ ...f, off1: String(Math.round(rateFromPrices * 10) / 10) }))}>{t("割引1に反映")}</button>}
        </div>
      </div>
      <div className={CARD}>
        <div className={CARDT}>{t("単価比較")}</div>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("商品Aの価格")}<input className={IN} type="number" value={ua.price} onChange={(e) => setUa((s) => ({ ...s, price: e.target.value }))} /></label>
          <label className={LBL}>{t("商品Aの内容量")}<input className={IN} type="number" value={ua.qty} onChange={(e) => setUa((s) => ({ ...s, qty: e.target.value }))} /></label>
          <label className={LBL}>{t("商品Bの価格")}<input className={IN} type="number" value={ub.price} onChange={(e) => setUb((s) => ({ ...s, price: e.target.value }))} /></label>
          <label className={LBL}>{t("商品Bの内容量")}<input className={IN} type="number" value={ub.qty} onChange={(e) => setUb((s) => ({ ...s, qty: e.target.value }))} /></label>
        </div>
        {unitA !== null && unitB !== null && (
          <p className="text-sm">{t("単価")} A：{yen(unitA)}／B：{yen(unitB)} → <b>{unitA <= unitB ? "A" : "B"}{t("の方が1単位あたり")} {yen(Math.abs(unitA - unitB))} {t("安い")}</b></p>
        )}
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("買う個数")}<input className={IN} type="number" value={buyX} onChange={(e) => setBuyX(e.target.value)} /></label>
          <label className={LBL}>{t("無料になる個数")}<input className={IN} type="number" value={getY} onChange={(e) => setGetY(e.target.value)} /></label>
          <p className="text-sm">{t("実質単価")}：{yen(bulkPer)}（{t("実質")} {(100 - (bulkPer / Math.max(1, p)) * 100).toFixed(1)}% OFF）</p>
        </div>
      </div>
      {discHistory.length > 0 && (
        <div className={CARD}>
          <div className="flex items-center justify-between">
            <div className={CARDT}>{t("割引計算の履歴")}</div>
            <button className={BTN2} onClick={() => setDiscHistory([])}>{t("履歴をすべて削除")}</button>
          </div>
          <div className="flex flex-col gap-1">
            {discHistory.map((h) => (
              <div key={h.id} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm">
                <span className="text-slate-500 dark:text-slate-400">{h.date}</span>
                <span className="flex-1">{yen(parseFloat(h.price) || 0)} → {yen(h.final)}（{yen(h.saved)} {t("お得")}）</span>
                <button className={BTN2} onClick={() => reuseDiscHistory(h)}>{t("再利用")}</button>
                <button className="text-rose-400" onClick={() => setDiscHistory((prev) => prev.filter((x) => x.id !== h.id))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 通貨換算（実レート・無料API） ----------------
 * Rates come from free keyless APIs with CORS enabled (measured
 * 2026-11-26): primary open.er-api.com (160+ currencies, daily),
 * fallback api.frankfurter.dev (ECB data, majors). Everything is
 * fetched as USD-based rates and cross-converted locally. The last
 * good rates are cached on-device; if a fetch fails the cache is
 * used and labelled as such — never a silent fixed rate. */
/* 通貨名は描画時に解決する（モジュールスコープで t() を呼ぶと言語が固定化されるため） */
function fxName(code: string): string {
  const names: Record<string, string> = {
    JPY: t("日本円"), USD: t("米ドル"), EUR: t("ユーロ"), GBP: t("英ポンド"), AUD: t("豪ドル"),
    CNY: t("人民元"), KRW: t("韓国ウォン"), TWD: t("台湾ドル"), THB: t("タイバーツ"),
    HKD: t("香港ドル"), SGD: t("シンガポールドル"), CAD: t("カナダドル"), CHF: t("スイスフラン"),
    NZD: t("NZドル"), INR: t("インドルピー"), VND: t("ベトナムドン"), PHP: t("フィリピンペソ"),
    IDR: t("インドネシアルピア"), MYR: t("マレーシアリンギット"), BRL: t("ブラジルレアル"),
    MXN: t("メキシコペソ"), ZAR: t("南アフリカランド"), AED: t("UAEディルハム"), TRY: t("トルコリラ"),
  };
  return names[code] ?? "";
}
const FX_POPULAR = ["JPY", "USD", "EUR", "GBP", "AUD", "CNY", "KRW", "TWD", "THB", "HKD", "SGD", "CAD", "CHF"];
const FX_MAJOR_TABLE = ["USD", "EUR", "GBP", "AUD", "CNY", "KRW"];
const FX_CACHE_KEY = "webos.fx.rates";

interface FxData {
  rates: Record<string, number>; // per 1 USD
  date: string;
  source: string;
  cachedAt?: number;
}

/** Fetch with a hard timeout: a stalled connection must fall through
 *  to the fallback API / cached rates, never spin forever. */
async function fetchFxT(url: string, ms = 20000): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFx(): Promise<FxData> {
  try {
    const res = await fetchFxT("https://open.er-api.com/v6/latest/USD");
    if (!res.ok) throw new Error(`er-api ${res.status}`);
    const j = (await res.json()) as { result?: string; rates?: Record<string, number>; time_last_update_utc?: string };
    if (j.result !== "success" || !j.rates) throw new Error("er-api response");
    return { rates: j.rates, date: (j.time_last_update_utc ?? "").slice(0, 16), source: "open.er-api.com" };
  } catch {
    const res = await fetchFxT("https://api.frankfurter.dev/v1/latest?base=USD");
    if (!res.ok) throw new Error(`frankfurter ${res.status}`);
    const j = (await res.json()) as { rates?: Record<string, number>; date?: string };
    if (!j.rates) throw new Error("frankfurter response");
    return { rates: { USD: 1, ...j.rates }, date: j.date ?? "", source: "frankfurter.dev（ECB）" };
  }
}

function loadFxCache(): FxData | null {
  try {
    const raw = localStorage.getItem(FX_CACHE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as FxData;
      if (p && typeof p.rates === "object") return p;
    }
  } catch { /* ignore */ }
  return null;
}

interface FxHist { id: number; amt: string; from: string; to: string; result: number; rate: number }
export function CurrencyApp() {
  const phone = usePhoneLayout();
  const [amt, setAmt] = useState("100");
  const [from, setFrom] = useState("USD");
  const [to, setTo] = useState("JPY");
  const [fx, setFx] = useState<FxData | null>(null);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [stale, setStale] = useState(false);
  const [prevFx] = useState<FxData | null>(() => loadFxCache());
  const [favs, setFavs] = useLocal<string[]>("webos.fx.favs", ["EUR", "GBP", "AUD"]);
  const [history, setHistory] = useLocal<FxHist[]>("webos.fx.history", []);
  const [filter, setFilter] = useState("");
  const [manual, setManual] = useState(false);
  const [manualRate, setManualRate] = useState("");
  const [feePct, setFeePct] = useState("");

  const load = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const data = await fetchFx();
      setFx(data);
      setStale(false);
      try { localStorage.setItem(FX_CACHE_KEY, JSON.stringify(data)); } catch { /* ignore */ }
    } catch {
      const cache = loadFxCache();
      if (cache) {
        setFx({ ...cache, cachedAt: cache.cachedAt ?? Date.now() });
        setStale(true);
      } else {
        setFailed(true);
      }
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => { void load(); }, []);

  const codes = useMemo(() => {
    if (!fx) return FX_POPULAR;
    const all = Object.keys(fx.rates).sort();
    const head = FX_POPULAR.filter((c) => all.includes(c));
    return [...head, ...all.filter((c) => !head.includes(c))];
  }, [fx]);
  const shownCodes = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return codes;
    return codes.filter((c) => c.toLowerCase().includes(q) || fxName(c).includes(filter.trim()));
  }, [codes, filter]);

  const marketRate = fx && fx.rates[from] && fx.rates[to] ? fx.rates[to] / fx.rates[from] : null;
  const rate = manual && (parseFloat(manualRate) || 0) > 0 ? parseFloat(manualRate) : marketRate;
  const val = rate !== null ? (parseFloat(amt) || 0) * rate : null;
  const feeVal = val !== null ? val * (1 - (Math.min(100, Math.max(0, parseFloat(feePct) || 0))) / 100) : null;
  const prevRate = prevFx && prevFx.rates[from] && prevFx.rates[to] ? prevFx.rates[to] / prevFx.rates[from] : null;
  const rateDiff = marketRate !== null && prevRate ? ((marketRate - prevRate) / prevRate) * 100 : null;
  const jpyPer = (code: string) =>
    fx && fx.rates[code] ? fx.rates["JPY"] / fx.rates[code] : null;
  const convTo = (code: string) =>
    fx && fx.rates[from] && fx.rates[code] ? (parseFloat(amt) || 0) * (fx.rates[code] / fx.rates[from]) : null;
  const multiCodes = useMemo(() => {
    const list = [...favs, ...FX_MAJOR_TABLE.filter((c) => !favs.includes(c))];
    return [...new Set(list)].filter((c) => c !== from && fx?.rates[c]);
  }, [favs, fx, from]);
  const toggleFav = (c: string) => setFavs((p) => p.includes(c) ? p.filter((x) => x !== c) : [...p, c]);
  const saveHist = () => {
    if (val === null || rate === null) return;
    setHistory((p) => [{ id: Date.now(), amt, from, to, result: val, rate }, ...p].slice(0, 10));
  };

  const opts = (sel: string, set: (v: string) => void) => (
    <select className={SEL} value={sel} onChange={(e) => set(e.target.value)}>
      {shownCodes.map((c) => <option key={c} value={c}>{c}{fxName(c) ? `（${fxName(c)}）` : ""}</option>)}
    </select>
  );

  return (
    <div className={ROOT}>
      <AppHeader title={t("通貨換算（実レート）")} />
      {busy && !fx && <p className="text-sm text-slate-500 dark:text-slate-400">{t("レートを取得中…")}</p>}
      {failed && (
        <div className="max-w-md rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {t("レートを取得できませんでした（通信エラー）。")}<button className="ml-2 rounded bg-slate-700 px-3 py-1 text-slate-100" onClick={() => void load()}>{t("再試行")}</button>
        </div>
      )}
      {fx && (
        <>
          <div className={STATGRID}>
            <Stat label={`${amt || "0"} ${from} → ${to}`} value={val !== null ? val.toLocaleString("ja-JP", { maximumFractionDigits: 2 }) : "—"} sub={manual ? t("手動レート使用中") : rateDiff !== null ? `${t("前回取得時より")} ${rateDiff >= 0 ? "+" : ""}${rateDiff.toFixed(2)}%` : undefined} tone="sky" />
            <Stat label={t("適用レート")} value={rate !== null ? rate.toLocaleString("ja-JP", { maximumFractionDigits: 4 }) : "—"} sub={`1 ${from} = ${rate !== null ? rate.toLocaleString("ja-JP", { maximumFractionDigits: 4 }) : "—"} ${to}`} />
            <Stat label={t("逆レート")} value={rate ? (1 / rate).toLocaleString("ja-JP", { maximumFractionDigits: 4 }) : "—"} sub={`1 ${to} = ${rate ? (1 / rate).toLocaleString("ja-JP", { maximumFractionDigits: 4 }) : "—"} ${from}`} />
            <Stat label={t("手数料を引いた受取額")} value={feeVal !== null ? feeVal.toLocaleString("ja-JP", { maximumFractionDigits: 2 }) : "—"} sub={(parseFloat(feePct) || 0) > 0 ? `${feePct}% ${t("の手数料")}` : t("手数料未設定")} tone="emerald" />
          </div>
          <div className={CARD}>
            <div className="flex flex-wrap items-end gap-2 phone-stack">
              <label className={LBL}>{t("金額")}<input className={IN} type="number" value={amt} onChange={(e) => setAmt(e.target.value)} /></label>
              <label className={LBL}>{t("変換元")}{opts(from, setFrom)}</label>
              <button className={BTN2} onClick={() => { setFrom(to); setTo(from); }}><LucideGlyph name="arrow-right-left" size={14} /></button>
              <label className={LBL}>{t("変換先")}{opts(to, setTo)}</label>
              <button className={BTN2} onClick={() => void load()} disabled={busy}>{busy ? t("更新中…") : t("↻ 更新")}</button>
            </div>
            <div className="flex flex-wrap gap-1">
              {["1", "10", "100", "1000", "10000"].map((v) => (
                <button key={v} className={BTN2} onClick={() => setAmt(v)}>{v}</button>
              ))}
              <label className="ml-2 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("通貨を検索")}<input className={`${IN} w-28`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="USD" /></label>
            </div>
            <div className="flex flex-wrap items-end gap-2 phone-stack">
              <label className="flex items-center gap-1 text-sm"><Switch checked={manual} onChange={(v) => setManual(v)} label={t("レートを手動で上書き")} />{t("レートを手動で上書き")}</label>
              <label className={LBL}>{t("手動レート（1 {from} = ? {to}）", { from, to })}<input className={IN} type="number" step="0.0001" value={manualRate} onChange={(e) => setManualRate(e.target.value)} disabled={!manual} /></label>
              <label className={LBL}>{t("両替手数料（%）")}<input className={IN} type="number" step="0.1" value={feePct} onChange={(e) => setFeePct(e.target.value)} placeholder="0" /></label>
            </div>
            <div className="flex flex-wrap gap-1">
              <button className={BTN2} onClick={saveHist}>{t("この換算を履歴に保存")}</button>
              {val !== null && <CopyResult text={`${amt} ${from} = ${val.toLocaleString("ja-JP", { maximumFractionDigits: 2 })} ${to}（1 ${from} = ${rate?.toLocaleString("ja-JP", { maximumFractionDigits: 4 })} ${to}）`} />}
              <span className="self-center text-xs text-slate-500 dark:text-slate-400">{t("お気に入り")}：</span>
              {[from, to].map((c) => (
                <button key={c} className={BTN2} onClick={() => toggleFav(c)}>{<LucideGlyph name="star" size={14} color={(favs.includes(c)) ? "#f59e0b" : "#cbd5e1"} />} {c}</button>
              ))}
            </div>
          </div>
          <div className={CARD}>
            <div className={CARDT}>{t("複数通貨への一括換算")}（{amt || "0"} {from}）</div>
            <div className="flex flex-col gap-1">
              {multiCodes.map((c) => (
                <button key={c} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-left text-sm hover:bg-slate-700" onClick={() => setTo(c)}>
                  <span className="w-10 font-semibold">{c}</span>
                  <span className="flex-1 text-slate-500 dark:text-slate-400">{fxName(c)}</span>
                  <span>{(convTo(c) ?? 0).toLocaleString("ja-JP", { maximumFractionDigits: 2 })}</span>
                  <span className="text-amber-300" onClick={(e) => { e.stopPropagation(); toggleFav(c); }}>{<LucideGlyph name="star" size={14} color={(favs.includes(c)) ? "#f59e0b" : "#cbd5e1"} />}</span>
                </button>
              ))}
            </div>
          </div>
          <div className={CARD}>
            <div className={CARDT}>{t("主要通貨（1単位 = 何円）")}</div>
            <div className="flex flex-col gap-1">
              {FX_MAJOR_TABLE.filter((c) => fx.rates[c]).map((c) => (
                <button key={c} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-left text-sm hover:bg-slate-700" onClick={() => { setFrom(c); setTo("JPY"); }}>
                  <span className="w-10 font-semibold">{c}</span>
                  <span className="flex-1 text-slate-500 dark:text-slate-400">{fxName(c) ?? ""}</span>
                  <span>¥{(jpyPer(c) ?? 0).toLocaleString("ja-JP", { maximumFractionDigits: 3 })}</span>
                </button>
              ))}
            </div>
          </div>
          {history.length > 0 && (
            <div className={CARD}>
              <div className={CARDT}>{t("換算履歴")}</div>
              <div className="flex flex-col gap-1">
                {history.map((h) => (
                  <div key={h.id} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm">
                    <span className="flex-1">{h.amt} {h.from} → {h.result.toLocaleString("ja-JP", { maximumFractionDigits: 2 })} {h.to}</span>
                    <button className={BTN2} onClick={() => { setAmt(h.amt); setFrom(h.from); setTo(h.to); }}>{t("再利用")}</button>
                    <button className="text-rose-400" onClick={() => setHistory((p) => p.filter((x) => x.id !== h.id))}><LucideGlyph name="x" size={13} /></button>
                  </div>
                ))}
              </div>
            </div>
          )}
          <p className="text-xs text-slate-500">
            {t("出典：")}{fx.source}（{fx.date || t("日次")} {t("更新）。銀行・両替所のレートとは異なります。")}{stale && <span className="text-amber-400"> {t("※通信エラーのため前回取得したレートを表示しています。")}</span>}
          </p>
          {phone && <p className="text-xs text-slate-600">{t("通貨は")}{Object.keys(fx.rates).length}{t("種類から選べます。")}</p>}
        </>
      )}
    </div>
  );
}

/* ---------------- 貯金プラン ---------------- */
interface SaveGoal { id: number; name: string; goal: string; already: string }
interface Deposit { id: number; date: string; amount: number; note: string }
export function SavingsApp() {
  const phone = usePhoneLayout();
  const [form, setForm] = useLocal("webos.savings.v1", { goal: "1000000", months: "24", already: "100000" });
  const { goal, months, already } = form;
  const [goals, setGoals] = useLocal<SaveGoal[]>("webos.savings.goals", []);
  const [deposits, setDeposits] = useLocal<Deposit[]>("webos.savings.deposits", []);
  const [goalName, setGoalName] = useState("");
  const [activeGoalId, setActiveGoalId] = useState<number | null>(null);
  const [deadline, setDeadline] = useState("");
  const [monthlyInput, setMonthlyInput] = useState("");
  const [bonusYear, setBonusYear] = useState("");
  const [depAmt, setDepAmt] = useState("");
  const [depNote, setDepNote] = useState("");
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((p) => ({ ...p, [k]: e.target.value }));
  const goalN = Math.max(0, parseFloat(goal) || 0), alreadyN = Math.max(0, parseFloat(already) || 0);
  const remain = Math.max(0, goalN - alreadyN);
  const monthsFromDeadline = useMemo(() => {
    if (!deadline) return null;
    const now = new Date(); const d = new Date(deadline + "T00:00:00");
    const m = (d.getFullYear() - now.getFullYear()) * 12 + (d.getMonth() - now.getMonth()) + (d.getDate() >= now.getDate() ? 0 : -1);
    return Math.max(1, m + 1);
  }, [deadline]);
  const monthsN = monthsFromDeadline ?? Math.max(1, parseInt(months) || 1);
  const per = remain / monthsN;
  const reachDate = useMemo(() => {
    const d = new Date();
    if (deadline) return new Date(deadline + "T00:00:00");
    d.setMonth(d.getMonth() + monthsN);
    return d;
  }, [monthsN, deadline]);
  const reach = t("{year}年{month}月", { "year": reachDate.getFullYear(), "month": reachDate.getMonth() + 1 });
  const daysLeft = Math.max(0, Math.ceil((reachDate.getTime() - Date.now()) / 86400000));
  const perDay = daysLeft > 0 ? remain / daysLeft : remain;
  const pct = Math.min(100, (alreadyN / Math.max(1, goalN)) * 100);
  const milestones = [25, 50, 75, 100];
  const nextMs = milestones.find((m) => pct < m);
  const monthlyN = parseFloat(monthlyInput) || 0;
  const bonusN = parseFloat(bonusYear) || 0;
  const monthsNeeded = useMemo(() => {
    if (remain <= 0) return 0;
    if (monthlyN <= 0 && bonusN <= 0) return null;
    let acc = 0;
    for (let m = 1; m <= 1200; m++) {
      acc += monthlyN;
      if (m % 6 === 0) acc += bonusN / 2;
      if (acc >= remain) return m;
    }
    return null;
  }, [remain, monthlyN, bonusN]);
  const predictDate = useMemo(() => {
    if (monthsNeeded === null) return "";
    const d = new Date();
    d.setMonth(d.getMonth() + monthsNeeded);
    return t("{year}年{month}月", { "year": d.getFullYear(), "month": d.getMonth() + 1 });
  }, [monthsNeeded]);
  const addDeposit = () => {
    const a = parseFloat(depAmt) || 0;
    if (a <= 0) return;
    setDeposits((p) => [{ id: Date.now(), date: new Date().toISOString().slice(0, 10), amount: a, note: depNote }, ...p].slice(0, 50));
    setForm((p) => ({ ...p, already: String((parseFloat(p.already) || 0) + a) }));
    setDepAmt(""); setDepNote("");
  };
  /* 記録の追加時は貯金額へ加算されるので、削除時はその分を差し戻して残高と記録を一致させる */
  const deleteDeposit = (d: Deposit) => {
    setDeposits((p) => p.filter((x) => x.id !== d.id));
    setForm((p) => ({ ...p, already: String(Math.max(0, (parseFloat(p.already) || 0) - d.amount)) }));
  };
  const depTotal = deposits.reduce((s, d) => s + d.amount, 0);
  const applyGoal = (g: SaveGoal) => {
    setActiveGoalId(g.id);
    setForm((p) => ({ ...p, goal: g.goal, already: g.already }));
  };
  const saveCurrentAsGoal = () => {
    if (!goalName.trim()) return;
    const g: SaveGoal = { id: Date.now(), name: goalName.trim(), goal, already };
    setGoals((p) => [...p, g]);
    setActiveGoalId(g.id);
    setGoalName("");
  };
  const syncGoal = () => {
    if (activeGoalId === null) return;
    setGoals((p) => p.map((g) => g.id === activeGoalId ? { ...g, goal, already } : g));
  };
  return (
    <div className={ROOT}>
      <AppHeader title={t("貯金プラン")} />
      <div className={STATGRID}>
        <Stat label={t("残り金額")} value={yen(remain)} sub={`${t("目標")} ${yen(goalN)}`} tone="rose" />
        <Stat label={t("毎月の必要額")} value={yen(per)} sub={`${monthsN}${t("か月")}／${t("週あたり約")} ${yen(per / 4.33)}`} tone="emerald" />
        <Stat label={t("残り日数")} value={`${daysLeft}${t("日")}`} sub={`${t("到達は")} ${reach} ${t("ごろ")}`} tone="sky" />
        <Stat label={t("1日あたりの必要額")} value={yen(perDay)} sub={`${t("達成率")} ${pct.toFixed(1)}%`} />
      </div>
      <div className={CARD}>
        <div className={`grid max-w-md gap-2 ${phone ? "grid-cols-1" : "grid-cols-3"}`}>
          <label className={LBL}>{t("目標額（円）")}<input className={IN} type="number" value={goal} onChange={set("goal")} /></label>
          <label className={LBL}>{t("現在の貯金（円）")}<input className={IN} type="number" value={already} onChange={set("already")} /></label>
          <label className={LBL}>{t("期間（か月）")}<input className={IN} type="number" value={months} onChange={set("months")} disabled={!!deadline} /></label>
          <label className={LBL}>{t("目標日（指定すると期間より優先）")}<input className={IN} type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
        </div>
        {goalN > 0 && remain === 0
          ? <div className="text-lg text-emerald-300">{<I18nText jp={"目標達成済みです！"} />}</div>
          : <div className="text-sm">{t("残り")}{yen(remain)} {t("を")}{monthsN} {t("か月で貯めるには…（到達は")}{reach} {t("ごろ）")}</div>}
        <div>
          <div className="relative h-4 max-w-md overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
            <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
            {milestones.slice(0, 3).map((m) => (
              <div key={m} className="absolute top-0 h-full w-px bg-slate-950/60" style={{ left: `${m}%` }} />
            ))}
          </div>
          <div className="mt-1 flex max-w-md justify-between text-[11px] text-slate-500"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>
          {nextMs && remain > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">{t("次の節目 {ms}% まであと {amount}", { ms: nextMs, amount: yen(Math.max(0, (goalN * nextMs) / 100 - alreadyN)) })}</p>}
        </div>
        {remain > 0 && <CopyResult text={t("貯金プラン：目標 {goal}（現在 {already}）\n残り {remain} を {monthsN} か月 → 毎月 {perMonth}（到達は {reach} ごろ）", { "goal": yen(goalN), "already": yen(alreadyN), "remain": yen(remain), "monthsN": monthsN, "perMonth": yen(per), "reach": reach })} />}
      </div>
      <div className={CARD}>
        <div className={CARDT}>{t("積立ペースからの達成予測")}</div>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("毎月の積立額（円）")}<input className={IN} type="number" value={monthlyInput} onChange={(e) => setMonthlyInput(e.target.value)} placeholder="30000" /></label>
          <label className={LBL}>{t("ボーナス加算（年額、円）")}<input className={IN} type="number" value={bonusYear} onChange={(e) => setBonusYear(e.target.value)} placeholder="0" /></label>
          {monthsNeeded !== null && remain > 0 && <p className="text-sm">{t("{months} か月で達成見込み（{date} ごろ）", { months: monthsNeeded, date: predictDate })}</p>}
          {monthsNeeded === null && remain > 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t("毎月の積立額を入力すると予測を表示します")}</p>}
        </div>
      </div>
      <div className={CARD}>
        <div className={CARDT}>{t("積立記録")}</div>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("積立額（円）")}<input className={IN} type="number" value={depAmt} onChange={(e) => setDepAmt(e.target.value)} /></label>
          <label className={LBL}>{t("メモ")}<input className={IN} value={depNote} onChange={(e) => setDepNote(e.target.value)} placeholder={t("給料日")} /></label>
          <button className={BTN} onClick={addDeposit}>{t("記録して貯金に加える")}</button>
        </div>
        {deposits.length > 0 && (
          <>
            <p className="text-sm text-slate-500 dark:text-slate-400">{t("合計（円）")}：{yen(depTotal)}（{deposits.length}{t("件")}）</p>
            <div className="flex max-h-40 flex-col gap-1 overflow-auto">
              {deposits.map((d) => (
                <div key={d.id} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm">
                  <span className="text-slate-500 dark:text-slate-400">{d.date}</span><span className="flex-1 truncate">{d.note}</span><span className="text-emerald-300">+{yen(d.amount)}</span>
                  <button className="text-rose-400" onClick={() => deleteDeposit(d)}><LucideGlyph name="x" size={13} /></button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      <div className={CARD}>
        <div className={CARDT}>{t("複数の貯金目標")}</div>
        <div className="flex flex-wrap items-end gap-2 phone-stack">
          <label className={LBL}>{t("目標の名前")}<input className={IN} value={goalName} onChange={(e) => setGoalName(e.target.value)} placeholder={t("旅行資金")} /></label>
          <button className={BTN} onClick={saveCurrentAsGoal}>{t("今の内容で目標を保存")}</button>
          {activeGoalId !== null && <button className={BTN2} onClick={syncGoal}>{t("選択中の目標を更新")}</button>}
        </div>
        <div className="flex flex-col gap-1">
          {goals.map((g) => {
            const gn = parseFloat(g.goal) || 0, an = parseFloat(g.already) || 0;
            const gp = Math.min(100, (an / Math.max(1, gn)) * 100);
            return (
              <div key={g.id} className={`flex items-center gap-2 rounded px-2 py-1 text-sm ${g.id === activeGoalId ? "bg-sky-900/50 ring-1 ring-sky-600" : "bg-slate-100 dark:bg-slate-800"}`}>
                <span className="w-24 truncate">{g.name}</span>
                <div className="h-3 flex-1 overflow-hidden rounded bg-slate-200 dark:bg-slate-900"><div className="h-full rounded bg-emerald-500" style={{ width: `${gp}%` }} /></div>
                <span>{yen(an)} / {yen(gn)}</span>
                <button className={BTN2} onClick={() => applyGoal(g)}>{t("使う")}</button>
                <button className="text-rose-400" onClick={() => setGoals((p) => p.filter((x) => x.id !== g.id))}><LucideGlyph name="x" size={13} /></button>
              </div>
            );
          })}
          {goals.length === 0 && <p className="text-sm text-slate-500">{t("目標はまだ保存されていません。")}</p>}
        </div>
      </div>
    </div>
  );
}
