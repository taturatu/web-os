import { useMemo, useState } from "react";
import { LucideGlyph, StarRating } from "../../components/AppIcon";
import { AppHeader, BTN, BTN2, CARD as KIT_CARD, IN, LBL, ROOT, ROW, SECT as KIT_SECT, SEL, Switch, Tabs, useLocal, yen } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-newlife";

/* 400本化バッチ（2026-11-30）：生活・家庭の新規アプリ20本。
   B14（2026-12-01）で全20本を完全改修：デザイン刷新（アプリ別アクセント色の
   ヘッダー／KPIカード／セクション構成）＋実用機能を各10個以上追加。
   既存の保存キー（webos.menu.*／webos.shoppingcalc.*／webos.coupon.*／
   webos.pointcards.*／webos.medlog.*／webos.diary.*／webos.petlog.*／
   webos.watchlog.*／webos.giftlog.*／webos.travelog.*／webos.packing.*／
   webos.moving.*／webos.carlog.*／webos.memoryday.*／webos.cleaning.*／
   webos.groceryprice.*／webos.laundry.*／webos.emergency.*／
   webos.routinememo.*／webos.trashday.*）は形式不変で維持し、追加分は
   新規キー（webos.newlife.*）と optional フィールドのみを使う。
   日付はすべてローカル日付（YYYY-MM-DD）で扱い、UTC ずれを避ける。 */

/* D14: local CARD/SECT now alias the shared WebUI kit (light/dark). */
const CARD = KIT_CARD;
const NUM = IN + " w-full font-mono";
const SECT = KIT_SECT;
const num = (s: string) => {
  const v = parseFloat(s);
  return isNaN(v) ? 0 : v;
};
function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 py-1 last:border-0 dark:border-slate-700/50">
      <span className="text-xs text-slate-500 dark:text-slate-400">{k}</span>
      <span className="font-mono text-sm tabular-nums">{v}</span>
    </div>
  );
}
const dstr = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const todayStr = () => dstr(new Date());
const parseD = (s: string) => new Date(s + "T00:00:00");
const diffDays = (a: string, b: string) => Math.round((parseD(a).getTime() - parseD(b).getTime()) / 86400000);
const addDays = (s: string, n: number) => {
  const d = parseD(s);
  d.setDate(d.getDate() + n);
  return dstr(d);
};
const WD_JA = ["日", "月", "火", "水", "木", "金", "土"];
const wdOf = (s: string) => WD_JA[parseD(s).getDay()];
let uidC = 0;
const uid = () => `${Date.now()}-${uidC++}`;
const EMPTY = <div className="rounded-[10px] px-2.5 py-3 text-sm text-slate-500 dark:text-slate-400">{t("まだ登録がありません")}</div>;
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

/* ---------- B14 共通部品（このファイル内専用） ---------- */
const ACC: Record<string, { chip: string; grad: string; bar: string }> = {
  violet: { chip: "bg-violet-500/15 text-violet-600 ring-violet-400/40 dark:text-violet-300", grad: "from-violet-500/20", bar: "bg-violet-500" },
  sky: { chip: "bg-sky-500/15 text-sky-600 ring-sky-400/40 dark:text-sky-300", grad: "from-sky-500/20", bar: "bg-sky-500" },
  emerald: { chip: "bg-emerald-500/15 text-emerald-600 ring-emerald-400/40 dark:text-emerald-300", grad: "from-emerald-500/20", bar: "bg-emerald-500" },
  amber: { chip: "bg-amber-500/15 text-amber-600 ring-amber-400/40 dark:text-amber-300", grad: "from-amber-500/20", bar: "bg-amber-500" },
  cyan: { chip: "bg-cyan-500/15 text-cyan-600 ring-cyan-400/40 dark:text-cyan-300", grad: "from-cyan-500/20", bar: "bg-cyan-500" },
  rose: { chip: "bg-rose-500/15 text-rose-600 ring-rose-400/40 dark:text-rose-300", grad: "from-rose-500/20", bar: "bg-rose-500" },
  teal: { chip: "bg-teal-500/15 text-teal-600 ring-teal-400/40 dark:text-teal-300", grad: "from-teal-500/20", bar: "bg-teal-500" },
  lime: { chip: "bg-lime-500/15 text-lime-600 ring-lime-400/40 dark:text-lime-300", grad: "from-lime-500/20", bar: "bg-lime-500" },
  orange: { chip: "bg-orange-500/15 text-orange-600 ring-orange-400/40 dark:text-orange-300", grad: "from-orange-500/20", bar: "bg-orange-500" },
  fuchsia: { chip: "bg-fuchsia-500/15 text-fuchsia-600 ring-fuchsia-400/40 dark:text-fuchsia-300", grad: "from-fuchsia-500/20", bar: "bg-fuchsia-500" },
};
/* D14: header is the kit AppHeader — no emoji icon tile (icon/acc kept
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
    <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-900">
      <div className={`h-full rounded-full transition-all duration-200 ${a.bar}`} style={{ width: Math.max(0, Math.min(100, pct)) + "%" }} />
    </div>
  );
}

/* ---------------- 1. 献立プランナー ---------------- */
const DAYS = ["月曜日", "火曜日", "水曜日", "木曜日", "金曜日", "土曜日", "日曜日"];
const MEALS = ["朝", "昼", "夕"];
type MemoItem = { id: string; name: string; done: boolean };
export function MenuApp() {
  const [plan, setPlan] = useLocal<Record<string, string>>("webos.menu.plan.v1", {});
  const [memo, setMemo] = useLocal<MemoItem[]>("webos.menu.memo.v1", []);
  const [hist, setHist] = useLocal<string[]>("webos.newlife.menu.hist.v1", []);
  const [dinnerOnly, setDinnerOnly] = useLocal("webos.newlife.menu.dinneronly.v1", false);
  const [copyFrom, setCopyFrom] = useState(0);
  const [copyTo, setCopyTo] = useState(1);
  const [memoInput, setMemoInput] = useState("");
  const [suggestion, setSuggestion] = useState("");
  const filledDays = DAYS.filter((_, di) => MEALS.some((m) => (plan[`${di}-${m}`] ?? "").trim())).length;
  const setCell = (key: string, v: string) => {
    setPlan({ ...plan, [key]: v });
    const w = v.trim();
    if (w && !hist.includes(w)) setHist([w, ...hist].slice(0, 40));
  };
  const transfer = () => {
    const names = new Set(memo.map((m) => m.name));
    const add: MemoItem[] = [];
    Object.values(plan).forEach((v) =>
      v.split(/[、,・\s]+/).filter(Boolean).forEach((w) => {
        if (!names.has(w)) { names.add(w); add.push({ id: uid(), name: w, done: false }); }
      })
    );
    setMemo([...memo, ...add]);
  };
  const copyDay = () => {
    const next = { ...plan };
    MEALS.forEach((m) => { next[`${copyTo}-${m}`] = plan[`${copyFrom}-${m}`] ?? ""; });
    setPlan(next);
  };
  const suggest = () => {
    const pool = [...new Set([...hist, ...Object.values(plan).map((v) => v.trim()).filter(Boolean)])];
    if (!pool.length) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    setSuggestion(pick);
  };
  const planText = DAYS.map((d, di) =>
    `${t(d)}: ` + MEALS.map((m) => `${t(m)}=${plan[`${di}-${m}`] || "-"}`).join(" / ")).join("\n");
  const memoText = memo.map((m) => `${m.done ? "✓" : "・"} ${m.name}`).join("\n");
  const shownMeals = dinnerOnly ? ["夕"] : MEALS;
  return (
    <div className={ROOT}>
      <Head icon="🍽️" title={t("献立プランナー")} sub={t("1週間の献立と買い物メモ")} acc="orange" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("入力済みの日")} v={filledDays + " / 7"} acc="orange" />
        <Kpi k={t("買い物メモ")} v={String(memo.length)} acc="orange" />
        <Kpi k={t("買ったもの")} v={String(memo.filter((m) => m.done).length)} acc="orange" />
      </div>
      <div className="flex flex-wrap gap-2">
        <span className="inline-flex h-9 items-center gap-2 text-sm"><Switch checked={dinnerOnly} onChange={setDinnerOnly} label={t("夕食だけ表示")} />{t("夕食だけ表示")}</span>
        <button className={BTN2} onClick={() => setPlan({})}>{t("献立を全て消す")}</button>
      </div>
      <div className="flex flex-col gap-2">
        {DAYS.map((d, di) => (
          <div key={d} className={CARD}>
            <div className="mb-2 flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">{t(d)}</span>
              <button className="ml-auto text-xs text-slate-500 dark:text-slate-400 underline" onClick={() => {
                const next = { ...plan }; MEALS.forEach((m) => { next[`${di}-${m}`] = ""; }); setPlan(next);
              }}>{t("この日を消す")}</button>
            </div>
            <div className={`grid gap-2 ${dinnerOnly ? "grid-cols-1" : "grid-cols-3"}`}>
              {shownMeals.map((m) => (
                <label key={m} className={LBL}>{t(m)}
                  <input className={IN} value={plan[`${di}-${m}`] ?? ""}
                    placeholder={t("メニュー")} list="menu-hist"
                    onChange={(e) => setCell(`${di}-${m}`, e.target.value)} />
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      <datalist id="menu-hist">{hist.map((w) => <option key={w} value={w} />)}</datalist>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("献立のヒント")}</div>
        <div className="flex flex-wrap items-center gap-2">
          <button className={BTN2} onClick={suggest}>{t("夕食をランダム提案")}</button>
          {suggestion && <>
            <span className="text-sm font-semibold">{suggestion}</span>
            <button className={BTN2} onClick={() => setCell("0-夕", suggestion)}>{t("月曜の夕食に入れる")}</button>
          </>}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("コピー元")}
            <select className={SEL} value={copyFrom} onChange={(e) => setCopyFrom(Number(e.target.value))}>
              {DAYS.map((d, i) => <option key={d} value={i}>{t(d)}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("コピー先")}
            <select className={SEL} value={copyTo} onChange={(e) => setCopyTo(Number(e.target.value))}>
              {DAYS.map((d, i) => <option key={d} value={i}>{t(d)}</option>)}
            </select>
          </label>
          <button className={BTN2} onClick={copyDay}>{t("曜日へコピー")}</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <CopyBtn text={planText} label={t("献立をコピー")} />
          <button className={BTN2} onClick={() => saveTextFile("menu.txt", planText)}>{t("ファイルに保存")}</button>
        </div>
      </div>
      <button className={BTN} onClick={transfer}>{t("献立を買い物メモへ転記")}</button>
      <div className={CARD}>
        <div className="mb-2 flex items-center gap-2">
          <span className={SECT}>{t("買い物メモ")}</span>
          <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">{memo.filter((m) => !m.done).length} {t("件未購入")}</span>
        </div>
        <div className="mb-2 flex gap-2">
          <input className={IN + " flex-1"} value={memoInput} placeholder={t("買い物メモに追加")}
            onChange={(e) => setMemoInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && memoInput.trim()) { setMemo([...memo, { id: uid(), name: memoInput.trim(), done: false }]); setMemoInput(""); } }} />
          <button className={BTN2} onClick={() => { if (memoInput.trim()) { setMemo([...memo, { id: uid(), name: memoInput.trim(), done: false }]); setMemoInput(""); } }}><LucideGlyph name="plus" size={13} /> {t("追加")}</button>
        </div>
        {memo.length === 0 ? EMPTY : [...memo].sort((a, b) => Number(a.done) - Number(b.done)).map((m) => (
          <div key={m.id} className={ROW}>
            <input type="checkbox" checked={m.done}
              onChange={() => setMemo(memo.map((x) => x.id === m.id ? { ...x, done: !x.done } : x))} />
            <span className={"flex-1 text-sm " + (m.done ? "text-slate-500 dark:text-slate-400 line-through" : "")}>{m.name}</span>
            <button className={BTN2} onClick={() => setMemo(memo.filter((x) => x.id !== m.id))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        {memo.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => setMemo(memo.filter((m) => !m.done))}>{t("買ったものを消す")}</button>
            <CopyBtn text={memoText} label={t("メモをコピー")} />
          </div>
        )}
      </div>
      {hist.length > 0 && (
        <div className={CARD}>
          <div className={SECT + " mb-1"}>{t("最近のメニュー")}</div>
          <div className="flex flex-wrap gap-1">
            {hist.slice(0, 12).map((w) => <span key={w} className="rounded bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-900/60 dark:ring-0 px-2 py-0.5 text-xs">{w}</span>)}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 2. 買い物計算機 ---------------- */
type ShopItem = { id: string; name: string; price: string; qty: string; rate?: number };
type ShopSession = { id: string; at: string; total: number; count: number };
export function ShoppingcalcApp() {
  const [items, setItems] = useLocal<ShopItem[]>(
    "webos.shoppingcalc.items.v1", [{ id: "seed1", name: "", price: "198", qty: "1" }]);
  const [budget, setBudget] = useLocal("webos.shoppingcalc.budget.v1", "5000");
  const [discount, setDiscount] = useLocal("webos.newlife.shoppingcalc.discount.v1", "0");
  const [roundMode, setRoundMode] = useLocal<"floor" | "round">("webos.newlife.shoppingcalc.round.v1", "floor");
  const [sessions, setSessions] = useLocal<ShopSession[]>("webos.newlife.shoppingcalc.sessions.v1", []);
  const rnd = (v: number) => roundMode === "floor" ? Math.floor(v) : Math.round(v);
  const lineTax = (it: ShopItem) => rnd(num(it.price) * num(it.qty) * ((it.rate ?? 10) / 100));
  const subtotal = items.reduce((s, it) => s + num(it.price) * num(it.qty), 0);
  const tax = items.reduce((s, it) => s + lineTax(it), 0);
  const gross = subtotal + tax;
  const disc = rnd(gross * (num(discount) / 100));
  const total = gross - disc;
  const remain = num(budget) - total;
  const totalQty = items.reduce((s, it) => s + num(it.qty), 0);
  const avgLine = items.length ? Math.round(subtotal / items.length) : 0;
  const budgetPct = num(budget) > 0 ? (total / num(budget)) * 100 : 0;
  const monthSessions = sessions.filter((s) => s.at.startsWith(todayStr().slice(0, 7)));
  const monthTotal = monthSessions.reduce((s, x) => s + x.total, 0);
  const set = (id: string, patch: Partial<ShopItem>) =>
    setItems(items.map((x) => x.id === id ? { ...x, ...patch } : x));
  const receipt = [
    ...items.filter((i) => i.name || num(i.price) > 0).map((i) => `${i.name || "-"} ${yen(num(i.price))} x${num(i.qty)} = ${yen(num(i.price) * num(i.qty))}`),
    `${t("小計（税抜）")} ${yen(subtotal)}`, `${t("消費税")} ${yen(tax)}`,
    ...(disc > 0 ? [`${t("割引")} -${yen(disc)}`] : []),
    `${t("合計（税込）")} ${yen(total)}`,
  ].join("\n");
  const csv = toCsv([[t("商品名"), t("単価"), t("個数"), t("税率"), t("金額")],
    ...items.map((i) => [i.name, i.price, i.qty, String(i.rate ?? 10), String(num(i.price) * num(i.qty))])]);
  return (
    <div className={ROOT}>
      <Head icon="receipt" title={t("買い物計算機")} sub={t("買い物中の合計と予算管理")} acc="sky" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("合計（税込）")} v={yen(total)} acc="sky" />
        <Kpi k={t("予算残")} v={yen(remain)} acc="sky" />
        <Kpi k={t("合計個数")} v={String(totalQty)} acc="sky" />
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={LBL}>{t("予算（円）")}
          <input className={NUM} value={budget} inputMode="decimal" onChange={(e) => setBudget(e.target.value)} />
        </label>
        <label className={LBL}>{t("割引（%）")}
          <input className={NUM} value={discount} inputMode="decimal" onChange={(e) => setDiscount(e.target.value)} />
        </label>
        <label className={LBL}>{t("端数処理")}
          <select className={SEL} value={roundMode} onChange={(e) => setRoundMode(e.target.value as "floor" | "round")}>
            <option value="floor">{t("切り捨て")}</option>
            <option value="round">{t("四捨五入")}</option>
          </select>
        </label>
      </div>
      <div className="flex flex-col gap-2">
        {items.map((it) => (
          <div key={it.id} className="flex items-center gap-2">
            <input className={IN + " flex-1"} value={it.name} placeholder={t("商品名")} onChange={(e) => set(it.id, { name: e.target.value })} />
            <input className={NUM + " w-24"} value={it.price} inputMode="decimal" placeholder={t("単価")} onChange={(e) => set(it.id, { price: e.target.value })} />
            <div className="flex items-center gap-1">
              <button className={BTN2 + " !px-2"} onClick={() => set(it.id, { qty: String(Math.max(0, num(it.qty) - 1)) })}>−</button>
              <input className={NUM + " w-14"} value={it.qty} inputMode="decimal" placeholder={t("個数")} onChange={(e) => set(it.id, { qty: e.target.value })} />
              <button className={BTN2 + " !px-2"} onClick={() => set(it.id, { qty: String(num(it.qty) + 1) })}>＋</button>
            </div>
            <select className={SEL + " w-20"} value={it.rate ?? 10} onChange={(e) => set(it.id, { rate: Number(e.target.value) })}>
              <option value={10}>10%</option>
              <option value={8}>8%</option>
            </select>
            <span className="w-20 text-right font-mono text-sm">{yen(num(it.price) * num(it.qty))}</span>
            <button className={BTN2} onClick={() => setItems([...items.slice(0, items.indexOf(it) + 1), { ...it, id: uid() }, ...items.slice(items.indexOf(it) + 1)])}>{t("複製")}</button>
            <button className={BTN2} onClick={() => setItems(items.filter((x) => x.id !== it.id))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN2} onClick={() => setItems([...items, { id: uid(), name: "", price: "", qty: "1" }])}><LucideGlyph name="plus" size={13} /> {t("商品を追加")}</button>
        <button className={BTN2} onClick={() => setItems([...items].sort((a, b) => num(b.price) * num(b.qty) - num(a.price) * num(a.qty)))}>{t("金額順に並び替え")}</button>
        <button className={BTN2} onClick={() => setItems([])}>{t("全て消す")}</button>
      </div>
      <div className={CARD}>
        <Row k={t("小計（税抜）")} v={yen(subtotal)} />
        <Row k={t("消費税")} v={yen(tax)} />
        {disc > 0 && <Row k={t("割引")} v={"-" + yen(disc)} />}
        <Row k={t("合計（税込）")} v={yen(total)} />
        <Row k={t("予算残")} v={yen(remain)} />
        <Row k={t("1品あたり平均")} v={yen(avgLine)} />
        <div className="mt-2"><Bar pct={budgetPct} acc="sky" /></div>
        <div className="mt-1 text-right text-xs text-slate-500 dark:text-slate-400">{t("予算の")} {Math.round(budgetPct)}%</div>
      </div>
      {remain < 0 && <div className="text-sm font-semibold text-red-600 dark:text-red-300"><LucideGlyph name="triangle-alert" size={13} /> {t("予算オーバーです")}</div>}
      <div className="flex flex-wrap gap-2">
        <CopyBtn text={receipt} label={t("レシートをコピー")} />
        <button className={BTN2} onClick={() => saveTextFile("shopping.csv", csv, "text/csv")}>{t("CSVで保存")}</button>
        <button className={BTN2} onClick={() => setSessions([{ id: uid(), at: todayStr(), total, count: totalQty }, ...sessions].slice(0, 20))}>{t("この買い物を記録")}</button>
      </div>
      {sessions.length > 0 && (
        <div className={CARD}>
          <div className={SECT + " mb-1"}>{t("買い物の記録")}</div>
          {monthSessions.length > 0 && <Row k={t("今月の記録")} v={yen(monthTotal) + "（" + monthSessions.length + t("回") + "）"} />}
          {sessions.map((s) => (
            <div key={s.id} className={ROW}>
              <span className="flex-1 text-sm">{s.at}</span>
              <span className="font-mono text-sm tabular-nums">{yen(s.total) + "（" + s.count + t("点") + "）"}</span>
              <button className={BTN2} onClick={() => setSessions(sessions.filter((x) => x.id !== s.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- 3. クーポン管理 ---------------- */
type Coupon = { id: string; store: string; off: string; expiry: string; cat?: string; used?: boolean; memo?: string };
const COUPON_CATS = ["飲食", "買い物", "美容", "その他"];
export function CouponApp() {
  const [list, setList] = useLocal<Coupon[]>("webos.coupon.list.v1", []);
  const [store, setStore] = useState("");
  const [off, setOff] = useState("");
  const [expiry, setExpiry] = useState(todayStr());
  const [cat, setCat] = useState(COUPON_CATS[0]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "soon" | "expired" | "used">("all");
  const [catFilter, setCatFilter] = useState("");
  const [sortBy, setSortBy] = useState<"expiry" | "store" | "added">("expiry");
  const [editId, setEditId] = useState<string | null>(null);
  const today = todayStr();
  const soonCount = list.filter((c) => !c.used && diffDays(c.expiry, today) >= 0 && diffDays(c.expiry, today) <= 7).length;
  const nearest = list.filter((c) => !c.used && diffDays(c.expiry, today) >= 0)
    .sort((a, b) => a.expiry.localeCompare(b.expiry))[0];
  const shown = list.filter((c) => {
    if (catFilter && (c.cat ?? COUPON_CATS[3]) !== catFilter) return false;
    if (query && !c.store.includes(query) && !c.off.includes(query)) return false;
    if (filter === "soon") return !c.used && diffDays(c.expiry, today) >= 0 && diffDays(c.expiry, today) <= 7;
    if (filter === "expired") return diffDays(c.expiry, today) < 0;
    if (filter === "used") return !!c.used;
    return true;
  }).sort((a, b) => sortBy === "expiry" ? a.expiry.localeCompare(b.expiry)
    : sortBy === "store" ? a.store.localeCompare(b.store, "ja") : 0);
  const add = () => {
    if (!store.trim()) return;
    if (editId) {
      setList(list.map((c) => c.id === editId ? { ...c, store: store.trim(), off: off.trim(), expiry, cat } : c));
      setEditId(null);
    } else {
      setList([...list, { id: uid(), store: store.trim(), off: off.trim(), expiry, cat }]);
    }
    setStore(""); setOff("");
  };
  const csv = toCsv([[t("店名"), t("割引内容"), t("有効期限"), t("カテゴリ")],
    ...list.map((c) => [c.store, c.off, c.expiry, c.cat ?? ""])]);
  return (
    <div className={ROOT}>
      <Head icon="ticket" title={t("クーポン管理")} sub={t("期限が近い順に使おう")} acc="rose" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("クーポン")} v={String(list.length)} acc="rose" />
        <Kpi k={t("7日以内に切れる")} v={String(soonCount)} acc="rose" />
        <Kpi k={t("一番近い期限")} v={nearest ? nearest.expiry : "—"} acc="rose" />
      </div>
      <div className={CARD}>
        <div className="grid gap-2 sm:grid-cols-4">
          <label className={LBL}>{t("店名")}<input className={IN} value={store} onChange={(e) => setStore(e.target.value)} /></label>
          <label className={LBL}>{t("割引内容")}<input className={IN} value={off} placeholder={t("例：10%OFF")} onChange={(e) => setOff(e.target.value)} /></label>
          <label className={LBL}>{t("有効期限")}<input className={IN} type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></label>
          <label className={LBL}>{t("カテゴリ")}
            <select className={SEL} value={cat} onChange={(e) => setCat(e.target.value)}>
              {COUPON_CATS.map((c) => <option key={c} value={c}>{t(c)}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-2 flex gap-2">
          <button className={BTN} onClick={add}>{editId ? t("更新する") : "＋ " + t("追加")}</button>
          {editId && <button className={BTN2} onClick={() => { setEditId(null); setStore(""); setOff(""); }}>{t("キャンセル")}</button>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={IN + " flex-1"} value={query} placeholder={t("店名で検索")} onChange={(e) => setQuery(e.target.value)} />
        <select className={SEL} value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
          <option value="expiry">{t("期限順")}</option>
          <option value="store">{t("店名順")}</option>
          <option value="added">{t("登録順")}</option>
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        <Tabs value={filter} onChange={setFilter} items={[
          { value: "all", label: t("すべて") },
          { value: "soon", label: t("期限間近") },
          { value: "expired", label: t("期限切れ") },
          { value: "used", label: t("使用済み") },
        ]} />
        <button className={BTN2 + " ml-auto"} onClick={() => setList(list.filter((c) => diffDays(c.expiry, today) >= 0))}>{t("期限切れを消す")}</button>
        <button className={BTN2} onClick={() => saveTextFile("coupons.csv", csv, "text/csv")}>{t("CSVで保存")}</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Tabs value={catFilter} onChange={setCatFilter} items={[
          { value: "", label: t("すべて") },
          ...COUPON_CATS.map((c) => ({ value: c, label: t(c) + "（" + list.filter((x) => (x.cat ?? COUPON_CATS[3]) === c).length + "）" })),
        ]} />
      </div>
      {shown.length === 0 ? EMPTY : shown.map((c) => {
        const left = diffDays(c.expiry, today);
        return (
          <div key={c.id} className={CARD + " flex items-center gap-2" + (c.used ? " opacity-60" : "")}>
            <div className="flex-1">
              <div className="text-sm font-semibold">{c.store}　<span className="text-sky-600 dark:text-sky-300">{c.off}</span>
                {c.cat && <span className="ml-2 rounded bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-900/60 dark:ring-0 px-2 py-0.5 text-xs">{t(c.cat)}</span>}
              </div>
              <div className={"text-xs " + (left < 0 ? "font-semibold text-red-600 dark:text-red-300" : left <= 7 ? "font-semibold text-amber-600 dark:text-amber-300" : "text-slate-500 dark:text-slate-400")}>
                {t("期限")} {c.expiry}（{left < 0 ? t("期限切れ") : left === 0 ? t("今日まで") : t("あと") + left + t("日")}）
              </div>
              {c.memo && <div className="text-xs text-slate-500 dark:text-slate-400">{c.memo}</div>}
            </div>
            <button className={BTN2} onClick={() => setList(list.map((x) => x.id === c.id ? { ...x, used: !x.used } : x))}>{c.used ? t("未使用に戻す") : t("使った")}</button>
            <button className={BTN2} onClick={() => { setEditId(c.id); setStore(c.store); setOff(c.off); setExpiry(c.expiry); setCat(c.cat ?? COUPON_CATS[0]); }}>{t("編集")}</button>
            <CopyBtn text={`${c.store} ${c.off} ${t("期限")} ${c.expiry}`} />
            <button className={BTN2} onClick={() => setList(list.filter((x) => x.id !== c.id))}><LucideGlyph name="x" size={13} /></button>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- 4. ポイントカード管理 ---------------- */
type PCard = { id: string; name: string; points: string; expiry: string; pin?: boolean; number?: string };
type PLog = { id: string; cardId: string; at: string; delta: number; after: number };
export function PointcardsApp() {
  const [cards, setCards] = useLocal<PCard[]>("webos.pointcards.list.v1", []);
  const [logs, setLogs] = useLocal<PLog[]>("webos.newlife.pointcards.logs.v1", []);
  const [rate, setRate] = useLocal("webos.newlife.pointcards.rate.v1", "1");
  const [name, setName] = useState("");
  const [points, setPoints] = useState("");
  const [expiry, setExpiry] = useState("");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"points" | "name" | "expiry">("points");
  const [editId, setEditId] = useState<string | null>(null);
  const today = todayStr();
  const total = cards.reduce((s, c) => s + num(c.points), 0);
  const expiredCount = cards.filter((c) => c.expiry && diffDays(c.expiry, today) < 0).length;
  const shown = cards.filter((c) => !query || c.name.includes(query))
    .sort((a, b) => (Number(b.pin ?? false) - Number(a.pin ?? false)) ||
      (sortBy === "points" ? num(b.points) - num(a.points)
        : sortBy === "name" ? a.name.localeCompare(b.name, "ja")
        : (a.expiry || "9999").localeCompare(b.expiry || "9999")));
  const add = () => {
    if (!name.trim()) return;
    if (editId) {
      setCards(cards.map((c) => c.id === editId ? { ...c, name: name.trim(), expiry } : c));
      setEditId(null);
    } else {
      setCards([...cards, { id: uid(), name: name.trim(), points: points || "0", expiry }]);
    }
    setName(""); setPoints(""); setExpiry("");
  };
  const bump = (c: PCard, d: number) => {
    const after = Math.max(0, num(c.points) + d);
    setCards(cards.map((x) => x.id === c.id ? { ...x, points: String(after) } : x));
    setLogs([{ id: uid(), cardId: c.id, at: today, delta: d, after }, ...logs].slice(0, 50));
  };
  const csv = toCsv([[t("カード名"), t("ポイント数"), t("有効期限")],
    ...cards.map((c) => [c.name, c.points, c.expiry])]);
  return (
    <div className={ROOT}>
      <Head icon="💳" title={t("ポイントカード管理")} sub={t("ポイントの合計と期限")} acc="violet" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("合計ポイント")} v={total.toLocaleString() + " pt"} acc="violet" />
        <Kpi k={t("円換算")} v={yen(total * num(rate))} acc="violet" />
        <Kpi k={t("カード")} v={String(cards.length)} acc="violet" />
      </div>
      <div className={CARD}>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className={LBL}>{t("カード名")}<input className={IN} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className={LBL}>{t("ポイント数")}<input className={NUM} value={points} inputMode="numeric" onChange={(e) => setPoints(e.target.value)} /></label>
          <label className={LBL}>{t("有効期限")}<input className={IN} type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></label>
        </div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <button className={BTN} onClick={add}>{editId ? t("更新する") : "＋ " + t("追加")}</button>
          {editId && <button className={BTN2} onClick={() => { setEditId(null); setName(""); setExpiry(""); }}>{t("キャンセル")}</button>}
          <label className={LBL + " ml-auto"}>{t("1ポイントの価値（円）")}
            <input className={NUM + " w-24"} value={rate} inputMode="decimal" onChange={(e) => setRate(e.target.value)} />
          </label>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={IN + " flex-1"} value={query} placeholder={t("カード名で検索")} onChange={(e) => setQuery(e.target.value)} />
        <select className={SEL} value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
          <option value="points">{t("ポイント順")}</option>
          <option value="name">{t("名前順")}</option>
          <option value="expiry">{t("期限順")}</option>
        </select>
        <button className={BTN2} onClick={() => saveTextFile("pointcards.csv", csv, "text/csv")}>{t("CSVで保存")}</button>
      </div>
      {expiredCount > 0 && <div className="text-sm font-semibold text-red-600 dark:text-red-300"><LucideGlyph name="triangle-alert" size={13} /> {t("期限切れのカード")}：{expiredCount}</div>}
      {shown.length === 0 ? EMPTY : shown.map((c) => {
        const expired = c.expiry !== "" && diffDays(c.expiry, today) < 0;
        const soon = c.expiry !== "" && !expired && diffDays(c.expiry, today) <= 30;
        return (
          <div key={c.id} className={CARD}>
            <div className="flex items-center gap-2">
              <button className={BTN2 + " !px-2"} onClick={() => setCards(cards.map((x) => x.id === c.id ? { ...x, pin: !x.pin } : x))}>{c.pin ? "📌" : "📍"}</button>
              <div className="flex-1">
                <div className="text-sm font-semibold">{c.name}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {c.expiry ? t("期限") + " " + c.expiry : t("期限なし")}
                  {expired && <span className="ml-2 font-semibold text-red-600 dark:text-red-300"><LucideGlyph name="triangle-alert" size={13} /> {t("期限切れ")}</span>}
                  {soon && <span className="ml-2 font-semibold text-amber-600 dark:text-amber-300">{t("期限間近")}</span>}
                </div>
                {c.number && <div className="font-mono text-xs text-slate-500 dark:text-slate-400">{c.number}</div>}
              </div>
              <input className={NUM + " w-24"} value={c.points} inputMode="numeric"
                onChange={(e) => setCards(cards.map((x) => x.id === c.id ? { ...x, points: e.target.value } : x))} />
              <span className="text-xs text-slate-500 dark:text-slate-400">pt</span>
              <button className={BTN2} onClick={() => { setEditId(c.id); setName(c.name); setExpiry(c.expiry); }}>{t("編集")}</button>
              <button className={BTN2} onClick={() => setCards(cards.filter((x) => x.id !== c.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("増減")}</span>
              {[-100, -10, 10, 100].map((d) => (
                <button key={d} className={BTN2 + " !px-2"} onClick={() => bump(c, d)}>{d > 0 ? "+" + d : d}</button>
              ))}
              <input className={IN + " ml-2 w-40"} placeholder={t("会員番号メモ")} value={c.number ?? ""}
                onChange={(e) => setCards(cards.map((x) => x.id === c.id ? { ...x, number: e.target.value } : x))} />
            </div>
          </div>
        );
      })}
      {logs.length > 0 && (
        <div className={CARD}>
          <div className="mb-1 flex items-center gap-2">
            <span className={SECT}>{t("ポイントの増減履歴")}</span>
            <button className={BTN2 + " ml-auto"} onClick={() => setLogs([])}>{t("履歴を消す")}</button>
          </div>
          {logs.slice(0, 10).map((l) => {
            const card = cards.find((c) => c.id === l.cardId);
            return <Row key={l.id} k={`${l.at} ${card ? card.name : ""}`} v={(l.delta > 0 ? "+" : "") + l.delta + " → " + l.after + " pt"} />;
          })}
        </div>
      )}
    </div>
  );
}

/* ---------------- 5. 服薬記録 ---------------- */
const TIMINGS = ["朝", "昼", "夕", "寝る前"];
type Med = { id: string; name: string; timing: string; stock?: string; dose?: string; note?: string };
export function MedlogApp() {
  const [meds, setMeds] = useLocal<Med[]>("webos.medlog.meds.v1", []);
  const [taken, setTaken] = useLocal<Record<string, Record<string, boolean>>>("webos.medlog.taken.v1", {});
  const [name, setName] = useState("");
  const [timing, setTiming] = useState(TIMINGS[0]);
  const [stock, setStock] = useState("");
  const [dose, setDose] = useState("1");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(todayStr());
  const [span, setSpan] = useState<7 | 30>(7);
  const [editId, setEditId] = useState<string | null>(null);
  const dayTaken = taken[date] ?? {};
  const doneCount = meds.filter((m) => dayTaken[m.id]).length;
  const rateFor = (days: number) => {
    if (!meds.length) return 0;
    let done = 0;
    for (let i = 0; i < days; i++) {
      const rec = taken[addDays(todayStr(), -i)] ?? {};
      done += meds.filter((m) => rec[m.id]).length;
    }
    return Math.round((done / (meds.length * days)) * 100);
  };
  const streak = useMemo(() => {
    if (!meds.length) return 0;
    let s = 0;
    for (let i = 0; ; i++) {
      const rec = taken[addDays(todayStr(), -i)] ?? {};
      const all = meds.every((m) => rec[m.id]);
      if (i === 0 && !all) continue;
      if (!all) break;
      s++;
      if (i > 365) break;
    }
    return s;
  }, [meds, taken]);
  const missedYesterday = (() => {
    const y = addDays(todayStr(), -1);
    const rec = taken[y] ?? {};
    return meds.filter((m) => !rec[m.id]);
  })();
  const add = () => {
    if (!name.trim()) return;
    if (editId) {
      setMeds(meds.map((m) => m.id === editId ? { ...m, name: name.trim(), timing, stock, dose, note: note.trim() } : m));
      setEditId(null);
    } else {
      setMeds([...meds, { id: uid(), name: name.trim(), timing, stock, dose, note: note.trim() }]);
    }
    setName(""); setStock(""); setNote("");
  };
  const toggle = (id: string) =>
    setTaken({ ...taken, [date]: { ...dayTaken, [id]: !dayTaken[id] } });
  const setAll = (v: boolean) => {
    const rec: Record<string, boolean> = {};
    meds.forEach((m) => { rec[m.id] = v; });
    setTaken({ ...taken, [date]: rec });
  };
  const history = Array.from({ length: span }, (_, i) => addDays(todayStr(), -i));
  const stockLeft = (m: Med) => {
    if (!m.stock) return null;
    let used = 0;
    Object.values(taken).forEach((rec) => { if (rec[m.id]) used += num(m.dose ?? "1") || 1; });
    return num(m.stock) - used;
  };
  const csv = toCsv([[t("日付"), t("薬の名前"), t("服用")],
    ...history.flatMap((d) => meds.map((m) => [d, m.name, (taken[d] ?? {})[m.id] ? "✓" : ""]))]);
  const byTiming = TIMINGS.map((tm) => ({ tm, list: meds.filter((m) => m.timing === tm) })).filter((g) => g.list.length);
  return (
    <div className={ROOT}>
      <Head icon="💊" title={t("服薬記録")} sub={t("飲み忘れを防ぐ記録")} acc="teal" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今日の服用")} v={doneCount + " / " + meds.length} acc="teal" />
        <Kpi k={t("7日の服用率")} v={rateFor(7) + "%"} acc="teal" />
        <Kpi k={t("連続服用")} v={streak + t("日")} acc="teal" />
      </div>
      {missedYesterday.length > 0 && date === todayStr() && (
        <div className="text-sm font-semibold text-amber-600 dark:text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("昨日の飲み忘れ")}：{missedYesterday.map((m) => m.name).join("、")}</div>
      )}
      <div className={CARD}>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={LBL}>{t("薬の名前")}<input className={IN} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className={LBL}>{t("タイミング")}
            <select className={SEL} value={timing} onChange={(e) => setTiming(e.target.value)}>
              {TIMINGS.map((x) => <option key={x} value={x}>{t(x)}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("残りの錠数")}<input className={NUM} value={stock} inputMode="numeric" onChange={(e) => setStock(e.target.value)} /></label>
          <label className={LBL}>{t("1回に飲む数")}<input className={NUM} value={dose} inputMode="numeric" onChange={(e) => setDose(e.target.value)} /></label>
          <label className={LBL + " sm:col-span-2"}>{t("メモ")}<input className={IN} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        </div>
        <div className="mt-2 flex gap-2">
          <button className={BTN} onClick={add}>{editId ? t("更新する") : "＋ " + t("追加")}</button>
          {editId && <button className={BTN2} onClick={() => { setEditId(null); setName(""); setStock(""); setNote(""); }}>{t("キャンセル")}</button>}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {meds.map((m) => {
            const left = stockLeft(m);
            return (
              <span key={m.id} className="rounded bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-900/60 dark:ring-0 px-2 py-1 text-xs">
                {m.name}（{t(m.timing)}）{left !== null ? ` ・ ${t("残り")} ${left}` : ""}
                <button className="ml-1 text-sky-600 dark:text-sky-300" onClick={() => { setEditId(m.id); setName(m.name); setTiming(m.timing); setStock(m.stock ?? ""); setDose(m.dose ?? "1"); setNote(m.note ?? ""); }}>{t("編集")}</button>
                <button className="ml-1 text-slate-500 dark:text-slate-400" onClick={() => setMeds(meds.filter((x) => x.id !== m.id))}><LucideGlyph name="x" size={13} /></button>
              </span>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN2} onClick={() => setDate(addDays(date, -1))}>← {t("前日")}</button>
        <label className={LBL}>{t("日付")}
          <input className={IN + " w-44"} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <button className={BTN2} onClick={() => setDate(addDays(date, 1))}>{t("翌日")} →</button>
        <button className={BTN2} onClick={() => setDate(todayStr())}>{t("今日")}</button>
        <button className={BTN2 + " ml-auto"} onClick={() => setAll(true)}>{t("全て服用済みにする")}</button>
        <button className={BTN2} onClick={() => setAll(false)}>{t("全て外す")}</button>
      </div>
      <div className={CARD}>
        <div className="mb-2 text-xs text-slate-500 dark:text-slate-400">{date}（{wdOf(date)}）：{doneCount} / {meds.length} {t("服用済み")}</div>
        {meds.length === 0 ? EMPTY : byTiming.map((g) => (
          <div key={g.tm} className="mb-2">
            <div className={SECT + " mb-1"}>{t(g.tm)}</div>
            {g.list.map((m) => (
              <label key={m.id} className={ROW}>
                <input type="checkbox" checked={!!dayTaken[m.id]} onChange={() => toggle(m.id)} />
                <span className={dayTaken[m.id] ? "text-slate-500 dark:text-slate-400 line-through" : ""}>{m.name}</span>
                {m.note && <span className="text-xs text-slate-500 dark:text-slate-400">{m.note}</span>}
              </label>
            ))}
          </div>
        ))}
      </div>
      <div className={CARD}>
        <div className="mb-2 flex items-center gap-2">
          <span className={SECT}>{t("服用履歴")}</span>
          <Tabs value={String(span)} onChange={(v) => setSpan(Number(v) as 7 | 30)} items={[
            { value: "7", label: "7" + t("日") },
            { value: "30", label: "30" + t("日") },
          ]} />
          <button className={BTN2 + " ml-auto"} onClick={() => saveTextFile("medlog.csv", csv, "text/csv")}>{t("CSVで保存")}</button>
        </div>
        {history.map((d) => {
          const rec = taken[d] ?? {};
          const c = meds.filter((m) => rec[m.id]).length;
          return <Row key={d} k={d} v={meds.length ? c + " / " + meds.length : "—"} />;
        })}
        {meds.length > 0 && (
          <div className="mt-2">
            <div className={SECT + " mb-1"}>{t("薬ごとの服用回数")}</div>
            {meds.map((m) => {
              const c = Object.values(taken).filter((rec) => rec[m.id]).length;
              return <Row key={m.id} k={m.name} v={c + t("回")} />;
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- 6. 日記 ---------------- */
const MOODS = ["😀", "🙂", "😐", "😢", "😡", "😴", "🤒", "🥰"];
type DiaryEntry = { date: string; mood: string; text: string; fav?: boolean };
export function DiaryApp() {
  const [entries, setEntries] = useLocal<DiaryEntry[]>("webos.diary.entries.v1", []);
  const [draft, setDraft] = useLocal("webos.newlife.diary.draft.v1", "");
  const [date, setDate] = useState(todayStr());
  const [mood, setMood] = useState(MOODS[0]);
  const [text, setText] = useState(draft);
  const [query, setQuery] = useState("");
  const [favOnly, setFavOnly] = useState(false);
  const [tag, setTag] = useState("");
  const [month, setMonth] = useState("");
  const [calMonth, setCalMonth] = useState(todayStr().slice(0, 7));
  const [randomEntry, setRandomEntry] = useState<DiaryEntry | null>(null);
  const save = () => {
    if (!text.trim()) return;
    const rest = entries.filter((e) => e.date !== date);
    const prev = entries.find((e) => e.date === date);
    setEntries([{ date, mood, text: text.trim(), fav: prev?.fav }, ...rest].sort((a, b) => b.date.localeCompare(a.date)));
    setText(""); setDraft("");
  };
  const tagsOf = (e: DiaryEntry) => [...new Set((e.text.match(/#[^\s#]+/g) ?? []))];
  const allTags = [...new Set(entries.flatMap(tagsOf))];
  const shown = entries.filter((e) =>
    (!favOnly || e.fav) &&
    (!query || e.text.includes(query) || e.date.includes(query)) &&
    (!tag || tagsOf(e).includes(tag)) &&
    (!month || e.date.startsWith(month)));
  const streak = useMemo(() => {
    const set = new Set(entries.map((e) => e.date));
    let s = 0;
    let d = todayStr();
    if (!set.has(d)) d = addDays(d, -1);
    while (set.has(d)) { s++; d = addDays(d, -1); }
    return s;
  }, [entries]);
  const thisMonth = todayStr().slice(0, 7);
  const moodCount = MOODS.map((m) => ({ m, c: entries.filter((e) => e.date.startsWith(thisMonth) && e.mood === m).length })).filter((x) => x.c > 0);
  const lastYear = entries.filter((e) => e.date.slice(5) === todayStr().slice(5) && e.date < todayStr());
  const calDays = (() => {
    const [y, mo] = calMonth.split("-").map(Number);
    const first = new Date(y, mo - 1, 1);
    const start = addDays(dstr(first), -first.getDay());
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  })();
  const entryDates = new Set(entries.map((e) => e.date));
  const allText = shown.map((e) => `${e.date} ${e.mood}\n${e.text}`).join("\n\n");
  const editEntry = (e: DiaryEntry) => { setDate(e.date); setMood(e.mood); setText(e.text); };
  return (
    <div className={ROOT}>
      <Head icon="book" title={t("日記")} sub={t("毎日の記録と振り返り")} acc="amber" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("記録した日")} v={String(entries.length)} acc="amber" />
        <Kpi k={t("連続記録")} v={streak + t("日")} acc="amber" />
        <Kpi k={t("今月の記録")} v={String(entries.filter((e) => e.date.startsWith(thisMonth)).length)} acc="amber" />
      </div>
      <div className={CARD}>
        <div className="flex flex-wrap items-end gap-2">
          <button className={BTN2} onClick={() => setDate(addDays(date, -1))}><LucideGlyph name="chevron-left" size={14} /></button>
          <label className={LBL}>{t("日付")}<input className={IN} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <button className={BTN2} onClick={() => setDate(addDays(date, 1))}><LucideGlyph name="chevron-right" size={14} /></button>
          <label className={LBL}>{t("気分")}
            <select className={SEL} value={mood} onChange={(e) => setMood(e.target.value)}>
              {MOODS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">{text.length} {t("文字")}</span>
        </div>
        <textarea className={IN + " mt-2 min-h-20 w-full"} value={text} placeholder={t("今日の出来事を書く")}
          onChange={(e) => { setText(e.target.value); setDraft(e.target.value); }} />
        <div className="mt-2 flex flex-wrap gap-2">
          <button className={BTN} onClick={save}>{t("保存する")}</button>
          {draft && <span className="text-xs text-slate-500 dark:text-slate-400">{t("下書きを自動保存中")}</span>}
        </div>
      </div>
      <div className={CARD}>
        <div className="mb-2 flex items-center gap-2">
          <button className={BTN2} onClick={() => setCalMonth(addDays(calMonth + "-01", -1).slice(0, 7))}><LucideGlyph name="chevron-left" size={14} /></button>
          <span className={SECT}>{calMonth}</span>
          <button className={BTN2} onClick={() => setCalMonth(addDays(calMonth + "-01", 32).slice(0, 7))}><LucideGlyph name="chevron-right" size={14} /></button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {WD_JA.map((w) => <div key={w} className="text-[11px] text-slate-500 dark:text-slate-400">{w}</div>)}
          {calDays.map((d) => (
            <button key={d} onClick={() => { setDate(d); const e = entries.find((x) => x.date === d); if (e) editEntry(e); }}
              className={"rounded py-1 text-xs " + (d === todayStr() ? "bg-sky-600 text-white " : "") + (d.slice(0, 7) !== calMonth ? "text-slate-400 dark:text-slate-600 " : "text-slate-700 dark:text-slate-300 ") + "hover:bg-slate-100 dark:hover:bg-slate-700"}>
              {Number(d.slice(8))}{entryDates.has(d) ? " ●" : ""}
            </button>
          ))}
        </div>
      </div>
      {lastYear.length > 0 && (
        <div className={CARD}>
          <div className={SECT + " mb-1"}>{t("過去の今日")}</div>
          {lastYear.map((e) => <div key={e.date} className="text-sm"><span className="text-slate-500 dark:text-slate-400">{e.date}</span> {e.mood} {e.text.slice(0, 60)}</div>)}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input className={IN + " flex-1"} value={query} placeholder={t("日記を検索")} onChange={(e) => setQuery(e.target.value)} />
        <input className={IN + " w-36"} type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <span className="inline-flex h-9 items-center gap-2 text-sm"><Switch checked={favOnly} onChange={setFavOnly} label={t("お気に入り")} />{t("お気に入り")}</span>
        <button className={BTN2} onClick={() => entries.length && setRandomEntry(entries[Math.floor(Math.random() * entries.length)])}>{t("ランダムに開く")}</button>
        <button className={BTN2} onClick={() => saveTextFile("diary.txt", allText)}>{t("ファイルに保存")}</button>
      </div>
      {allTags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          <Tabs value={tag} onChange={setTag} items={[
            { value: "", label: t("全てのタグ") },
            ...allTags.map((tg) => ({ value: tg, label: tg })),
          ]} />
        </div>
      )}
      {moodCount.length > 0 && (
        <div className={CARD}>
          <div className={SECT + " mb-1"}>{t("今月の気分")}</div>
          <div className="flex flex-wrap gap-2">
            {moodCount.map((x) => <span key={x.m} className="text-sm">{x.m} × {x.c}</span>)}
          </div>
        </div>
      )}
      {randomEntry && (
        <div className={CARD}>
          <div className="mb-1 flex items-center gap-2">
            <span className="text-lg">{randomEntry.mood}</span>
            <span className="text-sm font-semibold">{randomEntry.date}</span>
            <button className={BTN2 + " ml-auto"} onClick={() => setRandomEntry(null)}><LucideGlyph name="x" size={13} /></button>
          </div>
          <div className="whitespace-pre-wrap text-sm">{randomEntry.text}</div>
        </div>
      )}
      {shown.length === 0 ? EMPTY : shown.map((e) => (
        <div key={e.date} className={CARD}>
          <div className="mb-1 flex items-center gap-2">
            <span className="text-lg">{e.mood}</span>
            <span className="text-sm font-semibold">{e.date}（{wdOf(e.date)}）</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{e.text.length} {t("文字")}</span>
            <button className={BTN2 + " ml-auto"} onClick={() => setEntries(entries.map((x) => x.date === e.date ? { ...x, fav: !x.fav } : x))}>{<LucideGlyph name="star" size={14} color={(e.fav) ? "#f59e0b" : "#cbd5e1"} />}</button>
            <CopyBtn text={e.text} />
            <button className={BTN2} onClick={() => editEntry(e)}>{t("編集")}</button>
            <button className={BTN2} onClick={() => setEntries(entries.filter((x) => x.date !== e.date))}><LucideGlyph name="x" size={13} /></button>
          </div>
          <div className="whitespace-pre-wrap text-sm">{e.text}</div>
          {tagsOf(e).length > 0 && <div className="mt-1 flex gap-1">{tagsOf(e).map((tg) => <span key={tg} className="rounded bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-900/60 dark:ring-0 px-2 py-0.5 text-xs text-sky-600 dark:text-sky-300">{tg}</span>)}</div>}
        </div>
      ))}
    </div>
  );
}

/* ---------------- 7. ペット記録 ---------------- */
const PET_KINDS = ["体重", "通院", "食事", "散歩", "ワクチン", "お手入れ", "メモ"];
type PetLog = { id: string; date: string; kind: string; weight: string; note: string };
export function PetlogApp() {
  const [logs, setLogs] = useLocal<PetLog[]>("webos.petlog.logs.v1", []);
  const [petName, setPetName] = useLocal("webos.petlog.name.v1", "");
  const [birthday, setBirthday] = useLocal("webos.newlife.petlog.birthday.v1", "");
  const [date, setDate] = useState(todayStr());
  const [kind, setKind] = useState(PET_KINDS[0]);
  const [weight, setWeight] = useState("");
  const [note, setNote] = useState("");
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const weights = logs.filter((l) => l.kind === "体重" && num(l.weight) > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const latestW = weights.length ? num(weights[weights.length - 1].weight) : 0;
  const prevW = weights.length > 1 ? num(weights[weights.length - 2].weight) : 0;
  const minW = weights.length ? Math.min(...weights.map((w) => num(w.weight))) : 0;
  const maxW = weights.length ? Math.max(...weights.map((w) => num(w.weight))) : 0;
  const ageText = birthday ? (() => {
    const days = diffDays(todayStr(), birthday);
    const years = Math.floor(days / 365);
    const months = Math.floor((days % 365) / 30);
    return years > 0 ? `${years}${t("歳")}${months}${t("か月")}` : `${months}${t("か月")}（${days}${t("日")}）`;
  })() : "";
  const shown = [...logs].sort((a, b) => b.date.localeCompare(a.date))
    .filter((l) => (!filter || l.kind === filter) && (!query || l.note.includes(query)));
  const add = () => {
    if (kind === "体重" && !weight && !note.trim()) return;
    if (kind !== "体重" && !note.trim()) return;
    if (editId) {
      setLogs(logs.map((l) => l.id === editId ? { ...l, date, kind, weight, note: note.trim() } : l));
      setEditId(null);
    } else {
      setLogs([{ id: uid(), date, kind, weight, note: note.trim() }, ...logs]);
    }
    setWeight(""); setNote("");
  };
  const csv = toCsv([[t("日付"), t("種類"), t("体重（kg）"), t("メモ")],
    ...logs.map((l) => [l.date, l.kind, l.weight, l.note])]);
  const maxBar = maxW || 1;
  return (
    <div className={ROOT}>
      <Head icon="paw-print" title={t("ペット記録")} sub={t("体重と通院の記録")} acc="lime" />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("ペットの名前")}
          <input className={IN} value={petName} onChange={(e) => setPetName(e.target.value)} />
        </label>
        <label className={LBL}>{t("誕生日")}
          <input className={IN} type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
        </label>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("最新の体重")} v={weights.length ? latestW + " kg" : "—"} acc="lime" />
        <Kpi k={t("記録の数")} v={String(logs.length)} acc="lime" />
        <Kpi k={t("年齢")} v={ageText || "—"} acc="lime" />
      </div>
      {weights.length > 0 && (
        <div className={CARD}>
          <Row k={t("最新の体重")} v={latestW + " kg"} />
          {prevW > 0 && <Row k={t("前回からの変化")} v={(latestW - prevW >= 0 ? "+" : "") + (Math.round((latestW - prevW) * 100) / 100) + " kg"} />}
          <Row k={t("最軽量・最重量")} v={minW + " kg / " + maxW + " kg"} />
          <div className="mt-2 flex items-end gap-1">
            {weights.slice(-12).map((w) => (
              <div key={w.id} className="flex-1 rounded-t bg-lime-500/70" title={`${w.date} ${w.weight}kg`}
                style={{ height: Math.max(6, (num(w.weight) / maxBar) * 56) + "px" }} />
            ))}
          </div>
          <div className="mt-1 text-right text-xs text-slate-500 dark:text-slate-400">{t("体重の推移")}</div>
        </div>
      )}
      <div className={CARD}>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={LBL}>{t("日付")}<input className={IN} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className={LBL}>{t("種類")}
            <select className={SEL} value={kind} onChange={(e) => setKind(e.target.value)}>
              {PET_KINDS.map((k) => <option key={k} value={k}>{t(k)}</option>)}
            </select>
          </label>
          {kind === "体重" && (
            <label className={LBL}>{t("体重（kg）")}<input className={NUM} value={weight} inputMode="decimal" onChange={(e) => setWeight(e.target.value)} /></label>
          )}
          <label className={LBL}>{t("メモ")}<input className={IN} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        </div>
        <div className="mt-2 flex gap-2">
          <button className={BTN} onClick={add}>{editId ? t("更新する") : "＋ " + t("記録する")}</button>
          {editId && <button className={BTN2} onClick={() => setEditId(null)}>{t("キャンセル")}</button>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={filter} onChange={setFilter} items={[
          { value: "", label: t("全ての種類") },
          ...PET_KINDS.map((k) => ({ value: k, label: t(k) })),
        ]} />
        <input className={IN + " flex-1"} value={query} placeholder={t("メモを検索")} onChange={(e) => setQuery(e.target.value)} />
        <button className={BTN2} onClick={() => saveTextFile("petlog.csv", csv, "text/csv")}>{t("CSVで保存")}</button>
      </div>
      {shown.length === 0 ? EMPTY : shown.map((l) => (
        <div key={l.id} className={CARD + " flex items-center gap-2"}>
          <span className="text-xs text-slate-500 dark:text-slate-400">{l.date}</span>
          <span className="rounded bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-900/60 dark:ring-0 px-2 py-0.5 text-xs">{t(l.kind)}</span>
          <span className="flex-1 text-sm">{l.kind === "体重" && l.weight ? l.weight + " kg　" : ""}{l.note}</span>
          <CopyBtn text={`${l.date} ${l.note}`} />
          <button className={BTN2} onClick={() => { setEditId(l.id); setDate(l.date); setKind(l.kind); setWeight(l.weight); setNote(l.note); }}>{t("編集")}</button>
          <button className={BTN2} onClick={() => setLogs(logs.filter((x) => x.id !== l.id))}><LucideGlyph name="x" size={13} /></button>
        </div>
      ))}
    </div>
  );
}

/* ---------------- 8. 視聴記録 ---------------- */
const WATCH_KINDS = ["映画", "ドラマ", "アニメ", "その他"];
type WatchItem = { id: string; title: string; kind: string; rating: number; comment: string; date: string; mins?: string; fav?: boolean; rewatch?: boolean };
export function WatchlogApp() {
  const [items, setItems] = useLocal<WatchItem[]>("webos.watchlog.items.v1", []);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState(WATCH_KINDS[0]);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [date, setDate] = useState(todayStr());
  const [mins, setMins] = useState("");
  const [sortBy, setSortBy] = useState<"rating" | "date" | "title">("date");
  const [filter, setFilter] = useState("");
  const [favOnly, setFavOnly] = useState(false);
  const [rewatchOnly, setRewatchOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const avg = items.length ? items.reduce((s, x) => s + x.rating, 0) / items.length : 0;
  const totalMins = items.reduce((s, x) => s + num(x.mins ?? ""), 0);
  const shown = [...items].filter((x) =>
    (!filter || x.kind === filter) && (!favOnly || x.fav) && (!rewatchOnly || x.rewatch) && (!query || x.title.includes(query) || x.comment.includes(query)))
    .sort((a, b) => sortBy === "rating" ? b.rating - a.rating || b.date.localeCompare(a.date)
      : sortBy === "title" ? a.title.localeCompare(b.title, "ja") : b.date.localeCompare(a.date));
  const add = () => {
    if (!title.trim()) return;
    if (editId) {
      setItems(items.map((x) => x.id === editId ? { ...x, title: title.trim(), kind, rating, comment: comment.trim(), date, mins } : x));
      setEditId(null);
    } else {
      setItems([{ id: uid(), title: title.trim(), kind, rating, comment: comment.trim(), date, mins }, ...items]);
    }
    setTitle(""); setComment(""); setMins("");
  };
  const csv = toCsv([[t("タイトル"), t("種類"), t("評価"), t("日付"), t("感想")],
    ...items.map((x) => [x.title, x.kind, String(x.rating), x.date, x.comment])]);
  return (
    <div className={ROOT}>
      <Head icon="clapperboard" title={t("視聴記録")} sub={t("見た作品の記録と評価")} acc="fuchsia" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("見た本数")} v={String(items.length)} acc="fuchsia" />
        <Kpi k={t("平均評価")} v={items.length ? String(Math.round(avg * 10) / 10) : "—"} acc="fuchsia" />
        <Kpi k={t("合計時間")} v={totalMins ? Math.floor(totalMins / 60) + t("時間") + (totalMins % 60) + t("分") : "—"} acc="fuchsia" />
      </div>
      <div className={CARD}>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={LBL}>{t("タイトル")}<input className={IN} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <label className={LBL}>{t("種類")}
            <select className={SEL} value={kind} onChange={(e) => setKind(e.target.value)}>
              {WATCH_KINDS.map((k) => <option key={k} value={k}>{t(k)}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("見た日")}<input className={IN} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className={LBL}>{t("長さ（分）")}<input className={NUM} value={mins} inputMode="numeric" onChange={(e) => setMins(e.target.value)} /></label>
          <label className={LBL}>{t("感想")}<input className={IN} value={comment} onChange={(e) => setComment(e.target.value)} /></label>
          <div className={LBL}>{t("評価")}
            <div className="flex gap-1 pt-1">
              {[1, 2, 3, 4, 5].map((r) => (
                <button key={r} className="text-xl" onClick={() => setRating(r)}>{<LucideGlyph name="star" size={14} color={(r <= rating) ? "#f59e0b" : "#cbd5e1"} />}</button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-2 flex gap-2">
          <button className={BTN} onClick={add}>{editId ? t("更新する") : "＋ " + t("記録する")}</button>
          {editId && <button className={BTN2} onClick={() => setEditId(null)}>{t("キャンセル")}</button>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={sortBy} onChange={setSortBy} items={[
          { value: "date", label: t("新しい順") },
          { value: "rating", label: t("評価順") },
          { value: "title", label: t("タイトル順") },
        ]} />
        <Tabs value={filter} onChange={setFilter} items={[
          { value: "", label: t("全ての種類") },
          ...WATCH_KINDS.map((k) => ({ value: k, label: t(k) })),
        ]} />
        <input className={IN + " flex-1"} value={query} placeholder={t("タイトルで検索")} onChange={(e) => setQuery(e.target.value)} />
        <button className={BTN2} onClick={() => saveTextFile("watchlog.csv", csv, "text/csv")}>{t("CSVで保存")}</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <span className="inline-flex h-9 items-center gap-2 text-sm"><Switch checked={favOnly} onChange={setFavOnly} label={t("お気に入り")} />{t("お気に入り")}</span>
        <span className="inline-flex h-9 items-center gap-2 text-sm"><Switch checked={rewatchOnly} onChange={setRewatchOnly} label={t("もう一度見たい")} />{t("もう一度見たい")}</span>
        {(favOnly || rewatchOnly) && <span className="inline-flex h-9 items-center text-xs text-slate-500 dark:text-slate-400">{shown.length} {t("件")}</span>}
      </div>
      {WATCH_KINDS.some((k) => items.some((x) => x.kind === k)) && (
        <div className={CARD}>
          <div className={SECT + " mb-1"}>{t("種類別の本数")}</div>
          <div className="flex flex-wrap gap-2">
            {WATCH_KINDS.map((k) => <span key={k} className="text-sm">{t(k)}：{items.filter((x) => x.kind === k).length}</span>)}
            <span className="text-sm"><LucideGlyph name="star" size={12} color="#f59e0b" />4+：{items.filter((x) => x.rating >= 4).length}</span>
          </div>
        </div>
      )}
      {shown.length === 0 ? EMPTY : shown.map((x) => (
        <div key={x.id} className={CARD}>
          <div className="flex items-center gap-2">
            <span className="flex-1 text-sm font-semibold">{x.title}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t(x.kind)}・{x.date}{x.mins ? "・" + x.mins + t("分") : ""}</span>
            <button className={BTN2} onClick={() => setItems(items.map((y) => y.id === x.id ? { ...y, fav: !y.fav } : y))}>{<LucideGlyph name="star" size={14} color={(x.fav) ? "#f59e0b" : "#cbd5e1"} />}</button>
            <button className={BTN2} onClick={() => { setEditId(x.id); setTitle(x.title); setKind(x.kind); setRating(x.rating); setComment(x.comment); setDate(x.date); setMins(x.mins ?? ""); }}>{t("編集")}</button>
            <button className={BTN2} onClick={() => setItems(items.filter((y) => y.id !== x.id))}><LucideGlyph name="x" size={13} /></button>
          </div>
          <div className="flex items-center gap-2">
            <StarRating score={x.rating} size={13} />
            <label className="ml-auto flex items-center gap-1 text-xs">
              <input type="checkbox" checked={!!x.rewatch}
                onChange={() => setItems(items.map((y) => y.id === x.id ? { ...y, rewatch: !y.rewatch } : y))} />
              {t("もう一度見たい")}
            </label>
          </div>
          {x.comment && <div className="text-sm text-slate-700 dark:text-slate-300">{x.comment}</div>}
        </div>
      ))}
    </div>
  );
}

/* ---------------- 9. 贈り物記録 ---------------- */
type Gift = { id: string; dir: "given" | "received"; person: string; item: string; date: string; returned: boolean; price?: string; occasion?: string; memo?: string };
const OCCASIONS = ["誕生日", "お祝い", "お中元・お歳暮", "お礼", "記念日", "その他"];
export function GiftlogApp() {
  const [items, setItems] = useLocal<Gift[]>("webos.giftlog.items.v1", []);
  const [dir, setDir] = useState<"given" | "received">("received");
  const [person, setPerson] = useState("");
  const [item, setItem] = useState("");
  const [date, setDate] = useState(todayStr());
  const [price, setPrice] = useState("");
  const [occasion, setOccasion] = useState(OCCASIONS[0]);
  const [memo, setMemo] = useState("");
  const [filter, setFilter] = useState<"all" | "given" | "received" | "pending">("all");
  const [query, setQuery] = useState("");
  const [year, setYear] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const pending = items.filter((x) => x.dir === "received" && !x.returned);
  const years = [...new Set(items.map((x) => x.date.slice(0, 4)))].sort().reverse();
  const shown = items.filter((x) =>
    (filter === "all" ? true : filter === "pending" ? x.dir === "received" && !x.returned : x.dir === filter) &&
    (!query || x.person.includes(query) || x.item.includes(query)) &&
    (!year || x.date.startsWith(year)))
    .sort((a, b) => b.date.localeCompare(a.date));
  const receivedTotal = items.filter((x) => x.dir === "received").reduce((s, x) => s + num(x.price ?? ""), 0);
  const givenTotal = items.filter((x) => x.dir === "given").reduce((s, x) => s + num(x.price ?? ""), 0);
  const people = [...new Map(items.map((x) => [x.person, items.filter((y) => y.person === x.person).length])).entries()]
    .sort((a, b) => b[1] - a[1]).slice(0, 5);
  const add = () => {
    if (!person.trim() || !item.trim()) return;
    if (editId) {
      setItems(items.map((x) => x.id === editId ? { ...x, dir, person: person.trim(), item: item.trim(), date, price, occasion, memo: memo.trim() } : x));
      setEditId(null);
    } else {
      setItems([{ id: uid(), dir, person: person.trim(), item: item.trim(), date, returned: dir === "given", price, occasion, memo: memo.trim() }, ...items]);
    }
    setPerson(""); setItem(""); setPrice(""); setMemo("");
  };
  const csv = toCsv([[t("日付"), t("相手"), t("品物"), t("金額"), t("行事")],
    ...items.map((x) => [x.date, x.person, x.item, x.price ?? "", x.occasion ?? ""])]);
  return (
    <div className={ROOT}>
      <Head icon="gift" title={t("贈り物記録")} sub={t("もらった・贈ったの記録とお返し管理")} acc="rose" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("お返し未済み")} v={String(pending.length)} acc="rose" />
        <Kpi k={t("もらった金額")} v={yen(receivedTotal)} acc="rose" />
        <Kpi k={t("贈った金額")} v={yen(givenTotal)} acc="rose" />
      </div>
      <div className={CARD}>
        <div className="mb-2 flex gap-2">
          <Tabs value={dir} onChange={setDir} items={[
            { value: "received", label: t("もらった") },
            { value: "given", label: t("贈った") },
          ]} />
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className={LBL}>{t("相手")}<input className={IN} value={person} onChange={(e) => setPerson(e.target.value)} /></label>
          <label className={LBL}>{t("品物")}<input className={IN} value={item} onChange={(e) => setItem(e.target.value)} /></label>
          <label className={LBL}>{t("日付")}<input className={IN} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className={LBL}>{t("金額（円）")}<input className={NUM} value={price} inputMode="decimal" onChange={(e) => setPrice(e.target.value)} /></label>
          <label className={LBL}>{t("行事")}
            <select className={SEL} value={occasion} onChange={(e) => setOccasion(e.target.value)}>
              {OCCASIONS.map((o) => <option key={o} value={o}>{t(o)}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("メモ")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} /></label>
        </div>
        <div className="mt-2 flex gap-2">
          <button className={BTN} onClick={add}>{editId ? t("更新する") : "＋ " + t("追加")}</button>
          {editId && <button className={BTN2} onClick={() => setEditId(null)}>{t("キャンセル")}</button>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={filter} onChange={setFilter} items={[
          { value: "all", label: t("すべて") },
          { value: "received", label: t("もらった") },
          { value: "given", label: t("贈った") },
          { value: "pending", label: t("お返し未済み") + "（" + pending.length + "）" },
        ]} />
        <input className={IN + " flex-1"} value={query} placeholder={t("相手・品物で検索")} onChange={(e) => setQuery(e.target.value)} />
        <select className={SEL} value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">{t("全ての年")}</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <button className={BTN2} onClick={() => saveTextFile("giftlog.csv", csv, "text/csv")}>{t("CSVで保存")}</button>
      </div>
      {people.length > 0 && (
        <div className={CARD}>
          <div className={SECT + " mb-1"}>{t("相手別の件数")}</div>
          <div className="flex flex-wrap gap-2">
            {people.map(([p, c]) => <span key={p} className="text-sm">{p}：{c}{t("件")}</span>)}
          </div>
        </div>
      )}
      {shown.length === 0 ? EMPTY : shown.map((x) => (
        <div key={x.id} className={CARD + " flex items-center gap-2"}>
          <span className="rounded bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-900/60 dark:ring-0 px-2 py-0.5 text-xs">{x.dir === "received" ? t("もらった") : t("贈った")}</span>
          <div className="flex-1">
            <div className="text-sm font-semibold">{x.person}：{x.item}
              {x.price ? <span className="ml-2 font-mono text-xs text-slate-700 dark:text-slate-300">{yen(num(x.price))}</span> : null}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{x.date}
              {x.occasion ? "・" + t(x.occasion) : ""}
              {x.dir === "received" && !x.returned ? "・" + t("もらってから") + diffDays(todayStr(), x.date) + t("日") : ""}
              {x.memo ? "・" + x.memo : ""}
            </div>
          </div>
          {x.dir === "received" && (
            <label className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={x.returned}
                onChange={() => setItems(items.map((y) => y.id === x.id ? { ...y, returned: !y.returned } : y))} />
              {t("お返し済み")}
            </label>
          )}
          <CopyBtn text={`${x.person} ${x.item} ${x.date}`} />
          <button className={BTN2} onClick={() => { setEditId(x.id); setDir(x.dir); setPerson(x.person); setItem(x.item); setDate(x.date); setPrice(x.price ?? ""); setOccasion(x.occasion ?? OCCASIONS[0]); setMemo(x.memo ?? ""); }}>{t("編集")}</button>
          <button className={BTN2} onClick={() => setItems(items.filter((y) => y.id !== x.id))}><LucideGlyph name="x" size={13} /></button>
        </div>
      ))}
    </div>
  );
}

/* ---------------- 10. 旅行記録 ---------------- */
type Trip = { id: string; dest: string; start: string; end: string; cost: string; memo: string; withWhom?: string; rating?: number };
export function TravelogApp() {
  const [trips, setTrips] = useLocal<Trip[]>("webos.travelog.trips.v1", []);
  const [dest, setDest] = useState("");
  const [start, setStart] = useState(todayStr());
  const [end, setEnd] = useState(todayStr());
  const [cost, setCost] = useState("");
  const [memo, setMemo] = useState("");
  const [withWhom, setWithWhom] = useState("");
  const [rating, setRating] = useState(0);
  const [sortBy, setSortBy] = useState<"date" | "cost" | "days">("date");
  const [query, setQuery] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const totalCost = trips.reduce((s, x) => s + num(x.cost), 0);
  const daysOf = (x: Trip) => Math.max(1, diffDays(x.end, x.start) + 1);
  const longest = trips.length ? Math.max(...trips.map(daysOf)) : 0;
  const avgCost = trips.length ? Math.round(totalCost / trips.length) : 0;
  const upcoming = trips.filter((x) => x.start > todayStr()).sort((a, b) => a.start.localeCompare(b.start));
  const byYear = [...new Set(trips.map((x) => x.start.slice(0, 4)))].sort().reverse()
    .map((y) => ({ y, c: trips.filter((x) => x.start.startsWith(y)).length, sum: trips.filter((x) => x.start.startsWith(y)).reduce((s, x) => s + num(x.cost), 0) }));
  const shown = [...trips].filter((x) => !query || x.dest.includes(query) || x.memo.includes(query))
    .sort((a, b) => sortBy === "cost" ? num(b.cost) - num(a.cost) : sortBy === "days" ? daysOf(b) - daysOf(a) : b.start.localeCompare(a.start));
  const add = () => {
    if (!dest.trim()) return;
    if (editId) {
      setTrips(trips.map((x) => x.id === editId ? { ...x, dest: dest.trim(), start, end, cost, memo: memo.trim(), withWhom: withWhom.trim(), rating } : x));
      setEditId(null);
    } else {
      setTrips([{ id: uid(), dest: dest.trim(), start, end, cost, memo: memo.trim(), withWhom: withWhom.trim(), rating }, ...trips]);
    }
    setDest(""); setCost(""); setMemo(""); setWithWhom(""); setRating(0);
  };
  const csv = toCsv([[t("行き先"), t("出発日"), t("帰宅日"), t("費用（円）"), t("メモ")],
    ...trips.map((x) => [x.dest, x.start, x.end, x.cost, x.memo])]);
  return (
    <div className={ROOT}>
      <Head icon="🧳" title={t("旅行記録")} sub={t("旅の思い出と費用")} acc="cyan" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("旅行の回数")} v={String(trips.length)} acc="cyan" />
        <Kpi k={t("費用の合計")} v={yen(totalCost)} acc="cyan" />
        <Kpi k={t("最長")} v={longest ? longest + t("日間") : "—"} acc="cyan" />
      </div>
      {upcoming.length > 0 && (
        <div className={CARD}>
          <div className={SECT + " mb-1"}>{t("これからの旅行")}</div>
          {upcoming.map((x) => (
            <div key={x.id} className="text-sm">{x.dest}：{x.start}（{t("あと")}{diffDays(x.start, todayStr())}{t("日")}）</div>
          ))}
        </div>
      )}
      <div className={CARD}>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={LBL}>{t("行き先")}<input className={IN} value={dest} onChange={(e) => setDest(e.target.value)} /></label>
          <label className={LBL}>{t("費用（円）")}<input className={NUM} value={cost} inputMode="decimal" onChange={(e) => setCost(e.target.value)} /></label>
          <label className={LBL}>{t("出発日")}<input className={IN} type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label className={LBL}>{t("帰宅日")}<input className={IN} type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          <label className={LBL}>{t("同行者")}<input className={IN} value={withWhom} onChange={(e) => setWithWhom(e.target.value)} /></label>
          <div className={LBL}>{t("評価")}
            <div className="flex gap-1 pt-1">
              {[1, 2, 3, 4, 5].map((r) => (
                <button key={r} className="text-xl" onClick={() => setRating(r)}>{<LucideGlyph name="star" size={14} color={(r <= rating) ? "#f59e0b" : "#cbd5e1"} />}</button>
              ))}
            </div>
          </div>
          <label className={LBL + " sm:col-span-2"}>{t("メモ")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} /></label>
        </div>
        <div className="mt-2 flex gap-2">
          <button className={BTN} onClick={add}>{editId ? t("更新する") : "＋ " + t("追加")}</button>
          {editId && <button className={BTN2} onClick={() => setEditId(null)}>{t("キャンセル")}</button>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={sortBy} onChange={setSortBy} items={[
          { value: "date", label: t("日付順") },
          { value: "cost", label: t("費用順") },
          { value: "days", label: t("日数順") },
        ]} />
        <input className={IN + " flex-1"} value={query} placeholder={t("行き先で検索")} onChange={(e) => setQuery(e.target.value)} />
        <button className={BTN2} onClick={() => saveTextFile("travelog.csv", csv, "text/csv")}>{t("CSVで保存")}</button>
      </div>
      <div className={CARD}>
        <Row k={t("旅行の回数")} v={String(trips.length)} />
        <Row k={t("費用の合計")} v={yen(totalCost)} />
        <Row k={t("平均費用")} v={yen(avgCost)} />
        {byYear.map((r) => <Row key={r.y} k={r.y + t("年")} v={r.c + t("回") + "・" + yen(r.sum)} />)}
      </div>
      {shown.length === 0 ? EMPTY : shown.map((x) => {
        const days = daysOf(x);
        const future = x.start > todayStr();
        return (
          <div key={x.id} className={CARD}>
            <div className="flex items-center gap-2">
              <span className="flex-1 text-sm font-semibold">{x.dest}
                {future && <span className="ml-2 rounded bg-sky-500/20 px-2 py-0.5 text-xs text-sky-600 dark:text-sky-300">{t("予定")}</span>}
              </span>
              {!!x.rating && <span className="text-xs">{"⭐".repeat(x.rating)}</span>}
              <span className="font-mono text-sm">{yen(num(x.cost))}</span>
              <CopyBtn text={`${x.dest} ${x.start}〜${x.end} ${yen(num(x.cost))}`} />
              <button className={BTN2} onClick={() => { setEditId(x.id); setDest(x.dest); setStart(x.start); setEnd(x.end); setCost(x.cost); setMemo(x.memo); setWithWhom(x.withWhom ?? ""); setRating(x.rating ?? 0); }}>{t("編集")}</button>
              <button className={BTN2} onClick={() => setTrips([...trips.slice(0, trips.indexOf(x) + 1), { ...x, id: uid() }, ...trips.slice(trips.indexOf(x) + 1)])}>{t("複製")}</button>
              <button className={BTN2} onClick={() => setTrips(trips.filter((y) => y.id !== x.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{x.start} 〜 {x.end}（{days}{t("日間")}・1{t("日あたり")} {yen(Math.round(num(x.cost) / days))}）{x.withWhom ? "・" + x.withWhom : ""}</div>
            {x.memo && <div className="text-sm text-slate-700 dark:text-slate-300">{x.memo}</div>}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- 11. 持ち物リスト ---------------- */
const PACK_TEMPLATES: Record<string, string[]> = {
  "旅行": ["パスポート・身分証", "着替え", "下着・靴下", "歯ブラシ", "充電器", "モバイルバッテリー", "常備薬", "折りたたみ傘", "タオル", "財布"],
  "キャンプ": ["テント", "寝袋", "ランタン", "着替え", "防寒着", "食料・飲料", "調理器具", "虫よけ", "日焼け止め", "ゴミ袋"],
  "出張": ["ノートPC", "充電器", "名刺", "スーツ・着替え", "歯ブラシ", "常備薬", "モバイルバッテリー", "資料"],
  "海水浴": ["水着", "タオル", "日焼け止め", "サンダル", "着替え", "防水ケース", "飲料", "帽子"],
  "登山": ["登山靴", "リュック", "雨具", "水筒", "行動食", "ヘッドライト", "地図・コンパス", "救急セット", "帽子", "手袋"],
  "帰省": ["手土産", "着替え", "充電器", "歯ブラシ", "常備薬", "財布", "帰りの切符", "洗面用具"],
};
const PACK_CATS = ["衣類", "貴重品", "洗面・衛生", "電子機器", "食べ物", "その他"];
type PackItem = { id: string; name: string; done: boolean; cat?: string; qty?: string };
export function PackingApp() {
  const [items, setItems] = useLocal<PackItem[]>("webos.packing.items.v1", []);
  const [myTpl, setMyTpl] = useLocal<Record<string, string[]>>("webos.newlife.packing.templates.v1", {});
  const [custom, setCustom] = useState("");
  const [cat, setCat] = useState(PACK_CATS[5]);
  const [qty, setQty] = useState("1");
  const [filter, setFilter] = useState<"all" | "open" | "done">("all");
  const [sortBy, setSortBy] = useState<"open" | "name" | "added">("open");
  const [query, setQuery] = useState("");
  const [tplName, setTplName] = useState("");
  const doneCount = items.filter((x) => x.done).length;
  const loadTemplate = (name: string) => {
    const src = PACK_TEMPLATES[name] ?? myTpl[name] ?? [];
    const have = new Set(items.map((x) => x.name));
    const add = src.filter((n) => !have.has(n)).map((n) => ({ id: uid(), name: n, done: false }));
    setItems([...items, ...add]);
  };
  const addItem = () => {
    if (!custom.trim()) return;
    setItems([...items, { id: uid(), name: custom.trim(), done: false, cat, qty }]);
    setCustom("");
  };
  const shown = items.filter((x) =>
    (filter === "all" ? true : filter === "open" ? !x.done : x.done) &&
    (!query || x.name.includes(query)))
    .sort((a, b) => sortBy === "open" ? Number(a.done) - Number(b.done)
      : sortBy === "name" ? a.name.localeCompare(b.name, "ja") : 0);
  const listText = items.map((x) => `${x.done ? "✓" : "・"} ${x.name}${x.qty && num(x.qty) > 1 ? " x" + x.qty : ""}`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="backpack" title={t("持ち物リスト")} sub={t("忘れ物ゼロの準備")} acc="emerald" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("持ち物")} v={String(items.length)} acc="emerald" />
        <Kpi k={t("準備の進捗")} v={items.length ? Math.round((doneCount / items.length) * 100) + "%" : "—"} acc="emerald" />
        <Kpi k={t("残り")} v={String(items.length - doneCount)} acc="emerald" />
      </div>
      <div className="flex flex-wrap gap-2">
        {Object.keys(PACK_TEMPLATES).map((name) => (
          <button key={name} className={BTN2} onClick={() => loadTemplate(name)}>{t(name)} {t("テンプレ")}</button>
        ))}
        {Object.keys(myTpl).map((name) => (
          <button key={name} className={BTN2} onClick={() => loadTemplate(name)}>{name}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <input className={IN + " flex-1"} value={custom} placeholder={t("持ち物を追加")}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") addItem(); }} />
        <select className={SEL} value={cat} onChange={(e) => setCat(e.target.value)}>
          {PACK_CATS.map((c) => <option key={c} value={c}>{t(c)}</option>)}
        </select>
        <input className={NUM + " w-16"} value={qty} inputMode="numeric" onChange={(e) => setQty(e.target.value)} />
        <button className={BTN} onClick={addItem}><LucideGlyph name="plus" size={13} /> {t("追加")}</button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={filter} onChange={setFilter} items={[
          { value: "all", label: t("すべて") },
          { value: "open", label: t("未チェック") },
          { value: "done", label: t("チェック済み") },
        ]} />
        <select className={SEL} value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
          <option value="open">{t("未チェックを上")}</option>
          <option value="name">{t("名前順")}</option>
          <option value="added">{t("追加順")}</option>
        </select>
        <input className={IN + " flex-1"} value={query} placeholder={t("持ち物を検索")} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {items.length > 0 && (
        <div className={CARD}>
          <Row k={t("準備の進捗")} v={doneCount + " / " + items.length + "（" + Math.round((doneCount / items.length) * 100) + "%）"} />
          <div className="mt-2"><Bar pct={(doneCount / items.length) * 100} acc="emerald" /></div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => setItems(items.map((x) => ({ ...x, done: true })))}>{t("全てチェック")}</button>
            <button className={BTN2} onClick={() => setItems(items.map((x) => ({ ...x, done: false })))}>{t("全て外す")}</button>
            <button className={BTN2} onClick={() => setItems(items.filter((x) => !x.done))}>{t("チェック済みを消す")}</button>
            <CopyBtn text={listText} label={t("リストをコピー")} />
            <button className={BTN2} onClick={() => saveTextFile("packing.txt", listText)}>{t("ファイルに保存")}</button>
          </div>
          <div className="mt-2 flex gap-2">
            <input className={IN + " flex-1"} value={tplName} placeholder={t("テンプレ名")} onChange={(e) => setTplName(e.target.value)} />
            <button className={BTN2} onClick={() => { if (tplName.trim() && items.length) { setMyTpl({ ...myTpl, [tplName.trim()]: items.map((x) => x.name) }); setTplName(""); } }}>{t("今のリストをテンプレに保存")}</button>
          </div>
        </div>
      )}
      {shown.length === 0 ? EMPTY : shown.map((x) => (
        <label key={x.id} className={CARD + " flex items-center gap-2"}>
          <input type="checkbox" checked={x.done}
            onChange={() => setItems(items.map((y) => y.id === x.id ? { ...y, done: !y.done } : y))} />
          <span className={"flex-1 text-sm " + (x.done ? "text-slate-500 dark:text-slate-400 line-through" : "")}>{x.name}
            {x.qty && num(x.qty) > 1 ? <span className="text-slate-500 dark:text-slate-400"> x{x.qty}</span> : null}
            {x.cat ? <span className="ml-2 rounded bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-900/60 dark:ring-0 px-2 py-0.5 text-xs">{t(x.cat)}</span> : null}
          </span>
          <button className={BTN2} onClick={(e) => { e.preventDefault(); const n = window.prompt(t("持ち物の名前"), x.name); if (n && n.trim()) setItems(items.map((y) => y.id === x.id ? { ...y, name: n.trim() } : y)); }}>{t("編集")}</button>
          <button className={BTN2} onClick={(e) => { e.preventDefault(); setItems(items.filter((y) => y.id !== x.id)); }}><LucideGlyph name="x" size={13} /></button>
        </label>
      ))}
      {items.length > 0 && <button className={BTN2} onClick={() => setItems([])}>{t("リストを空にする")}</button>}
    </div>
  );
}

/* ---------------- 12. 引っ越しチェック ---------------- */
const MOVING_TASKS = [
  "賃貸の解約連絡", "引っ越し業者の予約", "転出届", "転入届", "マイナンバーの住所変更",
  "電気の解約・開始", "ガスの解約・開始", "水道の解約・開始", "インターネットの移転",
  "郵便物の転送届", "運転免許証の住所変更", "銀行・クレジットカードの住所変更",
  "荷造り", "粗大ゴミの手配", "旧居の掃除", "鍵の返却", "新居の鍵受け取り",
];
const MOVING_CAT: Record<string, string> = {
  "賃貸の解約連絡": "住まい", "引っ越し業者の予約": "住まい", "新居の鍵受け取り": "住まい", "鍵の返却": "住まい",
  "転出届": "手続き", "転入届": "手続き", "マイナンバーの住所変更": "手続き", "郵便物の転送届": "手続き",
  "運転免許証の住所変更": "手続き", "銀行・クレジットカードの住所変更": "手続き",
  "電気の解約・開始": "ライフライン", "ガスの解約・開始": "ライフライン", "水道の解約・開始": "ライフライン", "インターネットの移転": "ライフライン",
  "荷造り": "荷造り・掃除", "粗大ゴミの手配": "荷造り・掃除", "旧居の掃除": "荷造り・掃除",
};
const MOVING_WHEN: Record<string, string> = {
  "賃貸の解約連絡": "1〜2か月前", "引っ越し業者の予約": "1か月前", "転出届": "2週間前〜当日",
  "転入届": "引っ越し後14日以内", "マイナンバーの住所変更": "引っ越し後14日以内",
  "郵便物の転送届": "1週間前", "運転免許証の住所変更": "引っ越し後すぐ",
};
export function MovingApp() {
  const [done, setDone] = useLocal<Record<string, boolean>>("webos.moving.done.v1", {});
  const [custom, setCustom] = useLocal<string[]>("webos.moving.custom.v1", []);
  const [doneAt, setDoneAt] = useLocal<Record<string, string>>("webos.newlife.moving.doneat.v1", {});
  const [notes, setNotes] = useLocal<Record<string, string>>("webos.newlife.moving.notes.v1", {});
  const [moveDate, setMoveDate] = useLocal("webos.newlife.moving.date.v1", "");
  const [input, setInput] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [query, setQuery] = useState("");
  const all = [...MOVING_TASKS, ...custom];
  const doneCount = all.filter((x) => done[x]).length;
  const daysLeft = moveDate ? diffDays(moveDate, todayStr()) : null;
  const toggle = (x: string) => {
    const v = !done[x];
    setDone({ ...done, [x]: v });
    setDoneAt({ ...doneAt, [x]: v ? todayStr() : "" });
  };
  const cats = [...new Set(all.map((x) => MOVING_CAT[x] ?? "その他"))];
  const shown = all.filter((x) => (!onlyOpen || !done[x]) && (!query || x.includes(query)));
  const progressText = all.map((x) => `${done[x] ? "✓" : "・"} ${MOVING_TASKS.includes(x) ? x : x}`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="package" title={t("引っ越しチェック")} sub={t("引っ越し準備のチェックリスト")} acc="orange" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("進捗")} v={Math.round((doneCount / all.length) * 100) + "%"} acc="orange" />
        <Kpi k={t("残りタスク")} v={String(all.length - doneCount)} acc="orange" />
        <Kpi k={t("引っ越しまで")} v={daysLeft === null ? "—" : daysLeft < 0 ? t("済み") : daysLeft + t("日")} acc="orange" />
      </div>
      <div className={CARD}>
        <Row k={t("進捗")} v={doneCount + " / " + all.length + "（" + Math.round((doneCount / all.length) * 100) + "%）"} />
        <div className="mt-2"><Bar pct={(doneCount / all.length) * 100} acc="orange" /></div>
        <label className={LBL + " mt-2"}>{t("引っ越し予定日")}
          <input className={IN + " w-44"} type="date" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} />
        </label>
      </div>
      {all.length === doneCount && <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-300">{t("全タスク完了です")}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex h-9 items-center gap-2 text-sm"><Switch checked={onlyOpen} onChange={setOnlyOpen} label={t("未完了だけ表示")} />{t("未完了だけ表示")}</span>
        <input className={IN + " flex-1"} value={query} placeholder={t("タスクを検索")} onChange={(e) => setQuery(e.target.value)} />
        <CopyBtn text={progressText} label={t("進捗をコピー")} />
        <button className={BTN2} onClick={() => saveTextFile("moving.txt", progressText)}>{t("ファイルに保存")}</button>
      </div>
      {cats.map((catName) => {
        const inCat = shown.filter((x) => (MOVING_CAT[x] ?? "その他") === catName);
        if (!inCat.length) return null;
        return (
          <div key={catName}>
            <div className={SECT + " mb-1"}>{t(catName)}</div>
            <div className="flex flex-col gap-1">
              {inCat.map((x) => (
                <div key={x} className={CARD + " !py-2"}>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={!!done[x]} onChange={() => toggle(x)} />
                    <span className={"flex-1 text-sm " + (done[x] ? "text-slate-500 dark:text-slate-400 line-through" : "")}>{MOVING_TASKS.includes(x) ? t(x) : x}</span>
                    {MOVING_WHEN[x] && <span className="rounded bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-900/60 dark:ring-0 px-2 py-0.5 text-xs text-amber-600 dark:text-amber-300">{t(MOVING_WHEN[x])}</span>}
                    {custom.includes(x) && <button className={BTN2} onClick={() => setCustom(custom.filter((y) => y !== x))}><LucideGlyph name="x" size={13} /></button>}
                  </label>
                  <div className="mt-1 flex items-center gap-2 pl-6">
                    {doneAt[x] && <span className="text-xs text-slate-500 dark:text-slate-400"><LucideGlyph name="check" size={13} /> {doneAt[x]}</span>}
                    <input className={IN + " flex-1 !py-0.5 text-xs"} value={notes[x] ?? ""} placeholder={t("メモ")}
                      onChange={(e) => setNotes({ ...notes, [x]: e.target.value })} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
      <div className="flex gap-2">
        <input className={IN + " flex-1"} value={input} placeholder={t("タスクを追加")} onChange={(e) => setInput(e.target.value)} />
        <button className={BTN} onClick={() => { if (input.trim()) { setCustom([...custom, input.trim()]); setInput(""); } }}><LucideGlyph name="plus" size={13} /> {t("追加")}</button>
      </div>
      <button className={BTN2} onClick={() => { setDone({}); setCustom([]); setDoneAt({}); setNotes({}); }}>{t("リセット")}</button>
    </div>
  );
}

/* ---------------- 13. 車両記録 ---------------- */
const CAR_KINDS = ["車検", "オイル交換", "タイヤ交換", "整備・修理", "その他"];
type Fuel = { id: string; date: string; liters: string; price: string; odo: string; station?: string };
type Maint = { id: string; date: string; kind: string; cost: string; note: string };
export function CarlogApp() {
  const [fuels, setFuels] = useLocal<Fuel[]>("webos.carlog.fuels.v1", []);
  const [maint, setMaint] = useLocal<Maint[]>("webos.carlog.maint.v1", []);
  const [carName, setCarName] = useLocal("webos.newlife.carlog.name.v1", "");
  const [fDate, setFDate] = useState(todayStr());
  const [liters, setLiters] = useState("");
  const [price, setPrice] = useState("");
  const [odo, setOdo] = useState("");
  const [station, setStation] = useState("");
  const [mDate, setMDate] = useState(todayStr());
  const [mKind, setMKind] = useState(CAR_KINDS[0]);
  const [mCost, setMCost] = useState("");
  const [mNote, setMNote] = useState("");
  const [mFilter, setMFilter] = useState("");
  const [editFuel, setEditFuel] = useState<string | null>(null);
  const [editMaint, setEditMaint] = useState<string | null>(null);
  const sortedFuels = [...fuels].sort((a, b) => num(a.odo) - num(b.odo));
  const economy = (i: number): number | null => {
    if (i === 0) return null;
    const dist = num(sortedFuels[i].odo) - num(sortedFuels[i - 1].odo);
    const l = num(sortedFuels[i].liters);
    return dist > 0 && l > 0 ? dist / l : null;
  };
  const ecos = sortedFuels.map((_, i) => economy(i)).filter((v): v is number => v !== null);
  const avgEco = ecos.length ? ecos.reduce((s, v) => s + v, 0) / ecos.length : 0;
  const totalFuelCost = fuels.reduce((s, x) => s + num(x.price), 0);
  const totalMaintCost = maint.reduce((s, x) => s + num(x.cost), 0);
  const totalDist = sortedFuels.length > 1 ? num(sortedFuels[sortedFuels.length - 1].odo) - num(sortedFuels[0].odo) : 0;
  const byMonth = [...new Set([...fuels, ...maint].map((x) => x.date.slice(0, 7)))].sort().reverse().slice(0, 6)
    .map((mo) => ({
      mo,
      fuel: fuels.filter((x) => x.date.startsWith(mo)).reduce((s, x) => s + num(x.price), 0),
      maint: maint.filter((x) => x.date.startsWith(mo)).reduce((s, x) => s + num(x.cost), 0),
    }));
  const nextDue = (kind: string, months: number) => {
    const last = maint.filter((m) => m.kind === kind).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!last) return null;
    const d = parseD(last.date);
    d.setMonth(d.getMonth() + months);
    return dstr(d);
  };
  const shaken = nextDue("車検", 24);
  const oil = nextDue("オイル交換", 6);
  const addFuel = () => {
    if (!liters || !odo) return;
    if (editFuel) {
      setFuels(fuels.map((f) => f.id === editFuel ? { ...f, date: fDate, liters, price, odo, station: station.trim() } : f));
      setEditFuel(null);
    } else {
      setFuels([...fuels, { id: uid(), date: fDate, liters, price, odo, station: station.trim() }]);
    }
    setLiters(""); setPrice(""); setOdo(""); setStation("");
  };
  const addMaint = () => {
    if (!mCost && !mNote.trim()) return;
    if (editMaint) {
      setMaint(maint.map((m) => m.id === editMaint ? { ...m, date: mDate, kind: mKind, cost: mCost, note: mNote.trim() } : m));
      setEditMaint(null);
    } else {
      setMaint([{ id: uid(), date: mDate, kind: mKind, cost: mCost, note: mNote.trim() }, ...maint]);
    }
    setMCost(""); setMNote("");
  };
  const fuelCsv = toCsv([[t("日付"), t("走行距離（km）"), t("給油量（L）"), t("金額（円）")],
    ...fuels.map((f) => [f.date, f.odo, f.liters, f.price])]);
  const maintCsv = toCsv([[t("日付"), t("種類"), t("費用（円）"), t("メモ")],
    ...maint.map((m) => [m.date, m.kind, m.cost, m.note])]);
  const maxEco = Math.max(...ecos, 1);
  return (
    <div className={ROOT}>
      <Head icon="🚗" title={t("車両記録")} sub={carName || t("給油と整備の記録")} acc="sky" />
      <label className={LBL}>{t("車の名前")}
        <input className={IN + " w-56"} value={carName} onChange={(e) => setCarName(e.target.value)} />
      </label>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("平均燃費")} v={ecos.length ? (Math.round(avgEco * 100) / 100) + " km/L" : "—"} acc="sky" />
        <Kpi k={t("総走行距離")} v={totalDist ? totalDist.toLocaleString() + " km" : "—"} acc="sky" />
        <Kpi k={t("年間コスト目安")} v={yen(totalFuelCost + totalMaintCost)} acc="sky" />
      </div>
      <div className={CARD}>
        <Row k={t("平均燃費")} v={ecos.length ? (Math.round(avgEco * 100) / 100) + " km/L" : "—"} />
        {ecos.length > 0 && <Row k={t("最高・最低燃費")} v={(Math.round(Math.max(...ecos) * 100) / 100) + " / " + (Math.round(Math.min(...ecos) * 100) / 100) + " km/L"} />}
        <Row k={t("給油代の合計")} v={yen(totalFuelCost)} />
        <Row k={t("整備費の合計")} v={yen(totalMaintCost)} />
        {shaken && <Row k={t("次の車検の目安")} v={shaken} />}
        {oil && <Row k={t("次のオイル交換の目安")} v={oil} />}
        {ecos.length > 0 && (
          <div className="mt-2 flex items-end gap-1">
            {ecos.slice(-12).map((v, i) => (
              <div key={i} className="flex-1 rounded-t bg-sky-500/70" title={String(Math.round(v * 100) / 100)}
                style={{ height: Math.max(6, (v / maxEco) * 56) + "px" }} />
            ))}
          </div>
        )}
      </div>
      {byMonth.length > 0 && (
        <div className={CARD}>
          <div className={SECT + " mb-1"}>{t("月別の費用")}</div>
          {byMonth.map((r) => <Row key={r.mo} k={r.mo} v={t("給油") + " " + yen(r.fuel) + "／" + t("整備") + " " + yen(r.maint)} />)}
        </div>
      )}
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("給油を記録")}</div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={LBL}>{t("日付")}<input className={IN} type="date" value={fDate} onChange={(e) => setFDate(e.target.value)} /></label>
          <label className={LBL}>{t("走行距離（km）")}<input className={NUM} value={odo} inputMode="decimal" onChange={(e) => setOdo(e.target.value)} /></label>
          <label className={LBL}>{t("給油量（L）")}<input className={NUM} value={liters} inputMode="decimal" onChange={(e) => setLiters(e.target.value)} /></label>
          <label className={LBL}>{t("金額（円）")}<input className={NUM} value={price} inputMode="decimal" onChange={(e) => setPrice(e.target.value)} /></label>
          <label className={LBL}>{t("ガソリンスタンド")}<input className={IN} value={station} onChange={(e) => setStation(e.target.value)} /></label>
        </div>
        <div className="mt-2 flex gap-2">
          <button className={BTN} onClick={addFuel}>{editFuel ? t("更新する") : "＋ " + t("追加")}</button>
          {editFuel && <button className={BTN2} onClick={() => setEditFuel(null)}>{t("キャンセル")}</button>}
          <button className={BTN2 + " ml-auto"} onClick={() => saveTextFile("carlog-fuel.csv", fuelCsv, "text/csv")}>{t("CSVで保存")}</button>
        </div>
        <div className="mt-2 flex flex-col gap-1">
          {[...sortedFuels].reverse().map((f) => {
            const i = sortedFuels.findIndex((x) => x.id === f.id);
            const eco = economy(i);
            const unitPrice = num(f.liters) > 0 ? Math.round(num(f.price) / num(f.liters)) : 0;
            return (
              <div key={f.id} className="flex items-center gap-2 text-sm">
                <span className="text-xs text-slate-500 dark:text-slate-400">{f.date}</span>
                <span className="flex-1">{f.odo} km / {f.liters} L / {yen(num(f.price))}{unitPrice ? `（${unitPrice}${t("円/L")}）` : ""}{f.station ? " " + f.station : ""}</span>
                <span className="font-mono text-xs text-sky-600 dark:text-sky-300">{eco ? (Math.round(eco * 100) / 100) + " km/L" : "—"}</span>
                <button className={BTN2} onClick={() => { setEditFuel(f.id); setFDate(f.date); setLiters(f.liters); setPrice(f.price); setOdo(f.odo); setStation(f.station ?? ""); }}>{t("編集")}</button>
                <button className={BTN2} onClick={() => setFuels(fuels.filter((x) => x.id !== f.id))}><LucideGlyph name="x" size={13} /></button>
              </div>
            );
          })}
        </div>
      </div>
      <div className={CARD}>
        <div className="mb-2 flex items-center gap-2">
          <span className={SECT}>{t("整備を記録")}</span>
        </div>
        <div className="mb-2">
          <Tabs value={mFilter} onChange={setMFilter} items={[
            { value: "", label: t("全ての種類") },
            ...CAR_KINDS.map((k) => ({ value: k, label: t(k) })),
          ]} />
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={LBL}>{t("日付")}<input className={IN} type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} /></label>
          <label className={LBL}>{t("種類")}
            <select className={SEL} value={mKind} onChange={(e) => setMKind(e.target.value)}>
              {CAR_KINDS.map((k) => <option key={k} value={k}>{t(k)}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("費用（円）")}<input className={NUM} value={mCost} inputMode="decimal" onChange={(e) => setMCost(e.target.value)} /></label>
          <label className={LBL}>{t("メモ")}<input className={IN} value={mNote} onChange={(e) => setMNote(e.target.value)} /></label>
        </div>
        <div className="mt-2 flex gap-2">
          <button className={BTN} onClick={addMaint}>{editMaint ? t("更新する") : "＋ " + t("追加")}</button>
          {editMaint && <button className={BTN2} onClick={() => setEditMaint(null)}>{t("キャンセル")}</button>}
          <button className={BTN2 + " ml-auto"} onClick={() => saveTextFile("carlog-maint.csv", maintCsv, "text/csv")}>{t("CSVで保存")}</button>
        </div>
        <div className="mt-2 flex flex-col gap-1">
          {maint.filter((m) => !mFilter || m.kind === mFilter).map((m) => (
            <div key={m.id} className="flex items-center gap-2 text-sm">
              <span className="text-xs text-slate-500 dark:text-slate-400">{m.date}</span>
              <span className="rounded bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-900/60 dark:ring-0 px-2 py-0.5 text-xs">{t(m.kind)}</span>
              <span className="flex-1">{m.note}</span>
              <span className="font-mono text-xs">{yen(num(m.cost))}</span>
              <button className={BTN2} onClick={() => { setEditMaint(m.id); setMDate(m.date); setMKind(m.kind); setMCost(m.cost); setMNote(m.note); }}>{t("編集")}</button>
              <button className={BTN2} onClick={() => setMaint(maint.filter((x) => x.id !== m.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------------- 14. 記念日カウント ---------------- */
type MemEvent = { id: string; name: string; date: string; yearly: boolean; cat?: string; pin?: boolean };
const MEM_CATS = ["家族", "恋人・夫婦", "友達", "仕事", "その他"];
export function MemorydayApp() {
  const [events, setEvents] = useLocal<MemEvent[]>("webos.memoryday.events.v1", []);
  const [name, setName] = useState("");
  const [date, setDate] = useState(todayStr());
  const [yearly, setYearly] = useState(true);
  const [cat, setCat] = useState(MEM_CATS[0]);
  const [query, setQuery] = useState("");
  const [soonOnly, setSoonOnly] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const info = (ev: { date: string; yearly: boolean }) => {
    const today = todayStr();
    if (!ev.yearly) {
      const d = diffDays(today, ev.date);
      return d >= 0 ? { label: d + 1 + t("日目"), sort: 0, until: null as number | null, elapsed: d + 1 }
        : { label: t("あと") + (-d) + t("日"), sort: -d, until: -d, elapsed: null as number | null };
    }
    const base = parseD(ev.date);
    const now = new Date();
    let next = new Date(now.getFullYear(), base.getMonth(), base.getDate());
    if (dstr(next) < today) next = new Date(now.getFullYear() + 1, base.getMonth(), base.getDate());
    const until = diffDays(dstr(next), today);
    const years = next.getFullYear() - base.getFullYear();
    return {
      label: until === 0 ? t("今日が記念日です") + "（" + years + t("周年") + "）"
        : t("あと") + until + t("日") + "（" + years + t("周年") + "）",
      sort: until, until, elapsed: diffDays(today, ev.date) + 1,
    };
  };
  const milestone = (ev: MemEvent) => {
    const elapsed = diffDays(todayStr(), ev.date) + 1;
    if (elapsed <= 0) return null;
    const marks = [100, 200, 365, 500, 1000, 2000, 3000, 5000, 10000];
    const next = marks.find((m) => m > elapsed);
    if (!next) return null;
    return { next, left: next - elapsed, date: addDays(ev.date, next - 1) };
  };
  const shown = [...events].filter((ev) => {
    if (query && !ev.name.includes(query)) return false;
    if (soonOnly) { const u = info(ev).until; return u !== null && u <= 30; }
    return true;
  }).sort((a, b) => (Number(b.pin ?? false) - Number(a.pin ?? false)) || info(a).sort - info(b).sort);
  const nextEvent = [...events].filter((ev) => info(ev).until !== null)
    .sort((a, b) => (info(a).until ?? 0) - (info(b).until ?? 0))[0];
  const byMonth = (evs: MemEvent[]) => {
    const groups = new Map<string, MemEvent[]>();
    evs.forEach((ev) => {
      const mo = ev.date.slice(5, 7);
      groups.set(mo, [...(groups.get(mo) ?? []), ev]);
    });
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  };
  const add = () => {
    if (!name.trim()) return;
    if (editId) {
      setEvents(events.map((e) => e.id === editId ? { ...e, name: name.trim(), date, yearly, cat } : e));
      setEditId(null);
    } else {
      setEvents([...events, { id: uid(), name: name.trim(), date, yearly, cat }]);
    }
    setName("");
  };
  const csv = toCsv([[t("記念日の名前"), t("日付"), t("繰り返し")],
    ...events.map((e) => [e.name, e.date, e.yearly ? t("毎年") : t("一度だけ")])]);
  const renderEv = (ev: MemEvent) => {
    const inf = info(ev);
    const ms = milestone(ev);
    return (
      <div key={ev.id} className={CARD + " flex items-center gap-2"}>
        <button className={BTN2 + " !px-2"} onClick={() => setEvents(events.map((x) => x.id === ev.id ? { ...x, pin: !x.pin } : x))}>{ev.pin ? "📌" : "📍"}</button>
        <div className="flex-1">
          <div className="text-sm font-semibold">{ev.name}
            {ev.cat && <span className="ml-2 rounded bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-900/60 dark:ring-0 px-2 py-0.5 text-xs">{t(ev.cat)}</span>}
            {inf.until !== null && inf.until <= 7 && <span className="ml-2 text-xs font-semibold text-amber-600 dark:text-amber-300">{t("あと1週間以内")}</span>}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{ev.date}（{wdOf(ev.date)}）{ev.yearly ? "（" + t("毎年") + "）" : ""}
            {inf.elapsed ? " ・ " + t("経過") + " " + inf.elapsed + t("日") : ""}
            {ms ? " ・ " + t("次のキリ番") + " " + ms.next + t("日まで") + " " + t("あと") + ms.left + t("日") : ""}
          </div>
        </div>
        <span className="font-mono text-sm text-sky-600 dark:text-sky-300">{inf.label}</span>
        <CopyBtn text={`${ev.name} ${ev.date} ${inf.label}`} />
        <button className={BTN2} onClick={() => { setEditId(ev.id); setName(ev.name); setDate(ev.date); setYearly(ev.yearly); setCat(ev.cat ?? MEM_CATS[0]); }}>{t("編集")}</button>
        <button className={BTN2} onClick={() => setEvents(events.filter((x) => x.id !== ev.id))}><LucideGlyph name="x" size={13} /></button>
      </div>
    );
  };
  return (
    <div className={ROOT}>
      <Head icon="cake" title={t("記念日カウント")} sub={t("大切な日までのカウントダウン")} acc="amber" />
      {nextEvent && (
        <div className={CARD + " text-center"}>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("次の記念日")}</div>
          <div className="mt-1 text-lg font-bold">{nextEvent.name}</div>
          <div className="font-mono text-3xl font-bold text-sky-600 dark:text-sky-300">{info(nextEvent).label}</div>
        </div>
      )}
      <div className={CARD}>
        <div className="grid gap-2 sm:grid-cols-4">
          <label className={LBL}>{t("記念日の名前")}<input className={IN} value={name} placeholder={t("例：結婚記念日")} onChange={(e) => setName(e.target.value)} /></label>
          <label className={LBL}>{t("日付")}<input className={IN} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className={LBL}>{t("繰り返し")}
            <select className={SEL} value={yearly ? "y" : "o"} onChange={(e) => setYearly(e.target.value === "y")}>
              <option value="y">{t("毎年")}</option>
              <option value="o">{t("一度だけ")}</option>
            </select>
          </label>
          <label className={LBL}>{t("カテゴリ")}
            <select className={SEL} value={cat} onChange={(e) => setCat(e.target.value)}>
              {MEM_CATS.map((c) => <option key={c} value={c}>{t(c)}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-2 flex gap-2">
          <button className={BTN} onClick={add}>{editId ? t("更新する") : "＋ " + t("追加")}</button>
          {editId && <button className={BTN2} onClick={() => setEditId(null)}>{t("キャンセル")}</button>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={IN + " flex-1"} value={query} placeholder={t("記念日を検索")} onChange={(e) => setQuery(e.target.value)} />
        <span className="inline-flex h-9 items-center gap-2 text-sm"><Switch checked={soonOnly} onChange={setSoonOnly} label={t("30日以内だけ")} />{t("30日以内だけ")}</span>
        <button className={BTN2} onClick={() => saveTextFile("memoryday.csv", csv, "text/csv")}>{t("CSVで保存")}</button>
      </div>
      {shown.length === 0 ? EMPTY : byMonth(shown).map(([mo, evs]) => (
        <div key={mo}>
          <div className={SECT + " mb-1"}>{Number(mo)}{t("月")}</div>
          <div className="flex flex-col gap-2">{evs.map(renderEv)}</div>
        </div>
      ))}
    </div>
  );
}

/* ---------------- 15. 掃除ローテーション ---------------- */
type Spot = { id: string; name: string; cycle: string; last: string; cat?: string; memo?: string };
const CLEAN_CATS = ["水回り", "部屋", "キッチン", "玄関・外", "その他"];
const CYCLE_PRESETS = [1, 3, 7, 14, 30];
export function CleaningApp() {
  const [spots, setSpots] = useLocal<Spot[]>(
    "webos.cleaning.spots.v1", [
      { id: "seed-bath", name: "お風呂", cycle: "7", last: todayStr() },
      { id: "seed-kitchen", name: "キッチン", cycle: "3", last: todayStr() },
      { id: "seed-toilet", name: "トイレ", cycle: "7", last: todayStr() },
    ]);
  const [history, setHistory] = useLocal<{ id: string; spotId: string; name: string; at: string }[]>("webos.newlife.cleaning.history.v1", []);
  const [name, setName] = useState("");
  const [cycle, setCycle] = useState("7");
  const [cat, setCat] = useState(CLEAN_CATS[0]);
  const [memo, setMemo] = useState("");
  const [sortBy, setSortBy] = useState<"due" | "overdue" | "name">("due");
  const [editId, setEditId] = useState<string | null>(null);
  const [editLast, setEditLast] = useState(todayStr());
  const dueInfo = (s: { cycle: string; last: string }) => {
    const due = addDays(s.last, Math.max(1, Math.floor(num(s.cycle)) || 1));
    return { due, overdue: diffDays(todayStr(), due) };
  };
  const todays = spots.filter((s) => dueInfo(s).overdue >= 0)
    .sort((a, b) => dueInfo(b).overdue - dueInfo(a).overdue);
  const doneToday = history.filter((h) => h.at === todayStr()).length;
  const totalOverdue = spots.reduce((s, x) => s + Math.max(0, dueInfo(x).overdue), 0);
  const add = () => {
    if (!name.trim()) return;
    if (editId) {
      setSpots(spots.map((s) => s.id === editId ? { ...s, name: name.trim(), cycle: cycle || "7", cat, memo: memo.trim(), last: editLast } : s));
      setEditId(null);
    } else {
      setSpots([...spots, { id: uid(), name: name.trim(), cycle: cycle || "7", last: todayStr(), cat, memo: memo.trim() }]);
    }
    setName(""); setMemo("");
  };
  const cleaned = (id: string) => {
    const s = spots.find((x) => x.id === id);
    setSpots(spots.map((x) => x.id === id ? { ...x, last: todayStr() } : x));
    if (s) setHistory([{ id: uid(), spotId: id, name: s.name, at: todayStr() }, ...history].slice(0, 100));
  };
  const snooze = (id: string) =>
    setSpots(spots.map((s) => s.id === id ? { ...s, last: addDays(s.last, 1) } : s));
  const shown = [...spots].sort((a, b) => sortBy === "due" ? dueInfo(a).due.localeCompare(dueInfo(b).due)
    : sortBy === "overdue" ? dueInfo(b).overdue - dueInfo(a).overdue : a.name.localeCompare(b.name, "ja"));
  const csv = toCsv([[t("日付"), t("場所")], ...history.map((h) => [h.at, h.name])]);
  return (
    <div className={ROOT}>
      <Head icon="🧹" title={t("掃除ローテーション")} sub={t("場所ごとの掃除サイクル")} acc="teal" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今日やること")} v={String(todays.length)} acc="teal" />
        <Kpi k={t("今日やった")} v={String(doneToday)} acc="teal" />
        <Kpi k={t("遅れの合計")} v={totalOverdue + t("日")} acc="teal" />
      </div>
      <div className={CARD}>
        <div className="mb-2 flex items-center gap-2">
          <span className={SECT}>{t("今日やること")}</span>
          {todays.length > 0 && <button className={BTN2 + " ml-auto"} onClick={() => todays.forEach((s) => cleaned(s.id))}>{t("全部やったことにする")}</button>}
        </div>
        {todays.length === 0
          ? <div className="text-sm text-emerald-600 dark:text-emerald-300">{t("今日の掃除はありません")}</div>
          : todays.map((s) => (
            <div key={s.id} className={ROW}>
              <span className="flex-1 text-sm">{s.name}
                {dueInfo(s).overdue > 0 && <span className="ml-2 text-xs font-semibold text-amber-600 dark:text-amber-300">{dueInfo(s).overdue}{t("日遅れ")}</span>}
              </span>
              <button className={BTN2} onClick={() => snooze(s.id)}>{t("明日やる")}</button>
              <button className={BTN} onClick={() => cleaned(s.id)}><LucideGlyph name="check" size={13} /> {t("掃除した")}</button>
            </div>
          ))}
        {todays.length > 0 && <div className="mt-2"><Bar pct={((spots.length - todays.length + doneToday) / Math.max(1, spots.length)) * 100} acc="teal" /></div>}
      </div>
      <div className={CARD}>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={LBL}>{t("場所")}<input className={IN} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className={LBL}>{t("周期（日）")}
            <div className="flex gap-1">
              <input className={NUM} value={cycle} inputMode="numeric" onChange={(e) => setCycle(e.target.value)} />
              {CYCLE_PRESETS.map((p) => (
                <button key={p} className={BTN2 + " !px-2"} onClick={() => setCycle(String(p))}>{p}</button>
              ))}
            </div>
          </label>
          <label className={LBL}>{t("カテゴリ")}
            <select className={SEL} value={cat} onChange={(e) => setCat(e.target.value)}>
              {CLEAN_CATS.map((c) => <option key={c} value={c}>{t(c)}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("前回掃除した日")}
            <input className={IN} type="date" value={editLast} onChange={(e) => setEditLast(e.target.value)} />
          </label>
          <label className={LBL + " sm:col-span-2"}>{t("メモ")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} /></label>
        </div>
        <div className="mt-2 flex gap-2">
          <button className={BTN} onClick={add}>{editId ? t("更新する") : "＋ " + t("追加")}</button>
          {editId && <button className={BTN2} onClick={() => setEditId(null)}>{t("キャンセル")}</button>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={sortBy} onChange={setSortBy} items={[
          { value: "due", label: t("次回が近い順") },
          { value: "overdue", label: t("遅れている順") },
          { value: "name", label: t("名前順") },
        ]} />
        <button className={BTN2 + " ml-auto"} onClick={() => saveTextFile("cleaning.csv", csv, "text/csv")}>{t("CSVで保存")}</button>
      </div>
      {shown.length === 0 ? EMPTY : shown.map((s) => (
        <div key={s.id} className={CARD + " flex items-center gap-2"}>
          <div className="flex-1">
            <div className="text-sm font-semibold">{s.name}
              {s.cat && <span className="ml-2 rounded bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-900/60 dark:ring-0 px-2 py-0.5 text-xs">{t(s.cat)}</span>}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {t("周期")} {s.cycle}{t("日")}／{t("前回")} {s.last}／{t("次回")} {dueInfo(s).due}
              {" ・ "}{t("掃除した回数")} {history.filter((h) => h.spotId === s.id).length}{t("回")}
              {s.memo ? " ・ " + s.memo : ""}
            </div>
          </div>
          <button className={BTN2} onClick={() => cleaned(s.id)}><LucideGlyph name="check" size={14} /></button>
          <button className={BTN2} onClick={() => { setEditId(s.id); setName(s.name); setCycle(s.cycle); setCat(s.cat ?? CLEAN_CATS[0]); setMemo(s.memo ?? ""); setEditLast(s.last); }}>{t("編集")}</button>
          <button className={BTN2} onClick={() => setSpots(spots.filter((x) => x.id !== s.id))}><LucideGlyph name="x" size={13} /></button>
        </div>
      ))}
      {history.length > 0 && (
        <div className={CARD}>
          <div className="mb-1 flex items-center gap-2">
            <span className={SECT}>{t("掃除の履歴")}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{history.length} {t("件")}</span>
            <button className={BTN2 + " ml-auto"} onClick={() => setHistory([])}>{t("履歴を消す")}</button>
          </div>
          {history.slice(0, 10).map((h) => (
            <div key={h.id} className={ROW}>
              <span className="flex-1 text-sm">{h.at}</span>
              <span className="text-sm">{h.name}</span>
              <button className={BTN2} onClick={() => setHistory(history.filter((x) => x.id !== h.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- 16. 単価比較 ---------------- */
type PriceItem = { id: string; name: string; price: string; grams: string; store?: string; cat?: string };
export function GrocerypriceApp() {
  const [items, setItems] = useLocal<PriceItem[]>("webos.groceryprice.items.v1", []);
  const [sets, setSets] = useLocal<{ id: string; name: string; items: PriceItem[] }[]>("webos.newlife.groceryprice.sets.v1", []);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [grams, setGrams] = useState("");
  const [store, setStore] = useState("");
  const [basis, setBasis] = useLocal<100 | 1000>("webos.newlife.groceryprice.basis.v1", 100);
  const [unitKind, setUnitKind] = useState<"g" | "ml">("g");
  const [taxIncl, setTaxIncl] = useState(true);
  const [sortBy, setSortBy] = useState<"unit" | "price" | "name">("unit");
  const [query, setQuery] = useState("");
  const [setLabel, setSetLabel] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const effPrice = (x: PriceItem) => taxIncl ? num(x.price) : num(x.price) * 1.1;
  const unit = (x: PriceItem) => num(x.grams) > 0 ? (effPrice(x) / num(x.grams)) * basis : Infinity;
  const sortedAll = [...items].sort((a, b) => unit(a) - unit(b));
  const bestUnit = sortedAll.length && isFinite(unit(sortedAll[0])) ? unit(sortedAll[0]) : null;
  const best = bestUnit !== null ? sortedAll[0].id : null;
  const shown = [...items].filter((x) => !query || x.name.includes(query))
    .sort((a, b) => sortBy === "unit" ? unit(a) - unit(b) : sortBy === "price" ? num(a.price) - num(b.price) : a.name.localeCompare(b.name, "ja"));
  const add = () => {
    if (!name.trim() || !price || !grams) return;
    if (editId) {
      setItems(items.map((x) => x.id === editId ? { ...x, name: name.trim(), price, grams, store: store.trim() } : x));
      setEditId(null);
    } else {
      setItems([...items, { id: uid(), name: name.trim(), price, grams, store: store.trim() }]);
    }
    setName(""); setPrice(""); setGrams(""); setStore("");
  };
  const csv = toCsv([[t("商品名"), t("価格（円）"), t("内容量"), t("単価")],
    ...items.map((x) => [x.name, x.price, x.grams, isFinite(unit(x)) ? String(Math.round(unit(x))) : ""])]);
  return (
    <div className={ROOT}>
      <Head icon="scale" title={t("単価比較")} sub={t("内容量あたりの安さで比べる")} acc="lime" />
      <div className="text-xs text-slate-500 dark:text-slate-400">{basis}g{t("あたりの単価で比べます")}</div>
      <div className={CARD}>
        <div className="grid gap-2 sm:grid-cols-4">
          <label className={LBL}>{t("商品名")}<input className={IN} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className={LBL}>{t("価格（円）")}<input className={NUM} value={price} inputMode="decimal" onChange={(e) => setPrice(e.target.value)} /></label>
          <label className={LBL}>{t("内容量")}
            <div className="flex gap-1">
              <input className={NUM} value={grams} inputMode="decimal" onChange={(e) => setGrams(e.target.value)} />
              <select className={SEL + " w-16"} value={unitKind} onChange={(e) => setUnitKind(e.target.value as "g" | "ml")}>
                <option value="g">g</option>
                <option value="ml">ml</option>
              </select>
            </div>
          </label>
          <label className={LBL}>{t("店名")}<input className={IN} value={store} onChange={(e) => setStore(e.target.value)} /></label>
        </div>
        <div className="mt-2 flex gap-2">
          <button className={BTN} onClick={add}>{editId ? t("更新する") : "＋ " + t("追加")}</button>
          {editId && <button className={BTN2} onClick={() => setEditId(null)}>{t("キャンセル")}</button>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={String(basis)} onChange={(v) => setBasis(v === "1000" ? 1000 : 100)} items={[
          { value: "100", label: "100g" },
          { value: "1000", label: "1kg" },
        ]} />
        <span className="inline-flex h-9 items-center gap-2 text-sm"><Switch checked={taxIncl} onChange={setTaxIncl} label={t("税込で計算")} />{taxIncl ? t("税込で計算") : t("税抜で計算")}</span>
        <select className={SEL} value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
          <option value="unit">{t("単価順")}</option>
          <option value="price">{t("価格順")}</option>
          <option value="name">{t("名前順")}</option>
        </select>
        <input className={IN + " flex-1"} value={query} placeholder={t("商品名で検索")} onChange={(e) => setQuery(e.target.value)} />
        <button className={BTN2} onClick={() => saveTextFile("groceryprice.csv", csv, "text/csv")}>{t("CSVで保存")}</button>
      </div>
      {shown.length === 0 ? EMPTY : shown.map((x) => {
        const u = unit(x);
        const diffPct = bestUnit !== null && isFinite(u) ? Math.round(((u - bestUnit) / bestUnit) * 100) : null;
        return (
          <div key={x.id} className={CARD + " flex items-center gap-2"}>
            <div className="flex-1">
              <div className="text-sm font-semibold">{x.name}{x.id === best && <span className="ml-2 text-xs text-emerald-600 dark:text-emerald-300">{t("最安")}</span>}
                {diffPct !== null && diffPct > 0 && <span className="ml-2 text-xs text-amber-600 dark:text-amber-300">+{diffPct}%</span>}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{yen(num(x.price))} / {x.grams} {unitKind}{x.store ? " ・ " + x.store : ""}</div>
            </div>
            <span className="font-mono text-sm">{isFinite(u) ? yen(u) + " / " + basis + "g" : "—"}</span>
            <CopyBtn text={`${x.name} ${yen(num(x.price))}/${x.grams}${unitKind}`} />
            <button className={BTN2} onClick={() => { setEditId(x.id); setName(x.name); setPrice(x.price); setGrams(x.grams); setStore(x.store ?? ""); }}>{t("編集")}</button>
            <button className={BTN2} onClick={() => setItems([...items.slice(0, items.indexOf(x) + 1), { ...x, id: uid() }, ...items.slice(items.indexOf(x) + 1)])}>{t("複製")}</button>
            <button className={BTN2} onClick={() => setItems(items.filter((y) => y.id !== x.id))}><LucideGlyph name="x" size={13} /></button>
          </div>
        );
      })}
      {items.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={() => setItems([])}>{t("リストを空にする")}</button>
          <input className={IN + " flex-1"} value={setLabel} placeholder={t("比較セットの名前")} onChange={(e) => setSetLabel(e.target.value)} />
          <button className={BTN2} onClick={() => { if (setLabel.trim()) { setSets([...sets, { id: uid(), name: setLabel.trim(), items }]); setSetLabel(""); } }}>{t("比較セットを保存")}</button>
        </div>
      )}
      {sets.length > 0 && (
        <div className={CARD}>
          <div className={SECT + " mb-1"}>{t("保存した比較セット")}</div>
          {sets.map((s) => (
            <div key={s.id} className={ROW}>
              <span className="flex-1 text-sm">{s.name}（{s.items.length}）</span>
              <button className={BTN2} onClick={() => setItems(s.items)}>{t("読み込む")}</button>
              <button className={BTN2} onClick={() => setSets(sets.filter((y) => y.id !== s.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- 17. 洗濯メモ ---------------- */
type Care = { id: string; item: string; method: string; pin?: boolean };
type WashLog = { id: string; date: string; detergent: string; course: string; note: string; dry?: string };
const CARE_TAGS = ["ネット使用", "手洗い", "陰干し", "平干し", "弱水流", "漂白不可", "アイロン可", "裏返し"];
export function LaundrylogApp() {
  const [care, setCare] = useLocal<Care[]>(
    "webos.laundry.care.v1", [
      { id: "seed-suit", item: "スーツ", method: "ネット使用・弱水流・陰干し" },
      { id: "seed-knit", item: "ニット", method: "手洗いモード・平干し" },
    ]);
  const [logs, setLogs] = useLocal<WashLog[]>("webos.laundry.logs.v1", []);
  const [item, setItem] = useState("");
  const [method, setMethod] = useState("");
  const [careQuery, setCareQuery] = useState("");
  const [date, setDate] = useState(todayStr());
  const [detergent, setDetergent] = useState("");
  const [course, setCourse] = useState("");
  const [note, setNote] = useState("");
  const [dry, setDry] = useState("");
  const [detFilter, setDetFilter] = useState("");
  const [editCare, setEditCare] = useState<string | null>(null);
  const [editLog, setEditLog] = useState<string | null>(null);
  const thisMonth = todayStr().slice(0, 7);
  const weekStart = addDays(todayStr(), -parseD(todayStr()).getDay());
  const monthCount = logs.filter((l) => l.date.startsWith(thisMonth)).length;
  const weekCount = logs.filter((l) => l.date >= weekStart).length;
  const detergents = [...new Set(logs.map((l) => l.detergent).filter(Boolean))];
  const courses = [...new Set(logs.map((l) => l.course).filter(Boolean))];
  const dowCount = [0, 1, 2, 3, 4, 5, 6].map((d) => logs.filter((l) => parseD(l.date).getDay() === d).length);
  const topDow = dowCount.indexOf(Math.max(...dowCount));
  const shownCare = [...care].sort((a, b) => Number(b.pin ?? false) - Number(a.pin ?? false))
    .filter((c) => !careQuery || c.item.includes(careQuery) || c.method.includes(careQuery));
  const shownLogs = logs.filter((l) => !detFilter || l.detergent === detFilter);
  const addCare = () => {
    if (!item.trim() || !method.trim()) return;
    if (editCare) {
      setCare(care.map((c) => c.id === editCare ? { ...c, item: item.trim(), method: method.trim() } : c));
      setEditCare(null);
    } else {
      setCare([...care, { id: uid(), item: item.trim(), method: method.trim() }]);
    }
    setItem(""); setMethod("");
  };
  const addLog = () => {
    if (editLog) {
      setLogs(logs.map((l) => l.id === editLog ? { ...l, date, detergent: detergent.trim(), course: course.trim(), note: note.trim(), dry: dry.trim() } : l));
      setEditLog(null);
    } else {
      setLogs([{ id: uid(), date, detergent: detergent.trim(), course: course.trim(), note: note.trim(), dry: dry.trim() }, ...logs]);
    }
    setDetergent(""); setCourse(""); setNote(""); setDry("");
  };
  const csv = toCsv([[t("日付"), t("コース"), t("洗剤"), t("メモ")],
    ...logs.map((l) => [l.date, l.course, l.detergent, l.note])]);
  const careText = care.map((c) => `${c.item}: ${c.method}`).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="👕" title={t("洗濯メモ")} sub={t("洗い方のメモと洗濯の記録")} acc="cyan" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今週の洗濯")} v={weekCount + t("回")} acc="cyan" />
        <Kpi k={t("今月の洗濯")} v={monthCount + t("回")} acc="cyan" />
        <Kpi k={t("よく洗う曜日")} v={logs.length ? WD_JA[topDow] : "—"} acc="cyan" />
      </div>
      <div className={CARD}>
        <div className="mb-2 flex items-center gap-2">
          <span className={SECT}>{t("洗い方メモ")}</span>
          <input className={IN + " ml-auto w-40"} value={careQuery} placeholder={t("検索")} onChange={(e) => setCareQuery(e.target.value)} />
          <CopyBtn text={careText} label={t("メモをコピー")} />
        </div>
        {shownCare.map((c) => (
          <div key={c.id} className={ROW}>
            <button className={BTN2 + " !px-2"} onClick={() => setCare(care.map((x) => x.id === c.id ? { ...x, pin: !x.pin } : x))}>{c.pin ? "📌" : "📍"}</button>
            <span className="w-24 text-sm font-semibold">{c.item}</span>
            <span className="flex-1 text-sm text-slate-700 dark:text-slate-300">{c.method}</span>
            <button className={BTN2} onClick={() => { setEditCare(c.id); setItem(c.item); setMethod(c.method); }}>{t("編集")}</button>
            <button className={BTN2} onClick={() => setCare(care.filter((x) => x.id !== c.id))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        <div className="mt-2 flex flex-wrap gap-1">
          {CARE_TAGS.map((tg) => (
            <button key={tg} className={BTN2 + " !px-2 text-xs"} onClick={() => setMethod(method ? method + "・" + tg : tg)}>{t(tg)}</button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <input className={IN + " flex-1"} value={item} placeholder={t("衣類の種類")} onChange={(e) => setItem(e.target.value)} />
          <input className={IN + " flex-1"} value={method} placeholder={t("洗い方")} onChange={(e) => setMethod(e.target.value)} />
          <button className={BTN} onClick={addCare}>{editCare ? t("更新する") : "＋ " + t("追加")}</button>
        </div>
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("洗濯を記録")}</div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={LBL}>{t("日付")}<input className={IN} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className={LBL}>{t("コース")}<input className={IN} value={course} placeholder={t("例：おしゃれ着")} list="laundry-courses" onChange={(e) => setCourse(e.target.value)} /></label>
          <label className={LBL}>{t("洗剤")}<input className={IN} value={detergent} list="laundry-detergents" onChange={(e) => setDetergent(e.target.value)} /></label>
          <label className={LBL}>{t("干し方")}<input className={IN} value={dry} onChange={(e) => setDry(e.target.value)} /></label>
          <label className={LBL}>{t("メモ")}<input className={IN} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        </div>
        <datalist id="laundry-courses">{courses.map((c) => <option key={c} value={c} />)}</datalist>
        <datalist id="laundry-detergents">{detergents.map((d) => <option key={d} value={d} />)}</datalist>
        <div className="mt-2 flex gap-2">
          <button className={BTN} onClick={addLog}>{editLog ? t("更新する") : "＋ " + t("記録する")}</button>
          {editLog && <button className={BTN2} onClick={() => setEditLog(null)}>{t("キャンセル")}</button>}
          <button className={BTN2 + " ml-auto"} onClick={() => saveTextFile("laundry.csv", csv, "text/csv")}>{t("CSVで保存")}</button>
        </div>
      </div>
      {detergents.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Tabs value={detFilter} onChange={setDetFilter} items={[
            { value: "", label: t("全ての洗剤") },
            ...detergents.map((d) => ({ value: d, label: d })),
          ]} />
        </div>
      )}
      {shownLogs.length === 0 ? EMPTY : shownLogs.map((l) => (
        <div key={l.id} className={CARD + " flex items-center gap-2"}>
          <span className="text-xs text-slate-500 dark:text-slate-400">{l.date}（{wdOf(l.date)}）</span>
          <span className="flex-1 text-sm">{[l.course, l.detergent, l.dry, l.note].filter(Boolean).join("／") || "—"}</span>
          <button className={BTN2} onClick={() => { setEditLog(l.id); setDate(l.date); setDetergent(l.detergent); setCourse(l.course); setNote(l.note); setDry(l.dry ?? ""); }}>{t("編集")}</button>
          <button className={BTN2} onClick={() => setLogs(logs.filter((x) => x.id !== l.id))}><LucideGlyph name="x" size={13} /></button>
        </div>
      ))}
    </div>
  );
}

/* ---------------- 18. 防災メモ ---------------- */
const EMERGENCY_ITEMS = [
  "飲料水（1人1日3L目安）", "非常食", "懐中電灯", "モバイルバッテリー", "ラジオ",
  "常備薬", "マスク", "ウェットティッシュ", "タオル", "現金（小銭）",
  "身分証のコピー", "軍手", "笛", "簡易トイレ", "防寒具",
];
type EContact = { id: string; name: string; relation: string; phone: string };
export function EmergencyApp() {
  const [checked, setChecked] = useLocal<Record<string, boolean>>("webos.emergency.checked.v1", {});
  const [contacts, setContacts] = useLocal<EContact[]>("webos.emergency.contacts.v1", []);
  const [shelter, setShelter] = useLocal("webos.emergency.shelter.v1", "");
  const [customItems, setCustomItems] = useLocal<string[]>("webos.newlife.emergency.custom.v1", []);
  const [expiryMap, setExpiryMap] = useLocal<Record<string, string>>("webos.newlife.emergency.expiry.v1", {});
  const [people, setPeople] = useLocal("webos.newlife.emergency.people.v1", "4");
  const [days, setDays] = useLocal("webos.newlife.emergency.days.v1", "3");
  const [shelter2, setShelter2] = useLocal("webos.newlife.emergency.shelter2.v1", "");
  const [medical, setMedical] = useLocal("webos.newlife.emergency.medical.v1", "");
  const [name, setName] = useState("");
  const [relation, setRelation] = useState("");
  const [phone, setPhone] = useState("");
  const [newItem, setNewItem] = useState("");
  const [editContact, setEditContact] = useState<string | null>(null);
  const allItems = [...EMERGENCY_ITEMS, ...customItems];
  const doneCount = allItems.filter((x) => checked[x]).length;
  const pct = Math.round((doneCount / allItems.length) * 100);
  const waterL = num(people) * 3 * num(days);
  const expiredItems = allItems.filter((x) => expiryMap[x] && diffDays(expiryMap[x], todayStr()) < 0);
  const addContact = () => {
    if (!name.trim()) return;
    if (editContact) {
      setContacts(contacts.map((c) => c.id === editContact ? { ...c, name: name.trim(), relation: relation.trim(), phone: phone.trim() } : c));
      setEditContact(null);
    } else {
      setContacts([...contacts, { id: uid(), name: name.trim(), relation: relation.trim(), phone: phone.trim() }]);
    }
    setName(""); setRelation(""); setPhone("");
  };
  const summary = [
    `${t("避難場所メモ")}: ${shelter}`,
    shelter2 ? `${t("第2の避難場所")}: ${shelter2}` : "",
    `${t("準備の進捗")}: ${doneCount}/${allItems.length}`,
    ...contacts.map((c) => `${c.name}（${c.relation}） ${c.phone}`),
    medical ? `${t("医療メモ")}: ${medical}` : "",
  ].filter(Boolean).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="backpack" title={t("防災メモ")} sub={t("備えのチェックと連絡先")} acc="rose" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("準備の進捗")} v={pct + "%"} acc="rose" />
        <Kpi k={t("必要な飲料水")} v={waterL + " L"} acc="rose" />
        <Kpi k={t("連絡先")} v={String(contacts.length)} acc="rose" />
      </div>
      {expiredItems.length > 0 && (
        <div className="text-sm font-semibold text-red-600 dark:text-red-300"><LucideGlyph name="triangle-alert" size={13} /> {t("期限切れの備蓄")}：{expiredItems.join("、")}</div>
      )}
      <div className={CARD}>
        <div className="mb-2 flex items-center gap-2">
          <span className={SECT}>{t("非常持ち出し品チェック")}</span>
          <button className={BTN2 + " ml-auto"} onClick={() => setChecked({})}>{t("チェックをリセット")}</button>
        </div>
        <Row k={t("準備の進捗")} v={doneCount + " / " + allItems.length} />
        <div className="mt-2"><Bar pct={pct} acc="rose" /></div>
        <div className="mt-2 grid gap-1 sm:grid-cols-2">
          {allItems.map((x) => (
            <div key={x} className="flex items-center gap-2">
              <label className="flex flex-1 items-center gap-2 text-sm">
                <input type="checkbox" checked={!!checked[x]} onChange={() => setChecked({ ...checked, [x]: !checked[x] })} />
                <span className={checked[x] ? "text-slate-500 dark:text-slate-400 line-through" : ""}>{x}</span>
              </label>
              <input className={IN + " w-32 !py-0.5 text-xs"} type="date" value={expiryMap[x] ?? ""} title={t("賞味期限・点検日")}
                onChange={(e) => setExpiryMap({ ...expiryMap, [x]: e.target.value })} />
              {customItems.includes(x) && <button className={BTN2 + " !px-2"} onClick={() => setCustomItems(customItems.filter((y) => y !== x))}><LucideGlyph name="x" size={13} /></button>}
            </div>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <input className={IN + " flex-1"} value={newItem} placeholder={t("持ち出し品を追加")} onChange={(e) => setNewItem(e.target.value)} />
          <button className={BTN2} onClick={() => { if (newItem.trim()) { setCustomItems([...customItems, newItem.trim()]); setNewItem(""); } }}><LucideGlyph name="plus" size={13} /> {t("追加")}</button>
        </div>
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("備蓄の目安")}</div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={LBL}>{t("家族の人数")}
            <input className={NUM} value={people} inputMode="numeric" onChange={(e) => setPeople(e.target.value)} />
          </label>
          <label className={LBL}>{t("備蓄の日数")}
            <input className={NUM} value={days} inputMode="numeric" onChange={(e) => setDays(e.target.value)} />
          </label>
        </div>
        <Row k={t("必要な飲料水")} v={waterL + " L（" + num(people) + t("人") + " × 3L × " + num(days) + t("日") + "）"} />
        <Row k={t("非常食の目安")} v={num(people) * 3 * num(days) + t("食分")} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("避難場所メモ")}
          <input className={IN} value={shelter} placeholder={t("例：近所の小学校の体育館")} onChange={(e) => setShelter(e.target.value)} />
        </label>
        <label className={LBL}>{t("第2の避難場所")}
          <input className={IN} value={shelter2} onChange={(e) => setShelter2(e.target.value)} />
        </label>
      </div>
      <label className={LBL}>{t("医療メモ")}
        <textarea className={IN + " min-h-16 w-full"} value={medical} placeholder={t("持病・かかりつけ・飲んでいる薬")} onChange={(e) => setMedical(e.target.value)} />
      </label>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("家族の緊急連絡先")}</div>
        {contacts.length === 0 ? EMPTY : contacts.map((c) => (
          <div key={c.id} className={ROW}>
            <span className="text-sm font-semibold">{c.name}</span>
            {c.relation && <span className="text-xs text-slate-500 dark:text-slate-400">（{c.relation}）</span>}
            {c.phone
              ? <a className="flex-1 font-mono text-sm text-sky-600 dark:text-sky-300 underline" href={`tel:${c.phone}`}>{c.phone}</a>
              : <span className="flex-1" />}
            <button className={BTN2} onClick={() => { setEditContact(c.id); setName(c.name); setRelation(c.relation); setPhone(c.phone); }}>{t("編集")}</button>
            <button className={BTN2} onClick={() => setContacts(contacts.filter((x) => x.id !== c.id))}><LucideGlyph name="x" size={13} /></button>
          </div>
        ))}
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          <label className={LBL}>{t("名前")}<input className={IN} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className={LBL}>{t("続柄")}<input className={IN} value={relation} onChange={(e) => setRelation(e.target.value)} /></label>
          <label className={LBL}>{t("電話番号")}<input className={IN} value={phone} inputMode="tel" onChange={(e) => setPhone(e.target.value)} /></label>
        </div>
        <div className="mt-2 flex gap-2">
          <button className={BTN} onClick={addContact}>{editContact ? t("更新する") : "＋ " + t("追加")}</button>
          {editContact && <button className={BTN2} onClick={() => setEditContact(null)}>{t("キャンセル")}</button>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <CopyBtn text={summary} label={t("防災メモをコピー")} />
        <button className={BTN2} onClick={() => saveTextFile("emergency.txt", summary)}>{t("ファイルに保存")}</button>
      </div>
    </div>
  );
}

/* ---------------- 19. 家庭の連絡メモ ---------------- */
type RNote = { id: string; author: string; text: string; done: boolean; at: string; cat?: string; prio?: boolean; due?: string; pin?: boolean };
const RN_CATS = ["連絡", "買い物", "お願い", "学校・行事", "その他"];
export function RoutinememoApp() {
  const [notes, setNotes] = useLocal<RNote[]>("webos.routinememo.notes.v1", []);
  const [author, setAuthor] = useLocal("webos.routinememo.author.v1", "");
  const [text, setText] = useState("");
  const [cat, setCat] = useState(RN_CATS[0]);
  const [prio, setPrio] = useState(false);
  const [due, setDue] = useState("");
  const [query, setQuery] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const authors = [...new Set(notes.map((n) => n.author).filter(Boolean))];
  const post = () => {
    if (!text.trim()) return;
    const now = new Date();
    const at = dstr(now) + " " + String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
    if (editId) {
      setNotes(notes.map((n) => n.id === editId ? { ...n, author: author.trim(), text: text.trim(), cat, prio, due } : n));
      setEditId(null);
    } else {
      setNotes([{ id: uid(), author: author.trim(), text: text.trim(), done: false, at, cat, prio, due }, ...notes]);
    }
    setText(""); setDue(""); setPrio(false);
  };
  const match = (n: RNote) => !query || n.text.includes(query) || n.author.includes(query);
  const sortNotes = (arr: RNote[]) => [...arr].sort((a, b) =>
    (Number(b.pin ?? false) - Number(a.pin ?? false)) || (Number(b.prio ?? false) - Number(a.prio ?? false)) || b.at.localeCompare(a.at));
  const open = sortNotes(notes.filter((n) => !n.done && match(n)));
  const doneNotes = sortNotes(notes.filter((n) => n.done && match(n)));
  const todayCount = notes.filter((n) => n.at.startsWith(todayStr())).length;
  const allText = notes.map((n) => `${n.done ? "✓" : "・"} ${n.text}（${n.author} ${n.at}）`).join("\n");
  const renderNote = (n: RNote) => {
    const overdue = n.due && !n.done && diffDays(n.due, todayStr()) < 0;
    return (
      <div key={n.id} className={CARD + " flex items-start gap-2"}>
        <input type="checkbox" className="mt-1" checked={n.done}
          onChange={() => setNotes(notes.map((x) => x.id === n.id ? { ...x, done: !x.done } : x))} />
        <div className="flex-1">
          <div className={"whitespace-pre-wrap text-sm " + (n.done ? "text-slate-500 dark:text-slate-400 line-through" : "")}>{n.text}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {n.author ? n.author + "・" : ""}{n.at}
            {n.cat ? " ・ " + t(n.cat) : ""}
            {n.prio ? " ・ " + t("優先") : ""}
            {n.due ? " ・ " + t("期限") + " " + n.due : ""}
            {overdue ? <span className="font-semibold text-red-600 dark:text-red-300"> {t("期限切れ")}</span> : null}
          </div>
        </div>
        <button className={BTN2 + " !px-2"} onClick={() => setNotes(notes.map((x) => x.id === n.id ? { ...x, pin: !x.pin } : x))}>{n.pin ? "📌" : "📍"}</button>
        <CopyBtn text={n.text} />
        <button className={BTN2} onClick={() => { setEditId(n.id); setText(n.text); setCat(n.cat ?? RN_CATS[0]); setPrio(!!n.prio); setDue(n.due ?? ""); }}>{t("編集")}</button>
        <button className={BTN2} onClick={() => setNotes(notes.filter((x) => x.id !== n.id))}><LucideGlyph name="x" size={13} /></button>
      </div>
    );
  };
  return (
    <div className={ROOT}>
      <Head icon="map-pin" title={t("家庭の連絡メモ")} sub={t("家族への伝言板")} acc="violet" />
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("未完了の伝言")} v={String(notes.filter((n) => !n.done).length)} acc="violet" />
        <Kpi k={t("今日の投稿")} v={String(todayCount)} acc="violet" />
        <Kpi k={t("全ての伝言")} v={String(notes.length)} acc="violet" />
      </div>
      <div className={CARD}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("名前")}
            <input className={IN + " w-44"} value={author} list="rn-authors" onChange={(e) => setAuthor(e.target.value)} />
          </label>
          <datalist id="rn-authors">{authors.map((a) => <option key={a} value={a} />)}</datalist>
          <label className={LBL}>{t("カテゴリ")}
            <select className={SEL} value={cat} onChange={(e) => setCat(e.target.value)}>
              {RN_CATS.map((c) => <option key={c} value={c}>{t(c)}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("期限")}
            <input className={IN} type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
          <label className="flex items-center gap-1 text-xs text-slate-700 dark:text-slate-300">
            <input type="checkbox" checked={prio} onChange={() => setPrio(!prio)} />{t("優先")}
          </label>
        </div>
        <textarea className={IN + " mt-2 min-h-16 w-full"} value={text} placeholder={t("家族への伝言を書く")}
          onChange={(e) => setText(e.target.value)} />
        <div className="mt-2 flex gap-2">
          <button className={BTN} onClick={post}>{editId ? t("更新する") : t("投稿する")}</button>
          {editId && <button className={BTN2} onClick={() => setEditId(null)}>{t("キャンセル")}</button>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={IN + " flex-1"} value={query} placeholder={t("伝言を検索")} onChange={(e) => setQuery(e.target.value)} />
        <button className={BTN2} onClick={() => saveTextFile("routinememo.txt", allText)}>{t("ファイルに保存")}</button>
      </div>
      <div className={SECT}>{t("未完了の伝言")}（{open.length}）</div>
      {open.length === 0 ? EMPTY : open.map(renderNote)}
      {doneNotes.length > 0 && (
        <>
          <div className={SECT}>{t("完了済み")}（{doneNotes.length}）</div>
          {doneNotes.map(renderNote)}
          <button className={BTN2} onClick={() => setNotes(notes.filter((n) => !n.done))}>{t("完了済みを消す")}</button>
        </>
      )}
    </div>
  );
}

/* ---------------- 20. ゴミ出しカレンダー ---------------- */
const WEEKDAYS = ["日曜日", "月曜日", "火曜日", "水曜日", "木曜日", "金曜日", "土曜日"];
type TrashType = { id: string; name: string; days: number[]; color?: string; memo?: string };
const TRASH_COLORS = ["#38bdf8", "#f472b6", "#a3e635", "#fbbf24", "#c084fc", "#94a3b8"];
export function TrashdayApp() {
  const [types, setTypes] = useLocal<TrashType[]>(
    "webos.trashday.types.v1", [
      { id: "seed-burn", name: "燃えるゴミ", days: [1, 4] },
      { id: "seed-plastic", name: "プラスチック", days: [3] },
      { id: "seed-can", name: "缶・びん", days: [5] },
    ]);
  const [outLog, setOutLog] = useLocal<Record<string, string[]>>("webos.newlife.trashday.out.v1", {});
  const [name, setName] = useState("");
  const [sel, setSel] = useState<number[]>([]);
  const [editId, setEditId] = useState<string | null>(null);
  const todayDow = new Date().getDay();
  const tomorrowDow = (todayDow + 1) % 7;
  const today = todayStr();
  const forDow = (dow: number) => types.filter((x) => x.days.includes(dow));
  const nextDate = (x: TrashType) => {
    if (!x.days.length) return null;
    for (let i = 0; i < 7; i++) {
      const d = addDays(today, i);
      if (x.days.includes(parseD(d).getDay())) return d;
    }
    return null;
  };
  const monthCount = (x: TrashType) => {
    let c = 0;
    const [y, mo] = today.split("-").map(Number);
    const last = new Date(y, mo, 0).getDate();
    for (let d = 1; d <= last; d++) if (x.days.includes(new Date(y, mo - 1, d).getDay())) c++;
    return c;
  };
  const toggleSel = (d: number) => setSel(sel.includes(d) ? sel.filter((x) => x !== d) : [...sel, d]);
  const toggleTypeDay = (id: string, d: number) =>
    setTypes(types.map((x) => x.id === id
      ? { ...x, days: x.days.includes(d) ? x.days.filter((y) => y !== d) : [...x.days, d].sort((a, b) => a - b) }
      : x));
  const add = () => {
    if (!name.trim() || sel.length === 0) return;
    if (editId) {
      setTypes(types.map((x) => x.id === editId ? { ...x, name: name.trim(), days: [...sel].sort((a, b) => a - b) } : x));
      setEditId(null);
    } else {
      setTypes([...types, { id: uid(), name: name.trim(), days: [...sel].sort((a, b) => a - b) }]);
    }
    setName(""); setSel([]);
  };
  const toggleOut = (id: string) => {
    const cur = outLog[today] ?? [];
    setOutLog({ ...outLog, [today]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
  };
  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const scheduleText = types.map((x) => `${x.name}: ${x.days.map((d) => t(WEEKDAYS[d])).join("・")}`).join("\n");
  const csv = toCsv([[t("ゴミの種類"), t("曜日")],
    ...types.map((x) => [x.name, x.days.map((d) => t(WEEKDAYS[d])).join("・")])]);
  const dayBtns = (selected: number[], onToggle: (d: number) => void) => (
    <div className="flex gap-1">
      {WEEKDAYS.map((w, d) => (
        <button key={w} className={(selected.includes(d) ? BTN : BTN2) + " !px-2"} onClick={() => onToggle(d)}>{t(w).slice(0, 1)}</button>
      ))}
    </div>
  );
  return (
    <div className={ROOT}>
      <Head icon="trash-2" title={t("ゴミ出しカレンダー")} sub={t("曜日ごとの収集スケジュール")} acc="emerald" />
      <div className="grid gap-2 sm:grid-cols-2">
        <div className={CARD}>
          <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("今日")}（{t(WEEKDAYS[todayDow])}）</div>
          {forDow(todayDow).length === 0
            ? <div className="text-sm text-slate-500 dark:text-slate-400">{t("ゴミ出しなし")}</div>
            : forDow(todayDow).map((x) => (
              <label key={x.id} className={ROW}>
                <input type="checkbox" checked={(outLog[today] ?? []).includes(x.id)} onChange={() => toggleOut(x.id)} />
                <span className={"text-lg font-semibold " + ((outLog[today] ?? []).includes(x.id) ? "text-slate-500 dark:text-slate-400 line-through" : "")}>{x.name}</span>
              </label>
            ))}
        </div>
        <div className={CARD}>
          <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("明日")}（{t(WEEKDAYS[tomorrowDow])}）</div>
          {forDow(tomorrowDow).length === 0
            ? <div className="text-sm text-slate-500 dark:text-slate-400">{t("ゴミ出しなし")}</div>
            : forDow(tomorrowDow).map((x) => <div key={x.id} className="text-lg font-semibold">{x.name} <span className="text-xs text-amber-600 dark:text-amber-300">{t("今夜出しておく")}</span></div>)}
        </div>
      </div>
      <div className={CARD}>
        <div className={SECT + " mb-2"}>{t("これから7日間")}</div>
        <div className="grid grid-cols-7 gap-1">
          {weekDates.map((d) => (
            <div key={d} className={"rounded-xl p-1.5 ring-1 " + (d === today ? "bg-sky-500/15 ring-sky-400/40" : "bg-white ring-slate-200 dark:bg-slate-900/50 dark:ring-slate-700")}>
              <div className="text-center text-[11px] text-slate-500 dark:text-slate-400">{Number(d.slice(8))}（{wdOf(d)}）</div>
              {forDow(parseD(d).getDay()).map((x) => (
                <div key={x.id} className="mt-1 truncate rounded px-1 py-0.5 text-[11px] font-semibold text-slate-900" style={{ background: x.color ?? "#38bdf8" }}>{x.name}</div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className={CARD}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL + " flex-1"}>{t("ゴミの種類")}<input className={IN} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <div className={LBL}>{t("曜日")}{dayBtns(sel, toggleSel)}</div>
          <button className={BTN} onClick={add}>{editId ? t("更新する") : "＋ " + t("追加")}</button>
          {editId && <button className={BTN2} onClick={() => { setEditId(null); setName(""); setSel([]); }}>{t("キャンセル")}</button>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <CopyBtn text={scheduleText} label={t("スケジュールをコピー")} />
        <button className={BTN2} onClick={() => saveTextFile("trashday.csv", csv, "text/csv")}>{t("CSVで保存")}</button>
      </div>
      {types.length === 0 ? EMPTY : types.map((x) => {
        const nx = nextDate(x);
        return (
          <div key={x.id} className={CARD}>
            <div className="mb-2 flex items-center gap-2">
              <span className="h-3 w-3 rounded-full" style={{ background: x.color ?? "#38bdf8" }} />
              <span className="flex-1 text-sm font-semibold">{x.name}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">{x.days.map((d) => t(WEEKDAYS[d])).join("・")}</span>
              <button className={BTN2} onClick={() => { setEditId(x.id); setName(x.name); setSel(x.days); }}>{t("編集")}</button>
              <button className={BTN2} onClick={() => setTypes(types.filter((y) => y.id !== x.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{t("次回")}：{nx ? nx + "（" + wdOf(nx) + "）" : "—"}</span>
              <span>{t("今月の収集")}：{monthCount(x)}{t("回")}</span>
              {TRASH_COLORS.map((c) => (
                <button key={c} className="h-4 w-4 rounded-full ring-1 ring-white/30" style={{ background: c }}
                  onClick={() => setTypes(types.map((y) => y.id === x.id ? { ...y, color: c } : y))} />
              ))}
            </div>
            <input className={IN + " mb-2 w-full !py-1 text-xs"} value={x.memo ?? ""} placeholder={t("収集場所などのメモ")}
              onChange={(e) => setTypes(types.map((y) => y.id === x.id ? { ...y, memo: e.target.value } : y))} />
            {dayBtns(x.days, (d) => toggleTypeDay(x.id, d))}
          </div>
        );
      })}
    </div>
  );
}
