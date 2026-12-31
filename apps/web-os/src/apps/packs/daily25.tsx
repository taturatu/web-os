import { useMemo, useRef, useState } from "react";
import { NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, CARD, H, IN, LBL, MUTED, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily25";
import { I18nText } from "../../components/I18nText";

/* 2026-12-25 日次追加の3本（お年玉配分・被写界深度・BPMディレイ）。全て端末内計算＋localStorage保存。 */

const ACC: Record<string, string> = {
  rose: "bg-rose-500/15 text-rose-600 ring-rose-400/40 dark:text-rose-300",
  violet: "bg-violet-500/15 text-violet-600 ring-violet-400/40 dark:text-violet-300",
  cyan: "bg-cyan-500/15 text-cyan-600 ring-cyan-400/40 dark:text-cyan-300",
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
      {ok ? <I18nText jp={"コピーしました"} /> : t("結果をコピー")}
    </button>
  );
}
const fmtN = (n: number) => n.toLocaleString("ja-JP");
const yen = (n: number) => `${fmtN(n)}${t("円")}`;
const num = (v: string, fallback: number) => { const n = parseFloat(v); return Number.isFinite(n) ? n : fallback; };
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/* ---------------- お年玉配分プランナー ---------------- */
// 年齢帯: 未就学(0-5) / 小1-3(6-8) / 小4-6(9-11) / 中学生(12-14) / 高校生(15-17) / 大学生等(18-22)
const BAND_LABELS = ["未就学", "小学校低学年", "小学校高学年", "中学生", "高校生", "大学生など"];
const bandOf = (age: number) => (age <= 5 ? 0 : age <= 8 ? 1 : age <= 11 ? 2 : age <= 14 ? 3 : age <= 17 ? 4 : 5);
interface Kid { id: string; name: string; age: number; custom: number; done: boolean }
export function OtoshidamaApp() {
  const [bands, setBands] = useLocal<number[]>("webos.otoshidama.bands.v1", [1000, 3000, 5000, 5000, 10000, 10000]);
  const [kids, setKids] = useLocal<Kid[]>("webos.otoshidama.kids.v1", []);
  const [budget, setBudget] = useLocal<number>("webos.otoshidama.budget.v1", 50000);
  const [name, setName] = useState("");
  const [age, setAge] = useState(10);
  const amountOf = (k: Kid) => (k.custom > 0 ? k.custom : bands[bandOf(k.age)] ?? 0);
  const total = kids.reduce((s, k) => s + amountOf(k), 0);
  const doneTotal = kids.filter((k) => k.done).reduce((s, k) => s + amountOf(k), 0);
  // 封筒ごとに必要な紙幣の内訳（1万円・5千円・千円・500円玉で貪欲に分解）
  const bills = useMemo(() => {
    const denoms = [10000, 5000, 1000, 500];
    const counts = denoms.map(() => 0);
    let rest = 0;
    for (const k of kids) {
      let a = amountOf(k);
      denoms.forEach((d, i) => { counts[i] += Math.floor(a / d); a %= d; });
      rest += a;
    }
    return { denoms, counts, rest };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kids, bands]);
  const summary = [
    t("お年玉配分プランナー"),
    ...kids.map((k) => `${k.name || t("名前なし")}（${k.age}${t("歳")}・${t(BAND_LABELS[bandOf(k.age)])}） ${yen(amountOf(k))}${k.done ? ` ${t("渡し済み")}` : ""}`),
    `${t("合計")} ${yen(total)} / ${t("予算")} ${yen(budget)}`,
  ].join("\n");
  const add = () => {
    setKids([...kids, { id: uid(), name: name.trim(), age: Math.min(22, Math.max(0, age)), custom: 0, done: false }]);
    setName("");
  };
  return (
    <div className={ROOT}>
      <Head icon="gift" title={t("お年玉配分プランナー")} sub={t("年齢帯ごとの金額から合計と紙幣の内訳を計算")} acc="rose" />
      <p className={MUTED}>{t("渡す相手と年齢を登録すると、年齢帯ごとの金額で合計・予算との差・用意する紙幣の内訳が分かります。帯ごとの金額は自由に変えられ、相手ごとに個別金額も指定できます。入力はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("合計")} v={yen(total)} />
        <Kpi k={t("予算との差")} v={`${budget - total >= 0 ? "+" : ""}${yen(budget - total)}`} />
        <Kpi k={t("渡し済み")} v={`${kids.filter((k) => k.done).length} / ${kids.length}`} />
      </div>
      {total > budget && <p className="rounded-xl bg-rose-500/15 p-3 text-sm text-rose-700 ring-1 ring-rose-400/40 dark:text-rose-200">{t("合計が予算を超えています。")}</p>}
      <div className={CARD}>
        <div className="mb-2 text-sm font-semibold">{t("年齢帯ごとの金額")}</div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {BAND_LABELS.map((label, i) => (
            <label key={label} className={LBL}>{t(label)}
              <input className={IN} type="number" min={0} step={500} value={bands[i] ?? 0}
                onChange={(e) => setBands(bands.map((b, j) => (j === i ? Math.max(0, num(e.target.value, b)) : b)))} />
            </label>
          ))}
        </div>
        <label className={`${LBL} mt-2`}>{t("予算（円）")}
          <input className={IN} type="number" min={0} step={1000} value={budget} onChange={(e) => setBudget(Math.max(0, num(e.target.value, budget)))} />
        </label>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("名前")}<input className={IN} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("例：はなこ")} /></label>
        <label className={LBL}>{t("年齢")}<input className={IN} type="number" min={0} max={22} value={age} onChange={(e) => setAge(Math.min(22, Math.max(0, num(e.target.value, age))))} /></label>
        <button className={BTN} onClick={add}>{t("相手を追加")}</button>
        <CopyBtn text={summary} />
      </div>
      {kids.length === 0 ? <p className={MUTED}>{t("まだ登録がありません。名前と年齢を入れて追加してください。")}</p> : (
        <div className={CARD}>
          <ul className="flex flex-col gap-2 text-sm">
            {kids.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={k.done} onChange={() => setKids(kids.map((x) => (x.id === k.id ? { ...x, done: !x.done } : x)))} className="accent-rose-500" />
                  <span className={k.done ? "line-through opacity-60" : ""}>{k.name || t("名前なし")}</span>
                </label>
                <span className="text-xs text-slate-500 dark:text-slate-400">{k.age}{t("歳")}・{t(BAND_LABELS[bandOf(k.age)])}</span>
                <strong>{yen(amountOf(k))}</strong>
                <label className="flex items-center gap-1 text-xs">{t("個別金額")}
                  <input className={`${IN} w-24`} type="number" min={0} step={500} value={k.custom || ""} placeholder={String(bands[bandOf(k.age)] ?? 0)}
                    onChange={(e) => setKids(kids.map((x) => (x.id === k.id ? { ...x, custom: Math.max(0, num(e.target.value, 0)) } : x)))} />
                </label>
                <button className={BTN2} onClick={() => setKids(kids.filter((x) => x.id !== k.id))}>{t("削除")}</button>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm">
            {t("用意する紙幣")}：{bills.denoms.map((d, i) => (bills.counts[i] > 0 ? `${yen(d)}×${bills.counts[i]}` : null)).filter(Boolean).join(" / ") || t("なし")}
            {bills.rest > 0 && `（${t("端数")} ${yen(bills.rest)}）`}
          </p>
          <p className={MUTED}>{t("渡し済みの合計")} {yen(doneTotal)} / {t("残り")} {yen(total - doneTotal)}</p>
        </div>
      )}
    </div>
  );
}

/* ---------------- 被写界深度計算 ---------------- */
// 許容錯乱円（mm）の目安: フルサイズ0.029 / APS-C0.019 / マイクロフォーサーズ0.015 / 1型0.011
const SENSORS = [
  { label: "フルサイズ", coc: 0.029 },
  { label: "APS-C", coc: 0.019 },
  { label: "マイクロフォーサーズ", coc: 0.015 },
  { label: "1型", coc: 0.011 },
];
interface DofSnap { at: string; focal: number; fnum: number; dist: number; sensor: string; near: number; far: number }
export function DofcalcApp() {
  const [sensor, setSensor] = useLocal<number>("webos.dofcalc.sensor.v1", 0);
  const [focal, setFocal] = useLocal<number>("webos.dofcalc.focal.v1", 50);
  const [fnum, setFnum] = useLocal<number>("webos.dofcalc.fnum.v1", 2.8);
  const [dist, setDist] = useLocal<number>("webos.dofcalc.dist.v1", 3);
  const [snaps, setSnaps] = useLocal<DofSnap[]>("webos.dofcalc.snaps.v1", []);
  const coc = SENSORS[sensor]?.coc ?? 0.029;
  const f = Math.max(1, focal);
  const n = Math.max(0.7, fnum);
  const s = Math.max(0.05, dist) * 1000; // mm
  const hyper = (f * f) / (n * coc) + f; // 過焦点距離 mm
  const near = (s * (hyper - f)) / (hyper + s - 2 * f);
  const far = s < hyper ? (s * (hyper - f)) / (hyper - s) : Infinity;
  const depth = far - near;
  const frontPct = Number.isFinite(depth) && depth > 0 ? Math.round(((s - near) / depth) * 100) : 0;
  const m = (mm: number) => (Number.isFinite(mm) ? `${(mm / 1000).toFixed(2)}m` : "∞");
  const summary = [
    t("被写界深度計算"),
    `${t(SENSORS[sensor]?.label ?? "")} / ${f}mm / F${n} / ${t("撮影距離")} ${dist}m`,
    `${t("ピント範囲")} ${m(near)} 〜 ${m(far)}（${t("深度")} ${m(depth)}）`,
    `${t("過焦点距離")} ${m(hyper)}`,
  ].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="camera" title={t("被写界深度計算")} sub={t("焦点距離・絞り・距離からピント範囲を計算")} acc="violet" />
      <p className={MUTED}>{t("センサーサイズ・焦点距離・絞り・撮影距離を入れると、ピントが合う範囲（近端〜遠端）と過焦点距離が分かります。許容錯乱円はセンサーごとの目安値です。入力と記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("近端")} v={m(near)} />
        <Kpi k={t("遠端")} v={m(far)} />
        <Kpi k={t("被写界深度")} v={m(depth)} />
      </div>
      <p className="rounded-xl bg-violet-500/15 p-3 text-sm text-violet-700 ring-1 ring-violet-400/40 dark:text-violet-200">
        {t("過焦点距離")} <strong>{m(hyper)}</strong>
        {Number.isFinite(depth) && <>（{t("手前")} {frontPct}% / {t("奥")} {100 - frontPct}%）</>}
        {s >= hyper && <> {t("撮影距離が過焦点距離以上のため、遠端は無限遠までピントが合います。")}</>}
      </p>
      <div className="flex flex-wrap gap-2">
        {SENSORS.map((sen, i) => (
          <button key={sen.label} className={i === sensor ? BTN : BTN2} onClick={() => setSensor(i)}>{t(sen.label)}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <label className={LBL}>{t("焦点距離（mm）")}<input className={IN} type="number" min={8} max={1200} value={focal} onChange={(e) => setFocal(Math.max(1, num(e.target.value, focal)))} /></label>
        <label className={LBL}>{t("絞り（F値）")}<input className={IN} type="number" min={0.7} max={64} step={0.1} value={fnum} onChange={(e) => setFnum(Math.max(0.7, num(e.target.value, fnum)))} /></label>
        <label className={LBL}>{t("撮影距離（m）")}<input className={IN} type="number" min={0.1} max={1000} step={0.1} value={dist} onChange={(e) => setDist(Math.max(0.05, num(e.target.value, dist)))} /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        {[24, 35, 50, 85, 135].map((v) => <button key={v} className={BTN2} onClick={() => setFocal(v)}>{v}mm</button>)}
        {[1.4, 2, 2.8, 4, 5.6, 8, 11, 16].map((v) => <button key={v} className={BTN2} onClick={() => setFnum(v)}>F{v}</button>)}
      </div>
      <label className={LBL}>{t("撮影距離をスライダーで調整")}（{dist}m）
        <input type="range" min={0.3} max={30} step={0.1} value={Math.min(30, dist)} onChange={(e) => setDist(parseFloat(e.target.value))} className="w-full accent-violet-500" />
      </label>
      <div className="flex flex-wrap gap-2">
        <CopyBtn text={summary} />
        <button className={BTN} onClick={() => setSnaps([{ at: new Date().toLocaleString("ja-JP"), focal: f, fnum: n, dist, sensor: SENSORS[sensor]?.label ?? "", near: Math.round(near) / 1000, far: Number.isFinite(far) ? Math.round(far) / 1000 : -1 }, ...snaps].slice(0, 30))}>{t("この条件を記録")}</button>
      </div>
      {snaps.length > 0 && (
        <div className={CARD}>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold">{t("記録")}</span>
            <button className={BTN2} onClick={() => setSnaps([])}>{t("記録を全て消す")}</button>
          </div>
          <ul className="flex flex-col gap-1 text-sm">
            {snaps.map((sn, i) => (
              <li key={`${sn.at}-${i}`} className="flex flex-wrap items-center gap-2">
                <span>{t(sn.sensor)} {sn.focal}mm F{sn.fnum} {sn.dist}m → {sn.near.toFixed(2)}m 〜 {sn.far < 0 ? "∞" : `${sn.far.toFixed(2)}m`}</span>
                <button className={BTN2} onClick={() => setSnaps(snaps.filter((_, j) => j !== i))}>{t("削除")}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ---------------- BPMディレイ計算 ---------------- */
// 4分音符 = 1拍。係数は拍数。
const NOTES: { label: string; beats: number; kind: string }[] = [
  { label: "全音符", beats: 4, kind: "" },
  { label: "付点2分音符", beats: 3, kind: "dotted" },
  { label: "2分音符", beats: 2, kind: "" },
  { label: "付点4分音符", beats: 1.5, kind: "dotted" },
  { label: "4分音符", beats: 1, kind: "" },
  { label: "付点8分音符", beats: 0.75, kind: "dotted" },
  { label: "8分音符", beats: 0.5, kind: "" },
  { label: "8分3連符", beats: 1 / 3, kind: "triplet" },
  { label: "付点16分音符", beats: 0.375, kind: "dotted" },
  { label: "16分音符", beats: 0.25, kind: "" },
  { label: "16分3連符", beats: 1 / 6, kind: "triplet" },
  { label: "32分音符", beats: 0.125, kind: "" },
];
interface Fav { id: string; label: string; bpm: number }
export function BpmdelayApp() {
  const [bpm, setBpm] = useLocal<number>("webos.bpmdelay.bpm.v1", 120);
  const [favs, setFavs] = useLocal<Fav[]>("webos.bpmdelay.favs.v1", []);
  const [favLabel, setFavLabel] = useState("");
  const [taps, setTaps] = useState(0);
  const tapTimes = useRef<number[]>([]);
  const beatMs = 60000 / Math.max(1, bpm);
  const rows = NOTES.map((note) => ({ ...note, ms: beatMs * note.beats }));
  const summary = [`BPM ${bpm}`, ...rows.map((r) => `${t(r.label)} ${r.ms.toFixed(1)}ms`)].join("\n");
  const tap = () => {
    const now = performance.now();
    const arr = tapTimes.current.filter((x) => now - x < 3000);
    arr.push(now);
    tapTimes.current = arr.slice(-8);
    setTaps(tapTimes.current.length);
    if (tapTimes.current.length >= 2) {
      const span = tapTimes.current[tapTimes.current.length - 1] - tapTimes.current[0];
      const avg = span / (tapTimes.current.length - 1);
      if (avg > 0) setBpm(Math.min(300, Math.max(20, Math.round((60000 / avg) * 10) / 10)));
    }
  };
  return (
    <div className={ROOT}>
      <Head icon="audio-lines" title={t("BPMディレイ計算")} sub={t("テンポから音符ごとのディレイ時間とLFO周波数を計算")} acc="cyan" />
      <p className={MUTED}>{t("BPMを入れると、付点・3連符を含む音符ごとのディレイ時間（ms）と、LFOに使う場合の周波数（Hz）が分かります。タップテンポでも測れます。入力とお気に入りはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k="BPM" v={String(bpm)} />
        <Kpi k={t("4分音符")} v={`${beatMs.toFixed(1)}ms`} />
        <Kpi k={t("付点8分音符")} v={`${(beatMs * 0.75).toFixed(1)}ms`} />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>BPM<input className={IN} type="number" min={20} max={300} step={0.1} value={bpm} onChange={(e) => setBpm(Math.min(300, Math.max(20, num(e.target.value, bpm))))} /></label>
        <button className={BTN} onClick={tap}>{t("タップテンポ")}{taps > 0 ? `（${taps}）` : ""}</button>
        <button className={BTN2} onClick={() => { tapTimes.current = []; setTaps(0); }}>{t("タップをリセット")}</button>
        <CopyBtn text={summary} />
      </div>
      <label className={LBL}>BPM（{bpm}）
        <input type="range" min={40} max={240} step={1} value={Math.min(240, Math.max(40, bpm))} onChange={(e) => setBpm(parseInt(e.target.value))} className="w-full accent-cyan-500" />
      </label>
      <div className="flex flex-wrap gap-2">
        {[60, 80, 100, 120, 128, 140, 160, 180].map((v) => <button key={v} className={BTN2} onClick={() => setBpm(v)}>{v}</button>)}
      </div>
      <div className={CARD}>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-500 dark:text-slate-400">
              <th className="py-1 pr-2 font-medium">{t("音符")}</th>
              <th className="py-1 pr-2 font-medium">{t("ディレイ時間")}</th>
              <th className="py-1 font-medium">{t("LFO周波数")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className={r.kind ? "font-semibold" : ""}>
                <td className="py-1 pr-2">{t(r.label)}{r.kind === "dotted" ? `（${t("付点")}）` : r.kind === "triplet" ? `（${t("3連")}）` : ""}</td>
                <td className="py-1 pr-2 font-mono">{r.ms >= 1000 ? `${(r.ms / 1000).toFixed(3)}s` : `${r.ms.toFixed(1)}ms`}</td>
                <td className="py-1 font-mono">{(1000 / r.ms).toFixed(3)}Hz</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("お気に入りの名前")}<input className={IN} value={favLabel} onChange={(e) => setFavLabel(e.target.value)} placeholder={t("例：曲名")} /></label>
        <button className={BTN} onClick={() => { setFavs([{ id: uid(), label: favLabel.trim() || `BPM ${bpm}`, bpm }, ...favs].slice(0, 30)); setFavLabel(""); }}>{t("現在のBPMを保存")}</button>
      </div>
      {favs.length > 0 && (
        <div className={CARD}>
          <ul className="flex flex-col gap-1 text-sm">
            {favs.map((fav) => (
              <li key={fav.id} className="flex flex-wrap items-center gap-2">
                <span>{fav.label}</span><strong className="font-mono">BPM {fav.bpm}</strong>
                <button className={BTN2} onClick={() => setBpm(fav.bpm)}>{t("読み込む")}</button>
                <button className={BTN2} onClick={() => setFavs(favs.filter((x) => x.id !== fav.id))}>{t("削除")}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
