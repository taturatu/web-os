import { useEffect, useRef, useState } from "react";

/** Pomodoro timer: focus / break cycles with a chime and session count. */

type Phase = "focus" | "break" | "longBreak";

const DEFAULTS: Record<Phase, number> = {
  focus: 25 * 60,
  break: 5 * 60,
  longBreak: 15 * 60,
};

const PHASE_LABEL: Record<Phase, string> = {
  focus: "集中",
  break: "休憩",
  longBreak: "長い休憩",
};

function beep(freq = 880, seconds = 0.35) {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    osc.type = "sine";
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + seconds);
    osc.onended = () => void ctx.close();
  } catch {
    /* audio unavailable */
  }
}

function fmt(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export default function PomodoroApp() {
  const [durations, setDurations] = useState<Record<Phase, number>>(() => {
    try {
      const raw = localStorage.getItem("webos.pomodoro.durations");
      if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Record<Phase, number>) };
    } catch { /* ignore */ }
    return { ...DEFAULTS };
  });
  const [phase, setPhase] = useState<Phase>("focus");
  const [remaining, setRemaining] = useState(durations.focus);
  const [running, setRunning] = useState(false);
  const [completedFocus, setCompletedFocus] = useState(0);
  const endAtRef = useRef<number>(0);

  useEffect(() => {
    try {
      localStorage.setItem("webos.pomodoro.durations", JSON.stringify(durations));
    } catch { /* ignore */ }
  }, [durations]);

  const advance = (from: Phase) => {
    beep(from === "focus" ? 880 : 660, 0.5);
    let next: Phase;
    if (from === "focus") {
      const done = completedFocus + 1;
      setCompletedFocus(done);
      next = done % 4 === 0 ? "longBreak" : "break";
    } else {
      next = "focus";
    }
    setPhase(next);
    setRemaining(durations[next]);
    endAtRef.current = Date.now() + durations[next] * 1000;
  };

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      const left = (endAtRef.current - Date.now()) / 1000;
      if (left <= 0) {
        advance(phase);
      } else {
        setRemaining(left);
      }
    }, 200);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, phase, durations, completedFocus]);

  const toggle = () => {
    if (!running) {
      endAtRef.current = Date.now() + remaining * 1000;
      setRunning(true);
    } else {
      setRunning(false);
    }
  };

  const reset = () => {
    setRunning(false);
    setRemaining(durations[phase]);
  };

  const pickPhase = (p: Phase) => {
    setRunning(false);
    setPhase(p);
    setRemaining(durations[p]);
  };

  const total = durations[phase];
  const progress = total > 0 ? 1 - remaining / total : 0;

  return (
    <div className="flex h-full flex-col items-center gap-4 overflow-y-auto bg-slate-950 p-4 text-slate-100">
      <div className="flex gap-1.5">
        {(Object.keys(PHASE_LABEL) as Phase[]).map((p) => (
          <button
            key={p}
            onClick={() => pickPhase(p)}
            className={`rounded-full px-3.5 py-1.5 text-sm ${
              phase === p ? "bg-sky-600 text-white" : "bg-white/10 hover:bg-white/20"
            }`}
          >
            {PHASE_LABEL[p]}
          </button>
        ))}
      </div>

      <div className="relative flex h-52 w-52 items-center justify-center">
        <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
          <circle cx="50" cy="50" r="46" fill="none" strokeWidth="5" className="stroke-white/10" />
          <circle
            cx="50" cy="50" r="46" fill="none" strokeWidth="5" strokeLinecap="round"
            className={phase === "focus" ? "stroke-sky-500" : "stroke-emerald-500"}
            strokeDasharray={2 * Math.PI * 46}
            strokeDashoffset={2 * Math.PI * 46 * (1 - progress)}
          />
        </svg>
        <div className="text-center">
          <div className="font-mono text-5xl font-semibold tabular-nums">{fmt(remaining)}</div>
          <div className="mt-1 text-sm text-slate-400">{PHASE_LABEL[phase]}中</div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={toggle}
          className={`rounded-full px-6 py-2.5 text-sm font-semibold text-white ${
            running ? "bg-amber-600 hover:bg-amber-500" : "bg-sky-600 hover:bg-sky-500"
          }`}
        >
          {running ? "⏸ 一時停止" : "▶ スタート"}
        </button>
        <button onClick={reset} className="rounded-full bg-white/10 px-5 py-2.5 text-sm hover:bg-white/20">
          リセット
        </button>
      </div>

      <p className="text-sm text-slate-400">
        完了した集中セッション: <span className="font-semibold text-slate-100">{completedFocus}</span>
        <span className="ml-2">{"🍅".repeat(Math.min(completedFocus, 12))}</span>
      </p>

      <div className="w-full max-w-xs rounded-xl bg-slate-900 px-4 py-3">
        <div className="mb-2 text-xs text-slate-400">時間設定（分）</div>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(PHASE_LABEL) as Phase[]).map((p) => (
            <label key={p} className="block text-center">
              <span className="mb-1 block text-[11px] text-slate-400">{PHASE_LABEL[p]}</span>
              <input
                type="number"
                min={1}
                max={180}
                value={Math.round(durations[p] / 60)}
                onChange={(e) => {
                  const min = Math.max(1, Math.min(180, Number(e.target.value) || 1));
                  setDurations((d) => ({ ...d, [p]: min * 60 }));
                  if (p === phase && !running) setRemaining(min * 60);
                }}
                className="w-full rounded-lg bg-slate-800 px-2 py-1.5 text-center text-sm outline-none ring-sky-500 focus:ring-2"
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
