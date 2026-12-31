import { useMemo, useState } from "react";
import { NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, CARD, H, IN, LBL, MUTED, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily24";
import { I18nText } from "../../components/I18nText";

/* 2026-12-23 日次追加の3本（露点・駐車料金・俳句音数）。全て端末内計算＋localStorage保存。 */

const ACC: Record<string, string> = {
  sky: "bg-sky-500/15 text-sky-600 ring-sky-400/40 dark:text-sky-300",
  amber: "bg-amber-500/15 text-amber-600 ring-amber-400/40 dark:text-amber-300",
  emerald: "bg-emerald-500/15 text-emerald-600 ring-emerald-400/40 dark:text-emerald-300",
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
      {ok ? <I18nText jp={"コピーしました"} /> : t("結果をコピー")}
    </button>
  );
}
const fmtN = (n: number) => n.toLocaleString("ja-JP");
const pad2 = (n: number) => String(n).padStart(2, "0");
const nowLocal = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const num = (v: string, fallback: number) => { const n = parseFloat(v); return Number.isFinite(n) ? n : fallback; };

/* ---------------- 露点・結露チェッカー ---------------- */
// Magnus式（a=17.27, b=237.7℃）で露点を近似する。
const magnus = (temp: number) => Math.exp((17.27 * temp) / (237.7 + temp));
function dewPoint(temp: number, rh: number): number {
  const alpha = Math.log(Math.max(1, rh) / 100) + (17.27 * temp) / (237.7 + temp);
  return (237.7 * alpha) / (17.27 - alpha);
}
interface DewSnap { at: string; temp: number; rh: number; surface: number; dew: number }
export function DewpointApp() {
  const [temp, setTemp] = useLocal<number>("webos.dewpoint.temp.v1", 20);
  const [rh, setRh] = useLocal<number>("webos.dewpoint.rh.v1", 60);
  const [surface, setSurface] = useLocal<number>("webos.dewpoint.surface.v1", 12);
  const [snaps, setSnaps] = useLocal<DewSnap[]>("webos.dewpoint.snaps.v1", []);
  const dew = dewPoint(temp, rh);
  // 絶対湿度（g/m³）: 飽和水蒸気圧から近似
  const absHum = (216.7 * ((rh / 100) * 6.112 * magnus(temp))) / (273.15 + temp);
  const margin = surface - dew;
  const risk = margin <= 0 ? t("結露します") : margin <= 2 ? t("結露に注意") : t("結露の心配は小さい");
  const riskCls = margin <= 0
    ? "bg-rose-500/15 text-rose-700 ring-rose-400/40 dark:text-rose-200"
    : margin <= 2
      ? "bg-amber-500/15 text-amber-700 ring-amber-400/40 dark:text-amber-200"
      : "bg-emerald-500/15 text-emerald-700 ring-emerald-400/40 dark:text-emerald-200";
  // 表面で結露しない上限の相対湿度
  const rhLimit = Math.min(100, Math.round(100 * (magnus(surface) / magnus(temp))));
  // 余裕2℃を確保できる湿度の上限と、必要な表面温度（対策の目安）
  const rhSafe = Math.min(100, Math.floor(100 * (magnus(surface - 2) / magnus(temp))));
  const surfaceNeeded = dew + 2;
  // 湿球温度（Stull 2011 の近似式）。換気・気化冷却の目安になる。
  const wetBulb = temp * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) + Math.atan(temp + rh) - Math.atan(rh - 1.676331) + 0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) - 4.686035;
  const comfort = rh < 40 ? t("乾燥気味です（40〜60%が目安）") : rh <= 60 ? t("湿度は快適な範囲です（40〜60%）") : t("湿度が高めです（40〜60%が目安）");
  const summary = [t("露点・結露チェッカー"), `${t("室温")} ${temp}℃ / ${t("湿度")} ${rh}% / ${t("表面温度")} ${surface}℃`, `${t("露点")} ${dew.toFixed(1)}℃ / ${t("絶対湿度")} ${absHum.toFixed(1)}g/m³`, `${t("判定")}：${risk}`, `${t("湿球温度")} ${wetBulb.toFixed(1)}℃ / ${t("余裕2℃の湿度上限")} ${rhSafe}%`].join("\n");
  const presets: { label: string; temp: number; rh: number; surface: number }[] = [
    { label: t("冬の窓際"), temp: 20, rh: 60, surface: 8 },
    { label: t("梅雨の部屋"), temp: 26, rh: 80, surface: 24 },
    { label: t("夏の冷房"), temp: 26, rh: 55, surface: 18 },
  ];
  return (
    <div className={ROOT}>
      <Head icon="droplets" title={t("露点・結露チェッカー")} sub={t("室温と湿度から露点と結露の危険を計算")} acc="sky" />
      <p className={MUTED}>{t("室温・湿度・窓や壁の表面温度を入れると、露点と結露の危険度、結露しない湿度の上限が分かります。計算はMagnus式による近似です。入力と記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("露点")} v={`${dew.toFixed(1)}℃`} />
        <Kpi k={t("絶対湿度")} v={`${absHum.toFixed(1)}g/m³`} />
        <Kpi k={t("結露しない湿度の上限")} v={`${rhLimit}%`} />
        <Kpi k={t("湿球温度")} v={`${wetBulb.toFixed(1)}℃`} />
        <Kpi k={t("余裕2℃の湿度上限")} v={`${rhSafe}%`} />
        <Kpi k={t("余裕2℃に必要な表面温度")} v={`${surfaceNeeded.toFixed(1)}℃`} />
      </div>
      <p className={`rounded-xl p-3 text-sm ring-1 ${riskCls}`}>
        {t("判定")}：<strong>{risk}</strong>（{t("表面温度と露点の差")} {margin >= 0 ? "+" : ""}{margin.toFixed(1)}℃）
      </p>
      <p className={MUTED}>
        {margin > 2
          ? t("今の条件では余裕があります。")
          : `${t("対策の目安")}：${t("湿度を")}${rhSafe}%${t("以下にするか、表面温度を")}${surfaceNeeded.toFixed(1)}℃${t("以上にすると余裕2℃になります。")}`}
        {" "}{comfort}
      </p>
      <div className="flex flex-wrap gap-3">
        <label className={LBL}>{t("室温（℃）")}<input className={IN} type="number" step="0.5" min={-20} max={50} value={temp} onChange={(e) => setTemp(num(e.target.value, temp))} /></label>
        <label className={LBL}>{t("湿度（%）")}<input className={IN} type="number" min={1} max={100} value={rh} onChange={(e) => setRh(Math.min(100, Math.max(1, num(e.target.value, rh))))} /></label>
        <label className={LBL}>{t("表面温度（℃）")}<input className={IN} type="number" step="0.5" min={-20} max={50} value={surface} onChange={(e) => setSurface(num(e.target.value, surface))} /></label>
      </div>
      <label className={LBL}>{t("湿度をスライダーで調整")}（{rh}%）
        <input type="range" min={5} max={100} value={rh} onChange={(e) => setRh(parseInt(e.target.value))} className="w-full accent-sky-500" />
      </label>
      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <button key={p.label} className={BTN2} onClick={() => { setTemp(p.temp); setRh(p.rh); setSurface(p.surface); }}>{p.label}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <CopyBtn text={summary} />
        <button className={BTN} onClick={() => setSnaps([{ at: nowLocal().replace("T", " "), temp, rh, surface, dew: Math.round(dew * 10) / 10 }, ...snaps].slice(0, 30))}>{t("この条件を記録")}</button>
      </div>
      {snaps.length > 0 && (
        <div className={CARD}>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold">{t("記録")}</span>
            <button className={BTN2} onClick={() => setSnaps([])}>{t("記録を全て消す")}</button>
          </div>
          <ul className="flex flex-col gap-1 text-sm">
            {snaps.map((s, i) => (
              <li key={`${s.at}-${i}`} className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs">{s.at}</span>
                <span>{s.temp}℃ / {s.rh}% / {t("表面")} {s.surface}℃ → {t("露点")} {s.dew.toFixed(1)}℃</span>
                <button className={BTN2} onClick={() => { setTemp(s.temp); setRh(s.rh); setSurface(s.surface); }}>{t("読み込む")}</button>
                <button className={BTN2} onClick={() => setSnaps(snaps.filter((_, j) => j !== i))}>{t("削除")}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ---------------- 駐車料金計算 ---------------- */
interface ParkResult { minutes: number; fee: number; chunks: { label: string; minutes: number; fee: number; capped: boolean }[] }
function parkFee(minutes: number, unitMin: number, unitFee: number, freeMin: number, cap24: number): ParkResult {
  const chunks: ParkResult["chunks"] = [];
  let rest = Math.max(0, Math.round(minutes));
  let idx = 0;
  let fee = 0;
  while (rest > 0 || idx === 0) {
    const chunkMin = Math.min(rest, 1440);
    const billable = Math.max(0, chunkMin - (idx === 0 ? freeMin : 0));
    const raw = billable === 0 ? 0 : Math.ceil(billable / Math.max(1, unitMin)) * unitFee;
    const capped = cap24 > 0 && raw > cap24;
    const chunkFee = capped ? cap24 : raw;
    chunks.push({ label: `${idx + 1}`, minutes: chunkMin, fee: chunkFee, capped });
    fee += chunkFee;
    rest -= chunkMin;
    idx += 1;
    if (rest <= 0) break;
  }
  return { minutes: Math.max(0, Math.round(minutes)), fee, chunks };
}
interface ParkSnap { at: string; minutes: number; fee: number }
export function ParkingfeeApp() {
  const [start, setStart] = useLocal<string>("webos.parkingfee.start.v1", nowLocal());
  const [end, setEnd] = useLocal<string>("webos.parkingfee.end.v1", nowLocal());
  const [unitMin, setUnitMin] = useLocal<number>("webos.parkingfee.unitmin.v1", 30);
  const [unitFee, setUnitFee] = useLocal<number>("webos.parkingfee.unitfee.v1", 200);
  const [freeMin, setFreeMin] = useLocal<number>("webos.parkingfee.freemin.v1", 0);
  const [cap24, setCap24] = useLocal<number>("webos.parkingfee.cap24.v1", 1000);
  const [discount, setDiscount] = useLocal<number>("webos.parkingfee.discount.v1", 0);
  const [snaps, setSnaps] = useLocal<ParkSnap[]>("webos.parkingfee.snaps.v1", []);
  const minutes = useMemo(() => {
    const a = new Date(start).getTime();
    const b = new Date(end).getTime();
    return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 60000) : 0;
  }, [start, end]);
  const valid = minutes > 0;
  const result = parkFee(Math.max(0, minutes), unitMin, unitFee, freeMin, cap24);
  const plus30 = parkFee(Math.max(0, minutes) + 30, unitMin, unitFee, freeMin, cap24).fee;
  const plus60 = parkFee(Math.max(0, minutes) + 60, unitMin, unitFee, freeMin, cap24).fee;
  const discounted = Math.round(result.fee * (1 - Math.min(100, Math.max(0, discount)) / 100));
  // 次に料金が上がるまでの残り分数（上限到達中など上がらない場合は null）
  const nextUp = (() => {
    if (!valid || unitFee <= 0) return null;
    for (let d = 1; d <= 2880; d += 1) {
      const f = parkFee(minutes + d, unitMin, unitFee, freeMin, cap24).fee;
      if (f > result.fee) return { afterMin: d, fee: f };
    }
    return null;
  })();
  const durLabel = `${Math.floor(result.minutes / 60)}${t("時間")}${result.minutes % 60}${t("分")}`;
  const summary = [t("駐車料金計算"), `${start.replace("T", " ")} → ${end.replace("T", " ")}（${durLabel}）`, `${unitMin}${t("分ごとに")}${fmtN(unitFee)}${t("円")} / ${t("無料")} ${freeMin}${t("分")} / 24${t("時間上限")} ${cap24 > 0 ? `${fmtN(cap24)}${t("円")}` : t("なし")}`, `${t("合計")}：${fmtN(result.fee)}${t("円")}`, ...(discount > 0 ? [`${t("提携割引")} ${discount}% → ${fmtN(discounted)}${t("円")}`] : [])].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="car" title={t("駐車料金計算")} sub={t("入庫・出庫時刻と料金体系から合計を計算")} acc="amber" />
      <p className={MUTED}>{t("入庫と出庫の時刻、単位時間と料金、無料時間、24時間ごとの上限を入れると合計と内訳が分かります。上限を0にすると上限なしで計算します。入力と記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("駐車時間")} v={valid ? durLabel : "—"} />
        <Kpi k={t("合計")} v={valid ? `${fmtN(result.fee)}${t("円")}` : "—"} />
        <Kpi k={discount > 0 ? t("割引後の合計") : t("あと60分停めたら")} v={valid ? `${fmtN(discount > 0 ? discounted : plus60)}${t("円")}` : "—"} />
      </div>
      {!valid && <p className="rounded-xl bg-rose-500/15 p-3 text-sm text-rose-700 ring-1 ring-rose-400/40 dark:text-rose-200">{t("出庫時刻は入庫時刻より後にしてください。")}</p>}
      <div className="flex flex-wrap gap-3">
        <label className={LBL}>{t("入庫時刻")}<input className={IN} type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label className={LBL}>{t("出庫時刻")}<input className={IN} type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        <button className={`${BTN2} self-end`} onClick={() => setEnd(nowLocal())}>{t("出庫を今にする")}</button>
      </div>
      <div className="flex flex-wrap gap-3">
        <label className={LBL}>{t("単位時間（分）")}
          <select className={IN} value={unitMin} onChange={(e) => setUnitMin(parseInt(e.target.value))}>
            {[10, 15, 20, 30, 60].map((m) => <option key={m} value={m}>{m}{t("分")}</option>)}
          </select>
        </label>
        <label className={LBL}>{t("単位料金（円）")}<input className={IN} type="number" min={0} step={10} value={unitFee} onChange={(e) => setUnitFee(Math.max(0, num(e.target.value, unitFee)))} /></label>
        <label className={LBL}>{t("無料時間（分）")}<input className={IN} type="number" min={0} step={5} value={freeMin} onChange={(e) => setFreeMin(Math.max(0, num(e.target.value, freeMin)))} /></label>
        <label className={LBL}>{t("24時間上限（円・0でなし）")}<input className={IN} type="number" min={0} step={100} value={cap24} onChange={(e) => setCap24(Math.max(0, num(e.target.value, cap24)))} /></label>
        <label className={LBL}>{t("提携割引（%・0でなし）")}<input className={IN} type="number" min={0} max={100} step={5} value={discount} onChange={(e) => setDiscount(Math.min(100, Math.max(0, num(e.target.value, discount))))} /></label>
      </div>
      {valid && (
        <div className={CARD}>
          <div className="mb-2 text-sm font-semibold">{t("内訳（24時間ごと）")}</div>
          <ul className="flex flex-col gap-1 text-sm">
            {result.chunks.map((c) => (
              <li key={c.label} className="flex flex-wrap gap-2">
                <span>{c.label}{t("日目相当")}：{Math.floor(c.minutes / 60)}{t("時間")}{c.minutes % 60}{t("分")}</span>
                <span className="font-mono">{fmtN(c.fee)}{t("円")}</span>
                {c.capped && <span className="text-amber-600 dark:text-amber-300">{t("上限が効いています")}</span>}
              </li>
            ))}
          </ul>
          <p className={`${MUTED} mt-2`}>{t("あと30分停めたら")} {fmtN(plus30)}{t("円")} / {t("あと60分停めたら")} {fmtN(plus60)}{t("円")}</p>
          <p className={`${MUTED} mt-1`}>
            {nextUp
              ? `${t("あと")}${nextUp.afterMin}${t("分で")}${fmtN(nextUp.fee)}${t("円に上がります（それまでは今の料金のまま）")}`
              : t("48時間以内に料金は上がりません（上限到達中など）。")}
            {discount > 0 && ` ${t("提携割引")} ${discount}% → ${fmtN(discounted)}${t("円")}`}
          </p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <CopyBtn text={summary} />
        <button className={BTN} disabled={!valid} onClick={() => setSnaps([{ at: nowLocal().replace("T", " "), minutes: result.minutes, fee: discounted }, ...snaps].slice(0, 30))}>{t("この料金を記録")}</button>
      </div>
      {snaps.length > 0 && (
        <div className={CARD}>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold">{t("記録")}（{t("合計")} {fmtN(snaps.reduce((a, s) => a + s.fee, 0))}{t("円")}）</span>
            <button className={BTN2} onClick={() => setSnaps([])}>{t("記録を全て消す")}</button>
          </div>
          <ul className="flex flex-col gap-1 text-sm">
            {snaps.map((s, i) => (
              <li key={`${s.at}-${i}`} className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs">{s.at}</span>
                <span>{Math.floor(s.minutes / 60)}{t("時間")}{s.minutes % 60}{t("分")} / {fmtN(s.fee)}{t("円")}</span>
                <button className={BTN2} onClick={() => setSnaps(snaps.filter((_, j) => j !== i))}>{t("削除")}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ---------------- 俳句音数チェッカー ---------------- */
// 小さい「ゃゅょ」等は直前の音と合わせて1音。「っ」「ー」「ん」はそれぞれ1音。
const SMALL = new Set([..."ゃゅょぁぃぅぇぉゎャュョァィゥェォヮヶヵゕゖｧｨｩｪｫｬｭｮ"]);
export function countMora(line: string): number {
  let n = 0;
  for (const ch of line.replace(/[\s　、。・,.!?！？「」『』（）()]/g, "")) {
    if (!SMALL.has(ch)) n += 1;
  }
  return n;
}
const SEASON_WORDS: { season: string; words: string[] }[] = [
  { season: "春", words: ["桜", "さくら", "梅", "うめ", "菜の花", "つくし", "燕", "つばめ", "春", "はる", "花見", "はなみ", "若葉", "わかば"] },
  { season: "夏", words: ["蝉", "せみ", "向日葵", "ひまわり", "夏", "なつ", "入道雲", "にゅうどうぐも", "蛍", "ほたる", "夕立", "ゆうだち", "海", "うみ"] },
  { season: "秋", words: ["紅葉", "もみじ", "秋", "あき", "月", "つき", "稲穂", "いなほ", "虫", "むし", "柿", "かき", "秋風", "あきかぜ"] },
  { season: "冬", words: ["雪", "ゆき", "冬", "ふゆ", "霜", "しも", "炬燵", "こたつ", "寒", "さむ", "氷", "こおり", "北風", "きたかぜ"] },
];
type VerseMode = "haiku" | "senryu" | "tanka";
const VERSE: Record<VerseMode, { label: string; targets: number[] }> = {
  haiku: { label: "俳句（五・七・五）", targets: [5, 7, 5] },
  senryu: { label: "川柳（五・七・五）", targets: [5, 7, 5] },
  tanka: { label: "短歌（五・七・五・七・七）", targets: [5, 7, 5, 7, 7] },
};
interface HaikuWork { lines: string[]; at: string; mode?: VerseMode }
export function HaikucountApp() {
  const [mode, setMode] = useLocal<VerseMode>("webos.haikucount.mode.v1", "haiku");
  const [stored, setStored] = useLocal<string[]>("webos.haikucount.lines.v1", ["ふるいけや", "かわずとびこむ", "みずのおと"]);
  const [works, setWorks] = useLocal<HaikuWork[]>("webos.haikucount.works.v1", []);
  const [topic, setTopic] = useState("");
  const targets = VERSE[mode]?.targets ?? VERSE.haiku.targets;
  const lines = targets.map((_, i) => stored[i] ?? "");
  const counts = lines.map(countMora);
  const allFit = counts.every((c, i) => c === targets[i]);
  const joined = lines.join("");
  // 季語の重複除去：長い語（秋風）を優先し、その部分文字列（秋）は出さない
  const foundRaw = SEASON_WORDS.flatMap((s) => s.words.filter((w) => joined.includes(w)).map((w) => ({ season: s.season, w })))
    .sort((a, b) => b.w.length - a.w.length);
  const found = foundRaw.filter((f, i) => !foundRaw.slice(0, i).some((g) => g.w.includes(f.w)));
  const kireji = lines.map((l) => ["かな", "けり", "や"].find((k) => l.trim().endsWith(k))).find(Boolean);
  const setLine = (i: number, v: string) => setStored(lines.map((l, j) => (j === i ? v : l)));
  const summary = [t(VERSE[mode].label), ...lines.filter(Boolean), `（${counts.join("-")}）`].join("\n");
  const pickTopic = () => {
    const all = SEASON_WORDS.flatMap((s) => s.words.map((w) => `${s.season}：${w}`));
    setTopic(all[Math.floor(Math.random() * all.length)]);
  };
  return (
    <div className={ROOT}>
      <Head icon="pen-line" title={t("俳句音数チェッカー")} sub={t("五・七・五の音数と季語をその場で確認")} acc="emerald" />
      <p className={MUTED}>{t("俳句・川柳・短歌の音数を数えて、字余り・字足らずと季語の候補を表示します。漢字は1文字を1音として数えるため、読み仮名で入れると正確です。入力と作品はこの端末に保存されます。")}</p>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(VERSE) as VerseMode[]).map((m) => (
          <button key={m} className={m === mode ? BTN : BTN2} onClick={() => setMode(m)}>{t(VERSE[m].label)}</button>
        ))}
      </div>
      <div className={`grid gap-2 ${targets.length === 5 ? "grid-cols-5" : "grid-cols-3"}`}>
        {counts.map((c, i) => (
          <Kpi key={i} k={`${t("第")}${i + 1}${t("句")}（${t("目標")} ${targets[i]}）`} v={`${c}${t("音")}`} />
        ))}
      </div>
      <p className={`rounded-xl p-3 text-sm ring-1 ${allFit ? "bg-emerald-500/15 text-emerald-700 ring-emerald-400/40 dark:text-emerald-200" : "bg-amber-500/15 text-amber-700 ring-amber-400/40 dark:text-amber-200"}`}>
        {allFit ? t("音数がぴったりです") : counts.map((c, i) => c === targets[i] ? null : `${t("第")}${i + 1}${t("句")}は${c > targets[i] ? t("字余り") : t("字足らず")}（${Math.abs(c - targets[i])}${t("音")}）`).filter(Boolean).join(" / ")}
        {mode === "haiku" && kireji ? ` / ${t("切れ字")}「${kireji}」` : ""}
      </p>
      <div className="flex flex-col gap-2">
        {lines.map((line, i) => (
          <label key={i} className={LBL}>{t("第")}{i + 1}{t("句")}
            <input className={IN} value={line} placeholder={targets[i] === 7 ? t("七音の句") : t("五音の句")} onChange={(e) => setLine(i, e.target.value)} />
          </label>
        ))}
      </div>
      <div className={CARD}>
        <div className="text-sm font-semibold">{t("季語の候補")}</div>
        {mode === "senryu" && <p className={`${MUTED} mt-1`}>{t("川柳は季語なしで大丈夫です。")}</p>}
        {found.length > 0
          ? <p className="mt-1 text-sm">{found.map((f) => `${f.w}（${t(f.season)}）`).join("、")}</p>
          : <p className={`${MUTED} mt-1`}>{t("登録済みの季語は見つかりませんでした。季語を入れると季節が伝わります。")}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button className={BTN2} onClick={pickTopic}>{t("季語のお題を引く")}</button>
          {topic && <span className="text-sm">{t("お題")}：{topic}</span>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <CopyBtn text={summary} />
        <button className={BTN} onClick={() => setWorks([{ lines, at: nowLocal().replace("T", " "), mode }, ...works].slice(0, 50))}>{t("作品を保存")}</button>
        <button className={BTN2} onClick={() => setStored(targets.map(() => ""))}>{t("入力を消す")}</button>
      </div>
      {works.length > 0 && (
        <div className={CARD}>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold">{t("保存した作品")}（{works.length}）</span>
            <button className={BTN2} onClick={() => setWorks([])}>{t("記録を全て消す")}</button>
          </div>
          <ul className="flex flex-col gap-2 text-sm">
            {works.map((w, i) => (
              <li key={`${w.at}-${i}`} className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">{t(VERSE[w.mode ?? "haiku"].label)}</span>
                <span>{w.lines.filter(Boolean).join(" / ")}</span>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{w.lines.map(countMora).join("-")}</span>
                <button className={BTN2} onClick={() => { setMode(w.mode ?? "haiku"); setStored(w.lines); }}>{t("読み込む")}</button>
                <button className={BTN2} onClick={() => setWorks(works.filter((_, j) => j !== i))}>{t("削除")}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
