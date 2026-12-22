import { useMemo, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily17";
import { I18nText } from "../../components/I18nText";

/* ---------- daily17 共通部品（daily16 と同型） ---------- */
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
const monthStr = () => todayStr().slice(0, 7);
const fmtN = (n: number, d = 0) => n.toLocaleString("ja-JP", { minimumFractionDigits: 0, maximumFractionDigits: d });
const fmtYen = (n: number) => `¥${fmtN(Math.round(n))}`;

/* ---------------- ポイ活記録 ---------------- */
interface PoiEntry { id: number; date: string; site: string; title: string; points: number; rate: number; confirmed: boolean }

export function PoilogApp() {
  const [entries, setEntries] = useLocal<PoiEntry[]>("webos.poilog.entries.v1", []);
  const [date, setDate] = useState(todayStr());
  const [site, setSite] = useState("");
  const [title, setTitle] = useState("");
  const [points, setPoints] = useState("");
  const [rate, setRate] = useState("1");
  const [confirmed, setConfirmed] = useState(true);
  const [siteFilter, setSiteFilter] = useState("");
  const [sortAsc, setSortAsc] = useState(false);
  const [pendingOnly, setPendingOnly] = useState(false);
  const yenOf = (e: PoiEntry) => e.points * e.rate;
  const sorted = useMemo(() => entries
    .filter((e) => !siteFilter || e.site === siteFilter)
    .filter((e) => !pendingOnly || !e.confirmed)
    .sort((a, b) => (sortAsc ? (a.date < b.date ? -1 : a.id - b.id) : (a.date < b.date ? 1 : b.id - a.id))), [entries, siteFilter, sortAsc, pendingOnly]);
  const thisMonth = useMemo(() => entries.filter((e) => e.date.startsWith(monthStr())), [entries]);
  const monthYen = thisMonth.reduce((s, e) => s + yenOf(e), 0);
  const totalYen = entries.reduce((s, e) => s + yenOf(e), 0);
  const pendingYen = entries.filter((e) => !e.confirmed).reduce((s, e) => s + yenOf(e), 0);
  const sites = useMemo(() => [...new Set(entries.map((e) => e.site).filter(Boolean))], [entries]);
  const monthly = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) map.set(e.date.slice(0, 7), (map.get(e.date.slice(0, 7)) ?? 0) + yenOf(e));
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 6);
  }, [entries]);
  const maxMonthly = Math.max(1, ...monthly.map((m) => m[1]));
  const add = () => {
    const p = parseFloat(points);
    if (!site.trim() || !Number.isFinite(p) || p <= 0) return;
    const r = parseFloat(rate);
    setEntries((prev) => [...prev, { id: Date.now(), date, site: site.trim(), title: title.trim(), points: p, rate: Number.isFinite(r) && r > 0 ? r : 1, confirmed }]);
    setTitle(""); setPoints("");
  };
  const summaryText = useMemo(() => [
    t("ポイ活記録"),
    `${t("今月の獲得")}：${fmtYen(monthYen)}`,
    `${t("累計の獲得")}：${fmtYen(totalYen)}`,
    `${t("確定待ち")}：${fmtYen(pendingYen)}`,
    `${t("記録件数")}：${fmtN(entries.length)}${t("件")}`,
  ].join("\n"), [monthYen, totalYen, pendingYen, entries.length]);
  return (
    <div className={ROOT}>
      <Head icon="coins" title={t("ポイ活記録")} sub={t("ポイントサイトの獲得ポイントを円換算で記録・集計")} acc="amber" />
      <p className="text-xs text-slate-400">{t("ポイントサイトやアプリで獲得したポイントを記録し、円換算で月別・累計を集計します。1ポイントあたりの円換算レートは案件ごとに変えられます（例：10ポイント=1円のサイトは0.1）。記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={t("今月の獲得")} v={fmtYen(monthYen)} acc="amber" />
        <Kpi k={t("累計の獲得")} v={fmtYen(totalYen)} acc="amber" />
        <Kpi k={t("確定待ち")} v={fmtYen(pendingYen)} acc="amber" />
        <Kpi k={t("利用サイト数")} v={`${fmtN(sites.length)}`} acc="amber" />
      </div>
      {monthly.length > 0 && (
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
          <div className={SECT}>{t("月別の獲得（円換算）")}</div>
          <div className="mt-2 flex flex-col gap-1.5">
            {monthly.map(([m, v]) => (
              <div key={m} className="flex items-center gap-2 text-xs">
                <span className="w-16 shrink-0 text-slate-400">{m}</span>
                <div className="h-3 flex-1 overflow-hidden rounded bg-slate-900/70">
                  <div className="h-full bg-amber-500" style={{ width: `${Math.max(2, (v / maxMonthly) * 100)}%` }} />
                </div>
                <span className="w-20 shrink-0 text-right font-mono">{fmtYen(v)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("獲得を記録")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("日付")}<input className={IN} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className={LBL}>{t("サイト名")}<input className={IN} value={site} placeholder={t("例：モッピー")} onChange={(e) => setSite(e.target.value)} list="poilog-sites" /></label>
          <datalist id="poilog-sites">{sites.map((s) => <option key={s} value={s} />)}</datalist>
          <label className={LBL}>{t("案件名")}<input className={IN} value={title} placeholder={t("例：クレジットカード発行")} onChange={(e) => setTitle(e.target.value)} /></label>
          <label className={LBL}>{t("ポイント数")}<input className={`${IN} w-28`} type="number" min={0} step="any" value={points} onChange={(e) => setPoints(e.target.value)} /></label>
          <label className={LBL}>{t("換算レート（円/pt）")}<input className={`${IN} w-24`} type="number" min={0} step="any" value={rate} onChange={(e) => setRate(e.target.value)} /></label>
          <label className="flex items-center gap-1.5 pb-2 text-xs text-slate-300">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />{t("確定済み")}
          </label>
          <button className={BTN} onClick={add}>{t("追加する")}</button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <CopyBtn text={summaryText} label={t("集計をテキストでコピー")} />
      </div>
      {entries.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button className={`rounded-full px-3 py-1.5 text-xs ring-1 ${!siteFilter ? "bg-amber-600 text-white ring-amber-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setSiteFilter("")}>{t("すべて")}</button>
          {sites.map((s) => (
            <button key={s} className={`rounded-full px-3 py-1.5 text-xs ring-1 ${siteFilter === s ? "bg-amber-600 text-white ring-amber-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setSiteFilter(siteFilter === s ? "" : s)}>{s}</button>
          ))}
          <button className={BTN2} onClick={() => setSortAsc((v) => !v)}>{t("並び替え")}：{t(sortAsc ? "古い順" : "新しい順")}</button>
          <button className={`rounded-full px-3 py-1.5 text-xs ring-1 ${pendingOnly ? "bg-amber-600 text-white ring-amber-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setPendingOnly((v) => !v)}>{t("確定待ち")}</button>
          <span className="text-xs text-slate-400">{fmtN(sorted.length)}{t("件")}</span>
        </div>
      )}
      {sorted.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {sorted.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
              <span className="text-xs text-slate-400">{e.date}</span>
              <span className="text-sm font-semibold">{e.site}</span>
              <span className="flex-1 truncate text-xs text-slate-300">{e.title}</span>
              <button className={`rounded-full px-2 py-0.5 text-[11px] ${e.confirmed ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/40" : "bg-slate-700 text-slate-200"}`} onClick={() => setEntries((prev) => prev.map((x) => (x.id === e.id ? { ...x, confirmed: !x.confirmed } : x)))}>{t(e.confirmed ? "確定済み" : "確定待ち")}</button>
              <span className="font-mono text-sm">{fmtN(e.points)}pt → {fmtYen(yenOf(e))}</span>
              <button className="text-xs text-sky-300" onClick={() => setEntries((prev) => [...prev, { ...e, id: Date.now(), date: todayStr() }])}>{t("複製")}</button>
              <button className="text-rose-400" aria-label={t("削除")} onClick={() => setEntries((prev) => prev.filter((x) => x.id !== e.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
      ) : entries.length === 0 ? (
        <p className="text-xs text-slate-400">{t("記録がまだありません。サイト名とポイント数を入れて追加してください。")}</p>
      ) : null}
    </div>
  );
}

/* ---------------- ふるさと納税シミュレーター ---------------- */
type FamType = "single" | "couple" | "couple1" | "couple2";
const FURU_TABLE: Record<FamType, [number, number][]> = {
  // [給与収入（万円）, 寄付上限の目安（円）] 総務省の簡易目安表のおおよその値
  single: [[300, 28000], [400, 42000], [500, 61000], [600, 77000], [700, 108000], [800, 130000], [900, 151000], [1000, 176000], [1100, 203000], [1200, 229000]],
  couple: [[300, 19000], [400, 33000], [500, 49000], [600, 69000], [700, 86000], [800, 107000], [900, 128000], [1000, 152000], [1100, 178000], [1200, 205000]],
  couple1: [[300, 15000], [400, 29000], [500, 44000], [600, 63000], [700, 78000], [800, 98000], [900, 119000], [1000, 142000], [1100, 167000], [1200, 193000]],
  couple2: [[300, 11000], [400, 25000], [500, 40000], [600, 57000], [700, 72000], [800, 90000], [900, 110000], [1000, 132000], [1100, 156000], [1200, 181000]],
};
function furuEstimate(incomeMan: number, fam: FamType): number {
  const table = FURU_TABLE[fam];
  if (incomeMan <= 0) return 0;
  if (incomeMan <= table[0][0]) return Math.max(0, Math.round((table[0][1] * incomeMan) / table[0][0] / 100) * 100);
  for (let i = 1; i < table.length; i++) {
    if (incomeMan <= table[i][0]) {
      const [x0, y0] = table[i - 1]; const [x1, y1] = table[i];
      return Math.round((y0 + ((y1 - y0) * (incomeMan - x0)) / (x1 - x0)) / 100) * 100;
    }
  }
  const [x0, y0] = table[table.length - 2]; const [x1, y1] = table[table.length - 1];
  return Math.round((y1 + ((y1 - y0) / (x1 - x0)) * (incomeMan - x1)) / 100) * 100;
}
interface FuruDonation { id: number; date: string; place: string; amount: number; memo: string }

export function FurusatoApp() {
  const [income, setIncome] = useState("600");
  const [fam, setFam] = useState<FamType>("single");
  const [donations, setDonations] = useLocal<FuruDonation[]>("webos.furusato.donations.v1", []);
  const [dDate, setDDate] = useState(todayStr());
  const [dPlace, setDPlace] = useState("");
  const [dAmount, setDAmount] = useState("");
  const [dMemo, setDMemo] = useState("");
  const incomeNum = parseFloat(income) || 0;
  const limit = furuEstimate(incomeNum, fam);
  const year = todayStr().slice(0, 4);
  const yearDonations = donations.filter((d) => d.date.startsWith(year));
  const donated = yearDonations.reduce((s, d) => s + d.amount, 0);
  const places = useMemo(() => [...new Set(donations.map((d) => d.place).filter(Boolean))], [donations]);
  const placeTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of yearDonations) map.set(d.place, (map.get(d.place) ?? 0) + d.amount);
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [yearDonations]);
  const remaining = Math.max(0, limit - donated);
  const pct = limit > 0 ? Math.min(100, (donated / limit) * 100) : 0;
  const addDonation = () => {
    const a = parseFloat(dAmount);
    if (!dPlace.trim() || !Number.isFinite(a) || a <= 0) return;
    setDonations((p) => [...p, { id: Date.now(), date: dDate, place: dPlace.trim(), amount: a, memo: dMemo.trim() }]);
    setDPlace(""); setDAmount(""); setDMemo("");
  };
  const summaryText = useMemo(() => [
    t("ふるさと納税シミュレーター"),
    `${t("寄付上限の目安")}：${fmtYen(limit)}`,
    `${t("今年の寄付済み")}：${fmtYen(donated)}`,
    `${t("残りの目安")}：${fmtYen(remaining)}`,
  ].join("\n"), [limit, donated, remaining]);
  const famBtn = (v: FamType, label: string) => (
    <button key={v} className={`rounded-full px-3 py-1.5 text-xs ring-1 ${fam === v ? "bg-emerald-600 text-white ring-emerald-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setFam(v)}>{label}</button>
  );
  return (
    <div className={ROOT}>
      <Head icon="gift" title={t("ふるさと納税シミュレーター")} sub={t("寄付上限の目安と今年の寄付実績・残り枠を管理")} acc="emerald" />
      <p className="text-xs text-slate-400">{t("年収と家族構成から、自己負担2,000円で済む寄付上限の目安を計算します。あわせて今年寄付した自治体と金額を記録すると、残りの目安が分かります。金額は簡易な目安表からの概算で、住宅ローン控除や医療費控除などがある場合は実際の上限が下がります。正確な金額は公式シミュレーターや税理士で確認してください。記録はこの端末に保存されます。")}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("年収（給与収入・万円）")}<input className={`${IN} w-32`} type="number" min={0} step="10" value={income} onChange={(e) => setIncome(e.target.value)} /></label>
        <div className="flex flex-wrap gap-1.5 pb-0.5">
          {famBtn("single", t("独身"))}
          {famBtn("couple", t("夫婦"))}
          {famBtn("couple1", t("夫婦＋扶養1人"))}
          {famBtn("couple2", t("夫婦＋扶養2人"))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Kpi k={t("寄付上限の目安")} v={fmtYen(limit)} acc="emerald" />
        <Kpi k={t("今年の寄付済み")} v={fmtYen(donated)} acc="emerald" />
        <Kpi k={t("残りの目安")} v={fmtYen(remaining)} acc="emerald" />
      </div>
      <div>
        <div className="flex justify-between text-[11px] text-slate-400"><span>{t("上限までの進捗")}</span><span>{pct.toFixed(0)}%</span></div>
        <div className="mt-1 h-3 overflow-hidden rounded bg-slate-900/70">
          <div className={`h-full ${donated > limit && limit > 0 ? "bg-rose-500" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} />
        </div>
        {donated > limit && limit > 0 && <p className="mt-1 text-xs text-rose-300">{t("目安の上限を超えています。超えた分は自己負担になります。")}</p>}
      </div>
      {placeTotals.length > 1 && (
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
          <div className={SECT}>{t("自治体")}・{t("累計")}</div>
          <div className="mt-2 flex flex-col gap-1.5">
            {placeTotals.map(([p, v]) => (
              <div key={p} className="flex items-center gap-2 text-xs">
                <span className="flex-1 truncate text-slate-300">{p}</span>
                <span className="font-mono">{fmtYen(v)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("寄付を記録")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("日付")}<input className={IN} type="date" value={dDate} onChange={(e) => setDDate(e.target.value)} /></label>
          <label className={LBL}>{t("自治体")}<input className={IN} value={dPlace} placeholder={t("例：福岡県久留米市")} onChange={(e) => setDPlace(e.target.value)} list="furusato-places" /></label>
          <datalist id="furusato-places">{places.map((p) => <option key={p} value={p} />)}</datalist>
          <label className={LBL}>{t("金額（円）")}<input className={`${IN} w-32`} type="number" min={0} step="1000" value={dAmount} onChange={(e) => setDAmount(e.target.value)} /></label>
          <label className={LBL}>{t("返礼品メモ")}<input className={IN} value={dMemo} placeholder={t("例：お米10kg")} onChange={(e) => setDMemo(e.target.value)} /></label>
          <button className={BTN} onClick={addDonation}>{t("追加する")}</button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <CopyBtn text={summaryText} label={t("集計をテキストでコピー")} />
      </div>
      {yearDonations.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {[...yearDonations].sort((a, b) => (a.date < b.date ? 1 : -1)).map((d) => (
            <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
              <span className="text-xs text-slate-400">{d.date}</span>
              <span className="text-sm font-semibold">{d.place}</span>
              <span className="flex-1 truncate text-xs text-slate-300">{d.memo}</span>
              <span className="font-mono text-sm">{fmtYen(d.amount)}</span>
              <button className="text-xs text-sky-300" onClick={() => setDonations((p) => [...p, { ...d, id: Date.now(), date: todayStr() }])}>{t("複製")}</button>
              <button className="text-rose-400" aria-label={t("削除")} onClick={() => setDonations((p) => p.filter((x) => x.id !== d.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-400">{t("今年の寄付記録がまだありません。")}</p>
      )}
    </div>
  );
}

/* ---------------- ガチャ記録 ---------------- */
interface GachaEntry { id: number; date: string; game: string; pulls: number; cost: number; got: boolean; memo: string }
interface GachaGame { name: string; ceiling: number; pricePerPull: number }

export function GachalogApp() {
  const [entries, setEntries] = useLocal<GachaEntry[]>("webos.gachalog.entries.v1", []);
  const [games, setGames] = useLocal<GachaGame[]>("webos.gachalog.games.v1", []);
  const [date, setDate] = useState(todayStr());
  const [game, setGame] = useState("");
  const [pulls, setPulls] = useState("10");
  const [cost, setCost] = useState("");
  const [got, setGot] = useState(false);
  const [memo, setMemo] = useState("");
  const [gName, setGName] = useState("");
  const [gCeiling, setGCeiling] = useState("200");
  const [gPrice, setGPrice] = useState("300");
  const thisMonthCost = entries.filter((e) => e.date.startsWith(monthStr())).reduce((s, e) => s + e.cost, 0);
  const totalCost = entries.reduce((s, e) => s + e.cost, 0);
  const totalPulls = entries.reduce((s, e) => s + e.pulls, 0);
  const addEntry = () => {
    const p = parseInt(pulls, 10); const c = parseFloat(cost);
    if (!game.trim() || !Number.isFinite(p) || p <= 0) return;
    setEntries((prev) => [...prev, { id: Date.now(), date, game: game.trim(), pulls: p, cost: Number.isFinite(c) && c > 0 ? c : 0, got, memo: memo.trim() }]);
    if (!games.some((g) => g.name === game.trim())) setGames((prev) => [...prev, { name: game.trim(), ceiling: 0, pricePerPull: 0 }]);
    setMemo(""); setGot(false);
  };
  const addGame = () => {
    const name = gName.trim();
    if (!name || games.some((g) => g.name === name)) return;
    setGames((p) => [...p, { name, ceiling: Math.max(0, parseInt(gCeiling, 10) || 0), pricePerPull: Math.max(0, parseFloat(gPrice) || 0) }]);
    setGName("");
  };
  const sinceLastGot = (name: string) => {
    const list = entries.filter((e) => e.game === name).sort((a, b) => a.id - b.id);
    let acc = 0;
    for (let i = list.length - 1; i >= 0; i--) { if (list[i].got) break; acc += list[i].pulls; }
    return acc;
  };
  const summaryText = useMemo(() => [
    t("ガチャ記録"),
    `${t("今月の課金")}：${fmtYen(thisMonthCost)}`,
    `${t("累計の課金")}：${fmtYen(totalCost)}`,
    `${t("総回数")}：${fmtN(totalPulls)}${t("回")}`,
  ].join("\n"), [thisMonthCost, totalCost, totalPulls]);
  const [gameFilter, setGameFilter] = useState("");
  const sorted = useMemo(() => [...entries].sort((a, b) => (a.date < b.date ? 1 : a.id - b.id)), [entries]);
  const entryGames = useMemo(() => [...new Set(entries.map((e) => e.game).filter(Boolean))], [entries]);
  const filtered = useMemo(() => (gameFilter ? sorted.filter((e) => e.game === gameFilter) : sorted), [sorted, gameFilter]);
  return (
    <div className={ROOT}>
      <Head icon="🎰" title={t("ガチャ記録")} sub={t("回した回数と課金額・天井までの残りを記録")} acc="violet" />
      <p className="text-xs text-slate-400">{t("ゲームごとにガチャの回数と課金額を記録し、今月と累計の課金額を集計します。ゲームに天井（確定までの回数）を登録すると、前回目当てが出てからの回数と、天井までの残り回数・金額の目安が分かります。記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Kpi k={t("今月の課金")} v={fmtYen(thisMonthCost)} acc="violet" />
        <Kpi k={t("累計の課金")} v={fmtYen(totalCost)} acc="violet" />
        <Kpi k={t("総回数")} v={`${fmtN(totalPulls)}${t("回")}`} acc="violet" />
      </div>
      {games.length > 0 && (
        <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
          <div className={SECT}>{t("ゲーム別の状況")}</div>
          <div className="mt-2 flex flex-col gap-1.5">
            {games.map((g) => {
              const list = entries.filter((e) => e.game === g.name);
              const spent = list.reduce((s, e) => s + e.cost, 0);
              const since = sinceLastGot(g.name);
              const remain = g.ceiling > 0 ? Math.max(0, g.ceiling - since) : 0;
              return (
                <div key={g.name} className="rounded-xl bg-slate-900/60 px-3 py-2 ring-1 ring-slate-700">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{g.name}</span>
                    <span className="flex-1 text-xs text-slate-400">{t("累計")} {fmtN(list.reduce((s, e) => s + e.pulls, 0))}{t("回")}・{fmtYen(spent)}</span>
                    <button className="text-rose-400" aria-label={t("削除")} onClick={() => setGames((p) => p.filter((x) => x.name !== g.name))}><LucideGlyph name="x" size={13} /></button>
                  </div>
                  {g.ceiling > 0 ? (
                    <div className="mt-1.5">
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>{t("前回の当たりから")} {fmtN(since)}{t("回")}</span>
                        <span>{t("天井まで")} {t("あと")}{fmtN(remain)}{t("回")}{g.pricePerPull > 0 ? `（${fmtYen(remain * g.pricePerPull)}）` : ""}</span>
                      </div>
                      <div className="mt-1 h-2.5 overflow-hidden rounded bg-slate-800">
                        <div className="h-full bg-violet-500" style={{ width: `${Math.min(100, (since / g.ceiling) * 100)}%` }} />
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1 text-[11px] text-slate-500">{t("天井が未設定です。下のフォームで登録すると残りが分かります。")}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("回した記録を追加")}</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("日付")}<input className={IN} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className={LBL}>{t("ゲーム名")}<input className={IN} value={game} placeholder={t("例：ゲーム名")} onChange={(e) => setGame(e.target.value)} list="gachalog-games" /></label>
          <datalist id="gachalog-games">{games.map((g) => <option key={g.name} value={g.name} />)}</datalist>
          <label className={LBL}>{t("回数")}<input className={`${IN} w-24`} type="number" min={0} step="1" value={pulls} onChange={(e) => setPulls(e.target.value)} /></label>
          <label className={LBL}>{t("課金額（円）")}<input className={`${IN} w-28`} type="number" min={0} step="any" value={cost} onChange={(e) => setCost(e.target.value)} /></label>
          <label className="flex items-center gap-1.5 pb-2 text-xs text-slate-300">
            <input type="checkbox" checked={got} onChange={(e) => setGot(e.target.checked)} />{t("目当てが出た")}
          </label>
          <label className={LBL}>{t("メモ")}<input className={IN} value={memo} onChange={(e) => setMemo(e.target.value)} /></label>
          <button className={BTN} onClick={addEntry}>{t("追加する")}</button>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-700 pt-3">
          <label className={LBL}>{t("ゲームを登録")}<input className={IN} value={gName} placeholder={t("例：ゲーム名")} onChange={(e) => setGName(e.target.value)} /></label>
          <label className={LBL}>{t("天井（回数）")}<input className={`${IN} w-24`} type="number" min={0} step="1" value={gCeiling} onChange={(e) => setGCeiling(e.target.value)} /></label>
          <label className={LBL}>{t("1回あたり（円）")}<input className={`${IN} w-24`} type="number" min={0} step="any" value={gPrice} onChange={(e) => setGPrice(e.target.value)} /></label>
          <button className={BTN2} onClick={addGame}>{t("ゲームを登録")}</button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <CopyBtn text={summaryText} label={t("集計をテキストでコピー")} />
      </div>
      {entryGames.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button className={`rounded-full px-3 py-1.5 text-xs ring-1 ${!gameFilter ? "bg-violet-600 text-white ring-violet-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setGameFilter("")}>{t("すべて")}</button>
          {entryGames.map((g) => (
            <button key={g} className={`rounded-full px-3 py-1.5 text-xs ring-1 ${gameFilter === g ? "bg-violet-600 text-white ring-violet-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setGameFilter(gameFilter === g ? "" : g)}>{g}</button>
          ))}
          <span className="text-xs text-slate-400">{fmtN(filtered.length)}{t("件")}</span>
        </div>
      )}
      {filtered.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {filtered.slice(0, 50).map((e) => (
            <div key={e.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-2 ring-1 ring-slate-700">
              <span className="text-xs text-slate-400">{e.date}</span>
              <span className="text-sm font-semibold">{e.game}</span>
              <span className="flex-1 truncate text-xs text-slate-300">{e.memo}</span>
              <button className={`rounded-full px-2 py-0.5 text-[11px] ${e.got ? "bg-violet-500/20 text-violet-200 ring-1 ring-violet-400/40" : "bg-slate-700 text-slate-200"}`} onClick={() => setEntries((p) => p.map((x) => (x.id === e.id ? { ...x, got: !x.got } : x)))}>{t(e.got ? "当たり" : "目当てが出た")}</button>
              <span className="font-mono text-sm">{fmtN(e.pulls)}{t("回")}・{fmtYen(e.cost)}</span>
              <button className="text-rose-400" aria-label={t("削除")} onClick={() => setEntries((p) => p.filter((x) => x.id !== e.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-400">{t("記録がまだありません。ゲーム名と回数を入れて追加してください。")}</p>
      )}
    </div>
  );
}
