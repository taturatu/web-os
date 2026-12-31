import { useMemo, useState } from "react";
import { NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, CARD, H, IN, LBL, MUTED, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily28";

/* 2026-12-31 日次追加の3本（餅つき・切り餅計算／日の出・日の入り計算／百人一首かるた）。全て端末内計算＋localStorage保存。数値は目安として明示する。 */

const ACC: Record<string, string> = {
  rose: "bg-rose-500/15 text-rose-600 ring-rose-400/40 dark:text-rose-300",
  amber: "bg-amber-500/15 text-amber-600 ring-amber-400/40 dark:text-amber-300",
  violet: "bg-violet-500/15 text-violet-600 ring-violet-400/40 dark:text-violet-300",
};
function Head({ icon, title, sub, acc }: { icon: string; title: string; sub: string; acc: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ring-1 ${ACC[acc] ?? ACC.rose}`}>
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

/* ---------------- 餅つき・切り餅計算 ---------------- */
// もち米1kg → つき上がり約1.35kg（水を吸う分）。切り餅は100gあたり約235kcal。
const MOCHI_YIELD = 1.35;
const MOCHI_KCAL100 = 235;
export function MochicalcApp() {
  const [riceKg, setRiceKg] = useLocal("webos.mochicalc.rice.v1", 3);
  const [pieceG, setPieceG] = useLocal("webos.mochicalc.piece.v1", 50);
  const [kagamiG, setKagamiG] = useLocal("webos.mochicalc.kagami.v1", 600);
  const [people, setPeople] = useLocal("webos.mochicalc.people.v1", 4);
  const [perDay, setPerDay] = useLocal("webos.mochicalc.perday.v1", 2);
  const [days, setDays] = useLocal("webos.mochicalc.days.v1", 3);
  const [logs, setLogs] = useLocal<Log[]>("webos.mochicalc.logs.v1", []);
  const mochiG = riceKg * 1000 * MOCHI_YIELD;
  const eatG = Math.max(0, mochiG - kagamiG);
  const pieces = pieceG > 0 ? Math.floor(eatG / pieceG) : 0;
  const leftoverG = eatG - pieces * pieceG;
  const needPieces = people * perDay * days;
  const needRiceKg = pieceG > 0 ? (needPieces * pieceG + kagamiG) / MOCHI_YIELD / 1000 : 0;
  const kcalPiece = (pieceG * MOCHI_KCAL100) / 100;
  const summary = [
    `${t("餅つき・切り餅計算")}: ${t("もち米")}${riceKg}kg（${(riceKg / 1.5).toFixed(1)}${t("升")}）→ ${t("つき上がり約")}${(mochiG / 1000).toFixed(2)}kg`,
    `${t("鏡餅")}${fmtN(kagamiG)}g${t("を除いて切り餅")}${pieceG}g×${pieces}${t("個")}（${t("余り約")}${fmtN(leftoverG)}g）`,
    `${people}${t("人")}×${t("1日")}${perDay}${t("個")}×${days}${t("日分")}＝${needPieces}${t("個")}には${t("もち米約")}${needRiceKg.toFixed(2)}kg`,
  ].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="party-popper" acc="rose" title={t("餅つき・切り餅計算")} sub={t("もち米の量から切り餅の個数・必要量・カロリーを計算")} />
      <div className={CARD}>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("もち米（kg）")} value={riceKg} set={setRiceKg} min={0.1} max={50} step={0.1} />
          <Field label={t("切り餅1個（g）")} value={pieceG} set={setPieceG} min={10} max={200} step={5} />
          <Field label={t("鏡餅に使う分（g）")} value={kagamiG} set={setKagamiG} min={0} max={5000} step={50} />
          <Field label={t("食べる人数（人）")} value={people} set={setPeople} min={1} max={50} />
          <Field label={t("1人1日の個数")} value={perDay} set={setPerDay} min={0} max={20} step={0.5} />
          <Field label={t("食べる日数（日）")} value={days} set={setDays} min={1} max={30} />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Kpi k={t("つき上がり（約）")} v={`${(mochiG / 1000).toFixed(2)} kg`} />
          <Kpi k={t("切り餅の個数")} v={`${pieces} ${t("個")}`} />
          <Kpi k={t("1個のカロリー")} v={`${fmtN(kcalPiece)} kcal`} />
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <Kpi k={t("もち米の升換算")} v={`${(riceKg / 1.5).toFixed(1)} ${t("升")}`} />
          <Kpi k={t("食べる分の必要個数")} v={`${needPieces} ${t("個")}`} />
          <Kpi k={t("必要もち米（鏡餅込み）")} v={`${needRiceKg.toFixed(2)} kg`} />
        </div>
        <p className={`mt-3 ${MUTED}`}>{t("もち米1升は約1.5kg、つき上がりは水を吸って約1.35倍、カロリーは100gあたり約235kcalとして計算しています。")}</p>
        {pieces < needPieces && <p className="mt-2 text-xs font-semibold text-rose-600 dark:text-rose-300">{t("今のもち米では食べる分に足りません。必要もち米の量まで増やすのが目安です。")}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <CopyBtn text={summary} />
          <button className={BTN} onClick={() => setLogs([{ id: uid(), at: nowStamp(), text: summary.replace(/\n/g, " / ") }, ...logs].slice(0, 30))}>{t("この計算を記録")}</button>
        </div>
      </div>
      <LogBox logs={logs} clear={() => setLogs([])} />
    </div>
  );
}

/* ---------------- 日の出・日の入り計算 ---------------- */
// Almanac for Computers の近似式。日本標準時（UTC+9）固定。
const PLACES: Record<string, [number, number]> = {
  kurume: [33.31, 130.51], fukuoka: [33.59, 130.40], tokyo: [35.68, 139.69],
  osaka: [34.69, 135.50], nagoya: [35.18, 136.91], sapporo: [43.06, 141.35],
  sendai: [38.27, 140.87], hiroshima: [34.39, 132.46], naha: [26.21, 127.68],
};
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
function sunLocalHours(date: Date, lat: number, lon: number, sunrise: boolean): number | null {
  const start = new Date(date.getFullYear(), 0, 0);
  const n = Math.floor((date.getTime() - start.getTime()) / 86400000);
  const lngHour = lon / 15;
  const t = n + ((sunrise ? 6 : 18) - lngHour) / 24;
  const m = 0.9856 * t - 3.289;
  let l = m + 1.916 * Math.sin(rad(m)) + 0.02 * Math.sin(rad(2 * m)) + 282.634;
  l = ((l % 360) + 360) % 360;
  let ra = deg(Math.atan(0.91764 * Math.tan(rad(l))));
  ra = ((ra % 360) + 360) % 360;
  ra += Math.floor(l / 90) * 90 - Math.floor(ra / 90) * 90;
  ra /= 15;
  const sinDec = 0.39782 * Math.sin(rad(l));
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosH = (Math.cos(rad(90.833)) - sinDec * Math.sin(rad(lat))) / (cosDec * Math.cos(rad(lat)));
  if (cosH > 1 || cosH < -1) return null;
  const h = (sunrise ? 360 - deg(Math.acos(cosH)) : deg(Math.acos(cosH))) / 15;
  const local = h + ra - 0.06571 * t - 6.622 - lngHour + 9;
  return ((local % 24) + 24) % 24;
}
const fmtHM = (h: number | null) => {
  if (h === null) return "--:--";
  const total = Math.round(h * 60) % 1440;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};
export function SunriseApp() {
  const [place, setPlace] = useLocal("webos.sunrise.place.v1", "kurume");
  const [dateStr, setDateStr] = useLocal("webos.sunrise.date.v1", "");
  const [lat, setLat] = useLocal("webos.sunrise.lat.v1", 33.31);
  const [lon, setLon] = useLocal("webos.sunrise.lon.v1", 130.51);
  const [logs, setLogs] = useLocal<Log[]>("webos.sunrise.logs.v1", []);
  const date = useMemo(() => {
    const d = dateStr ? new Date(`${dateStr}T12:00:00`) : new Date();
    return Number.isNaN(d.getTime()) ? new Date() : d;
  }, [dateStr]);
  const rise = sunLocalHours(date, lat, lon, true);
  const setH = sunLocalHours(date, lat, lon, false);
  const noon = rise !== null && setH !== null ? (rise + setH) / 2 : null;
  const dayLen = rise !== null && setH !== null ? setH - rise : null;
  const dateLabel = date.toLocaleDateString("ja-JP", { year: "numeric", month: "long", day: "numeric", weekday: "short" });
  const summary = `${t("日の出・日の入り計算")}: ${dateLabel} / ${t("日の出")} ${fmtHM(rise)} / ${t("南中")} ${fmtHM(noon)} / ${t("日の入り")} ${fmtHM(setH)}`;
  const pickPlace = (v: string) => {
    setPlace(v);
    const p = PLACES[v];
    if (p) { setLat(p[0]); setLon(p[1]); }
  };
  return (
    <div className={ROOT}>
      <Head icon="cloud-sun" acc="amber" title={t("日の出・日の入り計算")} sub={t("日付と場所から日の出・南中・日の入り・昼の長さを計算")} />
      <div className={CARD}>
        <div className="grid grid-cols-2 gap-3">
          <Sel label={t("場所（プリセット）")} value={place} set={pickPlace} options={[
            ["kurume", t("久留米")], ["fukuoka", t("福岡")], ["tokyo", t("東京")], ["osaka", t("大阪")],
            ["nagoya", t("名古屋")], ["sapporo", t("札幌")], ["sendai", t("仙台")],
            ["hiroshima", t("広島")], ["naha", t("那覇")], ["custom", t("緯度・経度を直接入力")],
          ]} />
          <label className={LBL}>{t("日付（空欄は今日）")}
            <input className={IN} type="date" value={dateStr} onChange={(e) => setDateStr(e.target.value)} />
          </label>
          <Field label={t("緯度（北緯）")} value={lat} set={(v) => { setLat(v); setPlace("custom"); }} min={20} max={46} step={0.01} />
          <Field label={t("経度（東経）")} value={lon} set={(v) => { setLon(v); setPlace("custom"); }} min={122} max={146} step={0.01} />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Kpi k={t("日の出")} v={fmtHM(rise)} />
          <Kpi k={t("南中")} v={fmtHM(noon)} />
          <Kpi k={t("日の入り")} v={fmtHM(setH)} />
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Kpi k={t("昼の長さ")} v={dayLen === null ? "--" : `${Math.floor(dayLen)}${t("時間")}${String(Math.round((dayLen % 1) * 60)).padStart(2, "0")}${t("分")}`} />
          <Kpi k={t("対象日")} v={dateLabel} />
        </div>
        <p className={`mt-3 ${MUTED}`}>{t("近似計算のため数分の誤差があります。初日の出など正確な時刻が要る場合は気象庁等の発表と合わせて確認してください。")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <CopyBtn text={summary} />
          <button className={BTN} onClick={() => setLogs([{ id: uid(), at: nowStamp(), text: summary }, ...logs].slice(0, 30))}>{t("この計算を記録")}</button>
        </div>
      </div>
      <LogBox logs={logs} clear={() => setLogs([])} />
    </div>
  );
}

/* ---------------- 百人一首かるた ---------------- */
// よく知られた24首（番号・作者・上の句・下の句）。読み上げは音声合成（対応ブラウザのみ）。
const POEMS: [number, string, string, string][] = [
  [1, "天智天皇", "秋の田の かりほの庵の 苫をあらみ", "わが衣手は 露にぬれつつ"],
  [2, "持統天皇", "春過ぎて 夏来にけらし 白妙の", "衣ほすてふ 天の香具山"],
  [3, "柿本人麻呂", "あしびきの 山鳥の尾の しだり尾の", "ながながし夜を ひとりかも寝む"],
  [4, "山部赤人", "田子の浦に うち出でて見れば 白妙の", "富士の高嶺に 雪は降りつつ"],
  [5, "猿丸大夫", "奥山に 紅葉踏み分け 鳴く鹿の", "声聞く時ぞ 秋は悲しき"],
  [7, "安倍仲麻呂", "天の原 ふりさけ見れば 春日なる", "三笠の山に 出でし月かも"],
  [9, "小野小町", "花の色は 移りにけりな いたづらに", "わが身世にふる ながめせしまに"],
  [17, "在原業平", "ちはやぶる 神代も聞かず 竜田川", "からくれなゐに 水くくるとは"],
  [18, "藤原敏行", "住の江の 岸に寄る波 よるさへや", "夢の通ひ路 人目よくらむ"],
  [21, "素性法師", "今来むと 言ひしばかりに 長月の", "有明の月を 待ち出でつるかな"],
  [24, "菅原道真", "このたびは 幣も取りあへず 手向山", "紅葉の錦 神のまにまに"],
  [31, "坂上是則", "朝ぼらけ 有明の月と 見るまでに", "吉野の里に 降れる白雪"],
  [33, "紀友則", "久方の 光のどけき 春の日に", "しづ心なく 花の散るらむ"],
  [35, "紀貫之", "人はいさ 心も知らず ふるさとは", "花ぞ昔の 香ににほひける"],
  [40, "平兼盛", "忍ぶれど 色に出でにけり わが恋は", "物や思ふと 人の問ふまで"],
  [41, "壬生忠見", "恋すてふ わが名はまだき 立ちにけり", "人知れずこそ 思ひそめしか"],
  [57, "紫式部", "めぐり逢ひて 見しやそれとも わかぬ間に", "雲隠れにし 夜半の月かな"],
  [58, "大弐三位", "有馬山 猪名の笹原 風吹けば", "いでそよ人を 忘れやはする"],
  [62, "清少納言", "夜をこめて 鳥の空音は はかるとも", "よに逢坂の 関はゆるさじ"],
  [68, "三条院", "心にも あらでうき世に ながらへば", "恋しかるべき 夜半の月かな"],
  [69, "能因法師", "嵐吹く 三室の山の もみぢ葉は", "竜田の川の 錦なりけり"],
  [77, "崇徳院", "瀬を早み 岩にせかるる 滝川の", "われても末に 逢はむとぞ思ふ"],
  [81, "後徳大寺左大臣", "ほととぎす 鳴きつる方を ながむれば", "ただ有明の 月ぞ残れる"],
  [100, "順徳院", "ももしきや 古き軒端の しのぶにも", "なほあまりある 昔なりけり"],
];
const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
export function KarutaApp() {
  const [best, setBest] = useLocal("webos.karuta.best.v1", 0);
  const [round, setRound] = useState(0);
  const [order, setOrder] = useState<number[]>(() => shuffle(POEMS.map((_, i) => i)).slice(0, 10));
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const choices = useMemo(() => {
    if (round >= order.length) return [];
    const idx = order[round];
    const others = shuffle(POEMS.map((_, i) => i).filter((i) => i !== idx)).slice(0, 3);
    return shuffle([idx, ...others]);
  }, [round, order]);
  const finished = round >= order.length;
  const current = finished ? null : POEMS[order[round]];
  const restart = () => {
    const next = shuffle(POEMS.map((_, i) => i)).slice(0, 10);
    setOrder(next); setRound(0); setPicked(null); setScore(0);
  };
  const speak = () => {
    if (!current || !("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(current[2]);
    u.lang = "ja-JP"; u.rate = 0.85;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  };
  const pick = (i: number) => {
    if (picked !== null || finished) return;
    setPicked(i);
    if (i === order[round]) setScore((s) => s + 1);
  };
  const next = () => {
    const nr = round + 1;
    setPicked(null);
    setRound(nr);
    if (nr >= order.length && score > best) setBest(score);
  };
  return (
    <div className={ROOT}>
      <Head icon="book-open" acc="violet" title={t("百人一首かるた")} sub={t("上の句から下の句を選ぶ10問クイズ（読み上げ付き）")} />
      <div className={CARD}>
        <div className="grid grid-cols-3 gap-2">
          <Kpi k={t("問題")} v={finished ? t("終了") : `${round + 1} / ${order.length}`} />
          <Kpi k={t("正解")} v={`${score}`} />
          <Kpi k={t("自己ベスト")} v={`${Math.max(best, finished ? score : 0)} / 10`} />
        </div>
        {finished ? (
          <div className="mt-4 text-center">
            <div className="text-lg font-semibold">{t("結果")}: {score} / {order.length} {t("問正解")}</div>
            <button className={`${BTN} mt-3`} onClick={restart}>{t("もう一度")}</button>
          </div>
        ) : current && (
          <>
            <div className="mt-4 rounded-2xl bg-violet-500/10 p-4 text-center ring-1 ring-violet-400/30">
              <div className="text-xs text-slate-500 dark:text-slate-400">{t("上の句")}</div>
              <div className="mt-1 text-lg font-semibold leading-relaxed">{current[2]}</div>
              <button className={`${BTN2} mt-2`} onClick={speak}>{t("読み上げる")}</button>
            </div>
            <div className="mt-3 grid gap-2">
              {choices.map((i) => {
                const isAnswer = i === order[round];
                const cls = picked === null
                  ? "bg-white ring-slate-200 hover:ring-violet-400 dark:bg-slate-800/60 dark:ring-slate-700"
                  : isAnswer
                    ? "bg-emerald-500/15 ring-emerald-400/60"
                    : i === picked ? "bg-rose-500/15 ring-rose-400/60" : "bg-white opacity-60 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700";
                return (
                  <button key={i} className={`rounded-2xl p-3 text-left text-sm font-medium ring-1 transition ${cls}`} onClick={() => pick(i)}>
                    {POEMS[i][3]}
                  </button>
                );
              })}
            </div>
            {picked !== null && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">
                  {picked === order[round] ? t("正解！") : t("残念…")} {current[0]}{t("番")}・{current[1]}
                </span>
                <button className={BTN} onClick={next}>{round + 1 >= order.length ? t("結果を見る") : t("次の問題")}</button>
              </div>
            )}
          </>
        )}
        <p className={`mt-3 ${MUTED}`}>{t("よく知られた24首から毎回10問を出題します。読み上げは音声合成に対応したブラウザでのみ鳴ります。")}</p>
      </div>
    </div>
  );
}
