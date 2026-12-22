import { useEffect, useRef, useState } from "react";
import { clearNowPlaying, onNowPlayingCommand, publishNowPlaying } from "../lib/nowPlaying";
import { Switch } from "./packs/shared";

import { t } from "../lib/i18n";
import "./i18n/PomodoroApp";
import { I18nText } from "../components/I18nText";
/** Pomodoro timer (B04): focus / break cycles with a chime, session
 * count and per-day focus log (existing keys unchanged), plus a daily
 * goal, 7-day chart, task label, auto-start, sound choice, skip and
 * +1min, all-time stats and presets (new key webos.pomodoro.v2). */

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
function bell() {
  try {
    const ctx = new AudioContext();
    for (const [f, g] of [[1318, 0.12], [1975, 0.06]] as [number, number][]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = f;
      osc.type = "sine";
      gain.gain.setValueAtTime(g, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0005, ctx.currentTime + 1.4);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 1.45);
    }
    setTimeout(() => void ctx.close(), 1800);
  } catch { /* audio unavailable */ }
}

function fmt(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function dayKey(offset = 0): string {
  return new Date(Date.now() - offset * 86400000).toLocaleDateString("sv-SE");
}

interface PomoV2 { goal: number; autoStart: boolean; sound: "beep" | "bell" | "none"; task: string }

export default function PomodoroApp() {
  const [durations, setDurations] = useState<Record<Phase, number>>(() => {
    try {
      const raw = localStorage.getItem("webos.pomodoro.durations");
      if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Record<Phase, number>) };
    } catch { /* ignore */ }
    return { ...DEFAULTS };
  });
  const [v2, setV2] = useState<PomoV2>(() => {
    try { return { goal: 8, autoStart: false, sound: "beep", task: "", ...(JSON.parse(localStorage.getItem("webos.pomodoro.v2") || "{}") as Partial<PomoV2>) }; } catch { return { goal: 8, autoStart: false, sound: "beep", task: "" }; }
  });
  useEffect(() => {
    try { localStorage.setItem("webos.pomodoro.v2", JSON.stringify(v2)); } catch { /* ignore */ }
  }, [v2]);
  const [phase, setPhase] = useState<Phase>("focus");
  const [remaining, setRemaining] = useState(durations.focus);
  const [running, setRunning] = useState(false);
  const [completedFocus, setCompletedFocus] = useState(() => {
    try { return Number(localStorage.getItem("webos.pomodoro.sessions") || 0) || 0; } catch { return 0; }
  });
  const [focusLog, setFocusLog] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem("webos.pomodoro.focuslog.v1") || "{}") as Record<string, number>; } catch { return {}; }
  });
  const [sessionLog, setSessionLog] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem("webos.pomodoro.sessionlog.v2") || "{}") as Record<string, number>; } catch { return {}; }
  });
  const todayKey = dayKey();
  const todayMin = focusLog[todayKey] ?? 0;
  const todaySessions = sessionLog[todayKey] ?? 0;
  const endAtRef = useRef<number>(0);

  useEffect(() => {
    try {
      localStorage.setItem("webos.pomodoro.durations", JSON.stringify(durations));
    } catch { /* ignore */ }
  }, [durations]);

  const playSound = (from: Phase) => {
    if (v2.sound === "none") return;
    if (v2.sound === "bell") bell();
    else beep(from === "focus" ? 880 : 660, 0.5);
  };

  const advance = (from: Phase, completed: boolean) => {
    playSound(from);
    let next: Phase;
    if (from === "focus") {
      if (completed) {
        const done = completedFocus + 1;
        setCompletedFocus(done);
        try { localStorage.setItem("webos.pomodoro.sessions", String(done)); } catch { /* ignore */ }
        setFocusLog((log) => {
          const nextLog = { ...log, [todayKey]: (log[todayKey] ?? 0) + Math.round(durations.focus / 60) };
          try { localStorage.setItem("webos.pomodoro.focuslog.v1", JSON.stringify(nextLog)); } catch { /* ignore */ }
          return nextLog;
        });
        setSessionLog((log) => {
          const nextLog = { ...log, [todayKey]: (log[todayKey] ?? 0) + 1 };
          try { localStorage.setItem("webos.pomodoro.sessionlog.v2", JSON.stringify(nextLog)); } catch { /* ignore */ }
          return nextLog;
        });
        next = done % 4 === 0 ? "longBreak" : "break";
      } else {
        next = "break";
      }
    } else {
      next = "focus";
    }
    setPhase(next);
    setRemaining(durations[next]);
    if (v2.autoStart) {
      endAtRef.current = Date.now() + durations[next] * 1000;
      setRunning(true);
    } else {
      setRunning(false);
    }
  };

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      const left = (endAtRef.current - Date.now()) / 1000;
      if (left <= 0) {
        advance(phase, true);
      } else {
        setRemaining(left);
      }
    }, 200);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, phase, durations, completedFocus, v2.autoStart, v2.sound]);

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

  const applyPreset = (f: number, b: number, l: number) => {
    const next = { focus: f * 60, break: b * 60, longBreak: l * 60 };
    setDurations(next);
    if (!running) setRemaining(next[phase]);
  };

  const resetStats = () => {
    setCompletedFocus(0);
    setFocusLog({});
    setSessionLog({});
    try {
      localStorage.setItem("webos.pomodoro.sessions", "0");
      localStorage.setItem("webos.pomodoro.focuslog.v1", "{}");
      localStorage.setItem("webos.pomodoro.sessionlog.v2", "{}");
    } catch { /* ignore */ }
  };

  const total = durations[phase];
  const progress = total > 0 ? 1 - remaining / total : 0;

  // Mini player (review #9): while the timer is running (or paused
  // mid-count), publish it to the shell's now-playing bus so the
  // mini bar can show the countdown and pause/resume it.
  const active = running || remaining < total;
  useEffect(() => {
    if (!active) {
      clearNowPlaying("pomodoro");
      return;
    }
    publishNowPlaying({
      appId: "pomodoro",
      kind: "timer",
      title: phase === "focus" ? "集中" : phase === "break" ? "休憩" : "長い休憩",
      playing: running,
      remainingSec: remaining,
    });
  }, [active, running, remaining, phase]);
  useEffect(() => {
    const off = onNowPlayingCommand("pomodoro", (action) => {
      if (action === "toggle") setRunning((r) => !r);
      else {
        setRunning(false);
        setRemaining(durations[phase]);
        clearNowPlaying("pomodoro");
      }
    });
    return () => {
      off();
      clearNowPlaying("pomodoro");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, durations]);

  const last7 = Array.from({ length: 7 }, (_, i) => {
    const k = dayKey(6 - i);
    return { key: k, label: k.slice(5), min: focusLog[k] ?? 0 };
  });
  const max7 = Math.max(1, ...last7.map((d) => d.min));
  const totalMin = Object.values(focusLog).reduce((s, v) => s + v, 0);
  const bestDay = Object.entries(focusLog).sort((a, b) => b[1] - a[1])[0];
  const streak = (() => {
    let n = 0;
    for (let i = 0; i < 365; i++) {
      if ((focusLog[dayKey(i)] ?? 0) > 0) n++;
      else if (i === 0) continue;
      else break;
    }
    return n;
  })();
  const last14 = Array.from({ length: 14 }, (_, i) => {
    const k = dayKey(i);
    return { key: k, min: focusLog[k] ?? 0, sessions: sessionLog[k] ?? 0 };
  }).filter((d) => d.min > 0 || d.sessions > 0);

  const goalPct = v2.goal > 0 ? Math.min(100, (todaySessions / v2.goal) * 100) : 0;
  // Position within the 4-focus-session cycle that leads to a long
  // break (advance() switches to longBreak every 4th completion).
  // Display-only derivation from existing state; during the long
  // break itself the cycle reads as complete.
  const cycleDone = phase === "longBreak" ? 4 : completedFocus % 4;

  return (
    <div className="flex h-full flex-col items-center gap-4 overflow-y-auto bg-slate-950 p-4 text-slate-800 dark:text-slate-100">
      <div className="flex gap-1.5">
        {(Object.keys(PHASE_LABEL) as Phase[]).map((p) => (
          <button
            key={p}
            onClick={() => pickPhase(p)}
            className={`rounded-full px-3.5 py-1.5 text-sm ${
              phase === p ? "bg-sky-600 text-white" : "bg-white/10 hover:bg-white/20"
            }`}
          >
            {t(PHASE_LABEL[p])}
          </button>
        ))}
      </div>

      <input
        value={v2.task}
        onChange={(e) => setV2((p) => ({ ...p, task: e.target.value }))}
        placeholder={t("今のタスク（例：宿題、仕事の資料）")}
        className="w-full max-w-sm rounded-lg bg-slate-50 dark:bg-slate-900 px-3 py-2 text-center text-sm outline-none ring-sky-500 focus:ring-2"
      />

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
          <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t(PHASE_LABEL[phase])}{t("中")}</div>
          <div className="mt-1.5 flex items-center justify-center gap-1">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={`h-2 w-2 rounded-full ${i < cycleDone ? "bg-sky-400" : "bg-white/20"}`} />
            ))}
            <span className="ml-1 text-[11px] text-slate-500 dark:text-slate-400">
              {phase === "longBreak" ? t("長い休憩中") : `${t("長い休憩まであと")}${4 - cycleDone}${t("回")}`}
            </span>
          </div>
          {running && (
            <div className="mt-1 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              {t("終了予定")}{" "}
              {new Date(Date.now() + remaining * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          onClick={toggle}
          className={`rounded-full px-6 py-2.5 text-sm font-semibold text-white ${
            running ? "bg-amber-600 hover:bg-amber-500" : "bg-sky-600 hover:bg-sky-500"
          }`}
        >
          {running ? <I18nText jp={"一時停止"} /> : <I18nText jp={"スタート"} />}
        </button>
        <button onClick={reset} className="rounded-full bg-white/10 px-5 py-2.5 text-sm hover:bg-white/20">
          {t("リセット")}</button>
        <button
          onClick={() => { setRemaining((r) => r + 60); if (running) endAtRef.current += 60000; }}
          className="rounded-full bg-white/10 px-5 py-2.5 text-sm hover:bg-white/20"
        >
          {t("+1分")}</button>
        <button onClick={() => advance(phase, false)} className="rounded-full bg-white/10 px-5 py-2.5 text-sm hover:bg-white/20">
          {t("スキップ")}</button>
      </div>

      <div className="w-full max-w-sm rounded-xl bg-slate-50 dark:bg-slate-900 px-4 py-3">
        <div className="mb-1.5 flex items-center justify-between text-sm">
          <span className="text-slate-500 dark:text-slate-400">{t("今日の目標")}</span>
          <span>
            {todaySessions} /{" "}
            <input
              type="number" min={0} max={99}
              value={v2.goal}
              onChange={(e) => setV2((p) => ({ ...p, goal: Math.max(0, parseInt(e.target.value) || 0) }))}
              className="w-14 rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-center outline-none ring-sky-500 focus:ring-2"
            />{" "}
            {t("セッション")}
          </span>
        </div>
        <div className="h-2.5 overflow-hidden rounded bg-white/10">
          <div className={`h-full ${goalPct >= 100 ? "bg-emerald-500" : "bg-sky-500"}`} style={{ width: `${goalPct}%` }} />
        </div>
        {goalPct >= 100 && v2.goal > 0 && <div className="mt-1 text-xs font-semibold text-emerald-300">{<I18nText jp={"今日の目標を達成しました"} />}</div>}
      </div>

      <p className="text-sm text-slate-500 dark:text-slate-400">
        {t("完了した集中セッション:")}<span className="font-semibold text-slate-800 dark:text-slate-100">{completedFocus}</span>
        <span className="ml-2">{"🍅".repeat(Math.min(completedFocus, 12))}</span>
      </p>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        {t("今日の集中時間:")}<span className="font-semibold text-slate-800 dark:text-slate-100">{todayMin} {t("分")}</span>
        <span className="ml-2 text-xs">{t("（直近7日の合計")}{last7.reduce((s, d) => s + d.min, 0)} {t("分）")}</span>
      </p>

      <div className="w-full max-w-sm rounded-xl bg-slate-50 dark:bg-slate-900 px-4 py-3">
        <div className="mb-2 text-xs text-slate-500 dark:text-slate-400">{t("直近7日の集中時間")}</div>
        <div className="flex h-20 items-end gap-1.5">
          {last7.map((d) => (
            <div key={d.key} className="flex flex-1 flex-col items-center gap-1">
              <div className="flex h-14 w-full items-end">
                <div className={`w-full rounded-t ${d.key === todayKey ? "bg-sky-400" : "bg-sky-700"}`} style={{ height: `${Math.max(4, (d.min / max7) * 100)}%` }} title={`${d.min}${t("分")}`} />
              </div>
              <span className="text-[9px] text-slate-500">{d.label}</span>
            </div>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs text-slate-500 dark:text-slate-400">
          <div>{t("累計集中")}<div className="text-sm font-semibold text-slate-800 dark:text-slate-100">{Math.floor(totalMin / 60)}{t("時間")}{totalMin % 60}{t("分")}</div></div>
          <div>{t("連続記録")}<div className="text-sm font-semibold text-slate-800 dark:text-slate-100">{streak}{t("日")}</div></div>
          <div>{t("最長記録")}<div className="text-sm font-semibold text-slate-800 dark:text-slate-100">{bestDay ? `${bestDay[1]}${t("分")}` : "—"}</div></div>
        </div>
      </div>

      {last14.length > 0 && (
        <div className="w-full max-w-sm rounded-xl bg-slate-50 dark:bg-slate-900 px-4 py-3">
          <div className="mb-2 text-xs text-slate-500 dark:text-slate-400">{t("日別の履歴")}</div>
          <ul className="flex flex-col gap-0.5 text-sm">
            {last14.map((d) => (
              <li key={d.key} className="flex justify-between rounded bg-white/5 px-2 py-1">
                <span className="text-slate-500 dark:text-slate-400">{d.key}</span>
                <span>{d.sessions}{t("セッション・")}{d.min}{t("分")}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="w-full max-w-sm rounded-xl bg-slate-50 dark:bg-slate-900 px-4 py-3">
        <div className="mb-2 text-xs text-slate-500 dark:text-slate-400">{t("時間設定（分）")}</div>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(PHASE_LABEL) as Phase[]).map((p) => (
            <label key={p} className="block text-center">
              <span className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">{t(PHASE_LABEL[p])}</span>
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
                className="w-full rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-center text-sm outline-none ring-sky-500 focus:ring-2"
              />
            </label>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {([[25, 5, 15, t("標準 25/5")], [50, 10, 30, t("集中 50/10")], [15, 3, 10, t("短め 15/3")]] as [number, number, number, string][]).map(([f, b, l, label]) => (
            <button key={label} className="rounded-full bg-white/10 px-3 py-1 text-xs hover:bg-white/20" onClick={() => applyPreset(f, b, l)}>{label}</button>
          ))}
        </div>
        <div className="mt-3 flex flex-col gap-1.5 text-sm">
          <label className="flex items-center gap-2">
            <Switch checked={v2.autoStart} onChange={(v) => setV2((p) => ({ ...p, autoStart: v }))} />
            {t("次のフェーズを自動で始める")}
          </label>
          <label className="flex items-center gap-2">
            {t("終了音")}
            <select value={v2.sound} onChange={(e) => setV2((p) => ({ ...p, sound: e.target.value as PomoV2["sound"] }))} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm outline-none">
              <option value="beep">{t("ビープ")}</option>
              <option value="bell">{t("ベル")}</option>
              <option value="none">{t("なし")}</option>
            </select>
          </label>
          <button onClick={resetStats} className="self-start text-xs text-red-300 hover:underline">{t("統計をリセット")}</button>
        </div>
      </div>
    </div>
  );
}
