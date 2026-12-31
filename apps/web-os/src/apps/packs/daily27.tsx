import { useMemo, useState } from "react";
import { NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, CARD, H, IN, LBL, MUTED, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily27";

/* 2026-12-29 日次追加の3本（解凍時間／水道凍結／年越しそば量）。全て端末内計算＋localStorage保存。数値は目安として明示する。 */

const ACC: Record<string, string> = {
  sky: "bg-sky-500/15 text-sky-600 ring-sky-400/40 dark:text-sky-300",
  cyan: "bg-cyan-500/15 text-cyan-600 ring-cyan-400/40 dark:text-cyan-300",
  amber: "bg-amber-500/15 text-amber-600 ring-amber-400/40 dark:text-amber-300",
};
function Head({ icon, title, sub, acc }: { icon: string; title: string; sub: string; acc: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ring-1 ${ACC[acc] ?? ACC.sky}`}>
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
      {ok ? t("コピーしました") : t("結果をコピー")}
    </button>
  );
}
const fmtN = (n: number) => Math.round(n).toLocaleString("ja-JP");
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
function Sel({ label, value, set, options }: { label: string; value: string; set: (v: string) => void; options: [string, string][] }) {
  return (
    <label className={LBL}>{label}
      <select className={IN} value={value} onChange={(e) => set(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}
interface Log { id: string; at: string; text: string }
function LogBox({ logs, clear }: { logs: Log[]; clear: () => void }) {
  if (!logs.length) return null;
  return (
    <div className={CARD}>
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-semibold">{t("記録")}</div>
        <button className={BTN2} onClick={clear}>{t("記録を消す")}</button>
      </div>
      <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
        {logs.slice(0, 8).map((l) => <li key={l.id} className="break-all">{l.at} — {l.text}</li>)}
      </ul>
    </div>
  );
}
const nowStamp = () => new Date().toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

/* ---------------- 解凍時間計算 ---------------- */
// 冷蔵庫解凍の目安（時間/kg、厚さ3cm基準）。塊肉は約11時間/kg（2.3kgで約24時間）という一般的な目安に合わせた。
const THAW_BASE: Record<string, number> = { block: 11, sliced: 4, fish: 8, rice: 3, veg: 5 };
const THAW_METHOD: Record<string, number> = { fridge: 1, water: 0.11, room: 0.35 };
export function ThawtimeApp() {
  const [kind, setKind] = useLocal("webos.thawtime.kind.v1", "block");
  const [method, setMethod] = useLocal("webos.thawtime.method.v1", "fridge");
  const [grams, setGrams] = useLocal("webos.thawtime.grams.v1", 500);
  const [thick, setThick] = useLocal("webos.thawtime.thick.v1", 4);
  const [logs, setLogs] = useLocal<Log[]>("webos.thawtime.logs.v1", []);
  const hours = useMemo(() => {
    const base = (THAW_BASE[kind] ?? 8) * (grams / 1000) * Math.pow(clamp(thick, 0.5, 12) / 3, 0.7);
    if (method === "micro") return Math.max(1, (grams / 100) * 1.2) / 60; // 100gあたり約1.2分の目安
    const scaled = base * (THAW_METHOD[method] ?? 1);
    // 流水は薄切りでも最低限の時間がかかる（約0.5〜1.0時間/kgを下限に）
    if (method === "water") return Math.max(scaled, (grams / 1000) * (kind === "sliced" ? 0.5 : 1.0));
    return scaled;
  }, [kind, method, grams, thick]);
  const lo = hours * 0.7, hi = hours * 1.3;
  const fmtH = (h: number) => h < 1 ? `${Math.max(1, Math.round(h * 60))}${t("分")}` : `${h.toFixed(1)}${t("時間")}`;
  const finish = new Date(Date.now() + hours * 3600_000);
  const finishText = finish.toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const summary = `${t("解凍時間計算")}: ${grams}g / ${t("目安")} ${fmtH(lo)}〜${fmtH(hi)} / ${t("今始めると終わる頃")} ${finishText}`;
  return (
    <div className={ROOT}>
      <Head icon="timer" acc="sky" title={t("解凍時間計算")} sub={t("種類・重さ・厚さ・方法から解凍にかかる時間の目安")} />
      <div className={CARD}>
        <div className="grid grid-cols-2 gap-3">
          <Sel label={t("食品の種類")} value={kind} set={setKind} options={[
            ["block", t("肉（塊）")], ["sliced", t("肉（薄切り・ひき肉）")], ["fish", t("魚介")],
            ["rice", t("ごはん・パン")], ["veg", t("冷凍野菜・その他")],
          ]} />
          <Sel label={t("解凍方法")} value={method} set={setMethod} options={[
            ["fridge", t("冷蔵庫")], ["water", t("流水（袋に入れて）")],
            ["micro", t("電子レンジ解凍")], ["room", t("室温（非推奨）")],
          ]} />
          <Field label={t("重さ（g）")} value={grams} set={setGrams} min={10} max={10000} step={50} />
          <Field label={t("厚さ（cm）")} value={thick} set={setThick} min={0.5} max={12} step={0.5} />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Kpi k={t("目安（真ん中）")} v={fmtH(hours)} />
          <Kpi k={t("幅（±3割）")} v={`${fmtH(lo)}〜${fmtH(hi)}`} />
          <Kpi k={t("今始めると終わる頃")} v={finishText} />
        </div>
        {method === "room" && <p className="mt-3 text-xs font-semibold text-rose-600 dark:text-rose-300">{t("室温解凍は菌が増えやすいのでおすすめしません。やむを得ない場合も2時間以内に調理してください。")}</p>}
        {method === "water" && <p className={`mt-3 ${MUTED}`}>{t("流水解凍は袋で密封し、解けたらすぐ調理してください。")}</p>}
        {method === "micro" && <p className={`mt-3 ${MUTED}`}>{t("電子レンジ解凍は部分的に火が通りやすいので、解けたらすぐ調理してください。")}</p>}
        <p className={`mt-2 ${MUTED}`}>{t("厚さと庫内温度で大きく変わる目安です。中心が柔らかくなっているか触って確かめてください。")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <CopyBtn text={summary} />
          <button className={BTN} onClick={() => setLogs([{ id: uid(), at: nowStamp(), text: summary }, ...logs].slice(0, 30))}>{t("この計算を記録")}</button>
        </div>
      </div>
      <LogBox logs={logs} clear={() => setLogs([])} />
    </div>
  );
}

/* ---------------- 水道凍結チェッカー ---------------- */
const PIPE_CHECKS = [
  "屋外の蛇口・配管に保温材やタオルを巻いた",
  "給湯器まわりの配管を確認した",
  "凍結防止ヒーターの電源を入れた（ある場合）",
  "水を少量流し続ける蛇口を決めた",
  "元栓（止水栓）の場所を確認した",
  "凍った時の連絡先（水道局・業者）を控えた",
];
export function PipefreezeApp() {
  const [minTemp, setMinTemp] = useLocal("webos.pipefreeze.minTemp.v1", -3);
  const [hoursBelow, setHoursBelow] = useLocal("webos.pipefreeze.hours.v1", 6);
  const [insul, setInsul] = useLocal("webos.pipefreeze.insul.v1", "none");
  const [place, setPlace] = useLocal("webos.pipefreeze.place.v1", "outdoor");
  const [drops, setDrops] = useLocal("webos.pipefreeze.drops.v1", 2);
  const [nightHours, setNightHours] = useLocal("webos.pipefreeze.night.v1", 8);
  const [unitPrice, setUnitPrice] = useLocal("webos.pipefreeze.price.v1", 200);
  const [done, setDone] = useLocal<string[]>("webos.pipefreeze.done.v1", []);
  const score = useMemo(() => {
    if (minTemp >= 0) return 0;
    let s = (-minTemp) * 13 + hoursBelow * 2.2;
    if (place === "outdoor") s += 14; else if (place === "underfloor") s += 6; else s -= 12;
    if (insul === "wrap") s -= 18; else if (insul === "heater") s -= 38;
    return Math.round(clamp(s, 0, 100));
  }, [minTemp, hoursBelow, insul, place]);
  const level = score >= 70 ? t("高い") : score >= 40 ? t("中くらい") : score >= 15 ? t("低め") : t("ほぼなし");
  // 1滴≒0.05mlとして、流し続けた場合の水量と水道代の目安
  const liters = (drops * 0.05 * 3600 * nightHours) / 1000;
  const cost = (liters / 1000) * unitPrice;
  const summary = `${t("水道凍結チェッカー")}: ${t("最低気温")} ${minTemp}℃ / ${t("凍結リスク")} ${level}（${score}/100）/ ${t("水を流す場合")} ${liters.toFixed(1)}L・${t("約")}${fmtN(cost)}${t("円")}`;
  const toggle = (c: string) => setDone(done.includes(c) ? done.filter((x) => x !== c) : [...done, c]);
  return (
    <div className={ROOT}>
      <Head icon="thermometer" acc="cyan" title={t("水道凍結チェッカー")} sub={t("最低気温と配管の条件から凍結リスクと対策を判定")} />
      <div className={CARD}>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("今夜の最低気温（℃）")} value={minTemp} set={setMinTemp} min={-25} max={15} step={0.5} />
          <Field label={t("氷点下が続く時間（時間）")} value={hoursBelow} set={setHoursBelow} min={0} max={24} step={0.5} />
          <Sel label={t("配管の場所")} value={place} set={setPlace} options={[
            ["outdoor", t("屋外に露出")], ["underfloor", t("床下・壁の中")], ["indoor", t("室内")],
          ]} />
          <Sel label={t("保温の状態")} value={insul} set={setInsul} options={[
            ["none", t("なし")], ["wrap", t("保温材・タオル巻き")], ["heater", t("凍結防止ヒーターあり")],
          ]} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Kpi k={t("凍結リスク")} v={`${level}（${score}/100）`} />
          <Kpi k={t("対策チェック")} v={`${done.length}/${PIPE_CHECKS.length}`} />
        </div>
        <p className={`mt-3 ${MUTED}`}>
          {score >= 40
            ? t("対策をおすすめします。保温するか、水を少量流し続けてください。")
            : t("大きな対策は不要な見込みです。念のため屋外の蛇口だけ確認を。")}
        </p>
        <div className="mt-3 grid grid-cols-3 gap-3">
          <Field label={t("流す量（滴/秒）")} value={drops} set={setDrops} min={0} max={20} step={0.5} />
          <Field label={t("流す時間（時間）")} value={nightHours} set={setNightHours} min={0} max={24} step={0.5} />
          <Field label={t("水道単価（円/m³）")} value={unitPrice} set={setUnitPrice} min={0} max={2000} step={10} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Kpi k={t("流し続けた水量の目安")} v={`${liters.toFixed(1)} L`} />
          <Kpi k={t("水道代の目安")} v={`${t("約")}${fmtN(cost)}${t("円")}`} />
        </div>
        <div className="mt-3"><CopyBtn text={summary} /></div>
      </div>
      <div className={CARD}>
        <div className="text-sm font-semibold">{t("凍結対策チェックリスト")}</div>
        <ul className="mt-2 space-y-2">
          {PIPE_CHECKS.map((c) => (
            <li key={c}>
              <label className="flex cursor-pointer items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={done.includes(c)} onChange={() => toggle(c)} />
                <span className={done.includes(c) ? "text-slate-400 line-through dark:text-slate-500" : ""}>{t(c)}</span>
              </label>
            </li>
          ))}
        </ul>
        <button className={`${BTN2} mt-3`} onClick={() => setDone([])}>{t("チェックを全部外す")}</button>
      </div>
    </div>
  );
}

/* ---------------- 年越しそば量計算 ---------------- */
// 1人前の目安（乾麺80g／生麺120g／ゆで麺170g、大人・普通の量）
const SOBA_PER: Record<string, { adult: number; child: number }> = {
  dry: { adult: 80, child: 50 }, fresh: { adult: 120, child: 75 }, boiled: { adult: 170, child: 110 },
};
export function SobaamountApp() {
  const [adults, setAdults] = useLocal("webos.sobaamount.adults.v1", 2);
  const [children, setChildren] = useLocal("webos.sobaamount.children.v1", 1);
  const [form, setForm] = useLocal("webos.sobaamount.form.v1", "dry");
  const [appetite, setAppetite] = useLocal("webos.sobaamount.appetite.v1", "normal");
  const [packG, setPackG] = useLocal("webos.sobaamount.pack.v1", 200);
  const [soupMl, setSoupMl] = useLocal("webos.sobaamount.soup.v1", 250);
  const [dilute, setDilute] = useLocal("webos.sobaamount.dilute.v1", 3);
  const [logs, setLogs] = useLocal<Log[]>("webos.sobaamount.logs.v1", []);
  const factor = appetite === "small" ? 0.8 : appetite === "large" ? 1.3 : 1;
  const per = SOBA_PER[form] ?? SOBA_PER.dry;
  const needG = Math.round((adults * per.adult + children * per.child) * factor);
  const packs = packG > 0 ? Math.ceil(needG / packG) : 0;
  const leftover = packs * packG - needG;
  const people = adults + children;
  const soupTotal = people * soupMl;
  const concentrate = dilute > 0 ? soupTotal / (1 + dilute) : soupTotal;
  const water = soupTotal - concentrate;
  const summary = [
    `${t("年越しそば量計算")}: ${t("大人")}${adults}${t("人")}・${t("子ども")}${children}${t("人")}`,
    `${t("そばの目安")} ${fmtN(needG)}g（${packG}g${t("入りを")}${packs}${t("袋")}・${t("余り")}${fmtN(leftover)}g）`,
    `${t("つゆ合計")} ${fmtN(soupTotal)}ml（${t("原液")}${fmtN(concentrate)}ml＋${t("水")}${fmtN(water)}ml、1:${dilute}）`,
  ].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="chef-hat" acc="amber" title={t("年越しそば量計算")} sub={t("人数と麺の形からそば・つゆ・買う袋数を計算")} />
      <div className={CARD}>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("大人（人）")} value={adults} set={setAdults} min={0} max={50} />
          <Field label={t("子ども（人）")} value={children} set={setChildren} min={0} max={50} />
          <Sel label={t("麺の形")} value={form} set={setForm} options={[
            ["dry", t("乾麺")], ["fresh", t("生麺")], ["boiled", t("ゆで麺")],
          ]} />
          <Sel label={t("食べる量")} value={appetite} set={setAppetite} options={[
            ["small", t("少なめ")], ["normal", t("普通")], ["large", t("多め")],
          ]} />
          <Field label={t("1袋の量（g）")} value={packG} set={setPackG} min={50} max={2000} step={10} />
          <Field label={t("つゆ1人分（ml）")} value={soupMl} set={setSoupMl} min={50} max={1000} step={10} />
          <Field label={t("つゆの希釈（原液1：水）")} value={dilute} set={setDilute} min={0} max={10} step={0.5} />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Kpi k={t("そばの目安")} v={`${fmtN(needG)} g`} />
          <Kpi k={t("買う袋数")} v={`${packs} ${t("袋")}`} />
          <Kpi k={t("余り")} v={`${fmtN(leftover)} g`} />
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <Kpi k={t("つゆ合計")} v={`${fmtN(soupTotal)} ml`} />
          <Kpi k={t("原液")} v={`${fmtN(concentrate)} ml`} />
          <Kpi k={t("水")} v={`${fmtN(water)} ml`} />
        </div>
        <p className={`mt-3 ${MUTED}`}>{t("1人前の目安は乾麺80g・生麺120g・ゆで麺170g（大人）で計算しています。")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <CopyBtn text={summary} />
          <button className={BTN} onClick={() => setLogs([{ id: uid(), at: nowStamp(), text: summary.replace(/\n/g, " / ") }, ...logs].slice(0, 30))}>{t("この計算を記録")}</button>
        </div>
      </div>
      <LogBox logs={logs} clear={() => setLogs([])} />
    </div>
  );
}
