import { useMemo, useState } from "react";
import { NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily23";
import { I18nText } from "../../components/I18nText";

const ACC: Record<string, { chip: string; grad: string }> = {
  sky: { chip: "bg-sky-500/15 text-sky-300 ring-sky-400/40", grad: "from-sky-500/20" },
  rose: { chip: "bg-rose-500/15 text-rose-300 ring-rose-400/40", grad: "from-rose-500/20" },
  emerald: { chip: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/40", grad: "from-emerald-500/20" },
};
function Head({ icon, title, sub, acc }: { icon: string; title: string; sub: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (<div className="flex items-center gap-3"><div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ring-1 ${a.chip}`}><NamedIcon name={icon} size={20} /></div><div className="min-w-0"><div className={H}>{title}</div><div className="truncate text-xs text-slate-400">{sub}</div></div></div>);
}
function Kpi({ k, v, acc }: { k: string; v: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (<div className={`rounded-2xl bg-gradient-to-br ${a.grad} to-transparent bg-slate-800/60 p-3 ring-1 ring-slate-600`}><div className="text-[11px] text-slate-400">{k}</div><div className="mt-0.5 break-all font-mono text-lg font-semibold leading-tight">{v}</div></div>);
}
function CopyBtn({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (<button className={BTN2} onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); } catch { /* clipboard unavailable */ } }}>{ok ? <I18nText jp={"コピーしました"} /> : label}</button>);
}
const fmtN = (n: number) => n.toLocaleString("ja-JP");
const pad2 = (n: number) => String(n).padStart(2, "0");
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };

/* ---------------- 郵便料金計算 ---------------- */
type PostKind = "teikei" | "teikeigai" | "hagaki" | "letterpack-light" | "letterpack-plus";
const TEIKEIGAI: [number, number][] = [[50, 140], [100, 180], [150, 270], [250, 320], [500, 510], [1000, 750], [2000, 1040], [4000, 1350]];
function baseFee(kind: PostKind, weight: number): number | null {
  if (kind === "hagaki") return 85;
  if (kind === "letterpack-light") return weight <= 4000 ? 430 : null;
  if (kind === "letterpack-plus") return weight <= 4000 ? 600 : null;
  if (kind === "teikei") return weight <= 50 ? 110 : null;
  const row = TEIKEIGAI.find(([w]) => weight <= w);
  return row ? row[1] : null;
}
export function PostageApp() {
  const [kind, setKind] = useLocal<PostKind>("webos.postage.kind.v1", "teikei");
  const [weight, setWeight] = useLocal<number>("webos.postage.weight.v1", 25);
  const [qty, setQty] = useLocal<number>("webos.postage.qty.v1", 1);
  const [express, setExpress] = useLocal<boolean>("webos.postage.express.v1", false);
  const [recorded, setRecorded] = useLocal<boolean>("webos.postage.recorded.v1", false);
  const base = baseFee(kind, weight);
  const expressFee = express && base != null ? (weight <= 250 ? 260 : weight <= 1000 ? 360 : weight <= 4000 ? 630 : 0) : 0;
  const recordedFee = recorded ? 210 : 0;
  const unit = base == null ? null : base + expressFee + recordedFee;
  const total = unit == null ? null : unit * Math.max(1, qty);
  const kindLabel: Record<PostKind, string> = { teikei: t("定形郵便"), teikeigai: t("定形外郵便"), hagaki: t("はがき"), "letterpack-light": t("レターパックライト"), "letterpack-plus": t("レターパックプラス") };
  const summary = [t("郵便料金計算"), `${t("種類")}：${kindLabel[kind]}`, `${t("重さ")}：${fmtN(weight)}g × ${fmtN(qty)}${t("通")}`, unit == null ? t("この重さでは送れません") : `${t("1通")}：${fmtN(unit)}${t("円")} / ${t("合計")}：${fmtN(total ?? 0)}${t("円")}`].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="mail" title={t("郵便料金計算")} sub={t("種類と重さから郵便料金の目安を計算")} acc="sky" />
      <p className="text-xs text-slate-400">{t("郵便物の種類と重さを選ぶと、料金の目安と速達・特定記録を足した合計が分かります。料金は2024年10月改定の目安です。正確な料金は郵便局で確認してください。設定はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("基本料金")} v={base == null ? "—" : `${fmtN(base)}${t("円")}`} acc="sky" />
        <Kpi k={t("1通の料金")} v={unit == null ? "—" : `${fmtN(unit)}${t("円")}`} acc="emerald" />
        <Kpi k={t("合計")} v={total == null ? "—" : `${fmtN(total)}${t("円")}`} acc="rose" />
      </div>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(kindLabel) as PostKind[]).map((k) => (<button key={k} className={kind === k ? BTN : BTN2} onClick={() => setKind(k)}>{kindLabel[k]}</button>))}
      </div>
      <div className="flex flex-wrap gap-3">
        <label className={LBL}>{t("重さ（g）")}<input className={IN} type="number" min={1} max={10000} value={weight} onChange={(e) => setWeight(Math.max(1, parseInt(e.target.value) || 1))} /></label>
        <label className={LBL}>{t("通数")}<input className={IN} type="number" min={1} max={999} value={qty} onChange={(e) => setQty(Math.max(1, parseInt(e.target.value) || 1))} /></label>
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-1"><input type="checkbox" checked={express} onChange={(e) => setExpress(e.target.checked)} />{t("速達を追加")}{expressFee ? `（+${fmtN(expressFee)}${t("円")}）` : ""}</label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={recorded} onChange={(e) => setRecorded(e.target.checked)} />{t("特定記録を追加")}（+210{t("円")}）</label>
      </div>
      {base == null && <p className="rounded-xl bg-rose-500/15 p-3 text-sm text-rose-200 ring-1 ring-rose-400/40">{t("この重さでは、この種類では送れません。種類を変えるか、ゆうパック等の利用を検討してください。")}</p>}
      <div>
        <div className={LBL}>{t("定形外の料金表（目安）")}</div>
        <div className="flex flex-wrap gap-1 text-xs">{TEIKEIGAI.map(([w, f]) => (<span key={w} className={`rounded-full px-2 py-1 ring-1 ${kind === "teikeigai" && weight <= w && (TEIKEIGAI[TEIKEIGAI.findIndex((x) => x[0] === w) - 1]?.[0] ?? 0) < weight ? "bg-sky-500/20 ring-sky-400/50" : "bg-slate-800/60 ring-slate-600"}`}>{fmtN(w)}g：{fmtN(f)}{t("円")}</span>))}</div>
      </div>
      <CopyBtn text={summary} label={t("結果をコピー")} />
    </div>
  );
}

/* ---------------- カラオケ持ち歌帳 ---------------- */
interface Song { id: number; title: string; artist: string; keyShift: number; score: number; genre: string }
export function KaraokelistApp() {
  const [songs, setSongs] = useLocal<Song[]>("webos.karaokelist.songs.v1", []);
  const [form, setForm] = useState({ title: "", artist: "", keyShift: 0, score: 0, genre: "" });
  const [filter, setFilter] = useState("");
  const [picked, setPicked] = useState<Song | null>(null);
  const shown = useMemo(() => songs.filter((s) => !filter || `${s.title} ${s.artist} ${s.genre}`.includes(filter)), [songs, filter]);
  const avg = songs.length ? Math.round((songs.reduce((a, s) => a + (s.score || 0), 0) / songs.filter((s) => s.score > 0).length || 0) * 10) / 10 : 0;
  const best = songs.length ? songs.reduce((a, s) => (s.score > a.score ? s : a), songs[0]) : null;
  const add = () => { if (!form.title.trim()) return; setSongs((p) => [...p, { id: Date.now(), title: form.title.trim(), artist: form.artist.trim(), keyShift: form.keyShift, score: Math.max(0, Math.min(100, form.score)), genre: form.genre.trim() }]); setForm({ title: "", artist: "", keyShift: 0, score: 0, genre: "" }); };
  const pickRandom = () => { if (!shown.length) return; setPicked(shown[Math.floor(Math.random() * shown.length)]); };
  const summary = [t("カラオケ持ち歌帳"), ...songs.map((s) => `・${s.title} / ${s.artist || "—"}（${t("キー")} ${s.keyShift > 0 ? "+" : ""}${s.keyShift}${s.score ? `、${fmtN(s.score)}${t("点")}` : ""}）`)].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="mic" title={t("カラオケ持ち歌帳")} sub={t("持ち歌・キー・最高点を記録して次の一曲を決める")} acc="rose" />
      <p className="text-xs text-slate-400">{t("歌える曲をキー調整と点数つきで記録します。絞り込みとランダム選曲で、次に歌う曲をすぐ決められます。記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("登録曲数")} v={`${fmtN(songs.length)} ${t("曲")}`} acc="rose" />
        <Kpi k={t("平均点")} v={avg ? `${fmtN(avg)} ${t("点")}` : "—"} acc="sky" />
        <Kpi k={t("最高点の曲")} v={best && best.score ? `${best.title}（${fmtN(best.score)}${t("点")}）` : "—"} acc="emerald" />
      </div>
      <div className="flex flex-wrap gap-2">
        <input className={IN} placeholder={t("曲名・歌手・ジャンルで絞り込み")} value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button className={BTN} onClick={pickRandom} disabled={!shown.length}>{t("次の一曲をランダムで決める")}</button>
      </div>
      {picked && <div className="rounded-2xl bg-rose-500/15 p-3 ring-1 ring-rose-400/40"><div className="text-xs text-slate-300">{t("次はこれ！")}</div><div className="font-semibold">{picked.title} / {picked.artist || "—"}（{t("キー")} {picked.keyShift > 0 ? "+" : ""}{picked.keyShift}）</div></div>}
      <div className="space-y-2">
        {shown.map((s) => (
          <div key={s.id} className="flex items-center justify-between gap-2 rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-600">
            <div className="min-w-0"><div className="truncate font-semibold">{s.title}</div><div className="text-xs text-slate-400">{s.artist || "—"}{s.genre ? ` ・ ${s.genre}` : ""} ・ {t("キー")} {s.keyShift > 0 ? "+" : ""}{s.keyShift}</div></div>
            <div className="flex shrink-0 items-center gap-2">{s.score > 0 && <span className="font-mono font-semibold">{fmtN(s.score)}{t("点")}</span>}<button className={BTN2} onClick={() => setSongs((p) => p.filter((x) => x.id !== s.id))}>{t("削除")}</button></div>
          </div>
        ))}
        {songs.length === 0 && <p className="text-xs text-slate-400">{t("まだ曲がありません。下のフォームから持ち歌を追加してください。")}</p>}
      </div>
      <div>
        <div className={LBL}>{t("持ち歌を追加")}</div>
        <div className="flex flex-wrap gap-2">
          <input className={IN} placeholder={t("曲名")} value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
          <input className={IN} placeholder={t("歌手")} value={form.artist} onChange={(e) => setForm((f) => ({ ...f, artist: e.target.value }))} />
          <input className={IN} placeholder={t("ジャンル")} value={form.genre} onChange={(e) => setForm((f) => ({ ...f, genre: e.target.value }))} />
          <label className="flex items-center gap-1 text-xs">{t("キー")}<input className={IN} type="number" min={-6} max={6} value={form.keyShift} onChange={(e) => setForm((f) => ({ ...f, keyShift: Math.max(-6, Math.min(6, parseInt(e.target.value) || 0)) }))} /></label>
          <label className="flex items-center gap-1 text-xs">{t("点数")}<input className={IN} type="number" min={0} max={100} value={form.score} onChange={(e) => setForm((f) => ({ ...f, score: parseInt(e.target.value) || 0 }))} /></label>
          <button className={BTN} onClick={add}>{t("追加")}</button>
        </div>
      </div>
      <CopyBtn text={summary} label={t("持ち歌リストをコピー")} />
    </div>
  );
}

/* ---------------- 麻雀点数計算 ---------------- */
interface MjLog { id: number; date: string; text: string; points: number }
const ceil100 = (n: number) => Math.ceil(n / 100) * 100;
function mjCalc(han: number, fu: number, dealer: boolean, tsumo: boolean): { label: string; total: number; detail: string } {
  let base: number; let label = "";
  if (han >= 13) { base = 8000; label = t("役満"); }
  else if (han >= 11) { base = 6000; label = t("三倍満"); }
  else if (han >= 8) { base = 4000; label = t("倍満"); }
  else if (han >= 6) { base = 3000; label = t("跳満"); }
  else if (han >= 5) { base = 2000; label = t("満貫"); }
  else {
    base = fu * Math.pow(2, han + 2);
    if (base > 2000) { base = 2000; label = t("満貫"); }
  }
  if (!tsumo) { const total = ceil100(base * (dealer ? 6 : 4)); return { label, total, detail: `${fmtN(total)} ${dealer ? t("オール") : ""}`.trim() }; }
  if (dealer) { const each = ceil100(base * 2); return { label, total: each * 3, detail: `${fmtN(each)} ${t("オール")}` }; }
  const dealerPays = ceil100(base * 2); const otherPays = ceil100(base);
  return { label, total: dealerPays + otherPays * 2, detail: `${fmtN(otherPays)} / ${fmtN(dealerPays)}` };
}
export function MahjongscoreApp() {
  const [han, setHan] = useLocal<number>("webos.mahjongscore.han.v1", 3);
  const [fu, setFu] = useLocal<number>("webos.mahjongscore.fu.v1", 40);
  const [dealer, setDealer] = useLocal<boolean>("webos.mahjongscore.dealer.v1", false);
  const [tsumo, setTsumo] = useLocal<boolean>("webos.mahjongscore.tsumo.v1", false);
  const [logs, setLogs] = useLocal<MjLog[]>("webos.mahjongscore.logs.v1", []);
  const r = mjCalc(han, fu, dealer, tsumo);
  const resultText = `${han}${t("翻")}${han < 5 ? ` ${fu}${t("符")}` : ""} ・ ${dealer ? t("親") : t("子")} ・ ${tsumo ? t("ツモ") : t("ロン")}：${r.label ? `${r.label} ` : ""}${fmtN(r.total)}${t("点")}（${r.detail}）`;
  const summary = [t("麻雀点数計算"), resultText, ...logs.slice(0, 10).map((l) => `・${l.date}：${l.text}`)].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="trophy" title={t("麻雀点数計算")} sub={t("翻と符から点数と支払いをすぐ計算")} acc="emerald" />
      <p className="text-xs text-slate-400">{t("翻・符・親子・ロン／ツモを選ぶと、点数と支払いの内訳を表示します。5翻以上は符を使いません。計算結果は履歴に残せます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("役の大きさ")} v={r.label || "—"} acc="emerald" />
        <Kpi k={t("合計点")} v={`${fmtN(r.total)} ${t("点")}`} acc="sky" />
        <Kpi k={t("支払い")} v={r.detail} acc="rose" />
      </div>
      <div>
        <div className={LBL}>{t("翻")}</div>
        <div className="flex flex-wrap gap-1">{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((h) => (<button key={h} className={han === h ? BTN : BTN2} onClick={() => setHan(h)}>{h === 13 ? `${h}+` : h}</button>))}</div>
      </div>
      {han < 5 && (<div><div className={LBL}>{t("符")}</div><div className="flex flex-wrap gap-1">{[20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110].map((f) => (<button key={f} className={fu === f ? BTN : BTN2} onClick={() => setFu(f)}>{f}</button>))}</div></div>)}
      <div className="flex flex-wrap gap-2">
        <button className={dealer ? BTN : BTN2} onClick={() => setDealer(true)}>{t("親")}</button>
        <button className={!dealer ? BTN : BTN2} onClick={() => setDealer(false)}>{t("子")}</button>
        <button className={tsumo ? BTN : BTN2} onClick={() => setTsumo(true)}>{t("ツモ")}</button>
        <button className={!tsumo ? BTN : BTN2} onClick={() => setTsumo(false)}>{t("ロン")}</button>
        <button className={BTN2} onClick={() => setLogs((p) => [{ id: Date.now(), date: todayStr(), text: resultText, points: r.total }, ...p].slice(0, 30))}>{t("履歴に残す")}</button>
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 font-semibold ring-1 ring-slate-600">{resultText}</div>
      {logs.length > 0 && (<div><div className={LBL}>{t("履歴")}</div><div className="space-y-1 text-xs">{logs.slice(0, 10).map((l) => (<div key={l.id} className="flex justify-between gap-2 rounded-lg bg-slate-800/50 px-2 py-1 ring-1 ring-slate-700"><span className="text-slate-400">{l.date}</span><span className="truncate">{l.text}</span></div>))}</div></div>)}
      <CopyBtn text={summary} label={t("結果をコピー")} />
    </div>
  );
}
