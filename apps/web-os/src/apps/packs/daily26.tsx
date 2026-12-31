import { useMemo, useState } from "react";
import { NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, CARD, H, IN, LBL, MUTED, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily26";
import { I18nText } from "../../components/I18nText";

/* 2026-12-27 日次追加の3本（EV航続・充電／パン生地配合／福袋損得）。全て端末内計算＋localStorage保存。 */

const ACC: Record<string, string> = {
  emerald: "bg-emerald-500/15 text-emerald-600 ring-emerald-400/40 dark:text-emerald-300",
  amber: "bg-amber-500/15 text-amber-600 ring-amber-400/40 dark:text-amber-300",
  rose: "bg-rose-500/15 text-rose-600 ring-rose-400/40 dark:text-rose-300",
};
function Head({ icon, title, sub, acc }: { icon: string; title: string; sub: string; acc: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ring-1 ${ACC[acc] ?? ACC.emerald}`}>
        <NamedIcon name={icon} size={20} />
      </div>
      <div className="min-w-0"><div className={H}>{title}</div><div className="truncate text-xs text-slate-500 dark:text-slate-400">{sub}</div></div>
    </div>
  );
}
function Kpi({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-2xl bg-white p-3 ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{k}</div>
      <div className="mt-0.5 break-all font-mono text-lg font-semibold leading-tight">{v}</div>
    </div>
  );
}
function CopyBtn({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button className={BTN2} onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); } catch { /* clipboard unavailable */ } }}>
      {ok ? <I18nText jp={"コピーしました"} /> : t("結果をコピー")}
    </button>
  );
}
const fmtN = (n: number) => Math.round(n).toLocaleString("ja-JP");
const yen = (n: number) => `${fmtN(n)}${t("円")}`;
const num = (v: string, fallback: number) => { const n = parseFloat(v); return Number.isFinite(n) ? n : fallback; };
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
function Field({ label, value, set, min, max, step }: { label: string; value: number; set: (n: number) => void; min?: number; max?: number; step?: number }) {
  return (
    <label className={LBL}>{label}
      <input className={IN} type="number" min={min} max={max} step={step ?? 1} value={value}
        onChange={(e) => set(clamp(num(e.target.value, value), min ?? -1e9, max ?? 1e9))} />
    </label>
  );
}

/* ---------------- EV航続・充電計算 ---------------- */
// 外気温による航続の目安係数（暖房・電池特性で冬は短くなる）
const tempFactor = (c: number) => (c >= 20 ? 1 : c >= 10 ? 0.95 : c >= 0 ? 0.88 : c >= -10 ? 0.78 : 0.68);
interface EvLog { id: string; at: string; text: string }
export function EvrangeApp() {
  const [cap, setCap] = useLocal("webos.evrange.cap.v1", 40);
  const [eff, setEff] = useLocal("webos.evrange.eff.v1", 7);
  const [cur, setCur] = useLocal("webos.evrange.cur.v1", 80);
  const [target, setTarget] = useLocal("webos.evrange.target.v1", 100);
  const [kw, setKw] = useLocal("webos.evrange.kw.v1", 50);
  const [temp, setTemp] = useLocal("webos.evrange.temp.v1", 10);
  const [trip, setTrip] = useLocal("webos.evrange.trip.v1", 150);
  const [logs, setLogs] = useLocal<EvLog[]>("webos.evrange.logs.v1", []);
  const f = tempFactor(temp);
  const fullRange = cap * eff * f;
  const curRange = (fullRange * cur) / 100;
  const needKwh = Math.max(0, (cap * (target - cur)) / 100);
  // 充電効率90%、80%超は速度低下として実効出力を半分に見る目安
  const chargeHours = kw > 0 ? needKwh / (kw * 0.9) * (target > 80 && cur < 80 ? 1.25 : target > 80 ? 1.8 : 1) : 0;
  const tripUsePct = fullRange > 0 ? (trip / fullRange) * 100 : 0;
  const remainPct = cur - tripUsePct;
  const stops = curRange > 0 && trip > curRange ? Math.ceil((trip - curRange) / Math.max(1, fullRange * 0.7)) : 0;
  const summary = [
    t("EV航続・充電計算"),
    `${t("満充電の航続目安")} ${fmtN(fullRange)}km / ${t("現在の航続目安")} ${fmtN(curRange)}km（${cur}%・${temp}℃）`,
    `${t("充電量")} ${needKwh.toFixed(1)}kWh / ${t("充電時間の目安")} ${chargeHours.toFixed(1)}${t("時間")}`,
    `${t("走行距離")} ${fmtN(trip)}km → ${t("到着時の残量目安")} ${remainPct.toFixed(0)}%`,
  ].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="zap" title={t("EV航続・充電計算")} sub={t("電池容量と電費・気温から航続距離と充電時間を計算")} acc="emerald" />
      <p className={MUTED}>{t("電池容量・電費・外気温から航続距離の目安を、充電器の出力から充電時間の目安を計算します。冬は暖房などで航続が短くなる分を係数で見込んでいます。実際の航続は速度やエアコンで変わるため目安として使ってください。入力はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("現在の航続目安")} v={`${fmtN(curRange)}km`} />
        <Kpi k={t("満充電の航続目安")} v={`${fmtN(fullRange)}km`} />
        <Kpi k={t("充電時間の目安")} v={`${chargeHours.toFixed(1)}${t("時間")}`} />
      </div>
      <div className={CARD}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Field label={t("電池容量（kWh）")} value={cap} set={setCap} min={1} max={300} step={0.5} />
          <Field label={t("電費（km/kWh）")} value={eff} set={setEff} min={1} max={20} step={0.1} />
          <Field label={t("外気温（℃）")} value={temp} set={setTemp} min={-30} max={45} />
          <Field label={t("現在の残量（%）")} value={cur} set={setCur} min={0} max={100} />
          <Field label={t("充電目標（%）")} value={target} set={setTarget} min={0} max={100} />
          <Field label={t("充電器の出力（kW）")} value={kw} set={setKw} min={1} max={400} step={0.5} />
          <Field label={t("走行距離（km）")} value={trip} set={setTrip} min={0} max={5000} step={10} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {[3, 6, 50, 90].map((p) => (
            <button key={p} className={BTN2} onClick={() => setKw(p)}>{p}kW</button>
          ))}
        </div>
      </div>
      <div className={CARD}>
        <ul className="flex flex-col gap-1 text-sm">
          <li>{t("気温による航続係数")}：{Math.round(f * 100)}%</li>
          <li>{t("充電量")}：{needKwh.toFixed(1)}kWh</li>
          <li>{t("走行距離")} {fmtN(trip)}km → {t("到着時の残量目安")} {remainPct.toFixed(0)}%</li>
          <li>{stops > 0 ? `${t("途中の充電回数の目安")}：${stops}${t("回")}` : t("充電なしで走れる計算です")}</li>
        </ul>
        {remainPct < 10 && <p className="mt-2 rounded-xl bg-amber-500/15 p-3 text-sm text-amber-700 ring-1 ring-amber-400/40 dark:text-amber-200">{t("到着時の残量が10%を切る計算です。途中の充電か出発前の充電を検討してください。")}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={() => setLogs([{ id: uid(), at: new Date().toLocaleString("ja-JP"), text: summary.replace(/\n/g, " / ") }, ...logs].slice(0, 30))}>{t("この計算を記録")}</button>
        <CopyBtn text={summary} />
        {logs.length > 0 && <button className={BTN2} onClick={() => setLogs([])}>{t("記録を全て消す")}</button>}
      </div>
      {logs.length > 0 && (
        <div className={CARD}><ul className="flex flex-col gap-2 text-sm">
          {logs.map((l) => (
            <li key={l.id} className="flex items-start justify-between gap-2">
              <span><span className={MUTED}>{l.at}</span><br />{l.text}</span>
              <button className={BTN2} onClick={() => setLogs(logs.filter((x) => x.id !== l.id))}>{t("削除")}</button>
            </li>
          ))}
        </ul></div>
      )}
    </div>
  );
}

/* ---------------- パン生地配合計算（ベーカーズ%） ---------------- */
interface Recipe { id: string; name: string; flour: number; water: number; salt: number; yeast: number; sugar: number; butter: number; loaves: number }
const PRESETS: Omit<Recipe, "id" | "name" | "flour" | "loaves">[] = [
  { water: 65, salt: 2, yeast: 1.2, sugar: 5, butter: 5 },
  { water: 70, salt: 2, yeast: 0.8, sugar: 0, butter: 0 },
  { water: 55, salt: 1.8, yeast: 1.5, sugar: 12, butter: 40 },
  { water: 62, salt: 2.2, yeast: 0.6, sugar: 2, butter: 2 },
];
const PRESET_NAMES = ["食パン", "バゲット", "ブリオッシュ", "ピザ生地"];
export function BakerspercentApp() {
  const [flour, setFlour] = useLocal("webos.bakers.flour.v1", 300);
  const [water, setWater] = useLocal("webos.bakers.water.v1", 65);
  const [salt, setSalt] = useLocal("webos.bakers.salt.v1", 2);
  const [yeast, setYeast] = useLocal("webos.bakers.yeast.v1", 1.2);
  const [sugar, setSugar] = useLocal("webos.bakers.sugar.v1", 5);
  const [butter, setButter] = useLocal("webos.bakers.butter.v1", 5);
  const [loaves, setLoaves] = useLocal("webos.bakers.loaves.v1", 1);
  const [targetTotal, setTargetTotal] = useState(0);
  const [recipes, setRecipes] = useLocal<Recipe[]>("webos.bakers.recipes.v1", []);
  const [name, setName] = useState("");
  const rows = [
    { label: "強力粉", pct: 100 }, { label: "水", pct: water }, { label: "塩", pct: salt },
    { label: "ドライイースト", pct: yeast }, { label: "砂糖", pct: sugar }, { label: "バター", pct: butter },
  ];
  const totalPct = rows.reduce((s, r) => s + r.pct, 0);
  const total = (flour * totalPct) / 100;
  const summary = [
    t("パン生地配合計算"),
    ...rows.map((r) => `${t(r.label)} ${fmtN((flour * r.pct) / 100)}g（${r.pct}%）`),
    `${t("生地の合計")} ${fmtN(total)}g / ${loaves}${t("個")} → 1${t("個あたり")} ${fmtN(total / Math.max(1, loaves))}g`,
  ].join("\n");
  const applyPreset = (i: number) => {
    const p = PRESETS[i]; setWater(p.water); setSalt(p.salt); setYeast(p.yeast); setSugar(p.sugar); setButter(p.butter);
  };
  return (
    <div className={ROOT}>
      <Head icon="chef-hat" title={t("パン生地配合計算")} sub={t("粉を100%とした割合（ベーカーズ%）で材料の重さを計算")} acc="amber" />
      <p className={MUTED}>{t("粉の重さを100%として、水・塩・イーストなどの割合から各材料のグラム数を計算します。作りたい生地の合計から粉の量を逆算したり、配合を名前つきで保存したりできます。入力はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("生地の合計")} v={`${fmtN(total)}g`} />
        <Kpi k={t("1個あたり")} v={`${fmtN(total / Math.max(1, loaves))}g`} />
        <Kpi k={t("加水率")} v={`${water}%`} />
      </div>
      <div className="flex flex-wrap gap-2">
        {PRESET_NAMES.map((n, i) => <button key={n} className={BTN2} onClick={() => applyPreset(i)}>{t(n)}</button>)}
      </div>
      <div className={CARD}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Field label={t("粉（g）")} value={flour} set={setFlour} min={10} max={10000} step={10} />
          <Field label={t("水（%）")} value={water} set={setWater} min={30} max={120} step={0.5} />
          <Field label={t("塩（%）")} value={salt} set={setSalt} min={0} max={5} step={0.1} />
          <Field label={t("ドライイースト（%）")} value={yeast} set={setYeast} min={0} max={5} step={0.1} />
          <Field label={t("砂糖（%）")} value={sugar} set={setSugar} min={0} max={40} step={0.5} />
          <Field label={t("バター（%）")} value={butter} set={setButter} min={0} max={80} step={0.5} />
          <Field label={t("個数")} value={loaves} set={setLoaves} min={1} max={100} />
          <Field label={t("生地の合計から逆算（g）")} value={targetTotal} set={setTargetTotal} min={0} max={50000} step={10} />
        </div>
        {targetTotal > 0 && (
          <button className={`${BTN} mt-3`} onClick={() => setFlour(Math.round((targetTotal * 100) / totalPct))}>
            {t("この合計になる粉の量に合わせる")}（{fmtN((targetTotal * 100) / totalPct)}g）
          </button>
        )}
      </div>
      <div className={CARD}>
        <ul className="flex flex-col gap-1 text-sm">
          {rows.map((r) => (
            <li key={r.label} className="flex justify-between gap-2">
              <span>{t(r.label)}<span className={MUTED}> {r.pct}%</span></span>
              <span className="font-mono font-semibold">{fmtN((flour * r.pct) / 100)}g</span>
            </li>
          ))}
        </ul>
        {water >= 80 && <p className="mt-2 rounded-xl bg-amber-500/15 p-3 text-sm text-amber-700 ring-1 ring-amber-400/40 dark:text-amber-200">{t("加水率80%以上は扱いにくい生地です。水は少しずつ加えてください。")}</p>}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("配合の名前")}<input className={IN} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("例：いつもの食パン")} /></label>
        <button className={BTN} onClick={() => { setRecipes([{ id: uid(), name: name.trim() || t("名前なし"), flour, water, salt, yeast, sugar, butter, loaves }, ...recipes].slice(0, 30)); setName(""); }}>{t("配合を保存")}</button>
        <CopyBtn text={summary} />
      </div>
      {recipes.length > 0 && (
        <div className={CARD}><ul className="flex flex-col gap-2 text-sm">
          {recipes.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{r.name}<span className={MUTED}> {t("粉")}{r.flour}g・{t("水")}{r.water}%</span></span>
              <span className="flex gap-2">
                <button className={BTN2} onClick={() => { setFlour(r.flour); setWater(r.water); setSalt(r.salt); setYeast(r.yeast); setSugar(r.sugar); setButter(r.butter); setLoaves(r.loaves); }}>{t("読み込む")}</button>
                <button className={BTN2} onClick={() => setRecipes(recipes.filter((x) => x.id !== r.id))}>{t("削除")}</button>
              </span>
            </li>
          ))}
        </ul></div>
      )}
    </div>
  );
}

/* ---------------- 福袋損得計算 ---------------- */
interface BagItem { id: string; name: string; retail: number; useRate: number; qty: number }
export function FukubukuroApp() {
  const [price, setPrice] = useLocal("webos.fukubukuro.price.v1", 10000);
  const [items, setItems] = useLocal<BagItem[]>("webos.fukubukuro.items.v1", []);
  const [name, setName] = useState("");
  const [retail, setRetail] = useState(3000);
  const [useRate, setUseRate] = useState(80);
  const totalRetail = items.reduce((s, i) => s + i.retail * i.qty, 0);
  const myValue = items.reduce((s, i) => s + (i.retail * i.useRate * i.qty) / 100, 0);
  const diff = myValue - price;
  const breakEven = totalRetail > 0 ? (price / totalRetail) * 100 : 0;
  const verdict = items.length === 0 ? "" : diff >= 0 ? t("自分で使う価値でも元が取れる計算です") : t("定価では得でも、自分で使う価値では割高な計算です");
  const summary = useMemo(() => [
    t("福袋損得計算"),
    ...items.map((i) => `${i.name || t("名前なし")} ${yen(i.retail)}×${i.qty}（${t("使う価値")}${i.useRate}%）`),
    `${t("福袋の価格")} ${yen(price)} / ${t("中身の定価合計")} ${yen(totalRetail)} / ${t("自分で使う価値")} ${yen(myValue)}`,
    `${t("差額")} ${diff >= 0 ? "+" : ""}${yen(diff)}`,
  ].join("\n"), [items, price, totalRetail, myValue, diff]);
  return (
    <div className={ROOT}>
      <Head icon="shopping-bag" title={t("福袋損得計算")} sub={t("定価合計だけでなく、自分で使う価値でも損得を計算")} acc="rose" />
      <p className={MUTED}>{t("福袋の価格と中身（定価・個数・自分で使う価値の割合）を入れると、定価合計と「自分にとっての価値」の両方で損得が分かります。使わない物は割合を低くしてください。入力はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("中身の定価合計")} v={yen(totalRetail)} />
        <Kpi k={t("自分で使う価値")} v={yen(myValue)} />
        <Kpi k={t("差額")} v={`${diff >= 0 ? "+" : ""}${yen(diff)}`} />
      </div>
      {verdict && <p className={`rounded-xl p-3 text-sm ring-1 ${diff >= 0 ? "bg-emerald-500/15 text-emerald-700 ring-emerald-400/40 dark:text-emerald-200" : "bg-rose-500/15 text-rose-700 ring-rose-400/40 dark:text-rose-200"}`}>{verdict}</p>}
      <div className={CARD}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Field label={t("福袋の価格（円）")} value={price} set={setPrice} min={0} max={1000000} step={500} />
          <label className={LBL}>{t("中身の名前")}<input className={IN} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("例：コート")} /></label>
          <Field label={t("定価（円）")} value={retail} set={setRetail} min={0} max={1000000} step={100} />
          <Field label={t("使う価値（%）")} value={useRate} set={setUseRate} min={0} max={100} step={5} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className={BTN} onClick={() => { setItems([...items, { id: uid(), name: name.trim(), retail, useRate, qty: 1 }]); setName(""); }}>{t("中身を追加")}</button>
          <CopyBtn text={summary} />
          {items.length > 0 && <button className={BTN2} onClick={() => setItems([])}>{t("中身を全て消す")}</button>}
        </div>
        {totalRetail > 0 && <p className={`${MUTED} mt-2`}>{t("元が取れる使う価値の割合")}：{breakEven.toFixed(0)}%{t("以上")}</p>}
      </div>
      {items.length === 0 ? <p className={MUTED}>{t("まだ中身がありません。買う前は予想で、買った後は実際の中身で入れてみてください。")}</p> : (
        <div className={CARD}><ul className="flex flex-col gap-2 text-sm">
          {items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1">{i.name || t("名前なし")}<span className={MUTED}> {yen(i.retail)}・{t("使う価値")}{i.useRate}%</span></span>
              <button className={BTN2} onClick={() => setItems(items.map((x) => (x.id === i.id ? { ...x, qty: Math.max(1, x.qty - 1) } : x)))}>-</button>
              <span className="font-mono">{i.qty}</span>
              <button className={BTN2} onClick={() => setItems(items.map((x) => (x.id === i.id ? { ...x, qty: Math.min(99, x.qty + 1) } : x)))}>+</button>
              <span className="font-mono font-semibold">{yen((i.retail * i.useRate * i.qty) / 100)}</span>
              <button className={BTN2} onClick={() => setItems(items.filter((x) => x.id !== i.id))}>{t("削除")}</button>
            </li>
          ))}
        </ul></div>
      )}
    </div>
  );
}
