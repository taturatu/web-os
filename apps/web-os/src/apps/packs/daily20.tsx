import { useMemo, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily20";
import { I18nText } from "../../components/I18nText";

/* ---------- daily20 共通部品（daily19 と同型） ---------- */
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
const fmtN = (n: number, d = 0) => n.toLocaleString("ja-JP", { minimumFractionDigits: 0, maximumFractionDigits: d });
const fmtYen = (n: number) => `¥${fmtN(Math.round(n))}`;
const addDays = (dateStr: string, days: number) => { const d = new Date(`${dateStr}T00:00:00`); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const daysUntil = (dateStr: string) => { const a = new Date(`${todayStr()}T00:00:00`).getTime(); const b = new Date(`${dateStr}T00:00:00`).getTime(); return Math.round((b - a) / 86400000); };
const daysSince = (dateStr: string) => -daysUntil(dateStr);

/* ---------------- 図書館貸出メモ ---------------- */
interface LoanItem { id: number; title: string; author: string; library: string; loanDate: string; dueDate: string; returnedDate: string }

export function LibraryloanApp() {
  const [items, setItems] = useLocal<LoanItem[]>("webos.libraryloan.items.v1", []);
  const [form, setForm] = useState({ title: "", author: "", library: "", loanDate: todayStr(), loanDays: "14" });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("active");
  const active = items.filter((x) => !x.returnedDate);
  const overdue = active.filter((x) => daysUntil(x.dueDate) < 0);
  const dueSoon = active.filter((x) => { const d = daysUntil(x.dueDate); return d >= 0 && d <= 7; });
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...items]
      .sort((a, b) => (a.returnedDate ? 1 : 0) - (b.returnedDate ? 1 : 0) || a.dueDate.localeCompare(b.dueDate) || b.id - a.id)
      .filter((x) => (filter === "all" || (filter === "active" ? !x.returnedDate : !!x.returnedDate)) && (!q || x.title.toLowerCase().includes(q) || x.author.toLowerCase().includes(q) || x.library.toLowerCase().includes(q)));
  }, [items, query, filter]);
  const summary = useMemo(() => [
    t("図書館貸出メモ"),
    `${t("貸出中")}：${fmtN(active.length)} ${t("冊")}`,
    `${t("延滞")}：${fmtN(overdue.length)} ${t("冊")}`,
    `${t("期限が近い（7日以内）")}：${fmtN(dueSoon.length)} ${t("冊")}`,
    `${t("累計貸出")}：${fmtN(items.length)} ${t("冊")}`,
    ...active.map((x) => `・${x.title}（${x.author || "—"}）：${t("返却期限")} ${x.dueDate}`),
  ].join("\n"), [items, active, overdue, dueSoon]);
  const addItem = () => {
    const title = form.title.trim();
    if (!title || !form.loanDate) return;
    const days = Math.max(1, parseInt(form.loanDays) || 14);
    setItems((p) => [...p, { id: Date.now(), title, author: form.author.trim(), library: form.library.trim(), loanDate: form.loanDate, dueDate: addDays(form.loanDate, days), returnedDate: "" }]);
    setForm((f) => ({ ...f, title: "", author: "" }));
  };
  const loadSample = () => {
    const now = Date.now();
    setItems([
      { id: now + 1, title: t("星の王子さま"), author: t("サン＝テグジュペリ"), library: t("市立図書館"), loanDate: addDays(todayStr(), -10), dueDate: addDays(todayStr(), 4), returnedDate: "" },
      { id: now + 2, title: t("日本の歴史 第1巻"), author: t("山田 太郎"), library: t("市立図書館"), loanDate: addDays(todayStr(), -20), dueDate: addDays(todayStr(), -6), returnedDate: "" },
      { id: now + 3, title: t("料理の基本"), author: t("佐藤 花"), library: t("県立図書館"), loanDate: addDays(todayStr(), -30), dueDate: addDays(todayStr(), -16), returnedDate: addDays(todayStr(), -18) },
    ]);
  };
  return (
    <div className={ROOT}>
      <Head icon="book-open" title={t("図書館貸出メモ")} sub={t("借りた本の返却期限と延滞を管理")} acc="sky" />
      <p className="text-xs text-slate-400">{t("図書館で借りた本を貸出日と貸出日数つきで記録すると、返却期限が自動で計算されます。期限が近い本や延滞している本は警告表示されます。記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={t("貸出中")} v={`${fmtN(active.length)} ${t("冊")}`} acc="sky" />
        <Kpi k={t("期限が近い（7日以内）")} v={`${fmtN(dueSoon.length)} ${t("冊")}`} acc="sky" />
        <Kpi k={t("延滞")} v={`${fmtN(overdue.length)} ${t("冊")}`} acc="sky" />
        <Kpi k={t("累計貸出")} v={`${fmtN(items.length)} ${t("冊")}`} acc="sky" />
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("借りた本を記録")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={`${LBL} min-w-48 flex-1`}>{t("タイトル")}<input className={IN} value={form.title} placeholder={t("例：星の王子さま")} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} /></label>
          <label className={LBL}>{t("著者")}<input className={IN} value={form.author} placeholder={t("例：サン＝テグジュペリ")} onChange={(e) => setForm((f) => ({ ...f, author: e.target.value }))} /></label>
          <label className={LBL}>{t("図書館")}<input className={IN} value={form.library} placeholder={t("例：市立図書館")} onChange={(e) => setForm((f) => ({ ...f, library: e.target.value }))} /></label>
        </div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("貸出日")}<input className={IN} type="date" value={form.loanDate} onChange={(e) => setForm((f) => ({ ...f, loanDate: e.target.value }))} /></label>
          <label className={LBL}>{t("貸出日数")}<input className={`${IN} w-24`} type="number" min={1} value={form.loanDays} onChange={(e) => setForm((f) => ({ ...f, loanDays: e.target.value }))} /></label>
          <span className="text-xs text-slate-400">{t("返却期限")}：{form.loanDate ? addDays(form.loanDate, Math.max(1, parseInt(form.loanDays) || 14)) : "—"}</span>
          <button className={BTN} onClick={addItem}>{t("記録する")}</button>
          {items.length === 0 && <button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>}
          {items.length > 0 && <CopyBtn text={summary} label={t("集計をテキストでコピー")} />}
        </div>
      </div>
      {items.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-end gap-2">
            <div className={SECT}>{t("貸出一覧")}（{visible.length} {t("件")}）</div>
            <span className="flex-1" />
            <label className={LBL}>{t("表示")}
              <select className={`${IN} w-auto`} value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="active">{t("貸出中のみ")}</option>
                <option value="returned">{t("返却済みのみ")}</option>
                <option value="all">{t("すべて")}</option>
              </select>
            </label>
            <label className={LBL}>{t("検索")}<input className={IN} value={query} placeholder={t("タイトル・著者・図書館")} onChange={(e) => setQuery(e.target.value)} /></label>
          </div>
          {visible.slice(0, 100).map((x) => {
            const d = daysUntil(x.dueDate);
            const isOver = !x.returnedDate && d < 0;
            const isSoon = !x.returnedDate && d >= 0 && d <= 7;
            return (
              <div key={x.id} className={`flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 ring-1 ${isOver ? "bg-rose-500/10 ring-rose-400/50" : "bg-slate-800/60 ring-slate-700"}`}>
                <span className="text-sm font-semibold">{x.title}</span>
                {x.author && <span className="text-xs text-slate-400">{x.author}</span>}
                {x.library && <span className="text-xs text-slate-400">{x.library}</span>}
                <span className="text-xs text-slate-400">{t("貸出日")}：{x.loanDate}</span>
                {x.returnedDate ? (
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-300 ring-1 ring-emerald-400/40">{t("返却済み")}（{x.returnedDate}）</span>
                ) : (
                  <span className={`text-xs ${isOver ? "font-semibold text-rose-300" : isSoon ? "font-semibold text-amber-300" : "text-slate-400"}`}>{t("返却期限")}：{x.dueDate}{isOver ? `（${fmtN(-d)} ${t("日延滞")}）` : `（${t("あと")} ${fmtN(d)} ${t("日")}）`}</span>
                )}
                <span className="flex-1" />
                {!x.returnedDate && <button className={BTN2} onClick={() => setItems((p) => p.map((y) => (y.id === x.id ? { ...y, returnedDate: todayStr() } : y)))}>{t("返却した")}</button>}
                {x.returnedDate && <button className={BTN2} onClick={() => setItems((p) => p.map((y) => (y.id === x.id ? { ...y, returnedDate: "" } : y)))}>{t("貸出中に戻す")}</button>}
                <button className="text-rose-400" aria-label={t("削除")} onClick={() => setItems((p) => p.filter((y) => y.id !== x.id))}><LucideGlyph name="x" size={13} /></button>
              </div>
            );
          })}
          {visible.length === 0 && <p className="text-sm text-slate-400">{t("一致する記録がありません")}</p>}
        </div>
      )}
      {items.length === 0 && <p className="text-sm text-slate-400">{t("まだ何も記録されていません。借りた本を記録するか、サンプルを読み込んでください。")}</p>}
    </div>
  );
}

/* ---------------- 手紙・荷物の追跡メモ ---------------- */
const CARRIERS = ["日本郵便", "ヤマト運輸", "佐川急便", "Amazon", "その他"];
const STATUSES = ["発送済", "輸送中", "配達完了", "受取済"];
interface ParcelItem { id: number; carrier: string; trackingNo: string; itemName: string; status: string; shipDate: string; etaDate: string }

export function ParceltrackApp() {
  const [items, setItems] = useLocal<ParcelItem[]>("webos.parceltrack.items.v1", []);
  const [form, setForm] = useState({ carrier: CARRIERS[0], trackingNo: "", itemName: "", status: STATUSES[0], shipDate: todayStr(), etaDate: "" });
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const done = (x: ParcelItem) => x.status === "配達完了" || x.status === "受取済";
  const pending = items.filter((x) => !done(x));
  const inTransit = items.filter((x) => x.status === "輸送中");
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...items]
      .sort((a, b) => b.shipDate.localeCompare(a.shipDate) || b.id - a.id)
      .filter((x) => (!statusFilter || x.status === statusFilter) && (!q || x.itemName.toLowerCase().includes(q) || x.trackingNo.toLowerCase().includes(q) || x.carrier.includes(q)));
  }, [items, query, statusFilter]);
  const summary = useMemo(() => [
    t("手紙・荷物の追跡メモ"),
    `${t("未完了")}：${fmtN(pending.length)} ${t("件")}`,
    `${t("輸送中")}：${fmtN(inTransit.length)} ${t("件")}`,
    `${t("完了")}：${fmtN(items.length - pending.length)} ${t("件")}`,
    `${t("全件数")}：${fmtN(items.length)} ${t("件")}`,
    ...pending.map((x) => `・${x.itemName || x.trackingNo}（${t(x.carrier)}・${t(x.status)}）：${t("発送日")} ${x.shipDate}／${fmtN(Math.max(0, daysSince(x.shipDate)))} ${t("日経過")}`),
  ].join("\n"), [items, pending, inTransit]);
  const addItem = () => {
    const itemName = form.itemName.trim();
    const trackingNo = form.trackingNo.trim();
    if (!itemName && !trackingNo) return;
    setItems((p) => [...p, { id: Date.now(), carrier: form.carrier, trackingNo, itemName, status: form.status, shipDate: form.shipDate || todayStr(), etaDate: form.etaDate }]);
    setForm((f) => ({ ...f, trackingNo: "", itemName: "", etaDate: "" }));
  };
  const loadSample = () => {
    const now = Date.now();
    setItems([
      { id: now + 1, carrier: "ヤマト運輸", trackingNo: "1234-5678-9012", itemName: t("本の通販"), status: "輸送中", shipDate: addDays(todayStr(), -2), etaDate: addDays(todayStr(), 1) },
      { id: now + 2, carrier: "日本郵便", trackingNo: "9876-5432-1098", itemName: t("実家への小包"), status: "発送済", shipDate: addDays(todayStr(), -1), etaDate: addDays(todayStr(), 2) },
      { id: now + 3, carrier: "佐川急便", trackingNo: "5555-1111-2222", itemName: t("日用品のまとめ買い"), status: "受取済", shipDate: addDays(todayStr(), -6), etaDate: addDays(todayStr(), -4) },
    ]);
  };
  return (
    <div className={ROOT}>
      <Head icon="🚚" title={t("手紙・荷物の追跡メモ")} sub={t("追跡番号と配送状況をまとめて管理")} acc="emerald" />
      <p className="text-xs text-slate-400">{t("送った・受け取る手紙や荷物を、配送業者・追跡番号・ステータスつきで記録します。未完了の荷物は発送日からの経過日数が表示されます。記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={t("未完了")} v={`${fmtN(pending.length)} ${t("件")}`} acc="emerald" />
        <Kpi k={t("輸送中")} v={`${fmtN(inTransit.length)} ${t("件")}`} acc="emerald" />
        <Kpi k={t("完了")} v={`${fmtN(items.length - pending.length)} ${t("件")}`} acc="emerald" />
        <Kpi k={t("全件数")} v={`${fmtN(items.length)} ${t("件")}`} acc="emerald" />
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("荷物を登録")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("配送業者")}
            <select className={`${IN} w-auto`} value={form.carrier} onChange={(e) => setForm((f) => ({ ...f, carrier: e.target.value }))}>
              {CARRIERS.map((x) => <option key={x} value={x}>{t(x)}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("追跡番号")}<input className={IN} value={form.trackingNo} placeholder={t("例：1234-5678-9012")} onChange={(e) => setForm((f) => ({ ...f, trackingNo: e.target.value }))} /></label>
          <label className={`${LBL} min-w-40 flex-1`}>{t("品名")}<input className={IN} value={form.itemName} placeholder={t("例：本の通販")} onChange={(e) => setForm((f) => ({ ...f, itemName: e.target.value }))} /></label>
          <label className={LBL}>{t("ステータス")}
            <select className={`${IN} w-auto`} value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
              {STATUSES.map((x) => <option key={x} value={x}>{t(x)}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("発送日")}<input className={IN} type="date" value={form.shipDate} onChange={(e) => setForm((f) => ({ ...f, shipDate: e.target.value }))} /></label>
          <label className={LBL}>{t("到着予定日")}<input className={IN} type="date" value={form.etaDate} onChange={(e) => setForm((f) => ({ ...f, etaDate: e.target.value }))} /></label>
          <button className={BTN} onClick={addItem}>{t("登録する")}</button>
          {items.length === 0 && <button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>}
          {items.length > 0 && <CopyBtn text={summary} label={t("集計をテキストでコピー")} />}
        </div>
      </div>
      {items.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-end gap-2">
            <div className={SECT}>{t("荷物一覧")}（{visible.length} {t("件")}）</div>
            <span className="flex-1" />
            <label className={LBL}>{t("ステータスで絞り込む")}
              <select className={`${IN} w-auto`} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="">{t("すべてのステータス")}</option>
                {STATUSES.map((x) => <option key={x} value={x}>{t(x)}</option>)}
              </select>
            </label>
            <label className={LBL}>{t("検索")}<input className={IN} value={query} placeholder={t("品名・追跡番号・業者")} onChange={(e) => setQuery(e.target.value)} /></label>
          </div>
          {visible.slice(0, 100).map((x) => (
            <div key={x.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
              <span className="text-sm font-semibold">{x.itemName || "—"}</span>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-300 ring-1 ring-emerald-400/40">{t(x.status)}</span>
              <span className="text-xs text-slate-400">{t(x.carrier)}</span>
              {x.trackingNo && <span className="font-mono text-xs text-slate-400">{x.trackingNo}</span>}
              <span className="text-xs text-slate-400">{t("発送日")}：{x.shipDate}</span>
              {!done(x) && <span className="text-xs text-slate-400">{fmtN(Math.max(0, daysSince(x.shipDate)))} {t("日経過")}</span>}
              {x.etaDate && <span className="text-xs text-slate-400">{t("到着予定日")}：{x.etaDate}</span>}
              <span className="flex-1" />
              <label className={LBL}>{t("ステータス")}
                <select className={`${IN} w-auto py-1`} value={x.status} onChange={(e) => setItems((p) => p.map((y) => (y.id === x.id ? { ...y, status: e.target.value } : y)))}>
                  {STATUSES.map((s) => <option key={s} value={s}>{t(s)}</option>)}
                </select>
              </label>
              <button className="text-rose-400" aria-label={t("削除")} onClick={() => setItems((p) => p.filter((y) => y.id !== x.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
          {visible.length === 0 && <p className="text-sm text-slate-400">{t("一致する荷物がありません")}</p>}
        </div>
      )}
      {items.length === 0 && <p className="text-sm text-slate-400">{t("まだ何も登録されていません。荷物を登録するか、サンプルを読み込んでください。")}</p>}
    </div>
  );
}

/* ---------------- 積立投資の取り崩し計算 ---------------- */
interface DrawSettings { initial: string; annualReturn: string; monthlyWithdraw: string; inflation: string }
interface YearRow { year: number; start: number; interest: number; withdraw: number; end: number }
function simulate(s: DrawSettings, returnPct: number): { rows: YearRow[]; depletedYear: number | null } {
  const initial = Math.max(0, parseFloat(s.initial) || 0);
  const monthly = Math.max(0, parseFloat(s.monthlyWithdraw) || 0);
  const inflation = (parseFloat(s.inflation) || 0) / 100;
  const rows: YearRow[] = [];
  let bal = initial;
  let depletedYear: number | null = null;
  for (let y = 1; y <= 50; y++) {
    const start = bal;
    const interest = start * (returnPct / 100);
    const withdraw = Math.min(start + interest, monthly * 12 * Math.pow(1 + inflation, y - 1));
    const end = start + interest - withdraw;
    rows.push({ year: y, start, interest, withdraw, end });
    bal = end;
    if (end <= 0) { depletedYear = y; break; }
  }
  return { rows, depletedYear };
}

export function DrawdownApp() {
  const [settings, setSettings] = useLocal<DrawSettings>("webos.drawdown.settings.v1", { initial: "30000000", annualReturn: "4", monthlyWithdraw: "150000", inflation: "1" });
  const set = (patch: Partial<DrawSettings>) => setSettings((p) => ({ ...p, ...patch }));
  const baseReturn = parseFloat(settings.annualReturn) || 0;
  const main = useMemo(() => simulate(settings, baseReturn), [settings, baseReturn]);
  const scenarios = useMemo(() => [-2, 0, 2].map((d) => {
    const r = baseReturn + d;
    const sim = simulate(settings, r);
    const y20 = sim.rows.find((row) => row.year === 20);
    return { d, r, depletedYear: sim.depletedYear, years: sim.rows.length, end20: y20 ? y20.end : 0 };
  }), [settings, baseReturn]);
  const valid = (parseFloat(settings.initial) || 0) > 0 && (parseFloat(settings.monthlyWithdraw) || 0) > 0;
  const csv = useMemo(() => [
    [t("年"), t("開始残高"), t("利息"), t("取り崩し"), t("終了残高")].join(","),
    ...main.rows.map((r) => [r.year, Math.round(r.start), Math.round(r.interest), Math.round(r.withdraw), Math.round(r.end)].join(",")),
  ].join("\n"), [main]);
  return (
    <div className={ROOT}>
      <Head icon="📉" title={t("積立投資の取り崩し計算")} sub={t("資産が何年持つかを年次表で試算")} acc="amber" />
      <p className="text-xs text-slate-400">{t("初期資産・想定利回り・毎月の取り崩し額・物価上昇率を入力すると、年ごとの残高の推移と資産が枯渇する年が計算されます。取り崩し額は物価上昇率に合わせて毎年増えます。入力条件はこの端末に保存されます。")}</p>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("条件")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("初期資産（円）")}<input className={IN} type="number" min={0} value={settings.initial} onChange={(e) => set({ initial: e.target.value })} /></label>
          <label className={LBL}>{t("想定利回り（年率%）")}<input className={`${IN} w-28`} type="number" step="0.1" value={settings.annualReturn} onChange={(e) => set({ annualReturn: e.target.value })} /></label>
          <label className={LBL}>{t("毎月の取り崩し額（円）")}<input className={IN} type="number" min={0} value={settings.monthlyWithdraw} onChange={(e) => set({ monthlyWithdraw: e.target.value })} /></label>
          <label className={LBL}>{t("物価上昇率（年率%）")}<input className={`${IN} w-28`} type="number" step="0.1" value={settings.inflation} onChange={(e) => set({ inflation: e.target.value })} /></label>
          {valid && <CopyBtn text={csv} label={t("年次表をCSVでコピー")} />}
        </div>
      </div>
      {!valid && <p className="text-sm text-slate-400">{t("初期資産と毎月の取り崩し額を入力すると、年次表が表示されます。")}</p>}
      {valid && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi k={t("枯渇する年")} v={main.depletedYear !== null ? `${fmtN(main.depletedYear)} ${t("年目")}` : t("50年以上持つ")} acc="amber" />
            <Kpi k={t("10年後の残高")} v={fmtYen(main.rows.find((r) => r.year === 10)?.end ?? main.rows[main.rows.length - 1]?.end ?? 0)} acc="amber" />
            <Kpi k={t("20年後の残高")} v={fmtYen(main.rows.find((r) => r.year === 20)?.end ?? 0)} acc="amber" />
            <Kpi k={t("初年の取り崩し総額")} v={fmtYen(main.rows[0]?.withdraw ?? 0)} acc="amber" />
          </div>
          <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
            <div className={SECT}>{t("利回りシナリオ比較")}</div>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {scenarios.map((sc) => (
                <div key={sc.d} className={`rounded-xl p-3 ring-1 ${sc.d === 0 ? "bg-amber-500/10 ring-amber-400/50" : "bg-slate-900/60 ring-slate-700"}`}>
                  <div className="text-xs text-slate-400">{t("利回り")} {fmtN(sc.r, 1)}%{sc.d === 0 ? `（${t("基準")}）` : `（${sc.d > 0 ? "+" : ""}${sc.d}%）`}</div>
                  <div className="mt-1 text-sm font-semibold">{sc.depletedYear !== null ? `${fmtN(sc.depletedYear)} ${t("年目に枯渇")}` : t("50年以上持つ")}</div>
                  <div className="text-xs text-slate-400">{t("20年後の残高")}：{fmtYen(sc.end20)}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
            <div className={SECT}>{t("年次残高表")}</div>
            <table className="mt-2 w-full min-w-[560px] text-right font-mono text-xs">
              <thead>
                <tr className="text-slate-400">
                  <th className="py-1 pr-2 text-left font-medium">{t("年")}</th>
                  <th className="py-1 pr-2 font-medium">{t("開始残高")}</th>
                  <th className="py-1 pr-2 font-medium">{t("利息")}</th>
                  <th className="py-1 pr-2 font-medium">{t("取り崩し")}</th>
                  <th className="py-1 font-medium">{t("終了残高")}</th>
                </tr>
              </thead>
              <tbody>
                {main.rows.map((r) => (
                  <tr key={r.year} className={`border-t border-slate-700/60 ${r.end <= 0 ? "text-rose-300" : ""}`}>
                    <td className="py-1 pr-2 text-left">{r.year}</td>
                    <td className="py-1 pr-2">{fmtYen(r.start)}</td>
                    <td className="py-1 pr-2">{fmtYen(r.interest)}</td>
                    <td className="py-1 pr-2">{fmtYen(r.withdraw)}</td>
                    <td className="py-1">{fmtYen(r.end)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {main.depletedYear !== null && <p className="mt-2 text-xs text-rose-300">{fmtN(main.depletedYear)} {t("年目に資産が枯渇します。取り崩し額を減らすか、利回りの前提を見直してください。")}</p>}
          </div>
        </>
      )}
    </div>
  );
}
