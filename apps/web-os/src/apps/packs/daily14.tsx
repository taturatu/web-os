import { useEffect, useMemo, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily14";
import { I18nText } from "../../components/I18nText";

/* ---------- daily14 共通部品（daily13 と同型） ---------- */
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
const nowLocal = () => { const d = new Date(); return `${todayStr()}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const fmtHM = (hours: number) => { const m = ((Math.round(hours * 60) % 1440) + 1440) % 1440; return `${Math.floor(m / 60)}:${pad2(m % 60)}`; };

/* ---------------- 潮汐カレンダー ---------------- */
const SYNODIC = 29.530588853;
const NEW_MOON_EPOCH = Date.UTC(2000, 0, 6, 18, 14) / 86400000;
function moonAge(date: Date): number {
  const days = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12) / 86400000;
  const age = (days - NEW_MOON_EPOCH) % SYNODIC;
  return age < 0 ? age + SYNODIC : age;
}
interface PortDef { id: string; name: string; offsetH: number; range: number }
const PORTS: PortDef[] = [
  { id: "tokyo", name: "東京（晴海）", offsetH: 1.2, range: 1.6 },
  { id: "yokohama", name: "横浜", offsetH: 1.0, range: 1.5 },
  { id: "nagoya", name: "名古屋", offsetH: 2.6, range: 3.4 },
  { id: "osaka", name: "大阪", offsetH: 3.4, range: 2.8 },
  { id: "kobe", name: "神戸", offsetH: 3.2, range: 2.4 },
  { id: "hakata", name: "博多", offsetH: 4.6, range: 2.2 },
  { id: "naha", name: "那覇", offsetH: 2.2, range: 1.8 },
];
function tideType(age: number): string {
  if (age < 2.2 || age >= 28.4 || (age >= 13.6 && age < 17.0)) return "大潮";
  if ((age >= 5.6 && age < 8.2) || (age >= 20.6 && age < 23.2)) return "小潮";
  if ((age >= 8.2 && age < 10.2) || (age >= 23.2 && age < 25.2)) return "長潮";
  if ((age >= 10.2 && age < 11.6) || (age >= 25.2 && age < 26.6)) return "若潮";
  return "中潮";
}
interface TideEvent { time: number; kind: "high" | "low"; height: number }
function tideModel(date: Date, port: PortDef): { age: number; type: string; range: number; high0: number; events: TideEvent[]; heightAt: (h: number) => number } {
  const age = moonAge(date);
  const spring = 0.72 + 0.45 * Math.abs(Math.cos((Math.PI * age) / (SYNODIC / 2)));
  const range = port.range * spring;
  const high0 = (((age * 0.841 + port.offsetH) % 12.42) + 12.42) % 12.42;
  const mean = 1.2;
  const heightAt = (h: number) => mean + (range / 2) * Math.cos((2 * Math.PI * (h - high0)) / 12.42);
  const events: TideEvent[] = [];
  for (let k = -1; k <= 2; k++) {
    const ht = high0 + k * 12.42;
    const lt = high0 + 6.21 + k * 12.42;
    if (ht >= 0 && ht < 24) events.push({ time: ht, kind: "high", height: mean + range / 2 });
    if (lt >= 0 && lt < 24) events.push({ time: lt, kind: "low", height: mean - range / 2 });
  }
  events.sort((a, b) => a.time - b.time);
  return { age, type: tideType(age), range, high0, events, heightAt };
}
export function TidechartApp() {
  const [portId, setPortId] = useLocal("webos.tidechart.port.v1", "tokyo");
  const [favs, setFavs] = useLocal<string[]>("webos.tidechart.favs.v1", []);
  const [selected, setSelected] = useState(todayStr());
  const [viewYm, setViewYm] = useState(() => todayStr().slice(0, 7));
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNowMs(Date.now()), 60000); return () => clearInterval(id); }, []);
  const port = PORTS.find((p) => p.id === portId) ?? PORTS[0];
  const selDate = useMemo(() => { const [y, m, d] = selected.split("-").map(Number); return new Date(y, (m ?? 1) - 1, d ?? 1); }, [selected]);
  const model = useMemo(() => tideModel(selDate, port), [selDate, port]);
  const fmtDate = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const addDays = (base: Date, n: number) => { const d = new Date(base); d.setDate(d.getDate() + n); return d; };
  const summary = useMemo(() => [
    `${t("潮汐カレンダー")}（${port.name}）`,
    `${selected}：${t(model.type)}`,
    ...model.events.map((e) => `${e.kind === "high" ? t("満潮") : t("干潮")} ${fmtHM(e.time)}（${e.height.toFixed(1)}m）`),
    `※ ${t("月齢からの概算です")}`,
  ].join("\n"), [port, selected, model]);
  const path = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 96; i++) {
      const h = i / 4;
      const x = (h / 24) * 320;
      const y = 100 - ((model.heightAt(h) + 0.6) / 3.6) * 100;
      pts.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${Math.max(2, Math.min(108, y)).toFixed(1)}`);
    }
    return pts.join(" ");
  }, [model]);
  const isTodaySel = selected === todayStr();
  const nowDate = new Date(nowMs);
  const nowH = nowDate.getHours() + nowDate.getMinutes() / 60;
  const curHeight = isTodaySel ? model.heightAt(nowH) : null;
  const nextEvent = useMemo(() => {
    if (!isTodaySel) return null;
    const ev = model.events.find((e) => e.time >= nowH);
    if (ev) return { ...ev, ds: selected };
    const tom = tideModel(addDays(selDate, 1), port);
    return tom.events.length > 0 ? { ...tom.events[0], ds: fmtDate(addDays(selDate, 1)) } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTodaySel, model, nowH, selDate, port, selected]);
  const rising = curHeight !== null ? model.heightAt(nowH + 0.25) >= curHeight : false;
  const [vy, vm] = viewYm.split("-").map(Number);
  const firstDow = new Date(vy, vm - 1, 1).getDay();
  const daysInMonth = new Date(vy, vm, 0).getDate();
  const cells: (number | null)[] = [...Array.from({ length: firstDow }, () => null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const springDays = Array.from({ length: daysInMonth }, (_, i) => i + 1).filter((d) => tideType(moonAge(new Date(vy, vm - 1, d))) === "大潮");
  const shiftMonth = (n: number) => { const d = new Date(vy, vm - 1 + n, 1); setViewYm(`${d.getFullYear()}-${pad2(d.getMonth() + 1)}`); };
  const isFav = favs.includes(port.id);
  return (
    <div className={ROOT}>
      <Head icon="waves" title={t("潮汐カレンダー")} sub={t("港ごとの満潮・干潮の時刻目安と潮位グラフ")} acc="sky" />
      <p className="text-xs text-slate-400">{t("港と日付を選ぶと、その日の満潮・干潮の時刻の目安と潮位グラフ、大潮・小潮などの種別を表示します。時刻と潮位は月齢をもとにした概算で、実際の潮汐表とは異なります。お気に入りの港はこの端末に保存されます。")}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("港")}
          <select className={`${IN} w-auto`} value={portId} onChange={(e) => setPortId(e.target.value)}>
            {PORTS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <button className={BTN2} onClick={() => setFavs((f) => (isFav ? f.filter((x) => x !== port.id) : [...f, port.id]))}>{isFav ? <I18nText jp={"お気に入り済み"} /> : <I18nText jp={"お気に入りに追加"} />}</button>
        <label className={LBL}>{t("日付")}<input className={IN} type="date" value={selected} onChange={(e) => { if (e.target.value) { setSelected(e.target.value); setViewYm(e.target.value.slice(0, 7)); } }} /></label>
        <button className={BTN2} onClick={() => { const d = addDays(selDate, -1); setSelected(fmtDate(d)); setViewYm(fmtDate(d).slice(0, 7)); }}>{t("前の日")}</button>
        <button className={BTN2} onClick={() => { const d = addDays(selDate, 1); setSelected(fmtDate(d)); setViewYm(fmtDate(d).slice(0, 7)); }}>{t("次の日")}</button>
        <button className={BTN2} onClick={() => { setSelected(todayStr()); setViewYm(todayStr().slice(0, 7)); }}>{t("今日")}</button>
        <CopyBtn text={summary} label={t("潮汐をテキストでコピー")} />
      </div>
      {favs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-400">{t("お気に入りの港")}：</span>
          {favs.map((id) => { const p = PORTS.find((x) => x.id === id); if (!p) return null; return <button key={id} className={`rounded-full px-2.5 py-1 text-xs ring-1 ${id === portId ? "bg-sky-600 text-white ring-sky-400" : "bg-slate-800 text-slate-300 ring-slate-600"}`} onClick={() => setPortId(id)}>{p.name}</button>; })}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={t("潮の種別")} v={t(model.type)} acc="sky" />
        <Kpi k={t("月齢")} v={model.age.toFixed(1)} acc="sky" />
        <Kpi k={t("潮位差の目安")} v={`${model.range.toFixed(1)}m`} acc="sky" />
        <Kpi k={t("満潮・干潮の回数")} v={`${model.events.length}${t("回")}`} acc="sky" />
      </div>
      {isTodaySel && curHeight !== null && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-slate-800/60 px-3 py-2 text-sm ring-1 ring-slate-700">
          <span className="text-slate-400">{t("現在の潮位")}</span>
          <span className="font-mono font-semibold">{curHeight.toFixed(1)}m {rising ? "↗" : "↘"}</span>
          {nextEvent && (
            <span className="text-slate-300">{t("次の満潮・干潮")}：{nextEvent.ds !== selected ? `${nextEvent.ds.slice(5)} ` : ""}{nextEvent.kind === "high" ? t("満潮") : t("干潮")} {fmtHM(nextEvent.time)}</span>
          )}
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={`${SECT} mb-1`}>{t("潮位グラフ（概算）")}</div>
        <svg viewBox="0 0 320 112" className="w-full" role="img" aria-label={t("潮位グラフ（概算）")}>
          <line x1="0" y1="100" x2="320" y2="100" stroke="#475569" strokeWidth="1" />
          {[0, 6, 12, 18, 24].map((h) => <text key={h} x={(h / 24) * 320} y="111" fontSize="8" fill="#94a3b8" textAnchor="middle">{h}</text>)}
          <path d={path} fill="none" stroke="#38bdf8" strokeWidth="2" />
          {isTodaySel && curHeight !== null && (
            <>
              <line x1={(nowH / 24) * 320} y1="0" x2={(nowH / 24) * 320} y2="100" stroke="#f8fafc" strokeWidth="1" strokeDasharray="3 3" />
              <circle cx={(nowH / 24) * 320} cy={Math.max(2, Math.min(108, 100 - ((curHeight + 0.6) / 3.6) * 100))} r="3.5" fill="#f8fafc" />
            </>
          )}
          {model.events.map((e, i) => <circle key={i} cx={(e.time / 24) * 320} cy={Math.max(2, Math.min(108, 100 - ((e.height + 0.6) / 3.6) * 100))} r="3" fill={e.kind === "high" ? "#38bdf8" : "#f59e0b"} />)}
        </svg>
        <div className="mt-2 flex flex-col gap-1">
          {model.events.map((e, i) => (
            <div key={i} className="flex items-center gap-2 rounded-lg bg-slate-900/60 px-2.5 py-1.5 text-sm ring-1 ring-slate-700">
              <span className={e.kind === "high" ? "text-sky-300" : "text-amber-300"}>{e.kind === "high" ? t("満潮") : t("干潮")}</span>
              <span className="font-mono font-semibold">{fmtHM(e.time)}</span>
              <span className="text-xs text-slate-400">{e.height.toFixed(1)}m</span>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className="mb-2 flex items-center justify-between">
          <button className={BTN2} onClick={() => shiftMonth(-1)}>‹</button>
          <div className={SECT}>{vy}/{pad2(vm)}（●＝{t("大潮")}）</div>
          <button className={BTN2} onClick={() => shiftMonth(1)}>›</button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-slate-500">
          {[t("日"), t("月"), t("火"), t("水"), t("木"), t("金"), t("土")].map((w, i) => <div key={i}>{w}</div>)}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (d === null) return <div key={i} />;
            const date = new Date(vy, vm - 1, d);
            const ds = fmtDate(date);
            const ty = tideType(moonAge(date));
            const isSel = ds === selected;
            const isToday = ds === todayStr();
            return (
              <button key={i} onClick={() => setSelected(ds)} className={`flex flex-col items-center rounded-lg px-0.5 py-1 ring-1 ${isSel ? "bg-sky-600/40 ring-sky-400" : isToday ? "bg-slate-700/60 ring-slate-500" : "ring-transparent hover:bg-slate-700/40"}`}>
                <span className="text-[11px] font-medium">{d}</span>
                <span className={`text-[10px] leading-none ${ty === "大潮" ? "text-sky-300" : "text-slate-400"}`}>{ty === "大潮" ? "●" : ""}{t(ty)}</span>
              </button>
            );
          })}
        </div>
        {springDays.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-400">{t("大潮")}：</span>
            {springDays.map((d) => {
              const ds = fmtDate(new Date(vy, vm - 1, d));
              return (
                <button key={d} onClick={() => setSelected(ds)} className={`rounded-full px-2.5 py-1 text-xs ring-1 ${ds === selected ? "bg-sky-600 text-white ring-sky-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`}>{vm}/{d}</button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- お酒・飲酒記録 ---------------- */
interface DrinkRecord { id: number; at: string; name: string; ml: number; pct: number; grams: number }
interface DrinkPreset { name: string; ml: number; pct: number }
const DRINK_PRESETS: DrinkPreset[] = [
  { name: "ビール 350ml", ml: 350, pct: 5 },
  { name: "ビール 500ml", ml: 500, pct: 5 },
  { name: "チューハイ 350ml", ml: 350, pct: 5 },
  { name: "ハイボール 350ml", ml: 350, pct: 7 },
  { name: "ワイン 125ml", ml: 125, pct: 12 },
  { name: "日本酒 180ml", ml: 180, pct: 15 },
  { name: "焼酎 100ml", ml: 100, pct: 25 },
  { name: "ウイスキー 30ml", ml: 30, pct: 40 },
];
const gramsOf = (ml: number, pct: number) => ml * (pct / 100) * 0.8;
export function AlcohollogApp() {
  const [settings, setSettings] = useLocal("webos.alcohollog.settings.v1", { weightKg: 60, sex: "m" as "m" | "f" });
  const [records, setRecords] = useLocal<DrinkRecord[]>("webos.alcohollog.records.v1", []);
  const [form, setForm] = useState({ at: nowLocal(), name: "ビール 350ml", ml: "350", pct: "5" });
  const [query, setQuery] = useState("");
  const [sortMode, setSortMode] = useState<"new" | "old" | "grams">("new");
  const [showAll, setShowAll] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNowMs(Date.now()), 60000); return () => clearInterval(id); }, []);
  const r = settings.sex === "m" ? 0.68 : 0.55;
  const bac = useMemo(() => {
    if (settings.weightKg <= 0) return 0;
    let sum = 0;
    for (const rec of records) {
      const t0 = new Date(rec.at).getTime();
      if (Number.isNaN(t0)) continue;
      const elapsedH = (nowMs - t0) / 3600000;
      if (elapsedH < 0 || elapsedH > 48) continue;
      sum += Math.max(0, rec.grams / (settings.weightKg * r) - 0.15 * elapsedH);
    }
    return sum;
  }, [records, nowMs, settings.weightKg, r]);
  const level = bac < 0.2 ? t("ほぼ影響なし") : bac < 0.5 ? t("ほろ酔い") : bac < 1.0 ? t("酔い") : bac < 1.5 ? t("強い酔い") : t("危険な状態");
  const soberAt = bac > 0 ? new Date(nowMs + (bac / 0.15) * 3600000) : null;
  const today = todayStr();
  const todayGrams = records.filter((x) => x.at.startsWith(today)).reduce((s, x) => s + x.grams, 0);
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(nowMs - (6 - i) * 86400000); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }), [nowMs]);
  const weekGrams = weekDays.map((ds) => records.filter((x) => x.at.startsWith(ds)).reduce((s, x) => s + x.grams, 0));
  const weekTotal = weekGrams.reduce((s, x) => s + x, 0);
  const restDays = weekGrams.filter((g) => g === 0).length;
  const maxWeek = Math.max(1, ...weekGrams);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = records.filter((x) => !q || x.name.toLowerCase().includes(q));
    return [...list].sort((a, b) => (sortMode === "old" ? a.at.localeCompare(b.at) : sortMode === "grams" ? b.grams - a.grams || b.at.localeCompare(a.at) : b.at.localeCompare(a.at)));
  }, [records, query, sortMode]);
  const visible = showAll ? filtered : filtered.slice(0, 10);
  const filteredGrams = filtered.reduce((s, x) => s + x.grams, 0);
  const byName = useMemo(() => {
    const m = new Map<string, { grams: number; count: number }>();
    for (const rec of records) {
      const cur = m.get(rec.name) ?? { grams: 0, count: 0 };
      cur.grams += rec.grams;
      cur.count += 1;
      m.set(rec.name, cur);
    }
    return [...m.entries()].map(([name, v]) => ({ name, grams: v.grams, count: v.count })).sort((a, b) => b.grams - a.grams);
  }, [records]);
  const summary = useMemo(() => [
    `${t("お酒・飲酒記録")}`,
    `${t("今日の純アルコール量")}：${todayGrams.toFixed(1)}g`,
    `${t("推定血中アルコール濃度")}：${bac.toFixed(2)}‰（${level}）`,
    `${t("直近7日の合計")}：${weekTotal.toFixed(1)}g`,
  ].join("\n"), [todayGrams, bac, level, weekTotal]);
  const addRecord = () => {
    const ml = parseFloat(form.ml); const pct = parseFloat(form.pct);
    if (!form.at || !Number.isFinite(ml) || ml <= 0 || !Number.isFinite(pct) || pct <= 0) return;
    setRecords((p) => [...p, { id: Date.now(), at: form.at, name: form.name.trim() || t("お酒"), ml, pct, grams: gramsOf(ml, pct) }]);
  };
  const loadSample = () => {
    const d = new Date(nowMs - 2 * 3600000);
    const at = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    setRecords((p) => [...p, { id: Date.now(), at, name: "ビール 350ml", ml: 350, pct: 5, grams: gramsOf(350, 5) }]);
  };
  return (
    <div className={ROOT}>
      <Head icon="🍺" title={t("お酒・飲酒記録")} sub={t("飲んだ量から純アルコール量と酔いの目安を試算")} acc="amber" />
      <p className="text-xs text-slate-400">{t("飲んだお酒を記録すると、純アルコール量と、体重から試算した血中アルコール濃度の目安、酔いが抜ける目安の時刻を表示します。数値はあくまで目安です。飲酒した日は絶対に運転しないでください。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi k={t("今日の純アルコール量")} v={`${todayGrams.toFixed(1)}g`} acc="amber" />
        <Kpi k={t("推定血中アルコール濃度")} v={`${bac.toFixed(2)}‰`} acc="amber" />
        <Kpi k={t("酔いの目安")} v={level} acc="amber" />
        <Kpi k={t("酔いが抜ける目安")} v={soberAt ? `${pad2(soberAt.getHours())}:${pad2(soberAt.getMinutes())}` : "—"} acc="amber" />
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("飲んだお酒を追加")}</div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {DRINK_PRESETS.map((p) => (
            <button key={p.name} className={`rounded-full px-2.5 py-1 text-xs ring-1 ${form.name === p.name ? "bg-amber-600 text-white ring-amber-400" : "bg-slate-900 text-slate-300 ring-slate-600"}`} onClick={() => setForm((f) => ({ ...f, name: p.name, ml: String(p.ml), pct: String(p.pct) }))}>{t(p.name)}</button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("飲んだ日時")}<input className={IN} type="datetime-local" value={form.at} onChange={(e) => setForm((f) => ({ ...f, at: e.target.value }))} /></label>
          <label className={LBL}>{t("名前")}<input className={`${IN} w-36`} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></label>
          <label className={LBL}>{t("量（ml）")}<input className={`${IN} w-24`} type="number" min={1} value={form.ml} onChange={(e) => setForm((f) => ({ ...f, ml: e.target.value }))} /></label>
          <label className={LBL}>{t("度数（%）")}<input className={`${IN} w-20`} type="number" min={0} step="0.5" value={form.pct} onChange={(e) => setForm((f) => ({ ...f, pct: e.target.value }))} /></label>
          <button className={BTN} onClick={addRecord}>{t("追加する")}</button>
          <button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>
          <CopyBtn text={summary} label={t("記録をテキストでコピー")} />
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className={LBL}>{t("体重（kg）")}<input className={`${IN} w-24`} type="number" min={1} value={settings.weightKg} onChange={(e) => setSettings((s) => ({ ...s, weightKg: parseFloat(e.target.value) || 0 }))} /></label>
          <label className={LBL}>{t("性別")}
            <select className={`${IN} w-auto`} value={settings.sex} onChange={(e) => setSettings((s) => ({ ...s, sex: e.target.value as "m" | "f" }))}>
              <option value="m">{t("男性")}</option>
              <option value="f">{t("女性")}</option>
            </select>
          </label>
          <span className="text-xs text-slate-400">{t("血中濃度の試算に使います")}</span>
        </div>
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className="mb-2 flex items-center justify-between">
          <div className={SECT}>{t("直近7日の純アルコール量")}</div>
          <span className="text-xs text-slate-400">{t("合計")} {weekTotal.toFixed(1)}g／{t("休肝日")} {restDays}{t("日")}</span>
        </div>
        <div className="flex h-24 items-end gap-2">
          {weekGrams.map((g, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-[10px] text-slate-400">{g > 0 ? g.toFixed(0) : ""}</span>
              <div className={`w-full rounded-t ${i === 6 ? "bg-amber-400" : "bg-amber-700/70"}`} style={{ height: `${Math.max(4, (g / maxWeek) * 64)}px` }} />
              <span className="text-[10px] text-slate-500">{weekDays[i].slice(5)}</span>
            </div>
          ))}
        </div>
      </div>
      {byName.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className={SECT}>{t("お酒")}（{t("合計")}）</div>
          <div className="flex flex-wrap gap-1.5">
            {byName.map((b) => (
              <button key={b.name} className={`rounded-full px-2.5 py-1 text-xs ring-1 ${query === b.name ? "bg-amber-600 text-white ring-amber-400" : "bg-slate-800 text-slate-300 ring-slate-600"}`} onClick={() => setQuery((q) => (q === b.name ? "" : b.name))}>
                {t(b.name)}：{b.count}{t("回")}・{b.grams.toFixed(1)}g
              </button>
            ))}
          </div>
        </div>
      )}
      {records.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className={SECT}>{showAll || query ? t("飲酒の記録") : t("飲酒の記録（直近10件）")}</div>
            <span className="text-xs text-slate-400">{t("合計")} {filteredGrams.toFixed(1)}g</span>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className={LBL}>{t("名前")}<input className={`${IN} w-40`} value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <label className={LBL}>{t("並び替え")}
              <select className={`${IN} w-auto`} value={sortMode} onChange={(e) => setSortMode(e.target.value as "new" | "old" | "grams")}>
                <option value="new">{t("新しい順")}</option>
                <option value="old">{t("古い順")}</option>
                <option value="grams">{t("純アルコール量が多い順")}</option>
              </select>
            </label>
          </div>
          {visible.length > 0 ? visible.map((rec) => (
            <div key={rec.id} className="flex items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-1.5 ring-1 ring-slate-700">
              <span className="flex-1 text-sm">{rec.at.replace("T", " ")}　{t(rec.name)}</span>
              <span className="text-xs text-slate-400">{rec.ml}ml × {rec.pct}%</span>
              <span className="font-mono text-sm">{rec.grams.toFixed(1)}g</span>
              <button className="text-emerald-400" aria-label={t("追加する")} title={t("追加する")} onClick={() => setRecords((p) => [...p, { ...rec, id: Date.now(), at: nowLocal() }])}>＋</button>
              <button className="text-rose-400" aria-label={t("削除")} onClick={() => setRecords((p) => p.filter((x) => x.id !== rec.id))}><LucideGlyph name="x" size={13} /></button>
            </div>
          )) : (
            <p className="text-sm text-slate-400">{t("条件に合う記録がありません")}</p>
          )}
          {filtered.length > 10 && (
            <button className={`${BTN2} self-start`} onClick={() => setShowAll((v) => !v)}>{showAll ? t("直近10件だけ表示") : t("すべて表示")}</button>
          )}
        </div>
      ) : (
        <p className="text-sm text-slate-400">{t("記録がまだありません。飲んだお酒を追加するか、サンプルを読み込んでください。")}</p>
      )}
    </div>
  );
}

/* ---------------- 日の出・日の入り計算 ---------------- */
interface CityDef { id: string; name: string; lat: number; lon: number }
const CITIES: CityDef[] = [
  { id: "sapporo", name: "札幌", lat: 43.06, lon: 141.35 },
  { id: "sendai", name: "仙台", lat: 38.27, lon: 140.87 },
  { id: "tokyo", name: "東京", lat: 35.68, lon: 139.69 },
  { id: "nagoya", name: "名古屋", lat: 35.18, lon: 136.91 },
  { id: "osaka", name: "大阪", lat: 34.69, lon: 135.5 },
  { id: "hiroshima", name: "広島", lat: 34.39, lon: 132.46 },
  { id: "fukuoka", name: "福岡", lat: 33.59, lon: 130.4 },
  { id: "naha", name: "那覇", lat: 26.21, lon: 127.68 },
];
const D2R = Math.PI / 180;
function sunCalc(date: Date, lat: number, lon: number): { sunrise: number; sunset: number; noon: number; civilStart: number; civilEnd: number; decl: number } | null {
  const start = new Date(date.getFullYear(), 0, 0);
  const doy = Math.floor((date.getTime() - start.getTime()) / 86400000);
  const g = ((2 * Math.PI) / 365) * (doy - 1 + 0.5);
  const eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const latR = lat * D2R;
  const haFor = (zenithDeg: number): number | null => {
    const cosHa = Math.cos(zenithDeg * D2R) / (Math.cos(latR) * Math.cos(decl)) - Math.tan(latR) * Math.tan(decl);
    if (cosHa < -1 || cosHa > 1) return null;
    return Math.acos(cosHa) / D2R;
  };
  const ha = haFor(90.833);
  if (ha === null) return null;
  const toJst = (utcMin: number) => utcMin / 60 + 9;
  const sunrise = toJst(720 - 4 * (lon + ha) - eqtime);
  const sunset = toJst(720 - 4 * (lon - ha) - eqtime);
  const noon = toJst(720 - 4 * lon - eqtime);
  const haC = haFor(96);
  const civilStart = haC === null ? sunrise : toJst(720 - 4 * (lon + haC) - eqtime);
  const civilEnd = haC === null ? sunset : toJst(720 - 4 * (lon - haC) - eqtime);
  return { sunrise, sunset, noon, civilStart, civilEnd, decl };
}
function sunElevation(date: Date, lat: number, hourJst: number, decl: number, noon: number): number {
  const latR = lat * D2R;
  const H = (hourJst - noon) * 15 * D2R;
  const sinAlt = Math.sin(latR) * Math.sin(decl) + Math.cos(latR) * Math.cos(decl) * Math.cos(H);
  return Math.asin(Math.max(-1, Math.min(1, sinAlt))) / D2R;
}
export function SuncalcApp() {
  const [place, setPlace] = useLocal("webos.suncalc.place.v1", { cityId: "tokyo", lat: 35.68, lon: 139.69 });
  const [favs, setFavs] = useLocal<string[]>("webos.suncalc.favs.v1", []);
  const [selected, setSelected] = useState(todayStr());
  const [viewYm, setViewYm] = useState(() => todayStr().slice(0, 7));
  const city = CITIES.find((c) => c.id === place.cityId);
  const selDate = useMemo(() => { const [y, m, d] = selected.split("-").map(Number); return new Date(y, (m ?? 1) - 1, d ?? 1); }, [selected]);
  const res = useMemo(() => sunCalc(selDate, place.lat, place.lon), [selDate, place]);
  const fmtDate = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const addDays = (base: Date, n: number) => { const d = new Date(base); d.setDate(d.getDate() + n); return d; };
  const fmtDur = (min: number) => `${Math.floor(min / 60)}${t("時間")}${Math.round(min % 60)}${t("分")}`;
  const prevRes = useMemo(() => sunCalc(addDays(selDate, -1), place.lat, place.lon), [selDate, place]);
  const dayLenDiffMin = res && prevRes ? Math.round(((res.sunset - res.sunrise) - (prevRes.sunset - prevRes.sunrise)) * 60) : null;
  const fmtDiff = (diff: number) => `${diff > 0 ? "+" : ""}${diff}${t("分")}`;
  const summary = useMemo(() => res ? [
    `${t("日の出・日の入り計算")}（${city ? city.name : `${place.lat}, ${place.lon}`}）`,
    `${selected}`,
    `${t("日の出")}：${fmtHM(res.sunrise)}`,
    `${t("日の入り")}：${fmtHM(res.sunset)}`,
    `${t("昼の長さ")}：${fmtDur((res.sunset - res.sunrise) * 60)}`,
    ...(dayLenDiffMin !== null ? [`${t("昼の長さ")}（${t("前の日")}との差）：${fmtDiff(dayLenDiffMin)}`] : []),
  ].join("\n") : "", [res, city, place, selected, dayLenDiffMin]);
  const path = useMemo(() => {
    if (!res) return "";
    const pts: string[] = [];
    for (let i = 0; i <= 48; i++) {
      const h = i / 2;
      const alt = sunElevation(selDate, place.lat, h, res.decl, res.noon);
      const x = (h / 24) * 320;
      const y = 60 - alt;
      pts.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${Math.max(2, Math.min(108, y)).toFixed(1)}`);
    }
    return pts.join(" ");
  }, [res, selDate, place]);
  const [vy, vm] = viewYm.split("-").map(Number);
  const daysInMonth = new Date(vy, vm, 0).getDate();
  const monthRows = useMemo(() => Array.from({ length: daysInMonth }, (_, i) => {
    const d = new Date(vy, vm - 1, i + 1);
    const r = sunCalc(d, place.lat, place.lon);
    return { day: i + 1, ds: fmtDate(d), r };
  }), [vy, vm, daysInMonth, place]);
  const monthStats = useMemo(() => {
    let longest: { day: number; ds: string; len: number } | null = null;
    let shortest: { day: number; ds: string; len: number } | null = null;
    for (const row of monthRows) {
      if (!row.r) continue;
      const len = row.r.sunset - row.r.sunrise;
      if (!longest || len > longest.len) longest = { day: row.day, ds: row.ds, len };
      if (!shortest || len < shortest.len) shortest = { day: row.day, ds: row.ds, len };
    }
    return { longest, shortest };
  }, [monthRows]);
  const mLong = monthStats.longest;
  const mShort = monthStats.shortest;
  const shiftMonth = (n: number) => { const d = new Date(vy, vm - 1 + n, 1); setViewYm(`${d.getFullYear()}-${pad2(d.getMonth() + 1)}`); };
  const isFav = city ? favs.includes(city.id) : false;
  return (
    <div className={ROOT}>
      <Head icon="sunrise" title={t("日の出・日の入り計算")} sub={t("場所と日付から日の出・日の入りと昼の長さを表示")} acc="amber" />
      <p className="text-xs text-slate-400">{t("場所と日付を選ぶと、日の出・日の入りの時刻、太陽が南中する時刻、昼の長さ、薄明の時刻を表示します。時刻は日本時間（JST）で、太陽の位置計算による目安です。よく使う場所はこの端末に保存されます。")}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{t("場所")}
          <select className={`${IN} w-auto`} value={place.cityId} onChange={(e) => { const c = CITIES.find((x) => x.id === e.target.value); if (c) setPlace({ cityId: c.id, lat: c.lat, lon: c.lon }); else setPlace((p) => ({ ...p, cityId: "custom" })); }}>
            {CITIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="custom">{t("緯度・経度を指定")}</option>
          </select>
        </label>
        {city && <button className={BTN2} onClick={() => setFavs((f) => (isFav ? f.filter((x) => x !== city.id) : [...f, city.id]))}>{isFav ? <I18nText jp={"お気に入り済み"} /> : <I18nText jp={"お気に入りに追加"} />}</button>}
        <label className={LBL}>{t("緯度")}<input className={`${IN} w-24`} type="number" step="0.01" value={place.lat} onChange={(e) => setPlace((p) => ({ ...p, cityId: "custom", lat: parseFloat(e.target.value) || 0 }))} /></label>
        <label className={LBL}>{t("経度")}<input className={`${IN} w-24`} type="number" step="0.01" value={place.lon} onChange={(e) => setPlace((p) => ({ ...p, cityId: "custom", lon: parseFloat(e.target.value) || 0 }))} /></label>
        <label className={LBL}>{t("日付")}<input className={IN} type="date" value={selected} onChange={(e) => { if (e.target.value) { setSelected(e.target.value); setViewYm(e.target.value.slice(0, 7)); } }} /></label>
        <button className={BTN2} onClick={() => { const d = addDays(selDate, -1); setSelected(fmtDate(d)); setViewYm(fmtDate(d).slice(0, 7)); }}>{t("前の日")}</button>
        <button className={BTN2} onClick={() => { const d = addDays(selDate, 1); setSelected(fmtDate(d)); setViewYm(fmtDate(d).slice(0, 7)); }}>{t("次の日")}</button>
        <button className={BTN2} onClick={() => { setSelected(todayStr()); setViewYm(todayStr().slice(0, 7)); }}>{t("今日")}</button>
        {res && <CopyBtn text={summary} label={t("結果をテキストでコピー")} />}
      </div>
      {favs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-400">{t("お気に入りの場所")}：</span>
          {favs.map((id) => { const c = CITIES.find((x) => x.id === id); if (!c) return null; return <button key={id} className={`rounded-full px-2.5 py-1 text-xs ring-1 ${id === place.cityId ? "bg-amber-600 text-white ring-amber-400" : "bg-slate-800 text-slate-300 ring-slate-600"}`} onClick={() => setPlace({ cityId: c.id, lat: c.lat, lon: c.lon })}>{c.name}</button>; })}
        </div>
      )}
      {res ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi k={t("日の出")} v={fmtHM(res.sunrise)} acc="amber" />
            <Kpi k={t("日の入り")} v={fmtHM(res.sunset)} acc="amber" />
            <Kpi k={t("太陽の南中")} v={fmtHM(res.noon)} acc="amber" />
            <Kpi k={t("昼の長さ")} v={fmtDur((res.sunset - res.sunrise) * 60)} acc="amber" />
          </div>
          {dayLenDiffMin !== null && (
            <p className="text-xs text-slate-400">{t("昼の長さ")}（{t("前の日")}との差）：<span className={dayLenDiffMin > 0 ? "text-amber-300" : dayLenDiffMin < 0 ? "text-sky-300" : "text-slate-300"}>{fmtDiff(dayLenDiffMin)}</span></p>
          )}
          <p className="text-xs text-slate-400">{t("薄明（市民薄明）")}：{fmtHM(res.civilStart)}〜{fmtHM(res.sunrise)}／{fmtHM(res.sunset)}〜{fmtHM(res.civilEnd)}</p>
          <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
            <div className={`${SECT} mb-1`}>{t("太陽の通り道")}</div>
            <svg viewBox="0 0 320 112" className="w-full" role="img" aria-label={t("太陽の通り道")}>
              <line x1="0" y1="60" x2="320" y2="60" stroke="#475569" strokeWidth="1" />
              {[0, 6, 12, 18, 24].map((h) => <text key={h} x={(h / 24) * 320} y="111" fontSize="8" fill="#94a3b8" textAnchor="middle">{h}</text>)}
              <path d={path} fill="none" stroke="#f59e0b" strokeWidth="2" />
              <circle cx={(res.sunrise / 24) * 320} cy="60" r="3.5" fill="#fbbf24" />
              <circle cx={(res.sunset / 24) * 320} cy="60" r="3.5" fill="#f97316" />
            </svg>
          </div>
        </>
      ) : (
        <p className="text-sm text-slate-400">{t("この日は太陽が沈まない、または昇らない場所・日付です（白夜・極夜）。")}</p>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className="mb-2 flex items-center justify-between">
          <button className={BTN2} onClick={() => shiftMonth(-1)}>‹</button>
          <div className={SECT}>{vy}/{pad2(vm)} {t("の日の出・日の入り")}</div>
          <button className={BTN2} onClick={() => shiftMonth(1)}>›</button>
        </div>
        {mLong && mShort && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            <button className={BTN2} onClick={() => setSelected(mLong.ds)}>{t("昼の長さ")}（{t("最長")}）：{vm}/{mLong.day} {fmtDur(mLong.len * 60)}</button>
            <button className={BTN2} onClick={() => setSelected(mShort.ds)}>{t("昼の長さ")}（{t("最短")}）：{vm}/{mShort.day} {fmtDur(mShort.len * 60)}</button>
          </div>
        )}
        <div className="max-h-64 overflow-y-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead><tr className="text-slate-400"><th className="py-1 pr-2">{t("日")}</th><th className="py-1 pr-2">{t("日の出")}</th><th className="py-1 pr-2">{t("日の入り")}</th><th className="py-1">{t("昼の長さ")}</th></tr></thead>
            <tbody>
              {monthRows.map((row) => (
                <tr key={row.day} onClick={() => setSelected(row.ds)} className={`cursor-pointer border-t border-slate-700/60 ${row.ds === selected ? "bg-amber-600/20 text-amber-200" : "hover:bg-slate-700/40"}`}>
                  <td className="py-1 pr-2">{row.day}</td>
                  <td className="py-1 pr-2">{row.r ? fmtHM(row.r.sunrise) : "—"}</td>
                  <td className="py-1 pr-2">{row.r ? fmtHM(row.r.sunset) : "—"}</td>
                  <td className="py-1">{row.r ? fmtDur((row.r.sunset - row.r.sunrise) * 60) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
