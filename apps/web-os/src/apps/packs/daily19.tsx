import { useMemo, useState } from "react";
import { LucideGlyph, NamedIcon, StarRating } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily19";
import { I18nText } from "../../components/I18nText";

/* ---------- daily19 共通部品（daily16 と同型） ---------- */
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
const addDays = (dateStr: string, days: number) => { const d = new Date(`${dateStr}T00:00:00`); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const daysUntil = (dateStr: string) => { const a = new Date(`${todayStr()}T00:00:00`).getTime(); const b = new Date(`${dateStr}T00:00:00`).getTime(); return Math.round((b - a) / 86400000); };

/* ---------------- 靴のお手入れ記録 ---------------- */
const SHOE_TYPES = ["革靴", "スニーカー", "ブーツ", "サンダル", "パンプス", "ランニングシューズ", "その他"];
const CARE_KINDS = ["磨き", "防水スプレー", "クリーム", "洗浄", "修理", "その他"];
interface Shoe { id: number; name: string; type: string; color: string; intervalDays: number }
interface CareRecord { id: number; shoeId: number; date: string; kind: string; memo: string }

export function ShoecareApp() {
  const [shoes, setShoes] = useLocal<Shoe[]>("webos.shoecare.shoes.v1", []);
  const [records, setRecords] = useLocal<CareRecord[]>("webos.shoecare.records.v1", []);
  const [shoeForm, setShoeForm] = useState({ name: "", type: SHOE_TYPES[0], color: "", intervalDays: "30" });
  const [careForm, setCareForm] = useState({ shoeId: "", date: todayStr(), kind: CARE_KINDS[0], memo: "" });
  const [query, setQuery] = useState("");
  const lastCare = (shoeId: number) => records.filter((r) => r.shoeId === shoeId).map((r) => r.date).sort().slice(-1)[0] ?? null;
  const careCount = (shoeId: number) => records.filter((r) => r.shoeId === shoeId).length;
  const nextDue = (s: Shoe) => { const last = lastCare(s.id); return last ? addDays(last, s.intervalDays) : null; };
  const overdueShoes = shoes.filter((s) => { const nd = nextDue(s); return nd !== null && daysUntil(nd) < 0; });
  const neverCared = shoes.filter((s) => lastCare(s.id) === null);
  const sortedRecords = useMemo(() => [...records].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id), [records]);
  const visibleRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sortedRecords;
    return sortedRecords.filter((r) => {
      const shoe = shoes.find((s) => s.id === r.shoeId);
      return (shoe?.name ?? "").toLowerCase().includes(q) || r.kind.includes(q) || r.memo.toLowerCase().includes(q);
    });
  }, [sortedRecords, query, shoes]);
  const summary = useMemo(() => [
    t("靴のお手入れ記録"),
    `${t("登録した靴")}：${shoes.length} ${t("足")}`,
    `${t("お手入れ合計")}：${fmtN(records.length)} ${t("回")}`,
    `${t("目安を過ぎた靴")}：${overdueShoes.length} ${t("足")}`,
    ...shoes.map((s) => {
      const last = lastCare(s.id); const nd = nextDue(s);
      return `${s.name}（${t(s.type)}・${s.color || "—"}）：${t("最終お手入れ")} ${last ?? t("まだ記録なし")}／${t("次回目安")} ${nd ?? "—"}／${fmtN(careCount(s.id))} ${t("回")}`;
    }),
  ].join("\n"), [shoes, records, overdueShoes]);
  const addShoe = () => {
    const name = shoeForm.name.trim();
    if (!name) return;
    const ns: Shoe = { id: Date.now(), name, type: shoeForm.type, color: shoeForm.color.trim(), intervalDays: Math.max(1, parseInt(shoeForm.intervalDays) || 30) };
    setShoes((p) => [...p, ns]);
    setShoeForm({ name: "", type: SHOE_TYPES[0], color: "", intervalDays: "30" });
    setCareForm((f) => ({ ...f, shoeId: String(ns.id) }));
  };
  const addCare = () => {
    const shoeId = Number(careForm.shoeId) || shoes[0]?.id;
    if (!shoeId || !careForm.date) return;
    setRecords((p) => [...p, { id: Date.now(), shoeId, date: careForm.date, kind: careForm.kind, memo: careForm.memo.trim() }]);
    setCareForm((f) => ({ ...f, memo: "" }));
  };
  const loadSample = () => {
    const now = Date.now();
    const ss: Shoe[] = [
      { id: now + 1, name: t("黒の革靴"), type: "革靴", color: t("黒"), intervalDays: 14 },
      { id: now + 2, name: t("白スニーカー"), type: "スニーカー", color: t("白"), intervalDays: 30 },
      { id: now + 3, name: t("茶色のブーツ"), type: "ブーツ", color: t("茶"), intervalDays: 45 },
    ];
    const rr: CareRecord[] = [
      { id: now + 11, shoeId: ss[0].id, date: addDays(todayStr(), -20), kind: "磨き", memo: t("クリームで磨いた") },
      { id: now + 12, shoeId: ss[0].id, date: addDays(todayStr(), -40), kind: "防水スプレー", memo: "" },
      { id: now + 13, shoeId: ss[1].id, date: addDays(todayStr(), -5), kind: "洗浄", memo: t("手洗いした") },
    ];
    setShoes(ss); setRecords(rr);
    setCareForm((f) => ({ ...f, shoeId: String(ss[0].id) }));
  };
  return (
    <div className={ROOT}>
      <Head icon="👞" title={t("靴のお手入れ記録")} sub={t("靴ごとの最終お手入れ日と次回目安を管理")} acc="amber" />
      <p className="text-xs text-slate-400">{t("靴を登録してお手入れの記録を残すと、靴ごとの最終お手入れ日と次回目安日が分かります。目安を過ぎた靴は警告表示されます。記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={t("登録した靴")} v={`${fmtN(shoes.length)} ${t("足")}`} acc="amber" />
        <Kpi k={t("お手入れ合計")} v={`${fmtN(records.length)} ${t("回")}`} acc="amber" />
        <Kpi k={t("目安を過ぎた靴")} v={`${fmtN(overdueShoes.length)} ${t("足")}`} acc="amber" />
        <Kpi k={t("未実施の靴")} v={`${fmtN(neverCared.length)} ${t("足")}`} acc="amber" />
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("靴を登録")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("靴の名前")}<input className={IN} value={shoeForm.name} placeholder={t("例：黒の革靴")} onChange={(e) => setShoeForm((f) => ({ ...f, name: e.target.value }))} /></label>
          <label className={LBL}>{t("種類")}
            <select className={`${IN} w-auto`} value={shoeForm.type} onChange={(e) => setShoeForm((f) => ({ ...f, type: e.target.value }))}>
              {SHOE_TYPES.map((x) => <option key={x} value={x}>{t(x)}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("色")}<input className={`${IN} w-24`} value={shoeForm.color} placeholder={t("例：黒")} onChange={(e) => setShoeForm((f) => ({ ...f, color: e.target.value }))} /></label>
          <label className={LBL}>{t("お手入れ間隔（日）")}<input className={`${IN} w-24`} type="number" min={1} value={shoeForm.intervalDays} onChange={(e) => setShoeForm((f) => ({ ...f, intervalDays: e.target.value }))} /></label>
          <button className={BTN} onClick={addShoe}>{t("登録する")}</button>
          {shoes.length === 0 && <button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>}
          {shoes.length > 0 && <CopyBtn text={summary} label={t("集計をテキストでコピー")} />}
        </div>
      </div>
      {shoes.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className={SECT}>{t("靴の一覧")}</div>
          {shoes.map((s) => {
            const last = lastCare(s.id); const nd = nextDue(s);
            const over = nd !== null && daysUntil(nd) < 0;
            return (
              <div key={s.id} className={`flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 ring-1 ${over ? "bg-rose-500/10 ring-rose-400/50" : "bg-slate-800/60 ring-slate-700"}`}>
                <span className="text-sm font-semibold">{s.name}</span>
                <span className="text-xs text-slate-400">{t(s.type)}{s.color ? `・${s.color}` : ""}</span>
                <span className="text-xs text-slate-400">{t("最終お手入れ")}：{last ?? t("まだ記録なし")}</span>
                <span className={`text-xs ${over ? "font-semibold text-rose-300" : "text-slate-400"}`}>{t("次回目安")}：{nd ?? "—"}{over ? `（${fmtN(-daysUntil(nd))} ${t("日超過")}）` : nd ? `（${t("あと")} ${fmtN(daysUntil(nd))} ${t("日")}）` : ""}</span>
                <span className="text-xs text-slate-400">{fmtN(careCount(s.id))} {t("回")}</span>
                <span className="flex-1" />
                <label className={LBL}>{t("間隔（日）")}<input className={`${IN} w-20 py-1`} type="number" min={1} value={s.intervalDays} onChange={(e) => setShoes((p) => p.map((x) => (x.id === s.id ? { ...x, intervalDays: Math.max(1, parseInt(e.target.value) || 1) } : x)))} /></label>
                <button className="text-rose-400" aria-label={t("削除")} onClick={() => { setShoes((p) => p.filter((x) => x.id !== s.id)); setRecords((p) => p.filter((r) => r.shoeId !== s.id)); }}><LucideGlyph name="x" size={13} /></button>
              </div>
            );
          })}
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("お手入れを記録")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("靴")}
            <select className={`${IN} w-auto`} value={careForm.shoeId || String(shoes[0]?.id ?? "")} onChange={(e) => setCareForm((f) => ({ ...f, shoeId: e.target.value }))}>
              {shoes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("日付")}<input className={IN} type="date" value={careForm.date} onChange={(e) => setCareForm((f) => ({ ...f, date: e.target.value }))} /></label>
          <label className={LBL}>{t("お手入れの種類")}
            <select className={`${IN} w-auto`} value={careForm.kind} onChange={(e) => setCareForm((f) => ({ ...f, kind: e.target.value }))}>
              {CARE_KINDS.map((x) => <option key={x} value={x}>{t(x)}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("メモ")}<input className={IN} value={careForm.memo} placeholder={t("使ったクリームなど")} onChange={(e) => setCareForm((f) => ({ ...f, memo: e.target.value }))} /></label>
          <button className={BTN} onClick={addCare} disabled={shoes.length === 0}>{t("記録する")}</button>
        </div>
      </div>
      {records.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-end gap-2">
            <div className={SECT}>{t("お手入れ履歴")}（{visibleRecords.length} {t("件")}）</div>
            <span className="flex-1" />
            <label className={LBL}>{t("検索")}<input className={IN} value={query} placeholder={t("靴の名前・種類・メモ")} onChange={(e) => setQuery(e.target.value)} /></label>
          </div>
          {visibleRecords.slice(0, 100).map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-1.5 ring-1 ring-slate-700">
              <span className="text-xs text-slate-400">{r.date}</span>
              <span className="text-sm font-semibold">{shoes.find((s) => s.id === r.shoeId)?.name ?? "—"}</span>
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-300 ring-1 ring-amber-400/40">{t(r.kind)}</span>
              {r.memo && <span className="text-xs text-slate-400">{r.memo}</span>}
              <span className="flex-1" />
              <button className="text-rose-400" aria-label={t("削除")} onClick={() => setRecords((p) => p.filter((x) => x.id !== r.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
          {visibleRecords.length === 0 && <p className="text-sm text-slate-400">{t("一致する記録がありません")}</p>}
        </div>
      )}
      {shoes.length === 0 && records.length === 0 && <p className="text-sm text-slate-400">{t("まだ何も登録されていません。靴を登録するか、サンプルを読み込んでください。")}</p>}
    </div>
  );
}

/* ---------------- 年賀状・手紙管理 ---------------- */
const RELATIONS = ["親戚", "友人", "仕事", "近所", "その他"];
interface NgContact { id: number; name: string; address: string; relation: string; mourningYears: number[] }
interface NgCheck { sent: boolean; received: boolean }
const YEARS = [2024, 2025, 2026, 2027];

export function NengajoApp() {
  const [contacts, setContacts] = useLocal<NgContact[]>("webos.nengajo.contacts.v1", []);
  const [checks, setChecks] = useLocal<Record<string, NgCheck>>("webos.nengajo.checks.v1", {});
  const [year, setYear] = useState(new Date().getFullYear());
  const [form, setForm] = useState({ name: "", address: "", relation: RELATIONS[0] });
  const [query, setQuery] = useState("");
  const keyOf = (id: number, y: number) => `${id}:${y}`;
  const checkOf = (id: number, y: number): NgCheck => checks[keyOf(id, y)] ?? { sent: false, received: false };
  const setCheck = (id: number, y: number, patch: Partial<NgCheck>) => setChecks((p) => ({ ...p, [keyOf(id, y)]: { ...checkOf(id, y), ...patch } }));
  const isMourning = (c: NgContact, y: number) => c.mourningYears.includes(y);
  const toggleMourning = (c: NgContact, y: number) => setContacts((p) => p.map((x) => (x.id === c.id ? { ...x, mourningYears: isMourning(x, y) ? x.mourningYears.filter((v) => v !== y) : [...x.mourningYears, y] } : x)));
  const yearContacts = useMemo(() => contacts.map((c) => ({ c, chk: checkOf(c.id, year), mourning: isMourning(c, year) })), [contacts, checks, year]);
  const sentCount = yearContacts.filter((x) => x.chk.sent).length;
  const receivedCount = yearContacts.filter((x) => x.chk.received).length;
  const missing = yearContacts.filter((x) => x.chk.received && !x.chk.sent && !x.mourning);
  const mourningCount = yearContacts.filter((x) => x.mourning).length;
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? yearContacts.filter((x) => x.c.name.toLowerCase().includes(q) || x.c.address.toLowerCase().includes(q) || x.c.relation.includes(q)) : yearContacts;
  }, [yearContacts, query]);
  const summary = useMemo(() => [
    `${t("年賀状・手紙管理")}（${year}）`,
    `${t("宛先")}：${contacts.length} ${t("件")}`,
    `${t("送付数")}：${sentCount} ${t("件")}`,
    `${t("受領数")}：${receivedCount} ${t("件")}`,
    `${t("喪中")}：${mourningCount} ${t("件")}`,
    `${t("返信漏れ")}：${missing.length} ${t("件")}`,
    ...missing.map((x) => `・${x.c.name}`),
  ].join("\n"), [year, contacts, sentCount, receivedCount, mourningCount, missing]);
  const addContact = () => {
    const name = form.name.trim();
    if (!name) return;
    setContacts((p) => [...p, { id: Date.now(), name, address: form.address.trim(), relation: form.relation, mourningYears: [] }]);
    setForm({ name: "", address: "", relation: RELATIONS[0] });
  };
  const loadSample = () => {
    const now = Date.now();
    const cs: NgContact[] = [
      { id: now + 1, name: t("田中 花子"), address: t("東京都渋谷区"), relation: "親戚", mourningYears: [] },
      { id: now + 2, name: t("佐藤 健"), address: t("福岡県福岡市"), relation: "友人", mourningYears: [year] },
      { id: now + 3, name: t("鈴木 一郎"), address: t("大阪府大阪市"), relation: "仕事", mourningYears: [] },
    ];
    const ck: Record<string, NgCheck> = {
      [keyOf(cs[0].id, year)]: { sent: true, received: true },
      [keyOf(cs[2].id, year)]: { sent: false, received: true },
    };
    setContacts(cs); setChecks(ck);
  };
  const chkBtn = (on: boolean, label: string, onClick: () => void) => (
    <button className={`rounded-full px-3 py-1.5 text-xs ring-1 ${on ? "bg-emerald-600 text-white ring-emerald-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={onClick} aria-pressed={on}>{label}</button>
  );
  return (
    <div className={ROOT}>
      <Head icon="mail" title={t("年賀状・手紙管理")} sub={t("宛先ごとの送付・受領と喪中を年別に管理")} acc="rose" />
      <p className="text-xs text-slate-400">{t("宛先を登録し、年ごとに「出した／もらった」をチェックできます。喪中の相手はその年の送付対象外として表示され、もらったのに送っていない相手は返信漏れとして一覧になります。記録はこの端末に保存されます。")}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={SECT}>{t("対象の年")}</span>
        {YEARS.map((y) => (
          <button key={y} className={`rounded-full px-3 py-1.5 text-xs ring-1 ${year === y ? "bg-rose-600 text-white ring-rose-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setYear(y)}>{y}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={t("送付数")} v={`${fmtN(sentCount)} ${t("件")}`} acc="rose" />
        <Kpi k={t("受領数")} v={`${fmtN(receivedCount)} ${t("件")}`} acc="rose" />
        <Kpi k={t("返信漏れ")} v={`${fmtN(missing.length)} ${t("件")}`} acc="rose" />
        <Kpi k={t("喪中")} v={`${fmtN(mourningCount)} ${t("件")}`} acc="rose" />
      </div>
      {missing.length > 0 && (
        <div className="rounded-2xl bg-rose-500/10 p-3 ring-1 ring-rose-400/50">
          <div className={SECT}>{t("返信漏れ（もらったが送っていない相手）")}</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {missing.map((x) => <span key={x.c.id} className="rounded-full bg-rose-500/15 px-2.5 py-1 text-xs text-rose-200 ring-1 ring-rose-400/40">{x.c.name}</span>)}
          </div>
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("宛先を登録")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("氏名")}<input className={IN} value={form.name} placeholder={t("例：田中 花子")} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></label>
          <label className={LBL}>{t("住所")}<input className={IN} value={form.address} placeholder={t("例：東京都渋谷区")} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} /></label>
          <label className={LBL}>{t("関係")}
            <select className={`${IN} w-auto`} value={form.relation} onChange={(e) => setForm((f) => ({ ...f, relation: e.target.value }))}>
              {RELATIONS.map((x) => <option key={x} value={x}>{t(x)}</option>)}
            </select>
          </label>
          <button className={BTN} onClick={addContact}>{t("登録する")}</button>
          {contacts.length === 0 && <button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>}
          {contacts.length > 0 && <CopyBtn text={summary} label={t("集計をテキストでコピー")} />}
        </div>
      </div>
      {contacts.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-end gap-2">
            <div className={SECT}>{t("宛先一覧")}（{visible.length} {t("件")}）</div>
            <span className="flex-1" />
            <label className={LBL}>{t("検索")}<input className={IN} value={query} placeholder={t("氏名・住所・関係")} onChange={(e) => setQuery(e.target.value)} /></label>
          </div>
          {visible.map(({ c, chk, mourning }) => (
            <div key={c.id} className={`flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 ring-1 ${mourning ? "bg-slate-800/30 opacity-70 ring-slate-700" : "bg-slate-800/60 ring-slate-700"}`}>
              <span className="text-sm font-semibold">{c.name}</span>
              <span className="text-xs text-slate-400">{t(c.relation)}</span>
              {c.address && <span className="min-w-0 truncate text-xs text-slate-400">{c.address}</span>}
              {mourning && <span className="rounded-full bg-slate-600/40 px-2 py-0.5 text-xs text-slate-200 ring-1 ring-slate-500">{t("喪中のため対象外")}</span>}
              <span className="flex-1" />
              {chkBtn(chk.sent, t("出した"), () => setCheck(c.id, year, { sent: !chk.sent }))}
              {chkBtn(chk.received, t("もらった"), () => setCheck(c.id, year, { received: !chk.received }))}
              {chkBtn(mourning, t("喪中"), () => toggleMourning(c, year))}
              <button className="text-rose-400" aria-label={t("削除")} onClick={() => setContacts((p) => p.filter((x) => x.id !== c.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
          {visible.length === 0 && <p className="text-sm text-slate-400">{t("一致する宛先がありません")}</p>}
        </div>
      )}
      {contacts.length === 0 && <p className="text-sm text-slate-400">{t("宛先がまだ登録されていません。宛先を登録するか、サンプルを読み込んでください。")}</p>}
    </div>
  );
}

/* ---------------- コーデ記録 ---------------- */
const WEATHERS = ["晴れ", "曇り", "雨", "雪", "その他"];
interface OutfitRecord { id: number; date: string; weather: string; temp: string; items: string; rating: number; memo: string }
const splitItems = (s: string) => s.split(/[,、・/]/).map((x) => x.trim()).filter(Boolean);

export function OutfitlogApp() {
  const [records, setRecords] = useLocal<OutfitRecord[]>("webos.outfitlog.records.v1", []);
  const [form, setForm] = useState({ date: todayStr(), weather: WEATHERS[0], temp: "", items: "", rating: 3, memo: "" });
  const [query, setQuery] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const months = useMemo(() => [...new Set(records.map((r) => r.date.slice(0, 7)))].sort().reverse(), [records]);
  const thisMonth = todayStr().slice(0, 7);
  const monthRecords = records.filter((r) => r.date.startsWith(thisMonth));
  const avgRating = monthRecords.length > 0 ? monthRecords.reduce((s, r) => s + r.rating, 0) / monthRecords.length : 0;
  const itemRanking = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of records) for (const it of splitItems(r.items)) m.set(it, (m.get(it) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
  }, [records]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...records]
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
      .filter((r) => (!monthFilter || r.date.startsWith(monthFilter)) && (!q || r.items.toLowerCase().includes(q) || r.memo.toLowerCase().includes(q) || r.weather.includes(q)));
  }, [records, query, monthFilter]);
  const summary = useMemo(() => [
    t("コーデ記録"),
    `${t("今月の記録数")}：${fmtN(monthRecords.length)} ${t("件")}`,
    `${t("今月の平均評価")}：${monthRecords.length > 0 ? fmtN(avgRating, 1) : "—"}`,
    `${t("全記録数")}：${fmtN(records.length)} ${t("件")}`,
    t("よく着るアイテム"),
    ...itemRanking.map(([name, n], i) => `${i + 1}. ${name}：${fmtN(n)} ${t("回")}`),
  ].join("\n"), [records, monthRecords, avgRating, itemRanking]);
  const addRecord = () => {
    if (!form.date || !form.items.trim()) return;
    setRecords((p) => [...p, { id: Date.now(), date: form.date, weather: form.weather, temp: form.temp.trim(), items: form.items.trim(), rating: form.rating, memo: form.memo.trim() }]);
    setForm((f) => ({ ...f, items: "", memo: "", rating: 3 }));
  };
  const loadSample = () => {
    const now = Date.now();
    setRecords([
      { id: now + 1, date: addDays(todayStr(), -1), weather: "晴れ", temp: "12", items: t("白シャツ, デニム, スニーカー"), rating: 4, memo: t("通勤コーデ") },
      { id: now + 2, date: addDays(todayStr(), -3), weather: "曇り", temp: "10", items: t("ニット, スカート, ブーツ"), rating: 5, memo: "" },
      { id: now + 3, date: addDays(todayStr(), -6), weather: "雨", temp: "9", items: t("白シャツ, チノパン, レインブーツ"), rating: 3, memo: t("雨の日コーデ") },
    ]);
  };
  return (
    <div className={ROOT}>
      <Head icon="👔" title={t("コーデ記録")} sub={t("日々の服装を記録してよく着るアイテムを集計")} acc="violet" />
      <p className="text-xs text-slate-400">{t("その日に着た服を天気・気温・評価つきで記録します。アイテムはカンマ区切りで入力すると、アイテム別の着用回数ランキングが自動で集計されます。記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={t("今月の記録数")} v={`${fmtN(monthRecords.length)} ${t("件")}`} acc="violet" />
        <Kpi k={t("今月の平均評価")} v={monthRecords.length > 0 ? fmtN(avgRating, 1) : "—"} acc="violet" />
        <Kpi k={t("全記録数")} v={`${fmtN(records.length)} ${t("件")}`} acc="violet" />
        <Kpi k={t("アイテム種類数")} v={fmtN(itemRanking.length > 0 ? new Set(records.flatMap((r) => splitItems(r.items))).size : 0)} acc="violet" />
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("コーデを記録")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("日付")}<input className={IN} type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} /></label>
          <label className={LBL}>{t("天気")}
            <select className={`${IN} w-auto`} value={form.weather} onChange={(e) => setForm((f) => ({ ...f, weather: e.target.value }))}>
              {WEATHERS.map((x) => <option key={x} value={x}>{t(x)}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("気温（℃）")}<input className={`${IN} w-24`} type="number" value={form.temp} onChange={(e) => setForm((f) => ({ ...f, temp: e.target.value }))} /></label>
          <label className={LBL}>{t("評価")}
            <select className={`${IN} w-auto`} value={form.rating} onChange={(e) => setForm((f) => ({ ...f, rating: Number(e.target.value) }))}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{"★".repeat(n)}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={`${LBL} min-w-52 flex-1`}>{t("着たアイテム（カンマ区切り）")}<input className={IN} value={form.items} placeholder={t("例：白シャツ, デニム, スニーカー")} onChange={(e) => setForm((f) => ({ ...f, items: e.target.value }))} /></label>
          <label className={`${LBL} min-w-40 flex-1`}>{t("メモ")}<input className={IN} value={form.memo} placeholder={t("場面や感想など")} onChange={(e) => setForm((f) => ({ ...f, memo: e.target.value }))} /></label>
          <button className={BTN} onClick={addRecord}>{t("記録する")}</button>
          {records.length === 0 && <button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>}
          {records.length > 0 && <CopyBtn text={summary} label={t("集計をテキストでコピー")} />}
        </div>
      </div>
      {itemRanking.length > 0 && (
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
          <div className={SECT}>{t("アイテム別 着用回数ランキング")}</div>
          <div className="mt-2 flex flex-col gap-1.5">
            {itemRanking.map(([name, n], i) => (
              <div key={name} className="flex items-center gap-2">
                <span className="w-6 shrink-0 text-right font-mono text-xs text-slate-400">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm">{name}</span>
                <div className="h-2.5 w-32 shrink-0 overflow-hidden rounded-full bg-slate-900 sm:w-48">
                  <div className="h-full bg-violet-500" style={{ width: `${itemRanking[0][1] > 0 ? (n / itemRanking[0][1]) * 100 : 0}%` }} />
                </div>
                <span className="w-12 shrink-0 text-right font-mono text-sm">{fmtN(n)} {t("回")}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {records.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-end gap-2">
            <div className={SECT}>{t("記録一覧")}（{visible.length} {t("件")}）</div>
            <span className="flex-1" />
            <label className={LBL}>{t("月で絞り込む")}
              <select className={`${IN} w-auto`} value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)}>
                <option value="">{t("すべての月")}</option>
                {months.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
            <label className={LBL}>{t("検索")}<input className={IN} value={query} placeholder={t("アイテム・メモ・天気")} onChange={(e) => setQuery(e.target.value)} /></label>
          </div>
          {visible.slice(0, 100).map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
              <span className="text-xs text-slate-400">{r.date}</span>
              <span className="text-xs text-slate-400">{t(r.weather)}{r.temp ? ` ${r.temp}℃` : ""}</span>
              <span className="min-w-0 flex-1 truncate text-sm">{r.items}</span>
              <StarRating score={r.rating} size={11} />
              {r.memo && <span className="w-full text-xs text-slate-400">{r.memo}</span>}
              <button className="text-rose-400" aria-label={t("削除")} onClick={() => setRecords((p) => p.filter((x) => x.id !== r.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
          {visible.length === 0 && <p className="text-sm text-slate-400">{t("一致する記録がありません")}</p>}
        </div>
      )}
      {records.length === 0 && <p className="text-sm text-slate-400">{t("記録がまだありません。今日のコーデを記録するか、サンプルを読み込んでください。")}</p>}
    </div>
  );
}
