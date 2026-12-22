import { useEffect, useRef, useState } from "react";

type Tab = "clock" | "stopwatch" | "timer";

function fmt(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = String(Math.floor(total / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  const cs = String(Math.floor((ms % 1000) / 10)).padStart(2, "0");
  return `${m}:${s}.${cs}`;
}

export default function ClockApp() {
  const [tab, setTab] = useState<Tab>("clock");
  const [now, setNow] = useState(() => new Date());

  // stopwatch
  const [swElapsed, setSwElapsed] = useState(0);
  const [swRunning, setSwRunning] = useState(false);
  const swStart = useRef(0);

  // timer
  const [timerMin, setTimerMin] = useState(5);
  const [timerLeft, setTimerLeft] = useState<number | null>(null);
  const [timerDone, setTimerDone] = useState(false);

  // alarm (simple: target time label + fired flag)
  const [alarmTime, setAlarmTime] = useState("07:00");
  const [alarmOn, setAlarmOn] = useState(false);
  const [alarmFired, setAlarmFired] = useState(false);

  useEffect(() => {
    const t = setInterval(() => {
      const d = new Date();
      setNow(d);
      if (swRunning) setSwElapsed(Date.now() - swStart.current);
      if (timerLeft !== null) {
        setTimerLeft((left) => {
          if (left === null) return null;
          const next = left - 200;
          if (next <= 0) {
            setTimerDone(true);
            return null;
          }
          return next;
        });
      }
      if (alarmOn && !alarmFired) {
        const cur = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
        if (cur === alarmTime && d.getSeconds() < 2) setAlarmFired(true);
      }
    }, 200);
    return () => clearInterval(t);
  }, [swRunning, timerLeft !== null, alarmOn, alarmFired, alarmTime]); // eslint-disable-line

  const tabBtn = (id: Tab, label: string) => (
    <button
      className={`rounded-lg px-3 py-1.5 text-sm ${tab === id ? "bg-sky-600 text-white" : "bg-white/10 hover:bg-white/20"}`}
      onClick={() => setTab(id)}
    >
      {label}
    </button>
  );

  return (
    <div className="flex h-full flex-col bg-slate-900 p-4 text-slate-100">
      <div className="mb-4 flex flex-wrap gap-2">
        {tabBtn("clock", "時計")}
        {tabBtn("stopwatch", "ストップウォッチ")}
        {tabBtn("timer", "タイマー")}
      </div>

      {tab === "clock" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <div className="font-mono text-6xl tabular-nums">
            {now.toLocaleTimeString("ja-JP")}
          </div>
          <div className="text-slate-400">
            {now.getFullYear()}年{now.getMonth() + 1}月{now.getDate()}日
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-white/5 p-3">
            <span className="text-sm">アラーム</span>
            <input
              type="time"
              className="rounded bg-white/10 px-2 py-1"
              value={alarmTime}
              onChange={(e) => {
                setAlarmTime(e.target.value);
                setAlarmFired(false);
              }}
            />
            <button
              className={`rounded px-3 py-1 text-sm ${alarmOn ? "bg-amber-600" : "bg-white/10"}`}
              onClick={() => {
                setAlarmOn((v) => !v);
                setAlarmFired(false);
              }}
            >
              {alarmOn ? "ON" : "OFF"}
            </button>
            {alarmFired && <span className="animate-pulse font-bold text-amber-300">⏰ 時間です！</span>}
          </div>
        </div>
      )}

      {tab === "stopwatch" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-5">
          <div className="font-mono text-6xl tabular-nums">{fmt(swElapsed)}</div>
          <div className="flex gap-2">
            <button
              className="rounded-lg bg-sky-600 px-5 py-2 font-medium hover:bg-sky-500"
              onClick={() => {
                if (swRunning) {
                  setSwRunning(false);
                } else {
                  swStart.current = Date.now() - swElapsed;
                  setSwRunning(true);
                }
              }}
            >
              {swRunning ? "ストップ" : "スタート"}
            </button>
            <button
              className="rounded-lg bg-white/10 px-5 py-2 hover:bg-white/20"
              onClick={() => {
                setSwRunning(false);
                setSwElapsed(0);
              }}
            >
              リセット
            </button>
          </div>
        </div>
      )}

      {tab === "timer" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-5">
          <div className="font-mono text-6xl tabular-nums">
            {timerLeft !== null ? fmt(timerLeft) : `${String(timerMin).padStart(2, "0")}:00.00`}
          </div>
          {timerDone && <div className="animate-pulse text-xl font-bold text-amber-300">⏰ タイマー終了！</div>}
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={999}
              className="w-20 rounded bg-white/10 px-2 py-2 text-center"
              value={timerMin}
              onChange={(e) => setTimerMin(Math.max(1, Number(e.target.value) || 1))}
            />
            <span className="text-sm text-slate-400">分</span>
            <button
              className="rounded-lg bg-sky-600 px-5 py-2 font-medium hover:bg-sky-500"
              onClick={() => {
                setTimerDone(false);
                setTimerLeft(timerLeft !== null ? null : timerMin * 60_000);
              }}
            >
              {timerLeft !== null ? "キャンセル" : "スタート"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
