import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { AppHeader, BTN, BTN2, CARD as KIT_CARD, IN, LBL, ROOT, SECT as KIT_SECT, SEL, Switch, Tabs, beep, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-newtool";

/* 400本化バッチ（2026-11-30）：ツール系の新規アプリ20本。
   B13（2026-12-01）で全20本を完全改修：デザイン刷新（アプリ別アクセント色の
   ヘッダー／KPIカード／セクション構成）＋実用機能を各10個以上追加。
   既存の保存キー（webos.linetools.text.v1／webos.base64.text.v1／
   webos.cronparse.expr.v1／webos.palette.base.v1／webos.csvview.text.v1／
   webos.ruler.pxpcm.v1／webos.colormix.c1.v1／c2.v1）は形式不変で維持し、
   追加分は新規キー（webos.newtool.*）を使う。
   センサー系は権限がない環境でもエラー表示で落ちないようにする。 */

/* D13: local CARD/SECT now alias the shared WebUI kit (light/dark). */
const CARD = KIT_CARD;
const NUM = IN + " w-full font-mono";
const SECT = KIT_SECT;
const fmt = (v: number, d = 6): string => {
  if (typeof v !== "number" || !isFinite(v)) return "—";
  if (v !== 0 && (Math.abs(v) < 1e-4 || Math.abs(v) >= 1e15)) return v.toExponential(4);
  const p = 10 ** d;
  return String(Math.round(v * p) / p);
};
function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 py-1 last:border-0 dark:border-slate-700/50">
      <span className="text-xs text-slate-500 dark:text-slate-400">{k}</span>
      <span className="font-mono text-sm tabular-nums">{v}</span>
    </div>
  );
}
const num = (s: string) => {
  const v = parseFloat(s);
  return isNaN(v) ? 0 : v;
};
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

/* ---------- B13 共通部品（このファイル内専用） ---------- */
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
/* D13: header is the kit AppHeader — no emoji icon tile (icon/acc kept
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
/** 入力が落ち着いたら履歴へ自動記録する（連続同一は記録しない） */
function useAutoHist(sig: string, text: string, add: (s: string) => void) {
  const ref = useRef("");
  useEffect(() => {
    if (!sig || sig === ref.current) return;
    const id = setTimeout(() => {
      ref.current = sig;
      add(text);
    }, 900);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
}
function useHist(id: string) {
  const [items, setItems] = useLocal<string[]>(`webos.newtool.${id}.hist.v1`, []);
  const add = (s: string) => setItems((p) => [s, ...p.filter((x) => x !== s)].slice(0, 30));
  const remove = (s: string) => setItems((p) => p.filter((x) => x !== s));
  return { items, add, remove, clear: () => setItems([]) };
}
function HistList({ items, clear, onPick, remove }: { items: string[]; clear: () => void; onPick?: (s: string) => void; remove?: (s: string) => void }) {
  const [q, setQ] = useState("");
  if (!items.length) return null;
  const shown = items.filter((s) => q === "" || s.toLowerCase().includes(q.toLowerCase())).slice(0, 10);
  return (
    <div className={CARD}>
      <div className="mb-1 flex items-center justify-between">
        <span className={SECT}>{t("履歴")}</span>
        <button className="text-xs text-slate-500 underline dark:text-slate-400" onClick={clear}>{t("履歴を消す")}</button>
      </div>
      {items.length > 3 && (
        <input className={IN + " mb-1 w-full"} value={q} placeholder={t("キーワード")} onChange={(e) => setQ(e.target.value)} />
      )}
      <div className="flex flex-col gap-0.5">
        {shown.map((s, i) => (
          <div key={i} className="flex items-center gap-1">
            <button className="min-w-0 flex-1 truncate rounded px-1 py-0.5 text-left font-mono text-xs text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white" title={s}
              onClick={() => onPick?.(s)}>{s}</button>
            {remove && (
              <button className="shrink-0 px-1 text-xs text-rose-600 transition hover:text-rose-500 dark:text-rose-300" title={s}
                onClick={() => remove(s)}><LucideGlyph name="x" size={13} /></button>
            )}
          </div>
        ))}
        {shown.length === 0 && <div className="px-1 py-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">—</div>}
      </div>
    </div>
  );
}

/* 単位変換の共通レイアウト（基準単位への係数で相互変換）
   B13追加：小数桁切替／行タップコピー／全結果コピー／結果を入力にする／
   お気に入り単位の固定／プリセット／入力履歴／換算式の表示／ステッパー／
   結果のファイル保存 */
interface UnitDef { id: string; label: string; toBase: number }
interface Preset { label: string; value: string; unit: string }
function UnitConv({ id, title, icon, acc, sub, units, initial, presets, children }: {
  id: string; title: string; icon: string; acc: string; sub: string;
  units: UnitDef[]; initial: string; presets: Preset[];
  children?: (base: number) => ReactNode;
}) {
  const [val, setVal] = useState(initial);
  const [from, setFrom] = useState(units[0].id);
  const [digits, setDigits] = useLocal(`webos.newtool.${id}.digits.v1`, 6);
  const [fav, setFav] = useLocal<string>(`webos.newtool.${id}.fav.v1`, "");
  const hist = useHist(id);
  const fromDef = units.find((u) => u.id === from) ?? units[0];
  const base = num(val) * fromDef.toBase;
  const sorted = [...units].sort((a, b) => (a.id === fav ? -1 : b.id === fav ? 1 : 0));
  const allText = sorted.map((u) => `${u.label}: ${fmt(base / u.toBase, digits)}`).join("\n");
  useAutoHist(`${val}|${from}`, `${val} ${fromDef.label}`, hist.add);
  return (
    <div className={ROOT}>
      <Head icon={icon} title={title} sub={sub} acc={acc} />
      <label className={LBL}>{t("値")}
        <span className="flex gap-1">
          <button className={BTN2} onClick={() => setVal(String(num(val) - 1))}>−</button>
          <input className={NUM} value={val} inputMode="decimal" onChange={(e) => setVal(e.target.value)} />
          <button className={BTN2} onClick={() => setVal(String(num(val) + 1))}>＋</button>
          <select className={SEL} value={from} onChange={(e) => setFrom(e.target.value)}>
            {units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
          </select>
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("よく使う値")}</span>
        {presets.map((p) => (
          <button key={p.label} className={BTN2} onClick={() => { setVal(p.value); setFrom(p.unit); }}>{p.label}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("小数桁")}
          <select className={SEL} value={digits} onChange={(e) => setDigits(parseInt(e.target.value, 10))}>
            {[0, 2, 4, 6, 10].map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        <CopyBtn text={allText} label={t("全結果をコピー")} />
        <button className={BTN2} onClick={() => saveTextFile(`${id}.txt`, `${title}\n${val} ${fromDef.label}\n${allText}`)}>{t("結果を保存")}</button>
      </div>
      <div className={CARD}>
        {sorted.map((u) => {
          const v = fmt(base / u.toBase, digits);
          return (
            <div key={u.id} className="flex min-h-10 items-center justify-between gap-2 rounded-[10px] px-2 py-1 transition hover:bg-slate-50 dark:hover:bg-white/5">
              <span className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                <button title={t("先頭に固定")} className={u.id === fav ? "text-amber-500 dark:text-amber-300" : "text-slate-400 dark:text-slate-500 dark:text-slate-400"}
                  onClick={() => setFav(u.id === fav ? "" : u.id)}><LucideGlyph name="star" size={14} color="#f59e0b" /></button>
                {u.label}
              </span>
              <span className="flex items-center gap-2">
                <button className="font-mono text-sm tabular-nums hover:text-sky-600 dark:hover:text-sky-300" title={t("タップでコピー")}
                  onClick={async () => { try { await navigator.clipboard.writeText(v); } catch { /* ignore */ } }}>{v}</button>
                <button className="text-xs text-slate-500 dark:text-slate-400 underline" onClick={() => { setVal(v); setFrom(u.id); }}>{t("入力にする")}</button>
              </span>
            </div>
          );
        })}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">
        1 {fromDef.label} = {fmt(fromDef.toBase, digits)} {units[0].label}
        {" ／ "}{t("数値をタップするとコピーできます")}
      </div>
      {children?.(base)}
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} onPick={(s) => {
        const m = s.match(/^(-?[\d.]+)\s+(.+)$/);
        if (m) {
          const u = units.find((x) => x.label === m[2]);
          setVal(m[1]);
          if (u) setFrom(u.id);
        }
      }} />
    </div>
  );
}

/* ---------------- 角度変換 ---------------- */
export function AngleconvApp() {
  return (
    <UnitConv id="angleconv" title={t("角度変換")} icon="pencil-ruler" acc="sky" sub={t("度・ラジアン・グラード・回転の相互変換")}
      initial="180"
      units={[
        { id: "deg", label: t("度"), toBase: 1 },
        { id: "rad", label: t("ラジアン"), toBase: 180 / Math.PI },
        { id: "grad", label: t("グラード"), toBase: 0.9 },
        { id: "turn", label: t("回転"), toBase: 360 },
      ]}
      presets={[
        { label: "30°", value: "30", unit: "deg" },
        { label: "45°", value: "45", unit: "deg" },
        { label: "90°", value: "90", unit: "deg" },
        { label: "π", value: "3.14159265", unit: "rad" },
        { label: t("1回転"), value: "1", unit: "turn" },
      ]}>
      {(base) => {
        const deg = ((base % 360) + 360) % 360;
        const dInt = Math.floor(deg);
        const mFloat = (deg - dInt) * 60;
        const mInt = Math.floor(mFloat);
        const sVal = Math.round((mFloat - mInt) * 600) / 10;
        const kind = deg === 0 || deg === 360 ? t("ゼロ角") : deg < 90 ? t("鋭角") : deg === 90 ? t("直角") : deg < 180 ? t("鈍角") : deg === 180 ? t("平角") : t("優角");
        const rad = (deg * Math.PI) / 180;
        return (
          <>
            <div className="grid gap-2 sm:grid-cols-3">
              <Kpi k={t("度分秒")} v={`${dInt}°${mInt}′${fmt(sVal, 1)}″`} acc="sky" />
              <Kpi k={t("角度の種類")} v={kind} acc="sky" />
              <Kpi k={t("余角・補角")} v={deg < 90 ? `${fmt(90 - deg, 2)}° / ${fmt(180 - deg, 2)}°` : deg < 180 ? `— / ${fmt(180 - deg, 2)}°` : "—"} acc="sky" />
            </div>
            <div className={CARD}>
              <Row k="sin" v={fmt(Math.sin(rad))} />
              <Row k="cos" v={fmt(Math.cos(rad))} />
              <Row k="tan" v={Math.abs(Math.cos(rad)) < 1e-12 ? "—" : fmt(Math.tan(rad))} />
            </div>
          </>
        );
      }}
    </UnitConv>
  );
}

/* ---------------- 圧力変換 ---------------- */
export function PressureconvApp() {
  return (
    <UnitConv id="pressureconv" title={t("圧力変換")} icon="🎈" acc="cyan" sub={t("パスカル・気圧・水銀柱などの相互変換")}
      initial="1013"
      units={[
        { id: "pa", label: "Pa", toBase: 1 },
        { id: "hpa", label: "hPa", toBase: 100 },
        { id: "bar", label: "bar", toBase: 100000 },
        { id: "atm", label: "atm", toBase: 101325 },
        { id: "mmhg", label: "mmHg", toBase: 133.322387415 },
        { id: "psi", label: "psi", toBase: 6894.757293168 },
      ]}
      presets={[
        { label: t("標準大気圧"), value: "1", unit: "atm" },
        { label: t("タイヤ（乗用車）240kPa"), value: "240000", unit: "pa" },
        { label: "1000 hPa", value: "1000", unit: "hpa" },
        { label: "760 mmHg", value: "760", unit: "mmhg" },
      ]}>
      {(base) => {
        const hpa = base / 100;
        const altitude = 44330 * (1 - Math.pow(Math.max(base, 1) / 101325, 0.1903));
        const depth = base / (1000 * 9.80665);
        const diffPct = ((base - 101325) / 101325) * 100;
        const weather = hpa < 980 ? t("低気圧の目安") : hpa > 1030 ? t("高気圧の目安") : t("平常の気圧の目安");
        return (
          <>
            <div className="grid gap-2 sm:grid-cols-3">
              <Kpi k={t("標高の目安")} v={`${fmt(altitude, 0)} m`} acc="cyan" />
              <Kpi k={t("水深の目安")} v={`${fmt(depth, 1)} m`} acc="cyan" />
              <Kpi k={t("標準大気圧との差")} v={`${diffPct > 0 ? "+" : ""}${fmt(diffPct, 1)}%`} acc="cyan" />
            </div>
            <div className={CARD}><Row k={t("天気の目安")} v={weather} /></div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{t("標高と水深は概算です")}</div>
          </>
        );
      }}
    </UnitConv>
  );
}

/* ---------------- エネルギー変換 ---------------- */
export function EnergyconvApp() {
  const [price, setPrice] = useLocal("webos.newtool.energy.price.v1", "31");
  return (
    <UnitConv id="energyconv" title={t("エネルギー変換")} icon="zap" acc="amber" sub={t("ジュール・カロリー・キロワット時などの相互変換")}
      initial="1"
      units={[
        { id: "j", label: "J", toBase: 1 },
        { id: "cal", label: "cal", toBase: 4.184 },
        { id: "kcal", label: "kcal", toBase: 4184 },
        { id: "kwh", label: "kWh", toBase: 3600000 },
        { id: "wh", label: "Wh", toBase: 3600 },
        { id: "btu", label: "BTU", toBase: 1055.05585 },
        { id: "ev", label: "eV", toBase: 1.602176634e-19 },
      ]}
      presets={[
        { label: "1 kcal", value: "1", unit: "kcal" },
        { label: "1 kWh", value: "1", unit: "kwh" },
        { label: t("ごはん1杯"), value: "269", unit: "kcal" },
        { label: t("スマホ充電1回"), value: "15", unit: "wh" },
      ]}>
      {(base) => {
        const kcal = base / 4184;
        const kwh = base / 3600000;
        const yen = kwh * (num(price) || 0);
        const rice = kcal / 269;
        const walkMin = kcal / 3.5;
        return (
          <>
            <label className={LBL}>{t("電気料金の単価（円/kWh）")}
              <input className={NUM} value={price} inputMode="decimal" onChange={(e) => setPrice(e.target.value)} />
            </label>
            <div className="grid gap-2 sm:grid-cols-3">
              <Kpi k={t("電気代の目安")} v={`¥${fmt(yen, 1)}`} acc="amber" />
              <Kpi k={t("ごはん換算")} v={`${fmt(rice, 2)} ${t("杯")}`} acc="amber" />
              <Kpi k={t("ウォーキング換算")} v={`${fmt(walkMin, 0)} ${t("分")}`} acc="amber" />
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{t("ごはん1杯269kcal、ウォーキングは体重60kgで毎分約3.5kcalとして計算しています")}</div>
          </>
        );
      }}
    </UnitConv>
  );
}

/* ---------------- 密度計算 ---------------- */
const MASS_UNITS: UnitDef[] = [
  { id: "g", label: "g", toBase: 1 },
  { id: "kg", label: "kg", toBase: 1000 },
  { id: "mg", label: "mg", toBase: 0.001 },
  { id: "t", label: "t", toBase: 1000000 },
];
const VOL_UNITS: UnitDef[] = [
  { id: "cm3", label: "cm³", toBase: 1 },
  { id: "ml", label: "mL", toBase: 1 },
  { id: "l", label: "L", toBase: 1000 },
  { id: "m3", label: "m³", toBase: 1000000 },
];
const DENS_UNITS: UnitDef[] = [
  { id: "gcc", label: "g/cm³", toBase: 1 },
  { id: "kgm3", label: "kg/m³", toBase: 0.001 },
  { id: "gml", label: "g/mL", toBase: 1 },
  { id: "kgl", label: "kg/L", toBase: 1 },
];
const MATERIALS: { name: string; d: number }[] = [
  { name: "水", d: 1.0 }, { name: "氷", d: 0.917 }, { name: "サラダ油", d: 0.91 },
  { name: "木材（杉）", d: 0.4 }, { name: "アルミニウム", d: 2.7 }, { name: "鉄", d: 7.87 },
  { name: "銅", d: 8.96 }, { name: "銀", d: 10.49 }, { name: "金", d: 19.32 },
  { name: "コンクリート", d: 2.4 }, { name: "ガラス", d: 2.5 }, { name: "食塩", d: 2.16 },
];
export function DensityApp() {
  const [mass, setMass] = useState("100");
  const [vol, setVol] = useState("50");
  const [dens, setDens] = useState("");
  const [massU, setMassU] = useState("g");
  const [volU, setVolU] = useState("cm3");
  const [densU, setDensU] = useState("gcc");
  const [digits, setDigits] = useState(4);
  const [matQ, setMatQ] = useState("");
  const hist = useHist("density");
  const mG = num(mass) * (MASS_UNITS.find((u) => u.id === massU)?.toBase ?? 1);
  const vC = num(vol) * (VOL_UNITS.find((u) => u.id === volU)?.toBase ?? 1);
  const dG = num(dens) * (DENS_UNITS.find((u) => u.id === densU)?.toBase ?? 1);
  const blank = (mass.trim() === "" ? "m" : "") + (vol.trim() === "" ? "v" : "") + (dens.trim() === "" ? "d" : "");
  let resultLabel = "";
  let resultG: number | null = null;
  let resultUnit = DENS_UNITS.find((u) => u.id === densU) ?? DENS_UNITS[0];
  if (blank === "d" && vC > 0) { resultG = mG / vC; resultLabel = t("密度"); }
  else if (blank === "m") { resultG = dG * vC; resultLabel = t("質量"); resultUnit = MASS_UNITS.find((u) => u.id === massU) ?? MASS_UNITS[0]; }
  else if (blank === "v" && dG > 0) { resultG = mG / dG; resultLabel = t("体積"); resultUnit = VOL_UNITS.find((u) => u.id === volU) ?? VOL_UNITS[0]; }
  const densGCC = blank === "d" && vC > 0 ? mG / vC : dens.trim() !== "" ? dG : null;
  const floats = densGCC !== null ? densGCC < 1.0 : null;
  const resultText = resultG !== null ? `${resultLabel} = ${fmt(resultG / resultUnit.toBase, digits)} ${resultUnit.label}` : "";
  useAutoHist(`${mass}|${vol}|${dens}`, resultText, hist.add);
  const mats = MATERIALS.filter((m) => m.name.includes(matQ));
  const field = (label: string, value: string, set: (s: string) => void, unit: string, setUnit: (s: string) => void, units: UnitDef[]) => (
    <label className={LBL}>{label}
      <span className="flex gap-1">
        <input className={NUM} value={value} inputMode="decimal" placeholder={t("空欄で計算")} onChange={(e) => set(e.target.value)} />
        <select className={SEL} value={unit} onChange={(e) => setUnit(e.target.value)}>
          {units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
        </select>
      </span>
    </label>
  );
  return (
    <div className={ROOT}>
      <Head icon="🧪" title={t("密度計算")} sub={t("2つ入力すると残りを自動で計算します")} acc="emerald" />
      <div className="grid gap-2 sm:grid-cols-3">
        {field(t("質量"), mass, setMass, massU, setMassU, MASS_UNITS)}
        {field(t("体積"), vol, setVol, volU, setVolU, VOL_UNITS)}
        {field(t("密度"), dens, setDens, densU, setDensU, DENS_UNITS)}
      </div>
      {blank.length !== 1
        ? <div className="text-sm text-amber-600 dark:text-amber-300">{t("3つのうち1つを空欄にしてください")}</div>
        : resultG !== null ? (
          <div className="grid gap-2 sm:grid-cols-3">
            <Kpi k={resultLabel} v={`${fmt(resultG / resultUnit.toBase, digits)} ${resultUnit.label}`} acc="emerald" />
            <Kpi k={t("比重（対 水）")} v={densGCC !== null ? fmt(densGCC, digits) : "—"} acc="emerald" />
            <Kpi k={t("水に入れると")} v={floats === null ? "—" : floats ? t("浮きます") : t("沈みます")} acc="emerald" />
          </div>
        ) : <div className="text-sm text-amber-600 dark:text-amber-300">{t("割る数が0になっています")}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("小数桁")}
          <select className={SEL} value={digits} onChange={(e) => setDigits(parseInt(e.target.value, 10))}>
            {[2, 4, 6].map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        {resultText && <CopyBtn text={resultText} label={t("結果をコピー")} />}
      </div>
      <div>
        <div className={SECT}>{t("物質の密度（g/cm³）")}</div>
        <input className={IN + " mt-1 w-full"} value={matQ} placeholder={t("物質を検索")} onChange={(e) => setMatQ(e.target.value)} />
        <div className="mt-2 flex flex-col gap-1">
          {mats.map((m) => {
            const pct = densGCC !== null ? Math.min(100, (Math.min(m.d, densGCC) / Math.max(m.d, densGCC)) * 100) : 0;
            return (
              <div key={m.name} className="flex items-center gap-2">
                <button className={BTN2} onClick={() => { setDens(String(m.d)); setDensU("gcc"); }}>{t(m.name)}</button>
                <span className="font-mono text-xs">{m.d}</span>
                {densGCC !== null && (
                  <span className="h-2 flex-1 overflow-hidden rounded bg-slate-200 dark:bg-slate-700">
                    <span className="block h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("物質名をタップすると密度にセットします。バーは入力した密度との近さです")}</div>
      </div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- 行ツール ---------------- */
export function LinetoolsApp() {
  const [text, setText] = useLocal("webos.linetools.text.v1", "banana\napple\ncherry\napple\n\nbanana");
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [prefix, setPrefix] = useState("");
  const [suffix, setSuffix] = useState("");
  const [find, setFind] = useState("");
  const [repl, setRepl] = useState("");
  const [kw, setKw] = useState("");
  const lines = text.split("\n");
  const apply = (fn: (ls: string[]) => string[]) => {
    setUndoStack((p) => [text, ...p].slice(0, 20));
    setText(fn([...lines]).join("\n"));
  };
  const ops: [string, (ls: string[]) => string[]][] = [
    [t("昇順ソート"), (ls) => ls.sort((a, b) => a.localeCompare(b))],
    [t("降順ソート"), (ls) => ls.sort((a, b) => b.localeCompare(a))],
    [t("長さ順ソート"), (ls) => ls.sort((a, b) => a.length - b.length || a.localeCompare(b))],
    [t("重複を削除"), (ls) => [...new Set(ls)]],
    [t("空行を削除"), (ls) => ls.filter((l) => l.trim() !== "")],
    [t("連続空行を1つに"), (ls) => ls.filter((l, i) => !(l.trim() === "" && i > 0 && ls[i - 1].trim() === ""))],
    [t("逆順にする"), (ls) => ls.reverse()],
    [t("シャッフル"), (ls) => { for (let i = ls.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ls[i], ls[j]] = [ls[j], ls[i]]; } return ls; }],
    [t("番号を付ける"), (ls) => ls.map((l, i) => `${i + 1}. ${l}`)],
    [t("番号を削除"), (ls) => ls.map((l) => l.replace(/^\s*\d+\s*[.、)）:：]\s*/, ""))],
    [t("前後の空白を削除"), (ls) => ls.map((l) => l.trim())],
    [t("大文字にする"), (ls) => ls.map((l) => l.toUpperCase())],
    [t("小文字にする"), (ls) => ls.map((l) => l.toLowerCase())],
  ];
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lines) if (l.trim() !== "") m.set(l, (m.get(l) ?? 0) + 1);
    return [...m.entries()].filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1]);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  const nonEmpty = lines.filter((l) => l.trim() !== "");
  const findHits = find === "" ? 0 : text.split(find).length - 1;
  const kwHits = kw === "" ? 0 : lines.filter((l) => l.includes(kw)).length;
  const words = text.split(/\s+/).filter(Boolean).length;
  const longest = nonEmpty.length ? Math.max(...nonEmpty.map((l) => l.length)) : 0;
  const shortest = nonEmpty.length ? Math.min(...nonEmpty.map((l) => l.length)) : 0;
  const avgLen = nonEmpty.length ? nonEmpty.reduce((s, l) => s + l.length, 0) / nonEmpty.length : 0;
  return (
    <div className={ROOT}>
      <Head icon="notebook-pen" title={t("行ツール")} sub={t("行単位の並べ替え・整理・変換")} acc="violet" />
      <label className={LBL}>{t("テキスト（1行ごと）")}
        <textarea className={IN + " min-h-36 font-mono"} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className={CARD}>
      <div className="flex flex-wrap gap-2">
        {ops.map(([name, fn]) => <button key={name} className={BTN2} onClick={() => apply(fn)}>{name}</button>)}
        <button className={BTN2} disabled={undoStack.length === 0}
          onClick={() => { const [prev, ...rest] = undoStack; if (prev !== undefined) { setText(prev); setUndoStack(rest); } }}>
          ↩ {t("元に戻す")}
        </button>
      </div>
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("前後に文字を足す")}</div>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <input className={IN} value={prefix} placeholder={t("行頭")} onChange={(e) => setPrefix(e.target.value)} />
          <input className={IN} value={suffix} placeholder={t("行末")} onChange={(e) => setSuffix(e.target.value)} />
          <button className={BTN2} onClick={() => apply((ls) => ls.map((l) => prefix + l + suffix))}>{t("適用")}</button>
        </div>
        <div className={SECT + " mt-3"}>{t("検索と置換")}</div>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <input className={IN} value={find} placeholder={t("探す文字")} onChange={(e) => setFind(e.target.value)} />
          <input className={IN} value={repl} placeholder={t("置き換え")} onChange={(e) => setRepl(e.target.value)} />
          <button className={BTN2} disabled={find === ""} onClick={() => apply((ls) => ls.map((l) => l.split(find).join(repl)))}>{t("全て置換")}</button>
          {find !== "" && <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">{findHits} {t("件")}</span>}
        </div>
        <div className={SECT + " mt-3"}>{t("キーワードで行を絞る")}</div>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <input className={IN} value={kw} placeholder={t("キーワード")} onChange={(e) => setKw(e.target.value)} />
          <button className={BTN2} disabled={kw === ""} onClick={() => apply((ls) => ls.filter((l) => l.includes(kw)))}>{t("含む行だけ残す")}</button>
          <button className={BTN2} disabled={kw === ""} onClick={() => apply((ls) => ls.filter((l) => !l.includes(kw)))}>{t("含む行を除く")}</button>
          {kw !== "" && <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">{kwHits} / {lines.length} {t("行")}</span>}
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <Kpi k={t("行数")} v={`${lines.length}（${t("空でない行")} ${nonEmpty.length}）`} acc="violet" />
        <Kpi k={t("文字数・単語数")} v={`${text.length} / ${words}`} acc="violet" />
        <Kpi k={t("最長・最短・平均")} v={`${longest} / ${shortest} / ${fmt(avgLen, 1)}`} acc="violet" />
      </div>
      {counts.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("重複している行")}</div>
          {counts.slice(0, 10).map(([l, c]) => <Row key={l} k={l} v={`${c} ${t("回")}`} />)}
        </div>
      )}
      <div className="flex gap-2">
        <CopyBtn text={text} label={t("全文をコピー")} />
        <button className={BTN2} onClick={() => saveTextFile("lines.txt", text)}>{t("ファイルに保存")}</button>
      </div>
    </div>
  );
}

/* ---------------- Base64変換 ---------------- */
function b64encodeUtf8(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin);
}
function b64decodeUtf8(s: string): string {
  const bin = atob(s.replace(/\s/g, ""));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
function toHex(s: string): string {
  return [...new TextEncoder().encode(s)].map((b) => b.toString(16).padStart(2, "0")).join(" ");
}
function fromHex(s: string): string {
  const clean = s.replace(/[\s,]/g, "");
  if (clean.length % 2 !== 0 || /[^0-9a-fA-F]/.test(clean)) throw new Error("bad hex");
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return new TextDecoder().decode(bytes);
}
export function Base64App() {
  const [input, setInput] = useLocal("webos.base64.text.v1", "Hello, World!");
  const [mode, setMode] = useState<"enc" | "dec">("enc");
  const [format, setFormat] = useState<"b64" | "b64url" | "hex">("b64");
  const [perLine, setPerLine] = useState(false);
  const [wrap, setWrap] = useState(false);
  const [fileB64, setFileB64] = useState<{ name: string; b64: string } | null>(null);
  const hist = useHist("base64");
  const convOne = (s: string): string => {
    if (format === "hex") return mode === "enc" ? toHex(s) : fromHex(s);
    if (mode === "enc") {
      const b = b64encodeUtf8(s);
      return format === "b64url" ? b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : b;
    }
    const norm = format === "b64url" ? s.replace(/-/g, "+").replace(/_/g, "/") : s;
    return b64decodeUtf8(norm);
  };
  const { out, err } = useMemo(() => {
    try {
      let o = perLine ? input.split("\n").map(convOne).join("\n") : convOne(input);
      if (wrap && mode === "enc" && format !== "hex" && !perLine) o = o.replace(/(.{76})/g, "$1\n").replace(/\n$/, "");
      return { out: o, err: "" };
    } catch {
      return { out: "", err: t("変換できませんでした。入力を確認してください") };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, mode, format, perLine, wrap]);
  useAutoHist(`${mode}|${format}|${input.slice(0, 40)}`, `${mode === "enc" ? "→" : "←"} ${input.slice(0, 30)}`, hist.add);
  const imgSrc = useMemo(() => {
    if (mode !== "dec" || format === "hex") return "";
    const raw = input.replace(/\s/g, "");
    if (!/^[A-Za-z0-9+/=_-]+$/.test(raw) || raw.length < 60) return "";
    try {
      const bin = atob(raw.replace(/-/g, "+").replace(/_/g, "/"));
      const sig = [bin.charCodeAt(0), bin.charCodeAt(1), bin.charCodeAt(2)];
      if (sig[0] === 0xff && sig[1] === 0xd8) return `data:image/jpeg;base64,${raw}`;
      if (sig[0] === 0x89 && sig[1] === 0x50) return `data:image/png;base64,${raw}`;
      if (sig[0] === 0x47 && sig[1] === 0x49) return `data:image/gif;base64,${raw}`;
      if (sig[0] === 0x52 && sig[1] === 0x49) return `data:image/webp;base64,${raw}`;
    } catch { /* not an image */ }
    return "";
  }, [input, mode, format]);
  const inBytes = new TextEncoder().encode(input).length;
  const outBytes = new TextEncoder().encode(out).length;
  return (
    <div className={ROOT}>
      <Head icon="letter-text" title={t("Base64変換")} sub={t("Base64・URLセーフ・16進数の相互変換")} acc="teal" />
      <div className="flex flex-wrap items-center gap-2">
        <Tabs items={[{ value: "enc", label: t("エンコード") }, { value: "dec", label: t("デコード") }]} value={mode} onChange={setMode} />
        <Tabs items={[{ value: "b64", label: "Base64" }, { value: "b64url", label: "Base64 URL" }, { value: "hex", label: t("16進数") }]} value={format} onChange={setFormat} />
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2"><Switch checked={perLine} onChange={setPerLine} label={t("行ごとに変換")} />{t("行ごとに変換")}</label>
        <label className="flex items-center gap-2"><Switch checked={wrap} onChange={setWrap} label={t("76文字で改行")} />{t("76文字で改行")}</label>
      </div>
      <label className={LBL}>{t("入力")}
        <textarea className={IN + " min-h-24 font-mono"} value={input} onChange={(e) => setInput(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <label className={BTN2 + " cursor-pointer"}>{t("ファイルをBase64にする")}
          <input type="file" className="hidden" onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const r = new FileReader();
            r.onload = () => {
              const res = String(r.result ?? "");
              setFileB64({ name: f.name, b64: res.includes(",") ? res.slice(res.indexOf(",") + 1) : res });
            };
            r.readAsDataURL(f);
            e.target.value = "";
          }} />
        </label>
        <button className={BTN2} disabled={!out} onClick={() => { setInput(out); setMode(mode === "enc" ? "dec" : "enc"); }}>{t("結果を入力に移す")}</button>
      </div>
      {fileB64 && (
        <div className={CARD}>
          <div className="mb-1 flex items-center justify-between">
            <span className={SECT}>{fileB64.name}</span>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">{fileB64.b64.length} {t("文字")}</span>
          </div>
          <div className="max-h-24 overflow-auto break-all font-mono text-xs">{fileB64.b64.slice(0, 400)}{fileB64.b64.length > 400 ? "…" : ""}</div>
          <div className="mt-2 flex gap-2">
            <CopyBtn text={fileB64.b64} label={t("ファイルのBase64をコピー")} />
            <button className={BTN2} onClick={() => saveTextFile("file-base64.txt", fileB64.b64)}>{t("結果を保存")}</button>
          </div>
        </div>
      )}
      {err
        ? <div className="text-sm text-amber-600 dark:text-amber-300">{err}</div>
        : (
          <>
            <label className={LBL}>{t("結果")}
              <textarea className={IN + " min-h-24 font-mono"} value={out} readOnly />
            </label>
            <div className="flex flex-wrap gap-2">
              <CopyBtn text={out} />
              <button className={BTN2} onClick={() => saveTextFile("base64.txt", out)}>{t("結果を保存")}</button>
            </div>
            {imgSrc && <img src={imgSrc} alt={t("デコードした画像")} className="max-h-64 rounded-xl ring-1 ring-slate-300 dark:ring-slate-600" />}
          </>
        )}
      <div className={CARD}>
        <Row k={t("入力の大きさ")} v={`${input.length} ${t("文字")} / ${inBytes} ${t("バイト")}`} />
        <Row k={t("結果の大きさ")} v={`${out.length} ${t("文字")} / ${outBytes} ${t("バイト")}`} />
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("UTF-8に対応しています（日本語も変換できます）。ファイルを読み込むと、その内容をBase64で表示します")}</div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- JWTデコーダ ---------------- */
function b64urlDecode(s: string): string {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=");
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
function b64urlEncode(s: string): string {
  return b64encodeUtf8(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function hexOfB64url(s: string): string {
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="));
    return [...bin].map((c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
  } catch {
    return "";
  }
}
const SAMPLE_JWT = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyLCJleHAiOjE4MDAwMDAwMDB9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJVadQssw5c";
function isTsClaim(v: unknown): v is number {
  return typeof v === "number" && v > 946684800 && v < 4102444800;
}
function relTime(targetSec: number): string {
  const diff = targetSec - Math.floor(Date.now() / 1000);
  const abs = Math.abs(diff);
  const days = Math.floor(abs / 86400);
  const hours = Math.floor((abs % 86400) / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const core = days > 0 ? `${days}${t("日")}${hours}${t("時間")}` : hours > 0 ? `${hours}${t("時間")}${mins}${t("分")}` : `${mins}${t("分")}`;
  return diff >= 0 ? `${core}${t("後")}` : `${core}${t("前")}`;
}
export function JwtdecodeApp() {
  const [token, setToken] = useLocal("webos.newtool.jwt.token.v1", "");
  const [q, setQ] = useState("");
  const hist = useHist("jwt");
  const parsed = useMemo(() => {
    const parts = token.trim().split(".");
    if (parts.length !== 3 || !parts[0] || !parts[1]) return null;
    try {
      const header = JSON.parse(b64urlDecode(parts[0])) as Record<string, unknown>;
      const payload = JSON.parse(b64urlDecode(parts[1])) as Record<string, unknown>;
      return { header, payload, sig: parts[2], parts };
    } catch {
      return null;
    }
  }, [token]);
  useAutoHist(token.slice(0, 60), token ? `JWT ${token.slice(0, 24)}…` : "", hist.add);
  const exp = parsed && isTsClaim(parsed.payload.exp) ? parsed.payload.exp : null;
  const expired = exp !== null ? exp * 1000 < Date.now() : null;
  const claims = parsed ? Object.entries(parsed.payload).filter(([k]) => k.toLowerCase().includes(q.toLowerCase())) : [];
  return (
    <div className={ROOT}>
      <Head icon="ticket" title={t("JWTデコーダ")} sub={t("トークンの中身と有効期限を確認")} acc="rose" />
      <label className={LBL}>{t("JWTを貼り付け")}
        <textarea className={IN + " min-h-24 font-mono"} value={token} onChange={(e) => setToken(e.target.value)} placeholder="eyJhbGciOi..." />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={BTN2} onClick={() => setToken(SAMPLE_JWT)}>{t("サンプルで試す")}</button>
        <button className={BTN2} disabled={!token} onClick={() => setToken("")}>{t("クリア")}</button>
      </div>
      {token.trim() === "" ? null : parsed ? (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            <Kpi k={t("署名アルゴリズム")} v={String(parsed.header.alg ?? "—")} acc="rose" />
            <Kpi k={t("有効期限")} v={exp !== null ? new Date(exp * 1000).toLocaleString() : t("なし")} acc="rose" />
            <Kpi k={t("状態")} v={expired === null ? "—" : expired ? t("期限切れ") : `${t("有効")}（${relTime(exp as number)}）`} acc="rose" />
          </div>
          <div className={CARD}>
            <div className="mb-1 flex items-center justify-between">
              <span className={SECT}>{t("ヘッダー")}</span>
              <CopyBtn text={JSON.stringify(parsed.header, null, 2)} />
            </div>
            <pre className="overflow-auto font-mono text-xs">{JSON.stringify(parsed.header, null, 2)}</pre>
          </div>
          <div className={CARD}>
            <div className="mb-1 flex items-center justify-between">
              <span className={SECT}>{t("ペイロード")}</span>
              <span className="flex gap-1">
                <CopyBtn text={JSON.stringify(parsed.payload, null, 2)} />
                <button className={BTN2} onClick={() => saveTextFile("jwt-payload.json", JSON.stringify(parsed.payload, null, 2), "application/json")}>{t("保存")}</button>
              </span>
            </div>
            <pre className="overflow-auto font-mono text-xs">{JSON.stringify(parsed.payload, null, 2)}</pre>
            <input className={IN + " mt-2 w-full"} value={q} placeholder={t("クレームを検索")} onChange={(e) => setQ(e.target.value)} />
            <div className="mt-2">
              {claims.map(([k, v]) => (
                <div key={k} className="flex min-h-10 items-center justify-between gap-2 rounded-[10px] px-2 py-1 transition hover:bg-slate-50 dark:hover:bg-white/5">
                  <span className="font-mono text-xs text-sky-600 dark:text-sky-300">{k}</span>
                  <span className="flex items-center gap-2 text-right">
                    <span className="break-all font-mono text-xs">
                      {typeof v === "object" ? JSON.stringify(v) : String(v)}
                      {isTsClaim(v) ? <span className="block text-slate-500 dark:text-slate-400">{new Date(v * 1000).toLocaleString()}</span> : null}
                    </span>
                    <button className="text-xs text-slate-500 dark:text-slate-400 underline" onClick={async () => { try { await navigator.clipboard.writeText(String(v)); } catch { /* ignore */ } }}>{t("コピー")}</button>
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className={CARD}>
            <Row k={t("署名（16進数）")} v={hexOfB64url(parsed.sig).slice(0, 48) + "…"} />
            <Row k={t("全体の長さ")} v={`${token.trim().length} ${t("文字")}`} />
          </div>
        </>
      ) : <div className="text-sm text-amber-600 dark:text-amber-300">{t("JWTの形式ではありません")}</div>}
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("署名の検証はしません。内容の確認専用です")}</div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- Unix時間変換 ---------------- */
const TZ_LIST = [
  { id: "local", label: "Local" },
  { id: "UTC", label: "UTC" },
  { id: "Asia/Tokyo", label: "Tokyo" },
  { id: "America/New_York", label: "New York" },
  { id: "America/Los_Angeles", label: "Los Angeles" },
  { id: "Europe/London", label: "London" },
  { id: "Europe/Paris", label: "Paris" },
  { id: "Asia/Shanghai", label: "Shanghai" },
  { id: "Australia/Sydney", label: "Sydney" },
];
export function UnixtimeApp() {
  const [now, setNow] = useState(() => Date.now());
  const [unix, setUnix] = useState("");
  const [dt, setDt] = useState("");
  const [msMode, setMsMode] = useState(false);
  const [fields, setFields] = useState({ y: "2026", mo: "12", d: "1", h: "9", mi: "0", s: "0" });
  const [adj, setAdj] = useState({ n: "1", unit: "86400" });
  const [other, setOther] = useState("");
  const hist = useHist("unixtime");
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, []);
  const toMs = (raw: string) => (msMode ? num(raw) : num(raw) * 1000);
  const unixMs = unix.trim() === "" ? null : toMs(unix);
  const unixDate = unixMs !== null && isFinite(unixMs) ? new Date(unixMs) : null;
  const dtUnix = dt ? Math.floor(new Date(dt).getTime() / 1000) : null;
  const fieldDate = useMemo(() => {
    const d = new Date(num(fields.y), num(fields.mo) - 1, num(fields.d), num(fields.h), num(fields.mi), num(fields.s));
    return isFinite(d.getTime()) ? d : null;
  }, [fields]);
  const adjMs = unixDate ? unixDate.getTime() + num(adj.n) * num(adj.unit) * 1000 : null;
  const otherMs = other.trim() === "" ? null : toMs(other);
  const diffMs = unixMs !== null && otherMs !== null && isFinite(otherMs) ? Math.abs(unixMs - otherMs) : null;
  useAutoHist(unix, unix ? `${unix} → ${unixDate ? unixDate.toLocaleString() : "—"}` : "", hist.add);
  const weekDay = unixDate ? t(["日曜日", "月曜日", "火曜日", "水曜日", "木曜日", "金曜日", "土曜日"][unixDate.getDay()]) : "—";
  const nf = (k: keyof typeof fields) => (
    <input className={NUM} value={fields[k]} inputMode="numeric"
      onChange={(e) => setFields((p) => ({ ...p, [k]: e.target.value }))} />
  );
  return (
    <div className={ROOT}>
      <Head icon="clock" title={t("Unix時間変換")} sub={t("Unix時間と日時の相互変換")} acc="orange" />
      <div className="grid gap-2 sm:grid-cols-2">
        <Kpi k={t("現在のUnix時間")} v={String(Math.floor(now / 1000))} acc="orange" />
        <Kpi k={t("現在のUnix時間（ミリ秒）")} v={String(now)} acc="orange" />
      </div>
      <div className={CARD}><Row k={t("現在の日時")} v={new Date(now).toLocaleString()} /></div>
      <Tabs items={[{ value: "s", label: t("秒") }, { value: "ms", label: t("ミリ秒") }]} value={msMode ? "ms" : "s"} onChange={(v) => setMsMode(v === "ms")} />
      <label className={LBL}>{msMode ? t("Unix時間（ミリ秒）") : t("Unix時間（秒）")}
        <span className="flex gap-1">
          <input className={NUM} value={unix} inputMode="numeric" placeholder="1700000000" onChange={(e) => setUnix(e.target.value)} />
          <button className={BTN2} onClick={() => setUnix(String(msMode ? Date.now() : Math.floor(Date.now() / 1000)))}>{t("今")}</button>
          {unixDate && <CopyBtn text={String(Math.floor(unixDate.getTime() / 1000))} />}
        </span>
      </label>
      {unixDate && (
        <>
          <div className={CARD}>
            <Row k={t("日時")} v={unixDate.toLocaleString()} />
            <Row k={t("曜日")} v={weekDay} />
            <Row k="ISO (UTC)" v={unixDate.toISOString()} />
            <Row k={t("相対時間")} v={relTime(Math.floor(unixDate.getTime() / 1000))} />
          </div>
          <div className={CARD}>
            <div className={SECT}>{t("世界の時刻")}</div>
            {TZ_LIST.slice(1).map((z) => (
              <Row key={z.id} k={z.label} v={unixDate.toLocaleString("en-GB", { timeZone: z.id, hour12: false })} />
            ))}
          </div>
          <div className={CARD}>
            <div className={SECT}>{t("日時の加減算")}</div>
            <div className="mt-2 flex flex-wrap items-center gap-1">
              <input className={NUM + " w-20"} value={adj.n} inputMode="numeric" onChange={(e) => setAdj((p) => ({ ...p, n: e.target.value }))} />
              <select className={SEL} value={adj.unit} onChange={(e) => setAdj((p) => ({ ...p, unit: e.target.value }))}>
                <option value="86400">{t("日")}</option>
                <option value="3600">{t("時間")}</option>
                <option value="60">{t("分")}</option>
                <option value="1">{t("秒")}</option>
              </select>
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("ずらす（マイナス可）")}</span>
            </div>
            {adjMs !== null && isFinite(adjMs) && (
              <div className="mt-2">
                <Row k={t("結果の日時")} v={new Date(adjMs).toLocaleString()} />
                <Row k={t("結果のUnix時間")} v={String(Math.floor(adjMs / 1000))} />
              </div>
            )}
          </div>
          <label className={LBL}>{t("もう1つのUnix時間（差を計算）")}
            <input className={NUM} value={other} inputMode="numeric" onChange={(e) => setOther(e.target.value)} />
          </label>
          {diffMs !== null && (
            <div className={CARD}>
              <Row k={t("差")} v={`${fmt(diffMs / 1000)} ${t("秒")}（${fmt(diffMs / 86400000, 2)} ${t("日")}）`} />
            </div>
          )}
        </>
      )}
      <label className={LBL}>{t("日時から変換")}
        <input type="datetime-local" className={IN + " w-full"} value={dt} onChange={(e) => setDt(e.target.value)} />
      </label>
      <div className={CARD}>
        <Row k={t("Unix時間（秒）")} v={dtUnix !== null && isFinite(dtUnix) ? String(dtUnix) : "—"} />
        {dtUnix !== null && isFinite(dtUnix) && <div className="mt-1"><CopyBtn text={String(dtUnix)} /></div>}
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("年月日から変換")}</div>
        <div className="mt-2 grid grid-cols-6 gap-1">
          {nf("y")}{nf("mo")}{nf("d")}{nf("h")}{nf("mi")}{nf("s")}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>{t("年")}</span><span>{t("月")}</span><span>{t("日")}</span><span>{t("時")}</span><span>{t("分")}</span><span>{t("秒")}</span>
        </div>
        {fieldDate && (
          <div className="mt-2">
            <Row k={t("Unix時間（秒）")} v={String(Math.floor(fieldDate.getTime() / 1000))} />
            <Row k={t("日時")} v={fieldDate.toLocaleString()} />
            <div className="mt-1"><CopyBtn text={String(Math.floor(fieldDate.getTime() / 1000))} /></div>
          </div>
        )}
      </div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- Cronチェッカー ---------------- */
function parseCronField(field: string, min: number, max: number): Set<number> | null {
  const out = new Set<number>();
  for (const part of field.split(",")) {
    const [rangePart, stepPart] = part.split("/");
    const step = stepPart !== undefined ? parseInt(stepPart, 10) : 1;
    if (!isFinite(step) || step < 1) return null;
    let lo = min, hi = max;
    if (rangePart === "*") { /* 全範囲 */ }
    else if (rangePart.includes("-")) {
      const [a, b] = rangePart.split("-").map((v) => parseInt(v, 10));
      lo = a; hi = b;
    } else {
      lo = parseInt(rangePart, 10); hi = lo;
    }
    if (!isFinite(lo) || !isFinite(hi) || lo < min || hi > max || lo > hi) return null;
    for (let i = lo; i <= hi; i += step) out.add(i);
  }
  return out;
}
function nextCronRuns(expr: string, count: number): Date[] | null {
  const f = expr.trim().split(/\s+/);
  if (f.length !== 5) return null;
  const mins = parseCronField(f[0], 0, 59);
  const hours = parseCronField(f[1], 0, 23);
  const dom = parseCronField(f[2], 1, 31);
  const mon = parseCronField(f[3], 1, 12);
  const dow = parseCronField(f[4], 0, 7);
  if (!mins || !hours || !dom || !mon || !dow) return null;
  const domRestricted = f[2] !== "*";
  const dowRestricted = f[4] !== "*";
  const res: Date[] = [];
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + 1);
  const limit = 366 * 24 * 60 * 2;
  for (let i = 0; i < limit && res.length < count; i++) {
    const domOk = dom.has(d.getDate());
    const dowOk = dow.has(d.getDay()) || (d.getDay() === 0 && dow.has(7));
    const dayOk = domRestricted && dowRestricted ? domOk || dowOk : domOk && dowOk;
    if (mon.has(d.getMonth() + 1) && dayOk && hours.has(d.getHours()) && mins.has(d.getMinutes())) {
      res.push(new Date(d));
    }
    d.setMinutes(d.getMinutes() + 1);
  }
  return res;
}
function cronErrorField(expr: string): string | null {
  const f = expr.trim().split(/\s+/);
  if (f.length !== 5) return t("フィールドは5つ必要です");
  const names = [t("分"), t("時"), t("日"), t("月"), t("曜日")];
  const ranges: [number, number][] = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
  for (let i = 0; i < 5; i++) {
    if (parseCronField(f[i], ranges[i][0], ranges[i][1]) === null) return `${names[i]}${t("の書き方が不正です")}`;
  }
  return null;
}
function cronDescribe(expr: string): string {
  const f = expr.trim().split(/\s+/);
  if (f.length !== 5) return "";
  const [mi, ho, dom, mon, dow] = f;
  const parts: string[] = [];
  if (mi === "*" && ho === "*") parts.push(t("毎分"));
  else if (ho === "*") parts.push(mi.includes("/") ? t("間隔ごと（分）") : `${mi}${t("分に毎時")}`);
  else if (mi === "0") parts.push(`${ho}${t("時ちょうど")}`);
  else parts.push(`${ho}${t("時")}${mi}${t("分")}`);
  if (dom !== "*" && mon === "*") parts.push(`${dom}${t("日")}`);
  if (mon !== "*") parts.push(`${mon}${t("月")}`);
  if (dow !== "*") {
    const names = [t("日"), t("月"), t("火"), t("水"), t("木"), t("金"), t("土")];
    const ds = dow.split(",").flatMap((p) => {
      if (p.includes("-")) {
        const [a, b] = p.split("-").map((v) => parseInt(v, 10));
        const r: number[] = [];
        for (let i = a; i <= b && i <= 7; i++) r.push(i % 7);
        return r;
      }
      const v = parseInt(p, 10);
      return isFinite(v) ? [v % 7] : [];
    });
    parts.push(`${t("曜日")}: ${[...new Set(ds)].sort().map((d) => names[d]).join("・")}`);
  }
  return parts.join(" ／ ");
}
const CRON_PRESETS: [string, string][] = [
  ["* * * * *", "毎分"], ["*/15 * * * *", "15分ごと"], ["0 * * * *", "毎時0分"],
  ["0 9 * * *", "毎日9時"], ["30 9 * * 1-5", "平日9時30分"], ["0 0 * * 0", "毎週日曜0時"],
  ["0 12 1 * *", "毎月1日12時"], ["0 0 1 1 *", "毎年1月1日0時"], ["0 22 * * 5", "毎週金曜22時"],
  ["*/5 9-18 * * *", "9時から18時まで5分ごと"],
];
export function CronparseApp() {
  const [expr, setExpr] = useLocal("webos.cronparse.expr.v1", "30 9 * * 1-5");
  const [count, setCount] = useState(10);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const hist = useHist("cron");
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const runs = useMemo(() => nextCronRuns(expr, count), [expr, count]);
  const errField = useMemo(() => cronErrorField(expr), [expr]);
  const desc = useMemo(() => (errField ? "" : cronDescribe(expr)), [expr, errField]);
  useAutoHist(expr, expr, hist.add);
  const next = runs && runs.length ? runs[0] : null;
  const remain = next ? Math.max(0, Math.floor((next.getTime() - nowTick) / 1000)) : null;
  const remainText = remain !== null
    ? `${Math.floor(remain / 86400)}${t("日")} ${Math.floor((remain % 86400) / 3600)}${t("時間")} ${Math.floor((remain % 3600) / 60)}${t("分")} ${remain % 60}${t("秒")}`
    : "—";
  const gaps = runs && runs.length > 1
    ? runs.slice(1).map((d, i) => (d.getTime() - runs[i].getTime()) / 60000)
    : [];
  const avgGap = gaps.length ? gaps.reduce((s, v) => s + v, 0) / gaps.length : null;
  const perDay = runs ? runs.filter((d) => d.getTime() - runs[0].getTime() < 86400000).length : 0;
  const dowNames = [t("日"), t("月"), t("火"), t("水"), t("木"), t("金"), t("土")];
  const setField = (idx: number, value: string) => {
    const f = expr.trim().split(/\s+/);
    while (f.length < 5) f.push("*");
    f[idx] = value;
    setExpr(f.slice(0, 5).join(" "));
  };
  const fNow = expr.trim().split(/\s+/);
  return (
    <div className={ROOT}>
      <Head icon="alarm-clock" title={t("Cronチェッカー")} sub={t("Cron式の説明と次の実行日時")} acc="lime" />
      <label className={LBL}>{t("Cron式（分 時 日 月 曜日）")}
        <input className={NUM} value={expr} onChange={(e) => setExpr(e.target.value)} placeholder="30 9 * * 1-5" />
      </label>
      <div className="flex flex-wrap gap-2">
        {CRON_PRESETS.map(([e, name]) => (
          <button key={e} className={expr === e ? BTN : BTN2} onClick={() => setExpr(e)}>{t(name)}</button>
        ))}
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("フィールドをタップで変更")}</div>
        <div className="mt-2 flex flex-wrap gap-1">
          {[t("分"), t("時"), t("曜日")].map((lb, fi) => {
            const idx = fi === 2 ? 4 : fi;
            const opts = idx === 0 ? ["*", "0", "*/5", "*/15", "30"] : idx === 1 ? ["*", "0", "9", "12", "9-18"] : ["*", "0", "1-5", "6", "1,3,5"];
            return (
              <span key={lb} className="flex items-center gap-1">
                <span className="text-xs text-slate-500 dark:text-slate-400">{lb}</span>
                {opts.map((o) => (
                  <button key={o} className={(fNow[idx] ?? "*") === o ? BTN : BTN2} onClick={() => setField(idx, o)}>{o}</button>
                ))}
              </span>
            );
          })}
        </div>
      </div>
      {errField
        ? <div className="text-sm text-amber-600 dark:text-amber-300">{errField}</div>
        : runs === null
          ? <div className="text-sm text-amber-600 dark:text-amber-300">{t("Cron式を解釈できません")}</div>
          : runs.length === 0
            ? <div className="text-sm text-amber-600 dark:text-amber-300">{t("今後2年以内に実行日時がありません")}</div>
            : (
              <>
                <div className="grid gap-2 sm:grid-cols-3">
                  <Kpi k={t("説明")} v={desc} acc="lime" />
                  <Kpi k={t("次回まで")} v={remainText} acc="lime" />
                  <Kpi k={t("平均間隔")} v={avgGap !== null ? `${fmt(avgGap, 0)} ${t("分")}（${t("初日")} ${perDay} ${t("回")}）` : "—"} acc="lime" />
                </div>
                <div className={CARD}>
                  <div className="mb-1 flex items-center justify-between">
                    <span className={SECT}>{t("次の実行日時")}</span>
                    <span className="flex items-center gap-1">
                      <select className={SEL} value={count} onChange={(e) => setCount(parseInt(e.target.value, 10))}>
                        {[5, 10, 20].map((c) => <option key={c} value={c}>{c} {t("件")}</option>)}
                      </select>
                      <CopyBtn text={runs.map((d) => d.toLocaleString()).join("\n")} label={t("一覧をコピー")} />
                    </span>
                  </div>
                  {runs.map((d, i) => (
                    <Row key={i} k={`${i + 1}（${dowNames[d.getDay()]})`} v={d.toLocaleString()} />
                  ))}
                </div>
              </>
            )}
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("曜日は0と7が日曜、1が月曜です。* , - / が使えます")}</div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} onPick={setExpr} />
    </div>
  );
}

/* ---------------- パレット生成 ---------------- */
function hexToHsl(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return [h, s * 100, l * 100];
}
function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360, sn = Math.min(100, Math.max(0, s)) / 100, ln = Math.min(100, Math.max(0, l)) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  const [r, g, b] = hn < 60 ? [c, x, 0] : hn < 120 ? [x, c, 0] : hn < 180 ? [0, c, x] : hn < 240 ? [0, x, c] : hn < 300 ? [x, 0, c] : [c, 0, x];
  const to = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
function Swatch({ hex }: { hex: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="flex flex-col items-center gap-1" onClick={async () => {
      try { await navigator.clipboard.writeText(hex); setDone(true); setTimeout(() => setDone(false), 1200); } catch { /* clipboard unavailable */ }
    }}>
      <span className="h-12 w-full rounded-lg ring-1 ring-slate-300 dark:ring-slate-600" style={{ background: hex }} />
      <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">{done ? t("コピーしました") : hex}</span>
    </button>
  );
}
export function PaletteApp() {
  const [base, setBase] = useLocal("webos.palette.base.v1", "#3b82f6");
  const [hexInput, setHexInput] = useState("");
  const [saved, setSaved] = useLocal<string[]>(`webos.newtool.palette.saved.v1`, []);
  const hist = useHist("palette");
  const [h, s, l] = hexToHsl(base);
  const groups: [string, string[]][] = [
    [t("補色"), [base, hslToHex(h + 180, s, l)]],
    [t("類似色"), [hslToHex(h - 30, s, l), base, hslToHex(h + 30, s, l)]],
    [t("トライアド"), [base, hslToHex(h + 120, s, l), hslToHex(h + 240, s, l)]],
    [t("スプリット補色"), [base, hslToHex(h + 150, s, l), hslToHex(h + 210, s, l)]],
    [t("テトラード"), [base, hslToHex(h + 90, s, l), hslToHex(h + 180, s, l), hslToHex(h + 270, s, l)]],
    [t("明暗"), [hslToHex(h, s, 15), hslToHex(h, s, 35), base, hslToHex(h, s, 70), hslToHex(h, s, 88)]],
    [t("彩度の段階"), [hslToHex(h, 15, l), hslToHex(h, 40, l), base, hslToHex(h, 100, l)]],
  ];
  const allColors = [...new Set(groups.flatMap(([, cs]) => cs))];
  const cssText = ":root {\n" + allColors.map((c, i) => `  --color-${i + 1}: ${c};`).join("\n") + "\n}";
  const gradCss = `linear-gradient(90deg, ${base}, ${hslToHex(h + 180, s, l)})`;
  useAutoHist(base, base, hist.add);
  const setHue = (nh: number) => setBase(hslToHex(nh, s, l));
  return (
    <div className={ROOT}>
      <Head icon="palette" title={t("パレット生成")} sub={t("ベース色から配色パターンを作る")} acc="fuchsia" />
      <label className={LBL}>{t("ベース色")}
        <span className="flex items-center gap-2">
          <input type="color" className="h-10 w-16 cursor-pointer rounded bg-white ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-700" value={base} onChange={(e) => setBase(e.target.value)} />
          <span className="font-mono text-sm">{base}</span>
          <button className={BTN2} onClick={() => setBase(hslToHex(Math.random() * 360, 55 + Math.random() * 40, 45 + Math.random() * 20))}>{t("ランダム")}</button>
        </span>
      </label>
      <span className="flex gap-1">
        <input className={NUM} value={hexInput} placeholder="#3b82f6" onChange={(e) => setHexInput(e.target.value)} />
        <button className={BTN2} onClick={() => { if (/^#[0-9a-fA-F]{6}$/.test(hexInput.trim())) setBase(hexInput.trim().toLowerCase()); }}>{t("この色にする")}</button>
      </span>
      <label className={LBL}>{t("色相")}: {fmt(h, 0)}°
        <input type="range" min={0} max={360} value={Math.round(h)} onChange={(e) => setHue(parseInt(e.target.value, 10))} className="w-full" />
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        <Kpi k={t("白文字とのコントラスト")} v={fmt(contrast(base, "#ffffff"), 2)} acc="fuchsia" />
        <Kpi k={t("黒文字とのコントラスト")} v={fmt(contrast(base, "#000000"), 2)} acc="fuchsia" />
      </div>
      {groups.map(([name, colors]) => (
        <div key={name} className={CARD}>
          <div className={SECT + " mb-2"}>{name}</div>
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${colors.length}, minmax(0,1fr))` }}>
            {colors.map((c, i) => <Swatch key={i} hex={c} />)}
          </div>
        </div>
      ))}
      <div className={CARD}>
        <div className="mb-2 flex h-10 rounded-lg ring-1 ring-slate-300 dark:ring-slate-600" style={{ background: gradCss }} />
        <div className="flex flex-wrap gap-2">
          <CopyBtn text={allColors.join(", ")} label={t("全色をコピー")} />
          <CopyBtn text={gradCss} label={t("グラデーションCSSをコピー")} />
          <button className={BTN2} onClick={() => saveTextFile("palette.css", cssText, "text/css")}>{t("CSS変数で保存")}</button>
          <button className={BTN2} onClick={() => setSaved((p) => [base, ...p.filter((x) => x !== base)].slice(0, 20))}>{t("この色を保存")}</button>
        </div>
      </div>
      {saved.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("保存した色")}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {saved.map((c) => (
              <span key={c} className="flex flex-col items-center gap-1">
                <button className="flex flex-col items-center gap-1" onClick={() => setBase(c)}>
                  <span className="h-8 w-8 rounded-lg ring-1 ring-slate-300 dark:ring-slate-600" style={{ background: c }} />
                  <span className="font-mono text-[10px]">{c}</span>
                </button>
                <button className="px-1 text-xs leading-none text-rose-600 transition hover:text-rose-500 dark:text-rose-300"
                  onClick={() => setSaved((p) => p.filter((x) => x !== c))}><LucideGlyph name="x" size={13} /></button>
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("色をタップするとカラーコードをコピーします")}</div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} onPick={setBase} />
    </div>
  );
}

/* ---------------- CSS単位変換 ---------------- */
export function CssunitApp() {
  const [val, setVal] = useState("16");
  const [unit, setUnit] = useState("px");
  const [basePx, setBasePx] = useState("16");
  const [vw, setVw] = useState("1280");
  const [vh, setVh] = useState("800");
  const [digits, setDigits] = useState(4);
  const [paste, setPaste] = useState("");
  const hist = useHist("cssunit");
  const B = num(basePx) || 16;
  const toPx: Record<string, number> = {
    px: 1, rem: B, em: B, pt: 96 / 72, "%": B / 100,
    vw: (num(vw) || 1280) / 100, vh: (num(vh) || 800) / 100,
    cm: 96 / 2.54, mm: 96 / 25.4, in: 96,
  };
  const px = num(val) * (toPx[unit] ?? 1);
  const units = Object.keys(toPx);
  const allText = units.map((u) => `${u}: ${fmt(px / (toPx[u] ?? 1), digits)}`).join("\n");
  useAutoHist(`${val}|${unit}`, `${val}${unit} = ${fmt(px, digits)}px`, hist.add);
  const applyPaste = () => {
    const m = paste.trim().match(/^(-?[\d.]+)\s*(px|rem|em|pt|%|vw|vh|cm|mm|in)$/);
    if (m) { setVal(m[1]); setUnit(m[2]); }
  };
  return (
    <div className={ROOT}>
      <Head icon="ruler" title={t("CSS単位変換")} sub={t("px・rem・%・vwなどの相互変換")} acc="sky" />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("値")}
          <span className="flex gap-1">
            <input className={NUM} value={val} inputMode="decimal" onChange={(e) => setVal(e.target.value)} />
            <select className={SEL} value={unit} onChange={(e) => setUnit(e.target.value)}>
              {units.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </span>
        </label>
        <label className={LBL}>{t("基準フォントサイズ（px）")}
          <span className="flex gap-1">
            <input className={NUM} value={basePx} inputMode="decimal" onChange={(e) => setBasePx(e.target.value)} />
            {[14, 15, 16, 18].map((b) => (
              <button key={b} className={BTN2} onClick={() => setBasePx(String(b))}>{b}</button>
            ))}
          </span>
        </label>
        <label className={LBL}>{t("画面の幅（px）")}
          <input className={NUM} value={vw} inputMode="decimal" onChange={(e) => setVw(e.target.value)} />
        </label>
        <label className={LBL}>{t("画面の高さ（px）")}
          <input className={NUM} value={vh} inputMode="decimal" onChange={(e) => setVh(e.target.value)} />
        </label>
      </div>
      <span className="flex gap-1">
        <input className={IN + " flex-1 font-mono"} value={paste} placeholder="1.5rem" onChange={(e) => setPaste(e.target.value)} />
        <button className={BTN2} onClick={applyPaste}>{t("読み取る")}</button>
      </span>
      <div className={CARD}>
        {units.map((u) => {
          const v = fmt(px / (toPx[u] ?? 1), digits);
          return (
            <div key={u} className="flex min-h-10 items-center justify-between gap-2 rounded-[10px] px-2 py-1 transition hover:bg-slate-50 dark:hover:bg-white/5">
              <span className="text-xs text-slate-500 dark:text-slate-400">{u}</span>
              <button className="font-mono text-sm tabular-nums hover:text-sky-600 dark:hover:text-sky-300" title={t("タップでコピー")}
                onClick={async () => { try { await navigator.clipboard.writeText(v); } catch { /* ignore */ } }}>{v}</button>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("小数桁")}
          <select className={SEL} value={digits} onChange={(e) => setDigits(parseInt(e.target.value, 10))}>
            {[2, 4, 6].map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        <CopyBtn text={allText} label={t("全結果をコピー")} />
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("プレビュー")}</div>
        <div className="mt-1 truncate" style={{ fontSize: `${Math.min(96, Math.max(6, px))}px` }}>
          {t("サンプル文字")} Ag
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400">{fmt(px, 2)} px {t("で表示しています")}</div>
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("px → rem 早見表")}</div>
        <div className="mt-1 grid grid-cols-4 gap-1 font-mono text-xs">
          {[8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48].map((p) => (
            <button key={p} className="rounded bg-slate-100 px-1 py-0.5 text-left transition hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700"
              onClick={() => { setVal(String(p)); setUnit("px"); }}>
              {p}px = {fmt(p / B, 3)}rem
            </button>
          ))}
        </div>
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("%は基準フォントサイズに対する割合として計算します")}</div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- CSVビューア ---------------- */
function parseCsv(text: string, delim = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++; } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else if (c !== "\r") cur += c;
  }
  if (cur !== "" || row.length > 0) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.length > 1 || (r[0] ?? "") !== "");
}
function csvEscape(v: string, delim: string): string {
  return v.includes(delim) || v.includes('"') || v.includes("\n") ? `"${v.replace(/"/g, '""')}"` : v;
}
export function CsvviewApp() {
  const [text, setText] = useLocal("webos.csvview.text.v1", "名前,点数,クラス\n田中,85,A\n佐藤,92,B\n鈴木,78,A");
  const [filter, setFilter] = useState("");
  const [sortCol, setSortCol] = useState(-1);
  const [sortAsc, setSortAsc] = useState(true);
  const [delim, setDelim] = useState(",");
  const [hidden, setHidden] = useState<number[]>([]);
  const [limit, setLimit] = useState(50);
  const rows = useMemo(() => parseCsv(text, delim), [text, delim]);
  const head = rows[0] ?? [];
  const bodyAll = useMemo(() => {
    let bs = rows.slice(1);
    if (filter) bs = bs.filter((r) => r.some((c) => c.toLowerCase().includes(filter.toLowerCase())));
    if (sortCol >= 0) {
      bs = [...bs].sort((a, b) => {
        const x = a[sortCol] ?? "", y = b[sortCol] ?? "";
        const nx = parseFloat(x), ny = parseFloat(y);
        const cmp = isFinite(nx) && isFinite(ny) ? nx - ny : x.localeCompare(y);
        return sortAsc ? cmp : -cmp;
      });
    }
    return bs;
  }, [rows, filter, sortCol, sortAsc]);
  const body = bodyAll.slice(0, limit);
  const setCell = (ri: number, ci: number, v: string) => {
    const all = rows.map((r) => [...r]);
    while ((all[ri + 1]?.length ?? 0) <= ci) all[ri + 1].push("");
    all[ri + 1][ci] = v;
    setText(all.map((r) => r.map((c) => csvEscape(c, delim)).join(delim)).join("\n"));
  };
  const deleteRow = (ri: number) => {
    const all = rows.filter((_, i) => i !== ri + 1);
    setText(all.map((r) => r.map((c) => csvEscape(c, delim)).join(delim)).join("\n"));
  };
  const addRow = () => {
    const all = [...rows, Array(head.length).fill("")];
    setText(all.map((r) => r.map((c) => csvEscape(c, delim)).join(delim)).join("\n"));
  };
  const dedupe = () => {
    const seen = new Set<string>();
    const all = [rows[0], ...rows.slice(1).filter((r) => {
      const k = r.join("\u{1}");
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })];
    setText(all.map((r) => r.map((c) => csvEscape(c, delim)).join(delim)).join("\n"));
  };
  const colStats = head.map((_, ci) => {
    const vals = rows.slice(1).map((r) => parseFloat(r[ci] ?? "")).filter((v) => isFinite(v));
    if (!vals.length) return null;
    return { sum: vals.reduce((s, v) => s + v, 0), avg: vals.reduce((s, v) => s + v, 0) / vals.length, max: Math.max(...vals), min: Math.min(...vals) };
  });
  const emptyCells = rows.reduce((s, r) => s + r.filter((c) => c === "").length, 0);
  const visibleCols = head.map((_, i) => i).filter((i) => !hidden.includes(i));
  return (
    <div className={ROOT}>
      <Head icon="clipboard-list" title={t("CSVビューア")} sub={t("CSVの表示・編集・集計")} acc="emerald" />
      <label className={LBL}>{t("CSVを貼り付け")}
        <textarea className={IN + " min-h-24 font-mono"} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <label className={BTN2 + " cursor-pointer"}>{t("ファイルを読み込む")}
          <input type="file" accept=".csv,.tsv,.txt" className="hidden" onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            f.text().then((tx) => {
              setText(tx);
              if (f.name.endsWith(".tsv") || tx.split("\n")[0]?.includes("\t")) setDelim("\t");
            }).catch(() => { /* read error */ });
            e.target.value = "";
          }} />
        </label>
        <button className={BTN2} onClick={() => saveTextFile("data.csv", text, "text/csv")}>{t("CSVで保存")}</button>
        <button className={BTN2} onClick={() => saveTextFile("data.json", JSON.stringify(rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""]))), null, 2), "application/json")}>{t("JSONで保存")}</button>
        <button className={BTN2} onClick={() => saveTextFile("filtered.csv", [head, ...bodyAll].map((r) => r.map((c) => csvEscape(c, delim)).join(delim)).join("\n"), "text/csv")}>{t("絞り込み結果")} CSV</button>
        <button className={BTN2} onClick={addRow}>{t("行を追加")}</button>
        <button className={BTN2} onClick={dedupe}>{t("重複行を削除")}</button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("区切り文字")}
          <select className={SEL} value={delim} onChange={(e) => setDelim(e.target.value)}>
            <option value=",">{t("カンマ")}</option>
            <option value={"\t"}>{t("タブ")}</option>
            <option value=";">{t("セミコロン")}</option>
          </select>
        </label>
        <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("表示行数")}
          <select className={SEL} value={limit} onChange={(e) => setLimit(parseInt(e.target.value, 10))}>
            {[20, 50, 100, 100000].map((n) => <option key={n} value={n}>{n >= 100000 ? t("全て") : n}</option>)}
          </select>
        </label>
      </div>
      <label className={LBL}>{t("フィルタ（部分一致）")}
        <input className={IN + " w-full"} value={filter} onChange={(e) => setFilter(e.target.value)} />
      </label>
      {head.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {head.map((h, i) => (
            <button key={i} className={hidden.includes(i) ? BTN2 + " opacity-50" : BTN2}
              onClick={() => setHidden((p) => p.includes(i) ? p.filter((x) => x !== i) : [...p, i])}>
              {h}
            </button>
          ))}
          <span className="text-xs text-slate-500 dark:text-slate-400">{t("列の表示・非表示")}</span>
        </div>
      )}
      {head.length > 0 ? (
        <div className="overflow-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                {visibleCols.map((i) => (
                  <th key={i} className="cursor-pointer border border-slate-200 bg-slate-50 px-2 py-1 text-left transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
                    onClick={() => { if (sortCol === i) setSortAsc(!sortAsc); else { setSortCol(i); setSortAsc(true); } }}>
                    {head[i]}{sortCol === i ? (sortAsc ? " ▲" : " ▼") : ""}
                  </th>
                ))}
                <th className="border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-700 dark:bg-slate-800" />
              </tr>
            </thead>
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri}>
                  {visibleCols.map((ci) => (
                    <td key={ci} className="border border-slate-200 px-1 py-0.5 dark:border-slate-700/60">
                      <input className="w-full bg-transparent px-1 py-0.5 font-mono text-xs" value={r[ci] ?? ""}
                        onChange={(e) => setCell(ri, ci, e.target.value)} />
                    </td>
                  ))}
                  <td className="border border-slate-200 px-1 py-0.5 text-center dark:border-slate-700/60">
                    <button className="text-xs text-rose-600 transition hover:text-rose-500 dark:text-rose-300" onClick={() => deleteRow(ri)}><LucideGlyph name="x" size={13} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="text-sm text-slate-500 dark:text-slate-400">{t("CSVを入力してください")}</div>}
      <div className="grid gap-2 sm:grid-cols-3">
        <Kpi k={t("行数・列数")} v={`${rows.length - 1} × ${head.length}`} acc="emerald" />
        <Kpi k={t("絞り込み結果")} v={`${bodyAll.length} ${t("行")}`} acc="emerald" />
        <Kpi k={t("空のセル")} v={String(emptyCells)} acc="emerald" />
      </div>
      {colStats.some(Boolean) && (
        <div className={CARD}>
          <div className={SECT}>{t("数値列の集計")}</div>
          {head.map((h, i) => colStats[i] ? (
            <Row key={i} k={h} v={`${t("合計")} ${fmt(colStats[i]!.sum, 2)} / ${t("平均")} ${fmt(colStats[i]!.avg, 2)} / ${t("最大")} ${fmt(colStats[i]!.max, 2)} / ${t("最小")} ${fmt(colStats[i]!.min, 2)}`} />
          ) : null)}
        </div>
      )}
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("見出しをタップするとその列でソートします。セルは直接編集できます")}</div>
    </div>
  );
}

/* ---------------- パスフレーズ生成 ---------------- */
const PASSPHRASE_WORDS = [
  "apple", "river", "mountain", "cloud", "forest", "ocean", "sunny", "happy",
  "tiger", "eagle", "maple", "coffee", "garden", "bridge", "window", "planet",
  "silver", "golden", "winter", "summer", "autumn", "spring", "morning", "evening",
  "piano", "guitar", "rocket", "castle", "island", "desert", "meadow", "harbor",
  "breeze", "thunder", "crystal", "velvet", "amber", "coral", "ivory", "jade",
  "lemon", "melon", "peach", "grape", "cherry", "walnut", "hazel", "willow",
  "falcon", "otter", "badger", "lynx", "heron", "violin", "cello", "trumpet",
  "lantern", "compass", "anchor", "saddle", "basket", "candle", "mirror", "ribbon",
];
const PASSPHRASE_WORDS_JA = [
  "そら", "うみ", "やま", "かわ", "もり", "はな", "ほし", "つき",
  "ゆき", "あめ", "かぜ", "ひかり", "ねこ", "いぬ", "とり", "さかな",
  "りんご", "みかん", "もも", "ぶどう", "さくら", "まつ", "たけ", "うめ",
  "でんしゃ", "ふね", "ひこうき", "じてんしゃ", "ぼうし", "かさ", "ほん", "えんぴつ",
  "あさ", "ひる", "ゆうがた", "よる", "はる", "なつ", "あき", "ふゆ",
];
const SYMBOLS = "!@#$%&*?";
function secureIndex(max: number): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % max;
}
export function PassphraseApp() {
  const [count, setCount] = useState(4);
  const [sep, setSep] = useState("-");
  const [capMode, setCapMode] = useState<"none" | "first" | "all">("first");
  const [numDigits, setNumDigits] = useState(2);
  const [withSymbol, setWithSymbol] = useState(false);
  const [lang, setLang] = useState<"en" | "ja">("en");
  const [phrases, setPhrases] = useState<string[]>([]);
  const [favs, setFavs] = useLocal<string[]>(`webos.newtool.passphrase.favs.v1`, []);
  const hist = useHist("passphrase");
  const words = lang === "ja" ? PASSPHRASE_WORDS_JA : PASSPHRASE_WORDS;
  const genOne = (): string => {
    const ws = Array.from({ length: count }, () => {
      const w = words[secureIndex(words.length)];
      return capMode === "first" ? w.charAt(0).toUpperCase() + w.slice(1) : capMode === "all" ? w.toUpperCase() : w;
    });
    let p = ws.join(sep);
    if (numDigits > 0) p += sep + String(secureIndex(10 ** numDigits)).padStart(numDigits, "0");
    if (withSymbol) p += SYMBOLS[secureIndex(SYMBOLS.length)];
    return p;
  };
  const gen = () => {
    const list = Array.from({ length: 5 }, genOne);
    setPhrases(list);
    hist.add(list[0]);
  };
  useEffect(() => { gen(); /* 初回生成 */ }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const entropy = Math.round(count * Math.log2(words.length) + (numDigits > 0 ? numDigits * Math.log2(10) : 0) + (withSymbol ? 3 : 0));
  const strength = entropy < 40 ? t("弱め") : entropy < 60 ? t("ふつう") : entropy < 80 ? t("強め") : t("とても強い");
  return (
    <div className={ROOT}>
      <Head icon="key-round" title={t("パスフレーズ生成")} sub={t("覚えやすく強いパスフレーズを作る")} acc="amber" />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LBL}>{t("単語数")}: {count}
          <input type="range" min={2} max={10} value={count} onChange={(e) => setCount(parseInt(e.target.value, 10))} className="w-full" />
        </label>
        <label className={LBL}>{t("区切り文字")}
          <select className={SEL} value={sep} onChange={(e) => setSep(e.target.value)}>
            <option value="-">-</option>
            <option value="_">_</option>
            <option value=".">.</option>
            <option value=" ">{t("スペース")}</option>
            <option value="">{t("なし")}</option>
          </select>
        </label>
        <label className={LBL}>{t("単語リスト")}
          <select className={SEL} value={lang} onChange={(e) => setLang(e.target.value as "en" | "ja")}>
            <option value="en">{t("英語")}</option>
            <option value="ja">{t("日本語")}</option>
          </select>
        </label>
        <label className={LBL}>{t("大文字")}
          <select className={SEL} value={capMode} onChange={(e) => setCapMode(e.target.value as typeof capMode)}>
            <option value="none">{t("なし")}</option>
            <option value="first">{t("先頭だけ")}</option>
            <option value="all">{t("全部")}</option>
          </select>
        </label>
        <label className={LBL}>{t("数字の桁数")}
          <select className={SEL} value={numDigits} onChange={(e) => setNumDigits(parseInt(e.target.value, 10))}>
            {[0, 2, 3, 4].map((d) => <option key={d} value={d}>{d === 0 ? t("付けない") : d}</option>)}
          </select>
        </label>
        <label className="flex items-end gap-2 pb-1 text-sm">
          <Switch checked={withSymbol} onChange={setWithSymbol} label={t("記号を付ける")} />{t("記号を付ける")}
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Kpi k={t("強さの目安")} v={`${entropy} bit（${strength}）`} acc="amber" />
        <Kpi k={t("単語リスト")} v={`${words.length} ${t("語")}`} acc="amber" />
      </div>
      <button className={BTN} onClick={gen}>{t("5件生成する")}</button>
      <div className="flex flex-col gap-2">
        {phrases.map((p, i) => (
          <div key={i} className={CARD + " flex items-center justify-between gap-2"}>
            <span className="break-all font-mono">{p}</span>
            <span className="flex shrink-0 gap-1">
              <CopyBtn text={p} />
              <button className={BTN2} onClick={() => setFavs((fv) => [p, ...fv.filter((x) => x !== p)].slice(0, 20))}><LucideGlyph name="star" size={14} color="#f59e0b" /></button>
            </span>
          </div>
        ))}
      </div>
      <div><CopyBtn text={phrases.join("\n")} label={t("全部コピー")} /></div>
      {favs.length > 0 && (
        <div className={CARD}>
          <div className={SECT}><LucideGlyph name="star" size={12} color="#f59e0b" /> {t("お気に入り")}</div>
          {favs.map((f) => (
            <div key={f} className="flex min-h-10 items-center justify-between gap-2 rounded-[10px] px-2 py-1 transition hover:bg-slate-50 dark:hover:bg-white/5">
              <span className="break-all font-mono text-xs">{f}</span>
              <span className="flex shrink-0 items-center gap-1">
                <CopyBtn text={f} />
                <button className="px-1 text-xs text-rose-600 transition hover:text-rose-500 dark:text-rose-300"
                  onClick={() => setFavs((p) => p.filter((x) => x !== f))}><LucideGlyph name="x" size={13} /></button>
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("単語リストからランダムに選んだ覚えやすいパスフレーズです")}</div>
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* ---------------- ラップタイマー ---------------- */
function fmtDuration(ms: number): string {
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const cs = Math.floor((ms % 1000) / 10);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}
function fmtSigned(ms: number): string {
  const sign = ms >= 0 ? "+" : "-";
  return sign + fmtDuration(Math.abs(ms));
}
interface LapSession { at: number; total: number; laps: number[] }
export function LaptimerApp() {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [laps, setLaps] = useState<number[]>([]);
  const [targetSec, setTargetSec] = useState("60");
  const [sound, setSound] = useState(true);
  const [sessions, setSessions] = useLocal<LapSession[]>(`webos.newtool.laptimer.sessions.v1`, []);
  const startRef = useRef(0);
  const accRef = useRef(0);
  const rafRef = useRef(0);
  const tick = () => {
    setElapsed(accRef.current + (performance.now() - startRef.current));
    rafRef.current = requestAnimationFrame(tick);
  };
  const start = () => {
    startRef.current = performance.now();
    setRunning(true);
    rafRef.current = requestAnimationFrame(tick);
  };
  const stop = () => {
    accRef.current += performance.now() - startRef.current;
    setRunning(false);
    cancelAnimationFrame(rafRef.current);
    setElapsed(accRef.current);
  };
  const reset = () => {
    cancelAnimationFrame(rafRef.current);
    accRef.current = 0;
    setElapsed(0);
    setLaps([]);
    setRunning(false);
  };
  const doLap = () => {
    if (!running) return;
    setLaps((p) => [...p, elapsed]);
    if (sound) beep(880, 0.06, "sine", 0.1);
  };
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === "Space") { e.preventDefault(); if (running) stop(); else start(); }
      if (e.code === "KeyL") doLap();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const lapTimes = laps.map((v, i) => v - (laps[i - 1] ?? 0));
  const fastest = lapTimes.length ? Math.min(...lapTimes) : null;
  const slowest = lapTimes.length ? Math.max(...lapTimes) : null;
  const avg = lapTimes.length ? lapTimes.reduce((s, v) => s + v, 0) / lapTimes.length : null;
  const targetMs = num(targetSec) * 1000;
  const maxLap = slowest ?? 1;
  const csv = "lap,split,total\n" + laps.map((v, i) => `${i + 1},${(lapTimes[i] / 1000).toFixed(2)},${(v / 1000).toFixed(2)}`).join("\n");
  const saveSession = () => {
    if (!laps.length) return;
    setSessions((p) => [{ at: Date.now(), total: elapsed, laps: [...laps] }, ...p].slice(0, 10));
  };
  return (
    <div className={ROOT}>
      <Head icon="timer" title={t("ラップタイマー")} sub={t("ラップの記録・比較・保存")} acc="cyan" />
      <div className="text-center font-mono text-5xl font-semibold tabular-nums tracking-tight">{fmtDuration(elapsed)}</div>
      <div className="flex flex-wrap justify-center gap-2">
        {running
          ? <button className={BTN} onClick={stop}>{t("ストップ")}</button>
          : <button className={BTN} onClick={start}>{elapsed > 0 ? t("再開") : t("スタート")}</button>}
        <button className={BTN2} disabled={!running} onClick={doLap}>{t("ラップ")}</button>
        <button className={BTN2} onClick={reset}>{t("リセット")}</button>
        <button className={BTN2} disabled={!laps.length} onClick={saveSession}>{t("記録を保存")}</button>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
        <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("目標ラップ（秒）")}
          <input className={NUM + " w-20"} value={targetSec} inputMode="decimal" onChange={(e) => setTargetSec(e.target.value)} />
        </label>
        <label className="flex items-center gap-2"><Switch checked={sound} onChange={setSound} label={t("ラップ音")} />{t("ラップ音")}</label>
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("スペースキーで開始・停止、Lキーでラップ")}</span>
      </div>
      {laps.length > 0 && (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            <Kpi k={t("最速ラップ")} v={fastest !== null ? fmtDuration(fastest) : "—"} acc="cyan" />
            <Kpi k={t("最遅ラップ")} v={slowest !== null ? fmtDuration(slowest) : "—"} acc="cyan" />
            <Kpi k={t("平均ラップ")} v={avg !== null ? fmtDuration(avg) : "—"} acc="cyan" />
          </div>
          <div className={CARD}>
            <div className="mb-2 flex items-center justify-between">
              <span className={SECT}>{t("ラップ一覧")}</span>
              <span className="flex gap-1">
                <CopyBtn text={laps.map((v, i) => `${i + 1}: ${fmtDuration(lapTimes[i])}`).join("\n")} label={t("コピー")} />
                <button className={BTN2} onClick={() => saveTextFile("laps.csv", csv, "text/csv")}>CSV</button>
              </span>
            </div>
            <div className="flex flex-col gap-1">
              {laps.map((v, i) => {
                const lt = lapTimes[i];
                const diff = i > 0 ? lt - lapTimes[i - 1] : null;
                const isFast = fastest !== null && lt === fastest;
                const isSlow = slowest !== null && lt === slowest && fastest !== slowest;
                return (
                  <div key={i} className="flex items-center gap-2">
                    <span className={`w-14 shrink-0 text-xs ${isFast ? "font-bold text-emerald-600 dark:text-emerald-300" : isSlow ? "font-bold text-rose-600 dark:text-rose-300" : "text-slate-500 dark:text-slate-400"}`}>
                      {t("ラップ")} {i + 1}
                    </span>
                    <span className="h-3 shrink-0 rounded bg-sky-500/70" style={{ width: `${Math.max(4, (lt / maxLap) * 40)}%` }} />
                    <span className="font-mono text-xs">{fmtDuration(lt)}</span>
                    {diff !== null && <span className={`font-mono text-[11px] ${diff <= 0 ? "text-emerald-600 dark:text-emerald-300" : "text-rose-600 dark:text-rose-300"}`}>{fmtSigned(diff)}</span>}
                    {targetMs > 0 && <span className="text-[11px] text-slate-500 dark:text-slate-400">{lt <= targetMs ? `◎ ${t("目標達成")}` : `${t("目標まで")} ${fmtDuration(lt - targetMs)}`}</span>}
                    <button className="ml-auto text-xs text-rose-600 dark:text-rose-300" onClick={() => setLaps((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
                  </div>
                );
              })}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("合計")} {fmtDuration(elapsed)}</div>
          </div>
        </>
      )}
      {sessions.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("保存した記録")}</div>
          {sessions.map((s, i) => (
            <div key={i} className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700/50 py-1 last:border-0">
              <span className="text-xs tabular-nums text-slate-600 dark:text-slate-300">{new Date(s.at).toLocaleString()} ・ {s.laps.length} {t("ラップ")} ・ {fmtDuration(s.total)}</span>
              <span className="flex shrink-0 items-center gap-1">
                <button className={BTN2} onClick={() => { reset(); setLaps(s.laps); accRef.current = s.total; setElapsed(s.total); }}>{t("呼び出す")}</button>
                <button className="px-1 text-xs text-rose-600 transition hover:text-rose-500 dark:text-rose-300"
                  onClick={() => setSessions((p) => p.filter((_, j) => j !== i))}><LucideGlyph name="x" size={13} /></button>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- BPMカウンター ---------------- */
const TEMPO_NAMES: [number, string][] = [
  [40, "Largo"], [60, "Adagio"], [76, "Andante"], [108, "Moderato"],
  [120, "Allegro"], [156, "Vivace"], [176, "Presto"], [9999, "Prestissimo"],
];
export function BpmcounterApp() {
  const [taps, setTaps] = useState<number[]>([]);
  const [sound, setSound] = useState(true);
  const [resetSec, setResetSec] = useState(5);
  const [metroBpm, setMetroBpm] = useState(100);
  const [beats, setBeats] = useState(4);
  const [playing, setPlaying] = useState(false);
  const [beatCount, setBeatCount] = useState(0);
  const [history, setHistory] = useLocal<number[]>(`webos.newtool.bpm.hist.v1`, []);
  const tap = () => {
    const now = performance.now();
    setTaps((prev) => {
      const kept = prev.filter((v) => now - v < resetSec * 1000);
      return [...kept, now].slice(-24);
    });
    if (sound) beep(660, 0.05, "sine", 0.08);
  };
  const intervals = taps.slice(1).map((v, i) => v - taps[i]);
  const avgMs = intervals.length ? intervals.reduce((s, v) => s + v, 0) / intervals.length : null;
  const avgBpm = avgMs ? 60000 / avgMs : null;
  const lastBpm = intervals.length ? 60000 / intervals[intervals.length - 1] : null;
  const sorted = [...intervals].sort((a, b) => a - b);
  const medianBpm = sorted.length ? 60000 / sorted[Math.floor(sorted.length / 2)] : null;
  const sd = intervals.length && avgMs ? Math.sqrt(intervals.reduce((s, v) => s + (v - avgMs) ** 2, 0) / intervals.length) : null;
  const tempoName = avgBpm ? (TEMPO_NAMES.find(([max]) => avgBpm < max)?.[1] ?? "") : "";
  useEffect(() => {
    if (!playing) return;
    let count = 0;
    const play = () => {
      const accent = count % beats === 0;
      beep(accent ? 1200 : 800, 0.07, "sine", accent ? 0.2 : 0.12);
      setBeatCount(count);
      count++;
    };
    play();
    const id = setInterval(play, 60000 / Math.max(20, Math.min(300, metroBpm)));
    return () => clearInterval(id);
  }, [playing, metroBpm, beats]);
  return (
    <div className={ROOT}>
      <Head icon="drum" title={t("BPMカウンター")} sub={t("タップでテンポ測定＋メトロノーム")} acc="rose" />
      <div className="grid gap-2 sm:grid-cols-3">
        <Kpi k={t("平均")} v={avgBpm ? String(Math.round(avgBpm)) : "—"} acc="rose" />
        <Kpi k={t("中央値")} v={medianBpm ? String(Math.round(medianBpm)) : "—"} acc="rose" />
        <Kpi k={t("テンポ名")} v={tempoName || "—"} acc="rose" />
      </div>
      <button className="mx-auto h-32 w-32 rounded-full bg-sky-600 text-lg font-bold text-white shadow-sm transition hover:bg-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 active:scale-[0.98] active:bg-sky-700" onClick={tap}>
        {t("タップ")}
      </button>
      <div className={CARD}>
        <Row k={t("直近のBPM")} v={lastBpm ? String(Math.round(lastBpm)) : "—"} />
        <Row k={t("タップ数")} v={String(taps.length)} />
        <Row k={t("ばらつき（標準偏差）")} v={sd !== null ? `${fmt(sd, 0)} ms` : "—"} />
        <Row k={t("ハーフ／ダブル")} v={avgBpm ? `${fmt(avgBpm / 2, 0)} / ${fmt(avgBpm * 2, 0)}` : "—"} />
      </div>
      {intervals.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("間隔のグラフ")}</div>
          <div className="mt-2 flex h-16 items-end gap-0.5">
            {intervals.slice(-24).map((v, i) => (
              <span key={i} className="flex-1 rounded-t bg-rose-500/70" style={{ height: `${Math.min(100, (v / Math.max(...intervals)) * 100)}%` }} />
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN2} onClick={() => setTaps([])}>{t("リセット")}</button>
        <button className={BTN2} disabled={!avgBpm} onClick={() => avgBpm && setHistory((p) => [Math.round(avgBpm), ...p].slice(0, 20))}>{t("結果を保存")}</button>
        <label className="flex items-center gap-2 text-sm"><Switch checked={sound} onChange={setSound} label={t("タップ音")} />{t("タップ音")}</label>
        <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("自動リセット")}
          <select className={SEL} value={resetSec} onChange={(e) => setResetSec(parseInt(e.target.value, 10))}>
            {[2, 5, 10].map((s) => <option key={s} value={s}>{s}{t("秒")}</option>)}
          </select>
        </label>
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("メトロノーム")}</div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input type="range" min={30} max={240} value={metroBpm} onChange={(e) => setMetroBpm(parseInt(e.target.value, 10))} className="flex-1" />
          <span className="font-mono text-sm">{metroBpm} BPM</span>
          <select className={SEL} value={beats} onChange={(e) => setBeats(parseInt(e.target.value, 10))}>
            {[2, 3, 4, 6].map((b) => <option key={b} value={b}>{b}/4</option>)}
          </select>
          <button className={playing ? BTN : BTN2} onClick={() => setPlaying(!playing)}>{playing ? t("停止") : t("再生")}</button>
        </div>
        <div className="mt-2 flex justify-center gap-1">
          {Array.from({ length: beats }, (_, i) => (
            <span key={i} className={`h-3 w-3 rounded-full ${playing && beatCount % beats === i ? "bg-rose-400" : "bg-slate-300 dark:bg-slate-600"}`} />
          ))}
        </div>
        {avgBpm && <button className={BTN2 + " mt-2"} onClick={() => setMetroBpm(Math.round(avgBpm))}>{t("測定したBPMを使う")}</button>}
      </div>
      {history.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("保存したBPM")}</div>
          <div className="mt-1 flex flex-wrap gap-1">
            {history.map((b, i) => <button key={i} className={BTN2} onClick={() => setMetroBpm(b)}>{b}</button>)}
          </div>
        </div>
      )}
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("リズムに合わせてボタンをタップしてください")}</div>
    </div>
  );
}

/* ---------------- デシベル測定 ---------------- */
interface DbSession { at: number; avg: number; max: number; sec: number }
const DB_REFS: [number, string][] = [
  [20, "木の葉の音"], [40, "静かな図書館"], [60, "ふつうの会話"], [80, "目覚まし時計"],
  [90, "電車の中"], [100, "工事現場"], [110, "ライブハウス"],
];
export function DecibelApp() {
  const [status, setStatus] = useState<"idle" | "measuring" | "error">("idle");
  const [cur, setCur] = useState<number | null>(null);
  const [maxDb, setMaxDb] = useState<number | null>(null);
  const [minDb, setMinDb] = useState<number | null>(null);
  const [avgDb, setAvgDb] = useState<number | null>(null);
  const [peak, setPeak] = useState<number | null>(null);
  const [offset, setOffset] = useLocal("webos.newtool.decibel.offset.v1", 0);
  const [threshold, setThreshold] = useState(80);
  const [smooth, setSmooth] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [graph, setGraph] = useState<number[]>([]);
  const [sessions, setSessions] = useLocal<DbSession[]>(`webos.newtool.decibel.sessions.v1`, []);
  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef(0);
  const samplesRef = useRef<number[]>([]);
  const startAtRef = useRef(0);
  const overRef = useRef(false);
  const stopAll = () => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    ctxRef.current?.close().catch(() => { /* already closed */ });
    ctxRef.current = null;
  };
  const finish = () => {
    stopAll();
    setStatus("idle");
    const arr = samplesRef.current;
    if (arr.length > 10) {
      const avg = arr.reduce((s, x) => s + x, 0) / arr.length;
      setSessions((p) => [{
        at: Date.now(),
        avg: Math.round(avg * 10) / 10,
        max: Math.max(...arr),
        sec: Math.round((Date.now() - startAtRef.current) / 1000),
      }, ...p].slice(0, 10));
    }
  };
  const start = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      ctxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 2048;
      src.connect(an);
      const buf = new Float32Array(an.fftSize);
      samplesRef.current = [];
      startAtRef.current = Date.now();
      overRef.current = false;
      setMaxDb(null);
      setMinDb(null);
      setAvgDb(null);
      setPeak(null);
      setGraph([]);
      setStatus("measuring");
      let smoothV = 0;
      const loop = () => {
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        const db = rms > 0 ? 20 * Math.log10(rms) + 90 : 0;
        let v = Math.max(0, Math.round((db + offset) * 10) / 10);
        if (smooth) { smoothV = smoothV ? smoothV * 0.7 + v * 0.3 : v; v = Math.round(smoothV * 10) / 10; }
        setCur(v);
        setMaxDb((prev) => (prev === null || v > prev ? v : prev));
        setMinDb((prev) => (prev === null || v < prev ? v : prev));
        setPeak((prev) => (prev === null || v > prev ? v : prev));
        samplesRef.current.push(v);
        if (samplesRef.current.length > 3600) samplesRef.current.shift();
        const arr = samplesRef.current;
        setAvgDb(Math.round((arr.reduce((s, x) => s + x, 0) / arr.length) * 10) / 10);
        setElapsedSec(Math.floor((Date.now() - startAtRef.current) / 1000));
        if (arr.length % 6 === 0) setGraph([...arr.slice(-60)]);
        if (v >= threshold && !overRef.current) { overRef.current = true; beep(1200, 0.15, "square", 0.1); }
        if (v < threshold - 5) overRef.current = false;
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch {
      stopAll();
      setStatus("error");
    }
  };
  useEffect(() => () => stopAll(), []);
  const over = cur !== null && status === "measuring" && cur >= threshold;
  const refNear = cur !== null ? DB_REFS.reduce((a, b) => (Math.abs(b[0] - cur) < Math.abs(a[0] - cur) ? b : a)) : null;
  return (
    <div className={ROOT}>
      <Head icon="volume-2" title={t("デシベル測定")} sub={t("マイク入力から音の大きさを測る")} acc="orange" />
      <div className="text-center">
        <div className={`font-mono text-6xl font-semibold tabular-nums tracking-tight ${over ? "text-rose-500 dark:text-rose-400" : ""}`}>{cur !== null && status === "measuring" ? fmt(cur, 1) : "—"}</div>
        <div className="text-xs text-slate-500 dark:text-slate-400">dB（{t("目安")}）{refNear && status === "measuring" ? ` ・ ${t(refNear[1])} ${t("くらい")}` : ""}</div>
      </div>
      {graph.length > 1 && (
        <div className={CARD}>
          <div className="flex h-20 items-end gap-0.5">
            {graph.map((v, i) => (
              <span key={i} className={`flex-1 rounded-t ${v >= threshold ? "bg-rose-500/80" : "bg-orange-500/70"}`} style={{ height: `${Math.min(100, (v / 120) * 100)}%` }} />
            ))}
          </div>
        </div>
      )}
      <div className="flex justify-center gap-2">
        {status === "measuring"
          ? <button className={BTN} onClick={finish}>{t("停止")}</button>
          : <button className={BTN} onClick={start}>{t("測定開始")}</button>}
      </div>
      {status === "error" && <div className="text-sm text-amber-600 dark:text-amber-300">{t("マイクを使えませんでした。権限や対応環境を確認してください")}</div>}
      <div className="grid gap-2 sm:grid-cols-4">
        <Kpi k={t("平均")} v={avgDb !== null ? `${fmt(avgDb, 1)} dB` : "—"} acc="orange" />
        <Kpi k={t("最大")} v={maxDb !== null ? `${fmt(maxDb, 1)} dB` : "—"} acc="orange" />
        <Kpi k={t("最小")} v={minDb !== null ? `${fmt(minDb, 1)} dB` : "—"} acc="orange" />
        <Kpi k={t("測定時間")} v={`${elapsedSec} ${t("秒")}`} acc="orange" />
      </div>
      <div className={CARD}>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("補正（±dB）")}
            <input className={NUM + " w-20"} value={offset} inputMode="decimal" onChange={(e) => setOffset(num(e.target.value))} />
          </label>
          <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("警告しきい値")}
            <input className={NUM + " w-20"} value={threshold} inputMode="numeric" onChange={(e) => setThreshold(num(e.target.value))} />
          </label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={smooth} onChange={setSmooth} label={t("表示をなめらかに")} />{t("表示をなめらかに")}</label>
          <button className={BTN2} disabled={samplesRef.current.length === 0}
            onClick={() => saveTextFile("decibel.csv", "db\n" + samplesRef.current.join("\n"), "text/csv")}>{t("サンプルをCSVで保存")}</button>
        </div>
      </div>
      <div className={CARD}>
        <div className={SECT}>{t("音の大きさの目安")}</div>
        {DB_REFS.map(([db, name]) => (
          <Row key={db} k={t(name)} v={`${db} dB`} />
        ))}
      </div>
      {sessions.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("測定の記録")}</div>
          {sessions.map((s, i) => (
            <Row key={i} k={new Date(s.at).toLocaleString()} v={`${t("平均")} ${s.avg} / ${t("最大")} ${s.max} dB（${s.sec}${t("秒")}）`} />
          ))}
        </div>
      )}
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("マイク入力からの目安です。正確な騒音測定ではありません")}</div>
    </div>
  );
}

/* ---------------- 水平器・コンパス共通 ---------------- */
type OrientState = { alpha: number | null; beta: number | null; gamma: number | null; heading: number | null };
function useOrientation() {
  const [ori, setOri] = useState<OrientState>({ alpha: null, beta: null, gamma: null, heading: null });
  const [state, setState] = useState<"idle" | "on" | "denied" | "unsupported">("idle");
  const startListening = () => {
    const handler = (e: DeviceOrientationEvent) => {
      const anyE = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
      const heading = typeof anyE.webkitCompassHeading === "number"
        ? anyE.webkitCompassHeading
        : e.alpha !== null ? (360 - e.alpha) % 360 : null;
      setOri({ alpha: e.alpha, beta: e.beta, gamma: e.gamma, heading });
    };
    window.addEventListener("deviceorientation", handler);
    setState("on");
    return () => window.removeEventListener("deviceorientation", handler);
  };
  const request = async () => {
    try {
      const DOE = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
      if (typeof DOE.requestPermission === "function") {
        const res = await DOE.requestPermission();
        if (res !== "granted") { setState("denied"); return; }
      } else if (!("DeviceOrientationEvent" in window)) {
        setState("unsupported");
        return;
      }
      startListening();
    } catch {
      setState("denied");
    }
  };
  return { ori, state, request };
}

/* ---------------- 水平器 ---------------- */
interface LevelSnap { at: number; beta: number; gamma: number }
export function LevelApp() {
  const { ori, state, request } = useOrientation();
  const [cal, setCal] = useLocal<{ beta: number; gamma: number }>(`webos.newtool.level.cal.v1`, { beta: 0, gamma: 0 });
  const [unit, setUnit] = useState<"deg" | "pct">("deg");
  const [sensitivity, setSensitivity] = useState(45);
  const [soundOn, setSoundOn] = useState(true);
  const [snaps, setSnaps] = useLocal<LevelSnap[]>(`webos.newtool.level.snaps.v1`, []);
  const [maxTilt, setMaxTilt] = useState(0);
  const [flatCount, setFlatCount] = useState(0);
  const wasFlatRef = useRef(false);
  const beta = (ori.beta ?? 0) - cal.beta;
  const gamma = (ori.gamma ?? 0) - cal.gamma;
  const clamp = (v: number) => Math.min(sensitivity, Math.max(-sensitivity, v));
  const bx = (clamp(gamma) / sensitivity) * 70;
  const by = (clamp(beta) / sensitivity) * 70;
  const flat = Math.abs(beta) < 1 && Math.abs(gamma) < 1;
  useEffect(() => {
    if (state !== "on") return;
    const tilt = Math.max(Math.abs(beta), Math.abs(gamma));
    setMaxTilt((p) => Math.max(p, tilt));
    if (flat && !wasFlatRef.current) {
      setFlatCount((c) => c + 1);
      if (soundOn) beep(1320, 0.08, "sine", 0.08);
    }
    wasFlatRef.current = flat;
  }, [beta, gamma, flat, state, soundOn]);
  const showVal = (v: number) => unit === "deg" ? `${fmt(v, 1)}°` : `${fmt(Math.tan((v * Math.PI) / 180) * 100, 1)}%`;
  return (
    <div className={ROOT}>
      <Head icon="🫧" title={t("水平器")} sub={t("端末の傾きで水平を測る")} acc="teal" />
      {state !== "on" ? (
        <>
          <button className={BTN} onClick={request}>{t("センサーを開始")}</button>
          {state === "denied" && <div className="text-sm text-amber-600 dark:text-amber-300">{t("センサーの許可が得られませんでした")}</div>}
          {state === "unsupported" && <div className="text-sm text-amber-600 dark:text-amber-300">{t("この環境ではセンサーが使えません")}</div>}
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("端末を平らな場所に置いて使います")}</div>
        </>
      ) : (
        <>
          <div className="relative mx-auto h-52 w-52 rounded-full bg-slate-100 ring-2 ring-slate-300 dark:bg-slate-800 dark:ring-slate-600">
            <div className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full ring-1 ring-slate-400 dark:ring-slate-500" />
            <div className="absolute h-8 w-8 rounded-full shadow transition-all duration-100"
              style={{
                left: `calc(50% + ${bx}px - 16px)`, top: `calc(50% + ${by}px - 16px)`,
                background: flat ? "#22c55e" : "#38bdf8",
              }} />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <Kpi k={t("前後の傾き")} v={showVal(beta)} acc="teal" />
            <Kpi k={t("左右の傾き")} v={showVal(gamma)} acc="teal" />
            <Kpi k={t("状態")} v={flat ? t("水平です") : t("傾いています")} acc="teal" />
          </div>
          <div className={CARD}>
            {[["beta", beta], ["gamma", gamma]].map(([k, v]) => (
              <div key={k as string} className="mb-1 flex items-center gap-2 last:mb-0">
                <span className="w-16 text-xs text-slate-500 dark:text-slate-400">{k === "beta" ? t("前後") : t("左右")}</span>
                <span className="relative h-3 flex-1 rounded bg-slate-200 dark:bg-slate-700">
                  <span className="absolute left-1/2 top-0 h-full w-px bg-slate-400" />
                  <span className="absolute top-0 h-full rounded bg-teal-400"
                    style={{
                      left: (v as number) >= 0 ? "50%" : `${50 + ((v as number) / sensitivity) * 50}%`,
                      width: `${Math.min(50, (Math.abs(v as number) / sensitivity) * 50)}%`,
                    }} />
                </span>
                <span className="w-16 text-right font-mono text-xs">{showVal(v as number)}</span>
              </div>
            ))}
            <Row k={t("最大の傾き")} v={showVal(maxTilt)} />
            <Row k={t("水平になった回数")} v={String(flatCount)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => setCal({ beta: ori.beta ?? 0, gamma: ori.gamma ?? 0 })}>{t("今の傾きを0点にする")}</button>
            <button className={BTN2} onClick={() => setCal({ beta: 0, gamma: 0 })}>{t("0点をリセット")}</button>
            <button className={BTN2} onClick={() => setSnaps((p) => [{ at: Date.now(), beta, gamma }, ...p].slice(0, 20))}>{t("今の値を記録")}</button>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("単位")}
              <select className={SEL} value={unit} onChange={(e) => setUnit(e.target.value as "deg" | "pct")}>
                <option value="deg">{t("度")}</option>
                <option value="pct">%（{t("勾配")}）</option>
              </select>
            </label>
            <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("感度")}
              <select className={SEL} value={sensitivity} onChange={(e) => setSensitivity(parseInt(e.target.value, 10))}>
                {[15, 45, 90].map((s) => <option key={s} value={s}>±{s}°</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2"><Switch checked={soundOn} onChange={setSoundOn} label={t("水平で音を鳴らす")} />{t("水平で音を鳴らす")}</label>
          </div>
          {snaps.length > 0 && (
            <div className={CARD}>
              <div className="mb-1 flex items-center justify-between">
                <span className={SECT}>{t("記録した傾き")}</span>
                <span className="flex gap-1">
                  <CopyBtn text={snaps.map((s) => `${new Date(s.at).toLocaleString()}, ${fmt(s.beta, 1)}, ${fmt(s.gamma, 1)}`).join("\n")} />
                  <button className="text-xs text-slate-500 dark:text-slate-400 underline" onClick={() => setSnaps([])}>{t("履歴を消す")}</button>
                </span>
              </div>
              {snaps.slice(0, 8).map((s, i) => (
                <Row key={i} k={new Date(s.at).toLocaleTimeString()} v={`${t("前後")} ${fmt(s.beta, 1)}° / ${t("左右")} ${fmt(s.gamma, 1)}°`} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------- コンパス ---------------- */
const DECL_PRESETS: [string, number][] = [
  ["東京", -7.5], ["大阪", -7.3], ["札幌", -9.3], ["福岡", -6.9], ["那覇", -5.2],
];
interface CompassRec { at: number; heading: number; memo: string }
export function CompassApp() {
  const { ori, state, request } = useOrientation();
  const [decl, setDecl] = useLocal("webos.newtool.compass.decl.v1", 0);
  const [trueNorth, setTrueNorth] = useState(false);
  const [target, setTarget] = useState("");
  const [memo, setMemo] = useState("");
  const [recs, setRecs] = useLocal<CompassRec[]>(`webos.newtool.compass.recs.v1`, []);
  const rawHeading = ori.heading;
  const heading = rawHeading !== null ? ((rawHeading + (trueNorth ? decl : 0)) % 360 + 360) % 360 : null;
  const dirs = [t("北"), t("北北東"), t("北東"), t("東北東"), t("東"), t("東南東"), t("南東"), t("南南東"), t("南"), t("南南西"), t("南西"), t("西南西"), t("西"), t("西北西"), t("北西"), t("北北西")];
  const dirName = heading !== null ? dirs[Math.round(heading / 22.5) % 16] : "—";
  const dms = heading !== null
    ? `${Math.floor(heading)}°${Math.floor((heading % 1) * 60)}′${Math.round(((heading % 1) * 60 % 1) * 60)}″`
    : "—";
  const targetNum = target.trim() === "" ? null : num(target);
  const diff = heading !== null && targetNum !== null
    ? ((targetNum - heading + 540) % 360) - 180
    : null;
  const tilted = ori.beta !== null && ori.gamma !== null && (Math.abs(ori.beta) > 25 || Math.abs(ori.gamma) > 25);
  return (
    <div className={ROOT}>
      <Head icon="compass" title={t("コンパス")} sub={t("方位の確認と記録")} acc="lime" />
      {state !== "on" ? (
        <>
          <button className={BTN} onClick={request}>{t("センサーを開始")}</button>
          {state === "denied" && <div className="text-sm text-amber-600 dark:text-amber-300">{t("センサーの許可が得られませんでした")}</div>}
          {state === "unsupported" && <div className="text-sm text-amber-600 dark:text-amber-300">{t("この環境ではセンサーが使えません")}</div>}
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("方位センサーがある端末でのみ使えます")}</div>
        </>
      ) : heading === null ? (
        <div className="text-sm text-amber-600 dark:text-amber-300">{t("方位を取得できませんでした")}</div>
      ) : (
        <>
          <div className="relative mx-auto h-52 w-52 rounded-full bg-slate-100 ring-2 ring-slate-300 dark:bg-slate-800 dark:ring-slate-600">
            <div className="absolute inset-0 transition-transform duration-200" style={{ transform: `rotate(${-heading}deg)` }}>
              <div className="absolute left-1/2 top-1 -translate-x-1/2 font-bold text-red-500 dark:text-red-400">N</div>
              <div className="absolute bottom-1 left-1/2 -translate-x-1/2 text-slate-500 dark:text-slate-300">S</div>
              <div className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-300">E</div>
              <div className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-300">W</div>
              {dirs.map((_, i) => (
                <span key={i} className="absolute left-1/2 top-1/2 h-1.5 w-1.5 rounded-full bg-slate-400"
                  style={{ transform: `rotate(${i * 22.5}deg) translateY(-88px) translateX(-50%)` }} />
              ))}
              <div className="absolute left-1/2 top-1/2 h-20 w-1 -translate-x-1/2 -translate-y-full rounded bg-red-500 dark:bg-red-400" />
            </div>
            <div className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-400 dark:bg-slate-200" />
          </div>
          {tilted && <div className="text-center text-xs text-amber-600 dark:text-amber-300">{t("端末を水平にすると方位が安定します")}</div>}
          <div className="grid gap-2 sm:grid-cols-3">
            <Kpi k={t("方位角")} v={`${fmt(heading, 0)}°`} acc="lime" />
            <Kpi k={t("方角")} v={dirName} acc="lime" />
            <Kpi k={t("度分秒")} v={dms} acc="lime" />
          </div>
          <div className={CARD}>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={trueNorth} onChange={setTrueNorth} label={t("真北で表示（磁偏角を補正）")} />{t("真北で表示（磁偏角を補正）")}
              </label>
              <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("磁偏角")}
                <input className={NUM + " w-20"} value={decl} inputMode="decimal" onChange={(e) => setDecl(num(e.target.value))} />
              </label>
              {DECL_PRESETS.map(([name, v]) => (
                <button key={name} className={BTN2} onClick={() => { setDecl(v); setTrueNorth(true); }}>{t(name)}</button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">{t("目標方位（度）")}
                <input className={NUM + " w-20"} value={target} inputMode="decimal" placeholder="0" onChange={(e) => setTarget(e.target.value)} />
              </label>
              {diff !== null && (
                <span className={`font-mono text-sm ${Math.abs(diff) <= 3 ? "text-emerald-600 dark:text-emerald-300" : "text-slate-700 dark:text-slate-200"}`}>
                  {Math.abs(diff) <= 3 ? `◎ ${t("目標の向きです")}` : `${diff > 0 ? "→" : "←"} ${fmt(Math.abs(diff), 0)}°`}
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1">
              <input className={IN + " flex-1"} value={memo} placeholder={t("メモ（場所など）")} onChange={(e) => setMemo(e.target.value)} />
              <button className={BTN2} onClick={() => setRecs((p) => [{ at: Date.now(), heading, memo }, ...p].slice(0, 30))}>{t("今の方位を記録")}</button>
              <CopyBtn text={`${fmt(heading, 0)}° ${dirName}`} label={t("方位をコピー")} />
            </div>
          </div>
          {recs.length > 0 && (
            <div className={CARD}>
              <div className="mb-1 flex items-center justify-between">
                <span className={SECT}>{t("方位の記録")}</span>
                <CopyBtn text={recs.map((r) => `${new Date(r.at).toLocaleString()}, ${fmt(r.heading, 0)}°, ${r.memo}`).join("\n")} label={t("記録をコピー")} />
              </div>
              {recs.slice(0, 8).map((r, i) => (
                <Row key={i} k={`${new Date(r.at).toLocaleTimeString()} ${r.memo}`} v={`${fmt(r.heading, 0)}°`} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------- 画面定規 ---------------- */
interface RulerPreset { name: string; px: number }
export function RulerApp() {
  const [pxPerCm, setPxPerCm] = useLocal("webos.ruler.pxpcm.v1", 37.8);
  const [unitMode, setUnitMode] = useState<"cm" | "inch">("cm");
  const [lengthCm, setLengthCm] = useState(15);
  const [vertical, setVertical] = useState(false);
  const [dark, setDark] = useState(false);
  const [fine, setFine] = useState(false);
  const [full, setFull] = useState(false);
  const [measure, setMeasure] = useState<{ a: number; b: number } | null>(null);
  const [readout, setReadout] = useState<number | null>(null);
  const [presets, setPresets] = useLocal<RulerPreset[]>(`webos.newtool.ruler.presets.v1`, []);
  const [presetName, setPresetName] = useState("");
  const pxPerUnit = unitMode === "cm" ? pxPerCm : pxPerCm * 2.54;
  const totalUnits = unitMode === "cm" ? lengthCm : Math.round(lengthCm / 2.54);
  const subdiv = fine ? 20 : 10;
  const ticks = Array.from({ length: totalUnits * subdiv + 1 }, (_, i) => i);
  const onTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pos = vertical ? e.clientY - rect.top : e.clientX - rect.left;
    setReadout(pos);
    if (measure === null) setMeasure({ a: pos, b: pos });
    else if (measure.a === measure.b) setMeasure({ a: measure.a, b: pos });
    else setMeasure({ a: pos, b: pos });
  };
  const distPx = measure ? Math.abs(measure.b - measure.a) : null;
  const toUnit = (px: number) => unitMode === "cm" ? `${fmt(px / pxPerCm, 1)} cm（${fmt(px / pxPerCm * 10, 0)} mm）` : `${fmt(px / pxPerUnit, 2)} inch`;
  const rulerBody = (
    <div className={`relative select-none overflow-hidden rounded ${dark ? "bg-slate-800 text-slate-100" : "bg-amber-100 text-slate-800"} ${vertical ? "mx-auto" : ""}`}
      style={vertical ? { width: 72, height: `${totalUnits * pxPerUnit}px` } : { height: 72 }}
      onClick={onTap}>
      <div className="relative" style={vertical ? { height: `${totalUnits * pxPerUnit}px`, width: 72 } : { width: `${totalUnits * pxPerUnit}px`, height: 72 }}>
        {ticks.map((i) => {
          const isUnit = i % subdiv === 0;
          const isHalf = i % (subdiv / 2) === 0;
          const pos = (i / subdiv) * pxPerUnit;
          const style: React.CSSProperties = vertical
            ? { top: `${pos}px`, width: isUnit ? 26 : isHalf ? 18 : 10, borderTop: "1px solid currentColor" }
            : { left: `${pos}px`, height: isUnit ? 26 : isHalf ? 18 : 10, borderLeft: "1px solid currentColor" };
          return (
            <div key={i} className="absolute opacity-70" style={style}>
              {isUnit && (
                <span className="absolute text-xs font-medium" style={vertical ? { left: 30, top: -6 } : { top: 30, left: 2 }}>
                  {i / subdiv}
                </span>
              )}
            </div>
          );
        })}
        {measure && (
          <span className="absolute bg-rose-500/40" style={vertical
            ? { top: `${Math.min(measure.a, measure.b)}px`, height: `${Math.abs(measure.b - measure.a)}px`, left: 0, width: "100%" }
            : { left: `${Math.min(measure.a, measure.b)}px`, width: `${Math.abs(measure.b - measure.a)}px`, top: 0, height: "100%" }} />
        )}
        <span className="absolute bottom-1 right-1 text-[11px]">{unitMode === "cm" ? "cm" : "inch"}</span>
      </div>
    </div>
  );
  return (
    <div className={ROOT}>
      <Head icon="pencil-ruler" title={t("画面定規")} sub={t("画面に実寸の目盛りを表示")} acc="amber" />
      {!full && (
        <>
          <label className={LBL}>{t("DPI調整（1cmあたりのピクセル数）")}: {fmt(pxPerCm, 1)}
            <input type="range" min={20} max={80} step={0.2} value={pxPerCm} onChange={(e) => setPxPerCm(parseFloat(e.target.value))} className="w-full" />
          </label>
          <div className={CARD}>
            <div className={SECT}>{t("クレジットカードで合わせる")}</div>
            <div className="mt-2 h-10 rounded border-2 border-dashed border-slate-400" style={{ width: `${8.56 * pxPerCm}px`, maxWidth: "100%" }} />
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("カードの横幅（85.6mm）に枠が合うよう上のスライダーを調整してください")}</div>
            <div className="mt-2 flex flex-wrap gap-1">
              <input className={IN} value={presetName} placeholder={t("調整の名前")} onChange={(e) => setPresetName(e.target.value)} />
              <button className={BTN2} onClick={() => presetName && setPresets((p) => [{ name: presetName, px: pxPerCm }, ...p].slice(0, 6))}>{t("調整を保存")}</button>
              {presets.map((p) => (
                <button key={p.name} className={BTN2} onClick={() => setPxPerCm(p.px)}>{p.name}</button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Tabs items={[{ value: "cm", label: "cm" }, { value: "inch", label: "inch" }]} value={unitMode} onChange={setUnitMode} />
            {[10, 15, 20].map((n) => (
              <button key={n} className={lengthCm === n ? BTN : BTN2} onClick={() => setLengthCm(n)}>{n}cm</button>
            ))}
            <button className={vertical ? BTN : BTN2} onClick={() => setVertical(!vertical)}>{t("縦向き")}</button>
            <button className={dark ? BTN : BTN2} onClick={() => setDark(!dark)}>{t("暗い背景")}</button>
            <button className={fine ? BTN : BTN2} onClick={() => setFine(!fine)}>{t("細かい目盛り")}</button>
            <button className={BTN2} onClick={() => setFull(true)}>{t("全画面で表示")}</button>
            <button className={BTN2} onClick={() => setMeasure(null)}>{t("測定を消す")}</button>
          </div>
        </>
      )}
      {full && <button className={BTN2} onClick={() => setFull(false)}>{t("設定に戻る")}</button>}
      <div className={vertical ? "overflow-y-auto" : "overflow-x-auto"}>
        {rulerBody}
      </div>
      <div className={CARD}>
        <Row k={t("タップした位置")} v={readout !== null ? toUnit(readout) : "—"} />
        <Row k={t("2点の距離")} v={distPx !== null && measure && measure.a !== measure.b ? toUnit(distPx) : "—"} />
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("定規を2回タップすると、その間の距離を測れます")}</div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{t("実際の定規で画面の1cmに合わせて調整すると正確に測れます")}</div>
    </div>
  );
}

/* ---------------- 色混合 ---------------- */
function hexToRgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function rgbToHex(r: number, g: number, b: number): string {
  const to = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}
export function ColormixApp() {
  const [c1, setC1] = useLocal("webos.colormix.c1.v1", "#ef4444");
  const [c2, setC2] = useLocal("webos.colormix.c2.v1", "#3b82f6");
  const [c3, setC3] = useLocal("webos.newtool.colormix.c3.v1", "#facc15");
  const [use3, setUse3] = useState(false);
  const [ratio, setRatio] = useState(50);
  const [ratio3, setRatio3] = useState(25);
  const [mode, setMode] = useState<"rgb" | "hsl">("rgb");
  const [savedMix, setSavedMix] = useLocal<string[]>(`webos.newtool.colormix.saved.v1`, []);
  const hist = useHist("colormix");
  const mixRgb = (a: string, b: string, p: number): string => {
    const [r1, g1, b1] = hexToRgb(a);
    const [r2, g2, b2] = hexToRgb(b);
    return rgbToHex(r1 + (r2 - r1) * p, g1 + (g2 - g1) * p, b1 + (b2 - b1) * p);
  };
  const mixHsl = (a: string, b: string, p: number): string => {
    const [h1, s1, l1] = hexToHsl(a);
    const [h2, s2, l2] = hexToHsl(b);
    let dh = h2 - h1;
    if (dh > 180) dh -= 360;
    if (dh < -180) dh += 360;
    return hslToHex(h1 + dh * p, s1 + (s2 - s1) * p, l1 + (l2 - l1) * p);
  };
  const mix2 = (a: string, b: string, p: number) => (mode === "rgb" ? mixRgb(a, b, p) : mixHsl(a, b, p));
  const mixed = use3 ? mix2(mix2(c1, c2, ratio / 100), c3, ratio3 / 100) : mix2(c1, c2, ratio / 100);
  const steps = Array.from({ length: 10 }, (_, i) => mix2(c1, c2, i / 9));
  const [mr, mg, mb] = hexToRgb(mixed);
  const [mh, ms, ml] = hexToHsl(mixed);
  const gradCss = `linear-gradient(90deg, ${c1}, ${mixed}, ${c2})`;
  useAutoHist(`${c1}|${c2}|${ratio}|${mode}`, `${c1} + ${c2} → ${mixed}`, hist.add);
  const colorField = (c: string, set: (s: string) => void, lb: string) => (
    <label className={LBL}>{lb}
      <span className="flex items-center gap-2">
        <input type="color" className="h-10 w-14 cursor-pointer rounded bg-white ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-700"
          value={c} onChange={(e) => set(e.target.value)} />
        <input className={IN + " w-24 font-mono"} value={c} onChange={(e) => { if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) set(e.target.value.toLowerCase()); }} />
      </span>
    </label>
  );
  const randomColor = () => hslToHex(Math.random() * 360, 55 + Math.random() * 40, 45 + Math.random() * 20);
  return (
    <div className={ROOT}>
      <Head icon="palette" title={t("色混合")} sub={t("2色・3色を混ぜて中間の色を作る")} acc="rose" />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {colorField(c1, setC1, t("色1"))}
        {colorField(c2, setC2, t("色2"))}
        {use3 && colorField(c3, setC3, t("色3"))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN2} onClick={() => { const a = c1; setC1(c2); setC2(a); }}>{t("色1と色2を入れ替え")}</button>
        <button className={BTN2} onClick={() => { setC1(randomColor()); setC2(randomColor()); if (use3) setC3(randomColor()); }}>{t("ランダムな色")}</button>
        <label className="flex items-center gap-2 text-sm"><Switch checked={use3} onChange={setUse3} label={t("色3を使う")} />{t("色3を使う")}</label>
        <Tabs items={[{ value: "rgb", label: "RGB" }, { value: "hsl", label: "HSL" }]} value={mode} onChange={setMode} />
      </div>
      <label className={LBL}>{t("色2の割合")}: {ratio}%
        <input type="range" min={0} max={100} value={ratio} onChange={(e) => setRatio(parseInt(e.target.value, 10))} className="w-full" />
      </label>
      {use3 && (
        <label className={LBL}>{t("色3の割合")}: {ratio3}%
          <input type="range" min={0} max={100} value={ratio3} onChange={(e) => setRatio3(parseInt(e.target.value, 10))} className="w-full" />
        </label>
      )}
      <div className={CARD}>
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <span className="h-14 w-14 rounded-lg ring-1 ring-slate-300 dark:ring-slate-600" style={{ background: mixed }} />
          <div>
            <div className="font-mono">{mixed}</div>
            <div className="font-mono text-xs text-slate-500 dark:text-slate-400">rgb({mr}, {mg}, {mb})</div>
            <div className="font-mono text-xs text-slate-500 dark:text-slate-400">hsl({fmt(mh, 0)}, {fmt(ms, 0)}%, {fmt(ml, 0)}%)</div>
          </div>
          <CopyBtn text={mixed} />
          <button className={BTN2} onClick={() => setSavedMix((p) => [mixed, ...p.filter((x) => x !== mixed)].slice(0, 24))}>{t("この色を保存")}</button>
        </div>
        <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{t("中間グラデーション（10段階）")}</div>
        <div className="flex h-10 overflow-hidden rounded-lg ring-1 ring-slate-300 dark:ring-slate-600">
          {steps.map((s, i) => (
            <button key={i} className="flex-1" style={{ background: s }} title={s}
              onClick={async () => { try { await navigator.clipboard.writeText(s); } catch { /* ignore */ } }} />
          ))}
        </div>
        <div className="mt-1 flex justify-between font-mono text-[11px] text-slate-500 dark:text-slate-400">
          <span>{steps[0]}</span><span>{steps[5]}</span><span>{steps[9]}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <CopyBtn text={gradCss} label={t("グラデーションCSSをコピー")} />
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {t("白とのコントラスト")} {fmt(contrast(mixed, "#ffffff"), 2)} / {t("黒とのコントラスト")} {fmt(contrast(mixed, "#000000"), 2)}
          </span>
        </div>
        <div className="mt-2 h-8 rounded-lg ring-1 ring-slate-300 dark:ring-slate-600" style={{ background: gradCss }} />
      </div>
      <label className={LBL}>{t("色1をRGBで調整")}
        <span className="flex flex-col gap-1">
          {(["R", "G", "B"] as const).map((ch, i) => {
            const rgb = hexToRgb(c1);
            return (
              <span key={ch} className="flex items-center gap-2">
                <span className="w-4 font-mono text-xs">{ch}</span>
                <input type="range" min={0} max={255} value={rgb[i]} className="flex-1"
                  onChange={(e) => { const nr = [...rgb]; nr[i] = parseInt(e.target.value, 10); setC1(rgbToHex(nr[0], nr[1], nr[2])); }} />
                <span className="w-8 font-mono text-xs">{rgb[i]}</span>
              </span>
            );
          })}
        </span>
      </label>
      {savedMix.length > 0 && (
        <div className={CARD}>
          <div className={SECT}>{t("保存した混合色")}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {savedMix.map((c) => (
              <span key={c} className="flex flex-col items-center gap-1">
                <button className="flex flex-col items-center gap-1" onClick={() => setC2(c)}>
                  <span className="h-8 w-8 rounded-lg ring-1 ring-slate-300 dark:ring-slate-600" style={{ background: c }} />
                  <span className="font-mono text-[10px]">{c}</span>
                </button>
                <button className="px-1 text-xs leading-none text-rose-600 transition hover:text-rose-500 dark:text-rose-300"
                  onClick={() => setSavedMix((p) => p.filter((x) => x !== c))}><LucideGlyph name="x" size={13} /></button>
              </span>
            ))}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("タップすると色2にセットします")}</div>
        </div>
      )}
      <HistList items={hist.items} clear={hist.clear} remove={hist.remove} />
    </div>
  );
}

/* 動的参照（データ配列から t() で引く文字列）のキー登録ブロック。
   AST センサスに載せて辞書へ収録するために、リテラルで列挙する。 */
void [
  t("水"), t("氷"), t("サラダ油"), t("木材（杉）"), t("アルミニウム"), t("鉄"),
  t("銅"), t("銀"), t("金"), t("コンクリート"), t("ガラス"), t("食塩"),
  t("毎分"), t("毎時0分"), t("平日9時30分"), t("毎週日曜0時"), t("毎月1日12時"),
  t("毎年1月1日0時"), t("毎週金曜22時"), t("9時から18時まで5分ごと"),
  t("日曜日"), t("月曜日"), t("火曜日"), t("水曜日"), t("木曜日"), t("金曜日"), t("土曜日"),
  t("木の葉の音"), t("静かな図書館"), t("ふつうの会話"), t("目覚まし時計"),
  t("電車の中"), t("工事現場"), t("ライブハウス"),
  t("東京"), t("大阪"), t("札幌"), t("福岡"), t("那覇"),
];
