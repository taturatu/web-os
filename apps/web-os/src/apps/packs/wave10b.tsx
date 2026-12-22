import { useEffect, useRef, useState, type ComponentType } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import {
  AppHeader,
  BTN,
  BTN2,
  BTN_DANGER,
  CARD,
  CHIP,
  H,
  IN,
  MUTED,
  ROOT,
  SEL,
  useLocal,
} from "./shared";
import { postNotification } from "../../lib/notify";
import { t } from "../../lib/i18n";

const uid = (p: string) =>
  `${p}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;

/* ===== 材料計算の共通フォーム（B7/B8 の土台） ===== */

interface CalcField {
  key: string;
  label: string;
  unit: string;
  def: number;
  step?: number;
  min?: number;
}
interface CalcResult {
  label: string;
  value: string;
  big?: boolean;
}

function MaterialCalc({
  title,
  sub,
  fields,
  compute,
  note,
}: {
  title: string;
  sub: string;
  fields: CalcField[];
  compute: (v: Record<string, number>) => CalcResult[];
  note?: string;
}) {
  const [vals, setVals] = useState<Record<string, number>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, f.def])),
  );
  const results = compute(vals);
  return (
    <div className={ROOT}>
      <AppHeader title={title} sub={sub} />
      <div className={CARD}>
        <div className="grid gap-2 sm:grid-cols-2">
          {fields.map((f) => (
            <label key={f.key} className="block">
              <span className={MUTED}>
                {f.label}（{f.unit}）
              </span>
              <input
                type="number"
                className={IN}
                value={vals[f.key]}
                min={f.min ?? 0}
                step={f.step ?? 1}
                onChange={(e) =>
                  setVals({ ...vals, [f.key]: Number(e.target.value) || 0 })
                }
              />
            </label>
          ))}
        </div>
      </div>
      <div className={CARD}>
        <h2 className={H}>{t("計算結果")}</h2>
        <div className="mt-1 space-y-1">
          {results.map((r) => (
            <p
              key={r.label}
              className={`flex items-baseline justify-between gap-2 ${
                r.big ? "text-lg font-bold" : "text-sm"
              }`}
            >
              <span className="text-slate-500 dark:text-slate-400">{r.label}</span>
              <span>{r.value}</span>
            </p>
          ))}
        </div>
        {note && <p className={`mt-2 ${MUTED}`}>{note}</p>}
      </div>
    </div>
  );
}

const num = (n: number, digits = 1) =>
  n.toLocaleString("ja-JP", { maximumFractionDigits: digits });

/* ================= B7-1: 毛糸の必要量 ================= */

export const YarnCalcApp: ComponentType = () => (
  <MaterialCalc
    title={t("毛糸の必要量")}
    sub={t("試し編み（スワッチ）から編む物全体の糸量を見積もります")}
    fields={[
      { key: "w", label: "編む物の幅", unit: "cm", def: 40 },
      { key: "h", label: "編む物の高さ", unit: "cm", def: 50 },
      { key: "sw", label: "試し編み10cm四方で使った糸の長さ", unit: "m", def: 12, step: 0.5 },
      { key: "ball", label: "1玉の糸の長さ", unit: "m", def: 100, step: 10 },
    ]}
    compute={(v) => {
      const area = Math.max(0, v.w * v.h);
      const need = (area / 100) * v.sw;
      const balls = v.ball > 0 ? Math.ceil(need / v.ball) : 0;
      return [
        { label: t("編む面積"), value: `${num(area, 0)} cm²` },
        { label: t("必要な糸の長さ"), value: `${num(need)} m`, big: true },
        { label: t("必要な玉数"), value: `${balls} 玉`, big: true },
        { label: t("予備1玉を足すと"), value: `${balls + 1} 玉` },
      ];
    }}
    note={t("編み方や糸の太さで変わります。ロット（染め番号）をそろえるため、予備を足した玉数がおすすめです。")}
  />
);

/* ================= B7-2: 布の用尺 ================= */

export const FabricCalcApp: ComponentType = () => (
  <MaterialCalc
    title={t("布の用尺")}
    sub={t("作る物の大きさから、買う布の長さを見積もります")}
    fields={[
      { key: "len", label: "必要な長さ（縫い代込み）", unit: "cm", def: 120 },
      { key: "width", label: "布幅", unit: "cm", def: 110, step: 10 },
      { key: "price", label: "布の単価（10cmあたり）", unit: "円", def: 120, step: 10 },
    ]}
    compute={(v) => {
      const units = Math.ceil(Math.max(0, v.len) / 10);
      const cost = units * v.price;
      return [
        { label: t("買う長さ（10cm単位で切り上げ）"), value: `${units * 10} cm`, big: true },
        { label: t("費用の目安"), value: `¥${cost.toLocaleString("ja-JP")}`, big: true },
        { label: t("布幅"), value: `${v.width} cm` },
      ];
    }}
    note={t("柄合わせや裁断の向きで必要量が増えることがあります。柄物は1柄分ほど多めが安心です。")}
  />
);

/* ================= B7-3: 編み目ゲージ換算 ================= */

export const GaugeCalcApp: ComponentType = () => (
  <MaterialCalc
    title={t("編み目のゲージ換算")}
    sub={t("ゲージ（試し編みの目数）から、作りたい大きさの目数・段数を出します")}
    fields={[
      { key: "sts", label: "ゲージ：10cmあたりの目数", unit: "目", def: 22, step: 0.5 },
      { key: "rows", label: "ゲージ：10cmあたりの段数", unit: "段", def: 30, step: 0.5 },
      { key: "w", label: "作りたい幅", unit: "cm", def: 45, step: 0.5 },
      { key: "h", label: "作りたい高さ", unit: "cm", def: 55, step: 0.5 },
    ]}
    compute={(v) => [
      { label: t("必要な目数"), value: `${Math.round((v.w / 10) * v.sts)} 目`, big: true },
      { label: t("必要な段数"), value: `${Math.round((v.h / 10) * v.rows)} 段`, big: true },
    ]}
    note={t("編み図の指定ゲージと自分のゲージが違うときの換算に使えます。端数は編みながら調整してください。")}
  />
);

/* ================= B8-1: レジン液量 ================= */

export const ResinCalcApp: ComponentType = () => (
  <MaterialCalc
    title={t("レジン液量")}
    sub={t("型の大きさから2液性レジンの量を出します")}
    fields={[
      { key: "w", label: "型の幅", unit: "cm", def: 5, step: 0.5 },
      { key: "d", label: "型の奥行き", unit: "cm", def: 5, step: 0.5 },
      { key: "h", label: "深さ", unit: "cm", def: 1, step: 0.1 },
      { key: "ratio", label: "主剤の比率（主剤:硬化剤 = ○:1）", unit: "", def: 2, step: 1, min: 1 },
    ]}
    compute={(v) => {
      const vol = Math.max(0, v.w * v.d * v.h); // cm³ ≒ ml ≒ g（比重1で概算）
      const ratio = Math.max(1, Math.round(v.ratio));
      const withWaste = vol * 1.1;
      const main = (withWaste * ratio) / (ratio + 1);
      const hardener = withWaste / (ratio + 1);
      return [
        { label: t("型の容量"), value: `${num(vol)} ml` },
        { label: t("用意する総量（ロス1割込み）"), value: `${num(withWaste)} g`, big: true },
        { label: t("主剤 {a}:{b}", { a: ratio, b: 1 }), value: `${num(main)} g`, big: true },
        { label: t("硬化剤"), value: `${num(hardener)} g`, big: true },
      ];
    }}
    note={t("比率は製品の指定に従ってください（2:1 なら主剤の比率は2）。比重は1として概算しています。")}
  />
);

/* ================= B8-2: キャンドルの蝋と香料 ================= */

export const CandleCalcApp: ComponentType = () => (
  <MaterialCalc
    title={t("キャンドルの蝋と香料")}
    sub={t("容器の容量から蝋と香料の重さを出します")}
    fields={[
      { key: "ml", label: "容器の容量", unit: "ml", def: 200, step: 10 },
      { key: "frag", label: "香料の割合", unit: "%", def: 7, step: 0.5 },
    ]}
    compute={(v) => {
      const total = Math.max(0, v.ml) * 0.9; // 蝋の比重 ≒ 0.9
      const frag = (total * Math.min(20, Math.max(0, v.frag))) / 100;
      return [
        { label: t("全体の重さ"), value: `${num(total, 0)} g` },
        { label: t("蝋"), value: `${num(total - frag, 0)} g`, big: true },
        { label: t("香料"), value: `${num(frag)} g`, big: true },
      ];
    }}
    note={t("香料の上限割合は蝋と香料の製品指定に従ってください（多く入れると汗やひびの原因になります）。")}
  />
);

/* ================= B8-3: 石けんの苛性ソーダ量 ================= */

const SAP_VALUES = [
  { id: "olive", label: "オリーブオイル", sap: 0.134 },
  { id: "coconut", label: "ココナッツオイル", sap: 0.183 },
  { id: "palm", label: "パームオイル", sap: 0.142 },
  { id: "mix", label: "混合（平均）", sap: 0.15 },
] as const;

export function SoapCalcApp() {
  const [oil, setOil] = useState(500);
  const [sapId, setSapId] = useState<(typeof SAP_VALUES)[number]["id"]>("mix");
  const [discount, setDiscount] = useState(5);
  const sap = SAP_VALUES.find((s) => s.id === sapId) ?? SAP_VALUES[3];
  const naoh = oil * sap.sap * (1 - discount / 100);
  const water = oil * 0.3;
  return (
    <div className={ROOT}>
      <AppHeader title={t("石けんの苛性ソーダ量")} sub={t("油脂の量から必要な苛性ソーダと水を出します")} />
      <div className="rounded-[var(--wos-radius-lg)] bg-rose-500/10 p-3 text-sm leading-relaxed text-rose-600 ring-1 ring-rose-500/30 dark:text-rose-300">
        <LucideGlyph name="triangle-alert" size={13} /> {t("苛性ソーダは強いアルカリで危険です。保護メガネと手袋を着け、換気のよい場所で、大人の管理のもとで扱ってください。子どもやペットの手の届く場所では作業しないでください。")}
      </div>
      <div className={CARD}>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="block">
            <span className={MUTED}>{t("油脂の総量（g）")}</span>
            <input type="number" className={IN} value={oil} min={0} step={10} onChange={(e) => setOil(Number(e.target.value) || 0)} />
          </label>
          <label className="block">
            <span className={MUTED}>{t("油の種類（鹼化価）")}</span>
            <select className={SEL} value={sapId} onChange={(e) => setSapId(e.target.value as typeof sapId)}>
              {SAP_VALUES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}（{s.sap}）
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={MUTED}>{t("油脂割引（%）")}</span>
            <input type="number" className={IN} value={discount} min={0} max={15} step={1} onChange={(e) => setDiscount(Number(e.target.value) || 0)} />
          </label>
        </div>
      </div>
      <div className={CARD}>
        <h2 className={H}>{t("計算結果")}</h2>
        <p className="mt-1 flex items-baseline justify-between text-lg font-bold">
          <span className="text-slate-500 dark:text-slate-400">{t("苛性ソーダ（NaOH）")}</span>
          <span>{num(naoh)} g</span>
        </p>
        <p className="flex items-baseline justify-between text-sm">
          <span className="text-slate-500 dark:text-slate-400">{t("水（油脂の30%目安）")}</span>
          <span>{num(water, 0)} g</span>
        </p>
        <p className={`mt-2 ${MUTED}`}>
          {t("複数の油を混ぜるときは、油ごとに「量×鹼化価」を計算して合計してください。作った石けんは4〜6週間ほど熟成させてから使います。")}
        </p>
      </div>
    </div>
  );
}

/* ================= B8-4: ビーズ個数見積もり ================= */

export const BeadsCalcApp: ComponentType = () => (
  <MaterialCalc
    title={t("ビーズ個数見積もり")}
    sub={t("作品の大きさとビーズの直径から必要な個数を出します")}
    fields={[
      { key: "len", label: "1段の長さ", unit: "cm", def: 20, step: 0.5 },
      { key: "dia", label: "ビーズの直径", unit: "mm", def: 4, step: 0.5 },
      { key: "rows", label: "段数", unit: "段", def: 10 },
    ]}
    compute={(v) => {
      const perRow = v.dia > 0 ? Math.floor((v.len * 10) / v.dia) : 0;
      const totalCount = perRow * Math.max(0, Math.floor(v.rows));
      return [
        { label: t("1段あたり"), value: `${perRow} 個` },
        { label: t("合計"), value: `${totalCount.toLocaleString("ja-JP")} 個`, big: true },
        { label: t("予備1割込み"), value: `${Math.ceil(totalCount * 1.1).toLocaleString("ja-JP")} 個`, big: true },
      ];
    }}
    note={t("ビーズの形（丸・そろばん型など）や編み方で変わります。予備込みの個数がおすすめです。")}
  />
);

/* ================= B5: デスク小休止 ================= */

const STRETCHES = [
  "遠くの景色をぼんやり眺めて、目のピントを休めましょう",
  "両肩を耳に近づけて3秒キープ、ストンと落としましょう",
  "首をゆっくり左右に倒して、首筋を伸ばしましょう",
  "両手を組んで前に伸ばし、背中を丸めましょう",
  "手首を反対の手でそっと引いて、前腕を伸ばしましょう",
  "深呼吸を3回。吸う息より吐く息を長くしましょう",
];

export function DeskbreakApp() {
  const [preset, setPreset] = useLocal("webos.deskbreak.preset.v1", 30);
  const [custom, setCustom] = useLocal("webos.deskbreak.custom.v1", 25);
  const minutes = preset === 0 ? Math.max(1, custom) : preset;
  const [phase, setPhase] = useState<"idle" | "work" | "break">("idle");
  const [remainSec, setRemainSec] = useState(0);
  const [stretchIdx, setStretchIdx] = useState(0);
  const endRef = useRef(0);

  useEffect(() => {
    if (phase === "idle") return;
    const id = window.setInterval(() => {
      const left = Math.max(0, Math.round((endRef.current - Date.now()) / 1000));
      setRemainSec(left);
      if (left <= 0) {
        if (phase === "work") {
          postNotification(
            "deskbreak",
            t("デスク小休止"),
            t("休憩の時間です。20秒ほど遠くを見ましょう"),
            "schedule",
          );
          setStretchIdx((i) => (i + 1) % STRETCHES.length);
          endRef.current = Date.now() + 20_000;
          setPhase("break");
          setRemainSec(20);
        } else {
          endRef.current = Date.now() + minutes * 60_000;
          setPhase("work");
          setRemainSec(minutes * 60);
        }
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [phase, minutes]);

  const start = () => {
    endRef.current = Date.now() + minutes * 60_000;
    setRemainSec(minutes * 60);
    setPhase("work");
  };
  const stop = () => setPhase("idle");

  const mm = Math.floor(remainSec / 60);
  const ss = String(remainSec % 60).padStart(2, "0");

  return (
    <div className={ROOT}>
      <AppHeader title={t("デスク小休止")} sub={t("作業と目の休憩を自動で繰り返します（記録は残しません）")} />
      <div className={CARD}>
        <p className={MUTED}>{t("作業の間隔")}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {[15, 30, 45].map((m) => (
            <button key={m} type="button" className={preset === m ? BTN : CHIP} onClick={() => setPreset(m)}>
              {m}分
            </button>
          ))}
          <button type="button" className={preset === 0 ? BTN : CHIP} onClick={() => setPreset(0)}>
            {t("任意")}
          </button>
          {preset === 0 && (
            <span className="flex items-center gap-1">
              <input
                type="number"
                className={`${IN} w-20`}
                value={custom}
                min={1}
                onChange={(e) => setCustom(Math.max(1, Number(e.target.value) || 1))}
                aria-label={t("任意の分数")}
              />
              <span className="text-sm">{t("分")}</span>
            </span>
          )}
        </div>
      </div>
      <div className={`${CARD} text-center`}>
        {phase === "idle" && (
          <>
            <p className="text-4xl" aria-hidden><LucideGlyph name="coffee" size={36} /></p>
            <p className="mt-2 text-sm">
              {t("{n}分作業したら、20秒の休憩を合図します。", { n: minutes })}
            </p>
            <button type="button" className={`${BTN} mt-3`} onClick={start}>
              {t("始める")}
            </button>
          </>
        )}
        {phase === "work" && (
          <>
            <p className={MUTED}>{t("作業中 — 次の休憩まで")}</p>
            <p className="font-mono text-5xl font-bold tabular-nums">
              {mm}:{ss}
            </p>
            <button type="button" className={`${BTN2} mt-3`} onClick={stop}>
              {t("やめる")}
            </button>
          </>
        )}
        {phase === "break" && (
          <>
            <p className="text-4xl" aria-hidden><LucideGlyph name="eye" size={36} /></p>
            <p className="mt-2 text-lg font-bold">{t("遠くを見ましょう")}</p>
            <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed">{STRETCHES[stretchIdx]}</p>
            <p className="mt-2 font-mono text-3xl font-bold tabular-nums">{remainSec}</p>
            <button type="button" className={`${BTN2} mt-2`} onClick={stop}>
              {t("やめる")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/* ================= B9: 出品アシスタント ================= */

interface SellItem {
  id: string;
  name: string;
  d1: number;
  d2: number;
  d3: number;
  weightKg: number;
  price: number;
}

/** 内蔵の目安表：3辺合計(cm)→サイズ区分と送料目安（宅配便・同一地域の目安） */
const SIZE_TABLE: { max: number; size: number; fee: number }[] = [
  { max: 60, size: 60, fee: 750 },
  { max: 80, size: 80, fee: 870 },
  { max: 100, size: 100, fee: 1010 },
  { max: 120, size: 120, fee: 1180 },
  { max: 140, size: 140, fee: 1400 },
  { max: 160, size: 160, fee: 1670 },
  { max: 170, size: 170, fee: 2090 },
];

const FEE_RATES = [
  { id: "mercari", label: "メルカリ（10%）", rate: 0.1 },
  { id: "yahoo", label: "Yahoo!フリマ（5%）", rate: 0.05 },
  { id: "rakuma", label: "ラクマ（10%）", rate: 0.1 },
  { id: "ebay", label: "その他（8%）", rate: 0.08 },
] as const;

export function SellassistApp() {
  const [items, setItems] = useLocal<SellItem[]>("webos.sellassist.v1", []);
  const [name, setName] = useState("");
  const [dims, setDims] = useState({ d1: 30, d2: 25, d3: 15 });
  const [weight, setWeight] = useState(1);
  const [price, setPrice] = useState(3000);
  const [rateId, setRateId] = useState<(typeof FEE_RATES)[number]["id"]>("mercari");

  const sum3 = dims.d1 + dims.d2 + dims.d3;
  const row = SIZE_TABLE.find((r) => sum3 <= r.max);
  const rate = FEE_RATES.find((r) => r.id === rateId) ?? FEE_RATES[0];
  const feeCut = Math.floor(price * rate.rate);
  const shipping = row ? row.fee : 0;
  const profit = price - feeCut - shipping;

  const dimInput = (key: "d1" | "d2" | "d3", label: string) => (
    <label className="block">
      <span className={MUTED}>{label}（cm）</span>
      <input
        type="number"
        className={IN}
        value={dims[key]}
        min={0}
        step={0.5}
        onChange={(e) => setDims({ ...dims, [key]: Number(e.target.value) || 0 })}
      />
    </label>
  );

  return (
    <div className={ROOT}>
      <AppHeader title={t("出品アシスタント")} sub={t("宅配サイズと送料の目安、手取りの計算")} />
      <div className={CARD}>
        <div className="grid gap-2 sm:grid-cols-3">
          {dimInput("d1", t("縦"))}
          {dimInput("d2", t("横"))}
          {dimInput("d3", t("高さ"))}
          <label className="block">
            <span className={MUTED}>{t("重さ（kg）")}</span>
            <input type="number" className={IN} value={weight} min={0} step={0.1} onChange={(e) => setWeight(Number(e.target.value) || 0)} />
          </label>
          <label className="block">
            <span className={MUTED}>{t("売値（円）")}</span>
            <input type="number" className={IN} value={price} min={0} step={100} onChange={(e) => setPrice(Number(e.target.value) || 0)} />
          </label>
          <label className="block">
            <span className={MUTED}>{t("販売手数料")}</span>
            <select className={SEL} value={rateId} onChange={(e) => setRateId(e.target.value as typeof rateId)}>
              {FEE_RATES.map((r) => (
                <option key={r.id} value={r.id}>{r.label}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-3 space-y-1 text-sm">
          <p className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">{t("3辺合計")}</span>
            <span>{num(sum3, 0)} cm</span>
          </p>
          <p className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">{t("サイズ区分")}</span>
            <span className="font-semibold">{row ? `${row.size}サイズ` : t("170サイズ超（要相談）")}</span>
          </p>
          <p className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">{t("送料の目安")}</span>
            <span>{row ? `¥${row.fee.toLocaleString("ja-JP")}` : "—"}</span>
          </p>
          <p className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">{t("販売手数料")}</span>
            <span>¥{feeCut.toLocaleString("ja-JP")}</span>
          </p>
          <p className="flex justify-between text-lg font-bold">
            <span>{t("手取りの目安")}</span>
            <span className={profit < 0 ? "text-rose-500" : ""}>¥{profit.toLocaleString("ja-JP")}</span>
          </p>
        </div>
        <p className={`mt-2 ${MUTED}`}>
          {t("送料は同一地域あての宅配便の目安です。実際の料金は配送事業者と距離で変わるので、発送前に事業者で確認してください。重さ制限（サイズごとに上限）もあわせて確認を。現在の重さ：{w}kg", { w: weight })}
        </p>
        <div className="mt-2 flex gap-1.5">
          <input className={`${IN} flex-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("名前を付けて保存（例：本棚）")} />
          <button
            type="button"
            className={BTN}
            onClick={() => {
              if (!name.trim()) return;
              setItems([{ id: uid("sell"), name: name.trim(), ...dims, weightKg: weight, price }, ...items]);
              setName("");
            }}
          >
            {t("保存")}
          </button>
        </div>
      </div>
      {items.length > 0 && (
        <div className={CARD}>
          <h2 className={H}>{t("保存した荷物")}</h2>
          <div className="mt-1.5 space-y-1">
            {items.map((it) => {
              const s = it.d1 + it.d2 + it.d3;
              const r = SIZE_TABLE.find((x) => s <= x.max);
              return (
                <div key={it.id} className="flex items-center gap-2 text-sm">
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate text-left font-medium hover:underline"
                    onClick={() => {
                      setDims({ d1: it.d1, d2: it.d2, d3: it.d3 });
                      setWeight(it.weightKg);
                      setPrice(it.price);
                    }}
                  >
                    {it.name}
                  </button>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {it.d1}×{it.d2}×{it.d3}cm / {it.weightKg}kg / {r ? `${r.size}サイズ` : "—"}
                  </span>
                  <button type="button" className={BTN_DANGER} onClick={() => setItems(items.filter((x) => x.id !== it.id))}>
                    <LucideGlyph name="x" size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ================= B11: ファイル名ビルダー ================= */

export function NamebuilderApp() {
  const [base, setBase] = useState("photo");
  const [start, setStart] = useState(1);
  const [digits, setDigits] = useState(3);
  const [dateFmt, setDateFmt] = useState<"none" | "ymd" | "ymd-" | "ym">("ymd");
  const [randLen, setRandLen] = useState(0);
  const [ext, setExt] = useState("jpg");
  const [count, setCount] = useState(10);
  const [copied, setCopied] = useState(false);

  const build = (i: number) => {
    const parts: string[] = [];
    if (dateFmt !== "none") {
      const d = new Date();
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      parts.push(dateFmt === "ym" ? `${y}${m}` : dateFmt === "ymd-" ? `${y}-${m}-${day}` : `${y}${m}${day}`);
    }
    if (base.trim()) parts.push(base.trim());
    parts.push(String(start + i).padStart(Math.max(1, digits), "0"));
    if (randLen > 0) {
      const chars = "abcdefghjkmnpqrstuvwxyz23456789";
      let r = "";
      for (let k = 0; k < randLen; k++) r += chars[Math.floor(Math.random() * chars.length)];
      parts.push(r);
    }
    return parts.join("_") + (ext.trim() ? `.${ext.trim().replace(/^\./, "")}` : "");
  };

  const total = Math.min(500, Math.max(1, count));
  const previewIdx =
    total <= 7 ? Array.from({ length: total }, (_, i) => i) : [0, 1, 2, total - 2, total - 1];

  return (
    <div className={ROOT}>
      <AppHeader title={t("ファイル名ビルダー")} sub={t("連番つきファイル名のリストを作ります（実際の改名はしません）")} />
      <div className={CARD}>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block">
            <span className={MUTED}>{t("ベース名")}</span>
            <input className={IN} value={base} onChange={(e) => setBase(e.target.value)} />
          </label>
          <label className="block">
            <span className={MUTED}>{t("拡張子")}</span>
            <input className={IN} value={ext} onChange={(e) => setExt(e.target.value)} />
          </label>
          <label className="block">
            <span className={MUTED}>{t("連番の開始値")}</span>
            <input type="number" className={IN} value={start} onChange={(e) => setStart(Number(e.target.value) || 0)} />
          </label>
          <label className="block">
            <span className={MUTED}>{t("連番の桁数（ゼロ埋め）")}</span>
            <input type="number" className={IN} value={digits} min={1} max={8} onChange={(e) => setDigits(Math.min(8, Math.max(1, Number(e.target.value) || 1)))} />
          </label>
          <label className="block">
            <span className={MUTED}>{t("日付パターン")}</span>
            <select className={SEL} value={dateFmt} onChange={(e) => setDateFmt(e.target.value as typeof dateFmt)}>
              <option value="none">{t("なし")}</option>
              <option value="ymd">20261214</option>
              <option value="ymd-">2026-12-14</option>
              <option value="ym">202612</option>
            </select>
          </label>
          <label className="block">
            <span className={MUTED}>{t("ランダム文字列の長さ（0でなし）")}</span>
            <input type="number" className={IN} value={randLen} min={0} max={12} onChange={(e) => setRandLen(Math.min(12, Math.max(0, Number(e.target.value) || 0)))} />
          </label>
          <label className="block">
            <span className={MUTED}>{t("作る個数（最大500）")}</span>
            <input type="number" className={IN} value={count} min={1} max={500} onChange={(e) => setCount(Number(e.target.value) || 1)} />
          </label>
        </div>
      </div>
      <div className={CARD}>
        <h2 className={H}>{t("プレビュー")}</h2>
        <div className="mt-1 space-y-0.5 font-mono text-sm">
          {previewIdx.map((i, k) => (
            <div key={k}>
              {total > 7 && k === 3 && <p className="text-slate-400">…</p>}
              <p>{build(i)}</p>
            </div>
          ))}
        </div>
        <button
          type="button"
          className={`${BTN} mt-3`}
          onClick={() => {
            const list = Array.from({ length: total }, (_, i) => build(i)).join("\n");
            void navigator.clipboard?.writeText(list).catch(() => {});
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? t("コピーしました") : t("{n}件をまとめてコピー", { n: total })}
        </button>
      </div>
    </div>
  );
}

/* ================= B12: 紙と封筒の寸法帖 ================= */

interface PaperRow {
  name: string;
  w: number;
  h: number;
  group: string;
}

const PAPER_ROWS: PaperRow[] = [
  ...[
    ["A0", 841, 1189], ["A1", 594, 841], ["A2", 420, 594], ["A3", 297, 420],
    ["A4", 210, 297], ["A5", 148, 210], ["A6", 105, 148],
  ].map(([n, w, h]) => ({ name: `A判 ${n}`, w: w as number, h: h as number, group: "A判" })),
  ...[
    ["B0", 1030, 1456], ["B1", 728, 1030], ["B2", 515, 728], ["B3", 364, 515],
    ["B4", 257, 364], ["B5", 182, 257], ["B6", 128, 182],
  ].map(([n, w, h]) => ({ name: `B判 ${n}`, w: w as number, h: h as number, group: "B判（JIS）" })),
  { name: "四六判（全判）", w: 788, h: 1091, group: "四六判" },
  { name: "四六判 4切", w: 394, h: 545, group: "四六判" },
  { name: "四六判 8切", w: 272, h: 394, group: "四六判" },
  { name: "長形3号（封筒）", w: 120, h: 235, group: "封筒" },
  { name: "長形4号（封筒）", w: 90, h: 205, group: "封筒" },
  { name: "角形2号（封筒）", w: 240, h: 332, group: "封筒" },
  { name: "角形3号（封筒）", w: 216, h: 277, group: "封筒" },
  { name: "洋形2号（封筒）", w: 114, h: 162, group: "封筒" },
  { name: "洋形4号（封筒）", w: 105, h: 235, group: "封筒" },
];

export function PaperbookApp() {
  const [stars, setStars] = useLocal<string[]>("webos.paperbook.stars.v1", ["A判 A4"]);
  const [ruler, setRuler] = useState(false);
  const [pxPerCm, setPxPerCm] = useLocal("webos.paperbook.pxcm.v1", 37.8);
  const toggleStar = (name: string) =>
    setStars(stars.includes(name) ? stars.filter((s) => s !== name) : [...stars, name]);
  const starred = PAPER_ROWS.filter((r) => stars.includes(r.name));
  const groups = ["A判", "B判（JIS）", "四六判", "封筒"];

  const table = (rows: PaperRow[]) => (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500 dark:text-slate-400">
            <th className="py-1 pr-2">{t("名前")}</th>
            <th className="py-1 pr-2">{t("短辺 (mm)")}</th>
            <th className="py-1 pr-2">{t("長辺 (mm)")}</th>
            <th className="py-1" aria-label={t("よく使う")} />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-t border-slate-200/70 dark:border-slate-700/60">
              <td className="py-1.5 pr-2 font-medium">{r.name}</td>
              <td className="py-1.5 pr-2">{r.w}</td>
              <td className="py-1.5 pr-2">{r.h}</td>
              <td className="py-1.5">
                <button
                  type="button"
                  onClick={() => toggleStar(r.name)}
                  aria-label={t("よく使う印")}
                  className={stars.includes(r.name) ? "text-amber-500" : "text-slate-300 hover:text-amber-400"}
                >
                  <LucideGlyph name="star" size={15} color={stars.includes(r.name) ? "#f59e0b" : "#cbd5e1"} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className={ROOT}>
      <AppHeader
        title={t("紙と封筒の寸法帖")}
        sub={t("紙と封筒の規格寸法の早見表（mm）")}
        actions={
          <button type="button" className={ruler ? BTN : BTN2} onClick={() => setRuler((v) => !v)}>
            {t("実寸定規")}
          </button>
        }
      />
      {ruler && (
        <div className={CARD}>
          <h2 className={H}>{t("画面の実寸定規")}</h2>
          <p className={MUTED}>
            {t("画面の表示倍率は端末で違うため、実物のカード（横85.6mm）などを当てて、下のスライダーで目盛りを合わせてください。")}
          </p>
          <div
            className="relative mt-3 h-12 overflow-hidden rounded bg-amber-100 text-slate-800 ring-1 ring-amber-300"
            style={{ width: "100%" }}
          >
            {Array.from({ length: 16 }, (_, cm) => (
              <div key={cm} className="absolute top-0" style={{ left: cm * pxPerCm }}>
                <div className="h-3 w-px bg-slate-700" />
                <span className="absolute left-0.5 top-3 text-[10px]">{cm}</span>
                {[0.25, 0.5, 0.75].map((f) => (
                  <div
                    key={f}
                    className="absolute top-0 w-px bg-slate-500"
                    style={{ left: f * pxPerCm, height: f === 0.5 ? 8 : 5 }}
                  />
                ))}
              </div>
            ))}
            <span className="absolute bottom-0.5 right-1 text-[10px]">cm</span>
          </div>
          <input
            type="range"
            min={30}
            max={50}
            step={0.1}
            value={pxPerCm}
            onChange={(e) => setPxPerCm(Number(e.target.value))}
            className="mt-3 w-full"
            aria-label={t("定規の校正")}
          />
        </div>
      )}
      {starred.length > 0 && (
        <div className={CARD}>
          <h2 className={H}><LucideGlyph name="star" size={12} color="#f59e0b" /> {t("よく使うサイズ")}</h2>
          {table(starred)}
        </div>
      )}
      {groups.map((g) => (
        <div key={g} className={CARD}>
          <h2 className={H}>{g}</h2>
          {table(PAPER_ROWS.filter((r) => r.group === g))}
        </div>
      ))}
      <div className={CARD}>
        <h2 className={H}>{t("よくある組み合わせ")}</h2>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
          <li>{t("A4（210×297）は長形3号（120×235）に三つ折りで入ります")}</li>
          <li>{t("A4は角形2号（240×332）に折らずに入ります")}</li>
          <li>{t("B5（182×257）は長形4号（90×205）に四つ折り、洋形4号（105×235）にも四つ折りで入ります")}</li>
          <li>{t("A5（148×210）は洋形2号（114×162）に二つ折りで入ります")}</li>
        </ul>
      </div>
    </div>
  );
}
