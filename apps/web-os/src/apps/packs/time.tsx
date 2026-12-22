import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { AppHeader, BTN, BTN2, H, IN, LBL, ROOT, SEL, Switch, Tabs, beep, useLocal } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

import { t as tr } from "../../lib/i18n";
import "../i18n/pack-time";
import { I18nText } from "../../components/I18nText";

/* ---------- B04 共通部品 ---------- */
export function localKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3">
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-0.5 text-lg font-bold leading-tight">{value}</div>
      {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
    </div>
  );
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3">
      <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">{title}</div>
      {children}
    </div>
  );
}
async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch { return false; }
}
/** 日本の祝日の日付集合（規則ベース：固定日・ハッピーマンデー・春分秋分・振替・国民の休日） */
export function jpHolidaySet(year: number): Set<string> {
  const set = new Set<string>();
  const key = (m: number, d: number) => `${year}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const nthMonday = (m: number, n: number) => { const first = new Date(year, m, 1).getDay(); return ((8 - first) % 7) + 1 + (n - 1) * 7; };
  const equinox = (spring: boolean) => { const t = year - 1980; return Math.floor((spring ? 20.8431 : 23.2488) + 0.242194 * t) - Math.floor(t / 4); };
  const add = (m: number, d: number) => set.add(key(m, d));
  add(0, 1); add(0, nthMonday(0, 2)); add(1, 11); add(1, 23); add(2, equinox(true)); add(3, 29);
  add(4, 3); add(4, 4); add(4, 5); add(6, nthMonday(6, 3)); add(7, 11); add(8, nthMonday(8, 3));
  add(8, equinox(false)); add(9, nthMonday(9, 2)); add(10, 3); add(10, 23);
  for (const k of [...set].sort()) {
    const [yy, mm, dd] = k.split("-").map(Number);
    const date = new Date(yy, mm - 1, dd);
    if (date.getDay() !== 0) continue;
    const next = new Date(date);
    do { next.setDate(next.getDate() + 1); } while (set.has(localKey(next)));
    set.add(localKey(next));
  }
  for (let m = 0; m < 12; m++) {
    const days = new Date(year, m + 1, 0).getDate();
    for (let d = 2; d < days; d++) {
      const k = key(m, d);
      if (set.has(k)) continue;
      const dow = new Date(year, m, d).getDay();
      if (dow === 0 || dow === 6) continue;
      if (set.has(key(m, d - 1)) && set.has(key(m, d + 1))) set.add(k);
    }
  }
  return set;
}
export function isBizDay(d: Date, hol: Set<string>): boolean {
  const wd = d.getDay();
  return wd !== 0 && wd !== 6 && !hol.has(localKey(d));
}

/* ---------------- 世界時計 ---------------- */
const ZONES = [
  { name: "東京", tz: "Asia/Tokyo" }, { name: "ソウル", tz: "Asia/Seoul" }, { name: "上海", tz: "Asia/Shanghai" },
  { name: "シンガポール", tz: "Asia/Singapore" }, { name: "ドバイ", tz: "Asia/Dubai" }, { name: "ロンドン", tz: "Europe/London" },
  { name: "パリ", tz: "Europe/Paris" }, { name: "ニューヨーク", tz: "America/New_York" }, { name: "ロサンゼルス", tz: "America/Los_Angeles" },
  { name: "ハワイ", tz: "Pacific/Honolulu" }, { name: "シドニー", tz: "Australia/Sydney" }, { name: "UTC", tz: "UTC" },
];
const WC_PRESETS = [
  { name: "東京", tz: "Asia/Tokyo" }, { name: "ソウル", tz: "Asia/Seoul" }, { name: "台北", tz: "Asia/Taipei" },
  { name: "香港", tz: "Asia/Hong_Kong" }, { name: "上海", tz: "Asia/Shanghai" }, { name: "シンガポール", tz: "Asia/Singapore" },
  { name: "バンコク", tz: "Asia/Bangkok" }, { name: "ジャカルタ", tz: "Asia/Jakarta" }, { name: "ムンバイ", tz: "Asia/Kolkata" },
  { name: "ドバイ", tz: "Asia/Dubai" }, { name: "モスクワ", tz: "Europe/Moscow" }, { name: "ロンドン", tz: "Europe/London" },
  { name: "パリ", tz: "Europe/Paris" }, { name: "ベルリン", tz: "Europe/Berlin" }, { name: "ローマ", tz: "Europe/Rome" },
  { name: "トロント", tz: "America/Toronto" }, { name: "ニューヨーク", tz: "America/New_York" }, { name: "シカゴ", tz: "America/Chicago" },
  { name: "デンバー", tz: "America/Denver" }, { name: "ロサンゼルス", tz: "America/Los_Angeles" }, { name: "サンフランシスコ", tz: "America/Los_Angeles" },
  { name: "バンクーバー", tz: "America/Vancouver" }, { name: "ハワイ", tz: "Pacific/Honolulu" }, { name: "グアム", tz: "Pacific/Guam" },
  { name: "シドニー", tz: "Australia/Sydney" }, { name: "オークランド", tz: "Pacific/Auckland" }, { name: "UTC", tz: "UTC" },
];
const WC_DEFAULT = ["Asia/Tokyo", "Asia/Seoul", "Asia/Shanghai", "Asia/Singapore", "Asia/Dubai", "Europe/London", "Europe/Paris", "America/New_York", "America/Los_Angeles", "Pacific/Honolulu", "Australia/Sydney", "UTC"];
function offsetOf(tz: string, at: number): number {
  // UTC からのオフセット（分）：そのゾーンの壁時計と UTC の差
  const asUTC = Date.parse(new Date(at).toLocaleString("en-US", { timeZone: "UTC" }));
  const asZone = Date.parse(new Date(at).toLocaleString("en-US", { timeZone: tz }));
  return Math.round((asZone - asUTC) / 60000);
}
export function WorldClockApp() {
  const [now, setNow] = useState(Date.now());
  const [zones, setZones] = useLocal<string[]>("webos.worldclock.zones.v1", WC_DEFAULT);
  const [labels, setLabels] = useLocal<Record<string, string>>("webos.worldclock.labels", {});
  const [opts, setOpts] = useLocal("webos.worldclock.opts", { hour12: false, seconds: true, sortOffset: false });
  const [addTz, setAddTz] = useState("");
  const [filter, setFilter] = useState("");
  const [scrub, setScrub] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const nameOf = (tz: string) => labels[tz] ?? WC_PRESETS.find((p) => p.tz === tz)?.name ?? tz;
  const base = scrub === null ? now : (() => { const d = new Date(); d.setHours(scrub, 0, 0, 0); return d.getTime(); })();
  const tokyoOff = offsetOf("Asia/Tokyo", base);
  const tokyoDate = new Date(base).toLocaleDateString("en-CA", { timeZone: "Asia/Tokyo" });
  const clockCard = (name: string, tz: string, key: string, actions?: React.ReactNode) => {
    const d = new Date(base);
    const hour = parseInt(d.toLocaleString("en-US", { timeZone: tz, hour: "numeric", hour12: false })) % 24;
    const isDay = hour >= 6 && hour < 18;
    const diffH = (offsetOf(tz, base) - tokyoOff) / 60;
    const localDate = d.toLocaleDateString("en-CA", { timeZone: tz });
    const dayShift = localDate === tokyoDate ? "" : localDate > tokyoDate ? tr("明日") : tr("昨日");
    return (
      <div key={key} className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3">
        <div className="flex items-start justify-between gap-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">{isDay ? <LucideGlyph name="sun" size={13} /> : <LucideGlyph name="moon" size={13} />} {tr(name)}</div>
          {actions}
        </div>
        <div className="font-mono text-xl">{d.toLocaleTimeString("ja-JP", { timeZone: tz, hour12: opts.hour12, hour: "2-digit", minute: "2-digit", ...(opts.seconds ? { second: "2-digit" as const } : {}) })}</div>
        <div className="text-xs text-slate-500">
          {d.toLocaleDateString("ja-JP", { timeZone: tz, month: "short", day: "numeric", weekday: "short" })}
          {dayShift && <span className="ml-1 text-amber-300">（{dayShift}）</span>}
          <span className="ml-1">{diffH === 0 ? tr("時差なし") : tr("時差 {diff} 時間", { "diff": diffH > 0 ? `+${diffH}` : String(diffH) })}</span>
        </div>
        <button className="mt-1 text-[11px] text-sky-300" onClick={async () => setMsg(await copyText(`${name} ${d.toLocaleTimeString("ja-JP", { timeZone: tz, hour12: false })}`) ? tr("コピーしました") : tr("コピーに失敗しました"))}>{tr("時刻をコピー")}</button>
      </div>
    );
  };
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= zones.length) return;
    const next = [...zones];
    [next[i], next[j]] = [next[j], next[i]];
    setZones(next);
  };
  const shownZones = opts.sortOffset ? [...zones].sort((a, b) => offsetOf(a, base) - offsetOf(b, base)) : zones;
  const copyAll = async () => {
    const line = (name: string, tz: string) => `${name} ${new Date(base).toLocaleTimeString("ja-JP", { timeZone: tz, hour12: false })}`;
    const lines = [line("久留米", "Asia/Tokyo"), ...shownZones.map((tz) => line(nameOf(tz), tz))];
    setMsg(await copyText(lines.join("\n")) ? tr("コピーしました") : tr("コピーに失敗しました"));
  };
  const addable = WC_PRESETS.filter((p) => !zones.includes(p.tz) && (filter === "" || p.name.includes(filter) || tr(p.name).toLowerCase().includes(filter.toLowerCase())));
  return (
    <div className={ROOT}>
      <AppHeader title={tr("世界時計")} />
      <Section title={tr("時刻スライダー（東京の時刻で全都市を確認）")}>
        <div className="flex items-center gap-2">
          <input type="range" min={0} max={23} value={scrub ?? new Date().getHours()} className="flex-1" onChange={(e) => setScrub(parseInt(e.target.value))} />
          <span className="font-mono text-sm">{scrub === null ? tr("現在") : `${scrub}:00`}</span>
          {scrub !== null && <button className={BTN2} onClick={() => setScrub(null)}>{tr("現在に戻す")}</button>}
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400">
          <label className="flex items-center gap-1"><Switch checked={opts.hour12} onChange={(v) => setOpts((p) => ({ ...p, hour12: v }))} label={tr("12時間表示")} />{tr("12時間表示")}</label>
          <label className="flex items-center gap-1"><Switch checked={opts.seconds} onChange={(v) => setOpts((p) => ({ ...p, seconds: v }))} label={tr("秒を表示")} />{tr("秒を表示")}</label>
          <label className="flex items-center gap-1"><Switch checked={opts.sortOffset} onChange={(v) => setOpts((p) => ({ ...p, sortOffset: v }))} label={tr("時差順に並べる")} />{tr("時差順に並べる")}</label>
          <button className={BTN2} onClick={copyAll}>{tr("全都市の時刻をコピー")}</button>
          {msg && <span className="text-emerald-300">{msg}</span>}
        </div>
      </Section>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {clockCard("🏠 久留米（ホーム）", "Asia/Tokyo", "kurume")}
        {shownZones.map((tz, i) => clockCard(nameOf(tz), tz, tz + i, (
          <span className="flex gap-0.5">
            <button className="rounded bg-white/10 px-1 text-[10px] hover:bg-white/20" onClick={() => move(zones.indexOf(tz), -1)} title={tr("前へ")}><LucideGlyph name="chevron-up" size={14} /></button>
            <button className="rounded bg-white/10 px-1 text-[10px] hover:bg-white/20" onClick={() => move(zones.indexOf(tz), 1)} title={tr("後ろへ")}><LucideGlyph name="chevron-down" size={14} /></button>
            <button className="rounded bg-white/10 px-1 text-[10px] hover:bg-white/20" onClick={() => { const v = window.prompt(tr("表示名を入力"), nameOf(tz)); if (v && v.trim()) setLabels((p) => ({ ...p, [tz]: v.trim() })); }} title={tr("名前を変更")}><LucideGlyph name="pencil" size={13} /></button>
            <button className="rounded bg-white/10 px-1 text-[10px] hover:bg-red-500/40" onClick={() => setZones(zones.filter((z) => z !== tz))} title={tr("削除")}><LucideGlyph name="x" size={13} /></button>
          </span>
        )))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${IN} w-36`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={tr("都市を検索")} />
        <select className={SEL} value={addTz} onChange={(e) => setAddTz(e.target.value)}>
          <option value="">{tr("都市を追加…")}</option>
          {addable.map((p) => <option key={p.tz + p.name} value={p.tz}>{tr(p.name)}</option>)}
        </select>
        <button className={BTN} disabled={!addTz} onClick={() => { if (addTz) { setZones([...zones, addTz]); setAddTz(""); } }}>{tr("追加")}</button>
      </div>
      <p className="text-[11px] text-slate-500">{tr("久留米はホームとして常に先頭に固定です（削除できません）。")}</p>
    </div>
  );
}

/* ---------------- カウントダウン ---------------- */
interface CdEvent { id: number; title: string; date: string; color?: string; yearly?: boolean; start?: string }
const CD_COLORS = ["#38bdf8", "#34d399", "#fbbf24", "#fb7185", "#a78bfa", "#f472b6"];
export function CountdownApp() {
  const [title, setTitle] = useLocal("webos.countdown.title", tr("久留米大学附設中 入試"));
  const [date, setDate] = useLocal("webos.countdown.date", "2027-01-23");
  const [events, setEvents] = useLocal<CdEvent[]>("webos.countdown.events", []);
  const [newColor, setNewColor] = useState(CD_COLORS[0]);
  const [newYearly, setNewYearly] = useState(false);
  const [msg, setMsg] = useState("");
  const [editId, setEditId] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const rollYearly = (dstr: string) => {
    const d = new Date(`${dstr}T00:00:00`);
    if (isNaN(d.getTime())) return dstr;
    const todayD = new Date(); todayD.setHours(0, 0, 0, 0);
    while (d.getTime() < todayD.getTime()) d.setFullYear(d.getFullYear() + 1);
    return localKey(d);
  };
  const effDate = (e: CdEvent) => e.yearly ? rollYearly(e.date) : e.date;
  const target = new Date(`${date}T00:00:00`).getTime();
  const diff = target - now;
  const days = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000), m = Math.floor((diff % 3600000) / 60000), s = Math.floor((diff % 60000) / 1000);
  const daysLeft = (dstr: string) => Math.ceil((new Date(`${dstr}T00:00:00`).getTime() - now) / 86400000);
  const bizLeft = (dstr: string) => {
    const end = new Date(`${dstr}T00:00:00`);
    if (isNaN(end.getTime())) return 0;
    const hol = new Set([...jpHolidaySet(end.getFullYear()), ...jpHolidaySet(end.getFullYear() + 1), ...jpHolidaySet(new Date().getFullYear())]);
    let n = 0; const cur = new Date(); cur.setHours(0, 0, 0, 0);
    const step = end.getTime() >= cur.getTime() ? 1 : -1;
    const c = new Date(cur);
    while ((step > 0 && c.getTime() < end.getTime()) || (step < 0 && c.getTime() > end.getTime())) {
      c.setDate(c.getDate() + step);
      if (isBizDay(c, hol)) n += step;
    }
    return n;
  };
  const weekdayOf = (dstr: string) => { const d = new Date(`${dstr}T00:00:00`); return isNaN(d.getTime()) ? "" : [tr("日"), tr("月"), tr("火"), tr("水"), tr("木"), tr("金"), tr("土")][d.getDay()]; };
  const startOf = (e?: CdEvent) => e?.start ? new Date(`${e.start}T00:00:00`).getTime() : null;
  const mainEvent = events.find((e) => e.title === title && e.date === date);
  const mainStart = startOf(mainEvent);
  const progress = mainStart !== null && !isNaN(target) ? Math.max(0, Math.min(100, (now - mainStart) / (target - mainStart) * 100)) : null;
  const milestones = [100, 50, 30, 7, 1];
  const saveEvent = () => {
    if (!title || !date) return;
    if (editId !== null) {
      setEvents((p) => p.map((e) => e.id === editId ? { ...e, title, date, color: newColor, yearly: newYearly } : e));
      setEditId(null);
    } else {
      setEvents((p) => [...p, { id: Date.now(), title, date, color: newColor, yearly: newYearly, start: localKey() }]);
    }
  };
  const summary = !isNaN(diff) && diff > 0 ? tr("{title}まであと{days}日（{h}時間{m}分{s}秒）", { "title": title, "days": days, "h": h, "m": m, "s": s }) : tr("{title}は当日／終了しました", { "title": title });
  const nextOccur = (month: number, day: number) => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const d = new Date(today.getFullYear(), month, day);
    if (d.getTime() < today.getTime()) d.setFullYear(d.getFullYear() + 1);
    return localKey(d);
  };
  const relDay = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return localKey(d); };
  const cdPresets: { label: string; evTitle: string; evDate: string }[] = [
    { label: tr("年末"), evTitle: tr("年末"), evDate: nextOccur(11, 31) },
    { label: tr("元日"), evTitle: tr("元日"), evDate: nextOccur(0, 1) },
    { label: tr("クリスマス"), evTitle: tr("クリスマス"), evDate: nextOccur(11, 25) },
    { label: tr("バレンタインデー"), evTitle: tr("バレンタインデー"), evDate: nextOccur(1, 14) },
    { label: tr("30日後"), evTitle: tr("30日チャレンジ"), evDate: relDay(30) },
    { label: tr("100日後"), evTitle: tr("100日チャレンジ"), evDate: relDay(100) },
  ];
  return (
    <div className={ROOT}>
      <AppHeader title={tr("カウントダウン")} />
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-xs text-slate-500">{tr("プリセット:")}</span>
        {cdPresets.map((p) => (
          <button key={p.label} className={BTN2} onClick={() => { setTitle(p.evTitle); setDate(p.evDate); setEditId(null); }}>{p.label}（{p.evDate}）</button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2 phone-stack">
        <label className={LBL}>{tr("イベント名")}<input className={IN} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className={LBL}>{tr("日付")}<input className={IN} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className={LBL}>{tr("色")}<span className="flex gap-1 pb-1">{CD_COLORS.map((c) => <button key={c} className={`h-6 w-6 rounded-full ${newColor === c ? "ring-2 ring-white" : ""}`} style={{ background: c }} onClick={() => setNewColor(c)} />)}</span></label>
        <label className="flex items-center gap-1 pb-2 text-sm"><Switch checked={newYearly} onChange={(v) => setNewYearly(v)} label={tr("毎年くり返す")} />{tr("毎年くり返す")}</label>
        <button className={BTN2} onClick={saveEvent}>{editId !== null ? tr("変更を保存") : tr("＋ 一覧に追加")}</button>
        {editId !== null && <button className={BTN2} onClick={() => setEditId(null)}>{tr("キャンセル")}</button>}
      </div>
      <div className="rounded-xl bg-slate-100 dark:bg-slate-800/60 px-4 py-4 text-center">
        <div className="text-lg text-slate-600 dark:text-slate-300">{title} {tr("まで")}（{date}・{weekdayOf(date)}）</div>
        {isNaN(diff) ? (
          <div className="font-mono text-2xl font-bold text-rose-300">{tr("日付を入力してください")}</div>
        ) : diff > 0 ? (
          <>
            <div className="font-mono text-6xl font-bold text-sky-300">{tr("あと")}{days} {tr("日")}</div>
            <div className="mt-2 font-mono text-xl text-slate-500 dark:text-slate-400">{h}{tr("時間")}{m}{tr("分")}{s}{tr("秒")}</div>
            <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">{tr("営業日（土日・祝日を除く）では約 {biz} 日", { "biz": bizLeft(date) })}</div>
            <div className="mt-2 flex flex-wrap justify-center gap-1">
              {milestones.map((ms) => (
                <span key={ms} className={`rounded px-2 py-0.5 text-xs ${days <= ms ? "bg-amber-500/30 text-amber-200" : "bg-slate-700 text-slate-500 dark:text-slate-400"}`}>{tr("あと{ms}日", { "ms": ms })}{days <= ms ? tr("到達") : ""}</span>
              ))}
            </div>
            {progress !== null && (
              <div className="mx-auto mt-3 max-w-md">
                <div className="h-2.5 overflow-hidden rounded bg-slate-700"><div className="h-full bg-sky-500" style={{ width: `${progress}%` }} /></div>
                <div className="mt-0.5 text-xs text-slate-500">{tr("登録してからの経過 {pct}%", { "pct": Math.round(progress) })}</div>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="font-mono text-4xl font-bold text-emerald-300">{<I18nText jp={"当日／終了しました"} />}</div>
            <div className="mt-1 text-lg text-slate-600 dark:text-slate-300">{tr("{days} 日経ちました", { "days": Math.abs(days) })}</div>
          </>
        )}
        <button className={`${BTN2} mt-3`} onClick={async () => setMsg(await copyText(summary) ? tr("コピーしました") : tr("コピーに失敗しました"))}>{tr("結果をコピー")}</button>
        {msg && <span className="ml-2 text-sm text-emerald-300">{msg}</span>}
      </div>
      {events.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[...events].sort((x, y) => effDate(x).localeCompare(effDate(y))).map((e) => {
              const ed = effDate(e);
              const dl = daysLeft(ed);
              return (
                <button key={e.id} className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-left" onClick={() => { setTitle(e.title); setDate(ed); }}>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"><span className="h-2.5 w-2.5 rounded-full" style={{ background: e.color ?? CD_COLORS[0] }} />{e.title}</div>
                  <div className="font-mono text-2xl font-bold" style={{ color: e.color ?? "#7dd3fc" }}>{dl >= 0 ? tr("あと {days} 日", { "days": dl }) : tr("{days} 日前", { "days": Math.abs(dl) })}</div>
                  <div className="text-[11px] text-slate-500">{ed}（{weekdayOf(ed)}）{e.yearly ? `・${tr("毎年")}` : ""}</div>
                </button>
              );
            })}
          </div>
          <Section title={tr("登録したイベント")}>
            <div className="flex flex-col gap-1">
              {[...events].sort((x, y) => effDate(x).localeCompare(effDate(y))).map((e) => {
                const ed = effDate(e);
                return (
                  <div key={e.id} className="flex items-center gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: e.color ?? CD_COLORS[0] }} />
                    <button className="flex-1 text-left" onClick={() => { setTitle(e.title); setDate(ed); }}>
                      {e.title}<span className="ml-2 text-slate-500 dark:text-slate-400">{e.date}</span>
                    </button>
                    <span className={daysLeft(ed) >= 0 ? "text-sky-300" : "text-slate-500"}>{daysLeft(ed) >= 0 ? tr("あと {days} 日", { "days": daysLeft(ed) }) : tr("終了")}</span>
                    <button className="text-sky-300" onClick={() => { setEditId(e.id); setTitle(e.title); setDate(e.date); setNewColor(e.color ?? CD_COLORS[0]); setNewYearly(!!e.yearly); }}>{tr("編集")}</button>
                    <button className="text-rose-400" onClick={() => setEvents((p) => p.filter((x) => x.id !== e.id))}><LucideGlyph name="x" size={13} /></button>
                  </div>
                );
              })}
            </div>
          </Section>
        </>
      )}
    </div>
  );
}

/* ---------------- 年齢計算 ---------------- */
const ERA_LIST: { name: string; from: string }[] = [
  { name: "令和", from: "2019-05-01" }, { name: "平成", from: "1989-01-08" },
  { name: "昭和", from: "1926-12-25" }, { name: "大正", from: "1912-07-30" }, { name: "明治", from: "1868-01-25" },
];
const ETO = ["子（ね）", "丑（うし）", "寅（とら）", "卯（う）", "辰（たつ）", "巳（み）", "午（うま）", "未（ひつじ）", "申（さる）", "酉（とり）", "戌（いぬ）", "亥（い）"];
const ZODIAC: { name: string; from: [number, number] }[] = [
  { name: "山羊座", from: [1, 1] }, { name: "水瓶座", from: [1, 20] }, { name: "魚座", from: [2, 19] },
  { name: "牡羊座", from: [3, 21] }, { name: "牡牛座", from: [4, 20] }, { name: "双子座", from: [5, 21] },
  { name: "蟹座", from: [6, 22] }, { name: "獅子座", from: [7, 23] }, { name: "乙女座", from: [8, 23] },
  { name: "天秤座", from: [9, 23] }, { name: "蠍座", from: [10, 24] }, { name: "射手座", from: [11, 23] }, { name: "山羊座", from: [12, 22] },
];
interface Person { id: number; name: string; birth: string }
export function AgeCalcApp() {
  const [birth, setBirth] = useLocal("webos.agecalc.v1", "1976-04-19");
  const [birth2, setBirth2] = useLocal("webos.agecalc.v1b", "2014-04-19");
  const [people, setPeople] = useLocal<Person[]>("webos.agecalc.people", []);
  const [pname, setPname] = useState("");
  const [msg, setMsg] = useState("");
  const calcAge = (bs: string) => {
    const b = new Date(`${bs}T00:00:00`);
    if (isNaN(b.getTime())) return null;
    const now = new Date();
    let age = now.getFullYear() - b.getFullYear();
    let months = now.getMonth() - b.getMonth();
    let days = now.getDate() - b.getDate();
    if (days < 0) { months -= 1; days += new Date(now.getFullYear(), now.getMonth(), 0).getDate(); }
    if (months < 0) { age -= 1; months += 12; }
    const totalDays = Math.floor((now.getTime() - b.getTime()) / 86400000);
    const next = new Date(now.getFullYear(), b.getMonth(), b.getDate());
    if (next.getTime() <= now.getTime()) next.setFullYear(now.getFullYear() + 1);
    const toNext = Math.ceil((next.getTime() - now.getTime()) / 86400000);
    const half = new Date(now.getFullYear(), b.getMonth() + 6, b.getDate());
    if (half.getTime() <= now.getTime()) half.setFullYear(half.getFullYear() + 1);
    const halfLeft = Math.ceil((half.getTime() - now.getTime()) / 86400000);
    const halfDate = localKey(half);
    const era = ERA_LIST.find((e) => bs >= e.from);
    const wareki = era ? tr("{era}{year}年", { "era": tr(era.name), "year": b.getFullYear() - new Date(`${era.from}T00:00:00`).getFullYear() + 1 }) : "";
    const eto = ETO[((b.getFullYear() - 4) % 12 + 12) % 12];
    const md = b.getMonth() * 100 + b.getDate();
    const zodiac = [...ZODIAC].reverse().find((z) => md >= z.from[0] * 100 + z.from[1]) ?? ZODIAC[0];
    const milestones = [20, 60, 70, 77, 88, 100].map((a) => {
      const d = new Date(b.getFullYear() + a, b.getMonth(), b.getDate());
      return { age: a, date: localKey(d), left: Math.ceil((d.getTime() - now.getTime()) / 86400000) };
    }).filter((mm) => mm.left > 0);
    const dayMarks = [1000, 5000, 10000, 20000, 30000].map((n) => {
      const d = new Date(b.getTime() + n * 86400000);
      return { n, date: localKey(d), past: d.getTime() <= now.getTime() };
    });
    const school = (() => {
      // 日本の学年：4月2日生まれ〜翌4月1日生まれが同学年、年度は4月開始
      const by = b.getFullYear() - (b.getMonth() > 3 || (b.getMonth() === 3 && b.getDate() >= 2) ? 0 : 1);
      const fy = now.getFullYear() - (now.getMonth() >= 3 ? 0 : 1);
      const grade = fy - by - 6;
      if (totalDays < 0) return "";
      if (grade < 0) return tr("未就学");
      if (grade <= 5) return tr("小学{grade}年", { "grade": grade + 1 });
      if (grade <= 8) return tr("中学{grade}年", { "grade": grade - 5 });
      if (grade <= 11) return tr("高校{grade}年", { "grade": grade - 8 });
      return tr("卒業済みの学年です");
    })();
    return { age, months, days, totalDays, toNext, nextAge: age + 1, halfDate, halfLeft, weeks: Math.floor(totalDays / 7), hours: totalDays * 24, wareki, eto: tr(eto), zodiac: tr(zodiac.name), weekday: [tr("日"), tr("月"), tr("火"), tr("水"), tr("木"), tr("金"), tr("土")][b.getDay()], milestones, dayMarks, school, kazoe: age + 1 };
  };
  const r = calcAge(birth);
  const r2 = calcAge(birth2);
  const diffDays = r && r2 ? Math.abs(r.totalDays - r2.totalDays) : null;
  const summary = r ? tr("{birth}生まれ：満{age}歳（数え{kazoe}歳）、生まれて{days}日、干支は{eto}、星座は{zodiac}", { "birth": birth, "age": r.age, "kazoe": r.kazoe, "days": r.totalDays.toLocaleString(), "eto": r.eto, "zodiac": r.zodiac }) : "";
  return (
    <div className={ROOT}>
      <AppHeader title={tr("年齢計算")} />
      <div className="flex flex-wrap items-end gap-2">
        <label className={LBL}>{tr("生年月日")}<input className={IN} type="date" value={birth} onChange={(e) => setBirth(e.target.value)} /></label>
        <label className={LBL}>{tr("名前（登録用）")}<input className={IN} value={pname} onChange={(e) => setPname(e.target.value)} /></label>
        <button className={BTN2} disabled={!pname.trim() || !r} onClick={() => setPeople((p) => [...p, { id: Date.now(), name: pname.trim(), birth }])}>{tr("この人を登録")}</button>
      </div>
      {people.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {people.map((p) => (
            <span key={p.id} className="flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800 py-1 pl-2 pr-1 text-sm">
              <button onClick={() => setBirth(p.birth)}>{p.name}（{p.birth}）</button>
              <button className="text-rose-400" onClick={() => setPeople((q) => q.filter((x) => x.id !== p.id))}><LucideGlyph name="x" size={13} /></button>
            </span>
          ))}
        </div>
      )}
      {!r && <p className="text-sm text-rose-300">{tr("正しい生年月日を入力してください。")}</p>}
      {r && (r.totalDays < 0 ? (
        <p className="text-sm text-rose-300">{tr("未来の日付です。今日以前の生年月日を入力してください。")}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label={tr("満年齢")} value={tr("{age} 歳", { "age": r.age })} sub={tr("{months}ヶ月{days}日", { "months": r.months, "days": r.days })} />
            <Stat label={tr("数え年")} value={tr("{age} 歳", { "age": r.kazoe })} sub={`${r.wareki}${tr("生まれ")}`} />
            <Stat label={tr("生まれてから")} value={tr("{days} 日", { "days": r.totalDays.toLocaleString() })} sub={tr("約 {weeks} 週／{hours} 時間", { "weeks": r.weeks.toLocaleString(), "hours": r.hours.toLocaleString() })} />
            <Stat label={tr("次の誕生日まで")} value={tr("あと {days} 日", { "days": r.toNext })} sub={tr("{age}歳の誕生日", { "age": r.nextAge })} />
            <Stat label={tr("ハーフバースデー")} value={r.halfDate} sub={tr("あと {days} 日", { "days": r.halfLeft })} />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <span>{tr("干支：")}{r.eto}</span>
            <span>{tr("星座：")}{r.zodiac}</span>
            <span>{tr("生まれた曜日：")}{r.weekday}{tr("曜日")}</span>
            {r.school && <span>{tr("学年の目安：")}{r.school}</span>}
          </div>
          <Section title={tr("節目の年齢")}>
            <div className="flex flex-wrap gap-1">
              {r.milestones.map((mm) => (
                <span key={mm.age} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-xs">{tr("{age}歳", { "age": mm.age })}：{mm.date}（{tr("あと {days} 日", { "days": mm.left.toLocaleString() })}）</span>
              ))}
              {r.milestones.length === 0 && <span className="text-xs text-slate-500">{tr("表示できる節目はありません")}</span>}
            </div>
          </Section>
          <Section title={tr("生まれてからの節目の日")}>
            <div className="flex flex-wrap gap-1">
              {r.dayMarks.map((dm) => (
                <span key={dm.n} className={`rounded px-2 py-1 text-xs ${dm.past ? "bg-slate-100 dark:bg-slate-800 text-slate-500" : "bg-slate-100 dark:bg-slate-800"}`}>{tr("{n}日目", { "n": dm.n.toLocaleString() })}：{dm.date}{dm.past ? tr("（到達済み）") : ""}</span>
              ))}
            </div>
          </Section>
          <Section title={tr("2人の年齢差")}>
            <div className="flex flex-wrap items-end gap-2">
              <label className={LBL}>{tr("もう1人の生年月日")}<input className={IN} type="date" value={birth2} onChange={(e) => setBirth2(e.target.value)} /></label>
              {diffDays !== null && r2 && <span className="pb-2 text-sm">{tr("年齢差は約 {years} 年（{days} 日）です", { "years": Math.floor(diffDays / 365.25), "days": diffDays.toLocaleString() })}</span>}
            </div>
          </Section>
          <div>
            <button className={BTN2} onClick={async () => setMsg(await copyText(summary) ? tr("コピーしました") : tr("コピーに失敗しました"))}>{tr("結果をコピー")}</button>
            {msg && <span className="ml-2 text-sm text-emerald-300">{msg}</span>}
          </div>
        </>
      ))}
    </div>
  );
}

/* ---------------- 日数計算 ---------------- */
interface DateHist { id: number; text: string; a?: string; b?: string }
export function DateCalcApp() {
  const [form, setForm] = useLocal("webos.datecalc.v1", { a: localKey(), b: "2027-01-23", addDays: "30" });
  const { a, b, addDays } = form;
  const [opts, setOpts] = useLocal("webos.datecalc.opts", { inclusive: false, addUnit: "day" as "day" | "week" | "month" | "year", bizMode: false });
  const [hist, setHist] = useLocal<DateHist[]>("webos.datecalc.hist", []);
  const [msg, setMsg] = useState("");
  const [addMsg, setAddMsg] = useState("");
  const setA = (v: string) => setForm((p) => ({ ...p, a: v }));
  const setB = (v: string) => setForm((p) => ({ ...p, b: v }));
  const holA = useMemo(() => jpHolidaySet(new Date(`${a}T00:00:00`).getFullYear() || 2026), [a]);
  const holB = useMemo(() => jpHolidaySet(new Date(`${b}T00:00:00`).getFullYear() || 2026), [b]);
  const holAll = useMemo(() => { const s = new Set([...holA, ...holB]); return s; }, [holA, holB]);
  const added = useMemo(() => {
    const d = new Date(`${a}T00:00:00`);
    const n = parseInt(addDays);
    if (isNaN(d.getTime()) || isNaN(n)) return null;
    if (opts.bizMode) {
      let left = Math.abs(n); const step = n >= 0 ? 1 : -1;
      const hol = new Set([...jpHolidaySet(d.getFullYear()), ...jpHolidaySet(d.getFullYear() + step)]);
      while (left > 0) { d.setDate(d.getDate() + step); if (isBizDay(d, hol)) left--; }
    } else if (opts.addUnit === "week") d.setDate(d.getDate() + n * 7);
    else if (opts.addUnit === "month") d.setMonth(d.getMonth() + n);
    else if (opts.addUnit === "year") d.setFullYear(d.getFullYear() + n);
    else d.setDate(d.getDate() + n);
    return { date: localKey(d), weekday: [tr("日"), tr("月"), tr("火"), tr("水"), tr("木"), tr("金"), tr("土")][d.getDay()] };
  }, [a, addDays, opts]);
  const r = useMemo(() => {
    const d1 = new Date(`${a}T00:00:00`), d2 = new Date(`${b}T00:00:00`);
    if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return null;
    let diff = Math.round((d2.getTime() - d1.getTime()) / 86400000);
    if (opts.inclusive) diff += diff >= 0 ? 1 : -1;
    let biz = 0;
    const cur = new Date(d1);
    const step = diff >= 0 ? 1 : -1;
    const total = Math.abs(Math.round((d2.getTime() - d1.getTime()) / 86400000));
    for (let i = 0; i < total; i++) {
      cur.setDate(cur.getDate() + step);
      if (isBizDay(cur, holAll)) biz++;
    }
    const abs = Math.abs(diff);
    const years = Math.floor(abs / 365);
    const months = Math.floor((abs % 365) / 30.44);
    const restDays = Math.round(abs - years * 365 - months * 30.44);
    return { diff, biz: step * biz, weeks: Math.floor(abs / 7), weeksRest: abs % 7, years, months, restDays };
  }, [a, b, opts.inclusive, holAll]);
  const dayOfYear = (ds: string) => { const d = new Date(`${ds}T00:00:00`); if (isNaN(d.getTime())) return null; return Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 0).getTime()) / 86400000); };
  const summary = r ? tr("{a} から {b} までは {diff} 日（営業日 {biz} 日）", { "a": a, "b": b, "diff": r.diff, "biz": Math.abs(r.biz) }) : "";
  const quickSet = (which: "a" | "b", kind: string) => {
    const now = new Date();
    let d = new Date(now);
    if (kind === "today") d = now;
    if (kind === "monthEnd") d = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    if (kind === "nextMonthEnd") d = new Date(now.getFullYear(), now.getMonth() + 2, 0);
    if (kind === "fiscalEnd") d = new Date(now.getMonth() >= 3 ? now.getFullYear() + 1 : now.getFullYear(), 2, 31);
    if (kind === "nextYear") d = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());
    (which === "a" ? setA : setB)(localKey(d));
  };
  return (
    <div className={ROOT}>
      <AppHeader title={tr("日数計算")} />
      <div className="flex flex-wrap gap-2 phone-stack">
        <label className={LBL}>{tr("開始日")}<input className={IN} type="date" value={a} onChange={(e) => setA(e.target.value)} /></label>
        <label className={LBL}>{tr("終了日")}<input className={IN} type="date" value={b} onChange={(e) => setB(e.target.value)} /></label>
        <button className={BTN2} onClick={() => setForm((p) => ({ ...p, a: p.b, b: p.a }))}>{tr("⇄ 入れ替える")}</button>
      </div>
      <div className="flex flex-wrap gap-1 text-xs">
        {(["a", "b"] as const).map((w) => (
          <span key={w} className="flex items-center gap-1">
            <span className="text-slate-500">{w === "a" ? tr("開始日に") : tr("終了日に")}</span>
            {([["today", tr("今日")], ["monthEnd", tr("今月末")], ["nextMonthEnd", tr("来月末")], ["fiscalEnd", tr("年度末")], ["nextYear", tr("来年の同日")]] as const).map(([k, label]) => (
              <button key={k} className={BTN2} onClick={() => quickSet(w, k)}>{label}</button>
            ))}
          </span>
        ))}
      </div>
      <label className="flex items-center gap-1 text-sm">
        <Switch checked={opts.inclusive} onChange={(v) => setOpts((p) => ({ ...p, inclusive: v }))} />
        {tr("初日を含めて数える")}
      </label>
      {!r && <p className="text-sm text-rose-300">{tr("開始日と終了日を入力してください。")}</p>}
      {r && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label={tr("日数の差")} value={tr("{diff} 日", { "diff": r.diff })} sub={tr("{abs} 日間", { "abs": Math.abs(r.diff) })} />
            <Stat label={tr("営業日（土日・祝日を除く）")} value={tr("約 {biz} 日", { "biz": Math.abs(r.biz) })} />
            <Stat label={tr("週に直すと")} value={tr("{weeks} 週と {rest} 日", { "weeks": r.weeks, "rest": r.weeksRest })} />
            <Stat label={tr("年月日に直すと")} value={tr("{y} 年 {m} ヶ月 {d} 日", { "y": r.years, "m": r.months, "d": r.restDays })} sub={tr("終了日は年間の {n} 日目", { "n": dayOfYear(b) ?? "—" })} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={async () => { setMsg(await copyText(summary) ? tr("コピーしました") : tr("コピーに失敗しました")); if (summary) setHist((p) => [{ id: Date.now(), text: summary, a, b }, ...p].slice(0, 10)); }}>{tr("結果をコピーして履歴に残す")}</button>
            {msg && <span className="self-center text-sm text-emerald-300">{msg}</span>}
          </div>
        </>
      )}
      <hr className="border-slate-700" />
      <Section title={tr("日付の加算・減算")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("開始日から")}<input className={IN} type="number" value={addDays} onChange={(e) => setForm((p) => ({ ...p, addDays: e.target.value }))} /></label>
          <span className="flex overflow-hidden rounded ring-1 ring-slate-600">
            {([["day", tr("日")], ["week", tr("週間")], ["month", tr("ヶ月")], ["year", tr("年")]] as const).map(([u, label]) => (
              <button key={u} className={`px-2.5 py-1.5 text-sm ${opts.addUnit === u && !opts.bizMode ? "bg-sky-600" : "bg-slate-700"}`} onClick={() => setOpts((p) => ({ ...p, addUnit: u, bizMode: false }))}>{label}</button>
            ))}
            <button className={`px-2.5 py-1.5 text-sm ${opts.bizMode ? "bg-sky-600" : "bg-slate-700"}`} onClick={() => setOpts((p) => ({ ...p, bizMode: true }))}>{tr("営業日")}</button>
          </span>
          <span className="pb-2 text-sm">{tr("後は →")}<b>{added ? `${added.date}（${added.weekday}）` : "—"}</b></span>
          {added && <button className={BTN2} onClick={async () => setAddMsg(await copyText(`${a} → ${added.date}（${added.weekday}）`) ? tr("コピーしました") : tr("コピーに失敗しました"))}>{tr("結果をコピー")}</button>}
          {addMsg && <span className="self-center text-sm text-emerald-300">{addMsg}</span>}
        </div>
        <p className="text-xs text-slate-500">{tr("マイナスの数で過去も計算できます。営業日は土日と日本の祝日を除きます。")}</p>
      </Section>
      <Section title={tr("祝日の一覧（終了日の年）")}>
        <div className="flex flex-wrap gap-1">
          {[...holB].sort().map((k) => <span key={k} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs">{k}</span>)}
        </div>
      </Section>
      {hist.length > 0 && (
        <Section title={tr("計算の履歴")}>
          <div className="flex justify-end">
            <button className={BTN2} onClick={() => setHist([])}>{tr("履歴をすべて削除")}</button>
          </div>
          <div className="flex flex-col gap-0.5 text-sm">
            {hist.map((hh) => (
              <div key={hh.id} className="flex items-center justify-between gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5">
                {hh.a && hh.b ? (
                  <button className="flex-1 text-left" onClick={() => setForm((p) => ({ ...p, a: hh.a!, b: hh.b! }))}>{hh.text}</button>
                ) : (
                  <span className="flex-1">{hh.text}</span>
                )}
                <button className="text-rose-400" onClick={() => setHist((p) => p.filter((x) => x.id !== hh.id))}><LucideGlyph name="x" size={13} /></button>
              </div>
            ))}
          </div>
        </Section>
      )}
      <p className="text-xs text-slate-500">{tr("入力は自動保存されます")}</p>
    </div>
  );
}

/* ---------------- タイムゾーン変換 ---------------- */
/** 対象日時がそのゾーンの夏時間期間中か（同年の1月と7月のオフセット差と対象日のオフセットを比較） */
export function isDstAt(tz: string, at: number): boolean {
  try {
    const y = new Date(at).getUTCFullYear();
    const jan = offsetOf(tz, Date.UTC(y, 0, 1, 12));
    const jul = offsetOf(tz, Date.UTC(y, 6, 1, 12));
    if (jan === jul) return false;
    return offsetOf(tz, at) === Math.max(jan, jul);
  } catch { return false; }
}
/** そのゾーンでの時刻を小数時間（0〜24）で返す */
export function hourDecimalIn(tz: string, at: number): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date(at));
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h + m / 60;
}
/** 会議スコア：両都市とも13時に近いほど高評価。8〜19時の範囲外は1都市につき -100 の減点 */
export function meetingScore(hA: number, hB: number): number {
  let s = -(Math.abs(hA - 13) + Math.abs(hB - 13));
  if (hA < 8 || hA >= 19) s -= 100;
  if (hB < 8 || hB >= 19) s -= 100;
  return s;
}
interface TzHist { id: number; text: string; date?: string; time?: string; sec?: string; from?: string; to?: string }
interface TzPair { id: number; from: string; to: string }
export function TzConvertApp() {
  const [form, setForm] = useLocal("webos.tzconvert.v1", { time: "12:00", date: localKey(), from: "Asia/Tokyo", to: "America/New_York" });
  const { time, date, from, to } = form;
  const [sec, setSec] = useState("00");
  const [hist, setHist] = useLocal<TzHist[]>("webos.tzconvert.hist", []);
  const [pairs, setPairs] = useLocal<TzPair[]>("webos.tzconvert.pairs", []);
  const [msg, setMsg] = useState("");
  const set = (patch: Partial<typeof form>) => setForm((p) => ({ ...p, ...patch }));
  const resolveUtc = (dstr: string, tstr: string, sstr: string, zone: string) => {
    const guess = new Date(`${dstr}T${tstr}:${sstr}`);
    let utc = guess.getTime();
    for (let i = 0; i < 3; i++) {
      const inFrom = new Date(new Date(utc).toLocaleString("en-US", { timeZone: zone }));
      const delta = guess.getTime() - inFrom.getTime();
      utc += delta;
      if (delta === 0) break;
    }
    return utc;
  };
  const utcMs = useMemo(() => { try { return resolveUtc(date, time, sec, from); } catch { return NaN; } }, [date, time, sec, from]);
  const fmtAt = (zone: string, ms: number, withDate = true) => isNaN(ms) ? "—" : new Date(ms).toLocaleString("ja-JP", { timeZone: zone, hour12: false, ...(withDate ? { month: "short", day: "numeric" } : {}), hour: "2-digit", minute: "2-digit" });
  const fmtIn = (zone: string, withDate = true) => fmtAt(zone, utcMs, withDate);
  const dstChip = (tz: string, at: number) => isDstAt(tz, at) ? <span className="ml-1 rounded bg-amber-500/30 px-1.5 py-0.5 text-[10px] font-normal text-amber-200">{tr("夏時間")}</span> : null;
  const shiftAt = (ms: number) => {
    const dFrom = new Date(ms).toLocaleDateString("en-CA", { timeZone: from });
    const dTo = new Date(ms).toLocaleDateString("en-CA", { timeZone: to });
    return dTo === dFrom ? tr("同じ日") : dTo > dFrom ? tr("翌日") : tr("前日");
  };
  const topMeetings = useMemo(() => {
    if (!date || !from || !to) return [] as { utc: number; score: number; bothIn: boolean }[];
    const list: { utc: number; score: number; bothIn: boolean }[] = [];
    for (let mins = 0; mins < 24 * 60; mins += 30) {
      const tstr = `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
      let utc: number;
      try { utc = resolveUtc(date, tstr, "00", from); } catch { continue; }
      if (isNaN(utc)) continue;
      const hF = hourDecimalIn(from, utc), hT = hourDecimalIn(to, utc);
      list.push({ utc, score: meetingScore(hF, hT), bothIn: hF >= 8 && hF < 19 && hT >= 8 && hT < 19 });
    }
    const sorted = [...list].sort((a, b) => b.score - a.score || a.utc - b.utc);
    // 両都市とも8〜19時に入る候補を優先し、3件に満たない場合は次点で補う
    return [...sorted.filter((c) => c.bothIn), ...sorted.filter((c) => !c.bothIn)].slice(0, 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, from, to]);
  const bizConv = useMemo(() => {
    try {
      const s = resolveUtc(date, "09:00", "00", to);
      const e = resolveUtc(date, "18:00", "00", to);
      if (isNaN(s) || isNaN(e)) return null;
      const ep = (ms: number) => {
        const t = fmtAt(from, ms, false);
        const dFrom = new Date(ms).toLocaleDateString("en-CA", { timeZone: from });
        const shift = dFrom === date ? "" : dFrom > date ? tr("翌日") : tr("前日");
        return shift ? `${t}（${shift}）` : t;
      };
      return { start: ep(s), end: ep(e) };
    } catch { return null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, from, to]);
  const nameOf = (tz: string) => tr(WC_PRESETS.find((z) => z.tz === tz)?.name ?? tz);
  const offLabel = (tz: string) => { const o = offsetOf(tz, isNaN(utcMs) ? Date.now() : utcMs); const sign = o >= 0 ? "+" : "-"; const a = Math.abs(o); return `UTC${sign}${Math.floor(a / 60)}${a % 60 ? `:${String(a % 60).padStart(2, "0")}` : ""}`; };
  const dayShift = (() => {
    if (isNaN(utcMs)) return "";
    const dFrom = new Date(utcMs).toLocaleDateString("en-CA", { timeZone: from });
    const dTo = new Date(utcMs).toLocaleDateString("en-CA", { timeZone: to });
    return dTo === dFrom ? tr("同じ日") : dTo > dFrom ? tr("翌日") : tr("前日");
  })();
  const bothDaytime = (() => {
    if (isNaN(utcMs)) return null;
    const hr = (z: string) => parseInt(new Date(utcMs).toLocaleString("en-US", { timeZone: z, hour: "numeric", hour12: false })) % 24;
    return hr(from) >= 9 && hr(from) < 18 && hr(to) >= 9 && hr(to) < 18;
  })();
  const outText = !isNaN(utcMs) ? `${nameOf(from)} ${date} ${time}:${sec} → ${nameOf(to)} ${fmtIn(to)}` : "";
  return (
    <div className={ROOT}>
      <AppHeader title={tr("タイムゾーン変換")} />
      <div className="flex flex-wrap items-end gap-2 phone-stack">
        <label className={LBL}>{tr("日付")}<input className={IN} type="date" value={date} onChange={(e) => set({ date: e.target.value })} /></label>
        <label className={LBL}>{tr("時刻")}<input className={IN} type="time" value={time} onChange={(e) => set({ time: e.target.value })} /></label>
        <label className={LBL}>{tr("秒")}<input className={`${IN} w-20`} type="number" min={0} max={59} value={sec} onChange={(e) => setSec(e.target.value)} /></label>
        <label className={LBL}>{tr("変換元")}<select className={SEL} value={from} onChange={(e) => set({ from: e.target.value })}>{WC_PRESETS.map((z, i) => <option key={z.tz + i} value={z.tz}>{tr(z.name)}</option>)}</select></label>
        <button className={BTN2} onClick={() => set({ from: to, to: from })}>{tr("⇄ 入れ替える")}</button>
        <label className={LBL}>{tr("変換先")}<select className={SEL} value={to} onChange={(e) => set({ to: e.target.value })}>{WC_PRESETS.map((z, i) => <option key={z.tz + i} value={z.tz}>{tr(z.name)}</option>)}</select></label>
        <button className={BTN2} onClick={() => { const n = new Date(); set({ date: localKey(n), time: `${String(n.getHours()).padStart(2, "0")}:${String(n.getMinutes()).padStart(2, "0")}` }); setSec(String(n.getSeconds()).padStart(2, "0")); }}>{tr("現在時刻")}</button>
      </div>
      {!time ? <p className="text-sm text-rose-300">{tr("時刻を入力してください。")}</p> : (
        <>
          <div className="rounded-xl bg-slate-100 dark:bg-slate-800/60 p-4">
            <div className="text-sm text-slate-500 dark:text-slate-400">{nameOf(from)}（{offLabel(from)}）{dstChip(from, utcMs)}{time} → {nameOf(to)}（{offLabel(to)}）{dstChip(to, utcMs)}</div>
            <div className="mt-1 text-3xl font-bold">{fmtIn(to)} <span className="text-base font-normal text-amber-300">{dayShift}</span></div>
            {bothDaytime !== null && <div className="mt-1 text-sm">{bothDaytime ? tr("両方の都市とも日中（9〜18時）です") : tr("どちらかは日中（9〜18時）の範囲外です")}</div>}
            <div className="mt-2 flex flex-wrap gap-2">
              <button className={BTN2} onClick={async () => { const ok = await copyText(outText); setMsg(ok ? tr("コピーしました") : tr("コピーに失敗しました")); if (ok) setHist((p) => [{ id: Date.now(), text: outText, date, time, sec, from, to }, ...p].slice(0, 10)); }}>{tr("結果をコピー")}</button>
              <button className={BTN2} onClick={() => setPairs((p) => [...p, { id: Date.now(), from, to }])}>{tr("この組み合わせを保存")}</button>
              {msg && <span className="self-center text-sm text-emerald-300">{msg}</span>}
            </div>
          </div>
          {topMeetings.length > 0 && (
            <Section title={tr("打ち合わせ向きの時間帯（上位3件）")}>
              <div className="flex flex-col gap-1">
                {topMeetings.map((c) => (
                  <div key={c.utc} className="flex flex-wrap items-center gap-x-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm">
                    <span>{nameOf(from)} <span className="font-mono">{fmtAt(from, c.utc)}</span></span>
                    <span className="text-slate-500">→</span>
                    <span>{nameOf(to)} <span className="font-mono">{fmtAt(to, c.utc)}</span></span>
                    <span className="text-amber-300">{shiftAt(c.utc)}</span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">{tr("どちらの都市でも8時から19時のあいだに収まる候補を優先し、お昼に近い順に並べています")}</p>
            </Section>
          )}
          {bizConv && (
            <Section title={tr("相手の勤務時間帯の換算")}>
              <p className="text-sm">{tr("相手の9:00–18:00は、{city}の時刻だと {start} – {end} です", { "city": nameOf(from), "start": bizConv.start, "end": bizConv.end })}</p>
            </Section>
          )}
          {pairs.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {pairs.map((p) => (
                <span key={p.id} className="flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800 py-1 pl-2 pr-1 text-sm">
                  <button onClick={() => set({ from: p.from, to: p.to })}>{nameOf(p.from)} → {nameOf(p.to)}</button>
                  <button className="text-rose-400" onClick={() => setPairs((q) => q.filter((x) => x.id !== p.id))}><LucideGlyph name="x" size={13} /></button>
                </span>
              ))}
            </div>
          )}
          <Section title={tr("全都市での時刻")}>
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
              {WC_PRESETS.map((z, i) => (
                <button key={z.tz + i} title={tr("変換先")} onClick={() => set({ to: z.tz })} className={`flex justify-between rounded px-2 py-1 text-left text-sm ${z.tz === to ? "bg-sky-100 dark:bg-sky-900/60" : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"}`}>
                  <span>{tr(z.name)}{dstChip(z.tz, utcMs)}</span><span className="font-mono">{fmtIn(z.tz, false)}</span>
                </button>
              ))}
            </div>
          </Section>
          {hist.length > 0 && (
            <Section title={tr("変換の履歴")}>
              <div className="flex justify-end">
                <button className={BTN2} onClick={() => setHist([])}>{tr("履歴をすべて削除")}</button>
              </div>
              <div className="flex flex-col gap-0.5 text-sm">
                {hist.map((hh) => (
                  <div key={hh.id} className="flex items-center justify-between gap-2 rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5">
                    {hh.date && hh.time && hh.from && hh.to ? (
                      <button className="flex-1 text-left" onClick={() => { set({ date: hh.date!, time: hh.time!, from: hh.from!, to: hh.to! }); if (hh.sec !== undefined) setSec(hh.sec); }}>{hh.text}</button>
                    ) : (
                      <span className="flex-1">{hh.text}</span>
                    )}
                    <button className="text-rose-400" onClick={() => setHist((p) => p.filter((x) => x.id !== hh.id))}><LucideGlyph name="x" size={13} /></button>
                  </div>
                ))}
              </div>
            </Section>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------- マルチタイマー ---------------- */
interface MT { id: number; name: string; total: number; left: number; endAt: number | null; running: boolean; repeat: boolean }
export function MultiTimerApp() {
  const phone = usePhoneLayout();
  const [timers, setTimers] = useLocal<MT[]>("webos.multitimer.v1", []);
  const [name, setName] = useState("");
  const [hh, setHh] = useState("0");
  const [mm, setMm] = useState("5");
  const [ss, setSs] = useState("0");
  const [err, setErr] = useState("");
  const [sound, setSound] = useLocal("webos.multitimer.sound", true);
  const [sortLeft, setSortLeft] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => {
      setNowMs(Date.now());
      setTimers((p) => {
        let changed = false;
        const next = p.map((tm) => {
          if (!tm.running || tm.endAt === null) return tm;
          if (tm.endAt <= Date.now()) {
            changed = true;
            if (sound) beep(1200, 0.4);
            if (tm.repeat) return { ...tm, endAt: Date.now() + tm.total * 1000 };
            return { ...tm, left: 0, running: false, endAt: null };
          }
          return tm;
        });
        return changed ? next : p;
      });
    }, 250);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sound]);
  const leftOf = (tm: MT) => tm.running && tm.endAt !== null ? Math.max(0, Math.ceil((tm.endAt - nowMs) / 1000)) : tm.left;
  const addWith = (sec: number, label?: string) => {
    if (!sec || sec <= 0) { setErr(tr("時間は0より大きくしてください")); return; }
    setErr("");
    setTimers((p) => [...p, { id: Date.now() + Math.random(), name: label ?? (name || tr("タイマー{num}", { "num": p.length + 1 })), total: sec, left: sec, endAt: Date.now() + sec * 1000, running: true, repeat: false }]);
    setName("");
  };
  const add = () => addWith((parseInt(hh) || 0) * 3600 + (parseInt(mm) || 0) * 60 + (parseInt(ss) || 0));
  const toggle = (tm: MT) => {
    setTimers((p) => p.map((x) => {
      if (x.id !== tm.id) return x;
      if (x.running) return { ...x, left: leftOf(x), running: false, endAt: null };
      const left = x.left > 0 ? x.left : x.total;
      return { ...x, left, running: true, endAt: Date.now() + left * 1000 };
    }));
  };
  const adjust = (tm: MT, delta: number) => {
    setTimers((p) => p.map((x) => {
      if (x.id !== tm.id) return x;
      const left = Math.max(0, leftOf(x) + delta);
      return { ...x, left, total: Math.max(1, x.total + delta), endAt: x.running ? Date.now() + left * 1000 : null };
    }));
  };
  const fmt = (s: number) => s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const shown = sortLeft ? [...timers].sort((a, b) => leftOf(a) - leftOf(b)) : timers;
  const doneCount = timers.filter((t) => !t.running && t.left === 0).length;
  return (
    <div className={ROOT}>
      <AppHeader title={tr("マルチタイマー（同時並行）")} />
      <div className="flex flex-wrap items-end gap-2 phone-stack">
        <label className={LBL}>{tr("名前")}<input className={IN} value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("ゆで卵")} /></label>
        <label className={LBL}>{tr("時間")}<input className={`${IN} w-16`} type="number" min={0} value={hh} onChange={(e) => setHh(e.target.value)} /></label>
        <label className={LBL}>{tr("分")}<input className={`${IN} w-16`} type="number" min={0} value={mm} onChange={(e) => setMm(e.target.value)} /></label>
        <label className={LBL}>{tr("秒")}<input className={`${IN} w-16`} type="number" min={0} value={ss} onChange={(e) => setSs(e.target.value)} /></label>
        <button className={BTN} onClick={add}>{tr("追加して開始")}</button>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-xs text-slate-500">{tr("プリセット:")}</span>
        {([[60, "1分"], [180, "3分"], [300, "5分"], [600, "10分"], [900, "15分"], [1800, "30分"], [3600, "1時間"]] as [number, string][]).map(([sec, label]) => (
          <button key={sec} className={BTN2} onClick={() => addWith(sec, name || undefined)}>{label}</button>
        ))}
        <label className="ml-2 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400"><Switch checked={sound} onChange={(v) => setSound(v)} label={tr("終了音")} />{tr("終了音")}</label>
        <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400"><Switch checked={sortLeft} onChange={(v) => setSortLeft(v)} label={tr("残り時間順")} />{tr("残り時間順")}</label>
        {doneCount > 0 && <button className={BTN2} onClick={() => setTimers((p) => p.filter((t) => t.running || t.left > 0))}>{tr("終了済みを消す（{count}件）", { "count": doneCount })}</button>}
      </div>
      {err && <p className="text-sm text-rose-300">{err}</p>}
      <div className={`grid gap-2 ${phone ? "grid-cols-1" : "grid-cols-2"}`}>
        {shown.map((t) => {
          const left = leftOf(t);
          const pct = t.total > 0 ? Math.max(0, Math.min(100, (left / t.total) * 100)) : 0;
          return (
            <div key={t.id} className={`rounded-xl p-3 ${left === 0 && !t.running ? "bg-rose-900/60" : "bg-slate-100 dark:bg-slate-800"}`}>
              <div className="flex items-center gap-1">
                <input className="min-w-0 flex-1 bg-transparent text-xs text-slate-600 dark:text-slate-300 outline-none" value={t.name} onChange={(e) => setTimers((p) => p.map((x) => x.id === t.id ? { ...x, name: e.target.value } : x))} />
                {t.repeat && <span className="rounded bg-sky-900 px-1.5 py-0.5 text-[10px] text-sky-200">{tr("繰り返し")}</span>}
              </div>
              <div className="font-mono text-3xl">{fmt(left)}</div>
              {t.running && t.endAt !== null && left > 0 && (
                <div className="text-xs text-slate-500 dark:text-slate-400"><LucideGlyph name="clock" size={12} /> {new Date(t.endAt).toLocaleTimeString("ja-JP", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" })}</div>
              )}
              <div className="mt-1 h-2 overflow-hidden rounded bg-slate-700"><div className={`h-full ${left === 0 && !t.running ? "bg-rose-400" : "bg-sky-500"}`} style={{ width: `${pct}%` }} /></div>
              <div className="mt-1 flex flex-wrap gap-1">
                <button className={BTN2} onClick={() => toggle(t)}>{t.running ? tr("一時停止") : tr("再開")}</button>
                <button className={BTN2} onClick={() => adjust(t, 10)}>+10{tr("秒")}</button>
                <button className={BTN2} onClick={() => adjust(t, 60)}>+1{tr("分")}</button>
                <button className={BTN2} onClick={() => setTimers((p) => p.map((x) => x.id === t.id ? { ...x, left: x.total, running: false, endAt: null } : x))}>{tr("リセット")}</button>
                <button className={BTN2} onClick={() => setTimers((p) => p.map((x) => x.id === t.id ? { ...x, repeat: !x.repeat } : x))}>{t.repeat ? tr("繰り返しOFF") : tr("繰り返しON")}</button>
                <button className={BTN2} onClick={() => setTimers((p) => [...p, { ...t, id: Date.now() + Math.random(), left: t.total, endAt: Date.now() + t.total * 1000, running: true }])}>{tr("複製")}</button>
                <button className={BTN2} onClick={() => setTimers((p) => p.filter((x) => x.id !== t.id))}>{tr("削除")}</button>
              </div>
            </div>
          );
        })}
      </div>
      {timers.length === 0 && <p className="text-sm text-slate-500">{tr("タイマーを追加すると、複数を同時に走らせられます。タイマーは自動保存され、開き直しても続きから再開します。")}</p>}
    </div>
  );
}

/* ---------------- 対戦タイマー（チェスクロック） ---------------- */
interface ChessState { a: number; b: number; aMoves: number; bMoves: number; aPeriods: number; bPeriods: number; turn: 0 | 1 | null; startedAt: number | null; elapsedBase: number }
export function ChessClockApp() {
  const [form, setForm] = useLocal("webos.chessclock.v1", { mins: "10", inc: "0", mode: "fischer" as "fischer" | "byoyomi" | "delay", byoSec: "30", byoPeriods: "5", delaySec: "3", nameA: "", nameB: "", warnSound: true });
  const { mins, inc } = form;
  const set = (patch: Partial<typeof form>) => setForm((p) => ({ ...p, ...patch }));
  const incSec = Math.max(0, parseInt(inc) || 0);
  const byoSec = Math.max(1, parseInt(form.byoSec) || 30);
  const byoPeriods = Math.max(1, parseInt(form.byoPeriods) || 5);
  const delaySec = Math.max(0, parseInt(form.delaySec) || 0);
  const [st, setSt] = useState<ChessState>({ a: 600, b: 600, aMoves: 0, bMoves: 0, aPeriods: byoPeriods, bPeriods: byoPeriods, turn: null, startedAt: null, elapsedBase: 0 });
  const [pausedTurn, setPausedTurn] = useState<0 | 1 | null>(null);
  const [note, setNote] = useState("");
  const [record, setRecord] = useLocal("webos.chessclock.record", { aWins: 0, bWins: 0 });
  const prevRef = useRef<ChessState | null>(null);
  const delayRef = useRef(0);
  const lastTickRef = useRef(0);
  useEffect(() => {
    if (st.turn === null) return;
    lastTickRef.current = Date.now();
    const t = setInterval(() => {
      const nowT = Date.now();
      const dt = (nowT - lastTickRef.current) / 1000;
      lastTickRef.current = nowT;
      setSt((p) => {
        if (p.turn === null) return p;
        const key = p.turn === 0 ? "a" : "b";
        let v = p[key] - dt;
        let periods = p.turn === 0 ? p.aPeriods : p.bPeriods;
        if (form.mode === "delay") {
          const before = Math.max(0, delayRef.current - delaySec);
          delayRef.current += dt;
          const after = Math.max(0, delayRef.current - delaySec);
          v = p[key] - (after - before);
        }
        if (v <= 0) {
          if (form.mode === "byoyomi" && periods > 0) {
            periods -= 1;
            v = byoSec;
            beep(880, 0.2);
          } else {
            beep(1200, 0.5);
            return { ...p, [key]: 0, turn: null };
          }
        } else if (form.warnSound && v <= 10.5 && Math.ceil(v) !== Math.ceil(p[key])) {
          beep(1500, 0.05, "sine", 0.06);
        }
        return { ...p, [key]: Math.max(0, v), ...(p.turn === 0 ? { aPeriods: periods } : { bPeriods: periods }) };
      });
    }, 100);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.turn, form.mode, form.warnSound]);
  const finished = st.a <= 0 || st.b <= 0;
  const reset = () => {
    const mv = parseInt(mins);
    if (!mv || mv <= 0) { setNote(tr("持ち時間は1分以上で入力してください")); return; }
    setNote("");
    const s = mv * 60;
    setSt({ a: s, b: s, aMoves: 0, bMoves: 0, aPeriods: byoPeriods, bPeriods: byoPeriods, turn: null, startedAt: null, elapsedBase: 0 });
    setPausedTurn(null);
    prevRef.current = null;
  };
  const press = (who: 0 | 1) => {
    if (st.turn !== who || finished) return;
    prevRef.current = st;
    delayRef.current = 0;
    setSt((p) => {
      const next = { ...p, turn: (who === 0 ? 1 : 0) as 0 | 1 };
      if (who === 0) { next.aMoves = p.aMoves + 1; if (form.mode === "fischer") next.a = p.a + incSec; }
      else { next.bMoves = p.bMoves + 1; if (form.mode === "fischer") next.b = p.b + incSec; }
      return next;
    });
  };
  const undo = () => { if (prevRef.current) { setSt(prevRef.current); prevRef.current = null; } };
  const pause = () => { setPausedTurn(st.turn); setSt((p) => ({ ...p, turn: null })); };
  const resume = () => { if (pausedTurn !== null) { setSt((p) => ({ ...p, turn: pausedTurn })); setPausedTurn(null); } else if (!finished) setSt((p) => ({ ...p, turn: 0 })); };
  const swap = () => setSt((p) => ({ a: p.b, b: p.a, aMoves: p.bMoves, bMoves: p.aMoves, aPeriods: p.bPeriods, bPeriods: p.aPeriods, turn: p.turn === null ? null : (p.turn === 0 ? 1 : 0), startedAt: p.startedAt, elapsedBase: p.elapsedBase }));
  const fmt = (s: number) => { const c = Math.ceil(s); return `${Math.floor(c / 60)}:${String(c % 60).padStart(2, "0")}`; };
  const nameA = form.nameA || tr("プレイヤー1");
  const nameB = form.nameB || tr("プレイヤー2");
  const side = (who: 0 | 1) => {
    const v = who === 0 ? st.a : st.b;
    const moves = who === 0 ? st.aMoves : st.bMoves;
    const periods = who === 0 ? st.aPeriods : st.bPeriods;
    const low = v <= 20 && v > 0;
    return (
      <button className={`flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-4 ${st.turn === who ? (who === 0 ? "bg-sky-700" : "bg-rose-700") : "bg-slate-100 dark:bg-slate-800"} ${low ? "ring-2 ring-red-400" : ""}`} onClick={() => press(who)}>
        <span className={`font-mono text-4xl sm:text-5xl ${low ? "text-red-300" : ""}`}>{fmt(v)}</span>
        <span className="text-sm">{who === 0 ? nameA : nameB}（{tr("タップで相手へ")}）</span>
        <span className="text-xs text-slate-600 dark:text-slate-300">{tr("{moves} 手", { "moves": moves })}{form.mode === "byoyomi" ? `・${tr("秒読み残り {periods} 回", { "periods": periods })}（${byoSec}${tr("秒")}）` : ""}</span>
      </button>
    );
  };
  return (
    <div className={ROOT}>
      <AppHeader title={tr("対戦タイマー")} />
      <div className="flex flex-wrap items-end gap-2 phone-wrap">
        <label className={LBL}>{tr("持ち時間（分）")}<input className={IN} type="number" value={mins} onChange={(e) => set({ mins: e.target.value })} /></label>
        <label className={LBL}>{tr("方式")}<select className={SEL} value={form.mode} onChange={(e) => set({ mode: e.target.value as typeof form.mode })}>
          <option value="fischer">{tr("フィッシャー（追加）")}</option><option value="byoyomi">{tr("秒読み")}</option><option value="delay">{tr("ディレイ")}</option>
        </select></label>
        {form.mode === "fischer" && <label className={LBL}>{tr("1手ごとの追加（秒）")}<input className={IN} type="number" value={inc} onChange={(e) => set({ inc: e.target.value })} /></label>}
        {form.mode === "byoyomi" && <>
          <label className={LBL}>{tr("秒読み（秒）")}<input className={IN} type="number" value={form.byoSec} onChange={(e) => set({ byoSec: e.target.value })} /></label>
          <label className={LBL}>{tr("秒読みの回数")}<input className={IN} type="number" value={form.byoPeriods} onChange={(e) => set({ byoPeriods: e.target.value })} /></label>
        </>}
        {form.mode === "delay" && <label className={LBL}>{tr("ディレイ（秒）")}<input className={IN} type="number" value={form.delaySec} onChange={(e) => set({ delaySec: e.target.value })} /></label>}
        <label className={LBL}>{tr("プレイヤー1の名前")}<input className={IN} value={form.nameA} onChange={(e) => set({ nameA: e.target.value })} /></label>
        <label className={LBL}>{tr("プレイヤー2の名前")}<input className={IN} value={form.nameB} onChange={(e) => set({ nameB: e.target.value })} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-xs text-slate-500">{tr("プリセット:")}</span>
        {([[tr("3分"), "3", "0"], [tr("5分"), "5", "0"], [tr("10分"), "10", "0"], [tr("15分+10秒"), "15", "10"], [tr("30分"), "30", "0"]] as [string, string, string][]).map(([label, mv, iv]) => (
          <button key={label} className={BTN2} onClick={() => { set({ mins: mv, inc: iv, mode: "fischer" }); }}>{label}</button>
        ))}
        <button className={BTN2} onClick={reset}>{tr("リセット")}</button>
        <button className={BTN2} onClick={swap}>{tr("左右を入れ替える")}</button>
        <button className={BTN2} disabled={!prevRef.current} onClick={undo}>{tr("1手戻す")}</button>
        <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400"><Switch checked={form.warnSound} onChange={(v) => set({ warnSound: v })} label={tr("残り10秒で音")} />{tr("残り10秒で音")}</label>
      </div>
      {note && <p className="text-sm text-rose-300">{note}</p>}
      <p className="text-xs text-slate-500">{tr("設定は自動保存されます")}{form.mode === "fischer" && incSec > 0 ? tr("（フィッシャー方式：着手のたびに {incSec} 秒追加）", { "incSec": incSec }) : ""}{form.mode === "byoyomi" ? tr("（秒読み：持ち時間が尽きると {byoSec} 秒×{byoPeriods} 回で続けます）", { "byoSec": byoSec, "byoPeriods": byoPeriods }) : ""}</p>
      <div className="grid flex-1 grid-cols-2 gap-2">
        {side(0)}
        {side(1)}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
        <span>{tr("通算：")}{nameA} {record.aWins}{tr("勝")}／{nameB} {record.bWins}{tr("勝")}</span>
        {finished ? (
          <>
            <span className="font-semibold text-amber-300">{<I18nText jp={"時間切れ："} />}{st.a <= 0 ? nameB : nameA} {tr("の勝ち")}</span>
            <button className={BTN2} onClick={() => { setRecord((p) => st.a <= 0 ? { ...p, bWins: p.bWins + 1 } : { ...p, aWins: p.aWins + 1 }); reset(); }}>{tr("結果を記録して再戦")}</button>
          </>
        ) : st.turn === null ? (
          <>
            <button className={BTN} onClick={resume}>{pausedTurn !== null ? tr("再開する") : tr("開始（プレイヤー1の手番から）")}</button>
          </>
        ) : (
          <button className={BTN2} onClick={pause}>{tr("一時停止")}</button>
        )}
      </div>
    </div>
  );
}
