import { useEffect, useMemo, useState } from "react";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal, yen } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

/* ---------------- 家計簿 ---------------- */
interface Exp { id: number; date: string; cat: string; memo: string; amount: number }
const CATS = ["食費", "交通", "住居", "光熱費", "通信", "娯楽", "医療", "教育", "その他"];
export function ExpenseApp() {
  const [items, setItems] = useLocal<Exp[]>("webos.expense.items", []);
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [cat, setCat] = useState(CATS[0]);
  const [memo, setMemo] = useState("");
  const [amount, setAmount] = useState("");
  const [msg, setMsg] = useState("");
  const shown = items.filter((i) => i.date.startsWith(month));
  const total = shown.reduce((s, i) => s + i.amount, 0);
  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of shown) m.set(i.cat, (m.get(i.cat) ?? 0) + i.amount);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [shown]);
  const add = () => {
    const a = parseFloat(amount);
    if (!a || a <= 0) { setMsg("金額は0より大きい数で入力してください"); return; }
    setMsg("");
    setItems((p) => [{ id: Date.now(), date: `${month}-${String(new Date().getDate()).padStart(2, "0")}`, cat, memo: memo || cat, amount: a }, ...p]);
    setMemo(""); setAmount("");
  };
  return (
    <div className={ROOT}>
      <div className={H}>🧾 家計簿</div>
      <div className="flex flex-wrap items-end gap-2 phone-stack">
        <label className={LBL}>月<input type="month" className={IN} value={month} onChange={(e) => setMonth(e.target.value)} /></label>
        <label className={LBL}>カテゴリ<select className={IN} value={cat} onChange={(e) => setCat(e.target.value)}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className={LBL}>メモ<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="スーパー" /></label>
        <label className={LBL}>金額<input className={IN} type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1200" /></label>
        <button className={BTN} onClick={add}>追加</button>
      </div>
      {msg && <p className="text-sm text-rose-300">{msg}</p>}
      <div className="text-lg">合計 <b>{yen(total)}</b>（{shown.length}件）</div>
      <div className="flex flex-col gap-1">
        {byCat.map(([c, v]) => (
          <div key={c} className="flex items-center gap-2 text-sm">
            <span className="w-16">{c}</span>
            <div className="h-3 flex-1 overflow-hidden rounded bg-slate-800"><div className="h-full rounded bg-sky-500" style={{ width: `${total ? Math.max(4, (v / total) * 100) : 4}%` }} /></div>
            <span>{yen(v)}</span>
          </div>
        ))}
      </div>
      {shown.length === 0 && <p className="text-sm text-slate-500">この月の記録はまだありません。</p>}
      <div className="flex flex-col gap-1">
        {shown.slice(0, 30).map((i) => (
          <div key={i.id} className="flex items-center gap-2 rounded bg-slate-800 px-2 py-1 text-sm">
            <span className="text-slate-400">{i.date.slice(5)}</span><span className="rounded bg-slate-700 px-1.5 text-xs">{i.cat}</span>
            <span className="flex-1 truncate">{i.memo}</span><span>{yen(i.amount)}</span>
            <button className="text-rose-400" onClick={() => setItems((p) => p.filter((x) => x.id !== i.id))}>✕</button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- ローン計算 ---------------- */
export function LoanApp() {
  const phone = usePhoneLayout();
  const [principal, setPrincipal] = useState("30000000");
  const [rate, setRate] = useState("1.0");
  const [years, setYears] = useState("35");
  const r = useMemo(() => {
    const P = parseFloat(principal) || 0, ar = (parseFloat(rate) || 0) / 100, n = (parseFloat(years) || 0) * 12;
    if (!P || !n) return null;
    const mr = ar / 12;
    const pay = mr === 0 ? P / n : (P * mr * Math.pow(1 + mr, n)) / (Math.pow(1 + mr, n) - 1);
    if (!isFinite(pay)) return null;
    return { pay, total: pay * n, interest: pay * n - P };
  }, [principal, rate, years]);
  return (
    <div className={ROOT}>
      <div className={H}>🏠 ローン返済計算（元利均等）</div>
      <div className={`grid max-w-md gap-2 ${phone ? "grid-cols-1" : "grid-cols-3"}`}>
        <label className={LBL}>借入額（円）<input className={IN} type="number" value={principal} onChange={(e) => setPrincipal(e.target.value)} /></label>
        <label className={LBL}>年利（%）<input className={IN} type="number" step="0.1" value={rate} onChange={(e) => setRate(e.target.value)} /></label>
        <label className={LBL}>期間（年）<input className={IN} type="number" value={years} onChange={(e) => setYears(e.target.value)} /></label>
      </div>
      {!r && <p className="text-sm text-rose-300">借入額と期間（年）を入力してください（0は不可）。</p>}
      {r && (
        <div className="flex flex-col gap-1 text-sm">
          <div>毎月の返済額：<b className="text-lg">{yen(r.pay)}</b></div>
          <div>総返済額：{yen(r.total)}</div>
          <div>利息合計：<span className="text-rose-300">{yen(r.interest)}</span></div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 複利計算 ---------------- */
export function CompoundApp() {
  const phone = usePhoneLayout();
  const [p0, setP0] = useState("1000000");
  const [monthly, setMonthly] = useState("30000");
  const [rate, setRate] = useState("5");
  const [years, setYears] = useState("20");
  const rows = useMemo(() => {
    const P = parseFloat(p0) || 0, M = parseFloat(monthly) || 0, ar = (parseFloat(rate) || 0) / 100, Y = Math.min(60, parseInt(years) || 0);
    const out: { y: number; bal: number; paid: number }[] = [];
    let bal = P;
    for (let y = 1; y <= Y; y++) {
      for (let m = 0; m < 12; m++) bal = bal * (1 + ar / 12) + M;
      out.push({ y, bal, paid: P + M * 12 * y });
    }
    return out;
  }, [p0, monthly, rate, years]);
  const last = rows[rows.length - 1];
  return (
    <div className={ROOT}>
      <div className={H}>📈 複利・積立シミュレーション</div>
      <div className={`grid max-w-lg gap-2 ${phone ? "grid-cols-1" : "grid-cols-4"}`}>
        <label className={LBL}>元本（円）<input className={IN} type="number" value={p0} onChange={(e) => setP0(e.target.value)} /></label>
        <label className={LBL}>毎月積立（円）<input className={IN} type="number" value={monthly} onChange={(e) => setMonthly(e.target.value)} /></label>
        <label className={LBL}>年利（%）<input className={IN} type="number" step="0.1" value={rate} onChange={(e) => setRate(e.target.value)} /></label>
        <label className={LBL}>年数<input className={IN} type="number" value={years} onChange={(e) => setYears(e.target.value)} /></label>
      </div>
      {!last && <p className="text-sm text-rose-300">年数を1以上で入力してください。</p>}
      {last && <div className="text-sm">{last.y}年後：<b className="text-lg">{yen(last.bal)}</b>（元本合計 {yen(last.paid)}、運用益 <span className="text-emerald-300">{yen(last.bal - last.paid)}</span>）</div>}
      <div className="flex max-w-lg flex-col gap-0.5 text-sm">
        {rows.filter((_, i) => i % 5 === 4 || i === rows.length - 1).map((r) => (
          <div key={r.y} className="flex justify-between rounded bg-slate-800 px-2 py-1"><span>{r.y}年目</span><span>{yen(r.bal)}</span></div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- 税金計算 ---------------- */
export function TaxCalcApp() {
  const [amount, setAmount] = useState("1100");
  const [mode, setMode] = useState<"incl" | "excl">("incl");
  const [income, setIncome] = useState("6000000");
  const tax = useMemo(() => {
    const a = Math.max(0, parseFloat(amount) || 0);
    return mode === "incl" ? { excl: a / 1.1, tax: a - a / 1.1 } : { excl: a, tax: a * 0.1 };
  }, [amount, mode]);
  const incomeTax = useMemo(() => {
    const inc = Math.max(0, parseFloat(income) || 0);
    const taxable = Math.max(0, inc - 480000 - inc * 0.1 - 650000); // rough: basic + social approx
    const brackets: [number, number, number][] = [
      [1950000, 0.05, 0], [3300000, 0.1, 97500], [6950000, 0.2, 427500],
      [9000000, 0.23, 636000], [18000000, 0.33, 1536000], [40000000, 0.4, 2796000], [Infinity, 0.45, 4796000],
    ];
    const b = brackets.find(([lim]) => taxable <= lim) ?? brackets[brackets.length - 1];
    return Math.max(0, taxable * b[1] - b[2]);
  }, [income]);
  return (
    <div className={ROOT}>
      <div className={H}>🧮 税金計算</div>
      <div className="flex flex-wrap items-end gap-2 phone-stack">
        <label className={LBL}>金額（円）<input className={IN} type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <div className="flex gap-1">
          <button className={mode === "incl" ? BTN : BTN2} onClick={() => setMode("incl")}>税込から</button>
          <button className={mode === "excl" ? BTN : BTN2} onClick={() => setMode("excl")}>税抜から</button>
        </div>
      </div>
      <div className="text-sm">税抜：{yen(tax.excl)}／消費税（10%）：{yen(tax.tax)}／税込：{yen(tax.excl + tax.tax)}</div>
      <hr className="border-slate-700" />
      <label className={LBL}>年収（円）から所得税の概算<input className={IN} type="number" value={income} onChange={(e) => setIncome(e.target.value)} /></label>
      <div className="text-sm">所得税（概算）：<b>{yen(incomeTax)}</b>／手取り目安：{yen(Math.max(0, parseFloat(income) || 0) - incomeTax - Math.max(0, parseFloat(income) || 0) * 0.15)}（社会保険料15%想定）</div>
      <p className="text-xs text-slate-500">※概算です。正確な計算は税務署・税理士に確認してください。</p>
    </div>
  );
}

/* ---------------- 割り勘 ---------------- */
export function SplitBillApp() {
  const phone = usePhoneLayout();
  const [total, setTotal] = useState("10000");
  const [people, setPeople] = useState("4");
  const [unit, setUnit] = useState("100");
  const r = useMemo(() => {
    const T = parseFloat(total) || 0, n = Math.max(1, parseInt(people) || 1), u = Math.max(1, parseInt(unit) || 1);
    const raw = T / n;
    const per = Math.ceil(raw / u) * u;
    return { raw, per, collect: per * n, diff: per * n - T };
  }, [total, people, unit]);
  return (
    <div className={ROOT}>
      <div className={H}>🍻 割り勘計算</div>
      <div className={`grid max-w-md gap-2 ${phone ? "grid-cols-1" : "grid-cols-3"}`}>
        <label className={LBL}>合計（円）<input className={IN} type="number" value={total} onChange={(e) => setTotal(e.target.value)} /></label>
        <label className={LBL}>人数<input className={IN} type="number" value={people} onChange={(e) => setPeople(e.target.value)} /></label>
        <label className={LBL}>丸め単位（円）<input className={IN} type="number" value={unit} onChange={(e) => setUnit(e.target.value)} /></label>
      </div>
      <div className="text-sm">1人あたり（端数なし）：{yen(r.raw)}</div>
      <div className="text-lg">1人 <b>{yen(r.per)}</b> ずつ集めると {yen(r.collect)}（余り {yen(r.diff)}）</div>
    </div>
  );
}

/* ---------------- 割引計算 ---------------- */
export function DiscountApp() {
  const phone = usePhoneLayout();
  const [price, setPrice] = useState("3980");
  const [off1, setOff1] = useState("20");
  const [off2, setOff2] = useState("0");
  const p = Math.max(0, parseFloat(price) || 0);
  const o1 = parseFloat(off1) || 0, o2 = parseFloat(off2) || 0;
  const clampOff = (v: number) => Math.min(100, Math.max(0, v));
  const after1 = p * (1 - clampOff(o1) / 100);
  const after2 = after1 * (1 - clampOff(o2) / 100);
  return (
    <div className={ROOT}>
      <div className={H}>🏷️ 割引計算</div>
      <div className={`grid max-w-md gap-2 ${phone ? "grid-cols-1" : "grid-cols-3"}`}>
        <label className={LBL}>価格（円）<input className={IN} type="number" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        <label className={LBL}>割引1（%）<input className={IN} type="number" value={off1} onChange={(e) => setOff1(e.target.value)} /></label>
        <label className={LBL}>追加割引（%）<input className={IN} type="number" value={off2} onChange={(e) => setOff2(e.target.value)} /></label>
      </div>
      <div className="flex gap-1 phone-wrap">{[10, 20, 30, 50].map((v) => <button key={v} className={BTN2} onClick={() => setOff1(String(v))}>{v}% OFF</button>)}</div>
      {(o1 < 0 || o1 > 100 || o2 < 0 || o2 > 100) && <p className="text-sm text-amber-300">割引率は0〜100%の範囲で計算しています。</p>}
      <div className="text-lg">{yen(p)} → <b className="text-emerald-300">{yen(after2)}</b>（{yen(p - after2)} お得）</div>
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
const FX_NAMES: Record<string, string> = {
  JPY: "日本円", USD: "米ドル", EUR: "ユーロ", GBP: "英ポンド", AUD: "豪ドル",
  CNY: "人民元", KRW: "韓国ウォン", TWD: "台湾ドル", THB: "タイバーツ",
  HKD: "香港ドル", SGD: "シンガポールドル", CAD: "カナダドル", CHF: "スイスフラン",
  NZD: "NZドル", INR: "インドルピー", VND: "ベトナムドン", PHP: "フィリピンペソ",
  IDR: "インドネシアルピア", MYR: "マレーシアリンギット", BRL: "ブラジルレアル",
  MXN: "メキシコペソ", ZAR: "南アフリカランド", AED: "UAEディルハム", TRY: "トルコリラ",
};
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

export function CurrencyApp() {
  const phone = usePhoneLayout();
  const [amt, setAmt] = useState("100");
  const [from, setFrom] = useState("USD");
  const [to, setTo] = useState("JPY");
  const [fx, setFx] = useState<FxData | null>(null);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [stale, setStale] = useState(false);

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

  const rate = fx && fx.rates[from] && fx.rates[to] ? fx.rates[to] / fx.rates[from] : null;
  const val = rate !== null ? (parseFloat(amt) || 0) * rate : null;
  const jpyPer = (code: string) =>
    fx && fx.rates[code] ? fx.rates["JPY"] / fx.rates[code] : null;

  const opts = (sel: string, set: (v: string) => void) => (
    <select className={IN} value={sel} onChange={(e) => set(e.target.value)}>
      {codes.map((c) => <option key={c} value={c}>{c}{FX_NAMES[c] ? `（${FX_NAMES[c]}）` : ""}</option>)}
    </select>
  );

  return (
    <div className={ROOT}>
      <div className={H}>💱 通貨換算（実レート）</div>
      {busy && !fx && <p className="text-sm text-slate-400">レートを取得中…</p>}
      {failed && (
        <div className="max-w-md rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          レートを取得できませんでした（通信エラー）。
          <button className="ml-2 rounded bg-slate-700 px-3 py-1 text-slate-100" onClick={() => void load()}>再試行</button>
        </div>
      )}
      {fx && (
        <>
          <div className="flex flex-wrap items-end gap-2 phone-stack">
            <label className={LBL}>金額<input className={IN} type="number" value={amt} onChange={(e) => setAmt(e.target.value)} /></label>
            <label className={LBL}>変換元{opts(from, setFrom)}</label>
            <button className={BTN2} onClick={() => { setFrom(to); setTo(from); }}>⇄</button>
            <label className={LBL}>変換先{opts(to, setTo)}</label>
            <button className={BTN2} onClick={() => void load()} disabled={busy}>{busy ? "更新中…" : "↻ 更新"}</button>
          </div>
          <div className="text-xl"><b>{val !== null ? val.toLocaleString("ja-JP", { maximumFractionDigits: 2 }) : "—"}</b> {to}</div>
          {rate !== null && <p className="text-sm text-slate-400">1 {from} = {rate.toLocaleString("ja-JP", { maximumFractionDigits: 4 })} {to}</p>}
          <div className="max-w-md">
            <div className="mb-1 text-xs font-semibold text-slate-400">主要通貨（1単位 = 何円）</div>
            <div className="flex flex-col gap-1">
              {FX_MAJOR_TABLE.filter((c) => fx.rates[c]).map((c) => (
                <button key={c} className="flex items-center gap-2 rounded bg-slate-800 px-2 py-1.5 text-left text-sm hover:bg-slate-700" onClick={() => { setFrom(c); setTo("JPY"); }}>
                  <span className="w-10 font-semibold">{c}</span>
                  <span className="flex-1 text-slate-400">{FX_NAMES[c] ?? ""}</span>
                  <span>¥{(jpyPer(c) ?? 0).toLocaleString("ja-JP", { maximumFractionDigits: 3 })}</span>
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-slate-500">
            出典：{fx.source}（{fx.date || "日次"} 更新）。銀行・両替所のレートとは異なります。
            {stale && <span className="text-amber-400"> ※通信エラーのため前回取得したレートを表示しています。</span>}
          </p>
          {phone && <p className="text-xs text-slate-600">通貨は{Object.keys(fx.rates).length}種類から選べます。</p>}
        </>
      )}
    </div>
  );
}

/* ---------------- 貯金プラン ---------------- */
export function SavingsApp() {
  const phone = usePhoneLayout();
  const [goal, setGoal] = useState("1000000");
  const [months, setMonths] = useState("24");
  const [already, setAlready] = useState("100000");
  const goalN = Math.max(0, parseFloat(goal) || 0), alreadyN = Math.max(0, parseFloat(already) || 0);
  const remain = Math.max(0, goalN - alreadyN);
  const monthsN = Math.max(1, parseInt(months) || 1);
  const per = remain / monthsN;
  return (
    <div className={ROOT}>
      <div className={H}>🐷 貯金プラン</div>
      <div className={`grid max-w-md gap-2 ${phone ? "grid-cols-1" : "grid-cols-3"}`}>
        <label className={LBL}>目標額（円）<input className={IN} type="number" value={goal} onChange={(e) => setGoal(e.target.value)} /></label>
        <label className={LBL}>現在の貯金（円）<input className={IN} type="number" value={already} onChange={(e) => setAlready(e.target.value)} /></label>
        <label className={LBL}>期間（か月）<input className={IN} type="number" value={months} onChange={(e) => setMonths(e.target.value)} /></label>
      </div>
      {goalN > 0 && remain === 0 ? <div className="text-lg text-emerald-300">🎉 目標達成済みです！</div> : <div className="text-sm">残り {yen(remain)} を {monthsN} か月で貯めるには…</div>}
      <div className="text-xl">毎月 <b className="text-emerald-300">{yen(per)}</b>（週あたり約 {yen(per / 4.33)}）</div>
      <div className="h-4 max-w-md overflow-hidden rounded bg-slate-800">
        <div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, (alreadyN / Math.max(1, goalN)) * 100)}%` }} />
      </div>
      <div className="text-xs text-slate-400">達成率 {Math.min(100, (alreadyN / Math.max(1, goalN)) * 100).toFixed(1)}%</div>
    </div>
  );
}
