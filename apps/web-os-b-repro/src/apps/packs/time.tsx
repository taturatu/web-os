import { useEffect, useMemo, useRef, useState } from "react";
import { BTN, BTN2, H, IN, LBL, ROOT, beep, useLocal } from "./shared";
import { usePhoneLayout } from "../../lib/phoneLayout";

/* ---------------- 世界時計 ---------------- */
const ZONES = [
  { name: "東京", tz: "Asia/Tokyo" }, { name: "ソウル", tz: "Asia/Seoul" }, { name: "上海", tz: "Asia/Shanghai" },
  { name: "シンガポール", tz: "Asia/Singapore" }, { name: "ドバイ", tz: "Asia/Dubai" }, { name: "ロンドン", tz: "Europe/London" },
  { name: "パリ", tz: "Europe/Paris" }, { name: "ニューヨーク", tz: "America/New_York" }, { name: "ロサンゼルス", tz: "America/Los_Angeles" },
  { name: "ハワイ", tz: "Pacific/Honolulu" }, { name: "シドニー", tz: "Australia/Sydney" }, { name: "UTC", tz: "UTC" },
];
export function WorldClockApp() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return (
    <div className={ROOT}>
      <div className={H}>🌍 世界時計</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {ZONES.map((z) => (
          <div key={z.tz} className="rounded bg-slate-800 p-3">
            <div className="text-xs text-slate-400">{z.name}</div>
            <div className="font-mono text-xl">{new Date(now).toLocaleTimeString("ja-JP", { timeZone: z.tz, hour12: false })}</div>
            <div className="text-xs text-slate-500">{new Date(now).toLocaleDateString("ja-JP", { timeZone: z.tz, month: "short", day: "numeric", weekday: "short" })}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- カウントダウン ---------------- */
export function CountdownApp() {
  const [title, setTitle] = useLocal("webos.countdown.title", "久留米大学附設中 入試");
  const [date, setDate] = useLocal("webos.countdown.date", "2027-01-23");
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const target = new Date(`${date}T00:00:00`).getTime();
  const diff = target - now;
  const days = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000), m = Math.floor((diff % 3600000) / 60000), s = Math.floor((diff % 60000) / 1000);
  return (
    <div className={ROOT}>
      <div className={H}>⏳ カウントダウン</div>
      <div className="flex flex-wrap gap-2 phone-stack">
        <label className={LBL}>イベント名<input className={IN} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className={LBL}>日付<input className={IN} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
      <div className="py-4 text-center">
        <div className="text-lg text-slate-300">{title} まで</div>
        {isNaN(diff) ? (
          <div className="font-mono text-2xl font-bold text-rose-300">日付を入力してください</div>
        ) : diff > 0 ? (
          <>
            <div className="font-mono text-6xl font-bold text-sky-300">あと {days} 日</div>
            <div className="mt-2 font-mono text-xl text-slate-400">{h}時間 {m}分 {s}秒</div>
          </>
        ) : <div className="font-mono text-4xl font-bold text-emerald-300">🎉 当日／終了しました</div>}
      </div>
    </div>
  );
}

/* ---------------- 年齢計算 ---------------- */
export function AgeCalcApp() {
  const [birth, setBirth] = useState("1976-04-19");
  const r = useMemo(() => {
    const b = new Date(`${birth}T00:00:00`);
    if (isNaN(b.getTime())) return null;
    const now = new Date();
    let age = now.getFullYear() - b.getFullYear();
    const md = now.getMonth() * 100 + now.getDate() - (b.getMonth() * 100 + b.getDate());
    if (md < 0) age--;
    const days = Math.floor((now.getTime() - b.getTime()) / 86400000);
    const next = new Date(now.getFullYear(), b.getMonth(), b.getDate());
    if (next.getTime() <= now.getTime()) next.setFullYear(now.getFullYear() + 1);
    const toNext = Math.ceil((next.getTime() - now.getTime()) / 86400000);
    const eras = ["令和", "平成", "昭和", "大正", "明治"];
    void eras;
    return { age, days, toNext, nextAge: age + 1, weeks: Math.floor(days / 7) };
  }, [birth]);
  return (
    <div className={ROOT}>
      <div className={H}>🎂 年齢計算</div>
      <label className={LBL}>生年月日<input className={IN} type="date" value={birth} onChange={(e) => setBirth(e.target.value)} /></label>
      {!r && <p className="text-sm text-rose-300">正しい生年月日を入力してください。</p>}
      {r && (r.days < 0 ? (
        <p className="text-sm text-rose-300">未来の日付です。今日以前の生年月日を入力してください。</p>
      ) : (
        <div className="flex flex-col gap-1 text-sm">
          <div>満年齢：<b className="text-xl">{r.age} 歳</b></div>
          <div>生まれてから：{r.days.toLocaleString()} 日（約 {r.weeks.toLocaleString()} 週）</div>
          <div>次の誕生日（{r.nextAge}歳）まで：あと {r.toNext} 日</div>
        </div>
      ))}
    </div>
  );
}

/* ---------------- 日数計算 ---------------- */
function isBiz(d: Date, holidays: Set<string>) {
  const wd = d.getDay();
  if (wd === 0 || wd === 6) return false;
  return !holidays.has(d.toISOString().slice(0, 10));
}
export function DateCalcApp() {
  const [a, setA] = useState(() => new Date().toISOString().slice(0, 10));
  const [b, setB] = useState("2027-01-23");
  const r = useMemo(() => {
    const d1 = new Date(`${a}T00:00:00`), d2 = new Date(`${b}T00:00:00`);
    if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return null;
    const diff = Math.round((d2.getTime() - d1.getTime()) / 86400000);
    const hol = new Set<string>();
    let biz = 0;
    const cur = new Date(d1);
    const step = diff >= 0 ? 1 : -1;
    for (let i = 0; i < Math.abs(diff); i++) {
      cur.setDate(cur.getDate() + step);
      if (isBiz(cur, hol)) biz++;
    }
    return { diff, biz: step * biz };
  }, [a, b]);
  return (
    <div className={ROOT}>
      <div className={H}>📆 日数計算</div>
      <div className="flex flex-wrap gap-2 phone-stack">
        <label className={LBL}>開始日<input className={IN} type="date" value={a} onChange={(e) => setA(e.target.value)} /></label>
        <label className={LBL}>終了日<input className={IN} type="date" value={b} onChange={(e) => setB(e.target.value)} /></label>
      </div>
      {!r && <p className="text-sm text-rose-300">開始日と終了日を入力してください。</p>}
      {r && (
        <div className="flex flex-col gap-1 text-sm">
          <div>日数の差：<b className="text-xl">{r.diff} 日</b>（{Math.abs(r.diff)} 日間）</div>
          <div>営業日ベース（土日除く）：約 {Math.abs(r.biz)} 営業日</div>
        </div>
      )}
    </div>
  );
}

/* ---------------- タイムゾーン変換 ---------------- */
export function TzConvertApp() {
  const [time, setTime] = useState("12:00");
  const [from, setFrom] = useState("Asia/Tokyo");
  const [to, setTo] = useState("America/New_York");
  const out = useMemo(() => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const guess = new Date(`${today}T${time}:00`);
      // Resolve the wall time in `from` zone by iterative offset correction.
      let utc = guess.getTime();
      for (let i = 0; i < 3; i++) {
        const inFrom = new Date(new Date(utc).toLocaleString("en-US", { timeZone: from }));
        const delta = guess.getTime() - inFrom.getTime();
        utc += delta;
        if (delta === 0) break;
      }
      return new Date(utc).toLocaleString("ja-JP", { timeZone: to, hour12: false, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch {
      return "—";
    }
  }, [time, from, to]);
  const opts = ZONES;
  return (
    <div className={ROOT}>
      <div className={H}>🕐 タイムゾーン変換</div>
      <div className="flex flex-wrap items-end gap-2 phone-stack">
        <label className={LBL}>時刻（今日）<input className={IN} type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        <label className={LBL}>変換元<select className={IN} value={from} onChange={(e) => setFrom(e.target.value)}>{opts.map((z) => <option key={z.tz} value={z.tz}>{z.name}</option>)}</select></label>
        <label className={LBL}>変換先<select className={IN} value={to} onChange={(e) => setTo(e.target.value)}>{opts.map((z) => <option key={z.tz} value={z.tz}>{z.name}</option>)}</select></label>
      </div>
      {!time ? <p className="text-sm text-rose-300">時刻を入力してください。</p> : <div className="text-xl">{ZONES.find((z) => z.tz === from)?.name} {time} → {ZONES.find((z) => z.tz === to)?.name} <b>{out}</b></div>}
    </div>
  );
}

/* ---------------- マルチタイマー ---------------- */
interface MT { id: number; name: string; total: number; left: number; running: boolean }
export function MultiTimerApp() {
  const phone = usePhoneLayout();
  const [timers, setTimers] = useState<MT[]>([]);
  const [name, setName] = useState("");
  const [mins, setMins] = useState("5");
  const [err, setErr] = useState("");
  const ref = useRef<number | null>(null);
  useEffect(() => {
    ref.current = window.setInterval(() => {
      setTimers((p) => p.map((t) => {
        if (!t.running) return t;
        const left = t.left - 1;
        if (left <= 0) { beep(1200, 0.4); return { ...t, left: 0, running: false }; }
        return { ...t, left };
      }));
    }, 1000);
    return () => { if (ref.current) clearInterval(ref.current); };
  }, []);
  const add = () => {
    const mv = parseFloat(mins);
    if (!mv || mv <= 0) { setErr("時間（分）は0より大きい数で入力してください"); return; }
    setErr("");
    const sec = Math.max(1, Math.round(mv * 60));
    setTimers((p) => [...p, { id: Date.now(), name: name || `タイマー${p.length + 1}`, total: sec, left: sec, running: true }]);
    setName("");
  };
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return (
    <div className={ROOT}>
      <div className={H}>⏱️ マルチタイマー（同時並行）</div>
      <div className="flex flex-wrap items-end gap-2 phone-stack">
        <label className={LBL}>名前<input className={IN} value={name} onChange={(e) => setName(e.target.value)} placeholder="ゆで卵" /></label>
        <label className={LBL}>分<input className={IN} type="number" value={mins} onChange={(e) => setMins(e.target.value)} /></label>
        <button className={BTN} onClick={add}>追加して開始</button>
      </div>
      {err && <p className="text-sm text-rose-300">{err}</p>}
      <div className={`grid gap-2 ${phone ? "grid-cols-1" : "grid-cols-2"}`}>
        {timers.map((t) => (
          <div key={t.id} className={`rounded p-3 ${t.left === 0 ? "bg-rose-900/60" : "bg-slate-800"}`}>
            <div className="text-xs text-slate-400">{t.name}</div>
            <div className="font-mono text-3xl">{fmt(t.left)}</div>
            <div className="mt-1 flex flex-wrap gap-1">
              <button className={BTN2} onClick={() => setTimers((p) => p.map((x) => x.id === t.id ? { ...x, running: !x.running } : x))}>{t.running ? "一時停止" : "再開"}</button>
              <button className={BTN2} onClick={() => setTimers((p) => p.map((x) => x.id === t.id ? { ...x, left: x.total, running: false } : x))}>リセット</button>
              <button className={BTN2} onClick={() => setTimers((p) => p.filter((x) => x.id !== t.id))}>削除</button>
            </div>
          </div>
        ))}
      </div>
      {timers.length === 0 && <p className="text-sm text-slate-500">タイマーを追加すると、複数を同時に走らせられます。</p>}
    </div>
  );
}

/* ---------------- 対戦タイマー（チェスクロック） ---------------- */
export function ChessClockApp() {
  const [mins, setMins] = useState("10");
  const [a, setA] = useState(600);
  const [b, setB] = useState(600);
  const [turn, setTurn] = useState<0 | 1 | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (turn === null) return;
    const t = setInterval(() => {
      if (turn === 0) setA((v) => { if (v <= 1) { beep(1200, 0.5); setTurn(null); return 0; } return v - 1; });
      else setB((v) => { if (v <= 1) { beep(1200, 0.5); setTurn(null); return 0; } return v - 1; });
    }, 1000);
    return () => clearInterval(t);
  }, [turn]);
  const finished = a === 0 || b === 0;
  const reset = () => {
    const mv = parseInt(mins);
    if (!mv || mv <= 0) { setNote("持ち時間は1分以上で入力してください"); return; }
    setNote("");
    const s = mv * 60; setA(s); setB(s); setTurn(null);
  };
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return (
    <div className={ROOT}>
      <div className={H}>♟️ 対戦タイマー</div>
      <div className="flex items-end gap-2 phone-wrap">
        <label className={LBL}>持ち時間（分）<input className={IN} type="number" value={mins} onChange={(e) => setMins(e.target.value)} /></label>
        <button className={BTN2} onClick={reset}>リセット</button>
        <button className={BTN2} onClick={() => setTurn(null)}>一時停止</button>
      </div>
      {note && <p className="text-sm text-rose-300">{note}</p>}
      <div className="grid flex-1 grid-cols-2 gap-2">
        <button className={`rounded font-mono text-4xl sm:text-5xl ${turn === 0 ? "bg-sky-700" : "bg-slate-800"}`} onClick={() => turn !== null && setTurn(1)}>{fmt(a)}<div className="text-sm">プレイヤー1（タップで相手へ）</div></button>
        <button className={`rounded font-mono text-4xl sm:text-5xl ${turn === 1 ? "bg-rose-700" : "bg-slate-800"}`} onClick={() => turn !== null && setTurn(0)}>{fmt(b)}<div className="text-sm">プレイヤー2（タップで相手へ）</div></button>
      </div>
      {finished ? (
        <div className="text-center text-lg font-semibold text-amber-300">⏰ 時間切れ：{a === 0 ? "プレイヤー2" : "プレイヤー1"} の勝ち（リセットで再戦）</div>
      ) : turn === null && (
        <button className={BTN} onClick={() => setTurn(0)}>開始／再開（プレイヤー1の手番から）</button>
      )}
    </div>
  );
}
