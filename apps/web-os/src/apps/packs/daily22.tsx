import { useEffect, useMemo, useRef, useState } from "react";
import { NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily22";
import { I18nText } from "../../components/I18nText";

/* ---------- daily22 共通部品（daily21 と同型） ---------- */
const ACC: Record<string, { chip: string; grad: string; bar: string }> = {
  sky: { chip: "bg-sky-500/15 text-sky-300 ring-sky-400/40", grad: "from-sky-500/20", bar: "bg-sky-500" },
  emerald: { chip: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/40", grad: "from-emerald-500/20", bar: "bg-emerald-500" },
  amber: { chip: "bg-amber-500/15 text-amber-300 ring-amber-400/40", grad: "from-amber-500/20", bar: "bg-amber-500" },
  violet: { chip: "bg-violet-500/15 text-violet-300 ring-violet-400/40", grad: "from-violet-500/20", bar: "bg-violet-500" },
  rose: { chip: "bg-rose-500/15 text-rose-300 ring-rose-400/40", grad: "from-rose-500/20", bar: "bg-rose-500" },
};
function Head({ icon, title, sub, acc }: { icon: string; title: string; sub: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (
    <div className="flex items-center gap-3">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ring-1 ${a.chip}`}><NamedIcon name={icon} size={20} /></div>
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
const fmtN = (n: number) => n.toLocaleString("ja-JP");
const dayDiff = (from: string, to: string) => Math.round((new Date(`${to}T00:00:00`).getTime() - new Date(`${from}T00:00:00`).getTime()) / 86400000);
const addDays = (dateStr: string, days: number) => { const d = new Date(`${dateStr}T00:00:00`); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };

/* ---------------- 記念日カウンター ---------------- */
interface DayEvent { id: number; name: string; date: string; yearly: boolean }
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** Yearly occurrence in a given year; Feb 29 falls back to Feb 28 in non-leap years. */
function occurrenceInYear(m: number, d: number, y: number): string {
  const dd = m === 2 && d === 29 && !isLeap(y) ? 28 : d;
  return `${y}-${pad2(m)}-${pad2(dd)}`;
}
function nextOccurrence(ev: DayEvent, today: string): string {
  if (!ev.yearly) return ev.date;
  const [, m, d] = ev.date.split("-").map(Number);
  const y = Number(today.slice(0, 4));
  const cand = occurrenceInYear(m, d, y);
  return cand >= today ? cand : occurrenceInYear(m, d, y + 1);
}
/** Next round-number milestone (100, 200, ... days since the start date). */
function nextMilestone(ev: DayEvent, today: string): { days: number; date: string; until: number } | null {
  const since = dayDiff(ev.date, today);
  if (since < 0) return null;
  const days = (Math.floor(since / 100) + 1) * 100;
  const date = addDays(ev.date, days);
  return { days, date, until: dayDiff(today, date) };
}
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
const weekdayOf = (dateStr: string) => WEEKDAYS[new Date(`${dateStr}T00:00:00`).getDay()];
export function DaycounterApp() {
  const [events, setEvents] = useLocal<DayEvent[]>("webos.daycounter.events.v1", []);
  const [form, setForm] = useState({ name: "", date: todayStr(), yearly: true });
  const [query, setQuery] = useState("");
  const [lastDeleted, setLastDeleted] = useState<DayEvent | null>(null);
  const today = todayStr();
  const rows = useMemo(() => events.map((ev) => {
    const next = nextOccurrence(ev, today);
    const years = ev.yearly ? Number(next.slice(0, 4)) - Number(ev.date.slice(0, 4)) : 0;
    return { ev, next, until: dayDiff(today, next), since: dayDiff(ev.date, today), years, milestone: nextMilestone(ev, today) };
  }).sort((a, b) => {
    // Upcoming first (soonest first); past one-off dates go last, most recent first.
    const ap = a.until < 0, bp = b.until < 0;
    if (ap !== bp) return ap ? 1 : -1;
    return ap ? b.until - a.until : a.until - b.until;
  }), [events, today]);
  const visible = query.trim() ? rows.filter((r) => r.ev.name.includes(query.trim())) : rows;
  const nearest = rows.find((r) => r.until >= 0);
  const thisMonth = rows.filter((r) => r.next.slice(0, 7) === today.slice(0, 7)).length;
  const add = () => {
    if (!form.name.trim() || !form.date) return;
    setEvents((p) => [...p, { id: Date.now(), name: form.name.trim(), date: form.date, yearly: form.yearly }]);
    setForm({ name: "", date: todayStr(), yearly: true });
  };
  const loadSample = () => {
    setEvents([
      { id: Date.now(), name: t("誕生日"), date: `${Number(today.slice(0, 4)) - 20}-04-19`, yearly: true },
      { id: Date.now() + 1, name: t("旅行の出発日"), date: addDays(today, 30), yearly: false },
    ]);
  };
  const summary = [t("記念日カウンター"), ...rows.map((r) => `・${r.ev.name}：${r.next}${r.until === 0 ? `（${t("今日！")}）` : `（${t("あと")} ${fmtN(r.until)} ${t("日")}）`} / ${t("開始から")} ${fmtN(r.since)} ${t("日")}`)].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="calendar-heart" title={t("記念日カウンター")} sub={t("記念日までの日数と経過日数を数える")} acc="rose" />
      <p className="text-xs text-slate-400">{t("誕生日や記念日、予定日を登録すると、次の記念日まであと何日かと、始めてから何日経ったかが分かります。毎年繰り返す記念日にも対応します。記録はこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("登録数")} v={fmtN(events.length)} acc="rose" />
        <Kpi k={t("一番近い記念日")} v={nearest ? `${nearest.ev.name}（${nearest.until === 0 ? t("今日！") : `${t("あと")} ${fmtN(nearest.until)}${t("日")}`}）` : "—"} acc="amber" />
        <Kpi k={t("今月の記念日")} v={`${fmtN(thisMonth)} ${t("件")}`} acc="sky" />
      </div>
      {events.length === 0 && <button className={BTN2} onClick={loadSample}>{t("サンプルを読み込む")}</button>}
      {events.length > 0 && <input className={IN} placeholder={t("名前で絞り込む")} value={query} onChange={(e) => setQuery(e.target.value)} />}
      {lastDeleted && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
          <span>{lastDeleted.name} {t("を削除しました")}</span>
          <button className={BTN2} onClick={() => { setEvents((p) => [...p, lastDeleted]); setLastDeleted(null); }}>{t("元に戻す")}</button>
        </div>
      )}
      {visible.length === 0 && events.length > 0 && <p className="text-xs text-slate-400">{t("絞り込みに一致する記念日がありません。")}</p>}
      <div className="space-y-2">
        {visible.map((r) => (
          <div key={r.ev.id} className="flex items-center justify-between gap-2 rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-600">
            <div className="min-w-0">
              <div className="truncate font-semibold">{r.ev.name}</div>
              <div className="text-xs text-slate-400">{r.ev.date}{r.ev.yearly ? ` ・ ${t("毎年")}` : ""} ・ {t("次は")} {r.next}（{weekdayOf(r.next)}）{r.years > 0 ? ` ・ ${fmtN(r.years)}${t("年目")}` : ""} ・ {t("開始から")} {fmtN(r.since)} {t("日")}{r.milestone ? ` ・ ${fmtN(r.milestone.days)}${t("日目")}（${r.milestone.date}）${t("まであと")} ${fmtN(r.milestone.until)}${t("日")}` : ""}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="font-mono text-lg font-semibold">{r.until === 0 ? t("今日！") : r.until > 0 ? `${t("あと")} ${fmtN(r.until)}${t("日")}` : `${fmtN(-r.until)}${t("日前")}`}</div>
              <button className={BTN2} onClick={() => { setLastDeleted(r.ev); setEvents((p) => p.filter((x) => x.id !== r.ev.id)); }}>{t("削除")}</button>
            </div>
          </div>
        ))}
      </div>
      <div>
        <div className={LBL}>{t("記念日を追加")}</div>
        <div className="flex flex-wrap items-center gap-2">
          <input className={IN} placeholder={t("名前（例：誕生日）")} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          <input className={IN} type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
          <label className="flex items-center gap-1 text-xs text-slate-300"><input type="checkbox" checked={form.yearly} onChange={(e) => setForm((f) => ({ ...f, yearly: e.target.checked }))} />{t("毎年繰り返す")}</label>
          <button className={BTN} onClick={add}>{t("追加")}</button>
        </div>
      </div>
      <CopyBtn text={summary} label={t("サマリーをコピー")} />
    </div>
  );
}

/* ---------------- 睡眠サイクル計算 ---------------- */
function timeToMin(s: string): number { const [h, m] = s.split(":").map(Number); return (h || 0) * 60 + (m || 0); }
function minToTime(min: number): string { const v = ((min % 1440) + 1440) % 1440; return `${pad2(Math.floor(v / 60))}:${pad2(v % 60)}`; }
interface SleepPlan { id: number; date: string; label: string }
export function SleepcalcApp() {
  const [mode, setMode] = useLocal<"wake" | "sleep">("webos.sleepcalc.mode.v1", "wake");
  const [time, setTime] = useLocal<string>("webos.sleepcalc.time.v1", "07:00");
  const [latency, setLatency] = useLocal<number>("webos.sleepcalc.latency.v1", 15);
  const [cycleMin, setCycleMin] = useLocal<number>("webos.sleepcalc.cycle.v1", 90);
  const [plans, setPlans] = useLocal<SleepPlan[]>("webos.sleepcalc.plans.v1", []);
  const base = timeToMin(time || "07:00");
  const results = useMemo(() => [6, 5, 4, 3].map((cycles) => {
    const sleepMin = cycles * cycleMin;
    const at = mode === "wake" ? base - latency - sleepMin : base + latency + sleepMin;
    return { cycles, sleepMin, at: minToTime(at) };
  }), [base, latency, mode, cycleMin]);
  const useNow = () => { const d = new Date(); setMode("sleep"); setTime(`${pad2(d.getHours())}:${pad2(d.getMinutes())}`); };
  const savePlan = (r: { cycles: number; at: string }) => {
    const label = mode === "wake" ? `${r.at} ${t("に寝る")} → ${time} ${t("に起きる")}（${r.cycles} ${t("サイクル")}）` : `${time} ${t("に寝る")} → ${r.at} ${t("に起きる")}（${r.cycles} ${t("サイクル")}）`;
    setPlans((p) => [{ id: Date.now(), date: todayStr(), label }, ...p].slice(0, 20));
  };
  const summary = [t("睡眠サイクル計算"), mode === "wake" ? `${t("起きたい時刻")}：${time}` : `${t("寝る時刻")}：${time}`, `${t("寝つくまでの時間")}：${fmtN(latency)}${t("分")}`, ...results.map((r) => `・${r.cycles} ${t("サイクル")}（${Math.floor(r.sleepMin / 60)}${t("時間")}${r.sleepMin % 60 ? ` ${r.sleepMin % 60}${t("分")}` : ""}）：${r.at}`)].join("\n");
  return (
    <div className={ROOT}>
      <Head icon="moon" title={t("睡眠サイクル計算")} sub={t("90分の睡眠サイクルから寝る・起きる時刻を逆算")} acc="violet" />
      <p className="text-xs text-slate-400">{t("睡眠は約90分周期と言われます。起きたい時刻から逆算した就寝時刻、または寝る時刻から計算した起床時刻を表示します。すっきり起きやすい目安として使ってください。")}</p>
      <div className="flex flex-wrap gap-2">
        <button className={mode === "wake" ? BTN : BTN2} onClick={() => setMode("wake")}>{t("起きたい時刻から計算")}</button>
        <button className={mode === "sleep" ? BTN : BTN2} onClick={() => setMode("sleep")}>{t("寝る時刻から計算")}</button>
        <button className={BTN2} onClick={useNow}>{t("今すぐ寝る場合で計算")}</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <div>
          <div className={LBL}>{mode === "wake" ? t("起きたい時刻") : t("寝る時刻")}</div>
          <input className={IN} type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
        <div>
          <div className={LBL}>{t("寝つくまでの時間（分）")}</div>
          <input className={IN} type="number" min={0} max={120} step={5} value={latency} onChange={(e) => setLatency(Math.max(0, Math.min(120, parseInt(e.target.value) || 0)))} />
        </div>
        <div>
          <div className={LBL}>{t("1サイクルの長さ（分）")}</div>
          <div className="flex gap-1">
            {[80, 90, 100].map((v) => <button key={v} className={cycleMin === v ? BTN : BTN2} onClick={() => setCycleMin(v)}>{v}</button>)}
          </div>
        </div>
      </div>
      <div className="space-y-2">
        {results.map((r) => (
          <div key={r.cycles} className={`flex items-center justify-between rounded-2xl p-3 ring-1 ${r.cycles === 5 || r.cycles === 6 ? "bg-violet-500/15 ring-violet-400/40" : "bg-slate-800/60 ring-slate-600"}`}>
            <div>
              <div className="font-semibold">{r.cycles} {t("サイクル")}{(r.cycles === 5 || r.cycles === 6) ? ` ・ ${t("おすすめ")}` : ""}</div>
              <div className="text-xs text-slate-400">{t("睡眠時間")}：{Math.floor(r.sleepMin / 60)}{t("時間")}{r.sleepMin % 60 ? ` ${r.sleepMin % 60}${t("分")}` : ""} ・ {t("布団の中の時間")}：{Math.floor((r.sleepMin + latency) / 60)}{t("時間")}{(r.sleepMin + latency) % 60 ? ` ${(r.sleepMin + latency) % 60}${t("分")}` : ""}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="font-mono text-2xl font-semibold">{r.at}</div>
              <button className={BTN2} onClick={() => savePlan(r)}>{t("この予定を記録")}</button>
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-400">{mode === "wake" ? t("この時刻に布団に入ると、サイクルの切れ目で起きやすくなります。") : t("この時刻に起きると、サイクルの切れ目で起きやすくなります。")}</p>
      {plans.length > 0 && (
        <div>
          <div className={LBL}>{t("記録した予定")}</div>
          <div className="space-y-1 text-xs">
            {plans.slice(0, 8).map((pl) => (
              <div key={pl.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-800/50 px-2 py-1 ring-1 ring-slate-700">
                <span><span className="text-slate-400">{pl.date}</span> ・ {pl.label}</span>
                <button className={BTN2} onClick={() => setPlans((p) => p.filter((x) => x.id !== pl.id))}>{t("削除")}</button>
              </div>
            ))}
          </div>
        </div>
      )}
      <CopyBtn text={summary} label={t("結果をコピー")} />
    </div>
  );
}

/* ---------------- ルーレット決定 ---------------- */
const WHEEL_COLORS = ["#38bdf8", "#34d399", "#fbbf24", "#a78bfa", "#fb7185", "#22d3ee", "#a3e635", "#f472b6"];
interface WheelHistory { id: number; date: string; result: string }
export function DecisionwheelApp() {
  const [entries, setEntries] = useLocal<string[]>("webos.decisionwheel.entries.v1", ["ラーメン", "カレー", "寿司", "パスタ"]);
  const [input, setInput] = useState("");
  const [history, setHistory] = useLocal<WheelHistory[]>("webos.decisionwheel.history.v1", []);
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState("");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  useEffect(() => () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); }, []);
  useEffect(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext("2d"); if (!ctx) return;
    const size = cv.width; const c = size / 2; const r = c - 6;
    ctx.clearRect(0, 0, size, size);
    const list = entries.length ? entries : ["—"];
    const step = (Math.PI * 2) / list.length;
    list.forEach((label, i) => {
      const start = angle + i * step;
      ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, r, start, start + step); ctx.closePath();
      ctx.fillStyle = WHEEL_COLORS[i % WHEEL_COLORS.length]; ctx.fill();
      ctx.strokeStyle = "rgba(15,23,42,.6)"; ctx.stroke();
      ctx.save(); ctx.translate(c, c); ctx.rotate(start + step / 2); ctx.textAlign = "right"; ctx.fillStyle = "#0f172a";
      ctx.font = "bold 13px sans-serif"; ctx.fillText(label.slice(0, 10), r - 8, 4); ctx.restore();
    });
    ctx.beginPath(); ctx.arc(c, c, 22, 0, Math.PI * 2); ctx.fillStyle = "#e2e8f0"; ctx.fill();
  }, [entries, angle]);
  const spin = () => {
    if (spinning || entries.length < 2) return;
    setSpinning(true); setResult("");
    const startAngle = angle;
    const target = startAngle + Math.PI * 2 * (5 + Math.random() * 3) + Math.random() * Math.PI * 2;
    const started = performance.now(); const dur = 3200;
    const tick = (now: number) => {
      const p = Math.min(1, (now - started) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      const cur = startAngle + (target - startAngle) * eased;
      setAngle(cur);
      if (p < 1) { rafRef.current = requestAnimationFrame(tick); return; }
      const step = (Math.PI * 2) / entries.length;
      const pointer = ((-Math.PI / 2 - cur) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const picked = entries[Math.floor(pointer / step) % entries.length];
      setResult(picked); setSpinning(false);
      setHistory((prev) => [{ id: Date.now(), date: todayStr(), result: picked }, ...prev].slice(0, 20));
    };
    rafRef.current = requestAnimationFrame(tick);
  };
  const addEntry = () => { const v = input.trim(); if (!v) return; setEntries((p) => [...p, v]); setInput(""); };
  const shuffle = () => setEntries((p) => { const a = [...p]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; });
  const removeWinner = () => { setEntries((p) => { const i = p.indexOf(result); return i < 0 ? p : p.filter((_, ix) => ix !== i); }); setResult(""); };
  const stats = useMemo(() => { const m = new Map<string, number>(); history.forEach((h) => m.set(h.result, (m.get(h.result) ?? 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1]); }, [history]);
  const PRESETS: { label: string; items: string[] }[] = [
    { label: t("昼ごはん"), items: [t("ラーメン"), t("カレー"), t("寿司"), t("パスタ"), t("そば"), t("定食")] },
    { label: t("はい・いいえ"), items: [t("はい"), t("いいえ")] },
    { label: t("数字1〜6"), items: ["1", "2", "3", "4", "5", "6"] },
  ];
  const summary = [t("ルーレット決定"), `${t("候補")}：${entries.join("、")}`, result ? `${t("結果")}：${result}` : ""].filter(Boolean).join("\n");
  return (
    <div className={ROOT}>
      <Head icon="dices" title={t("ルーレット決定")} sub={t("迷ったときはルーレットに決めてもらう")} acc="amber" />
      <p className="text-xs text-slate-400">{t("候補を登録して回すと、ルーレットが1つを選んで履歴に残します。当たった候補を外して回し直すこともできます。記録はこの端末に保存されます。")}</p>
      <div className="flex flex-col items-center gap-2">
        <div className="text-rose-400">▼</div>
        <canvas ref={canvasRef} width={260} height={260} className="max-w-full" />
        <button className={BTN} onClick={spin} disabled={spinning || entries.length < 2}>{spinning ? t("回転中…") : t("回す")}</button>
        {result && <div className="text-lg font-semibold">{t("結果")}：{result}</div>}
        {result && <button className={BTN2} onClick={removeWinner}>{t("この候補を外す")}</button>}
        {entries.length < 2 && <p className="text-xs text-slate-400">{t("候補を2つ以上登録すると回せます。")}</p>}
      </div>
      <div>
        <div className={LBL}>{t("候補")}</div>
        <div className="flex flex-wrap gap-2">
          {entries.map((e, i) => (
            <span key={`${e}-${i}`} className="flex items-center gap-1 rounded-full bg-slate-800/70 px-3 py-1 text-xs ring-1 ring-slate-600">{e}<button onClick={() => setEntries((p) => p.filter((_, ix) => ix !== i))}>×</button></span>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <input className={IN} placeholder={t("候補を追加")} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addEntry(); }} />
          <button className={BTN2} onClick={addEntry}>{t("追加")}</button>
          <button className={BTN2} onClick={shuffle}>{t("シャッフル")}</button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">{t("プリセット")}：</span>
          {PRESETS.map((pr) => <button key={pr.label} className={BTN2} onClick={() => { setEntries(pr.items); setResult(""); }}>{pr.label}</button>)}
        </div>
      </div>
      {history.length > 0 && (
        <div>
          <div className={LBL}>{t("最近の結果")}</div>
          <div className="space-y-1 text-xs">
            {history.slice(0, 8).map((h) => <div key={h.id} className="flex justify-between rounded-lg bg-slate-800/50 px-2 py-1 ring-1 ring-slate-700"><span className="text-slate-400">{h.date}</span><span className="font-semibold">{h.result}</span></div>)}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400">{t("当選回数")}：{stats.map(([k, v]) => `${k} ${fmtN(v)}${t("回")}`).join(" ・ ")}</span>
            <button className={BTN2} onClick={() => setHistory([])}>{t("履歴を消す")}</button>
          </div>
        </div>
      )}
      <CopyBtn text={summary} label={t("サマリーをコピー")} />
    </div>
  );
}
