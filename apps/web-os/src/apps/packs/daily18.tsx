import { useMemo, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily18";
import { I18nText } from "../../components/I18nText";

/* ---------- daily18 共通部品（daily17 と同型） ---------- */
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
const daysUntil = (dateStr: string) => {
  if (!dateStr) return null;
  const a = new Date(`${todayStr()}T00:00:00`);
  const b = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(b.getTime())) return null;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
};

/* ---------------- ギフトカード残高管理 ---------------- */
interface GiftCard { id: number; name: string; initial: number; expiry: string; memo: string }
interface GiftUse { id: number; cardId: number; date: string; amount: number; place: string }

export function GiftcardApp() {
  const [cards, setCards] = useLocal<GiftCard[]>("webos.giftcard.cards.v1", []);
  const [uses, setUses] = useLocal<GiftUse[]>("webos.giftcard.uses.v1", []);
  const [name, setName] = useState("");
  const [initial, setInitial] = useState("");
  const [expiry, setExpiry] = useState("");
  const [memo, setMemo] = useState("");
  const [uCard, setUCard] = useState("");
  const [uDate, setUDate] = useState(todayStr());
  const [uAmount, setUAmount] = useState("");
  const [uPlace, setUPlace] = useState("");
  const [useFilter, setUseFilter] = useState("");
  const usedOf = (cardId: number) => uses.filter((u) => u.cardId === cardId).reduce((s, u) => s + u.amount, 0);
  const balanceOf = (c: GiftCard) => c.initial - usedOf(c.id);
  const totalInitial = cards.reduce((s, c) => s + c.initial, 0);
  const totalUsed = uses.reduce((s, u) => s + u.amount, 0);
  const totalBalance = cards.reduce((s, c) => s + balanceOf(c), 0);
  const expiringSoon = cards.filter((c) => { const d = daysUntil(c.expiry); return d !== null && d >= 0 && d <= 60 && balanceOf(c) > 0; });
  const addCard = () => {
    const v = parseFloat(initial);
    if (!name.trim() || !Number.isFinite(v) || v <= 0) return;
    const id = Date.now();
    setCards((p) => [...p, { id, name: name.trim(), initial: v, expiry, memo: memo.trim() }]);
    if (!uCard) setUCard(String(id));
    setName(""); setInitial(""); setExpiry(""); setMemo("");
  };
  const addUse = () => {
    const cardId = parseInt(uCard, 10);
    const v = parseFloat(uAmount);
    if (!Number.isFinite(cardId) || !cards.some((c) => c.id === cardId) || !Number.isFinite(v) || v <= 0) return;
    setUses((p) => [...p, { id: Date.now(), cardId, date: uDate, amount: v, place: uPlace.trim() }]);
    setUAmount(""); setUPlace("");
  };
  const removeCard = (id: number) => {
    setCards((p) => p.filter((c) => c.id !== id));
    setUses((p) => p.filter((u) => u.cardId !== id));
  };
  const summaryText = useMemo(() => [
    t("ギフトカード残高管理"),
    `${t("残高の合計")}：${fmtYen(totalBalance)}`,
    `${t("額面の合計")}：${fmtYen(totalInitial)}`,
    `${t("使った合計")}：${fmtYen(totalUsed)}`,
    `${t("カード枚数")}：${fmtN(cards.length)}${t("枚")}`,
  ].join("\n"), [totalBalance, totalInitial, totalUsed, cards.length]);
  const selectedCard = useMemo(() => cards.find((c) => String(c.id) === uCard) ?? null, [cards, uCard]);
  const selectedBalance = selectedCard ? balanceOf(selectedCard) : null;
  const uAmountNum = parseFloat(uAmount);
  const balanceAfterUse = selectedBalance !== null && Number.isFinite(uAmountNum) && uAmountNum > 0 ? selectedBalance - uAmountNum : null;
  const sortedUses = useMemo(() => [...uses].sort((a, b) => (a.date < b.date ? 1 : a.id - b.id)), [uses]);
  const filteredUses = useMemo(() => (useFilter ? sortedUses.filter((u) => String(u.cardId) === useFilter) : sortedUses), [sortedUses, useFilter]);
  const filteredUsedTotal = filteredUses.reduce((s, u) => s + u.amount, 0);
  return (
    <div className={ROOT}>
      <Head icon="ticket" title={t("ギフトカード残高管理")} sub={t("ギフトカードや商品券の残高と有効期限を管理")} acc="amber" />
      <p className="text-xs text-slate-400">{t("ギフトカード・商品券・プリペイドカードの額面と使った金額を記録し、カードごとの残高と有効期限までの日数を表示します。期限が60日以内で残高があるカードは警告します。記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={t("残高の合計")} v={fmtYen(totalBalance)} acc="amber" />
        <Kpi k={t("額面の合計")} v={fmtYen(totalInitial)} acc="amber" />
        <Kpi k={t("使った合計")} v={fmtYen(totalUsed)} acc="amber" />
        <Kpi k={t("カード枚数")} v={`${fmtN(cards.length)}${t("枚")}`} acc="amber" />
      </div>
      {expiringSoon.length > 0 && (
        <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-300 ring-1 ring-rose-400/40">
          {t("有効期限が60日以内のカードがあります")}：{expiringSoon.map((c) => `${c.name}（${c.expiry}）`).join("、")}
        </p>
      )}
      {cards.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {cards.map((c) => {
            const bal = balanceOf(c);
            const d = daysUntil(c.expiry);
            const pct = c.initial > 0 ? Math.max(0, Math.min(100, (bal / c.initial) * 100)) : 0;
            return (
              <div key={c.id} className="rounded-xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">{c.name}</span>
                  <span className="flex-1 truncate text-xs text-slate-400">{c.memo}</span>
                  {c.expiry && <span className={`rounded-full px-2 py-0.5 text-[11px] ring-1 ${d !== null && d < 0 ? "bg-rose-500/20 text-rose-200 ring-rose-400/40" : d !== null && d <= 60 ? "bg-amber-500/20 text-amber-200 ring-amber-400/40" : "bg-slate-700 text-slate-200 ring-slate-600"}`}>{t("期限")} {c.expiry}{d !== null ? (d < 0 ? `（${t("期限切れ")}）` : `（${t("あと")}${fmtN(d)}${t("日")}）`) : ""}</span>}
                  <span className="font-mono text-sm">{fmtYen(bal)} / {fmtYen(c.initial)}</span>
                  <button className={BTN2} onClick={() => { setUCard(String(c.id)); setUseFilter(String(c.id)); }}>{t("利用を記録")}</button>
                  <button className="text-rose-400" aria-label={t("削除")} onClick={() => removeCard(c.id)}><LucideGlyph name="x" size={13} /></button>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded bg-slate-900/70">
                  <div className="h-full bg-amber-500" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("カードを追加")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("カード名")}<input className={IN} value={name} placeholder={t("例：スターバックスカード")} onChange={(e) => setName(e.target.value)} /></label>
          <label className={LBL}>{t("額面（円）")}<input className={`${IN} w-32`} type="number" min={0} step="any" value={initial} onChange={(e) => setInitial(e.target.value)} /></label>
          <label className={LBL}>{t("有効期限")}<input className={IN} type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></label>
          <label className={LBL}>{t("メモ")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} /></label>
          <button className={BTN} onClick={addCard}>{t("追加する")}</button>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-700 pt-3">
          <label className={LBL}>{t("使ったカード")}
            <select className={`${IN} w-48`} value={uCard} onChange={(e) => setUCard(e.target.value)}>
              <option value="">{t("カードを選ぶ")}</option>
              {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("日付")}<input className={IN} type="date" value={uDate} onChange={(e) => setUDate(e.target.value)} /></label>
          <label className={LBL}>{t("使った金額（円）")}<input className={`${IN} w-32`} type="number" min={0} step="any" value={uAmount} onChange={(e) => setUAmount(e.target.value)} /></label>
          <label className={LBL}>{t("使った場所")}<input className={IN} value={uPlace} onChange={(e) => setUPlace(e.target.value)} /></label>
          {selectedCard && selectedBalance !== null && selectedBalance > 0 && (
            <button className={BTN2} onClick={() => setUAmount(String(selectedBalance))}>{t("残り全額を使う")}</button>
          )}
          <button className={BTN2} onClick={addUse}>{t("利用を記録")}</button>
        </div>
        {selectedCard && selectedBalance !== null && (
          <p className={`mt-2 text-xs ${balanceAfterUse !== null && balanceAfterUse < 0 ? "font-semibold text-rose-300" : "text-slate-400"}`}>
            {selectedCard.name}：{fmtYen(selectedBalance)} / {fmtYen(selectedCard.initial)}
            {balanceAfterUse !== null && ` → ${fmtYen(Math.max(0, balanceAfterUse))}${balanceAfterUse < 0 ? `（${fmtYen(-balanceAfterUse)} ${t("不足")}）` : ""}`}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <CopyBtn text={summaryText} label={t("集計をテキストでコピー")} />
      </div>
      {sortedUses.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("使ったカード")}
            <select className={`${IN} w-48`} value={useFilter} onChange={(e) => setUseFilter(e.target.value)}>
              <option value="">{t("すべて")}</option>
              {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          {useFilter && <span className="pb-2 text-xs text-slate-300">{t("使った合計")}：{fmtYen(filteredUsedTotal)}（{fmtN(filteredUses.length)}{t("件")}）</span>}
        </div>
      )}
      {filteredUses.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {filteredUses.slice(0, 50).map((u) => (
            <div key={u.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
              <span className="text-xs text-slate-400">{u.date}</span>
              <span className="text-sm font-semibold">{cards.find((c) => c.id === u.cardId)?.name ?? t("削除済みカード")}</span>
              <span className="flex-1 truncate text-xs text-slate-300">{u.place}</span>
              <span className="font-mono text-sm">-{fmtYen(u.amount)}</span>
              <button className="text-rose-400" aria-label={t("削除")} onClick={() => setUses((p) => p.filter((x) => x.id !== u.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-400">{sortedUses.length > 0 ? t("このカードの利用記録はまだありません") : t("利用記録がまだありません。カードを追加してから利用を記録してください。")}</p>
      )}
    </div>
  );
}

/* ---------------- 貸し借りメモ ---------------- */
type BorrowKind = "lent" | "borrowed";
interface BorrowEntry { id: number; date: string; person: string; item: string; kind: BorrowKind; amount: number; due: string; returned: boolean; memo: string }

export function BorrowlogApp() {
  const [entries, setEntries] = useLocal<BorrowEntry[]>("webos.borrowlog.entries.v1", []);
  const [date, setDate] = useState(todayStr());
  const [person, setPerson] = useState("");
  const [item, setItem] = useState("");
  const [kind, setKind] = useState<BorrowKind>("lent");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState("");
  const [memo, setMemo] = useState("");
  const [filter, setFilter] = useState<"all" | BorrowKind | "open">("all");
  const [personFilter, setPersonFilter] = useState("");
  const open = entries.filter((e) => !e.returned);
  const lentOpen = open.filter((e) => e.kind === "lent");
  const borrowedOpen = open.filter((e) => e.kind === "borrowed");
  const lentMoney = lentOpen.reduce((s, e) => s + e.amount, 0);
  const borrowedMoney = borrowedOpen.reduce((s, e) => s + e.amount, 0);
  const overdue = open.filter((e) => { const d = daysUntil(e.due); return d !== null && d < 0; });
  const add = () => {
    if (!person.trim() || !item.trim()) return;
    const v = parseFloat(amount);
    setEntries((p) => [...p, { id: Date.now(), date, person: person.trim(), item: item.trim(), kind, amount: Number.isFinite(v) && v > 0 ? v : 0, due, returned: false, memo: memo.trim() }]);
    setItem(""); setAmount(""); setDue(""); setMemo("");
  };
  const summaryText = useMemo(() => [
    t("貸し借りメモ"),
    `${t("貸したまま")}：${fmtN(lentOpen.length)}${t("件")}（${fmtYen(lentMoney)}）`,
    `${t("借りたまま")}：${fmtN(borrowedOpen.length)}${t("件")}（${fmtYen(borrowedMoney)}）`,
    `${t("返却期限を過ぎた件数")}：${fmtN(overdue.length)}${t("件")}`,
  ].join("\n"), [lentOpen.length, lentMoney, borrowedOpen.length, borrowedMoney, overdue.length]);
  const sorted = useMemo(() => [...entries].sort((a, b) => {
    if (a.returned !== b.returned) return a.returned ? 1 : -1;
    return a.date < b.date ? 1 : a.id - b.id;
  }), [entries]);
  const kindBtn = (v: BorrowKind, label: string) => (
    <button key={v} className={`rounded-full px-3 py-1.5 text-xs ring-1 ${kind === v ? "bg-sky-600 text-white ring-sky-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setKind(v)}>{label}</button>
  );
  const persons = useMemo(() => [...new Set(entries.map((e) => e.person))].sort((a, b) => a.localeCompare(b, "ja")), [entries]);
  const visible = useMemo(() => sorted.filter((e) => (filter === "all" ? true : filter === "open" ? !e.returned : e.kind === filter) && (!personFilter || e.person === personFilter)), [sorted, filter, personFilter]);
  const filterBtn = (v: "all" | BorrowKind | "open", label: string) => (
    <button key={v} className={`rounded-full px-3 py-1.5 text-xs ring-1 ${filter === v ? "bg-sky-600 text-white ring-sky-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setFilter(v)}>{label}</button>
  );
  const reuseEntry = (e: BorrowEntry) => {
    setKind(e.kind); setPerson(e.person); setItem(e.item); setAmount(e.amount > 0 ? String(e.amount) : ""); setDue(e.due); setMemo(e.memo); setDate(todayStr());
  };
  return (
    <div className={ROOT}>
      <Head icon="🤝" title={t("貸し借りメモ")} sub={t("貸した・借りた物とお金の返却状況を記録")} acc="sky" />
      <p className="text-xs text-slate-400">{t("人との間で貸した・借りた物やお金を記録し、まだ戻っていないものと返却期限を過ぎたものを一目で確認できます。返却したらチェックを入れると未返却の集計から外れます。記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={t("貸したまま")} v={`${fmtN(lentOpen.length)}${t("件")}`} acc="sky" />
        <Kpi k={t("借りたまま")} v={`${fmtN(borrowedOpen.length)}${t("件")}`} acc="sky" />
        <Kpi k={t("貸したお金（未回収）")} v={fmtYen(lentMoney)} acc="sky" />
        <Kpi k={t("借りたお金（未返済）")} v={fmtYen(borrowedMoney)} acc="sky" />
      </div>
      {overdue.length > 0 && (
        <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-300 ring-1 ring-rose-400/40">
          {t("返却期限を過ぎたものがあります")}：{overdue.map((e) => `${e.item}（${e.person}）`).join("、")}
        </p>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("貸し借りを記録")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <div className="flex gap-1.5 pb-0.5">
            {kindBtn("lent", t("貸した"))}
            {kindBtn("borrowed", t("借りた"))}
          </div>
          <label className={LBL}>{t("日付")}<input className={IN} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className={LBL}>{t("相手")}<input className={IN} value={person} placeholder={t("例：田中さん")} onChange={(e) => setPerson(e.target.value)} /></label>
          <label className={LBL}>{t("物・内容")}<input className={IN} value={item} placeholder={t("例：本／立て替え")} onChange={(e) => setItem(e.target.value)} /></label>
          <label className={LBL}>{t("金額（円・任意）")}<input className={`${IN} w-32`} type="number" min={0} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label className={LBL}>{t("返却期限")}<input className={IN} type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
          <label className={LBL}>{t("メモ")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} /></label>
          <button className={BTN} onClick={add}>{t("追加する")}</button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <CopyBtn text={summaryText} label={t("集計をテキストでコピー")} />
      </div>
      {sorted.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {filterBtn("all", t("すべて"))}
          {filterBtn("lent", t("貸した"))}
          {filterBtn("borrowed", t("借りた"))}
          {filterBtn("open", t("未返却"))}
          <span className="text-xs text-slate-400">{fmtN(visible.length)}{t("件")}</span>
          {persons.length > 1 && (
            <label className={LBL}>{t("相手")}
              <select className={`${IN} w-40`} value={personFilter} onChange={(e) => setPersonFilter(e.target.value)}>
                <option value="">{t("すべて")}</option>
                {persons.map((personName) => <option key={personName} value={personName}>{personName}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
      {visible.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {visible.map((e) => {
            const d = !e.returned ? daysUntil(e.due) : null;
            return (
              <div key={e.id} className={`flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700 ${e.returned ? "opacity-60" : ""}`}>
                <label className="flex items-center gap-1.5 text-xs text-slate-300">
                  <input type="checkbox" checked={e.returned} onChange={(ev) => setEntries((p) => p.map((x) => (x.id === e.id ? { ...x, returned: ev.target.checked } : x)))} />
                  {t("返却済み")}
                </label>
                <span className={`rounded-full px-2 py-0.5 text-[11px] ring-1 ${e.kind === "lent" ? "bg-sky-500/20 text-sky-200 ring-sky-400/40" : "bg-violet-500/20 text-violet-200 ring-violet-400/40"}`}>{e.kind === "lent" ? t("貸した") : t("借りた")}</span>
                <span className="text-xs text-slate-400">{e.date}</span>
                <span className="text-sm font-semibold">{e.person}</span>
                <span className="flex-1 truncate text-xs text-slate-300">{e.item}{e.memo ? `（${e.memo}）` : ""}</span>
                {e.due && !e.returned && <span className={`text-[11px] ${d !== null && d < 0 ? "font-semibold text-rose-300" : "text-slate-400"}`}>{t("期限")} {e.due}{d !== null ? (d < 0 ? `（${fmtN(-d)}${t("日超過")}）` : `（${t("あと")}${fmtN(d)}${t("日")}）`) : ""}</span>}
                {e.amount > 0 && <span className="font-mono text-sm">{fmtYen(e.amount)}</span>}
                <button className={BTN2} onClick={() => reuseEntry(e)}>{t("再利用")}</button>
                <button className="text-rose-400" aria-label={t("削除")} onClick={() => setEntries((p) => p.filter((x) => x.id !== e.id))}><LucideGlyph name="x" size={13} /></button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-slate-400">{sorted.length > 0 ? t("この条件の記録はありません") : t("記録がまだありません。相手と内容を入れて追加してください。")}</p>
      )}
    </div>
  );
}

/* ---------------- 保険ポリシー管理 ---------------- */
type InsCycle = "monthly" | "yearly";
interface InsPolicy { id: number; name: string; company: string; category: string; premium: number; cycle: InsCycle; renewal: string; coverage: number; memo: string }
const INS_CATEGORIES = ["生命", "医療", "がん", "自動車", "火災", "傷害", "その他"];

export function InsurancelogApp() {
  const [policies, setPolicies] = useLocal<InsPolicy[]>("webos.insurancelog.policies.v1", []);
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [category, setCategory] = useState("医療");
  const [premium, setPremium] = useState("");
  const [cycle, setCycle] = useState<InsCycle>("monthly");
  const [renewal, setRenewal] = useState("");
  const [coverage, setCoverage] = useState("");
  const [memo, setMemo] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const monthlyOf = (p: InsPolicy) => (p.cycle === "monthly" ? p.premium : p.premium / 12);
  const monthlyTotal = policies.reduce((s, p) => s + monthlyOf(p), 0);
  const annualTotal = monthlyTotal * 12;
  const renewSoon = policies.filter((p) => { const d = daysUntil(p.renewal); return d !== null && d >= 0 && d <= 60; });
  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of policies) map.set(p.category, (map.get(p.category) ?? 0) + monthlyOf(p));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [policies]);
  const maxCat = Math.max(1, ...byCategory.map((c) => c[1]));
  const add = () => {
    const v = parseFloat(premium);
    if (!name.trim() || !Number.isFinite(v) || v <= 0) return;
    const cov = parseFloat(coverage);
    setPolicies((p) => [...p, { id: Date.now(), name: name.trim(), company: company.trim(), category, premium: v, cycle, renewal, coverage: Number.isFinite(cov) && cov > 0 ? cov : 0, memo: memo.trim() }]);
    setName(""); setPremium(""); setRenewal(""); setCoverage(""); setMemo("");
  };
  const summaryText = useMemo(() => [
    t("保険ポリシー管理"),
    `${t("保険料（月換算）")}：${fmtYen(monthlyTotal)}`,
    `${t("保険料（年換算）")}：${fmtYen(annualTotal)}`,
    `${t("契約件数")}：${fmtN(policies.length)}${t("件")}`,
  ].join("\n"), [monthlyTotal, annualTotal, policies.length]);
  const sorted = useMemo(() => [...policies].sort((a, b) => {
    if (!a.renewal) return 1;
    if (!b.renewal) return -1;
    return a.renewal < b.renewal ? -1 : 1;
  }), [policies]);
  const companies = useMemo(() => [...new Set(policies.map((p) => p.company).filter((c) => c.trim()))].sort((a, b) => a.localeCompare(b, "ja")), [policies]);
  const visiblePolicies = useMemo(() => sorted.filter((p) => (!catFilter || p.category === catFilter) && (!companyFilter || p.company === companyFilter)), [sorted, catFilter, companyFilter]);
  const visibleMonthly = visiblePolicies.reduce((s, p) => s + monthlyOf(p), 0);
  const duplicatePolicy = (p: InsPolicy) => {
    setName(p.name); setCompany(p.company); setCategory(p.category); setPremium(String(p.premium)); setCycle(p.cycle); setRenewal(p.renewal); setCoverage(p.coverage > 0 ? String(p.coverage) : ""); setMemo(p.memo);
  };
  return (
    <div className={ROOT}>
      <Head icon="☂️" title={t("保険ポリシー管理")} sub={t("契約中の保険の保険料と更新日をまとめて管理")} acc="emerald" />
      <p className="text-xs text-slate-400">{t("加入中の保険を登録すると、月払い・年払いを月換算にそろえた保険料の合計と、カテゴリ別の内訳が分かります。更新日が60日以内の契約は警告します。記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={t("保険料（月換算）")} v={fmtYen(monthlyTotal)} acc="emerald" />
        <Kpi k={t("保険料（年換算）")} v={fmtYen(annualTotal)} acc="emerald" />
        <Kpi k={t("契約件数")} v={`${fmtN(policies.length)}${t("件")}`} acc="emerald" />
        <Kpi k={t("更新が近い契約")} v={`${fmtN(renewSoon.length)}${t("件")}`} acc="emerald" />
      </div>
      {renewSoon.length > 0 && (
        <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-200 ring-1 ring-amber-400/40">
          {t("更新日が60日以内の契約があります")}：{renewSoon.map((p) => `${p.name}（${p.renewal}）`).join("、")}
        </p>
      )}
      {byCategory.length > 0 && (
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
          <div className={SECT}>{t("カテゴリ別の保険料（月換算）")}</div>
          <div className="mt-2 flex flex-col gap-1.5">
            {byCategory.map(([cat, v]) => (
              <div key={cat} className="flex items-center gap-2 text-xs">
                <span className="w-16 shrink-0 text-slate-400">{t(cat)}</span>
                <div className="h-3 flex-1 overflow-hidden rounded bg-slate-900/70">
                  <div className="h-full bg-emerald-500" style={{ width: `${Math.max(2, (v / maxCat) * 100)}%` }} />
                </div>
                <span className="w-20 shrink-0 text-right font-mono">{fmtYen(v)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("保険を追加")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("保険名")}<input className={IN} value={name} placeholder={t("例：医療保険")} onChange={(e) => setName(e.target.value)} /></label>
          <label className={LBL}>{t("保険会社")}<input className={IN} value={company} onChange={(e) => setCompany(e.target.value)} /></label>
          <label className={LBL}>{t("カテゴリ")}
            <select className={`${IN} w-32`} value={category} onChange={(e) => setCategory(e.target.value)}>
              {INS_CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}
            </select>
          </label>
          <label className={LBL}>{t("保険料（円）")}<input className={`${IN} w-32`} type="number" min={0} step="any" value={premium} onChange={(e) => setPremium(e.target.value)} /></label>
          <label className={LBL}>{t("払込周期")}
            <select className={`${IN} w-28`} value={cycle} onChange={(e) => setCycle(e.target.value as InsCycle)}>
              <option value="monthly">{t("月払い")}</option>
              <option value="yearly">{t("年払い")}</option>
            </select>
          </label>
          <label className={LBL}>{t("次回更新日")}<input className={IN} type="date" value={renewal} onChange={(e) => setRenewal(e.target.value)} /></label>
          <label className={LBL}>{t("保障額（万円・任意）")}<input className={`${IN} w-32`} type="number" min={0} step="any" value={coverage} onChange={(e) => setCoverage(e.target.value)} /></label>
          <label className={LBL}>{t("メモ")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} /></label>
          <button className={BTN} onClick={add}>{t("追加する")}</button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <CopyBtn text={summaryText} label={t("集計をテキストでコピー")} />
      </div>
      {sorted.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("カテゴリ")}
            <select className={`${IN} w-32`} value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
              <option value="">{t("すべて")}</option>
              {INS_CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}
            </select>
          </label>
          {companies.length > 1 && (
            <label className={LBL}>{t("保険会社")}
              <select className={`${IN} w-40`} value={companyFilter} onChange={(e) => setCompanyFilter(e.target.value)}>
                <option value="">{t("すべて")}</option>
                {companies.map((companyName) => <option key={companyName} value={companyName}>{companyName}</option>)}
              </select>
            </label>
          )}
          {(catFilter || companyFilter) && <span className="pb-2 text-xs text-slate-300">{t("保険料（月換算）")}：{fmtYen(visibleMonthly)}（{fmtN(visiblePolicies.length)}{t("件")}）</span>}
        </div>
      )}
      {visiblePolicies.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {visiblePolicies.map((p) => {
            const d = daysUntil(p.renewal);
            return (
              <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-200 ring-1 ring-emerald-400/40">{t(p.category)}</span>
                <span className="text-sm font-semibold">{p.name}</span>
                <span className="text-xs text-slate-400">{p.company}</span>
                <span className="flex-1 truncate text-xs text-slate-300">{p.memo}</span>
                {p.coverage > 0 && <span className="text-xs text-slate-400">{t("保障")} {fmtN(p.coverage)}{t("万円")}</span>}
                {p.renewal && <span className={`text-[11px] ${d !== null && d >= 0 && d <= 60 ? "font-semibold text-amber-200" : d !== null && d < 0 ? "text-rose-300" : "text-slate-400"}`}>{t("更新")} {p.renewal}{d !== null ? (d < 0 ? `（${t("更新日を過ぎています")}）` : `（${t("あと")}${fmtN(d)}${t("日")}）`) : ""}</span>}
                <span className="font-mono text-sm">{fmtYen(p.premium)}/{p.cycle === "monthly" ? t("月") : t("年")}</span>
                <button className={BTN2} onClick={() => duplicatePolicy(p)}>{t("再利用")}</button>
                <button className="text-rose-400" aria-label={t("削除")} onClick={() => setPolicies((prev) => prev.filter((x) => x.id !== p.id))}><LucideGlyph name="x" size={13} /></button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-slate-400">{sorted.length > 0 ? t("この条件の記録はありません") : t("契約がまだありません。保険名と保険料を入れて追加してください。")}</p>
      )}
    </div>
  );
}
